import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format,
    isSameMonth, startOfMonth, startOfWeek,
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
    AlertTriangle, Check, ChevronLeft, ChevronRight,
    Home, Lock, Moon, Plus, Sun,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import PlannerSlotEditor from './PlannerSlotEditor';
import './Planner.css';

const WEEK = { weekStartsOn: 1 };
const SPANISH = { locale: es };
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const TURNS = [
    { type: 'lunch', label: 'Almuerzo', icon: Sun },
    { type: 'dinner', label: 'Cena', icon: Moon },
];
const EATING_OUT = 'sys_eating_out';

function slotMeals(entry) {
    if (Array.isArray(entry?.meals)) return entry.meals;
    return entry?.mealId ? [{ mealId: entry.mealId, portion: 1 }] : [];
}

function dayPlan(date, menu) {
    const key = format(date, 'yyyy-MM-dd');
    const slots = TURNS.map(turn => ({ ...turn, meals: slotMeals(menu[`${key}-${turn.type}`]) }));
    return { date, key, slots, count: slots.filter(slot => slot.meals.length).length };
}

function weekLabel(start, end) {
    if (isSameMonth(start, end)) {
        return `${format(start, 'd')}–${format(end, 'd MMM yyyy', SPANISH)}`;
    }

    const startFormat = start.getFullYear() === end.getFullYear() ? 'd MMM' : 'd MMM yyyy';
    return `${format(start, startFormat, SPANISH)} – ${format(end, 'd MMM yyyy', SPANISH)}`;
}

function PlanDots({ lunch, dinner }) {
    return (
        <span className="plan-dots" aria-hidden="true">
            <i data-filled={lunch} />
            <i data-filled={dinner} />
        </span>
    );
}

function MealCard({ day, slot, past, featured, mealsById, stockIssue, onEdit }) {
    const { label, icon: TurnIcon, meals } = slot;
    const eatingOut = meals.length === 1 && meals[0].mealId === EATING_OUT;
    const unavailable = meals.some(({ mealId }) => mealId !== EATING_OUT && !mealsById.has(mealId));
    const names = meals.map(({ mealId }) =>
        mealId === EATING_OUT ? 'Comer fuera' : mealsById.get(mealId)?.name ?? 'Comida no disponible'
    );
    const content = (
        <>
            <span className="plan-meal-label"><TurnIcon size={15} aria-hidden="true" /> {label}</span>
            <span className="plan-meal-name">
                {meals.length ? names.map((name, index) => <span key={meals[index].mealId}>{name}</span>) : (
                    <span>{past ? 'No registrado' : <><Plus size={15} aria-hidden="true" /> Planificar</>}</span>
                )}
            </span>
            {stockIssue && <span className="app-alert-tag"><AlertTriangle size={14} aria-hidden="true" /> Stock insuficiente</span>}
            {featured && !past && meals.length > 0 && !stockIssue && !unavailable && !eatingOut && (
                <span className="plan-meal-ready"><Check size={14} aria-hidden="true" /> Stock disponible</span>
            )}
        </>
    );
    const labelText = `${label}, ${format(day.date, 'EEEE d', SPANISH)}: ${names.join(', ') || (past ? 'No registrado' : 'Planificar')}${stockIssue ? '. Stock insuficiente' : ''}`;

    return past ? (
        <div className="plan-meal" data-empty={!meals.length} data-turn={slot.type}>{content}</div>
    ) : (
        <button type="button" className="plan-meal" data-empty={!meals.length} data-turn={slot.type} data-warning={stockIssue} onClick={onEdit} aria-label={labelText}>
            {content}
        </button>
    );
}

function WeekDay({ day, todayKey, mealsById, missingStock, openSlot }) {
    const today = day.key === todayKey;
    const past = day.key < todayKey;
    return (
        <section className="plan-day-card" data-today={today} data-past={past} aria-labelledby={`plan-day-${day.key}`}>
            <div className="plan-day-heading">
                <h2 id={`plan-day-${day.key}`} tabIndex={-1}>{format(day.date, 'EEEE d', SPANISH)}</h2>
                {past && <Lock size={14} role="img" aria-label="Día pasado, solo lectura" />}
                {today && <span className="plan-today">Hoy</span>}
            </div>
            <div className="plan-meals">
                {day.slots.map(slot => (
                    <MealCard key={slot.type} day={day} slot={slot} past={past} featured={today}
                        mealsById={mealsById} stockIssue={missingStock.has(`${day.key}-${slot.type}`)} onEdit={() => openSlot(day, slot)} />
                ))}
            </div>
        </section>
    );
}

