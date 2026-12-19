import React from 'react';
import { BarChart2, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, Brush } from 'recharts';
import { formatMoney } from '../lib/money';

const axisValue = new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 1 });
const totalSeries = [{ id: 'absoluteTotal', name: 'Total', color: 'var(--app-accent)' }];

function Trend({ title, icon: Icon, months, series }) {
    return (
        <section className="expense-trend" aria-label={title}>
            <h3><Icon size={16} aria-hidden="true" />{title}</h3>
            <div className="expense-trend-plot">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={months} barGap={1} barCategoryGap="12%" margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--app-line)" vertical={false} />
                        <XAxis dataKey="name" fontSize={11} stroke="var(--app-muted)" axisLine={false} tickLine={false} minTickGap={12} />
                        <YAxis width={47} fontSize={11} stroke="var(--app-muted)" axisLine={false} tickLine={false}
                            tickFormatter={value => axisValue.format(value) + ' €'} />
                        <Tooltip
                            cursor={{ fill: 'var(--app-line)', opacity: 0.55 }}
                            formatter={(value, name) => [formatMoney(value), name]}
                            labelFormatter={(_, items) => items[0]?.payload.period}
                            itemStyle={{ color: 'var(--app-text)' }}
                            contentStyle={{ backgroundColor: 'var(--app-panel)', border: '1px solid var(--app-line)', borderRadius: '12px', fontSize: '13px' }}
                        />
                        {months.length > 1 && <Brush dataKey="period" height={24} stroke="var(--app-accent)"
                            fill="var(--app-raised)" travellerWidth={9} tickFormatter={() => ''} />}
                        {series.map(item => <Bar key={item.id} dataKey={item.id} name={item.name} fill={item.color}
                            stackId={series.length > 3 ? 'categories' : undefined}
                            maxBarSize={38} radius={series.length > 3 ? 0 : [4, 4, 0, 0]} isAnimationActive={false} />)}
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </section>
    );
}

export default function HouseExpenseCharts({ months, categories }) {
    const hasCategoryData = categories.some(category => months.some(month => month[category.id]));
    return (
        <>
            {!hasCategoryData && <p className="expense-stats-note">{categories.length
                ? 'Sin gasto en las categorías seleccionadas.' : 'Sin categorías seleccionadas.'}</p>}
            <div className={hasCategoryData ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : undefined}>
                {hasCategoryData && <Trend title="Gasto por categoría" icon={BarChart2} months={months} series={categories} />}
                <Trend title="Gasto total por mes" icon={TrendingUp} months={months} series={totalSeries} />
            </div>
            <details className="expense-month-details">
                <summary>Desglose mensual</summary>
                {months.filter(month => month.absoluteTotal).map(month => (
                    <section key={month.period}>
                        <h4><span>{month.period}</span><strong>{formatMoney(month.absoluteTotal)}</strong></h4>
                        <dl>{categories.filter(cat => month[cat.id]).map(cat => <div key={cat.id}>
                            <dt>{cat.name}</dt><dd>{formatMoney(month[cat.id])}</dd>
                        </div>)}</dl>
                    </section>
                ))}
            </details>
        </>
    );
}
