import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import Planner from '../pages/Planner';
import * as StoreContext from '../context/StoreContext';

// Mock the context hook
vi.mock('../context/StoreContext', () => ({
    useStore: vi.fn(),
}));

describe('Planner Component', () => {
    const mockMeals = [
        { id: 'meal1', name: 'Lentejas', type: 'lunch', quantity: 10 },
        { id: 'meal2', name: 'Pollo', type: 'lunch', quantity: 10 },
        { id: 'meal3', name: 'Sopa', type: 'dinner', quantity: 10 },
    ];

    const mockMenu = {}; // Empty menu for starting tests

    // Mock current date to be a fixed value: Monday Jan 12, 2026
    const mockToday = new Date('2026-01-12T12:00:00Z');

    beforeAll(() => {
        vi.useFakeTimers();
        vi.setSystemTime(mockToday);
    });

    afterAll(() => {
        vi.useRealTimers();
    });

    it('shows both meals for every day and highlights today', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: {
                '2026-01-15-lunch': { mealId: 'meal2' },
                '2026-01-18-dinner': { meals: [{ mealId: 'meal3', portion: 1 }] },
            },
            household: { name: 'Mi Hogar' },
            setMenuItem: vi.fn(),
            isLoading: false
        });

        render(<Planner />);

        const today = screen.getByRole('region', { name: 'lunes 12' });
        const week = within(screen.getByRole('region', { name: 'Resto de la semana' }));
        expect(within(today).getByText('Hoy')).toBeInTheDocument();
        expect(week.getAllByRole('heading', { level: 2 })).toHaveLength(6);
        expect(week.getAllByRole('button')).toHaveLength(12);
        expect(week.getByRole('button', { name: /almuerzo, jueves 15: pollo/i })).toBeInTheDocument();
        expect(week.getByRole('button', { name: /cena, domingo 18: sopa/i })).toBeInTheDocument();
        expect(screen.getByText('Mi Hogar')).toBeInTheDocument();
    });

    it('shades only past dates and keeps previous meals read-only', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: { '2026-01-11-lunch': { mealId: 'meal1', processed: true } },
            setMenuItem: vi.fn(),
        });
        render(<Planner />);
        expect(screen.getByRole('region', { name: 'lunes 12' })).toHaveAttribute('data-past', 'false');
        fireEvent.click(screen.getByRole('button', { name: 'Mes' }));
        const yesterday = screen.getByRole('button', { name: /domingo 11 de enero/i });
        expect(yesterday).toHaveAttribute('data-past', 'true');
        expect(screen.getByRole('button', { name: /lunes 12 de enero/i })).toHaveAttribute('data-past', 'false');
        expect(screen.getByRole('button', { name: /martes 13 de enero/i })).toHaveAttribute('data-past', 'false');
        fireEvent.click(yesterday);
        const day = screen.getByRole('region', { name: 'domingo 11' });
        expect(day).toHaveAttribute('data-past', 'true');
        expect(within(day).getByText('Lentejas')).toBeVisible();
        expect(within(day).queryByRole('button')).toBeNull();
    });

    it('highlights affected turns and takes the user to the first stock warning', () => {
        StoreContext.useStore.mockReturnValue({
            meals: [{ ...mockMeals[0], quantity: 1 }],
            menu: {
                '2026-01-13-lunch': { mealId: 'meal1' },
                '2026-01-15-lunch': { mealId: 'meal1' },
                '2026-01-11-lunch': { mealId: 'meal1', processed: true },
            },
            setMenuItem: vi.fn(),
        });

        render(<Planner />);

        const summary = screen.getByRole('button', { name: '2 turnos con stock insuficiente' });
        expect(screen.getAllByText('Stock insuficiente', { exact: true })).toHaveLength(2);
        fireEvent.click(summary);
        expect(screen.getByRole('heading', { name: 'martes 13' })).toHaveFocus();
    });

    it('opens modal and auto-sets portion to 1.0 for first meal', async () => {
        const mockSetMenuItem = vi.fn();
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: mockMenu,
            setMenuItem: mockSetMenuItem,
            isLoading: false
        });

        render(<Planner />);

        // Today is 2026-01-12
        const lunchSlot = screen.getByRole('button', { name: /almuerzo, lunes 12: planificar/i });
        fireEvent.click(lunchSlot);

        // In the modal, find "Lentejas"
        const lentejasBtn = screen.getByText('Lentejas');
        fireEvent.click(lentejasBtn);

        // "COMIDAS SELECCIONADAS" should have 1.0
        expect(screen.getByDisplayValue('1')).toBeInTheDocument();
    });

    it('auto-sets portions to 0.5 when two meals are added', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: mockMenu,
            setMenuItem: vi.fn(),
            isLoading: false
        });

        render(<Planner />);
        fireEvent.click(screen.getByRole('button', { name: /almuerzo, lunes 12: planificar/i }));

        fireEvent.click(screen.getByText('Lentejas'));
        fireEvent.click(screen.getByText('Pollo'));

        const inputs = screen.getAllByDisplayValue('0.5');
        expect(inputs.length).toBe(2);
    });

    it('reverts back to 1.0 when one of two meals is removed', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: mockMenu,
            setMenuItem: vi.fn(),
            isLoading: false
        });

        render(<Planner />);
        fireEvent.click(screen.getByRole('button', { name: /almuerzo, lunes 12: planificar/i }));

        fireEvent.click(screen.getByText('Lentejas'));
        fireEvent.click(screen.getByText('Pollo'));

        fireEvent.click(screen.getByRole('button', { name: 'Reducir ración de Lentejas' }));

        // The remaining one should become 1.0
        expect(screen.getByDisplayValue('1')).toBeInTheDocument();
    });

    it('filters available meals in the modal based on search', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: mockMenu,
            setMenuItem: vi.fn(),
            isLoading: false
        });

        render(<Planner />);
        fireEvent.click(screen.getByRole('button', { name: /almuerzo, lunes 12: planificar/i }));

        const searchInput = screen.getByPlaceholderText('Buscar comida...');
        fireEvent.change(searchInput, { target: { value: 'lent' } });

        expect(screen.getByText('Lentejas')).toBeInTheDocument();
        expect(screen.queryByText('Pollo')).not.toBeInTheDocument();
    });

    it('opens the first editable gap and saves the dinner when lunch has a legacy entry', async () => {
        const setMenuItem = vi.fn().mockResolvedValue(undefined);
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: { '2026-01-12-lunch': { mealId: 'meal1' } },
            household: { name: 'Mi Hogar' },
            setMenuItem,
        });

        render(<Planner />);
        fireEvent.click(screen.getByRole('button', { name: /siguiente hueco/i }));
        const editor = within(screen.getByRole('dialog', { name: 'Planificar cena' }));
        fireEvent.click(editor.getByRole('button', { name: /Sopa/i }));
        await act(async () => fireEvent.click(editor.getByRole('button', { name: 'Guardar plan' })));

        expect(setMenuItem).toHaveBeenCalledWith('2026-01-12', 'dinner', [{ mealId: 'meal3', portion: 1 }]);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});
