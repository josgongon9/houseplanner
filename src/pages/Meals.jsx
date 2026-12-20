import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '../context/StoreContext';
import { AlertTriangle, CalendarDays, ChefHat, FileText, List, MoreHorizontal, Package, Plus, Save, Search, Trash2, Utensils } from 'lucide-react';
import AppDialog from '../components/AppDialog';
import './Meals.css';

const byName = new Intl.Collator('es', { sensitivity: 'base' });
const searchTerm = text => text.trim().toLowerCase().normalize('NFD').replace(/[\u0301\u0308]/g, '');

const MealRows = React.memo(function MealRows({ meals, plannedCounts, shortages, onEdit }) {
    return meals.map(({ meal }) => {
        const planned = plannedCounts[meal.id] || 0;
        const hasStockIssue = shortages.has(meal.id);

        return (
            <tr key={meal.id}>
                <th scope="row">
                    <button type="button" className="meals-entry" aria-haspopup="dialog" onClick={() => onEdit(meal)}>
                        <span className="meals-entry-name">
                            {meal.name}
                            {(meal.notes || meal.ingredients) && <ChefHat size={14} aria-hidden="true" />}
                        </span>
                        <span className="meals-entry-type" data-turn={meal.type}>
                            {meal.type === 'lunch' ? 'Almuerzo' : meal.type === 'dinner' ? 'Cena' : 'Cualquiera'}
                        </span>
                    </button>
                </th>
                <td className="meals-menu-value" data-planned={planned > 0}>{planned.toFixed(1)}</td>
                <td className="meals-stock-value" data-shortage={hasStockIssue}>
                    <span>{Number(meal.quantity || 0).toFixed(1)}</span>
                    {hasStockIssue && <span className="meals-stock-warning">
                        <AlertTriangle size={12} aria-hidden="true" /> Falta stock
                    </span>}
                </td>
            </tr>
        );
    });
});

