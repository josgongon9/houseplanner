import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Meals from '../pages/Meals';
import * as StoreContext from '../context/StoreContext';

// Mock the context hook
vi.mock('../context/StoreContext', () => ({
    useStore: vi.fn(),
}));

describe('Meals Component', () => {
    const mockMeals = [
        { id: 'meal1', name: 'Lentejas', type: 'lunch', quantity: 1.0, notes: 'Ricas', ingredients: 'Lentejas, chorizo' },
        { id: 'meal2', name: 'Sopa', type: 'dinner', quantity: 5.0 },
    ];

    const mockMenu = [
        {
            id: 'menu1',
            date: '2026-01-15',
            type: 'lunch',
            meals: [{ mealId: 'meal1', portion: 2.0 }],
            processed: false
        }
    ];

    const expectMealOrder = names => {
        const rows = screen.getAllByRole('rowheader');
        expect(rows).toHaveLength(names.length);
        names.forEach((name, index) => {
            expect(within(rows[index]).getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
        });
    };

    const openStockOptions = () => fireEvent.click(screen.getByLabelText('Opciones de stock'));

    it('renders meals with the lowest stock first by default', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: [],
            addMeal: vi.fn(),
            updateMealStock: vi.fn(),
            updateMeal: vi.fn(),
            deleteMeal: vi.fn()
        });

        render(<Meals />);

        expect(screen.getByText('Comidas')).toBeInTheDocument();
        expect(screen.getByText('Lentejas')).toBeInTheDocument();
        expect(screen.getByText('Sopa')).toBeInTheDocument();
        expect(screen.getByText('Almuerzo')).toBeInTheDocument();
        expect(screen.getByText('Cena')).toBeInTheDocument();

        expectMealOrder(['Lentejas', 'Sopa']);
    });

    it('allows sorting meals by highest stock and by name', () => {
        const meals = [
            { id: 'meal1', name: 'Arroz', type: 'lunch', quantity: 1 },
            { id: 'meal2', name: 'Berenjenas', type: 'dinner', quantity: 5 },
            { id: 'meal3', name: 'Croquetas', type: 'both', quantity: 0 },
        ];

        StoreContext.useStore.mockReturnValue({
            meals,
            menu: [],
            addMeal: vi.fn(),
            updateMealStock: vi.fn(),
            updateMeal: vi.fn(),
            deleteMeal: vi.fn()
        });

        render(<Meals />);

        expectMealOrder(['Croquetas', 'Arroz', 'Berenjenas']);

        fireEvent.change(screen.getByLabelText('Ordenar comidas'), { target: { value: 'quantity-desc' } });
        expectMealOrder(['Berenjenas', 'Arroz', 'Croquetas']);

        fireEvent.change(screen.getByLabelText('Ordenar comidas'), { target: { value: 'name' } });
        expectMealOrder(['Arroz', 'Berenjenas', 'Croquetas']);
    });

    it('shows stock warning when planned portions exceed available stock', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals, // Lentejas has 1.0 stock
            menu: mockMenu,  // Lentejas has 2.0 planned
            addMeal: vi.fn(),
            updateMealStock: vi.fn(),
            updateMeal: vi.fn(),
            deleteMeal: vi.fn()
        });

        render(<Meals />);

        const shortage = within(screen.getByRole('row', { name: /Lentejas/ })).getByText('Falta stock');
        expect(shortage).toBeInTheDocument();
        expect(within(screen.getByRole('row', { name: /Sopa/ })).queryByText('Falta stock')).not.toBeInTheDocument();
    });

    it('displays planned portions under the shared Menú column', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: mockMenu, // 2.0 portions for meal1
            addMeal: vi.fn(),
            updateMealStock: vi.fn(),
            updateMeal: vi.fn(),
            deleteMeal: vi.fn()
        });

        render(<Meals />);

        expect(screen.getByRole('columnheader', { name: 'Menú' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Stock' })).toBeInTheDocument();
        const [planned, available] = within(screen.getByRole('row', { name: /Lentejas/ })).getAllByRole('cell');
        expect(planned).toHaveTextContent('2.0');
        expect(available).toHaveTextContent('1.0');
    });

    it('filters meals by search query', () => {
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: [],
            addMeal: vi.fn(),
            updateMealStock: vi.fn(),
            updateMeal: vi.fn(),
            deleteMeal: vi.fn()
        });

        render(<Meals />);

        const searchInput = screen.getByPlaceholderText(/Buscar\.\.\./i);
        fireEvent.change(searchInput, { target: { value: 'lent' } });

        expect(screen.getByText('Lentejas')).toBeInTheDocument();
        expect(screen.queryByText('Sopa')).not.toBeInTheDocument();
    });

    it('finds accented names and combines the shortage filter with the search', () => {
        const meals = [...mockMeals, { id: 'm3', name: 'Salmón al limón', type: 'dinner', quantity: 3 }];
        StoreContext.useStore.mockReturnValue({ meals, menu: mockMenu });
        render(<Meals />);
        fireEvent.change(screen.getByLabelText('Buscar comidas'), { target: { value: '  SALMON ' } });
        expectMealOrder(['Salmón al limón']);
        const filter = screen.getByRole('button', { name: 'Solo con falta de stock (1)' });
        fireEvent.click(filter);
        expect(screen.getByRole('status')).toHaveTextContent('No hay comidas');
        fireEvent.click(screen.getByRole('button', { name: 'Ver todas' }));
        expectMealOrder(['Lentejas', 'Salmón al limón', 'Sopa']);
        fireEvent.click(filter);
        expectMealOrder(['Lentejas']);
        expect(filter).toHaveAttribute('aria-pressed', 'true');
    });

    it('confirms before clearing all stocks, even when the list is filtered', async () => {
        const clearStocks = vi.fn().mockResolvedValue();
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
        StoreContext.useStore.mockReturnValue({ meals: mockMeals, menu: [], clearStocks });
        render(<Meals />);
        fireEvent.change(screen.getByPlaceholderText('Buscar...'), { target: { value: 'lent' } });
        openStockOptions();
        fireEvent.click(screen.getByRole('button', { name: 'Limpiar stocks' }));
        expect(clearStocks).not.toHaveBeenCalled();
        confirmSpy.mockReturnValue(true);
        openStockOptions();
        fireEvent.click(screen.getByRole('button', { name: 'Limpiar stocks' }));
        await waitFor(() => expect(clearStocks).toHaveBeenCalledOnce());
        expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('todas las comidas'));
        confirmSpy.mockRestore();
    });

    it('shows an error when clearing stocks fails', async () => {
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        StoreContext.useStore.mockReturnValue({ meals: mockMeals, menu: [], clearStocks: vi.fn().mockRejectedValue(new Error('offline')) });
        render(<Meals />);
        openStockOptions();
        fireEvent.click(screen.getByRole('button', { name: 'Limpiar stocks' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo limpiar todo el stock');
        confirmSpy.mockRestore();
        errorSpy.mockRestore();
    });

    it('opens recipe modal and allows stock adjustment', async () => {
        const mockUpdateMeal = vi.fn();
        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: [],
            addMeal: vi.fn(),
            updateMealStock: vi.fn(),
            updateMeal: mockUpdateMeal,
            deleteMeal: vi.fn()
        });

        render(<Meals />);

        fireEvent.click(screen.getByText('Lentejas'));

        // Check if modal and stock section are there
        expect(screen.getByText('Stock Disponible')).toBeInTheDocument();
        expect(screen.getByDisplayValue('1')).toBeInTheDocument(); // Current stock is 1.0

        // Increase stock with + button
        const plusBtn = screen.getByText('+');
        fireEvent.click(plusBtn);

        // Value should update to 1.5
        expect(screen.getByDisplayValue('1.5')).toBeInTheDocument();

        // Save
        fireEvent.click(screen.getByText(/Guardar Receta/i));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(mockUpdateMeal).toHaveBeenCalledWith('meal1', expect.objectContaining({
            quantity: 1.5
        }));
    });

    it('asks for confirmation before deleting a meal from its recipe', async () => {
        const mockDeleteMeal = vi.fn();
        const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);

        StoreContext.useStore.mockReturnValue({
            meals: mockMeals,
            menu: [],
            deleteMeal: mockDeleteMeal,
            updateMealStock: vi.fn()
        });

        render(<Meals />);

        fireEvent.click(screen.getByRole('button', { name: /Lentejas/ }));
        const trashBtn = within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar Lentejas' });
        fireEvent.click(trashBtn);
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        expect(confirmSpy).toHaveBeenCalled();
        expect(mockDeleteMeal).toHaveBeenCalledWith('meal1');

        confirmSpy.mockRestore();
    });
});
