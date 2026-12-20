import React, { useId, useMemo, useState } from 'react';
import { BarChart2, LineChart, PieChart, TrendingUp, X } from 'lucide-react';
import { formatMoney, formatSignedMoney, formatShare } from '../lib/money';
import { cents } from '../lib/commonAccount';
import ExpenseChart from './ExpenseChart';

const axisValue = new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 2 });
const totalSeries = [{ id: 'absoluteTotal', name: 'Total', color: 'var(--app-accent)' }];
const sum = (months, id) => months.reduce((total, month) => total + cents(month[id] || 0), 0) / 100;

function distribution(months, categories, total) {
    const rows = categories.map(({ id, name, color }) => ({ id, name, color, value: sum(months, id) }));
    const rest = cents(total) - rows.reduce((amount, row) => amount + cents(row.value), 0);
    if (rest) rows.push({ id: 'unselected', name: 'Resto de gastos', value: rest / 100, color: 'var(--app-muted)' });
    return rows;
}

// Group up to three series and stack larger sets, keeping refunds below zero.
function plotLayout(months, series) {
    const stacked = series.length > 3;
    let min = 0, max = 0;
    const columns = months.map(month => {
        let positive = 0, negative = 0;
        const bars = series.map(({ id, color }) => {
            const amount = month[id] || 0;
            const base = stacked ? (amount < 0 ? negative : positive) : 0;
            const end = base + amount;
            if (amount < 0) negative = end;
            else positive = end;
            min = Math.min(min, end);
            max = Math.max(max, end);
            return { id, color, bottom: Math.min(base, end), height: Math.abs(amount) };
        });
        return { month, bars };
    });
    const target = Math.max(1, (max - min) * 100 / 4);
    const unit = 10 ** Math.floor(Math.log10(target));
    const step = Math.ceil([1, 2, 2.5, 5, 10].find(factor => factor * unit >= target) * unit) / 100;
    const low = Math.floor(min / step);
    const high = Math.max(low + 1, Math.ceil(max / step));
    const scale = 100 / ((high - low) * step);
    const ticks = Array.from({ length: high - low + 1 }, (_, i) => (high - i) * step);
    const position = value => (value - low * step) * scale;
    return { columns, stacked, ticks, scale, position };
}

function Range({ months, range: [start, end], onChange }) {
    if (months.length < 2) return null;
    const percent = index => index * 100 / (months.length - 1) + '%';
    return <div className="trend-zoom">
        <span>{months[start].name}</span>
        <div style={{ '--start': percent(start), '--end': percent(end) }}>
            <input type="range" min={0} max={months.length - 1} value={start}
                aria-label="Mes inicial" aria-valuetext={months[start].period}
                onChange={event => onChange([Math.min(end, Number(event.target.value)), end])} />
            <input type="range" min={0} max={months.length - 1} value={end}
                aria-label="Mes final" aria-valuetext={months[end].period}
                onChange={event => onChange([start, Math.max(start, Number(event.target.value))])} />
        </div>
        <span>{months[end].name}</span>
    </div>;
}

function Area({ columns, position }) {
    const fillId = useId();
    if (columns.length < 2) return null;
    const inset = 50 / columns.length;
    const points = columns.map(({ month }, i) => [inset * (2 * i + 1), 100 - position(month.absoluteTotal)]);
    const baseline = 100 - position(0);
    return <svg className="trend-area" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
            <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity=".28" />
                <stop offset="100%" stopColor="currentColor" stopOpacity=".02" />
            </linearGradient>
        </defs>
        <polygon points={[[inset, baseline], ...points, [100 - inset, baseline]].join(' ')} fill={`url(#${fillId})`} />
        <polyline points={points.join(' ')} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke"
            strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>;
}

function MonthChange({ current, previous }) {
    if (!previous) return null;
    const delta = cents(current.absoluteTotal) - cents(previous.absoluteTotal);
    return <small>
        {formatSignedMoney(delta / 100)}
        {previous.absoluteTotal > 0 && ' (' + formatShare(delta / cents(previous.absoluteTotal)) + ')'}
        {' vs. ' + previous.name}
    </small>;
}

