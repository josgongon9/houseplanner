import { format, isSameMonth, parseISO } from 'date-fns';
import { db, doc, runTransaction } from './firebase';
import { validateExpenseAllocation } from './expenseAllocation';
import { cents, reimbursedCents, validateReimbursedEdit } from './commonAccount';

async function editRecord(collection, householdId, id, data) {
    const payload = { ...data };
    if ('amount' in payload) payload.amount = Number(payload.amount);
    const ref = doc(db, collection, id);
    await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists() || snapshot.data().householdId !== householdId) throw new Error('No se encuentra el registro.');
        const current = snapshot.data();
        validateExpenseAllocation({ ...current, ...payload });
        if (collection === 'expenses') validateReimbursedEdit(current, payload);
        transaction.update(ref, payload);
    });
}

export const editExpenseRecord = (householdId, id, data) => editRecord('expenses', householdId, id, data);
// Rules affect future generation only; existing monthly expenses remain snapshots.
export const editRecurringRecord = (householdId, id, data) => editRecord('recurringExpenses', householdId, id, data);

export async function savePersonalSettlement(householdId, { title, amount, payerId, recipientId, date }, expenses) {
    if (!householdId || !recipientId || payerId === recipientId) throw new Error('Los datos de la liquidación no son válidos.');
    const record = {
        householdId, title, amount, payerId, date, createdAt: new Date().toISOString(), category: 'settlement',
        splitAmong: [recipientId], splitMode: 'equal', customAmounts: {}, chargeTo: 'people',
    };
    validateExpenseAllocation(record);
    const paymentDate = parseISO(date);
    const samePayment = expense => expense.category === 'settlement' && expense.payerId === payerId
        && typeof expense.date === 'string'
        && expense.splitAmong?.includes(recipientId) && isSameMonth(parseISO(expense.date), paymentDate);
    const previousPayments = expenses.filter(samePayment).map(expense => expense.id).sort();
    // The same proposed payment in two sessions uses the same document, even on different days.
    const identity = [householdId, format(paymentDate, 'yyyy-MM'), payerId, recipientId, previousPayments];
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(identity)));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');

    await runTransaction(db, async transaction => {
        for (let position = 0; ; position++) {
            const ref = doc(db, 'expenses', `settlement_${householdId}_${hash}_${position}`);
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists()) {
                transaction.set(ref, record);
                return;
            }
            const existing = snapshot.data();
            if (samePayment(existing)) {
                if (cents(existing.amount) !== cents(amount)) throw new Error('El saldo ha cambiado. Revísalo antes de liquidar.');
                return;
            }
            // A settlement can be edited or moved to another month after it is saved.
        }
    });
}

export async function deleteExpenseRecord(householdId, id) {
    const ref = doc(db, 'expenses', id);
    await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists() || snapshot.data().householdId !== householdId) throw new Error('No se encuentra el gasto.');
        const expense = snapshot.data();
        if (reimbursedCents(expense)) throw new Error('Anula los reembolsos antes de eliminar este gasto.');
        if (expense.recurringId && expense.recurringMonth) {
            const ruleRef = doc(db, 'recurringExpenses', expense.recurringId);
            const ruleSnapshot = await transaction.get(ruleRef);
            const rule = ruleSnapshot.exists() && ruleSnapshot.data();
            if (rule && rule.householdId === householdId) {
                const skippedMonths = new Set(rule.skippedMonths || []);
                skippedMonths.add(expense.recurringMonth);
                transaction.update(ruleRef, { skippedMonths: [...skippedMonths] });
            }
        }
        transaction.delete(ref);
    });
}
