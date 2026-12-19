import { describe, expect, it } from 'vitest';
import { balanceChange, balancePeriodStart, balancePlot, balanceSeries, parseBalance } from './balanceHistory';

describe('balance history', () => {
    it('accepts localized amounts and rejects malformed or unsafe amounts', () => {
        expect(parseBalance(' 1.234.567,89 ')).toBe(1234567.89);
        expect(parseBalance('-4.5')).toBe(-4.5);
        expect(parseBalance('0,00')).toBe(0);
        for (const bad of ['', '1,234', '1e3', '--1', 'Infinity', '9007199254740991']) {
            expect(parseBalance(bad)).toBeNull();
        }
    });

    it('sorts valid entries and preserves irregular intervals across a clock change', () => {
        const series = balanceSeries([
            { date: '2026-04-04', amount: 400 }, { date: '2026-03-28', amount: -100 },
            { date: '2026-03-27', amount: 200 }, { date: '2026-02-31', amount: 800 },
            { date: '2026-04-05', amount: NaN },
        ]);
        const { points } = balancePlot(series);
        expect(points.map(point => point.x)).toEqual([0, 12.5, 100]);
        expect(points[1].y).toBeGreaterThan(points[0].y);
        expect(points[0].y).toBeGreaterThan(points[2].y);
    });

    it('uses the last recorded date as the end of each calendar period', () => {
        const series = balanceSeries(['2024-02-28', '2024-02-29', '2024-03-31'].map(date => ({ date, amount: 0 })));
        expect(balancePeriodStart(series, 1)).toBe('2024-02-29');
        expect(balancePeriodStart(series, 0)).toBeNull();
    });

    it('calculates changes in cents and omits percentages for a nonpositive starting balance', () => {
        expect(balanceChange({ amount: .1 }, { amount: .3 })).toEqual({ difference: .2, percent: 200 });
        expect(balanceChange({ amount: 0 }, { amount: -3 })).toEqual({ difference: -3, percent: null });
        expect(balanceChange({ amount: -3 }, { amount: 2 }).percent).toBeNull();
    });

    it('plots single points and flat lines without empty or repeated labels', () => {
        for (const amounts of [[0], [-4.33, -4.33], [.01, .10]]) {
            const { points, ticks } = balancePlot(amounts.map((amount, day) => ({ day, amount })));
            expect(points.every(({ x, y }) => x >= 0 && x <= 100 && y >= 0 && y <= 100)).toBe(true);
            expect(new Set(ticks.map(tick => tick.value)).size).toBe(ticks.length);
            expect(ticks.length).toBeGreaterThan(1);
        }
    });
});
