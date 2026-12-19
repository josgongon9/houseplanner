export const budgetGroups = {
    incomes: { categories: 'incomeCategories', label: 'Ingresos', automatic: ['Acciones', 'Dividendos'] },
    expenses: { categories: 'expenseCategories', label: 'Gastos', automatic: ['Acciones'] },
};

export { formatMoney, formatSignedMoney } from './money';
export const amountTone = amount => amount < 0 ? 'negative' : amount > 0 ? 'positive' : undefined;
export const asNumber = value => Number.isFinite(Number(value)) ? Number(value) : 0;
export const toCents = value => Math.round(asNumber(value) * 100);
export const sumAmounts = values => values.reduce((total, value) => total + toCents(value), 0) / 100;

export function recordDate(value) {
    const date = typeof value === 'string' ? value.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
    const parsed = new Date(`${date}T12:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

export function recordYear(record) {
    const date = recordDate(record.date);
    return date ? Number(date.slice(0, 4)) : asNumber(record.year);
}

export function saleProfit(record) {
    if (record.profit !== null && record.profit !== '' && Number.isFinite(Number(record.profit))) return toCents(record.profit) / 100;
    return (toCents(record.sellAmount) - toCents(record.buyAmount)) / 100;
}

export function stockTotals(stocks) {
    let gains = 0;
    let losses = 0;
    for (const stock of stocks) {
        const profit = toCents(saleProfit(stock));
        gains += Math.max(0, profit);
        losses += Math.max(0, -profit);
    }
    return { gains: gains / 100, losses: losses / 100, total: (gains - losses) / 100 };
}

export const returnOn = (profit, bought) => bought > 0 ? profit / bought * 100 : null;

export function investmentPeriod(stocks, dividends, year = null) {
    const { gains, losses, total: netSales } = stockTotals(stocks);
    const invested = sumAmounts(stocks.map(item => item.buyAmount));
    const income = sumAmounts(dividends.map(item => item.amount));
    return {
        year, stocks, dividends, invested, gains, losses, netSales, income,
        total: sumAmounts([netSales, income]),
        roi: returnOn(netSales, invested),
    };
}

export function investmentHistory(stocks, dividends) {
    const byYear = new Map();
    for (const [entries, field] of [[stocks, 'stocks'], [dividends, 'dividends']]) {
        for (const entry of entries) {
            const year = recordYear(entry);
            // Keep undated legacy movements in both the total and the breakdown.
            const key = Number.isInteger(year) && year >= 1900 && year <= 9999 ? year : 0;
            if (!byYear.has(key)) byYear.set(key, { stocks: [], dividends: [] });
            byYear.get(key)[field].push(entry);
        }
    }
    const years = [...byYear].sort(([a], [b]) => b - a)
        .map(([year, rows]) => investmentPeriod(rows.stocks, rows.dividends, year));
    return { global: investmentPeriod(stocks, dividends), years };
}

export function withInvestmentBudget(data, stocks, dividends, year) {
    const result = structuredClone(data ?? {});
    result.incomeCategories = [...new Set([...(result.incomeCategories ?? []), 'Acciones', 'Dividendos'])];
    result.expenseCategories = [...new Set([...(result.expenseCategories ?? []), 'Acciones'])];
    result.monthly ??= {};
    const months = Array.from({ length: 12 }, () => ({ gains: 0, losses: 0, dividends: 0 }));
    const monthFor = record => {
        const date = recordDate(record.date);
        if (!date || (year !== undefined && Number(date.slice(0, 4)) !== year)) return null;
        return months[Number(date.slice(5, 7)) - 1];
    };
    for (const stock of stocks) {
        const month = monthFor(stock);
        if (!month) continue;
        const profit = toCents(saleProfit(stock));
        month.gains += Math.max(0, profit);
        month.losses += Math.max(0, -profit);
    }
    for (const dividend of dividends) {
        const month = monthFor(dividend);
        if (month) month.dividends += toCents(dividend.amount);
    }
    months.forEach((totals, month) => {
        const entry = result.monthly[month] ??= {};
        entry.incomes = { ...entry.incomes, Acciones: totals.gains / 100, Dividendos: totals.dividends / 100 };
        entry.expenses = { ...entry.expenses, Acciones: totals.losses / 100 };
    });
    return result;
}

export function budgetTotals(months) {
    const income = sumAmounts(months.flatMap(month => Object.values(month?.incomes ?? {})));
    const expense = sumAmounts(months.flatMap(month => Object.values(month?.expenses ?? {})));
    return { income, expense, balance: (toCents(income) - toCents(expense)) / 100 };
}

export function emptyBudget() {
    return {
        incomeCategories: ['Salario', 'Ingresos por intereses'],
        expenseCategories: ['Alquiler/Hipoteca', 'Comida'],
        monthly: {},
    };
}

export function replaceBudgetAmounts(data, changes) {
    const monthly = structuredClone(data.monthly ?? {});
    for (const { month, group, name, amount } of changes) {
        const { categories, automatic } = budgetGroups[group];
        if (!(data[categories] ?? []).includes(name) || automatic.includes(name)) {
            throw new Error(`La categoría «${name}» ha cambiado. Revisa los importes antes de guardar.`);
        }
        const entry = monthly[month] ??= {};
        entry[group] = { ...entry[group], [name]: amount };
    }
    return { ...data, monthly };
}

export function changeBudgetCategory(data, group, { action, name, nextName, direction }) {
    const { categories, automatic } = budgetGroups[group];
    const list = [...(data[categories] ?? [])];
    const index = list.indexOf(name);
    if (action !== 'add' && (index < 0 || automatic.includes(name))) {
        throw new Error('La categoría ha cambiado o es automática.');
    }

    if (action === 'add' || action === 'rename') {
        const clean = nextName.trim();
        if (clean === name) return data;
        if (!clean || clean.length > 60 || /^__.*__$/.test(clean)) throw new Error('Introduce un nombre de categoría válido.');
        if ([...list, ...automatic].some(item => item.localeCompare(clean, 'es', { sensitivity: 'base' }) === 0 && item !== name)) {
            throw new Error('Ya existe una categoría con ese nombre.');
        }
        if (action === 'add') return { ...data, [categories]: [...list, clean] };
        list[index] = clean;
        nextName = clean;
    }

    if (action === 'move') {
        const movable = list.flatMap((item, position) => automatic.includes(item) ? [] : [position]);
        const target = movable[movable.indexOf(index) + direction];
        if (target === undefined) return data;
        [list[index], list[target]] = [list[target], list[index]];
        return { ...data, [categories]: list };
    }

    const monthly = structuredClone(data.monthly ?? {});
    for (const entry of Object.values(monthly)) {
        if (!entry?.[group] || !Object.hasOwn(entry[group], name)) continue;
        const value = entry[group][name];
        delete entry[group][name];
        if (action === 'rename') entry[group] = { ...entry[group], [nextName]: value };
    }
    return { ...data, monthly, [categories]: action === 'delete' ? list.filter(item => item !== name) : list };
}
