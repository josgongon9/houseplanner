import { db, doc, collection, query, where, onSnapshot, runTransaction, addDoc, updateDoc, deleteDoc, getDoc, setDoc } from './firebase';
import { emptyBudget } from './investmentBudget';
import { queryRows } from './queryRows';

const budgetRef = (userId, year) => doc(db, 'users', userId, 'finance_years', String(year));
const operationsRef = userId => collection(db, 'users', userId, 'investments');
const operationRef = (userId, id) => doc(db, 'users', userId, 'investments', id);
const organizationRef = (userId, period) => budgetRef(userId, `organization-${period}`);

export const financeRepository = {
    watchBudget(userId, year, onData, onError) {
        return onSnapshot(budgetRef(userId, year), snapshot => onData(snapshot.exists() ? snapshot.data() : emptyBudget()), onError);
    },
    watchOperations(userId, type, onData, onError) {
        return onSnapshot(query(operationsRef(userId), where('type', '==', type)), queryRows(onData), onError);
    },
    async updateBudget(userId, year, update) {
        const ref = budgetRef(userId, year);
        return runTransaction(db, async transaction => {
            const snapshot = await transaction.get(ref);
            const data = snapshot.exists() ? snapshot.data() : emptyBudget();
            const next = update(data);
            transaction.set(ref, next);
            return next;
        });
    },
    saveOperation(userId, operation, id) {
        const time = new Date().toISOString();
        return id
            ? updateDoc(operationRef(userId, id), { ...operation, updatedAt: time })
            : addDoc(operationsRef(userId), { ...operation, createdAt: time });
    },
    removeOperation(userId, id) {
        return deleteDoc(operationRef(userId, id));
    },
    saveBalance(userId, date, amount) {
        // A daily snapshot replaces that day's total, even if saved from a second device.
        return setDoc(operationRef(userId, `balance-${date}`), {
            type: 'balance', date, amount, updatedAt: new Date().toISOString(),
        });
    },
    async getOrganization(userId, period) {
        const snapshot = await getDoc(organizationRef(userId, period));
        return snapshot.exists() ? snapshot.data().plan : null;
    },
    saveOrganization(userId, period, plan) {
        return setDoc(organizationRef(userId, period), { plan });
    },
};
