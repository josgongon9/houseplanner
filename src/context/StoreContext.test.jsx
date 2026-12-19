import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider, useStore } from './StoreContext';
import { addDoc, getDocs, onAuthStateChanged, onSnapshot, runTransaction, writeBatch } from '../lib/firebase';
import { generateDueRecurringExpenses } from '../lib/recurringExpenses';

vi.mock('../lib/firebase', () => ({
    db: {}, auth: {}, googleProvider: {},
    collection: (_, name) => name,
    doc: (_, ...path) => path.join('/'),
    query: (...args) => args,
    where: vi.fn(), orderBy: vi.fn(), getDocs: vi.fn(),
    addDoc: vi.fn(), runTransaction: vi.fn(), writeBatch: vi.fn(), onSnapshot: vi.fn(), onAuthStateChanged: vi.fn(),
}));
vi.mock('../lib/recurringExpenses', async load => ({
    ...await load(),
    generateDueRecurringExpenses: vi.fn(),
}));

const storedDoc = (id, data) => ({ id, data: () => data, exists: () => true });

describe('Household expense settings and recurring rules', () => {
    let receiveRules;
    let receiveMenu;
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
        onSnapshot.mockImplementation((ref, callback, next) => {
            if (ref === 'users/u1') callback(storedDoc('u1', { householdId: 'h1' }));
            else if (ref === 'households/h1') callback(storedDoc('h1', household));
            else if (ref[0] === 'menu') receiveMenu = next;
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

    it('checks pending stock once on server confirmation without fetching both collections again', async () => {
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
        const docs = [
            storedDoc('h1_done', { date: '2021-01-01', processed: true }),
            storedDoc('h1_pending', { date: '2021-01-02', mealId: 'm1' }),
        ];
        const transaction = { get: vi.fn().mockResolvedValue(storedDoc('h1_pending', { processed: true })), update: vi.fn() };
        runTransaction.mockImplementation((_, run) => run(transaction));
        const cached = { docs, metadata: { fromCache: true } };
        act(() => receiveMenu(cached));
        expect(result.current.menu.pending.mealId).toBe('m1');
        expect(runTransaction).not.toHaveBeenCalled();
        const confirmed = { docs, metadata: { fromCache: false }, docChanges: () => [] };
        await act(async () => receiveMenu(confirmed));
        await act(async () => receiveMenu(confirmed));
        expect(runTransaction).toHaveBeenCalledOnce();
        expect(transaction.get).toHaveBeenCalledExactlyOnceWith('menu/h1_pending');
        expect(transaction.update).not.toHaveBeenCalled();
        expect(getDocs).not.toHaveBeenCalled();
    });

    it('updates only changed menu slots and preserves unmodified entries', () => {
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
        const metadata = { fromCache: true };
        const first = storedDoc('h1_first', { mealId: 'm1' });
        const second = storedDoc('h1_second', { mealId: 'm2' });
        act(() => receiveMenu({ docs: [first, second], metadata }));
        const before = result.current.menu;
        act(() => receiveMenu({ metadata, docChanges: () => [
            { type: 'removed', doc: first },
            { type: 'added', doc: storedDoc('h1_third', { meals: [] }) },
        ] }));
        expect(result.current.menu).toEqual({ second: { mealId: 'm2' }, third: { meals: [] } });
        expect(result.current.menu.second).toBe(before.second);
        expect(before.first.mealId).toBe('m1');
    });

    it('keeps household subscriptions when only preferences change', () => {
        renderHook(() => useStore(), { wrapper: StoreProvider });
        const calls = onSnapshot.mock.calls;
        const count = calls.length;
        act(() => calls.find(([path]) => path === 'users/u1')[1](storedDoc('u1', { householdId: 'h1', financeEnabled: true })));
        act(() => calls.find(([path]) => path === 'households/h1')[1](storedDoc('h1', { houseStatsCategories: ['GAS'] })));
        expect(onSnapshot).toHaveBeenCalledTimes(count);
    });

    it('clears the previous plan and rules before receiving the new household', () => {
        recurringRules = [storedDoc('r1', { householdId: 'h1' })];
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
        const profile = onSnapshot.mock.calls.find(([path]) => path === 'users/u1')[1];
        const oldHome = onSnapshot.mock.calls.find(([path]) => path === 'households/h1')[1];
        act(() => receiveMenu({ docs: [storedDoc('h1_first', { mealId: 'm1' })], metadata: { fromCache: true } }));
        expect(result.current.menu.first).toBeDefined();
        let nextHome;
        onSnapshot.mockImplementationOnce((path, next) => { nextHome = next; return () => {}; });
        act(() => profile(storedDoc('u1', { householdId: 'h2' })));
        act(() => oldHome(storedDoc('h1', {})));
        expect(result.current.isLoading).toBe(true);
        expect(result.current.household).toBeNull();
        expect(result.current.menu).toEqual({});
        expect(result.current.recurringExpenses).toEqual([]);
        recurringRules = [];
        act(() => nextHome(storedDoc('h2', { id: 'legacy-id' })));
        expect(result.current.household.id).toBe('h2');
        expect(result.current.isLoading).toBe(false);
    });

    it('finishes loading when the active household no longer exists', () => {
        onSnapshot.mockImplementationOnce((path, next) => {
            next(storedDoc('u1', { householdId: 'deleted' }));
            return () => {};
        }).mockImplementationOnce((path, next) => {
            next({ exists: () => false });
            return () => {};
        });
        const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
        expect(result.current.household).toBeNull();
        expect(result.current.isLoading).toBe(false);
        expect(result.current.loadError).toBe('');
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
