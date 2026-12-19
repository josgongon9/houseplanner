import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { amountTone } from '../lib/investmentBudget';
import { formatMoney, formatSignedMoney, formatShare } from '../lib/money';
import { balanceChange, balancePeriodStart, balanceSeries, parseBalance } from '../lib/balanceHistory';
import AppDialog from './AppDialog';
import BalanceChart from './BalanceChart';
import './BalanceHistory.css';

const dateLabel = date => format(parseISO(date), 'd MMM yyyy', { locale: es });
const ranges = [[1, '1 mes'], [3, '3 meses'], [12, '1 año'], [0, 'Todo']];

function BalanceEditor({ action, series, onSave, onRemove, onClose }) {
    const { entry, remove } = action;
    const [date, setDate] = useState(entry?.date ?? format(new Date(), 'yyyy-MM-dd'));
    const [text, setText] = useState(entry ? entry.amount.toFixed(2).replace('.', ',') : '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const existing = series.find(row => row.date === date);

    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        const amount = parseBalance(text);
        if (!remove && (amount === null || !date)) {
            setError('Indica la fecha y un importe con un máximo de dos decimales.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            if (remove) await onRemove(entry.id);
            else await onSave(date, amount);
            onClose();
        } catch {
            setBusy(false);
            setError(remove ? 'No se pudo eliminar el saldo.' : 'No se pudo guardar el saldo. Inténtalo de nuevo.');
        }
    }

    return <AppDialog title={remove ? 'Eliminar saldo' : entry ? 'Editar saldo' : 'Registrar saldo'} busy={busy} onClose={onClose} className="sm:max-w-sm">
        <form onSubmit={submit} className="finance-division">
            {remove ? <p>¿Eliminar el saldo de <strong>{formatMoney(entry.amount)}</strong> del {dateLabel(entry.date)}?</p> : <>
                <label className="app-field">Fecha
                    <input type="date" className="app-input" required max="9999-12-31" disabled={busy || !!entry} value={date}
                        onChange={event => setDate(event.target.value)} />
                </label>
                <label className="app-field">Dinero total (€)
                    <input inputMode="decimal" className="app-input" required disabled={busy} value={text}
                        placeholder="0,00" onChange={event => setText(event.target.value)} />
                </label>
                {!entry && existing && <p className="finance-metric-note" role="status">Se sustituirá el saldo de {formatMoney(existing.amount)} de este día.</p>}
            </>}
            {error && <p role="alert" className="app-alert-banner">{error}</p>}
            <div className="finance-form-actions">
                <button className="app-control" type="button" disabled={busy} onClick={onClose}>Cancelar</button>
                <button className={remove ? 'app-control finance-destructive' : 'app-action'} disabled={busy} type="submit">
                    {remove ? busy ? 'Eliminando…' : 'Eliminar' : busy ? 'Guardando…' : existing ? 'Actualizar saldo' : 'Guardar saldo'}
                </button>
            </div>
        </form>
    </AppDialog>;
}

export default function BalanceHistory({ entries, onSave, onRemove }) {
    const [months, setMonths] = useState(0);
    const [limit, setLimit] = useState(8);
    const [action, setAction] = useState(null);
    const series = useMemo(() => balanceSeries(entries), [entries]);
    const start = balancePeriodStart(series, months);
    const period = useMemo(() => start ? series.filter(item => item.date >= start) : series, [series, start]);
    const last = period.at(-1);
    const change = period.length > 1 ? balanceChange(period[0], last) : null;
    const Trend = change?.difference < 0 ? TrendingDown : TrendingUp;

    function selectRange(value) {
        setMonths(value);
        setLimit(8);
    }

    return <div className="balance-view">
        <section className="app-panel balance-summary" aria-label="Evolución del saldo">
            <header>
                <h2>Dinero total</h2>
                <button type="button" className="app-action" onClick={() => setAction({})}><Plus size={18} />Registrar saldo</button>
            </header>
            {last ? <>
                <div className="balance-headline">
                    <div>
                        <span>Último saldo · {dateLabel(last.date)}</span>
                        <strong>{formatMoney(last.amount)}</strong>
                    </div>
                    {change && <div>
                        <span>Desde el {dateLabel(period[0].date)}</span>
                        <div className="balance-change finance-value" data-tone={amountTone(change.difference)}>
                            {change.difference !== 0 && <Trend size={17} aria-hidden="true" />}
                            {formatSignedMoney(change.difference)}
                            {change.percent !== null && <span>{formatShare(change.percent / 100)}</span>}
                        </div>
                    </div>}
                    <div className="app-subnav" role="group" aria-label="Periodo del saldo">
                        {ranges.map(([value, label]) => <button type="button" key={value} aria-pressed={months === value}
                            onClick={() => selectRange(value)}>{label}</button>)}
                    </div>
                </div>
                <BalanceChart key={months} series={period} />
            </> : <p className="app-empty">Registra tu primer saldo para ver la evolución.</p>}
        </section>
        {last && <section className="app-panel balance-history" aria-label="Historial de saldos">
            <h2>Historial de saldos <span>{period.length}</span></h2>
            <table>
                <thead><tr><th>Fecha</th><th>Saldo</th><th>Variación</th><th><span className="sr-only">Acciones</span></th></tr></thead>
                <tbody>{period.slice(-limit).reverse().map((entry, index) => {
                    const previous = period[period.length - 2 - index];
                    const delta = previous ? balanceChange(previous, entry).difference : null;
                    const label = dateLabel(entry.date);
                    return <tr key={entry.date}>
                        <th scope="row"><time dateTime={entry.date}>{label}</time></th>
                        <td>{formatMoney(entry.amount)}</td>
                        <td className="finance-value" data-tone={amountTone(delta)}>{delta === null ? '—' : formatSignedMoney(delta)}</td>
                        <td><div className="finance-row-actions">
                            <button type="button" className="app-control" aria-label={`Editar saldo del ${label}`} onClick={() => setAction({ entry })}><Edit2 size={16} /></button>
                            <button type="button" className="app-control finance-destructive" aria-label={`Eliminar saldo del ${label}`} onClick={() => setAction({ entry, remove: true })}><Trash2 size={16} /></button>
                        </div></td>
                    </tr>;
                })}</tbody>
            </table>
            {period.length > limit && <button className="app-control balance-more" type="button" onClick={() => setLimit(limit + 20)}>Ver más saldos ({period.length - limit})</button>}
        </section>}
        {action && <BalanceEditor action={action} series={series} onRemove={onRemove} onClose={() => setAction(null)}
            onSave={async (date, amount) => {
                await onSave(date, amount);
                if (start && date < start) selectRange(0);
            }} />}
    </div>;
}
