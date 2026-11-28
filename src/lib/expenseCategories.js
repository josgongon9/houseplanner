export const OTHER_EXPENSE_CATEGORY = { id: 'other', name: 'Otro', icon: '📦', color: '#64748B' };
export const DEFAULT_HOUSE_STATS_CATEGORIES = ['LUZ', 'AGUA', 'GAS'];

const DEFAULT_EXPENSE_CATEGORIES = [
    { id: 'groceries', name: 'Supermercado', icon: '🛒', color: '#F97316' },
    { id: 'dining', name: 'Restaurante', icon: '🍽️', color: '#3B82F6' },
    { id: 'transport', name: 'Transporte', icon: '🚗', color: '#8B5CF6' },
    { id: 'home', name: 'Hogar', icon: '🏠', color: '#F59E0B' },
    { id: 'settlement', name: 'Liquidación', icon: '🤝', color: '#10B981' },
    { id: 'GAS', name: 'Gas', icon: '🔥', color: '#EF4444' },
    { id: 'AGUA', name: 'Agua', icon: '💧', color: '#3B82F6' },
    { id: 'LUZ', name: 'Luz', icon: '⚡', color: '#F59E0B' },
    OTHER_EXPENSE_CATEGORY,
];

export function expenseCategories(household) {
    return household?.expenseCategories?.length ? household.expenseCategories : DEFAULT_EXPENSE_CATEGORIES;
}
