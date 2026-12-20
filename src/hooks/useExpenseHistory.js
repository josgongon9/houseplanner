import { useCallback, useEffect, useMemo, useState } from 'react';
import { db, collection, onSnapshot, orderBy, query, where } from '../lib/firebase';
import { queryRows } from '../lib/queryRows';
import { whenIdle } from '../lib/pageImports';

const empty = [];

const recentVisit = 'houseplanner.lastExpenses';
const week = 7 * 24 * 60 * 60 * 1000;

// Keep one subscription per household. Only warm data for a recent visitor.
export default function useExpenseHistory(userId, householdId, open) {
    const [openedFor, setOpenedFor] = useState(null);
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState(null);
    const scope = userId && householdId ? `${userId}/${householdId}` : null;
    const prepareExpenses = useCallback(() => setOpenedFor(scope), [scope]);
    const enabled = Boolean(scope && (open || openedFor === scope));
    useEffect(() => {
        if (open || !scope) setOpenedFor(scope);
        if (!scope) return;
        try {
            if (open) {
                localStorage.setItem(recentVisit, JSON.stringify({ scope, time: Date.now() }));
            } else if (!enabled) {
                const last = JSON.parse(localStorage.getItem(recentVisit));
                if (last?.scope === scope && Date.now() - last.time < week) {
                    return whenIdle(prepareExpenses, 1500);
                }
            }
        } catch {
            // Browsers with storage disabled still load on navigation.
        }
    }, [open, scope, enabled, prepareExpenses]);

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
        prepareExpenses,
        historyEnabled: enabled,
        expenses: current?.expenses ?? empty,
        householdMembers: current?.members ?? empty,
        expensesLoading: Boolean(request && !current?.error && (!current?.expenses || !current?.members)),
        expensesError: current?.error,
        retryExpenses: () => setRetry(value => value + 1),
    };
}