function Plot({ visible, series, line, average, pinned, onSelect }) {
    const [active, setActive] = useState(null);
    const { columns, stacked, ticks, scale, position } = useMemo(() => plotLayout(visible, series), [visible, series]);
    const longLabels = visible.some(month => month.name.length > 4);
    const interval = Math.ceil(columns.length / (longLabels ? 6 : 12));
    const medium = Math.ceil(columns.length / (longLabels ? 4 : 6));
    const narrow = Math.ceil(columns.length / (longLabels ? 3 : 4));
    const selected = columns[active]?.month;
    const values = month => series.map(item => item.name + ' ' + formatMoney(month[item.id] || 0)).join(' · ');
    const dismiss = () => { setActive(null); onSelect?.(null); };

    return <div className="expense-trend-plot">
        <div className="trend-axis" aria-hidden="true">
            {ticks.map(tick => <span key={tick}>{axisValue.format(tick)} €</span>)}
        </div>
        <div className="trend-bars" onPointerLeave={event => {
            if (event.pointerType === 'mouse') setActive(null);
        }}>
            {ticks.map(tick => <i key={tick} aria-hidden="true" style={{ bottom: position(tick) + '%' }} />)}
            {line && <Area columns={columns} position={position} />}
            {columns.map(({ month, bars }, index) => (
                <button key={month.period} type="button" aria-label={month.period + ' · ' + values(month)}
                    aria-pressed={onSelect ? pinned === index : undefined}
                    data-active={index === (active ?? pinned)} onFocus={() => setActive(index)} onBlur={() => setActive(null)}
                    onClick={() => {
                        setActive(index);
                        onSelect?.(pinned === index ? null : index);
                    }} onPointerEnter={() => setActive(index)}
                    onKeyDown={event => {
                        if (event.key === 'Escape') dismiss();
                        if (event.key === 'ArrowLeft') event.currentTarget.previousElementSibling?.focus();
                        if (event.key === 'ArrowRight') event.currentTarget.nextElementSibling?.focus();
                    }}>
                    {line ? <span className="trend-dot" style={{ bottom: position(month.absoluteTotal) + '%' }} /> :
                        <span className="trend-column" style={{ maxWidth: stacked ? 38 : series.length * 38 }}>
                            {bars.map((bar, i) => bar.height > 0 && <span key={bar.id} style={{
                                background: bar.color, bottom: position(bar.bottom) + '%',
                                height: bar.height * scale + '%',
                                left: stacked ? 0 : (100 * i / series.length) + '%',
                                width: stacked ? '100%' : `calc(${100 / series.length}% - 1px)`,
                            }} />)}
                        </span>}
                    <span className="trend-label" data-wide={index % interval === 0}
                        data-medium={index % medium === 0} data-narrow={index % narrow === 0}>{month.name}</span>
                </button>
            ))}
            {average != null && columns.length > 1 && <i aria-hidden="true" className="trend-average"
                style={{ bottom: position(average) + '%' }} />}
            {selected && <div className="trend-detail" aria-hidden="true" data-right={active < columns.length / 2}>
                <strong>{selected.period}</strong>
                {series.map(item => <div key={item.id}>
                    <span className="expense-swatch" style={{ backgroundColor: item.color }} />
                    {item.name} <b>{formatMoney(selected[item.id] || 0)}</b>
                </div>)}
                {average != null && <MonthChange current={selected} previous={visible[active - 1]} />}
            </div>}
        </div>
    </div>;
}

