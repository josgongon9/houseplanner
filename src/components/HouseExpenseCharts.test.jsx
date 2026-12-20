import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import HouseExpenseCharts from './HouseExpenseCharts';

const months = [
    { name: 'ene', period: 'enero 2026', food: 12, absoluteTotal: 20 },
    { name: 'feb', period: 'febrero 2026', food: 0, absoluteTotal: 0 },
    { name: 'mar', period: 'marzo 2026', food: 22.05, absoluteTotal: 30 },
];

it('shows monthly values immediately and zooms each chart independently', () => {
    render(<HouseExpenseCharts months={months} categories={[{ id: 'food', name: 'Comida', color: 'green' }]} />);
    const categories = within(screen.getByRole('region', { name: 'Gasto por categoría' }));
    const totals = within(screen.getByRole('region', { name: 'Gasto total por mes' }));
    const march = categories.getByRole('button', { name: /marzo 2026 · Comida 22,05/ });
    fireEvent.focus(march);
    expect(categories.getByText('22,05 €')).toBeVisible();
    fireEvent.keyDown(march, { key: 'Escape' });
    expect(categories.queryByText('22,05 €')).toBeNull();
    fireEvent.change(categories.getByRole('slider', { name: 'Mes inicial' }), { target: { value: '1' } });
    expect(categories.getAllByRole('button')).toHaveLength(2);
    expect(totals.getAllByRole('button')).toHaveLength(3);
    fireEvent.change(categories.getByRole('slider', { name: 'Mes final' }), { target: { value: '0' } });
    expect(categories.getByRole('button')).toHaveAccessibleName(/febrero 2026 · Comida 0,00/);
});

it('keeps the total for a single month even without a category selection', () => {
    render(<HouseExpenseCharts months={months.slice(0, 1)} categories={[]} />);
    expect(screen.getByRole('button', { name: /enero 2026 · Total 20,00/ })).toBeVisible();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByText('Sin categorías seleccionadas.')).toBeVisible();
});

it('links the distribution to a selected month and shows the remaining expenses', () => {
    render(<HouseExpenseCharts months={months} categories={[{ id: 'food', name: 'Comida', color: 'green' }]} />);
    const breakdown = () => within(screen.getByRole('region', { name: 'Distribución del gasto' }));
    expect(breakdown().getByRole('button', { name: /Comida 34,05.*68,1/ })).toBeVisible();
    expect(breakdown().getByRole('button', { name: /Resto de gastos 15,95.*31,9/ })).toBeVisible();
    const january = screen.getByRole('button', { name: /enero 2026 · Total/ });
    fireEvent.click(january);
    expect(january).toHaveAttribute('aria-pressed', 'true');
    expect(breakdown().getByRole('button', { name: /Comida 12,00.*60/ })).toBeVisible();
    fireEvent.click(breakdown().getByRole('button', { name: 'Ver todo el intervalo' }));
    expect(january).toHaveAttribute('aria-pressed', 'false');
    expect(breakdown().getByText('50,00 €')).toBeVisible();
});

it('uses the real monthly average, excludes future blanks and recalculates on zoom', () => {
    const rows = [...months, { name: 'abr', period: 'abril 2026', future: true, absoluteTotal: 0 }];
    render(<HouseExpenseCharts months={rows} categories={[{ id: 'food', name: 'Comida', color: 'green' }]} />);
    const totals = within(screen.getByRole('region', { name: 'Gasto total por mes' }));
    expect(totals.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByText('Media mensual').parentElement).toHaveTextContent('16,67 €');
    expect(screen.getByText(/Máximo · mar/).parentElement).toHaveTextContent('30,00 €');
    fireEvent.click(screen.getByRole('button', { name: 'Barras' }));
    expect(screen.getByRole('button', { name: 'Barras' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.focus(totals.getByRole('button', { name: /febrero 2026/ }));
    expect(totals.getByText(/vs. ene/)).toHaveTextContent('-20,00 € (-100 %)');
    fireEvent.change(totals.getByRole('slider', { name: 'Mes inicial' }), { target: { value: '1' } });
    expect(screen.getByText('Media mensual').parentElement).toHaveTextContent('15,00 €');
    expect(screen.getByText('Total del periodo').parentElement).toHaveTextContent('30,00 €');
});

it('isolates a category and restores the comparison without changing the total', () => {
    const series = [{ id: 'food', name: 'Comida', color: 'green' }, { id: 'gas', name: 'Gas', color: 'blue' }];
    render(<HouseExpenseCharts months={[{ ...months[0], gas: 8 }]} categories={series} />);
    const filters = within(screen.getByRole('group', { name: 'Comparar categorías' }));
    const chart = within(screen.getByRole('region', { name: 'Gasto por categoría' }));
    fireEvent.click(filters.getByRole('button', { name: /Gas/ }));
    expect(chart.getByRole('button')).toHaveAccessibleName(/enero 2026 · Gas 8,00/);
    expect(screen.getByText('Total del periodo').parentElement).toHaveTextContent('20,00 €');
    fireEvent.click(filters.getByRole('button', { name: 'Todas' }));
    expect(chart.getByRole('button')).toHaveAccessibleName(/Comida.*Gas/);
});
