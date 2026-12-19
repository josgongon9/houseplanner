import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Landmark, Save, Settings, Wallet } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import FinanceBudget, { BudgetCategories } from '../components/FinanceBudget';
import { FinanceAccounts, FinanceInvestments } from '../components/FinanceMovements';
import BalanceHistory from '../components/BalanceHistory';
import MoneyOrganization from '../components/MoneyOrganization';
import { useLeavePageWarning } from '../hooks/useLeavePageWarning';
import { financeRepository } from '../lib/financeRepository';
import { changeBudgetCategory, replaceBudgetAmounts, toCents, withInvestmentBudget } from '../lib/investmentBudget';
import './Finances.css';

const views = [
    { key: 'budget', label: 'Presupuesto' },
    { key: 'investments', label: 'Inversiones' },
    { key: 'accounts', label: 'Cuentas' },
    { key: 'organization', label: 'Organización' },
];

function useFinanceResource(subscribe) {
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState(null);
    const request = useMemo(() => ({ subscribe, retry }), [subscribe, retry]);

    useEffect(() => {
        let active = true;
        const data = value => { if (active) setResult({ request, value, failed: false }); };
        const failure = () => { if (active) setResult({ request, value: null, failed: true }); };
        let unsubscribe;
        try {
            unsubscribe = request.subscribe(data, failure);
        } catch {
            failure();
        }
        return () => { active = false; unsubscribe?.(); };
    }, [request]);

    const current = result?.request === request ? result : null;
    return { value: current?.value, failed: current?.failed, loading: !current, retry: () => setRetry(value => value + 1) };
}

function DataState({ resources, children }) {
    const failed = resources.filter(resource => resource.failed);
    if (failed.length) return <div className="app-panel finance-state">
        <p role="alert" className="app-alert-banner"><AlertTriangle size={18} /> No se pudieron cargar los datos de esta vista.</p>
        <button type="button" className="app-control" onClick={() => failed.forEach(resource => resource.retry())}>Reintentar</button>
    </div>;
    if (resources.some(resource => resource.loading)) return <p role="status" className="app-panel app-empty">Cargando datos…</p>;
    return children;
}

export default function Finances({ repository = financeRepository } = {}) {
    const { user } = useStore();
    return user ? <FinanceWorkspace key={user.uid} userId={user.uid} repository={repository} /> : null;
}

function AccountsView({ userId, repository, yearControl, ...props }) {
    const [type, setType] = useState('balance');
    const accounts = useFinanceResource(useCallback((data, error) => repository.watchOperations(userId, type, data, error), [repository, userId, type]));
    return <>
        <div className="accounts-toolbar">
            <div className="app-subnav" role="group" aria-label="Vistas de cuentas">
                <button type="button" aria-pressed={type === 'balance'} onClick={() => setType('balance')}><Wallet size={16} />Dinero total</button>
                <button type="button" aria-pressed={type === 'savings'} onClick={() => setType('savings')}><Landmark size={16} />Cuenta remunerada</button>
            </div>
            {type === 'savings' && yearControl}
        </div>
        <DataState resources={[accounts]}>
            {accounts.value && (type === 'balance'
                ? <BalanceHistory entries={accounts.value} onSave={(date, amount) => repository.saveBalance(userId, date, amount)} onRemove={props.onRemove} />
                : <FinanceAccounts {...props} entries={accounts.value} />)}
        </DataState>
    </>;
}

