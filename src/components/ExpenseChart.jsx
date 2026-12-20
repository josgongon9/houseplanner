import React, { useState } from 'react';
import Avatar from './Avatar';
import { formatMoney, formatShare } from '../lib/money';

export default function ExpenseChart({ title, icon: Icon, data, total, children }) {
    const [pinned, setPinned] = useState(null);
    const [hovered, setHovered] = useState(null);
    const active = hovered ?? pinned;
    const selected = data.find(item => item.id === active);
    if (!data.length) return null;
    const sum = data.reduce((value, item) => value + item.value, 0);
    const share = value => total ? formatShare(value / total) : '—';
    let offset = 0;

    return (
        <section className="app-panel expense-chart" aria-label={title}>
            <h3><Icon size={18} aria-hidden="true" />{title}</h3>
            {children}
            {sum > 0 && data.every(item => item.value >= 0) && <div className="expense-donut" aria-hidden="true">
                <svg viewBox="0 0 160 160" onPointerLeave={() => setHovered(null)}>
                    {data.filter(item => item.value > 0).map(item => {
                        const length = item.value / sum * 100;
                        const start = offset;
                        offset += length;
                        const gap = data.length > 1 ? Math.min(0.7, length * 0.15) : 0;
                        return <circle key={item.id} cx="80" cy="80" r="65" pathLength="100"
                            fill="none" stroke={item.color} strokeWidth={item.id === active ? 24 : 18}
                            strokeDasharray={`${length - gap} ${100 - length + gap}`} strokeDashoffset={-start}
                            transform="rotate(-90 80 80)" onPointerEnter={() => setHovered(item.id)}>
                            <title>{item.name} · {formatMoney(item.value)} · {share(item.value)}</title>
                        </circle>;
                    })}
                </svg>
                <div>
                    <span>{selected ? share(selected.value) : 'Total'}</span>
                    <strong>{formatMoney(selected?.value ?? total)}</strong>
                </div>
            </div>}
            <ul onPointerLeave={() => setHovered(null)}>
                {data.map(item => (
                    <li key={item.id}>
                        <button type="button" aria-pressed={pinned === item.id} data-active={active === item.id}
                            aria-label={`${item.name} ${formatMoney(item.value)} · ${share(item.value)}`}
                            onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(item.id); }}
                            onClick={() => { setHovered(null); setPinned(item.id === pinned ? null : item.id); }}>
                            <span className="expense-swatch" style={{ backgroundColor: item.color }} aria-hidden="true" />
                            <span className="expense-series-name">
                                {item.member && <Avatar url={item.member.photoURL} name={item.member.displayName} size="xs" />}
                                {item.icon && <span aria-hidden="true">{item.icon}</span>}
                                {item.name}
                            </span>
                            <strong>{formatMoney(item.value)}</strong>
                            <span className="expense-share">{share(item.value)}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
