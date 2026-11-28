import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider, useStore } from './StoreContext';
import { addDoc, getDocs, onAuthStateChanged, onSnapshot, writeBatch } from '../lib/firebase';
import { generateDueRecurringExpenses } from '../lib/recurringExpenses';

vi.mock('../lib/firebase', () => ({
    db: {}, auth: {}, googleProvider: {},
    collection: (_, name) => name,
    doc: (_, ...path) => path.join('/'),
    query: (...args) => args,
    where: vi.fn(), orderBy: vi.fn(), getDocs: vi.fn(),
    addDoc: vi.fn(), writeBatch: vi.fn(), onSnapshot: vi.fn(), onAuthStateChanged: vi.fn(),
}));
vi.mock('../lib/recurringExpenses', async load => ({
    ...await load(),
    generateDueRecurringExpenses: vi.fn(),
}));

const storedDoc = (id, data) => ({ id, data: () => data, exists: () => true });

describe('Household expense settings and recurring rules', () => {
    let receiveRules;
    let household;
    let recurringRules;

    beforeEach(() => {
        vi.resetAllMocks();
        household = {};
        recurringRules = [];
        getDocs.mockResolvedValue({ docs: [] });
        generateDueRecurringExpenses.mockResolvedValue(undefined);
        onAuthStateChanged.mockImplementation((_, callback) => {
            callback({ uid: 'u1' });
            return () => {};
        });
        onSnapshot.mockImplementation((ref, callback) => {
            if (ref === 'users/u1') callback(storedDoc('u1', { householdId: 'h1' }));
            else if (ref === 'households/h1') callback(storedDoc('h1', household));
            else if (ref[0] === 'recurringExpenses') {
                receiveRules = callback;
                callback({ docs: recurringRules });
            } else callback({ docs: [] });
            return () => {};
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('removes one default category and preserves the other defaults and chart selections', async () => {
        recurringRules = [storedDoc('r1', { category: 'GAS' }), storedDoc('r2', { category: 'LUZ' })];
        const batch = { update: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
        writeBatch.mockReturnValue(batch);
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });

        await act(async () => result.current.deleteExpenseCategory('GAS'));

        const [houseRef, changes] = batch.update.mock.calls[0];
        expect(houseRef).toBe('households/h1');
        expect(changes.expenseCategories.map(category => category.id)).toEqual([
            'groceries', 'dining', 'transport', 'home', 'settlement', 'AGUA', 'LUZ', 'other',
        ]);
        expect(changes.houseStatsCategories).toEqual(['LUZ', 'AGUA']);
        expect(batch.update).toHaveBeenCalledWith('recurringExpenses/r1', { category: 'other' });
        expect(batch.update).not.toHaveBeenCalledWith('recurringExpenses/r2', expect.anything());
        expect(batch.commit).toHaveBeenCalledOnce();
    });

    it('saves one rule and retries generation after the saved rule arrives', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
        vi.setSystemTime(new Date(2026, 10, 26));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        addDoc.mockResolvedValue({ id: 'r1' });
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
        await act(async () => {});
        generateDueRecurringExpenses.mockClear();
        generateDueRecurringExpenses.mockRejectedValueOnce(new Error('Sin conexión'));

        await act(async () => expect(await result.current.addRecurringExpense({
            title: 'Gas', amount: 33, category: 'GAS', splitAmong: ['u1'], startMonth: '2026-11',
        })).toBe('r1'));
        await act(async () => receiveRules({ docs: [storedDoc('r1', addDoc.mock.calls[0][1])] }));
        expect(generateDueRecurringExpenses).toHaveBeenCalledOnce();
        await act(async () => vi.advanceTimersByTimeAsync(60000));
        expect(generateDueRecurringExpenses).toHaveBeenCalledTimes(2);
        expect(addDoc).toHaveBeenCalledOnce();
    });

    it('saves the registration time separately from the expense date', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-28T15:05:00.000Z'));
        addDoc.mockResolvedValue({ id: 'expense' });
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
        await act(async () => result.current.addExpense('Compra', 5, 'groceries', 'u1', ['u1'], 'equal', {}, '2026-10-01'));
        expect(addDoc).toHaveBeenCalledExactlyOnceWith('expenses', expect.objectContaining({
            date: '2026-10-01', createdAt: '2026-11-28T15:05:00.000Z',
        }));
    });
});
