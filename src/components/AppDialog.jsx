import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export default function AppDialog({ title, children, busy = false, onClose, closeLabel = 'Cerrar', footer, className = '' }) {
    const ref = useRef(null);
    const titleId = useId();

    useEffect(() => {
        const dialog = ref.current;
        const trigger = document.activeElement;
        if (dialog.showModal) dialog.showModal();
        else dialog.setAttribute('open', '');
        return () => {
            dialog.close?.();
            if (trigger?.isConnected) trigger.focus();
        };
    }, []);

    return (
        <dialog ref={ref} className={`app-dialog ${className}`} aria-labelledby={titleId} onCancel={event => {
            event.preventDefault();
            if (!busy) onClose();
        }}>
            <header className="app-dialog-header">
                <h2 id={titleId}>{title}</h2>
                <button type="button" className="app-control" aria-label={closeLabel} disabled={busy} onClick={onClose}><X size={19} /></button>
            </header>
            <div className="app-dialog-body" tabIndex={0} role="group" aria-labelledby={titleId}>{children}</div>
            {footer && <footer className="app-dialog-footer">{footer}</footer>}
        </dialog>
    );
}
