import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import Finances from './Finances';

vi.mock('../context/StoreContext', () => ({ useStore: () => ({ user: { uid: 'u1' } }) }));

const budget = {
    incomeCategories: ['Salario', 'Acciones'],
    expenseCategories: ['Comida'],
    monthly: {
        0: { incomes: { Acciones: 70, Salario: 1000 }, expenses: { Comida: 50 } },
        1: { expenses: { Comida: 75 } },
    },
};
const sales = [
    { id: 's1', date: '2026-01-10', company: 'A', buyAmount: 100, sellAmount: 200, profit: 100 },
    { id: 's2', date: '2026-01-11', company: 'B', buyAmount: '100', sellAmount: '70', profit: '-30' },
];

function fixture(operations = { sale: sales }) {
    const repository = {
        watchBudget: vi.fn((user, year, data) => { data(budget); return () => {}; }),
        watchOperations: vi.fn((user, type, data) => { data(operations[type] ?? []); return () => {}; }),
        updateBudget: vi.fn(async (user, year, update) => update(budget)),
        saveOperation: vi.fn().mockResolvedValue(undefined),
        saveBalance: vi.fn().mockResolvedValue(undefined),
        removeOperation: vi.fn().mockResolvedValue(undefined),
    };
    return { repository, ...render(<Finances repository={repository} />) };
}

