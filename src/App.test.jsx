import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { onAuthStateChanged, onSnapshot } from './lib/firebase';

vi.mock('./lib/firebase', () => ({
    auth: {}, db: {}, onAuthStateChanged: vi.fn(), onSnapshot: vi.fn(),
    doc: (_, ...path) => path.join('/'), collection: (_, ...path) => path.join('/'),
    query: path => path, where: vi.fn(), orderBy: vi.fn(),
}));

const stored = (id, value) => ({ id, exists: () => true, data: () => value });

describe('App', () => {
    it('shows sign-in for anonymous visitors without reading household data', () => {
        onAuthStateChanged.mockImplementation((_, next) => { next(null); return () => {}; });
        render(<App />);
        expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
        expect(onSnapshot).not.toHaveBeenCalled();
    });

    it('offers retry instead of household creation after a read error', () => {
        onAuthStateChanged.mockImplementation((_, next) => { next({ uid: 'u' }); return () => {}; });
        onSnapshot.mockImplementation((path, next, error) => {
            if (path === 'users/u') next(stored('u', { householdId: 'h' }));
            else if (path === 'households/h') error();
            return () => {};
        });
        render(<App />);
        expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar tu hogar.');
        expect(screen.getByRole('button', { name: 'Reintentar' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Crear hogar' })).toBeNull();
    });

    it('opens Plan without the expense history and keeps one subscription across tab changes', async () => {
        onAuthStateChanged.mockImplementation((_, next) => { next({ uid: 'u' }); return () => {}; });
        onSnapshot.mockImplementation((path, options, callback) => {
            const next = typeof options === 'function' ? options : callback;
            if (path === 'users/u') next(stored('u', { householdId: 'h' }));
            else if (path === 'households/h') next(stored('h', { name: 'Hogar' }));
            else if (path === 'expenses') next({ docs: [stored('e', {
                title: 'Pan', category: 'groceries', date: new Date().toISOString(), amount: 2, splitAmong: ['u'], payerId: 'u',
            })] });
            else if (path === 'users') next({ docs: [stored('u', { displayName: 'Alex' })] });
            else next({ docs: [], metadata: { fromCache: false } });
            return () => {};
        });
        const reads = path => onSnapshot.mock.calls.filter(([name]) => name === path).length;
        render(<App />);
        await screen.findByRole('heading', { name: /Plan semanal/ }, { timeout: 5000 });
        expect(reads('expenses')).toBe(0);
        expect(reads('users')).toBe(0);
        expect(reads('households/h/bankExpenseImports')).toBe(0);
        expect(reads('recurringExpenses')).toBe(1);
        fireEvent.pointerDown(screen.getByRole('link', { name: 'Gastos' }), { button: 0 });
        expect(reads('expenses')).toBe(1);
        expect(reads('households/h/bankExpenseImports')).toBe(1);
        expect(screen.getByRole('heading', { name: /Plan semanal/ })).toBeVisible();
        for (const tab of ['Gastos', 'Comidas', 'Gastos']) {
            fireEvent.click(screen.getByRole('link', { name: tab }));
            await screen.findByRole('heading', { name: tab }, { timeout: 5000 });
        }
        expect(await screen.findByRole('button', { name: 'Pan' })).toBeVisible();
        expect(reads('expenses')).toBe(1);
        expect(reads('users')).toBe(1);
        expect(reads('households/h/bankExpenseImports')).toBe(1);
    }, 12000);
});
