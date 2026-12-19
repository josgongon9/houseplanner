import { useEffect, useMemo, useState } from 'react';
import { db, collection, onSnapshot, orderBy, query, where } from '../lib/firebase';
import { queryRows } from '../lib/queryRows';

const empty = [];

// Defer the two large lists until Gastos opens, then keep them live across tab changes.
export default function useExpenseHistory(userId, householdId, open) {
    const [openedFor, setOpenedFor] = useState(null);
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState(null);
    const scope = userId && householdId ? `${userId}/${householdId}` : null;
    useEffect(() => {
        if (open || !scope) setOpenedFor(scope);
    }, [open, scope]);

    const enabled = scope && (open || openedFor === scope);
    const request = useMemo(() => enabled ? { householdId, userId, retry } : null,
        [enabled, householdId, userId, retry]);

    useEffect(() => {
        if (!request) {
            setResult(null);
            return;
        }
        let active = true;
        const receive = key => {
            const update = queryRows(rows => setResult(previous => ({
                ...(previous?.request === request ? previous : { request }),
                [key]: rows,
            })));
            return snapshot => { if (active) update(snapshot); };
        };
        const fail = () => { if (active) setResult({ request, error: 'No se pudieron cargar los gastos del hogar.' }); };
        const household = where('householdId', '==', request.householdId);
        const stopExpenses = onSnapshot(query(collection(db, 'expenses'), household, orderBy('date', 'desc')), receive('expenses'), fail);
        const stopMembers = onSnapshot(query(collection(db, 'users'), household), receive('members'), fail);
        return () => {
            active = false;
            stopExpenses();
            stopMembers();
        };
    }, [request]);

    const current = result?.request === request ? result : null;
    return {
        expenses: current?.expenses ?? empty,
        householdMembers: current?.members ?? empty,
        expensesLoading: Boolean(request && !current?.error && (!current?.expenses || !current?.members)),
        expensesError: current?.error,
        retryExpenses: () => setRetry(value => value + 1),
    };
}
