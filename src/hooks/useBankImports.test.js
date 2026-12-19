import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useBankImports from './useBankImports';
import { onSnapshot } from '../lib/firebase';
vi.mock('../lib/firebase', () => ({ db: {}, collection: (_, ...parts) => parts.join('/'), onSnapshot: vi.fn() }));
vi.mock('../lib/bankImportRepository', () => ({ bankImportsPath: id => ['households', id, 'bankExpenseImports'] }));

describe('Household isolation of bank reports', () => {
    beforeEach(() => vi.resetAllMocks());
    it('drops the old household immediately and ignores late callbacks after switching or signing out', () => {
        const callbacks = [];
        const unsubscribe = vi.fn();
        onSnapshot.mockImplementation((path, next) => { callbacks.push(next); return unsubscribe; });
        const view = renderHook(({ home, user }) => useBankImports(home, user), { initialProps: { home: 'h1', user: 'u1' } });
        const snapshot = { docs: [{ id: 'report', data: () => ({ createdAt: '2026-09-19', entries: [] }) }] };
        act(() => callbacks[0](snapshot));
        expect(view.result.current.reports).toHaveLength(1);
        view.rerender({ home: 'h2', user: 'u1' });
        expect(view.result.current.reports).toEqual([]);
        act(() => callbacks[0](snapshot));
        expect(view.result.current.reports).toEqual([]);
        expect(unsubscribe).toHaveBeenCalledOnce();
        view.rerender({ home: undefined, user: undefined });
        act(() => callbacks[1](snapshot));
        expect(view.result.current.reports).toEqual([]);
    });
    it('applies changes in query order while showing the newest report first', () => {
        let next;
        onSnapshot.mockImplementation((_, callback) => { next = callback; return vi.fn(); });
        const view = renderHook(() => useBankImports('h1', 'u1'));
        const report = (id, createdAt) => ({ id, data: () => ({ createdAt, entries: [] }) });
        act(() => next({ docs: [report('a', '2026-01-01'), report('b', '2026-02-01')] }));
        const newest = view.result.current.reports[0];
        expect(newest.id).toBe('b');
        act(() => next({ docChanges: () => [{ oldIndex: 0, newIndex: 0, doc: report('a', '2026-03-01') }] }));
        expect(view.result.current.reports.map(item => item.id)).toEqual(['a', 'b']);
        expect(view.result.current.reports[1]).toBe(newest);
    });

    it('exposes permission errors instead of crashing the expense panel', () => {
        let fail;
        onSnapshot.mockImplementation((_, next, error) => { fail = error; return vi.fn(); });
        const view = renderHook(() => useBankImports('h1', 'u1'));
        act(() => fail(new Error('permission-denied')));
        expect(view.result.current.loading).toBe(false);
        expect(view.result.current.error).toContain('permisos');
    });
});
