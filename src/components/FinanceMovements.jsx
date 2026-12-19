import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import AppDialog from './AppDialog';
import InvestmentOverview from './InvestmentOverview';
import { formatROI } from '../lib/money';
import { FinanceStat } from './FinanceBudget';
import { amountTone, asNumber, formatMoney, formatSignedMoney, recordDate, recordYear, saleProfit, investmentHistory, investmentPeriod, returnOn, sumAmounts, toCents } from '../lib/investmentBudget';

const descriptions = {
    sale: { title: 'Ventas', singular: 'venta', add: 'Añadir venta', empty: 'No hay ventas en este periodo.' },
    dividend: { title: 'Dividendos', singular: 'dividendo', add: 'Añadir dividendo', empty: 'No hay dividendos en este periodo.' },
    savings: { title: 'Movimientos', singular: 'movimiento', add: 'Añadir movimiento', empty: 'No hay movimientos en este periodo.' },
};

const displayDate = value => {
    const date = recordDate(value);
    return date ? format(parseISO(date), 'd MMM yyyy', { locale: es }) : 'Sin fecha';
};
const amountOf = (item, type) => type === 'sale' ? saleProfit(item) : asNumber(item.amount);
const nameOf = (item, type) => (type === 'savings' ? item.concept : item.company) || 'Sin nombre';

function OperationEditor({ type, year, entry, onSave, onClose }) {
    const today = new Date();
    const defaultDate = year === today.getFullYear() ? format(today, 'yyyy-MM-dd') : `${year}-01-01`;
    const [date, setDate] = useState(recordDate(entry?.date) || defaultDate);
    const [name, setName] = useState(entry?.company || entry?.concept || '');
    const [buy, setBuy] = useState(entry?.buyAmount ?? '');
    const [sell, setSell] = useState(entry?.sellAmount ?? '');
    const [amount, setAmount] = useState(entry?.amount ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const { singular, add } = descriptions[type];

    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        const sale = type === 'sale';
        const validAmounts = sale ? [buy, sell].every(value => value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0)
            : amount !== '' && Number.isFinite(Number(amount)) && toCents(amount) !== 0;
        if (!recordDate(date) || !name.trim() || !validAmounts) {
            setError('Revisa la fecha, el nombre y los importes.');
            return;
        }

        const nameKey = type === 'savings' ? 'concept' : 'company';
        const operation = { type, date, year: Number(date.slice(0, 4)), [nameKey]: name.trim() };
        if (sale) {
            operation.buyAmount = toCents(buy) / 100;
            operation.sellAmount = toCents(sell) / 100;
            operation.profit = (toCents(sell) - toCents(buy)) / 100;
            operation.roi = returnOn(operation.profit, operation.buyAmount);
        } else {
            operation.amount = toCents(amount) / 100;
        }

        setBusy(true);
        setError('');
        try {
            await onSave(operation, entry?.id);
            onClose();
        } catch {
            setError('No se pudo guardar. Tus datos siguen aquí.');
            setBusy(false);
        }
    }

    return <AppDialog title={entry ? `Editar ${singular}` : add} onClose={onClose} busy={busy}>
        <form className="finance-division" onSubmit={submit}>
            <fieldset className="finance-operation-fields" disabled={busy}>
                <label className="app-field">{type === 'savings' ? 'Concepto' : 'Empresa'}
                    <input className="app-input" value={name} onChange={event => setName(event.target.value)} maxLength={100} required />
                </label>
                <label className="app-field">Fecha<input type="date" className="app-input" value={date} onChange={event => setDate(event.target.value)} required /></label>
                {type === 'sale' ? (
                    <>
                        <label className="app-field">Compra (€)<input type="number" inputMode="decimal" min="0" step="0.01" value={buy} onChange={event => setBuy(event.target.value)} className="app-input" required /></label>
                        <label className="app-field">Venta (€)<input type="number" inputMode="decimal" min="0" step="0.01" value={sell} onChange={event => setSell(event.target.value)} className="app-input" required /></label>
                    </>
                ) : <label className="app-field">{type === 'dividend' ? 'Importe neto (€)' : 'Importe (€)'}
                    <input type="number" inputMode="decimal" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} className="app-input" required />
                </label>}
            </fieldset>
            {error && <p role="alert" className="app-alert-banner">{error}</p>}
            <div className="finance-form-actions">
                <button type="button" className="app-control" disabled={busy} onClick={onClose}>Cancelar</button>
                <button type="submit" className="app-action" disabled={busy}>{busy ? 'Guardando…' : entry ? 'Actualizar' : 'Guardar'}</button>
            </div>
        </form>
    </AppDialog>;
}

