import { emptyBudget } from '../lib/investmentBudget';
import { format, subDays } from 'date-fns';

export function exampleFinances() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const monthNumber = String(month + 1).padStart(2, '0');
    const period = `${year}-${monthNumber}`;
    const budgets = new Map([[year, {
        incomeCategories: ['Salario', 'Otros ingresos'],
        expenseCategories: ['Vivienda', 'Alimentación', 'Transporte', 'Suscripciones'],
        monthly: Object.fromEntries(Array.from({ length: month + 1 }, (_, index) => [index, {
            incomes: { Salario: 2450, 'Otros ingresos': index % 2 ? 80 : 0 },
            expenses: { Vivienda: 880, 'Alimentación': 280 + index * 6, Transporte: 90, Suscripciones: 32.5 },
        }])),
    }]]);
    const payouts = new Map([[period, {
        income: 2450,
        destinations: [
            { id: 'savings', name: 'Ahorro', amount: 20, mode: 'percent' },
            { id: 'shared', name: 'Cuenta común', amount: 850, mode: 'fixed' },
            { id: 'personal', name: 'Gastos personales', amount: 350, mode: 'fixed' },
        ],
    }]]);
    const operations = new Map([
        { id: 's1', type: 'sale', date: `${period}-03`, year, company: 'Fondo global', buyAmount: 1250, sellAmount: 1480.25, profit: 230.25 },
        { id: 's2', type: 'sale', date: `${year}-01-09`, year, company: 'Energía Europa', buyAmount: 600, sellAmount: 547.55, profit: -52.45 },
        { id: 's3', type: 'sale', date: `${year - 1}-10-14`, year: year - 1, company: 'Mercado europeo', buyAmount: 4200, sellAmount: 4738.62, profit: 538.62 },
        { id: 's4', type: 'sale', date: `${year - 2}-08-22`, year: year - 2, company: 'Fondo tecnológico', buyAmount: 1820, sellAmount: 1706.20, profit: -113.80 },
        { id: 'd1', type: 'dividend', date: `${period}-05`, year, company: 'Fondo global', amount: 36.12 },
        { id: 'd2', type: 'dividend', date: `${year - 1}-06-15`, year: year - 1, company: 'Mercado europeo', amount: 109.50 },
        { id: 'a1', type: 'savings', date: `${period}-01`, year, concept: 'Aportación mensual', amount: 550 },
        { id: 'a2', type: 'savings', date: `${period}-05`, year, concept: 'Retirada para reparaciones', amount: -90 },
        { id: 'a3', type: 'savings', date: `${year - 1}-07-01`, year: year - 1, concept: 'Saldo inicial', amount: 8500 },
    ].map(entry => [entry.id, entry]));
    for (const [days, amount] of [[420, 10800], [365, 11630], [303, 11350], [246, 12250], [191, 12975.65],
        [156, 12500], [111, 13860], [90, 14600], [62, 14155], [42, 14930], [28, 14700], [16, 15380.50],
        [8, 15150], [1, 15740.25]]) {
        const date = format(subDays(now, days), 'yyyy-MM-dd');
        const id = `balance-${date}`;
        operations.set(id, { id, type: 'balance', date, amount });
    }
    const budgetListeners = new Map();
    const operationListeners = new Map();

    function subscribe(listeners, key, read, onData) {
        const group = listeners.get(key) ?? new Set();
        const emit = () => onData(structuredClone(read()));
        group.add(emit);
        listeners.set(key, group);
        emit();
        return () => group.delete(emit);
    }

    const readBudget = value => budgets.get(value) ?? emptyBudget();
    return {
        watchBudget(user, value, onData) {
            return subscribe(budgetListeners, value, () => readBudget(value), onData);
        },
        watchOperations(user, type, onData) {
            return subscribe(operationListeners, type, () => [...operations.values()].filter(item => item.type === type), onData);
        },
        async updateBudget(user, value, change) {
            const next = change(readBudget(value));
            budgets.set(value, next);
            budgetListeners.get(value)?.forEach(emit => emit());
        },
        async saveOperation(user, item, id = crypto.randomUUID()) {
            operations.set(id, { ...operations.get(id), ...item, id });
            operationListeners.get(item.type)?.forEach(emit => emit());
        },
        async removeOperation(user, id) {
            const item = operations.get(id);
            if (!item) return;
            operations.delete(id);
            operationListeners.get(item.type)?.forEach(emit => emit());
        },
        async saveBalance(user, date, amount) {
            await this.saveOperation(user, { type: 'balance', date, amount }, `balance-${date}`);
        },
        async getOrganization(user, value) { return payouts.get(value) ?? null; },
        async saveOrganization(user, value, plan) { payouts.set(value, structuredClone(plan)); },
    };
}
