import { createContext, useContext, useEffect } from 'react';

export const LeavePageWarning = createContext(null);

export function useLeavePageWarning(pending) {
    const setWarning = useContext(LeavePageWarning);
    useEffect(() => {
        if (!pending) return;
        const message = 'Hay cambios sin guardar. ¿Descartarlos y salir?';
        const beforeUnload = event => {
            event.preventDefault();
            event.returnValue = '';
        };
        setWarning?.(message);
        window.addEventListener('beforeunload', beforeUnload);
        return () => {
            setWarning?.('');
            window.removeEventListener('beforeunload', beforeUnload);
        };
    }, [pending, setWarning]);
}