function FinanceWorkspace({ userId, repository }) {
    const [year, setYear] = useState(() => new Date().getFullYear());
    const [view, setView] = useState('budget');
    const [draft, setDraft] = useState({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [showCategories, setShowCategories] = useState(false);
    const [categoryError, setCategoryError] = useState('');
    const [organizationDirty, setOrganizationDirty] = useState(false);
    const [organizationBusy, setOrganizationBusy] = useState(false);
    const changed = Object.keys(draft).length > 0;
    useLeavePageWarning(changed || organizationDirty);

    const budget = useFinanceResource(useCallback((data, error) => repository.watchBudget(userId, year, data, error), [repository, userId, year]));
    const stocks = useFinanceResource(useCallback((data, error) => repository.watchOperations(userId, 'sale', data, error), [repository, userId]));
    const dividends = useFinanceResource(useCallback((data, error) => repository.watchOperations(userId, 'dividend', data, error), [repository, userId]));

    const budgetData = useMemo(() => {
        if (!budget.value || !stocks.value || !dividends.value) return null;
        return withInvestmentBudget(budget.value, stocks.value, dividends.value, year);
    }, [budget.value, stocks.value, dividends.value, year]);

    function discardDraft() {
        setDraft({});
        setError('');
        setMessage('');
    }

    function changeYear(target) {
        if (saving || target === year) return;
        if (changed && !window.confirm('¿Descartar los importes sin guardar y cambiar de año?')) return;
        discardDraft();
        setYear(target);
    }

    function changeView(next) {
        if (next === view || organizationBusy || saving) return;
        if (organizationDirty && !window.confirm('¿Descartar los cambios sin guardar de tu reparto?')) return;
        setOrganizationDirty(false);
        setView(next);
    }

    function editAmount(key, change) {
        const previous = budget.value.monthly?.[change.month]?.[change.group]?.[change.name] ?? 0;
        const amount = Number(change.text.trim().replace(',', '.'));
        setDraft(current => {
            if (Number.isFinite(amount) && toCents(amount) === toCents(previous) && !/[,.]$/.test(change.text)) {
                const next = { ...current };
                delete next[key];
                return next;
            }
            return { ...current, [key]: change };
        });
        setMessage('');
        setError('');
    }

    async function saveAmounts() {
        if (!changed || saving) return;
        const changes = Object.values(draft).map(({ text, ...entry }) => ({ ...entry, amount: Number(text.trim().replace(',', '.')) }));
        const invalid = changes.find(entry => !Number.isFinite(entry.amount) || !Number.isSafeInteger(toCents(entry.amount)));
        if (invalid) {
            setError(`Revisa el importe de «${invalid.name}».`);
            return;
        }
        setSaving(true);
        setError('');
        try {
            await repository.updateBudget(userId, year, data => replaceBudgetAmounts(data, changes.map(entry => ({ ...entry, amount: toCents(entry.amount) / 100 }))));
            setDraft({});
            setMessage('Importes guardados');
        } catch (failure) {
            setError(failure.code ? 'No se pudieron guardar los importes. Tus cambios siguen aquí.' : failure.message);
        } finally {
            setSaving(false);
        }
    }

    function openCategories() {
        if (changed && !window.confirm('¿Descartar los importes sin guardar y abrir las categorías?')) return;
        discardDraft();
        setCategoryError('');
        setShowCategories(true);
    }

    async function updateCategory(group, action) {
        if (saving) return false;
        setSaving(true);
        setCategoryError('');
        try {
            await repository.updateBudget(userId, year, data => changeBudgetCategory(data, group, action));
            return true;
        } catch (failure) {
            setCategoryError(failure.code ? 'No se pudo guardar la categoría.' : failure.message);
            return false;
        } finally {
            setSaving(false);
        }
    }

    const saveOperation = (operation, id) => repository.saveOperation(userId, operation, id);
    const removeOperation = id => repository.removeOperation(userId, id);
    const yearControl = (
        <div className="app-period finance-year" role="group" aria-label="Año de finanzas">
            <button type="button" className="app-control" aria-label="Año anterior" disabled={saving || year <= 1900} onClick={() => changeYear(year - 1)}><ChevronLeft size={18} /></button>
            <strong>{year}</strong>
            <button type="button" className="app-control" aria-label="Año siguiente" disabled={saving || year >= 9999} onClick={() => changeYear(year + 1)}><ChevronRight size={18} /></button>
        </div>
    );

    return (
        <main className="app-page finance-page">
            <header className="app-page-header finance-header">
                <h1 className="app-page-title sr-only sm:not-sr-only">Finanzas</h1>
                <div className="app-subnav finance-views" role="group" aria-label="Vistas de finanzas">
                    {views.map(({ key, label }) => <button key={key} type="button" aria-pressed={key === view} onClick={() => changeView(key)}>{label}</button>)}
                </div>
                {view === 'budget' && !budgetData && yearControl}
            </header>

            {view === 'budget' && <DataState resources={[budget, stocks, dividends]}>
                {budgetData && <>
                    <FinanceBudget key={year} year={year} yearControl={yearControl} data={budgetData} draft={draft} onChange={editAmount} busy={saving}
                        categoryControl={<button type="button" className="app-control finance-categories" aria-label="Categorías" title="Categorías" onClick={openCategories} disabled={saving}><Settings size={17} aria-hidden="true" /><span>Categorías</span></button>} />
                    {changed && <section className="app-panel finance-save-dock" aria-label="Cambios del presupuesto">
                        {error ? <p role="alert" className="app-alert-banner">{error}</p> : <p className="finance-metric-note">Importes sin guardar</p>}
                        <div className="finance-form-actions">
                            <button type="button" className="app-control" onClick={discardDraft} disabled={saving}>Descartar</button>
                            <button type="button" className="app-action" onClick={saveAmounts} disabled={saving}><Save size={17} /> {saving ? 'Guardando…' : 'Guardar importes'}</button>
                        </div>
                    </section>}
                    {message && <p role="status" className="finance-metric-note">{message}</p>}
                    {showCategories && <BudgetCategories data={budget.value} busy={saving} error={categoryError}
                        onClose={() => setShowCategories(false)} onChange={updateCategory} />}
                </>}
            </DataState>}
            {view === 'investments' && <DataState resources={[stocks, dividends]}>
                {stocks.value && dividends.value && <FinanceInvestments initialYear={year} stocks={stocks.value} dividends={dividends.value}
                    onSave={saveOperation} onRemove={removeOperation} />}
            </DataState>}
            {view === 'accounts' && <AccountsView userId={userId} repository={repository} year={year} yearControl={yearControl} onSave={saveOperation} onRemove={removeOperation} />}
            {view === 'organization' && <MoneyOrganization userId={userId} repository={repository} onDirtyChange={setOrganizationDirty} onBusyChange={setOrganizationBusy} />}
        </main>
    );
}