function Overview({ months, categories }) {
    const [range, setRange] = useState([0, months.length - 1]);
    const [pinned, setPinned] = useState(null);
    const [line, setLine] = useState(true);
    const visible = useMemo(() => months.slice(range[0], range[1] + 1), [months, range]);
    const total = sum(visible, 'absoluteTotal');
    const average = total / visible.length;
    const peak = visible.reduce((highest, month) => month.absoluteTotal > highest.absoluteTotal ? month : highest);
    const selected = visible[pinned];
    const breakdown = distribution(selected ? [selected] : visible, categories, selected?.absoluteTotal ?? total);
    const period = visible.length === 1 ? visible[0].period : visible[0].name + ' – ' + visible.at(-1).name;
    return <div className="stats-overview" data-single={!categories.length}>
        <div className="app-panel stats-card">
            <div className="stats-card-heading">
                <h3><TrendingUp size={18} aria-hidden="true" />Gasto mensual</h3>
                <div className="app-subnav" role="group" aria-label="Tipo de gráfica">
                    <button type="button" aria-label="Línea" title="Línea" aria-pressed={line} onClick={() => setLine(true)}><LineChart size={17} /></button>
                    <button type="button" aria-label="Barras" title="Barras" aria-pressed={!line} onClick={() => setLine(false)}><BarChart2 size={17} /></button>
                </div>
            </div>
            <dl className="stats-metrics">
                <div><dt>Total del periodo</dt><dd>{formatMoney(total)}</dd></div>
                {visible.length > 1 && <>
                    <div><dt className="stats-average">Media mensual</dt><dd>{formatMoney(average)}</dd></div>
                    <div><dt>Máximo · {peak.name}</dt><dd>{formatMoney(peak.absoluteTotal)}</dd></div>
                </>}
            </dl>
            <section className="expense-trend" aria-label="Gasto total por mes">
                <Plot key={range.join('-')} visible={visible} series={totalSeries} average={average} line={line}
                    pinned={pinned} onSelect={categories.length ? setPinned : undefined} />
                <Range months={months} range={range} onChange={next => { setRange(next); setPinned(null); }} />
            </section>
        </div>
        {categories.length > 0 && <ExpenseChart key={selected?.period ?? period} title="Distribución del gasto"
            icon={PieChart} data={breakdown} total={selected?.absoluteTotal ?? total}>
            {selected ? <button className="stats-period-clear" type="button" onClick={() => setPinned(null)}
                aria-label="Ver todo el intervalo">{selected.period}<X size={14} /></button>
                : <span className="stats-period">{period}</span>}
        </ExpenseChart>}
    </div>;
}

function Categories({ months, categories }) {
    const [range, setRange] = useState([0, months.length - 1]);
    const [filter, setFilter] = useState(null);
    const visible = useMemo(() => months.slice(range[0], range[1] + 1), [months, range]);
    const selected = categories.find(item => item.id === filter);
    const series = useMemo(() => selected ? [selected] : categories, [categories, selected]);
    const hasData = categories.some(category => months.some(month => month[category.id]));
    if (!hasData) return <p className="app-panel expense-stats-note">{categories.length
        ? 'Sin gasto en las categorías seleccionadas.' : 'Sin categorías seleccionadas.'}</p>;
    return <div className="app-panel stats-card">
        <div className="stats-card-heading">
            <h3><BarChart2 size={18} aria-hidden="true" />Gasto por categoría</h3>
            <div role="group" aria-label="Comparar categorías" className="stats-filters">
                {categories.length > 1 && <button type="button" onClick={() => setFilter(null)} aria-pressed={!selected}>Todas</button>}
                {categories.map(item => <button key={item.id} type="button" aria-pressed={selected === item}
                    onClick={() => setFilter(selected === item ? null : item.id)}>
                    <span className="expense-swatch" style={{ backgroundColor: item.color }} />{item.name}
                    <strong>{formatMoney(sum(visible, item.id))}</strong>
                </button>)}
            </div>
        </div>
        <section className="expense-trend" aria-label="Gasto por categoría">
            <Plot key={range.join('-')} visible={visible} series={series} />
            <Range months={months} range={range} onChange={setRange} />
        </section>
    </div>;
}

export default function HouseExpenseCharts({ months, categories }) {
    // Don't draw a drop to zero or dilute the average with future months.
    const plotted = useMemo(() => {
        const last = months.findLastIndex(month => !month.future || month.absoluteTotal || categories.some(cat => month[cat.id]));
        return months.slice(0, last + 1);
    }, [months, categories]);
    if (!plotted.length) return null;
    const period = plotted[0].period + plotted.at(-1).period;
    return <>
        <Overview key={period} months={plotted} categories={categories} />
        <Categories key={'categories-' + period} months={plotted} categories={categories} />
        <details className="app-panel expense-month-details">
            <summary>Desglose mensual</summary>
            {plotted.filter(month => month.absoluteTotal || categories.some(cat => month[cat.id])).map(month => (
                <section key={month.period}>
                    <h4><span>{month.period}</span><strong>{formatMoney(month.absoluteTotal)}</strong></h4>
                    <dl>{distribution([month], categories, month.absoluteTotal).filter(row => row.value).map(row => <div key={row.id}>
                        <dt>{row.name}</dt><dd>{formatMoney(row.value)}</dd>
                    </div>)}</dl>
                </section>
            ))}
        </details>
    </>;
}
