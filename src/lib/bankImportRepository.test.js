import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBankImport, removeBankImport, updateBankEntry } from './bankImportRepository';
import { bankEntryKey, bankReportId, bankReportNameId, countOverlappingEntries } from './bankImport';
import { getDocsFromServer, runTransaction } from './firebase';
vi.mock('./firebase', () => ({
    db: {}, collection: (_, ...parts) => parts.join('/'), doc: (_, ...parts) => parts.join('/'),
    getDocsFromServer: vi.fn(), runTransaction: vi.fn(),
}));
const report = { fileName: 'test.xlsx', entries: [{ title: 'Compra', date: '2026-09-19', amount: 25, category: 'other' }] };
const target = (entry, index = 0, createdAt) => ({ index, entryKey: bankEntryKey(entry), createdAt });
const householdPath = 'households/home1';
const importsPath = householdPath + '/bankExpenseImports';

function bankDatabase(initial = []) {
    const docs = new Map([[householdPath, {}], ...initial]);
    let version = 0;
    getDocsFromServer.mockImplementation(async path => ({
        docs: [...docs].filter(([key]) => key.startsWith(path + '/'))
            .map(([key, data]) => ({ id: key.split('/').at(-1), data: () => data })),
    }));
    runTransaction.mockImplementation(async (_, action) => {
        while (true) {
            const readVersion = version;
            const snapshot = new Map(docs);
            const writes = [];
            await action({
                get: async ref => ({ exists: () => snapshot.has(ref), data: () => snapshot.get(ref) }),
                set: (ref, data) => writes.push(() => docs.set(ref, data)),
                update: (ref, patch) => writes.push(() => docs.set(ref, { ...docs.get(ref), ...patch })),
                delete: ref => writes.push(() => docs.delete(ref)),
            });
            if (readVersion !== version) continue;
            if (writes.length) {
                writes.forEach(write => write());
                version++;
            }
            return;
        }
    });
    return docs;
}

