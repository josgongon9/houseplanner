import { describe, expect, it } from 'vitest';
import { expenseTotalCents, indexExpenses, monthlyStats } from './expenseSummary';

describe('Expense summaries', () => {
    it('uses the local month for timestamps and keeps years separate', () => {
        const first = { date: '2025-12-31', amount: 10 };
        const next = { date: new Date(2026, 0, 1, 0, 10).toISOString(), amount: 15 };
        const lookup = indexExpenses([first, next, { date: '2026-12-02', amount: 30 }]);
        expect(lookup(new Date(2025, 11, 1))).toEqual([first]);
        expect(lookup(new Date(2026, 0, 30))).toEqual([next]);
        expect(lookup(new Date(2026, 1, 1))).toEqual([]);
    });

    it('keeps leap days and excludes invalid dates instead of moving them into March', () => {
        const valid = { date: '2024-02-29' };
        const lookup = indexExpenses([valid, { date: '2025-02-29' }, { date: '2024-02-31' }]);
        expect(lookup(new Date(2024, 1, 1))).toEqual([valid]);
        expect(lookup(new Date(2024, 2, 1))).toEqual([]);
        expect(lookup(new Date(2025, 2, 1))).toEqual([]);
    });

    it('keeps shared and common purchases, filters personal expenses and excludes settlements', () => {
        const entries = [
            { category: 'GAS', amount: 0.1, splitAmong: ['a'] },
            { category: 'GAS', amount: 0.2, splitAmong: ['a', 'b'] },
            { category: 'AGUA', amount: 10, splitAmong: ['b'] },
            { category: 'other', amount: 7.25 },
            { category: 'settlement', amount: 20 },
        ];
        expect(expenseTotalCents(entries)).toBe(1755);
        expect(monthlyStats(entries, ['GAS', 'AGUA'], ['a'])).toEqual({ GAS: 0.3, AGUA: 0, absoluteTotal: 7.55 });
        expect(monthlyStats(entries, ['GAS', 'AGUA'])).toEqual({ GAS: 0.3, AGUA: 10, absoluteTotal: 17.55 });
    });
});