function DeleteOperation({ type, entry, onRemove, onClose }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function remove() {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            await onRemove(entry.id);
            onClose();
        } catch {
            setError('No se pudo eliminar el registro.');
            setBusy(false);
        }
    }

    return <AppDialog title={`Eliminar ${descriptions[type].singular}`} busy={busy} onClose={onClose}>
        <div className="finance-division">
            <p>{nameOf(entry, type)} · {displayDate(entry.date)} · {formatMoney(amountOf(entry, type))}</p>
            {error && <p role="alert" className="app-alert-banner">{error}</p>}
            <div className="finance-form-actions">
                <button type="button" className="app-control" disabled={busy} onClick={onClose}>Cancelar</button>
                <button type="button" className="app-control finance-destructive" disabled={busy} onClick={remove}>{busy ? 'Eliminando…' : 'Eliminar'}</button>
            </div>
        </div>
    </AppDialog>;
}

const commonSorts = [
    { key: 'date', label: 'Más recientes' },
    { key: 'oldest', label: 'Más antiguos' },
    { key: 'name', label: 'Nombre A–Z' },
    { key: 'amount', label: 'Mayor importe' },
    { key: 'lowest', label: 'Menor importe' },
];
const saleSorts = [
    { key: 'buy', label: 'Mayor compra' },
    { key: 'sell', label: 'Mayor venta' },
    { key: 'roi', label: 'Mayor rentabilidad' },
];

function ordered(entries, type, sort) {
    const byDate = (a, b) => recordDate(b.date).localeCompare(recordDate(a.date));
    const comparators = {
        date: byDate,
        oldest: (a, b) => byDate(b, a),
        name: (a, b) => nameOf(a, type).localeCompare(nameOf(b, type), 'es'),
        amount: (a, b) => amountOf(b, type) - amountOf(a, type),
        lowest: (a, b) => amountOf(a, type) - amountOf(b, type),
        buy: (a, b) => asNumber(b.buyAmount) - asNumber(a.buyAmount),
        sell: (a, b) => asNumber(b.sellAmount) - asNumber(a.sellAmount),
        roi: (a, b) => {
            const first = returnOn(saleProfit(a), asNumber(a.buyAmount));
            const second = returnOn(saleProfit(b), asNumber(b.buyAmount));
            if (first === null) return second === null ? 0 : 1;
            return second === null ? -1 : second - first;
        },
    };
    return [...entries].sort((a, b) => comparators[sort](a, b) || byDate(a, b));
}

