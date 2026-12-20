import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onSnapshot } from '../lib/firebase';
import useExpenseHistory from './useExpenseHistory';

vi.mock('../lib/firebase', () => ({
    db: {}, collection: (_, name) => name, query: (...args) => args,
    where: (_, __, value) => value, orderBy: vi.fn(), onSnapshot: vi.fn(),
}));

const snapshot = id => {
    const doc = { id, data: () => ({}) };
    return { docs: [doc], docChanges: () => [{ doc, oldIndex: 0, newIndex: 0 }] };
};

describe('Household expense subscriptions', () => {
    let calls;
    afterEach(() => {
        localStorage.removeItem('houseplanner.lastExpenses');
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });
    beforeEach(() => {
        calls = [];
        onSnapshot.mockImplementation(([name, home], next, error) => {
            const stop = vi.fn();
            calls.push({ name, home, next, error, stop });
            return stop;
        });
    });

    it('defers history until the first visit and keeps it live without repeated downloads', () => {
        const { result, rerender, unmount } = renderHook(open => useExpenseHistory('u', 'home', open), { initialProps: false });
        expect(calls).toHaveLength(0);
        rerender(true);
        expect(calls.map(call => call.name)).toEqual(['expenses', 'users']);
        act(() => calls[0].next(snapshot('item')));
        expect(result.current.expensesLoading).toBe(true);
        act(() => calls[1].next(snapshot('member')));
        expect(result.current.expensesLoading).toBe(false);
        rerender(false);
        act(() => calls[0].next(snapshot('updated')));
        rerender(true);
        expect(result.current.expenses).toEqual([{ id: 'updated' }]);
        expect(calls).toHaveLength(2);
        unmount();
        calls.forEach(call => expect(call.stop).toHaveBeenCalledOnce());
    });

    it('reuses subscriptions started on press and remembers only actual visits', () => {
        const view = renderHook(open => useExpenseHistory('u', 'home', open), { initialProps: false });
        act(() => view.result.current.prepareExpenses());
        expect(calls).toHaveLength(2);
        expect(localStorage.getItem('houseplanner.lastExpenses')).toBeNull();
        view.rerender(true);
        expect(calls).toHaveLength(2);
        view.unmount();
        vi.useFakeTimers();
        const next = renderHook(open => useExpenseHistory('u', 'home', open), { initialProps: false });
        expect(calls).toHaveLength(2);
        act(() => vi.advanceTimersByTime(1600));
        expect(calls).toHaveLength(4);
        next.rerender(true);
        expect(calls).toHaveLength(4);
    });

    it('cancels speculative reads when switching account and skips data-saving connections', () => {
        vi.useFakeTimers();
        localStorage.setItem('houseplanner.lastExpenses', JSON.stringify({ scope: 'u/home', time: Date.now() }));
        const view = renderHook(user => useExpenseHistory(user, 'home', false), { initialProps: 'u' });
        view.rerender('other');
        act(() => vi.advanceTimersByTime(2000));
        expect(calls).toHaveLength(0);
        vi.stubGlobal('navigator', { connection: { saveData: true } });
        view.rerender('u');
        act(() => vi.advanceTimersByTime(2000));
        expect(calls).toHaveLength(0);
        act(() => view.result.current.prepareExpenses());
        expect(calls).toHaveLength(2);
    });

    it('avoids reading a history last visited more than a week ago', () => {
        vi.useFakeTimers();
        localStorage.setItem('houseplanner.lastExpenses', JSON.stringify({ scope: 'u/home', time: Date.now() - 8 * 86400000 }));
        renderHook(() => useExpenseHistory('u', 'home', false));
        act(() => vi.advanceTimersByTime(2000));
        expect(calls).toHaveLength(0);
    });

    it('rejects stale household results and allows retry after a load error', () => {
        const { result, rerender } = renderHook(home => useExpenseHistory('u', home, true), { initialProps: 'a' });
        act(() => calls[0].next(snapshot('old')));
        rerender('b');
        expect(calls[0].stop).toHaveBeenCalledOnce();
        expect(calls[2].home).toBe('b');
        act(() => calls[0].next(snapshot('late')));
        expect(result.current.expenses).toEqual([]);
        act(() => calls[2].error());
        act(() => calls[3].next(snapshot('member')));
        expect(result.current.expensesError).toBeTruthy();
        expect(result.current.expensesLoading).toBe(false);
        act(() => result.current.retryExpenses());
        expect(calls[2].stop).toHaveBeenCalledOnce();
        expect(result.current.expensesLoading).toBe(true);
        act(() => { calls[4].next({ docs: [] }); calls[5].next(snapshot('member')); });
        expect(result.current.expensesLoading).toBe(false);
        expect(result.current.expensesError).toBeFalsy();
        rerender(null);
        expect(result.current.householdMembers).toEqual([]);
        expect(calls[5].stop).toHaveBeenCalledOnce();
    });
});
