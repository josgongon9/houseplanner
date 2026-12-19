import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Check, Minus, Plus, Search, Trash2, Utensils, X } from 'lucide-react';

const FILTERS = [
    { type: 'all', label: 'Todas' },
    { type: 'lunch', label: 'Almuerzo' },
    { type: 'dinner', label: 'Cena' },
];
const TYPE_LABELS = { lunch: 'Almuerzo', dinner: 'Cena', both: 'Almuerzo o cena' };
const PORTIONS = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });
const searchKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const MealResult = React.memo(function MealResult({ meal, count, selected, onAdd }) {
    return (
        <button type="button" className="plan-result" data-selected={selected} onClick={() => onAdd(meal.id)}>
            <span><strong>{meal.name}</strong><small>{TYPE_LABELS[meal.type]}</small></span>
            <span><small data-low={count >= meal.quantity}>{PORTIONS.format(meal.quantity)} en stock</small><small>{PORTIONS.format(count)} en el menú</small></span>
            {selected ? <Check size={18} /> : <Plus size={18} />}
        </button>
    );
});

export default function PlannerSlotEditor({ slot, meals, mealsById, reserved, eatingOutId, onSave, onClose }) {
    const dialogRef = useRef(null);
    const closeRef = useRef(null);
    const [selection, setSelection] = useState(slot.meals);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const dialog = dialogRef.current;
        const opener = document.activeElement;
        if (dialog.showModal) dialog.showModal();
        else dialog.setAttribute('open', '');
        closeRef.current?.focus();
        return () => {
            dialog.close?.();
            if (opener?.isConnected) opener.focus();
        };
    }, []);

    const searchIndex = useMemo(() => [...meals]
        .sort((a, b) => a.name.localeCompare(b.name, 'es'))
        .map(meal => ({ meal, searchName: searchKey(meal.name) })), [meals]);
    const normalizedQuery = searchKey(query.trim());
    const filtered = useMemo(() => searchIndex.filter(({ meal, searchName }) =>
        searchName.includes(normalizedQuery) && (filter === 'all' || meal.type === filter || meal.type === 'both')
    ), [searchIndex, normalizedQuery, filter]);
    const selectedIds = useMemo(() => new Set(selection.map(item => item.mealId)), [selection]);

    function mealName(mealId) {
        return mealId === eatingOutId ? 'Comer fuera' : mealsById.get(mealId)?.name ?? 'Comida no disponible';
    }

    const addMeal = React.useCallback(mealId => {
        setSelection(previous => {
            const next = previous.some(meal => meal.mealId === mealId)
                ? previous.map(meal => meal.mealId === mealId ? { ...meal, portion: Number(meal.portion) + 0.5 } : meal)
                : [...previous, { mealId, portion: 0.5 }];
            if (next.length === 1) return [{ ...next[0], portion: 1 }];
            if (next.length === 2) return next.map(meal => ({ ...meal, portion: 0.5 }));
            return next;
        });
    }, []);

    function removeMeal(mealId) {
        setSelection(previous => {
            const next = previous.filter(meal => meal.mealId !== mealId);
            return next.length === 1 ? [{ ...next[0], portion: 1 }] : next;
        });
    }

    function changePortion(mealId, portion) {
        if (!Number.isFinite(portion)) return;
        if (portion <= 0) {
            removeMeal(mealId);
            return;
        }
        setSelection(previous => previous.map(meal => meal.mealId === mealId ? { ...meal, portion } : meal));
    }

    async function save(event) {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError('');
        try {
            await onSave(selection);
            onClose();
        } catch {
            setError('No se pudo guardar el plan. Inténtalo de nuevo.');
            setSaving(false);
        }
    }

    return (
        <dialog
            ref={dialogRef}
            className="plan-dialog"
            aria-labelledby="plan-dialog-title"
            onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
        >
            <form onSubmit={save} className="plan-editor" aria-busy={saving}>
                <header className="plan-editor-header">
                    <div>
                        <h2 id="plan-dialog-title">Planificar {slot.label.toLowerCase()}</h2>
                        <p>{format(slot.date, "EEEE d 'de' MMMM", { locale: es })}</p>
                    </div>
                    <button ref={closeRef} type="button" className="plan-icon-button" aria-label="Cerrar" onClick={onClose} disabled={saving}><X size={21} /></button>
                </header>

                <div className="plan-editor-body" role="region" aria-label="Comidas del turno" tabIndex={0}>
                    <fieldset className="plan-editor-fields" disabled={saving}>
                        {selection.length > 0 && (
                            <section aria-label="Selección" className="plan-editor-selection">
                                <div className="plan-editor-section-heading">
                                    <h3>Selección</h3>
                                    <button type="button" onClick={() => setSelection([])}>Quitar todo</button>
                                </div>
                                {selection.map(({ mealId, portion }) => (
                                    <div key={mealId} className="plan-editor-selection-row">
                                        <span>{mealName(mealId)}</span>
                                        {mealId !== eatingOutId && (
                                            <div className="plan-portions">
                                                <button type="button" aria-label={`Reducir ración de ${mealName(mealId)}`} onClick={() => changePortion(mealId, Number(portion) - 0.5)}><Minus size={16} /></button>
                                                <input
                                                    aria-label={`Raciones de ${mealName(mealId)}`}
                                                    type="number" step="any" min="0.5"
                                                    value={portion}
                                                    onChange={event => changePortion(mealId, event.target.valueAsNumber)}
                                                />
                                                <button type="button" aria-label={`Aumentar ración de ${mealName(mealId)}`} onClick={() => changePortion(mealId, Number(portion) + 0.5)}><Plus size={16} /></button>
                                            </div>
                                        )}
                                        <button type="button" className="plan-icon-button" aria-label={`Quitar ${mealName(mealId)}`} onClick={() => removeMeal(mealId)}><Trash2 size={17} /></button>
                                    </div>
                                ))}
                            </section>
                        )}
                        <div className="plan-editor-section-heading">
                            <h3>Añadir comida</h3>
                            <button type="button" onClick={() => addMeal(eatingOutId)}><Utensils size={16} /> Comer fuera</button>
                        </div>
                        <label className="plan-search">
                            <Search size={18} />
                            <input type="search" aria-label="Buscar comida" placeholder="Buscar comida..." value={query} onChange={event => setQuery(event.target.value)} />
                        </label>
                        <div className="plan-toggle plan-filter" role="group" aria-label="Tipo de comida">
                            {FILTERS.map(({ type, label }) => (
                                <button key={type} type="button" aria-pressed={type === filter} onClick={() => setFilter(type)}>{label}</button>
                            ))}
                        </div>
                        <div className="plan-editor-results">
                            {filtered.map(({ meal }) => (
                                <MealResult key={meal.id} meal={meal} count={reserved.get(meal.id) ?? 0}
                                    selected={selectedIds.has(meal.id)} onAdd={addMeal} />
                            ))}
                            {filtered.length === 0 && <p className="plan-editor-empty" role="status">{meals.length ? 'No se encontraron comidas' : 'Todavía no hay comidas registradas'}</p>}
                        </div>
                    </fieldset>
                </div>

                <footer className="plan-editor-footer">
                    {error && <p className="app-alert-banner" role="alert">{error}</p>}
                    <button type="submit" className="app-action" disabled={saving}>{saving ? 'Guardando…' : 'Guardar plan'}</button>
                </footer>
            </form>
        </dialog>
    );
}
