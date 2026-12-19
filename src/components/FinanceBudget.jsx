import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, ChevronLeft, ChevronRight, Edit2, Plus, Save, Trash2 } from 'lucide-react';
import AppDialog from './AppDialog';
import { amountTone, budgetGroups, budgetTotals } from '../lib/investmentBudget';
import { formatMoney, formatShare, formatSignedMoney } from '../lib/money';

const monthFormat = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const monthNames = Array.from({ length: 12 }, (_, index) => monthFormat.format(new Date(2026, index, 1)));

export function FinanceStat({ label, value, tone }) {
    return <div className="app-panel finance-stat finance-tinted" data-tone={tone}>
        <dt>{label}</dt>
        <dd className="finance-value">{value}</dd>
    </div>;
}

function BudgetSummary({ totals }) {
    const series = [
        { name: 'Ingresos', value: totals.income, tone: 'positive', Icon: ArrowUpRight },
        { name: 'Gastos', value: totals.expense, tone: 'negative', Icon: ArrowDownRight },
    ];
    const total = Math.abs(totals.income) + Math.abs(totals.expense);
    return (
        <section className="app-panel finance-summary" aria-label="Resumen del presupuesto">
            <div className="app-panel finance-summary-balance finance-tinted" data-tone={amountTone(totals.balance)}>
                <h2>Balance</h2>
                <strong className="finance-value">{formatSignedMoney(totals.balance)}</strong>
            </div>
            <ul className="finance-comparison" aria-label="Importes y porcentaje del total de ingresos y gastos">
                {series.map(({ name, value, tone, Icon }) => {
                    const share = total ? Math.abs(value) / total : 0;
                    return <li key={name} data-tone={tone}>
                        <div>
                            <span className="finance-comparison-label finance-value"><Icon size={16} aria-hidden="true" />{name}</span>
                            <strong className="finance-value">{formatMoney(value)}</strong>
                            <span className="finance-share">{formatShare(share)}</span>
                        </div>
                        <div className="finance-track" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></div>
                    </li>;
                })}
            </ul>
        </section>
    );
}

function YearOverview({ monthly, onSelect }) {
    const rows = monthNames.map((name, month) => ({ name, ...budgetTotals([monthly[month]]) }));
    const maxBalance = Math.max(1, ...rows.map(row => Math.abs(row.balance)));
    return (
        <section className="app-panel finance-annual" aria-label="Desglose por mes">
            <table>
                    <thead><tr><th scope="col">Mes</th><th scope="col" className="finance-value" data-tone="positive">Ingresos</th><th scope="col" className="finance-value" data-tone="negative">Gastos</th><th scope="col">Balance</th></tr></thead>
                <tbody>
                    {rows.map(({ name, income, expense, balance }, month) => {
                        return <tr key={name}>
                            <th scope="row"><button type="button" onClick={() => onSelect(month)}>{name}</button></th>
                            <td className="finance-value" data-tone={income ? 'positive' : undefined}>{formatMoney(income)}</td>
                            <td className="finance-value" data-tone={expense ? 'negative' : undefined}>{formatMoney(expense)}</td>
                            <td>
                                <strong className="finance-value finance-month-balance" data-tone={amountTone(balance)}
                                    style={{ '--share': `${Math.abs(balance) * 100 / maxBalance}%` }}>
                                    {formatSignedMoney(balance)}
                                </strong>
                            </td>
                        </tr>;
                    })}
                </tbody>
            </table>
        </section>
    );
}

function BudgetLines({ month, data, draft, onChange, busy }) {
    return <div className="finance-budget-lines">
        {Object.entries(budgetGroups).map(([group, { categories, label, automatic }]) => (
            <section key={group} className="app-panel finance-lines" data-tone={group === 'incomes' ? 'positive' : 'negative'}>
                <h2 className="finance-value">{label}</h2>
                <ul>
                    {data[categories].map(name => {
                        const stored = data.monthly[month]?.[group]?.[name] ?? 0;
                        const key = JSON.stringify([month, group, name]);
                        const isAutomatic = automatic.includes(name);
                        return <li key={name}>
                            {isAutomatic ? <div className="finance-line">
                                <span>{name} <small>Automático</small></span><strong className={stored ? 'finance-value' : undefined}>{formatMoney(stored)}</strong>
                            </div> : <label className="finance-line">
                                <span>{name}</span>
                                <span className="finance-money-input">
                                    <input
                                        aria-label={`${name}, ${label.toLowerCase()} de ${monthNames[month]}`}
                                        className="app-input"
                                        type="text"
                                        inputMode="decimal"
                                        placeholder="0,00"
                                        autoComplete="off"
                                        disabled={busy}
                                        value={draft[key]?.text ?? (stored ? String(stored).replace('.', ',') : '')}
                                        onChange={event => onChange(key, { month, group, name, text: event.target.value })}
                                    />
                                    <span aria-hidden="true">€</span>
                                </span>
                            </label>}
                        </li>;
                    })}
                </ul>
            </section>
        ))}
    </div>;
}