function MonthView({ date, menu, todayKey, onSelect }) {
    const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(date), WEEK), end: endOfWeek(endOfMonth(date), WEEK) });

    return (
        <section className="plan-month plan-panel" aria-label="Calendario mensual">
            <div className="plan-month-grid">
                {WEEKDAYS.map(day => <span key={day} className="plan-month-weekday">{day}</span>)}
                {days.map(calendarDate => {
                    const day = dayPlan(calendarDate, menu);
                    return (
                        <button
                            key={day.key}
                            type="button"
                            className="plan-month-day"
                            data-past={day.key < todayKey}
                            data-outside={!isSameMonth(calendarDate, date)}
                            aria-current={day.key === todayKey ? 'date' : undefined}
                            aria-label={`${format(calendarDate, "EEEE d 'de' MMMM", SPANISH)}, ${day.count} de 2 turnos previstos`}
                            onClick={() => onSelect(calendarDate)}
                        >
                            <span>{format(calendarDate, 'd')}</span>
                            <PlanDots lunch={day.slots[0].meals.length > 0} dinner={day.slots[1].meals.length > 0} />
                        </button>
                    );
                })}
            </div>
            <div className="plan-month-legend">
                <span><PlanDots lunch={false} dinner={false} /> Sin plan</span>
                <span><PlanDots lunch dinner={false} /> Parcial</span>
                <span><PlanDots lunch dinner /> Completo</span>
            </div>
        </section>
    );
}

