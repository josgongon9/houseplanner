import React, { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

const key = 'houseplanner.mode';
const query = '(prefers-color-scheme: dark)';
const choices = [['claro', 'Claro', Sun], ['oscuro', 'Oscuro', Moon], ['sistema', 'Sistema', Monitor]];
const ThemeContext = createContext(null);

function savedMode() {
    try {
        const value = localStorage.getItem(key);
        if (value === 'claro' || value === 'oscuro') return value;
    } catch { /* Private browsing can block storage. */ }
    return 'sistema';
}

export function DeviceTheme({ children }) {
    const [preference, setPreference] = useState(savedMode);
    const [dark, setDark] = useState(() => window.matchMedia?.(query)?.matches ?? false);

    useEffect(() => {
        const media = window.matchMedia?.(query);
        const update = event => setDark(event.matches);
        const sync = event => {
            if (event.key === key || event.key === null) setPreference(savedMode());
        };
        media?.addEventListener?.('change', update);
        window.addEventListener('storage', sync);
        return () => {
            media?.removeEventListener?.('change', update);
            window.removeEventListener('storage', sync);
        };
    }, []);

    function select(value) {
        setPreference(value);
        try {
            if (value === 'sistema') localStorage.removeItem(key);
            else localStorage.setItem(key, value);
        } catch { /* Keep the choice for this session. */ }
    }

    return (
        <Theme mode={preference === 'sistema' ? (dark ? 'oscuro' : 'claro') : preference}
            preference={preference} onChange={select}>
            {children}
        </Theme>
    );
}

export function Theme({ children, mode, onChange, preference, palette = 'material', section }) {
    useLayoutEffect(() => {
        const root = document.documentElement;
        const meta = document.querySelector('meta[name="theme-color"]');
        if (palette === 'original' && mode === 'oscuro') {
            delete root.dataset.palette;
            delete root.dataset.mode;
        } else {
            root.dataset.palette = palette;
            root.dataset.mode = mode;
        }
        if (section) root.dataset.section = section;
        const background = getComputedStyle(root).getPropertyValue('--app-bg').trim();
        if (meta && background) meta.content = background;
        return () => {
            delete root.dataset.palette;
            delete root.dataset.mode;
            delete root.dataset.section;
        };
    }, [mode, palette, section]);

    return (
        <ThemeContext.Provider value={{ mode, preference, onChange }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function ModeSelector({ compact = false }) {
    const theme = useContext(ThemeContext);
    if (!theme) return null;
    const { mode, preference, onChange } = theme;
    return (
        <div className={compact ? 'palette-mode' : 'app-subnav appearance-modes'} role="group" aria-label="Modo de color">
            {choices.map(([id, name, Icon]) => (id !== 'sistema' || preference) && (
                <button key={id} type="button" aria-pressed={(preference ?? mode) === id} onClick={() => onChange(id)}>
                    <Icon size={16} aria-hidden="true" />{name}
                </button>
            ))}
        </div>
    );
}
