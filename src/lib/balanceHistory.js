import { format, parseISO, subMonths } from 'date-fns';
import { recordDate, toCents } from './investmentBudget';

export function parseBalance(text) {
    const raw = text.trim();
    const value = /^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(raw) ? raw.replaceAll('.', '') : raw;
    if (!/^-?\d+([.,]\d{1,2})?$/.test(value)) return null;
    const cents = Math.round(Number(value.replace(',', '.')) * 100);
    return Number.isSafeInteger(cents) ? cents / 100 : null;
}

export function balanceSeries(entries) {
    return entries.filter(item => item.date && item.date === recordDate(item.date) && Number.isFinite(item.amount))
        .map(item => ({ ...item, day: Date.parse(item.date) / 86400000 }))
        .sort((a, b) => a.day - b.day);
}

export function balancePeriodStart(series, months) {
    if (!months || !series.length) return null;
    return format(subMonths(parseISO(series.at(-1).date), months), 'yyyy-MM-dd');
}

export function balanceChange(first, last) {
    const delta = toCents(last.amount) - toCents(first.amount);
    return { difference: delta / 100, percent: first.amount > 0 ? delta / toCents(first.amount) * 100 : null };
}

// Scale the horizontal axis by calendar days, including gaps between observations.
export function balancePlot(series) {
    let min = Infinity, max = -Infinity;
    for (const { amount } of series) {
        min = Math.min(min, amount);
        max = Math.max(max, amount);
    }
    // Work in cents to keep grid labels aligned even for small differences.
    min = toCents(min);
    max = toCents(max);
    const rawStep = Math.max(1, (max - min || Math.abs(max) * 0.1) / 4);
    const unit = 10 ** Math.floor(Math.log10(rawStep));
    const step = Math.ceil([1, 2, 2.5, 5, 10].find(factor => factor * unit >= rawStep) * unit);
    const bottom = Math.floor(min / step) * step - (min === max ? 2 * step : 0);
    const top = Math.ceil(max / step) * step + (min === max ? 2 * step : 0);
    const span = series.at(-1).day - series[0].day;
    const points = series.map(item => ({
        ...item,
        x: span ? (item.day - series[0].day) / span * 100 : 50,
        y: (top - toCents(item.amount)) / (top - bottom) * 100,
    }));
    const lines = Math.round((top - bottom) / step);
    const ticks = Array.from({ length: lines + 1 }, (_, index) => ({
        y: index * 100 / lines, value: (top - step * index) / 100,
    }));
    return { points, ticks, path: points.map(({ x, y }) => `${x},${y}`).join(' ') };
}
