import { useEffect, useState } from 'react';
import { db, collection, onSnapshot } from '../lib/firebase';
import { bankImportsPath } from '../lib/bankImportsPath';
import { queryRows } from '../lib/queryRows';

const EMPTY = [];
export default function useBankImports(householdId, userId) {
    const scope = `${userId || ''}/${householdId || ''}`;
    const [state, setState] = useState(null);
    useEffect(() => {
        if (!householdId || !userId) {
            setState(null);
            return;
        }
        let active = true;
        const receive = queryRows(rows => {
            const reports = [...rows].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
            setState({ scope, reports, error: '', loading: false });
        });
        const unsubscribe = onSnapshot(collection(db, ...bankImportsPath(householdId)), snapshot => {
            if (active) receive(snapshot);
        }, () => {
            if (active) setState({ scope, reports: EMPTY, loading: false, error: 'No se pueden cargar los informes. Comprueba la conexión y los permisos de Firebase para las importaciones.' });
        });
        return () => { active = false; unsubscribe(); };
    }, [householdId, userId, scope]);
    return state?.scope === scope ? state : { reports: EMPTY, error: '', loading: Boolean(householdId && userId) };
}