export default function Meals() {
    const { meals, menu, addMeal, clearStocks, updateMeal, deleteMeal } = useStore();
    const [showAdd, setShowAdd] = useState(false);
    const [search, setSearch] = useState("");
    const [onlyShortages, setOnlyShortages] = useState(false);
    const [sortBy, setSortBy] = useState("quantity-asc");
    const [clearingStocks, setClearingStocks] = useState(false);
    const [clearError, setClearError] = useState('');
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const stockOptions = useRef(null);

    // Detail Modal State
    const [editingMeal, setEditingMeal] = useState(null);
    const [notes, setNotes] = useState("");
    const [ingredients, setIngredients] = useState("");
    const [editingQuantity, setEditingQuantity] = useState(0);

    // Form State (New Meal)
    const [name, setName] = useState("");
    const [type, setType] = useState("both");
    const [quantity, setQuantity] = useState(1);

    useEffect(() => {
        if (editingMeal) {
            setSaveError('');
            setNotes(editingMeal.notes || "");
            setIngredients(editingMeal.ingredients || "");
            setEditingQuantity(editingMeal.quantity || 0);
        }
    }, [editingMeal]);

    // Calculate usage counts from menu
    const plannedCounts = useMemo(() => {
        const counts = {};
        Object.values(menu).forEach(menuEntry => {
            if (!menuEntry || menuEntry.processed) return; // Only count unprocessed meals

            let mealsToProcess = [];
            if (menuEntry.meals && Array.isArray(menuEntry.meals)) {
                mealsToProcess = menuEntry.meals;
            } else if (menuEntry.mealId) {
                mealsToProcess = [{ mealId: menuEntry.mealId, portion: 1 }];
            }

            mealsToProcess.forEach(({ mealId, portion }) => {
                counts[mealId] = (counts[mealId] || 0) + Number(portion);
            });
        });
        return counts;
    }, [menu]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!name.trim() || saving) return;
        setSaving(true);
        setSaveError('');
        try {
            await addMeal(name.trim(), type, quantity);
            setName("");
            setQuantity(1);
            setShowAdd(false);
        } catch { setSaveError('No se pudo añadir la comida.'); }
        finally { setSaving(false); }
    };

    const handleUpdateRecipe = async () => {
        if (!editingMeal || saving) return;
        setSaving(true);
        setSaveError('');
        try {
            await updateMeal(editingMeal.id, { notes, ingredients, quantity: Number(editingQuantity) });
            setEditingMeal(null);
        } catch { setSaveError('No se pudo guardar la receta.'); }
        finally { setSaving(false); }
    };

    const handleClearStocks = async () => {
        stockOptions.current.open = false;
        stockOptions.current.querySelector('summary').focus();
        if (!window.confirm('¿Poner a cero el stock de todas las comidas del hogar? Se conservarán las recetas y el menú.')) return;
        setClearingStocks(true);
        setClearError('');
        try {
            await clearStocks();
        } catch (error) {
            console.error('Error clearing meal stocks:', error);
            setClearError('No se pudo limpiar todo el stock. Inténtalo de nuevo.');
        } finally {
            setClearingStocks(false);
        }
    };

    const handleDeleteMeal = async () => {
        if (saving || !window.confirm(`¿Estás seguro de que quieres eliminar "${editingMeal.name}"? Esta acción no se puede deshacer.`)) return;
        setSaving(true);
        setSaveError('');
        try {
            await deleteMeal(editingMeal.id);
            setEditingMeal(null);
        } catch { setSaveError('No se pudo eliminar la comida.'); }
        finally { setSaving(false); }
    };

    const sortedMeals = useMemo(() => {
        const direction = sortBy === 'quantity-asc' ? 1 : sortBy === 'quantity-desc' ? -1 : 0;
        return [...meals].sort((a, b) =>
            direction * (Number(a.quantity || 0) - Number(b.quantity || 0)) || byName.compare(a.name, b.name)
        ).map(meal => ({ meal, searchName: searchTerm(meal.name) }));
    }, [meals, sortBy]);

    const shortages = useMemo(() => new Set(meals
        .filter(meal => (plannedCounts[meal.id] || 0) > Number(meal.quantity || 0))
        .map(meal => meal.id)), [meals, plannedCounts]);

    const filteredMeals = useMemo(() => {
        const query = searchTerm(search);
        return sortedMeals.filter(({ meal, searchName }) =>
            (!onlyShortages || shortages.has(meal.id)) && searchName.includes(query)
        );
    }, [sortedMeals, search, shortages, onlyShortages]);

    return (
        <main className="app-page meals-page">
            <header className="meals-header">
                <h1 className="app-page-title sr-only sm:not-sr-only">Comidas</h1>
                <div className="meals-filters">
                    <div className="meals-search">
                        <Search size={17} aria-hidden="true" />
                        <input
                            type="search"
                            aria-label="Buscar comidas"
                            placeholder="Buscar..."
                            className="app-input"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                    </div>
                    <select
                        aria-label="Ordenar comidas"
                        className="app-input"
                        value={sortBy}
                        onChange={e => setSortBy(e.target.value)}
                    >
                        <option value="quantity-asc">Menos stock</option>
                        <option value="quantity-desc">Más stock</option>
                        <option value="name">Nombre A-Z</option>
                    </select>
                </div>
                <div className="meals-actions">
                    <button
                        type="button"
                        aria-label="Añadir comida"
                        aria-haspopup="dialog"
                        onClick={() => { setSaveError(''); setShowAdd(true); }}
                        className="app-action"
                    >
                        <Plus size={18} aria-hidden="true" /><span className="hidden sm:inline">Añadir</span>
                    </button>
                    <details
                        className="meals-options"
                        ref={stockOptions}
                        onBlur={event => {
                            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                                event.currentTarget.open = false;
                            }
                        }}
                        onKeyDown={event => {
                            if (event.key !== 'Escape' || !event.currentTarget.open) return;
                            event.preventDefault();
                            event.currentTarget.open = false;
                            event.currentTarget.querySelector('summary').focus();
                        }}
                    >
                        <summary className="app-control" aria-label="Opciones de stock"><MoreHorizontal size={20} aria-hidden="true" /></summary>
                        <div className="app-panel meals-options-panel">
                            <button
                                type="button"
                                onClick={handleClearStocks}
                                disabled={clearingStocks || meals.length === 0}
                                className="app-control meals-danger"
                            >
                                Limpiar stocks
                            </button>
                        </div>
                    </details>
                </div>
            </header>

            {clearingStocks && <p className="meals-message" role="status">Limpiando stocks…</p>}
            {clearError && <p role="alert" className="app-alert-banner">{clearError}</p>}

            {showAdd && <AppDialog title="Añadir comida" busy={saving} onClose={() => setShowAdd(false)}>
                <form onSubmit={handleSubmit} className="grid gap-4">
                    <fieldset disabled={saving} className="grid min-w-0 grid-cols-2 gap-3">
                        <label className="app-field col-span-full">Nombre
                            <input className="app-input" value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Lentejas" required />
                        </label>
                        <label className="app-field">Tipo
                            <select className="app-input" value={type} onChange={e => setType(e.target.value)}>
                                <option value="lunch">Almuerzo</option>
                                <option value="dinner">Cena</option>
                                <option value="both">Ambos</option>
                            </select>
                        </label>
                        <label className="app-field">Stock (porciones)
                            <input type="number" step="0.5" min="0" inputMode="decimal" className="app-input" value={quantity} onChange={e => setQuantity(e.target.value)} />
                        </label>
                    </fieldset>
                    {saveError && <p role="alert" className="app-alert-banner">{saveError}</p>}
                    <button type="submit" className="app-action w-full" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
                </form>
            </AppDialog>}

            {meals.length ? (
                <div className="app-panel meals-inventory">
                    <table aria-label="Inventario de comidas">
                        <thead>
                            <tr>
                                <th scope="col">
                                    <div className="meals-title">
                                        <span className="meals-column-label"><Utensils size={17} aria-hidden="true" />Comida</span>
                                        {(shortages.size > 0 || onlyShortages) && <button type="button" className="meals-shortage-filter"
                                            aria-label={`Solo con falta de stock (${shortages.size})`} aria-pressed={onlyShortages}
                                            title={onlyShortages ? 'Mostrar todas las comidas' : 'Solo con falta de stock'}
                                            onClick={() => setOnlyShortages(value => !value)}>
                                            <AlertTriangle size={14} aria-hidden="true" />
                                            <span>{shortages.size}</span>
                                            <span className="hidden sm:inline">con falta de stock</span>
                                            {onlyShortages && <span aria-hidden="true">×</span>}
                                        </button>}
                                    </div>
                                </th>
                                <th scope="col" className="meals-menu-column">
                                    <span className="meals-column-label"><CalendarDays size={17} aria-hidden="true" />Menú</span>
                                </th>
                                <th scope="col" className="meals-stock-column">
                                    <span className="meals-column-label"><Package size={17} aria-hidden="true" />Stock</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {!filteredMeals.length && <tr><td className="meals-no-results" colSpan={3}>
                                <p role="status">{onlyShortages && !shortages.size ? 'Hay stock para todo el menú.' : 'No hay comidas con esta búsqueda.'}</p>
                                <button type="button" className="app-control" onClick={() => { setSearch(''); setOnlyShortages(false); }}>Ver todas</button>
                            </td></tr>}
                            <MealRows meals={filteredMeals} plannedCounts={plannedCounts} shortages={shortages} onEdit={setEditingMeal} />
                        </tbody>
                    </table>
                </div>
            ) : <p className="app-panel app-empty">Todavía no hay comidas.</p>}

            {editingMeal && <AppDialog title={editingMeal.name} busy={saving} onClose={() => setEditingMeal(null)}>
                <form className="grid gap-4" onSubmit={event => { event.preventDefault(); handleUpdateRecipe(); }}>
                    <fieldset disabled={saving} className="grid min-w-0 gap-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label htmlFor="recipe-stock" className="app-field">Stock Disponible</label>
                            <div className="flex items-center gap-1">
                                <button type="button" className="app-control" aria-label="Reducir stock" onClick={() => setEditingQuantity(Math.max(0, Number(editingQuantity) - 0.5))}>-</button>
                                <input id="recipe-stock" type="number" step="any" min="0" inputMode="decimal" required className="app-input !w-20 text-center" value={editingQuantity} onChange={e => setEditingQuantity(e.target.value)} />
                                <button type="button" className="app-control" aria-label="Aumentar stock" onClick={() => setEditingQuantity(Number(editingQuantity) + 0.5)}>+</button>
                            </div>
                        </div>
                        <label className="app-field">
                            <span className="inline-flex items-center gap-2"><List size={16} /> Ingredientes y cantidades</span>
                            <textarea className="app-input min-h-24" value={ingredients} onChange={e => setIngredients(e.target.value)} />
                        </label>
                        <label className="app-field">
                            <span className="inline-flex items-center gap-2"><FileText size={16} /> Preparación y notas</span>
                            <textarea className="app-input min-h-32" value={notes} onChange={e => setNotes(e.target.value)} />
                        </label>
                    </fieldset>
                    {saveError && <p role="alert" className="app-alert-banner">{saveError}</p>}
                    <div className="meals-recipe-actions">
                        <button type="button" className="app-control meals-danger" onClick={handleDeleteMeal} disabled={saving} aria-label={`Eliminar ${editingMeal.name}`}>
                            <Trash2 size={17} aria-hidden="true" /> Eliminar
                        </button>
                        <button type="submit" className="app-action" disabled={saving}><Save size={18} aria-hidden="true" /> Guardar receta</button>
                    </div>
                </form>
            </AppDialog>}
        </main>
    );
}
