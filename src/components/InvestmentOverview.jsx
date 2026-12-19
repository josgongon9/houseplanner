import React, { useRef, useState } from 'react';
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight, Layers, Percent, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { amountTone } from '../lib/investmentBudget';
import { formatMoney, formatROI, formatSignedMoney } from '../lib/money';
import './InvestmentOverview.css';

function Metric({ label, value, icon: Icon, format = formatSignedMoney, tone = amountTone(value) }) {
    return <div data-tone={tone}>
        <dt>{Icon && <Icon aria-hidden="true" size={17} />}{label}</dt>
        <dd className="finance-value">{format(value)}</dd>
    </div>;
}

function AnnualBreakdown({ years, onYear }) {
    const [expanded, setExpanded] = useState(false);
    const peak = years.reduce((max, row) => Math.max(max, Math.abs(row.total)), 0);
    const visible = expanded ? years : years.slice(0, 4);
    return <section className="app-panel investment-breakdown" aria-label="Desglose por año">
        <h2><BarChart3 size={19} aria-hidden="true" />Desglose por año</h2>
        <div className="investment-grid investment-labels" aria-hidden="true">
            <span>Año</span><span>Invertido</span><span>Ventas netas</span><span>Dividendos</span><span>ROI de ventas</span><span>Total</span>
        </div>
        {visible.map(row => (
            <button type="button" key={row.year} className="investment-grid investment-row" onClick={() => onYear(row.year)}>
                <strong>{row.year || 'Sin año'}</strong>
                <span><small>Invertido</small>{formatMoney(row.invested)}</span>
                <span className="finance-value" data-tone={amountTone(row.netSales)}><small>Ventas netas</small>{formatSignedMoney(row.netSales)}</span>
                <span className="finance-value" data-tone={amountTone(row.income)}><small>Dividendos</small>{formatSignedMoney(row.income)}</span>
                <span className="finance-value" data-tone={amountTone(row.roi)}><small>ROI de ventas</small>{formatROI(row.roi)}</span>
                <strong className="finance-value investment-year-total" data-tone={amountTone(row.total)}
                    style={{ '--share': peak ? `${Math.abs(row.total) / peak * 100}%` : '0%' }}>
                    <span className="sr-only">Total </span>{formatSignedMoney(row.total)}
                </strong>
                <ChevronRight size={17} aria-hidden="true" />
            </button>
        ))}
        {years.length > 4 && <button className="app-control investment-more" type="button" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? 'Ver menos años' : `Ver los ${years.length} años`}</button>}
    </section>;
}

export default function InvestmentOverview({ period, years, selectedYear, onGlobal, onYear }) {
    const controls = useRef(null);
    const global = period.year === null;
    const dates = years.filter(row => row.year);
    const range = dates.length > 1 ? `${dates.at(-1).year}–${dates[0].year}` : dates[0]?.year;
    const selectYear = year => {
        onYear(year);
        controls.current.focus({ preventScroll: true });
        controls.current.scrollIntoView?.({ block: 'nearest' });
    };

    return <>
        <div className="investment-period">
            <div className="app-subnav" role="group" aria-label="Periodo de inversiones">
                <button type="button" aria-pressed={global} onClick={onGlobal}><Layers size={16} aria-hidden="true" />Global</button>
                <button type="button" ref={controls} aria-pressed={!global} onClick={() => onYear(selectedYear)}>
                    <CalendarDays size={16} aria-hidden="true" />Por año
                </button>
            </div>
            {global ? <span>{range}</span> : <div className="app-period" role="group" aria-label="Año de inversiones">
                <button className="app-control" type="button" aria-label="Año anterior" disabled={selectedYear <= 1900}
                    onClick={() => onYear(selectedYear - 1)}><ChevronLeft size={18} /></button>
                <strong>{selectedYear || 'Sin año'}</strong>
                <button className="app-control" type="button" aria-label="Año siguiente" disabled={selectedYear >= 9999}
                    onClick={() => onYear(selectedYear ? selectedYear + 1 : new Date().getFullYear())}><ChevronRight size={18} /></button>
            </div>}
        </div>

        <section className="investment-overview" aria-label={global ? 'Resumen global' : `Resumen de ${selectedYear || 'operaciones sin año'}`}>
            <div className="app-panel investment-total">
                <h2>{global ? 'Resultado acumulado' : selectedYear ? `Resultado de ${selectedYear}` : 'Resultado sin año'}</h2>
                <strong className="finance-value" data-tone={amountTone(period.total)}>{formatSignedMoney(period.total)}</strong>
                <dl>
                    <Metric label="Resultado de ventas" value={period.netSales} />
                    <Metric label="Dividendos" value={period.income} />
                </dl>
            </div>
            <dl className="app-panel investment-metrics">
                <Metric icon={Wallet} label="Total invertido" value={period.invested} format={formatMoney} tone={null} />
                <Metric icon={Percent} label="ROI de ventas" value={period.roi} format={formatROI} />
                <Metric icon={TrendingUp} label="Plusvalías" value={period.gains} />
                <Metric icon={TrendingDown} label="Pérdidas" value={-period.losses} />
            </dl>
        </section>
        {global && years.length > 0 && <AnnualBreakdown years={years} onYear={selectYear} />}
    </>;
}
