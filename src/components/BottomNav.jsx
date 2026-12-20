import { NavLink, useLocation } from 'react-router-dom';
import { CalendarDays, ChefHat, Shield, Wallet, UserRound, Home, TrendingUp } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { canPreload, preloadPage } from '../lib/pageImports';

export default function BottomNav({ exitWarning }) {
    const { userRole, userData, prepareExpenses } = useStore();
    const { pathname, search } = useLocation();
    const demo = import.meta.env.DEV && new URLSearchParams(search).get('demo') === '1' ? search : '';
    const prepare = (to, pressing = false) => {
        if (to === pathname || (!pressing && !canPreload())) return;
        preloadPage(to);
        if (pressing && to === '/expenses' && !exitWarning) prepareExpenses?.();
    };
    const onNavigate = (event, to) => {
        if (to !== pathname && exitWarning && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !window.confirm(exitWarning)) {
            event.preventDefault();
        }
    };
    const links = [
        { to: '/', label: 'Plan', icon: CalendarDays },
        { to: '/meals', label: 'Comidas', icon: ChefHat },
        { to: '/expenses', label: 'Gastos', icon: Wallet },
        ...(userData?.houseEnabled ? [{ to: '/house', label: 'Casa', icon: Home }] : []),
        ...(userData?.financeEnabled ? [{ to: '/finances', label: 'Finanzas', icon: TrendingUp }] : []),
        { to: '/profile', label: 'Perfil', icon: UserRound, account: true },
        ...(userRole === 'admin' ? [{ to: '/admin', label: 'Admin', icon: Shield }] : []),
    ];

    return (
        <nav className="app-nav" aria-label="Navegación principal">
            <NavLink to={`/${demo}`} end onClick={event => onNavigate(event, '/')} className="app-nav-brand" aria-label="House Planner, inicio">
                <span className="app-brand-mark"><Home size={21} /></span>
                <span>House Planner</span>
            </NavLink>
            {links.map(({ to, label, icon: Icon, account }) => (
                <NavLink key={to} data-section={to} to={`${to}${demo}`} end onClick={event => onNavigate(event, to)}
                    onPointerEnter={() => prepare(to)} onFocus={() => prepare(to)}
                    onPointerDown={event => { if (event.button === 0 && !event.ctrlKey && !event.metaKey) prepare(to, true); }}
                    className={account ? 'app-nav-link app-nav-account' : 'app-nav-link'}>
                    <Icon size={20} aria-hidden="true" />
                    <span>{label}</span>
                </NavLink>
            ))}
        </nav>
    );
}
