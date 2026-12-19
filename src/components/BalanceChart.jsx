import React, { useId, useMemo, useState } from 'react';
import { balancePlot } from '../lib/balanceHistory';
import { formatMoney } from '../lib/money';

const axisMoney = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const axisDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const axisMonth = new Intl.DateTimeFormat('es-ES', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function closestPoint(points, x) {
    let left = 0, right = points.length - 1;
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        if (x > (points[mid].x + points[mid + 1].x) / 2) left = mid + 1;
        else right = mid;
    }
    return left;
}

export default function BalanceChart({ series }) {
    const fillId = useId();
    const { points, ticks, path } = useMemo(() => balancePlot(series), [series]);
    const [active, setActive] = useState(null);
    const last = points.length - 1;
    const index = Math.min(active ?? last, last);
    const point = points[index];
    const span = points[last].day - points[0].day;
    const intervals = span >= 4 ? 4 : span;
    const dateFormat = span >= 180 ? axisMonth : axisDate;

    function inspect(event) {
        const box = event.currentTarget.getBoundingClientRect();
        setActive(closestPoint(points, (event.clientX - box.left) * 100 / box.width));
    }

    function navigate(event) {
        const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: last };
        if (event.key === 'Escape') setActive(null);
        if (!(event.key in next)) return;
        event.preventDefault();
        setActive(Math.min(last, Math.max(0, next[event.key])));
    }

    const label = fullDate.format(Date.parse(point.date));
    return <div className="balance-chart">
        <div className="balance-y" aria-hidden="true">
            {ticks.map(({ value, y }) => <span key={y}>{axisMoney.format(value)} €</span>)}
        </div>
        <div className="balance-plot" role="slider" tabIndex={0} aria-label="Evolución del dinero total"
            aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index + 1} aria-valuetext={`${label}, ${formatMoney(point.amount)}`}
            onFocus={() => setActive(current => current ?? last)} onBlur={() => setActive(null)} onKeyDown={navigate}
            onPointerDown={inspect} onPointerMove={inspect}
            onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null); }}>
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
                <defs>
                    <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="currentColor" stopOpacity=".23" />
                        <stop offset="100%" stopColor="currentColor" stopOpacity=".015" />
                    </linearGradient>
                </defs>
                {ticks.map(({ value, y }) => <line key={y} x1="0" x2="100" y1={y} y2={y}
                    vectorEffect="non-scaling-stroke" stroke={value === 0 ? 'var(--app-muted)' : 'var(--app-line)'}
                    strokeDasharray={value === 0 ? undefined : '4 4'} />)}
                {last > 0 && <>
                    <polygon points={`0,100 ${path} 100,100`} fill={`url(#${fillId})`} />
                    <polyline points={path} vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="2.75"
                        strokeLinejoin="round" strokeLinecap="round" fill="none" />
                </>}
            </svg>
            {points.length <= 35 && points.map(item => <i key={item.date} className="balance-point"
                style={{ left: `${item.x}%`, top: `${item.y}%` }} />)}
            {active !== null && <span className="balance-guide" style={{ left: `${point.x}%` }} />}
            <i className="balance-point balance-active" style={{ left: `${point.x}%`, top: `${point.y}%` }} />
            {active !== null && <div className="balance-tooltip" aria-hidden="true"
                style={{ left: `clamp(68px, ${point.x}%, 100% - 68px)`, top: `${point.y}%` }} data-below={point.y < 45}>
                <span>{label}</span><strong>{formatMoney(point.amount)}</strong>
            </div>}
            <div className="balance-x" aria-hidden="true">
                {Array.from({ length: intervals + 1 }, (_, i) => {
                    const day = points[0].day + Math.round(span * i / (intervals || 1));
                    return <span key={day} data-secondary={i !== 0 && i !== intervals && i !== intervals / 2}
                        style={{ left: intervals ? `${(day - points[0].day) * 100 / span}%` : '50%' }}>
                        {dateFormat.format(day * 86400000)}
                    </span>;
                })}
            </div>
        </div>
    </div>;
}