function MovementList({ entries, type, year, onSave, onRemove, controls, heading, tabs }) {
    const [limit, setLimit] = useState(20);
    const [sort, setSort] = useState('date');
    const [editor, setEditor] = useState(null);
    const [deletion, setDeletion] = useState(null);
    const [message, setMessage] = useState('');
    const { add, empty, singular, title } = descriptions[type];
    const sorted = useMemo(() => ordered(entries, type, sort), [entries, type, sort]);
    const sale = type === 'sale';
    const sortControl = entries.length > 1 && <label className="app-field">
        <span>Ordenar</span>
        <select className="app-input" value={sort} onChange={event => setSort(event.target.value)}>
            {(sale ? [...commonSorts, ...saleSorts] : commonSorts).map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>
    </label>;

    return <section className="app-panel finance-history" aria-label={heading ?? title}>
        <header className="finance-history-header">
            {tabs ?? <h2>{heading ?? title}</h2>}
            {tabs && sortControl}
            <button type="button" className="app-action" aria-label={add} onClick={() => { setMessage(''); setEditor({}); }}>
                <Plus size={18} />{tabs ? <span>Añadir<span className="investment-add-type"> {singular}</span></span> : add}
            </button>
        </header>
        {!tabs && <div className="finance-history-controls">
            {controls}
            {sortControl}
        </div>}
        {!!message && <p className="finance-history-message" role="status">{message}</p>}
        {sorted.length ? <ul className="finance-movement-list">
            {(tabs ? sorted.slice(0, limit) : sorted).map(item => {
                const value = amountOf(item, type);
                const name = nameOf(item, type);
                const roi = sale ? returnOn(value, asNumber(item.buyAmount)) : null;
                return <li key={item.id}>
                    <div className="finance-movement-main">
                        <div><h3>{name}</h3><span>{displayDate(item.date)}</span></div>
                        <strong className="finance-value" data-tone={amountTone(value)}>{formatSignedMoney(value)}</strong>
                    </div>
                    <div className="finance-movement-footer">
                        {sale && <dl className="finance-movement-meta">
                            <div><dt>Compra</dt><dd>{formatMoney(asNumber(item.buyAmount))}</dd></div>
                            <div><dt>Venta</dt><dd>{formatMoney(asNumber(item.sellAmount))}</dd></div>
                            <div><dt>ROI</dt><dd className="finance-value" data-tone={amountTone(roi)}>{formatROI(roi)}</dd></div>
                        </dl>}
                        <div className="finance-row-actions">
                            <button type="button" className="app-control" aria-label={`Editar ${singular} ${name}`} onClick={() => { setMessage(''); setEditor({ entry: item }); }}><Edit2 size={16} /></button>
                            <button type="button" className="app-control finance-destructive" aria-label={`Eliminar ${singular} ${name}`} onClick={() => { setMessage(''); setDeletion(item); }}><Trash2 size={16} /></button>
                        </div>
                    </div>
                </li>;
            })}
        </ul> : <p className="app-empty">{empty}</p>}
        {tabs && sorted.length > limit && <button type="button" className="app-control investment-more"
            onClick={() => setLimit(limit + 20)}>Ver más {sale ? 'ventas' : 'dividendos'} ({sorted.length - limit})</button>}
        {editor && <OperationEditor type={type} year={year} entry={editor.entry} onClose={() => setEditor(null)} onSave={async (operation, id) => {
            await onSave(operation, id);
            setMessage(operation.year === year ? 'Registro guardado' : `Registro guardado en ${operation.year}`);
        }} />}
        {deletion && <DeleteOperation type={type} entry={deletion} onClose={() => setDeletion(null)} onRemove={async id => {
            await onRemove(id);
            setMessage('Registro eliminado');
        }} />}
    </section>;
}

export function FinanceInvestments({ initialYear, stocks, dividends, onSave, onRemove }) {
    const [type, setType] = useState('sale');
    const [global, setGlobal] = useState(true);
    const [year, setYear] = useState(initialYear);
    const history = useMemo(() => investmentHistory(stocks, dividends), [stocks, dividends]);
    const period = global ? history.global : history.years.find(row => row.year === year) ?? investmentPeriod([], [], year);
    const showYear = value => {
        setYear(value);
        setGlobal(false);
    };

    return <div className="finance-division investments">
        <InvestmentOverview period={period} years={history.years} onYear={showYear} onGlobal={() => setGlobal(true)}
            selectedYear={year} />
        <MovementList key={String(period.year) + type} type={type} year={period.year || new Date().getFullYear()}
            entries={type === 'sale' ? period.stocks : period.dividends} onSave={onSave} onRemove={onRemove}
            tabs={<div className="app-subnav investment-tabs" role="group" aria-label="Tipo de inversión">
                <button type="button" aria-pressed={type === 'sale'} onClick={() => setType('sale')}>Ventas <span>{period.stocks.length}</span></button>
                <button type="button" aria-pressed={type === 'dividend'} onClick={() => setType('dividend')}>Dividendos <span>{period.dividends.length}</span></button>
            </div>} />
    </div>;
}

export function FinanceAccounts({ year, entries, onSave, onRemove }) {
    const [allYears, setAllYears] = useState(false);
    const current = entries.filter(item => recordYear(item) === year);
    const amounts = current.map(item => asNumber(item.amount));
    const contributions = sumAmounts(amounts.filter(amount => amount > 0));
    const withdrawals = sumAmounts(amounts.filter(amount => amount < 0));
    const balance = sumAmounts(entries.map(item => item.amount));
    return <div className="finance-division">
        <dl className="finance-stats">
            <FinanceStat label="Saldo total" value={formatMoney(balance)} tone={amountTone(balance)} />
            <FinanceStat label={`Aportaciones en ${year}`} value={formatSignedMoney(contributions)} tone={amountTone(contributions)} />
            <FinanceStat label={`Retiradas en ${year}`} value={formatSignedMoney(withdrawals)} tone={amountTone(withdrawals)} />
        </dl>
        <MovementList key={year} heading="Cuenta remunerada" type="savings" year={year} entries={allYears ? entries : current} onSave={onSave} onRemove={onRemove}
            controls={<div className="app-subnav" role="group" aria-label="Periodo de movimientos">
                <button type="button" aria-pressed={!allYears} onClick={() => setAllYears(false)}>{year}</button>
                <button type="button" aria-pressed={allYears} onClick={() => setAllYears(true)}>Todos los años</button>
            </div>} />
    </div>;
}
