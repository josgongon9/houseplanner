import { db, collection, query, where, getDocs, doc, runTransaction } from './firebase';

export const recurringMonthKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const skipsMonth = (rule, month) => rule.startMonth > month || (rule.endMonth && rule.endMonth < month)
    || rule.skippedMonths?.includes(month);

export async function generateDueRecurringExpenses(householdId, monthDate = new Date(), now = new Date(), loadedRules) {
    if (!householdId || Number.isNaN(monthDate.getTime())) return;
    const monthKey = recurringMonthKey(monthDate);
    // Never book a future month, even if a caller passes the month being browsed.
    if (monthKey > recurringMonthKey(now)) return;
    const household = where('householdId', '==', householdId);
    const rules = loadedRules ?? (await getDocs(query(collection(db, 'recurringExpenses'), household, where('active', '==', true))))
        .docs.map(entry => ({ ...entry.data(), id: entry.id }));
    const due = rules.filter(rule => rule.householdId === householdId && rule.active === true && !skipsMonth(rule, monthKey));
    if (!due.length) return;

    // Legacy entries had random IDs. Check just this household and month before writing.
    const existingSnap = await getDocs(query(collection(db, 'expenses'), household, where('recurringMonth', '==', monthKey)));
    const existing = new Set(existingSnap.docs.map(entry => entry.data().recurringId));
    for (const { id } of due) {
        if (existing.has(id)) continue;
        const ref = doc(db, 'expenses', `recurring_${householdId}_${id}_${monthKey}`);
        await runTransaction(db, async transaction => {
            if ((await transaction.get(ref)).exists()) return;
            // Read the rule inside the same transaction: edits, pauses and deletions
            // during generation must invalidate this attempt and trigger a retry.
            const currentRule = await transaction.get(doc(db, 'recurringExpenses', id));
            if (!currentRule.exists()) return;
            const rule = currentRule.data();
            if (rule.householdId !== householdId || rule.active !== true || skipsMonth(rule, monthKey)) return;
            transaction.set(ref, {
                title: rule.title, amount: Number(rule.amount), category: rule.category,
                date: new Date(monthDate.getFullYear(), monthDate.getMonth(), 1, 12).toISOString(),
                createdAt: now.toISOString(),
                householdId, payerId: rule.payerId, splitAmong: rule.splitAmong,
                chargeTo: rule.chargeTo || 'people',
                splitMode: rule.splitMode || 'equal', customAmounts: rule.customAmounts || {},
                recurringId: id, recurringMonth: monthKey
            });
        });
    }
}
