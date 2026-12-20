import { OTHER_EXPENSE_CATEGORY } from './expenseCategories';

export const normalizeBankText = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

const defaultOtherCategory = { ...OTHER_EXPENSE_CATEGORY, name: 'Otros' };
const automaticBankRules = [
    {
        category: { id: 'bbva_cash', name: 'Dinero efectivo', icon: '💶', color: '#0D9488' },
        pattern: /^ret(?:irada)?\.? (?:de )?efectivo a debito con tarj(?:eta)?\.? en cajero\.? aut(?:omatico)?\b/,
    },
    {
        category: { id: 'bbva_bizum', name: 'Bizum', icon: '📱', color: '#0891B2' },
        pattern: /\bbizum\b/,
    },
];

const findBankCategoryByName = (categories, name) => categories.find(item => item.id !== 'settlement' && normalizeBankText(item.name) === name);
const isSingularOther = item => normalizeBankText(item.name) === 'otro';
const bankOtherCategory = categories => findBankCategoryByName(categories, 'otros')
    ?? categories.find(item => item.id === defaultOtherCategory.id)
    ?? findBankCategoryByName(categories, 'otro')
    ?? defaultOtherCategory;
const findAutomaticCategory = (categories, category) => findBankCategoryByName(categories, normalizeBankText(category.name))
    ?? categories.find(item => item.id === category.id);

export function bankCategoryOptions(categories, includeAutomatic) {
    const other = bankOtherCategory(categories);
    const options = categories.filter(item => item.id !== 'settlement' && (item.id === other.id || !isSingularOther(item)))
        .map(item => item.id === other.id && isSingularOther(item) ? { ...item, name: defaultOtherCategory.name } : item);
    if (!options.some(item => item.id === other.id)) options.push(other);
    if (includeAutomatic) {
        for (const { category } of automaticBankRules) {
            if (!findAutomaticCategory(categories, category)) options.push(category);
        }
    }
    return options;
}

export function prepareBankImportCategories(entries, categories) {
    const addedCategories = automaticBankRules.map(rule => rule.category)
        .filter(category => entries.some(entry => entry.category === category.id) && !findAutomaticCategory(categories, category));
    const updatedCategories = [...categories, ...addedCategories];
    return {
        addedCategories,
        entries: entries.map(entry => {
            const category = bankEntryCategory(entry.category, updatedCategories);
            return category === entry.category ? entry : { ...entry, category };
        }),
    };
}

export function bankCategory(category, subcategory, categories, title) {
    const usable = categories.filter(item => item.id !== 'settlement');
    const find = names => usable.find(item => names.includes(normalizeBankText(item.name)) || names.includes(item.id));
    const parent = normalizeBankText(category);
    const sub = normalizeBankText(subcategory);
    const descriptions = [normalizeBankText(title), sub, parent];
    const automatic = automaticBankRules.find(({ pattern }) => descriptions.some(description => pattern.test(description)));
    if (automatic) return (findAutomaticCategory(usable, automatic.category) ?? automatic.category).id;

    const special = sub === 'bares y restaurantes' ? find(['dining', 'restaurante', 'restaurantes'])
        : sub === 'alimentacion' ? find(['groceries', 'supermercado', 'supermercados', 'supermecados']) : null;
    const match = special || find([parent]) || find([sub]);
    return bankEntryCategory(match?.id, categories);
}

export function bankAmount(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const text = String(value ?? '').trim().replace(/\s|€/g, '');
    if (!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(text)) throw new Error('Importe no válido');
    return Number(text.replace(/\./g, '').replace(',', '.'));
}

export function bankDate(value) {
    let y, m, d;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        y = value.getUTCFullYear(); m = value.getUTCMonth() + 1; d = value.getUTCDate();
    } else {
        const match = String(value ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (!match) throw new Error('Fecha no válida');
        [, d, m, y] = match.map(Number);
    }
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error('Fecha no válida');
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Locate the detailed table, never the category summary above it.
export function parseBankRows(rows, categories) {
    const required = ['fecha', 'categoria', 'subcategoria', 'importe', 'concepto'];
    const header = rows.findIndex(row => required.every(name => row.map(normalizeBankText).includes(name)));
    if (header < 0) throw new Error('No se encuentra la tabla de movimientos BBVA (Fecha, Categoría, Subcategoría, Importe y Concepto).');
    const columns = rows[header].map(normalizeBankText);
    const index = Object.fromEntries(required.map(name => [name, columns.indexOf(name)]));
    const entries = [];
    let excluded = 0;
    rows.slice(header + 1).forEach((row, offset) => {
        if (row.every(cell => cell == null || String(cell).trim() === '')) return;
        if (required.every(name => normalizeBankText(row[index[name]]) === name)) return;
        try {
            const amount = bankAmount(row[index.importe]);
            if (amount >= 0) { excluded++; return; }
            const title = String(row[index.concepto] ?? '').trim();
            if (!title) throw new Error('Concepto vacío');
            const bankCategoryName = String(row[index.categoria] ?? '').trim();
            const bankSubcategory = String(row[index.subcategoria] ?? '').trim();
            entries.push({ title, amount: Math.round(-amount * 100) / 100, date: bankDate(row[index.fecha]),
                category: bankCategory(bankCategoryName, bankSubcategory, categories, title), bankCategory: bankCategoryName, bankSubcategory });
        } catch (error) { throw new Error(`Fila ${header + offset + 2}: ${error.message}.`); }
    });
    if (!entries.length) throw new Error('El fichero no contiene salidas de dinero.');
    return { entries, excluded };
}

export const bankEntryKey = entry => JSON.stringify([entry.originalDate ?? entry.date, entry.title, Math.round(entry.amount * 100)]);
async function bankHash(text) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
export const bankReportId = entries => bankHash(JSON.stringify(entries.map(bankEntryKey).sort()));
export const normalizeBankFileName = fileName => fileName.normalize('NFC').trim().toLowerCase();
export const bankReportNameId = fileName => bankHash(normalizeBankFileName(fileName));
export const duplicateBankFileNameMessage = 'Ya hay un informe importado con ese nombre.';

export function countOverlappingEntries(entries, imports) {
    const counts = new Map();
    imports.flatMap(report => report.entries).forEach(entry => {
        const key = bankEntryKey(entry);
        counts.set(key, (counts.get(key) || 0) + 1);
    });
    return entries.filter(entry => {
        const key = bankEntryKey(entry);
        if (!counts.get(key)) return false;
        counts.set(key, counts.get(key) - 1);
        return true;
    }).length;
}

export const isBankExpense = entry => entry.category !== 'cm_reimbursement';

export function bankEntryCategory(category, categories) {
    if (category === 'cm_reimbursement') return category;
    const current = categories.find(item => item.id === category && item.id !== 'settlement');
    if (current && !isSingularOther(current)) return current.id;
    const automatic = automaticBankRules.find(rule => rule.category.id === category);
    return (automatic && findAutomaticCategory(categories, automatic.category))?.id ?? bankOtherCategory(categories).id;
}

export function flattenBankImports(imports, categories) {
    const resolved = new Map();
    const expenses = [];
    for (const report of imports) {
        report.entries.forEach((entry, index) => {
            if (!isBankExpense(entry)) return;
            if (!resolved.has(entry.category)) {
                resolved.set(entry.category, categories ? bankEntryCategory(entry.category, categories) : entry.category);
            }
            expenses.push({
                ...entry, category: resolved.get(entry.category),
                id: `${report.id}-${index}`, importId: report.id, source: 'bank',
            });
        });
    }
    return expenses;
}