describe('Atomic bank reports, isolated from manual expenses', () => {
    beforeEach(() => vi.resetAllMocks());
    it('changes only the selected movement using the latest report', async () => {
        const update = vi.fn();
        const entries = [report.entries[0], { ...report.entries[0], title: 'Reembolso' }];
        runTransaction.mockImplementation(async (_, action) => action({ get: async () => ({ exists: () => true, data: () => ({ entries }) }), update }));
        await updateBankEntry('h1', 'r1', target(entries[1], 1), { category: 'cm_reimbursement' });
        expect(update).toHaveBeenCalledWith('households/h1/bankExpenseImports/r1', { entries: [entries[0], { ...entries[1], category: 'cm_reimbursement' }] });
    });
    it('keeps the source date for matching imports while updating the booked date and category independently', async () => {
        let entries = [...report.entries, { ...report.entries[0], title: 'Otra compra' }];
        const originalEntries = entries;
        const update = vi.fn((_, payload) => { entries = payload.entries; });
        runTransaction.mockImplementation(async (_, action) => action({ get: async () => ({ exists: () => true, data: () => ({ entries }) }), update }));

        const movement = target(originalEntries[0]);
        await updateBankEntry('h1', 'r1', movement, { date: '2026-10-01' });
        await updateBankEntry('h1', 'r1', movement, { category: 'cm_reimbursement' });
        await updateBankEntry('h1', 'r1', movement, { date: '2026-11-02' });

        expect(entries).toEqual([
            { ...originalEntries[0], date: '2026-11-02', originalDate: '2026-09-19', category: 'cm_reimbursement' },
            originalEntries[1],
        ]);
        expect(await bankReportId(entries)).toBe(await bankReportId(originalEntries));
        expect(countOverlappingEntries([originalEntries[0]], [{ entries }])).toBe(1);
    });
    it('rejects stale edits when a report is reimported with reordered rows', async () => {
        const entries = [report.entries[0], { ...report.entries[0], title: 'Otra compra' }];
        const reordered = [...entries].reverse();
        const id = await bankReportId(entries);
        expect(await bankReportId(reordered)).toBe(id);
        const update = vi.fn();
        runTransaction.mockImplementation(async (_, action) => action({
            get: async () => ({ exists: () => true, data: () => ({ entries: reordered, createdAt: 'new-import' }) }),
            update,
        }));
        await expect(updateBankEntry('h1', id, target(entries[0], 0, 'old-import'), { date: '2026-11-02' })).rejects.toThrow('El informe ha cambiado');
        await expect(updateBankEntry('h1', id, target(entries[0], 0, 'new-import'), { category: 'dining' })).rejects.toThrow('El informe ha cambiado');
        expect(update).not.toHaveBeenCalled();
    });
    it('rejects impossible dates before writing to the report', async () => {
        await expect(updateBankEntry('h1', 'r1', target(report.entries[0]), { date: '2026-02-30' })).rejects.toThrow('Fecha no válida');
        expect(runTransaction).not.toHaveBeenCalled();
    });
    it('writes the report in the bank collection and reserves its name for this household', async () => {
        const docs = bankDatabase();
        const id = await saveBankImport('home1', 'user1', report);
        expect([...docs.keys()]).toEqual([householdPath, `${importsPath}/${id}`]);
        expect(docs.get(`${importsPath}/${id}`).entries).toEqual(report.entries);
        expect(docs.get(householdPath).bankImportNames).toEqual({ [await bankReportNameId(report.fileName)]: [id] });
    });
    it('creates missing BBVA categories once and reuses categories added since opening the preview', async () => {
        const categories = [{ id: 'custom_otros', name: 'Otros' }, { id: 'custom_bizum', name: 'Bizum' }];
        const docs = bankDatabase([[householdPath, { expenseCategories: categories }]]);
        const entries = [
            { ...report.entries[0], title: 'Bizum enviado', category: 'bbva_bizum' },
            { ...report.entries[0], title: 'Ret. efectivo a debito con tarj. en cajero. aut.', category: 'bbva_cash' },
            report.entries[0],
        ];

        const ids = await Promise.all([
            saveBankImport('home1', 'user1', { ...report, entries }),
            saveBankImport('home1', 'user2', { fileName: 'second.xlsx', entries: entries.map(entry => ({ ...entry, amount: 50 })) }),
        ]);

        expect(docs.get(householdPath).expenseCategories).toEqual([
            ...categories, expect.objectContaining({ id: 'bbva_cash', name: 'Dinero efectivo' }),
        ]);
        for (const id of ids) {
            expect(docs.get(`${importsPath}/${id}`).entries.map(entry => entry.category)).toEqual(['custom_bizum', 'bbva_cash', 'custom_otros']);
        }
    });
    it('still rejects the same movements under a different filename', async () => {
        const docs = bankDatabase();
        await saveBankImport('home1', 'user1', report);
        await expect(saveBankImport('home1', 'user1', { ...report, fileName: 'otro.xlsx' })).rejects.toThrow('ya está importado');
        expect(docs.size).toBe(2);
    });
    it('checks filenames of reports already saved before the name index existed', async () => {
        const docs = bankDatabase([[`${importsPath}/old`, { ...report, fileName: 'Informé.xlsx' }]]);
        const conflicting = { fileName: ' INFORME\u0301.XLSX ', entries: [{ ...report.entries[0], amount: 50 }] };
        await expect(saveBankImport('home1', 'user1', conflicting)).rejects.toThrow('con ese nombre');
        expect(docs.size).toBe(2);
    });
    it('allows only one simultaneous import of different movements under the same filename', async () => {
        const docs = bankDatabase();
        const results = await Promise.allSettled([
            saveBankImport('home1', 'user1', report),
            saveBankImport('home1', 'user2', { ...report, entries: [{ ...report.entries[0], amount: 50 }] }),
        ]);
        expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.find(result => result.status === 'rejected').reason.message).toContain('con ese nombre');
        expect(docs.size).toBe(2);
    });
    it('allows the name to be reused after deleting the complete report', async () => {
        const docs = bankDatabase();
        const id = await saveBankImport('home1', 'user1', report);
        await removeBankImport('home1', id);
        expect(docs.has(`${importsPath}/${id}`)).toBe(false);
        expect(docs.get(householdPath).bankImportNames).toEqual({});
        const replacement = await saveBankImport('home1', 'user1', { ...report, entries: [{ ...report.entries[0], amount: 50 }] });
        expect(replacement).not.toBe(id);
        expect(getDocsFromServer).toHaveBeenCalledOnce();
    });
    it('keeps a legacy name reserved while another report with that name remains', async () => {
        const docs = bankDatabase([
            [`${importsPath}/old1`, report],
            [`${importsPath}/old2`, { ...report, entries: [{ ...report.entries[0], amount: 35 }] }],
        ]);
        const different = { ...report, entries: [{ ...report.entries[0], amount: 50 }] };
        await saveBankImport('home1', 'user1', { ...different, fileName: 'otro.xlsx' });
        await removeBankImport('home1', 'old1');
        expect(docs.get(householdPath).bankImportNames[await bankReportNameId(report.fileName)]).toEqual(['old2']);
        await expect(saveBankImport('home1', 'user1', {
            ...different, entries: [{ ...report.entries[0], amount: 60 }],
        })).rejects.toThrow('con ese nombre');
        expect(getDocsFromServer).toHaveBeenCalledOnce();
    });
    it('does not report success when writes fail and rejects oversized imports before writing', async () => {
        runTransaction.mockRejectedValue(new Error('offline'));
        await expect(saveBankImport('home1', 'user1', report)).rejects.toThrow('offline');
        runTransaction.mockClear();
        await expect(saveBankImport('home1', 'user1', { ...report, entries: Array(3001).fill(report.entries[0]) })).rejects.toThrow('demasiado grande');
        expect(runTransaction).not.toHaveBeenCalled();
    });
});
