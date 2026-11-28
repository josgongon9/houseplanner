import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBankImport, removeBankImport, updateBankEntry } from './bankImportRepository';
import { bankEntryKey, bankReportId, countOverlappingEntries } from './bankImport';
import { runTransaction, deleteDoc } from './firebase';
vi.mock('./firebase', () => ({ db: {}, doc: (_, ...parts) => parts.join('/'), runTransaction: vi.fn(), deleteDoc: vi.fn() }));
const report = { fileName: 'test.xlsx', entries: [{ title: 'Compra', date: '2026-09-19', amount: 25, category: 'other' }] };
const target = (entry, index = 0, createdAt) => ({ index, entryKey: bankEntryKey(entry), createdAt });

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
    it('writes one report in the household bank collection, never the expense collection', async () => {
        const set = vi.fn();
        runTransaction.mockImplementation(async (_, action) => action({ get: async () => ({ exists: () => false }), set }));
        const id = await saveBankImport('home1', 'user1', report);
        expect(set).toHaveBeenCalledOnce();
        expect(set.mock.calls[0][0]).toBe(`households/home1/bankExpenseImports/${id}`);
        expect(set.mock.calls[0][1].entries).toEqual(report.entries);
    });
    it('rejects duplicate imports transactionally', async () => {
        const set = vi.fn();
        runTransaction.mockImplementation(async (_, action) => action({ get: async () => ({ exists: () => true }), set }));
        await expect(saveBankImport('home1', 'user1', report)).rejects.toThrow('ya está importado');
        expect(set).not.toHaveBeenCalled();
    });
    it('deletes the complete report with one operation in its own household', async () => {
        await removeBankImport('home1', 'report1');
        expect(deleteDoc).toHaveBeenCalledExactlyOnceWith('households/home1/bankExpenseImports/report1');
    });
    it('does not report success when writes fail and rejects oversized imports before writing', async () => {
        runTransaction.mockRejectedValue(new Error('offline'));
        await expect(saveBankImport('home1', 'user1', report)).rejects.toThrow('offline');
        runTransaction.mockClear();
        await expect(saveBankImport('home1', 'user1', { ...report, entries: Array(3001).fill(report.entries[0]) })).rejects.toThrow('demasiado grande');
        expect(runTransaction).not.toHaveBeenCalled();
    });
});
