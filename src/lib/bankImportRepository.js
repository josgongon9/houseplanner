import { collection, db, doc, getDocsFromServer, runTransaction } from './firebase';
import { bankDate, bankEntryKey, bankReportId, bankReportNameId, duplicateBankFileNameMessage, prepareBankImportCategories } from './bankImport';
import { expenseCategories } from './expenseCategories';

export const bankImportsPath = householdId => ['households', householdId, 'bankExpenseImports'];

async function loadBankImportNames(path) {
    const snapshot = await getDocsFromServer(collection(db, ...path));
    const entries = await Promise.all(snapshot.docs.map(async report => [await bankReportNameId(report.data().fileName), report.id]));
    const names = {};
    for (const [name, id] of entries) (names[name] ??= []).push(id);
    return names;
}

function validateReportSize(payload) {
    if (payload.entries.length > 3000 || new TextEncoder().encode(JSON.stringify(payload)).length > 700000) {
        throw new Error('El informe es demasiado grande. Exporta un periodo más corto (máximo 3000 gastos).');
    }
}

export async function saveBankImport(householdId, userId, report) {
    if (!householdId || !userId) throw new Error('Selecciona un hogar e inicia sesión.');
    if (!report.entries.length) throw new Error('No hay gastos para importar.');
    const payload = { fileName: report.fileName, entries: report.entries, createdBy: userId, createdAt: new Date().toISOString() };
    validateReportSize(payload);
    const [id, name] = await Promise.all([bankReportId(report.entries), bankReportNameId(report.fileName)]);
    const path = bankImportsPath(householdId);
    const ref = doc(db, ...path, id);
    const householdRef = doc(db, 'households', householdId);
    await runTransaction(db, async transaction => {
        const [storedReport, household] = await Promise.all([transaction.get(ref), transaction.get(householdRef)]);
        if (storedReport.exists()) throw new Error('Este informe ya está importado.');
        if (!household.exists()) throw new Error('No se encuentra el hogar.');

        // First import after the upgrade indexes reports already saved for this household.
        const householdData = household.data();
        const names = householdData.bankImportNames ?? await loadBankImportNames(path);
        const matches = await Promise.all((names[name] ?? []).map(reportId => transaction.get(doc(db, ...path, reportId))));
        if (matches.some(match => match.exists())) throw new Error(duplicateBankFileNameMessage);

        const categories = expenseCategories(householdData);
        const { entries, addedCategories } = prepareBankImportCategories(payload.entries, categories);
        const storedPayload = { ...payload, entries };
        if (entries.some((entry, index) => entry !== payload.entries[index])) validateReportSize(storedPayload);

        transaction.set(ref, storedPayload);
        transaction.update(householdRef, {
            bankImportNames: { ...names, [name]: [id] },
            ...(addedCategories.length ? { expenseCategories: [...categories, ...addedCategories] } : {}),
        });
    });
    return id;
}

export async function removeBankImport(householdId, importId) {
    if (!householdId || !importId) throw new Error('No se encuentra la importación.');
    const ref = doc(db, ...bankImportsPath(householdId), importId);
    const householdRef = doc(db, 'households', householdId);
    await runTransaction(db, async transaction => {
        const [report, household] = await Promise.all([transaction.get(ref), transaction.get(householdRef)]);
        if (!report.exists()) return;

        const names = household.data()?.bankImportNames;
        if (names) {
            const name = await bankReportNameId(report.data().fileName);
            const ids = names[name];
            if (ids?.includes(importId)) {
                const updated = { ...names };
                const remaining = ids.filter(id => id !== importId);
                if (remaining.length) updated[name] = remaining;
                else delete updated[name];
                transaction.update(householdRef, { bankImportNames: updated });
            }
        }
        transaction.delete(ref);
    });
}

export async function updateBankEntry(householdId, importId, { index, entryKey, createdAt }, { category, date }) {
    if (!householdId || !importId) throw new Error('No se encuentra la importación.');
    if (date !== undefined && (typeof date !== 'string' || bankDate(new Date(`${date}T00:00:00Z`)) !== date)) {
        throw new Error('Fecha no válida');
    }
    const ref = doc(db, ...bankImportsPath(householdId), importId);
    await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        const report = snapshot.exists() ? snapshot.data() : null;
        const entries = report?.entries;
        if (!Number.isInteger(index) || !entries?.[index]) throw new Error('No se encuentra el movimiento.');
        const current = entries[index];
        if (report.createdAt !== createdAt || bankEntryKey(current) !== entryKey) {
            throw new Error('El informe ha cambiado. Vuelve a abrir el movimiento antes de editarlo.');
        }
        const updated = { ...current };
        if (category !== undefined) updated.category = category;
        if (date !== undefined && date !== current.date) {
            updated.originalDate = current.originalDate ?? current.date;
            updated.date = date;
        }
        const nextEntries = [...entries];
        nextEntries[index] = updated;
        transaction.update(ref, { entries: nextEntries });
    });
}