export default function FinanceBudget({ year, yearControl, data, draft, onChange, busy, categoryControl }) {
    const [month, setMonth] = useState(() => year === new Date().getFullYear() ? new Date().getMonth() : 0);
    const [annual, setAnnual] = useState(false);
    const monthly = useMemo(() => {
        const preview = { ...data.monthly };
        for (const { month, group, name, text } of Object.values(draft)) {
            const amount = Number(text.trim().replace(',', '.'));
            if (!Number.isSafeInteger(Math.round(amount * 100))) continue;
            const entry = preview[month];
            preview[month] = { ...entry, [group]: { ...entry?.[group], [name]: amount } };
        }
        return preview;
    }, [data.monthly, draft]);
    const totals = budgetTotals(annual ? Object.values(monthly) : [monthly[month]]);

    return (
        <div className="finance-division">
            <div className="finance-view-controls" data-annual={annual}>
                {!annual && <div className="app-period finance-month" role="group" aria-label="Mes del presupuesto">
                    <button type="button" className="app-control" aria-label="Mes anterior" disabled={month === 0} onClick={() => setMonth(value => value - 1)}><ChevronLeft size={18} /></button>
                    <label className="sr-only" htmlFor="budget-month">Mes</label>
                    <select id="budget-month" className="finance-month-select" value={month} onChange={event => setMonth(Number(event.target.value))}>
                        {monthNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
                    </select>
                    <button type="button" className="app-control" aria-label="Mes siguiente" disabled={month === 11} onClick={() => setMonth(value => value + 1)}><ChevronRight size={18} /></button>
                </div>}
                {yearControl}
                <div className="app-subnav" role="group" aria-label="Vista del presupuesto">
                    <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>Mensual</button>
                    <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>Anual</button>
                </div>
                {categoryControl}
            </div>
            <BudgetSummary totals={totals} />
            {annual
                ? <YearOverview monthly={monthly} onSelect={value => { setMonth(value); setAnnual(false); }} />
                : <BudgetLines month={month} data={data} draft={draft} onChange={onChange} busy={busy} />}
        </div>
    );
}

function CategoryList({ group, label, items, onChange, busy }) {
    const [newName, setNewName] = useState('');
    const [editing, setEditing] = useState(null);
    const [draftName, setDraftName] = useState('');

    return <section className="finance-category-list" data-tone={group === 'incomes' ? 'positive' : 'negative'}>
        <h3 className="finance-value">{label}</h3>
        <form className="finance-category-add" onSubmit={async event => {
            event.preventDefault();
            if (await onChange(group, { action: 'add', nextName: newName })) setNewName('');
        }}>
            <input aria-label={`Nueva categoría de ${label.toLowerCase()}`} className="app-input" placeholder="Nueva categoría" value={newName} disabled={busy} maxLength={60} onChange={event => setNewName(event.target.value)} />
            <button type="submit" className="app-action" disabled={busy || !newName.trim()}><Plus size={17} /> Añadir</button>
        </form>
        <ul>
            {items.map((name, index) => <li key={name}>
                {editing === name ? (
                    <form className="finance-category-add" onSubmit={async event => {
                        event.preventDefault();
                        if (await onChange(group, { action: 'rename', name, nextName: draftName })) setEditing(null);
                    }}>
                        <input aria-label={`Nombre de ${name}`} className="app-input" value={draftName} disabled={busy} maxLength={60} onChange={event => setDraftName(event.target.value)} autoFocus />
                        <button type="submit" className="app-action" aria-label="Guardar nombre" disabled={busy || !draftName.trim()}><Save size={17} /></button>
                        <button type="button" className="app-control" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button>
                    </form>
                ) : (
                    <div className="finance-category-row">
                        <span>{name}</span>
                        <div className="finance-row-actions">
                            <button type="button" className="app-control" aria-label={`Subir ${name}`} disabled={busy || index === 0} onClick={() => onChange(group, { action: 'move', name, direction: -1 })}><ArrowUp size={16} /></button>
                            <button type="button" className="app-control" aria-label={`Bajar ${name}`} disabled={busy || index === items.length - 1} onClick={() => onChange(group, { action: 'move', name, direction: 1 })}><ArrowDown size={16} /></button>
                            <button type="button" className="app-control" aria-label={`Renombrar ${name}`} disabled={busy} onClick={() => { setEditing(name); setDraftName(name); }}><Edit2 size={16} /></button>
                            <button type="button" className="app-control finance-destructive" aria-label={`Eliminar ${name}`} disabled={busy} onClick={() => {
                                if (window.confirm(`¿Eliminar la categoría «${name}» y sus importes de este año?`)) onChange(group, { action: 'delete', name });
                            }}><Trash2 size={16} /></button>
                        </div>
                    </div>
                )}
            </li>)}
        </ul>
    </section>;
}

export function BudgetCategories({ data, busy, error, onClose, onChange }) {
    return <AppDialog title="Categorías del presupuesto" busy={busy} onClose={onClose}>
        <div className="finance-division">
            {error && <p role="alert" className="app-alert-banner">{error}</p>}
            {Object.entries(budgetGroups).map(([group, { categories, automatic, label }]) => (
                <CategoryList key={group} group={group} label={label} items={(data[categories] ?? []).filter(name => !automatic.includes(name))} busy={busy} onChange={onChange} />
            ))}
        </div>
    </AppDialog>;
}