describe('Finanzas', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 9, 19, 12));
    });
    afterEach(() => vi.useRealTimers());

    it('shows automatic gains and losses and renders legacy amounts stored as text', () => {
        fixture();
        fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '0' } });
        const stockLines = screen.getAllByText('Acciones').map(label => label.closest('li'));
        expect(within(stockLines[0]).getByText('100,00 €')).toBeInTheDocument();
        expect(within(stockLines[1]).getByText('30,00 €')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Inversiones' }));
        expect(screen.getByText('Resultado de ventas').parentElement).toHaveTextContent('+70,00 €');
        const gains = screen.getByText('Plusvalías').parentElement;
        const losses = screen.getByText('Pérdidas').parentElement;
        expect(gains).toHaveTextContent('+100,00 €');
        expect(gains).toHaveAttribute('data-tone', 'positive');
        expect(losses).toHaveTextContent('-30,00 €');
        expect(losses).toHaveAttribute('data-tone', 'negative');
    });

    it('starts on global totals and filters both lists by year without switching the budget', () => {
        const { repository } = fixture({
            sale: [...sales, { id: 's3', date: '2025-03-01', company: 'C', buyAmount: 20, sellAmount: 10 }],
            dividend: [
                { id: 'd1', date: '2025-04-12', amount: 1.12, company: 'D' },
                { id: 'd2', date: '2026-03-24', amount: 2, company: 'E' },
            ],
        });
        const click = name => fireEvent.click(screen.getByRole('button', { name }));
        click('Inversiones');
        expect(screen.getByRole('region', { name: 'Resumen global' })).toHaveTextContent('+63,12 €');
        expect(screen.getByRole('button', { name: 'Editar venta C' })).toBeVisible();
        click(/^2025/);
        expect(screen.getByRole('region', { name: 'Resumen de 2025' })).toHaveTextContent('-8,88 €');
        expect(screen.queryByRole('button', { name: 'Editar venta A' })).toBeNull();
        click(/^Dividendos/);
        expect(screen.getByRole('button', { name: 'Editar dividendo D' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Editar dividendo E' })).toBeNull();
        click('Año siguiente');
        expect(screen.getByRole('region', { name: 'Resumen de 2026' })).toHaveTextContent('+72,00 €');
        click('Global');
        expect(screen.getAllByRole('button', { name: /^Editar dividendo/ })).toHaveLength(2);
        expect(repository.watchBudget).toHaveBeenCalledOnce();
        expect(repository.watchOperations).toHaveBeenCalledTimes(2);
    });

    it('distinguishes positive, negative and zero balances in monthly and annual views', () => {
        fixture();
        const summary = screen.getByRole('region', { name: 'Resumen del presupuesto' });
        const balance = within(summary).getByRole('heading', { name: 'Balance' }).parentElement;
        expect(balance).toHaveTextContent('0,00 €');
        expect(balance).not.toHaveAttribute('data-tone');
        fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '1' } });
        expect(balance).toHaveTextContent('-75,00 €');
        expect(balance).toHaveAttribute('data-tone', 'negative');
        fireEvent.click(screen.getByRole('button', { name: 'Anual' }));
        expect(balance).toHaveAttribute('data-tone', 'positive');
        expect(within(screen.getByRole('row', { name: /enero/ })).getByText(/^\+1020,00/)).toHaveAttribute('data-tone', 'positive');
        expect(within(screen.getByRole('row', { name: /febrero/ })).getByText(/^-75,00/)).toHaveAttribute('data-tone', 'negative');
    });

    it('loads the new year without displaying editable data from the previous one', () => {
        const { repository } = fixture();
        repository.watchBudget.mockImplementation(() => () => {});
        fireEvent.click(screen.getByRole('button', { name: 'Año siguiente' }));
        expect(screen.getByRole('status')).toHaveTextContent('Cargando datos');
        expect(screen.queryByRole('textbox', { name: /Salario/ })).not.toBeInTheDocument();
        const [, year, onData] = repository.watchBudget.mock.lastCall;
        expect(year).toBe(2027);
        act(() => onData({ incomeCategories: ['Salario'], expenseCategories: [], monthly: {} }));
        expect(screen.getByRole('textbox', { name: /Salario/ })).toHaveValue('');
        expect(repository.watchOperations.mock.calls.map(call => call[1])).toEqual(['sale', 'dividend']);
    });

    it('only subscribes to the active accounts view', () => {
        const { repository } = fixture();
        const unsubscribe = vi.fn();
        repository.watchOperations.mockImplementationOnce((user, type, data) => { data([]); return unsubscribe; });
        fireEvent.click(screen.getByRole('button', { name: 'Cuentas' }));
        expect(repository.watchOperations.mock.lastCall[1]).toBe('balance');
        expect(screen.queryByRole('group', { name: 'Año de finanzas' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Cuenta remunerada' }));
        expect(unsubscribe).toHaveBeenCalledOnce();
        expect(screen.getByRole('group', { name: 'Año de finanzas' })).toBeVisible();
        expect(repository.watchOperations.mock.lastCall[1]).toBe('savings');
        fireEvent.click(screen.getByRole('button', { name: 'Presupuesto' }));
        expect(unsubscribe).toHaveBeenCalledOnce();
    });

    it('saves a first balance for today, keeping input when saving fails', async () => {
        const { repository } = fixture();
        repository.saveBalance.mockRejectedValueOnce(new Error('offline'));
        const click = name => fireEvent.click(screen.getByRole('button', { name }));
        click('Cuentas');
        expect(screen.getByText(/Registra tu primer saldo/)).toBeVisible();
        click('Registrar saldo');
        const field = screen.getByLabelText('Dinero total (€)');
        fireEvent.change(field, { target: { value: '1.234,56' } });
        click('Guardar saldo');
        expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar');
        expect(field).toHaveValue('1.234,56');
        click('Guardar saldo');
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(repository.saveBalance).toHaveBeenCalledWith('u1', '2026-10-19', 1234.56);
        expect(repository.saveOperation).not.toHaveBeenCalled();
        expect(repository.updateBudget).not.toHaveBeenCalled();
    });

    it('warns before replacing a day, edits a zero balance and confirms deletion', async () => {
        const { repository } = fixture({ balance: [{ id: 'b1', date: '2026-10-18', amount: 0 }] });
        const click = name => fireEvent.click(screen.getByRole('button', { name }));
        click('Cuentas');
        click('Registrar saldo');
        fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-10-18' } });
        expect(screen.getByRole('status')).toHaveTextContent('Se sustituirá el saldo de 0,00 €');
        fireEvent.change(screen.getByLabelText('Dinero total (€)'), { target: { value: '-5,75' } });
        click('Actualizar saldo');
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(repository.saveBalance).toHaveBeenCalledWith('u1', '2026-10-18', -5.75);
        click(/^Editar saldo del/);
        expect(screen.getByLabelText('Dinero total (€)')).toHaveValue('0,00');
        expect(screen.getByLabelText('Fecha')).toBeDisabled();
        click('Cancelar');
        click(/^Eliminar saldo del/);
        expect(repository.removeOperation).not.toHaveBeenCalled();
        click('Eliminar');
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(repository.removeOperation).toHaveBeenCalledWith('u1', 'b1');
    });

    it('filters the chart, variation and history together and allows keyboard navigation', () => {
        fixture({ balance: [
            { date: '2026-10-18', amount: 90 }, { date: '2025-01-01', amount: 30 }, { date: '2026-10-01', amount: 100 },
        ] });
        fireEvent.click(screen.getByRole('button', { name: 'Cuentas' }));
        const summary = screen.getByRole('region', { name: 'Evolución del saldo' });
        expect(summary).toHaveTextContent('+60,00 €');
        const chart = screen.getByRole('slider');
        fireEvent.keyDown(chart, { key: 'ArrowLeft' });
        expect(chart).toHaveAttribute('aria-valuenow', '2');
        expect(chart.getAttribute('aria-valuetext')).toContain('100,00');
        fireEvent.click(screen.getByRole('button', { name: '1 mes' }));
        expect(summary).toHaveTextContent('-10,00 €');
        expect(summary).toHaveTextContent('-10 %');
        expect(screen.getByRole('slider')).toHaveAttribute('aria-valuemax', '2');
        expect(screen.getAllByRole('button', { name: /^Editar saldo del/ })).toHaveLength(2);
    });

    it('shows a budget load error with retry while investment operations stay available', () => {
        const { repository } = fixture();
        repository.watchBudget.mockImplementationOnce((user, year, onData, onError) => { onError(new Error('offline')); return () => {}; });
        fireEvent.click(screen.getByRole('button', { name: 'Año siguiente' }));
        expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar');
        fireEvent.click(screen.getByRole('button', { name: 'Inversiones' }));
        expect(screen.getByRole('button', { name: 'Añadir venta' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Presupuesto' }));
        fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
        expect(screen.getByLabelText('Mes')).toBeInTheDocument();
    });

    it('keeps decimal input in a draft and saves edits together without persisting automatic values', async () => {
        const { repository } = fixture();
        fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '0' } });
        const salary = screen.getByRole('textbox', { name: /Salario, ingresos/ });
        fireEvent.change(salary, { target: { value: '1200,' } });
        expect(salary).toHaveValue('1200,');
        fireEvent.change(salary, { target: { value: '1200,50' } });
        expect(repository.updateBudget).not.toHaveBeenCalled();
        const summary = screen.getByRole('region', { name: 'Resumen del presupuesto' });
        expect(summary).toHaveTextContent('+1220,50 €');
        fireEvent.click(screen.getByRole('button', { name: 'Anual' }));
        expect(summary).toHaveTextContent('+1145,50 €');
        fireEvent.click(screen.getByRole('button', { name: 'enero' }));
        fireEvent.click(screen.getByRole('button', { name: 'Guardar importes' }));
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Importes guardados'));
        const [userId, year, update] = repository.updateBudget.mock.lastCall;
        expect([userId, year]).toEqual(['u1', 2026]);
        expect(update(budget).monthly[0]).toEqual({ incomes: { Acciones: 70, Salario: 1200.5 }, expenses: { Comida: 50 } });
    });

    it('saves an edited sale in its date year and keeps the result in whole cents', async () => {
        const { repository } = fixture();
        fireEvent.click(screen.getByRole('button', { name: 'Inversiones' }));
        fireEvent.click(screen.getByRole('button', { name: 'Editar venta A' }));
        const dialog = within(screen.getByRole('dialog', { name: 'Editar venta' }));
        fireEvent.change(dialog.getByLabelText('Fecha'), { target: { value: '2025-12-31' } });
        fireEvent.change(dialog.getByLabelText('Compra (€)'), { target: { value: '0.30' } });
        fireEvent.change(dialog.getByLabelText('Venta (€)'), { target: { value: '0.10' } });
        fireEvent.click(dialog.getByRole('button', { name: 'Actualizar' }));
        await waitFor(() => expect(repository.saveOperation).toHaveBeenCalledWith('u1', expect.objectContaining({
            date: '2025-12-31', year: 2025, profit: -0.2,
        }), 's1'));
    });
});
