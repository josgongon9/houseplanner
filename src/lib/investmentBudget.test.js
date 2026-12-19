import { describe, expect, it } from 'vitest';
import { changeBudgetCategory, investmentHistory, recordYear, replaceBudgetAmounts, stockTotals, withInvestmentBudget } from './investmentBudget';

describe('Investment gains and losses', () => {
    it('reconciles all years, separating dividends from the return on sales', () => {
        const { global, years } = investmentHistory([
            { date: '2026-03-04', buyAmount: 40000, profit: 4549.48 },
            { date: '2026-02-14', buyAmount: '493.36', profit: '-420' },
            { year: 2025, buyAmount: 39173.20, profit: 6082.45 },
        ], [{ year: 2026, amount: 20.29 }, { year: 2025, amount: '53.93' }]);
        expect(global).toMatchObject({ invested: 79666.56, netSales: 10211.93, income: 74.22, total: 10286.15 });
        expect(global.roi).toBeCloseTo(12.82, 2);
        expect(years[0]).toMatchObject({ year: 2026, invested: 40493.36, netSales: 4129.48, income: 20.29, total: 4149.77 });
        expect(years[0].roi).toBeCloseTo(10.2, 2);
        expect(years[1]).toMatchObject({ year: 2025, total: 6136.38 });
    });

    it('includes undated movements and leaves ROI undefined when there is no purchase amount', () => {
        const { global, years } = investmentHistory([{ profit: -3 }], [{ year: 2025, amount: 2 }]);
        expect(global).toMatchObject({ total: -1, roi: null });
        expect(years[0]).toMatchObject({ year: 2025, income: 2, total: 2, roi: null });
        expect(years[1]).toMatchObject({ year: 0, netSales: -3 });
    });

    it('separates gains and losses without floating point drift', () => {
        expect(stockTotals([{ profit: 0.1 }, { profit: 0.2 }, { profit: -0.15 }, { profit: 0 }]))
            .toEqual({ gains: 0.3, losses: 0.15, total: 0.15 });
        expect(stockTotals([])).toEqual({ gains: 0, losses: 0, total: 0 });
        expect(stockTotals([{ profit: -30 }])).toEqual({ gains: 0, losses: 30, total: -30 });
    });

    it('only assigns valid investment dates from the selected year to each month', () => {
        const result = withInvestmentBudget({}, [
            { date: '2025-12-31', profit: 10 }, { date: '2026-02-29', profit: 8 },
            { date: '2026-12-01', profit: -3.2 }, { date: '2026-12-15T10:00:00Z', profit: 1.5 },
        ], [{ date: '2025-12-04', amount: 7 }, { date: '2026-12-05', amount: 0.06 }], 2026);
        expect(result.monthly[11]).toEqual({ incomes: { Acciones: 1.5, Dividendos: 0.06 }, expenses: { Acciones: 3.2 } });
        expect(result.monthly[1].incomes.Acciones).toBe(0);
    });

    it('replaces legacy net income while preserving manual entries and dividends', () => {
        const saved = { incomeCategories: ['Salario', 'Acciones'], expenseCategories: ['Comida'], monthly: {
            0: { incomes: { Salario: 1000, Acciones: 70, Dividendos: 5 }, expenses: { Comida: 80 } },
        } };
        const budget = withInvestmentBudget(saved, [{ date: '2026-01-10', profit: 100 }, { date: '2026-01-15', profit: -30 }], [{ date: '2026-01-05', amount: 5 }]);
        expect(budget.monthly[0]).toEqual({ incomes: { Salario: 1000, Acciones: 100, Dividendos: 5 }, expenses: { Comida: 80, Acciones: 30 } });
        expect(budget.incomeCategories).toEqual(['Salario', 'Acciones', 'Dividendos']);
        expect(budget.expenseCategories).toEqual(['Comida', 'Acciones']);
        expect(saved.monthly[0].incomes.Acciones).toBe(70);
    });

    it('recalculates a sale moved to another month, changed to a loss, then deleted', () => {
        const original = withInvestmentBudget({}, [{ date: '2026-01-10', profit: 100 }], []);
        const edited = withInvestmentBudget(original, [{ date: '2026-02-10', profit: -20 }], []);
        expect(edited.monthly[0].incomes.Acciones).toBe(0);
        expect(edited.monthly[1].expenses.Acciones).toBe(20);
        const deleted = withInvestmentBudget(edited, [], []);
        expect(deleted.monthly[1].expenses.Acciones).toBe(0);
    });

    it('recalculates dividends moved between months and ignores stale stored dividend copies', () => {
        expect(recordYear({ date: '2025-12-31', year: 2026 })).toBe(2025);
        const raw = { monthly: { 0: { incomes: { Dividendos: 200, Salario: 1000 } } } };
        const budget = withInvestmentBudget(raw, [], [{ date: '2026-02-01', amount: 1.15 }, { date: '2026-02-05', amount: '2.30' }]);
        expect(budget.monthly[0].incomes.Dividendos).toBe(0);
        expect(budget.monthly[0].incomes.Salario).toBe(1000);
        expect(budget.monthly[1].incomes.Dividendos).toBe(3.45);
        expect(withInvestmentBudget(budget, [], []).monthly[1].incomes.Dividendos).toBe(0);
    });

    it('renames and deletes the original amounts while preserving other months and categories', () => {
        const data = { incomeCategories: ['Salario', 'Acciones', 'Extras'], monthly: { 0: { incomes: { Salario: 1000, Extras: 50 } } } };
        const renamed = changeBudgetCategory(data, 'incomes', { action: 'rename', name: 'Extras', nextName: 'Otros' });
        expect(renamed.monthly[0].incomes).toEqual({ Salario: 1000, Otros: 50 });
        const moved = changeBudgetCategory(renamed, 'incomes', { action: 'move', name: 'Otros', direction: -1 });
        expect(moved.incomeCategories).toEqual(['Otros', 'Acciones', 'Salario']);
        const updated = replaceBudgetAmounts(moved, [{ month: 1, group: 'incomes', name: 'Salario', amount: 1200 }]);
        const deleted = changeBudgetCategory(updated, 'incomes', { action: 'delete', name: 'Otros' });
        expect(deleted.monthly[0].incomes).toEqual({ Salario: 1000 });
        expect(deleted.monthly[1].incomes).toEqual({ Salario: 1200 });
        expect(() => changeBudgetCategory(deleted, 'incomes', { action: 'add', nextName: 'salario' })).toThrow('Ya existe');
        expect(() => replaceBudgetAmounts(deleted, [{ month: 1, group: 'incomes', name: 'Otros', amount: 50 }])).toThrow('ha cambiado');
    });
});
