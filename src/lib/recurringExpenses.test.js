import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDueRecurringExpenses } from './recurringExpenses';
import { deleteExpenseRecord } from './expenseRepository';
import { getDocs, runTransaction, where } from './firebase';
vi.mock('./firebase', () => ({ db: {}, collection: (_, name) => name, query: (...args) => args, where: vi.fn(), doc: (_, ...parts) => parts.join('/'), getDocs: vi.fn(), runTransaction: vi.fn() }));
const rule = { title: 'Alquiler', amount: 800, category: 'home', payerId: 'u1', splitAmong: ['u1', 'u2'], startMonth: '2026-09', endMonth: null, householdId: 'h1', active: true };
const snapshot = items => ({ docs: items.map(([id, data]) => ({ id, data: () => data })) });

describe('Recurring expense due dates', () => {
    beforeEach(() => vi.resetAllMocks());
    it('does not query or write a future month, including across years', async () => {
        await generateDueRecurringExpenses('h1', new Date(2026, 9, 1), new Date(2026, 8, 30, 23, 59));
        await generateDueRecurringExpenses('h1', new Date(2027, 0, 1), new Date(2026, 11, 31));
        expect(getDocs).not.toHaveBeenCalled();
        expect(runTransaction).not.toHaveBeenCalled();
    });
    it('does not fetch history for paused, skipped, future or out-of-scope rules', async () => {
        const date = new Date(2026, 9, 1);
        await generateDueRecurringExpenses('h1', date, date, [
            { ...rule, id: 'paused', active: false },
            { ...rule, id: 'skipped', skippedMonths: ['2026-10'] },
            { ...rule, id: 'later', startMonth: '2027-01' },
            { ...rule, id: 'previous', householdId: 'h2' },
        ]);
        expect(getDocs).not.toHaveBeenCalled();
        expect(runTransaction).not.toHaveBeenCalled();
    });

    it('reuses synced rules and checks only the matching month for legacy occurrences', async () => {
        const date = new Date(2026, 9, 1);
        where.mockImplementation((...args) => args);
        getDocs.mockResolvedValue(snapshot([['legacy', { recurringId: 'r1', recurringMonth: '2026-10' }]]));
        await generateDueRecurringExpenses('h1', date, date, [{ ...rule, id: 'r1' }]);
        expect(getDocs).toHaveBeenCalledExactlyOnceWith(['expenses', ['householdId', '==', 'h1'], ['recurringMonth', '==', '2026-10']]);
        expect(runTransaction).not.toHaveBeenCalled();
    });

    it('generates on the first or on a later opening with date set to the first, without duplicating retries', async () => {
        getDocs.mockImplementation(async q => q[0] === 'recurringExpenses' ? snapshot([['r1', rule]]) : snapshot([]));
        const saved = new Map();
        const set = vi.fn((ref, value) => saved.set(ref, value));
        runTransaction.mockImplementation(async (_, action) => action({ get: async ref => ref.startsWith('recurringExpenses/') ? { exists: () => true, data: () => rule } : { exists: () => saved.has(ref) }, set }));
        await generateDueRecurringExpenses('h1', new Date(2026, 9, 1), new Date(2026, 9, 1));
        await generateDueRecurringExpenses('h1', new Date(2026, 9, 8), new Date(2026, 9, 8));
        expect(set).toHaveBeenCalledOnce();
        const value = [...saved.values()][0];
        expect(new Date(value.date).getDate()).toBe(1);
        expect(new Date(value.date).getMonth()).toBe(9);
        expect(value).toMatchObject({ recurringMonth: '2026-10', amount: 800, payerId: 'u1', splitAmong: ['u1', 'u2'] });
    });
    it('respects start/end dates and already-generated legacy entries', async () => {
        getDocs.mockResolvedValueOnce(snapshot([['old', rule], ['future', { ...rule, startMonth: '2026-11' }], ['ended', { ...rule, endMonth: '2026-09' }]]))
            .mockResolvedValueOnce(snapshot([['random-id', { recurringId: 'old', recurringMonth: '2026-10' }]]));
        await generateDueRecurringExpenses('h1', new Date(2026, 9, 1), new Date(2026, 9, 1));
        expect(runTransaction).not.toHaveBeenCalled();
    });
    it('preserves the common account destination on generated expenses', async () => {
        const common = { ...rule, chargeTo: 'common' };
        getDocs.mockResolvedValueOnce(snapshot([['r1', common]])).mockResolvedValueOnce(snapshot([]));
        const set = vi.fn();
        runTransaction.mockImplementation(async (_, action) => action({ get: async ref => ref.startsWith('recurringExpenses/') ? { exists: () => true, data: () => common } : { exists: () => false }, set }));
        await generateDueRecurringExpenses('h1', new Date(2026, 8, 1), new Date(2026, 8, 28));
        expect(set).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ chargeTo: 'common', payerId: 'u1', amount: 800 }));
    });
    it.each(['legacy-id', 'recurring_h1_r1_2026-10'])('keeps deleted occurrence %s out of generation and preserves the next month', async expenseId => {
        const rulePath = 'recurringExpenses/r1';
        const expensePath = 'expenses/' + expenseId;
        const records = new Map([
            [rulePath, rule],
            [expensePath, { ...rule, recurringId: 'r1', recurringMonth: '2026-10' }],
        ]);
        getDocs.mockImplementation(async ([type]) => type === 'recurringExpenses'
            ? snapshot([['r1', records.get(rulePath)]]) : snapshot([]));
        runTransaction.mockImplementation(async (_, action) => action({
            get: async ref => ({ exists: () => records.has(ref), data: () => records.get(ref) }),
            set: (ref, value) => records.set(ref, value),
            update: (ref, changes) => records.set(ref, { ...records.get(ref), ...changes }),
            delete: ref => records.delete(ref),
        }));

        await deleteExpenseRecord('h1', expenseId);
        expect(records.get(rulePath).skippedMonths).toEqual(['2026-10']);
        expect(records.has(expensePath)).toBe(false);
        await generateDueRecurringExpenses('h1', new Date(2026, 9, 15), new Date(2026, 9, 15));
        expect(records.has('expenses/recurring_h1_r1_2026-10')).toBe(false);
        await generateDueRecurringExpenses('h1', new Date(2026, 10, 15), new Date(2026, 10, 15));
        expect(records.get('expenses/recurring_h1_r1_2026-11')).toMatchObject({ recurringId: 'r1', amount: 800 });
    });
});