export default function Planner() {
    const { meals, menu, setMenuItem, household } = useStore();
    const [date, setDate] = useState(() => new Date());
    const [view, setView] = useState('week');
    const [editor, setEditor] = useState(null);
    const focusedDay = useRef(null);
    const today = new Date();
    const todayKey = format(today, 'yyyy-MM-dd');

    const mealsById = useMemo(() => new Map(meals.map(meal => [meal.id, meal])), [meals]);
    const reserved = useMemo(() => {
        const counts = new Map();
        for (const entry of Object.values(menu)) {
            if (entry?.processed) continue;
            for (const { mealId, portion } of slotMeals(entry)) {
                counts.set(mealId, (counts.get(mealId) ?? 0) + Number(portion));
            }
        }
        return counts;
    }, [menu]);

    const week = useMemo(() => {
        const start = startOfWeek(date, WEEK);
        return Array.from({ length: 7 }, (_, index) => dayPlan(addDays(start, index), menu));
    }, [date, menu]);
    const todayPlan = week.find(day => day.key === todayKey);
    const missingStock = new Set();
    let firstWarningDay;
    for (const day of week) {
        if (day.key < todayKey) continue;
        for (const slot of day.slots) {
            if (slot.meals.some(({ mealId }) => {
                const meal = mealsById.get(mealId);
                return meal && reserved.get(mealId) > meal.quantity;
            })) {
                missingStock.add(`${day.key}-${slot.type}`);
                firstWarningDay ??= day.key;
            }
        }
    }
    const planned = week.reduce((total, day) => total + day.count, 0);
    const upcomingSlots = week.filter(day => day.key >= todayKey)
        .flatMap(day => day.slots.filter(slot => !slot.meals.length).map(slot => ({ day, slot })));
    const next = upcomingSlots[0];
    const weekly = view === 'week';
    const periodLabel = weekly ? weekLabel(week[0].date, week[6].date) : format(date, 'MMMM yyyy', SPANISH);
    const stockLabel = missingStock.size === 1 ? '1 turno con stock insuficiente' : `${missingStock.size} turnos con stock insuficiente`;

    useEffect(() => {
        if (view === 'week' && focusedDay.current) {
            document.getElementById(`plan-day-${focusedDay.current}`)?.focus();
            focusedDay.current = null;
        }
    }, [date, view]);

    function openSlot(day, slot) {
        setEditor({ ...slot, date: day.date, key: day.key });
    }

    function goToToday() {
        setDate(today);
        setView('week');
    }

    return (
        <main className="plan">
            <header className="plan-toolbar plan-panel">
                <div className="plan-toolbar-main">
                    <div className="plan-period" role="group" aria-label="Cambiar fecha">
                        <button type="button" className="plan-tool" aria-label={weekly ? 'Semana anterior' : 'Mes anterior'} onClick={() => setDate(value => weekly ? addWeeks(value, -1) : addMonths(value, -1))}>
                            <ChevronLeft size={18} aria-hidden="true" />
                        </button>
                        <div className="plan-period-heading">
                            <h1><span className="sr-only">{weekly ? 'Plan semanal, ' : 'Plan mensual, '}</span>{periodLabel}</h1>
                            {household?.name && <p className="plan-household"><Home size={12} aria-hidden="true" /> <span>{household.name}</span></p>}
                        </div>
                        <button type="button" className="plan-tool" aria-label={weekly ? 'Semana siguiente' : 'Mes siguiente'} onClick={() => setDate(value => weekly ? addWeeks(value, 1) : addMonths(value, 1))}>
                            <ChevronRight size={18} aria-hidden="true" />
                        </button>
                    </div>
                    <div className="plan-toolbar-actions">
                        <div className="plan-toggle" role="group" aria-label="Vista del calendario">
                            <button type="button" aria-pressed={weekly} onClick={() => setView('week')}>Semana</button>
                            <button type="button" aria-pressed={!weekly} onClick={() => setView('month')}>Mes</button>
                        </div>
                        <div className="plan-shortcuts">
                            <button type="button" className="plan-tool" onClick={goToToday}>Hoy</button>
                            {weekly && next && <button type="button" className="plan-tool plan-gap-action" aria-label="Siguiente hueco libre" onClick={() => openSlot(next.day, next.slot)}>
                                <Plus size={16} aria-hidden="true" /> Hueco libre
                            </button>}
                        </div>
                    </div>
                </div>
                {weekly && (
                    <section className="plan-status" aria-label="Avance de la semana">
                        <div className="plan-status-count">
                            <p><strong>{planned}/14</strong> turnos<span className="plan-status-detail"> previstos</span></p>
                            <progress max={14} value={planned} aria-label="Turnos previstos" />
                        </div>
                        {firstWarningDay && (
                            <button type="button" className="plan-stock-action" aria-label={stockLabel} onClick={() => document.getElementById(`plan-day-${firstWarningDay}`)?.focus()}>
                                <AlertTriangle size={15} aria-hidden="true" />
                                <span><strong>{missingStock.size}</strong> con stock insuficiente</span>
                            </button>
                        )}
                    </section>
                )}
            </header>

            {weekly ? (
                <>
                    {todayPlan && <WeekDay day={todayPlan} todayKey={todayKey} mealsById={mealsById} missingStock={missingStock} openSlot={openSlot} />}
                    <section aria-label={todayPlan ? 'Resto de la semana' : 'Días de la semana'} className="plan-week-grid">
                        {week.filter(day => day !== todayPlan).map(day => (
                            <WeekDay key={day.key} day={day} todayKey={todayKey} mealsById={mealsById} missingStock={missingStock} openSlot={openSlot} />
                        ))}
                    </section>
                </>
            ) : <MonthView date={date} menu={menu} todayKey={todayKey} onSelect={value => {
                focusedDay.current = format(value, 'yyyy-MM-dd');
                setDate(value);
                setView('week');
            }} />}

            {editor && (
                <PlannerSlotEditor
                    slot={editor}
                    meals={meals}
                    mealsById={mealsById}
                    reserved={reserved}
                    eatingOutId={EATING_OUT}
                    onSave={selection => setMenuItem(editor.key, editor.type, selection)}
                    onClose={() => setEditor(null)}
                />
            )}
        </main>
    );
}
