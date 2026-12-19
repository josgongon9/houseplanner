import { parseISO } from 'date-fns';
import { cents } from './commonAccount.js';

const empty = [];
const monthKey = date => date.getFullYear() * 12 + date.getMonth();

function entryMonth(value) {
    // Date-only bank rows are calendar days, not instants at midnight UTC.
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const date = new Date(value);
        if (date.getUTCDate() !== Number(value.slice(8))) return NaN;
        return date.getUTCFullYear() * 12 + date.getUTCMonth();
    }
    return monthKey(parseISO(value));
}

// Date-only entries and legacy timestamps must share the local calendar month.
export function indexExpenses(entries) {
    const months = new Map();
    for (const entry of entries) {
        const month = entryMonth(entry.date);
        if (!months.has(month)) months.set(month, []);
        months.get(month).push(entry);
    }
    return date => months.get(monthKey(date)) ?? empty;
}

export function expenseTotalCents(entries) {
    return entries.reduce((sum, entry) => entry.category === 'settlement' ? sum : sum + cents(entry.amount), 0);
}

export function monthlyStats(entries, categories, people = []) {
    const amounts = new Map(categories.map(id => [id, 0]));
    let total = 0;
    for (const { category, amount, splitAmong } of entries) {
        if (category === 'settlement') continue;
        if (people.length && splitAmong?.length === 1 && !people.includes(splitAmong[0])) continue;
        const value = cents(amount);
        total += value;
        if (amounts.has(category)) amounts.set(category, amounts.get(category) + value);
    }
    const result = {};
    for (const [id, value] of amounts) result[id] = value / 100;
    return { ...result, absoluteTotal: total / 100 };
}
