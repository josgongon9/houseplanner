import React, { lazy, Suspense, useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { expenseAllocation, expenseSharesInCents, validateExpenseAllocation } from '../lib/expenseAllocation';
import { DEFAULT_HOUSE_STATS_CATEGORIES, expenseCategories, OTHER_EXPENSE_CATEGORY } from '../lib/expenseCategories';
import Avatar from '../components/Avatar';
import AppDialog from '../components/AppDialog';
import './Expenses.css';
import CommonAccountBalances from '../components/CommonAccountBalances';
import { cents, isCommonExpense, pendingCents } from '../lib/commonAccount';
import useBankImports from '../hooks/useBankImports';
import { flattenBankImports } from '../lib/bankImport';
import { Plus, ArrowLeft, Landmark, List, TrendingUp, Calendar, User, Users, ArrowRightLeft, Check, X, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Lock, Grid, PieChart as PieChartIcon, Trash, Edit, Divide, Percent, Home, Settings, Palette, Repeat, ToggleLeft, ToggleRight } from 'lucide-react';
import { format, parseISO, startOfMonth, endOfMonth, subMonths, addMonths, isSameMonth, startOfYear, endOfYear, eachMonthOfInterval, isThisMonth, addYears, subYears } from 'date-fns';
import { es } from 'date-fns/locale';
import ExpenseChart from '../components/ExpenseChart';
import { formatMoney, formatShare } from '../lib/money';
import { expenseTotalCents, indexExpenses, monthlyStats } from '../lib/expenseSummary';

const HouseExpenseCharts = lazy(() => import('../components/HouseExpenseCharts'));
const BankImports = lazy(() => import('../components/BankImports'));

const settlementTitle = date => `Liquidación ${format(date, 'MMMM', { locale: es })}`;
const expenseDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

function orderExpenseList(expenses) {
    const lastLegacyTimes = new Map();
    const entries = expenses.map(expense => {
        const date = parseISO(expense.date);
        const day = format(date, 'yyyy-MM-dd');
        const createdAt = Date.parse(expense.createdAt);
        const hasCreationTime = Number.isFinite(createdAt);
        const legacySettlement = !hasCreationTime && expense.category === 'settlement' && expense.date.length === 10;
        const time = hasCreationTime ? createdAt : date.getTime();
        if (!hasCreationTime && !legacySettlement) lastLegacyTimes.set(day, Math.max(time, lastLegacyTimes.get(day) ?? time));
        return { expense, day, time, legacySettlement, dayLabel: expenseDate.format(date) };
    });
    // Date-only settlements have no recorded time. Place them after the older entries for the same day.
    const orderTime = entry => entry.legacySettlement ? (lastLegacyTimes.get(entry.day) ?? entry.time) + 1 : entry.time;
    return entries.sort((a, b) => b.day.localeCompare(a.day) || orderTime(b) - orderTime(a));
}

const ExpenseEntries = React.memo(function ExpenseEntries({ expenses, membersById, categoriesById, memberCount, onEdit }) {
    const expenseList = useMemo(() => orderExpenseList(expenses), [expenses]);
    return (
        <div className="app-panel expense-entries">{expenseList.map(({ expense: exp, dayLabel }) => {
            const payer = membersById.get(exp.payerId);
            const isSettlement = exp.category === 'settlement';

            const splitCount = (exp.splitAmong && exp.splitAmong.length > 0) ? exp.splitAmong.length : memberCount;
            const isIndividual = splitCount === 1;

            return (
                <article className="expense-row" key={exp.id}>
                    <span className="expense-icon" aria-hidden="true">
                        {isSettlement ? <ArrowRightLeft size={16} /> : categoriesById.get(exp.category)?.icon || '📦'}
                    </span>
                    <div className="expense-info">
                        <h4><button type="button" onClick={() => onEdit(exp)}>{exp.title}</button></h4>
                        <span>{dayLabel} · Pagó {payer?.displayName?.split(' ')[0] || 'Ex-miembro'}
                            {isCommonExpense(exp) && ' · A cargo de la CM'}
                        </span>
                    </div>
                    <span className="expense-amount">
                        <strong className={isSettlement ? 'text-[color:var(--app-success)]' : undefined}>{formatMoney(exp.amount)}</strong>
                        {!isSettlement && <span className="expense-markers">
                            {exp.recurringId && <span title="Gasto Recurrente"><Repeat size={14} /></span>}
                            <span title={isIndividual ? 'Gasto Individual' : 'Gasto Compartido'}>
                                {isIndividual ? <User size={14} /> : <Users size={14} />}
                            </span>
                        </span>}
                    </span>
                </article>
            );
        })}</div>
    );
});

export default function Expenses() {
    const { expenses, expensesLoading, expensesError, retryExpenses, addExpense, updateExpense, deleteExpense, recordPersonalSettlement, recurringExpenses, addRecurringExpense, updateRecurringExpense, deleteRecurringExpense, householdMembers, user, household, deleteExpenseCategory, updateAllExpenseCategories, updateHouseStatsCategories, updateHouseStatsPeriod, updateHouseStatsCategoryColor, updateHouseStatsPersons } = useStore();
    const [viewMode, setViewMode] = useState('month'); // 'month' | 'year'
    const [activeTab, setActiveTab] = useState('expenses'); // 'expenses' | 'balances' | 'charts' | 'house'
    const [currentMonth, setCurrentMonth] = useState(new Date());
    const selectedMonth = format(currentMonth, 'yyyy-MM');
    const { reports: bankReports, loading: bankLoading, error: bankError } = useBankImports(household?.id, user?.uid);
    const categories = expenseCategories(household);
    const membersById = useMemo(() => new Map(householdMembers.map(member => [member.id, member])), [householdMembers]);
    const categoriesById = useMemo(() => new Map(categories.map(item => [item.id, item])), [categories]);
    const memberIds = useMemo(() => householdMembers.map(member => member.id), [householdMembers]);
    const bankExpenses = useMemo(() => flattenBankImports(bankReports, categories), [bankReports, categories]);
    const expensesFor = useMemo(() => indexExpenses(expenses), [expenses]);
    const bankFor = useMemo(() => indexExpenses(bankExpenses), [bankExpenses]);
    const monthlyExpenses = expensesFor(currentMonth);
    const monthlyBankExpenses = bankFor(currentMonth);
    const showingCharts = viewMode === 'month' && activeTab === 'charts';

    // Modal State
    const [showAdd, setShowAdd] = useState(false);
    const [editingId, setEditingId] = useState(null); // ID of expense being edited
    const [showHouseSettings, setShowHouseSettings] = useState(false);

    // Form State
    const [title, setTitle] = useState("");
    const [amount, setAmount] = useState("");
    const [category, setCategory] = useState("");
    const [payerId, setPayerId] = useState(user?.uid || "");
    const [splitAmong, setSplitAmong] = useState([]); // Array of UIDs
    const [splitMode, setSplitMode] = useState('equal'); // 'equal' | 'custom'
    const [customAmounts, setCustomAmounts] = useState({}); // { uid: amount }

    const [chargeTo, setChargeTo] = useState('people');
    const [formError, setFormError] = useState('');
    const [formBusy, setFormBusy] = useState(false);
    const [settlementMonth, setSettlementMonth] = useState('');
    const [settlementBusy, setSettlementBusy] = useState(false);
    const [settlementError, setSettlementError] = useState(null);
    const editedExpense = useMemo(() => editingId ? expenses.find(expense => expense.id === editingId) : null, [expenses, editingId]);
    const chargeSelector = (
        <label className="block text-xs font-medium text-slate-400">A cargo de<select aria-label="A cargo de" value={chargeTo} onChange={event => { setChargeTo(event.target.value); if (event.target.value === 'common' && category === 'settlement') setCategory(''); }} className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-white"><option value="people">Personas</option><option value="common">Cuenta común (CM)</option></select></label>
    );

    // Recurring Form State
    const [isRecurring, setIsRecurring] = useState(false);
    const [recurringStartMonth, setRecurringStartMonth] = useState('');
    const [recurringEndMonth, setRecurringEndMonth] = useState(''); // '' = indefinido

    // Recurring management state
    const [editingRecurringId, setEditingRecurringId] = useState(null);
    const [showRecurringForm, setShowRecurringForm] = useState(false);

    // New Category State
    const [newCatName, setNewCatName] = useState("");
    const [newCatIcon, setNewCatIcon] = useState("📦");
    const [editingCategoryId, setEditingCategoryId] = useState(null);
    const [editCatName, setEditCatName] = useState("");
    const [editCatIcon, setEditCatIcon] = useState("");

    // Person filter state — by default show current user's expenses (individual + shared)
    const [selectedPersons, setSelectedPersons] = useState(() => user ? [user.uid] : []);

    // Toggle a person in the filter
    const togglePersonFilter = (uid) => {
        setSelectedPersons(prev => {
            if (prev.includes(uid)) {
                // Allow deselecting all — this shows only shared expenses
                return prev.filter(id => id !== uid);
            } else {
                return [...prev, uid];
            }
        });
    };

    // Filter monthly expenses by selected persons
    // An expense is visible if:
    // - It's shared (splitAmong has more than 1 person from the household)
    // - OR any of the selectedPersons is in its splitAmong (individual expense of a selected person)
    const filteredMonthlyExpenses = useMemo(() => {
        if (selectedPersons.length === 0) {
            // No person selected = show only shared expenses (splitAmong > 1)
            return monthlyExpenses.filter(exp => {
                const split = exp.splitAmong || [];
                return split.length !== 1;
            });
        }
        return monthlyExpenses.filter(exp => {
            const split = exp.splitAmong || [];
            // Shared expense (multiple people) — always show
            if (split.length !== 1) return true;
            // Individual expense — show only if that person is selected
            return selectedPersons.some(uid => split.includes(uid));
        });
    }, [monthlyExpenses, selectedPersons]);
    const chartMonthlyExpenses = useMemo(() => [...filteredMonthlyExpenses, ...monthlyBankExpenses], [filteredMonthlyExpenses, monthlyBankExpenses]);

    // Handle opening modal for CREATE
    const handleOpenAdd = () => {
        setEditingId(null);
        setSplitAmong(householdMembers.map(m => m.id));
        setPayerId(user.uid);
        setChargeTo('people'); setFormError('');
        setTitle("");
        setAmount("");
        setCategory("");
        setSplitMode('equal');
        setCustomAmounts({});
        setIsRecurring(false);
        setRecurringStartMonth(format(currentMonth, 'yyyy-MM'));
        setRecurringEndMonth('');
        setShowAdd(true);
    }

    // Handle opening modal for EDIT
    const handleEdit = React.useCallback((exp) => {
        setEditingId(exp.id);
        setTitle(exp.title);
        setAmount(exp.amount);
        setCategory(exp.category);
        setPayerId(exp.payerId);
        setChargeTo(exp.chargeTo || 'people'); setFormError('');
        setSplitAmong(exp.splitAmong || []);
        setSplitMode(exp.splitMode || 'equal');
        setCustomAmounts(exp.customAmounts || {});
        setSettlementMonth(exp.category === 'settlement' ? format(parseISO(exp.date), 'yyyy-MM') : '');
        setIsRecurring(false); // When editing existing expense, don't show recurring toggle
        setShowAdd(true);
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!title || !amount || !category) return;
        if (Number(amount) <= 0) return;

        // Custom Split Validation
        if (chargeTo !== 'common' && splitMode === 'custom') {
            const sum = Object.values(customAmounts).reduce((acc, curr) => acc + Number(curr), 0);
            if (Math.round(sum * 100) !== Math.round(Number(amount) * 100)) {
                setFormError('El reparto debe sumar exactamente el importe del gasto.'); return;
            }
        }

        const data = {
            title,
            amount: Number(amount),
            category,
            payerId,
            ...expenseAllocation({ chargeTo, splitAmong, splitMode, customAmounts }, householdMembers)
        };

        if (formBusy) return;
        setFormBusy(true); setFormError('');
        try {
            validateExpenseAllocation(data);
            if (editingId) {
                if (editedExpense?.category === 'settlement' && data.category === 'settlement') {
                    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(settlementMonth)) throw new Error('Selecciona un mes de liquidación válido.');
                    const originalDate = parseISO(editedExpense.date);
                    if (settlementMonth !== format(originalDate, 'yyyy-MM')) {
                        data.date = `${settlementMonth}-01`;
                        if (data.title === settlementTitle(originalDate)) data.title = settlementTitle(parseISO(data.date));
                    }
                }
                await updateExpense(editingId, data);
            } else {
                // The store's recurring schedule generates the expense when it sees the saved rule.
                if (isRecurring) {
                    await addRecurringExpense({
                        ...data,
                        startMonth: recurringStartMonth,
                        endMonth: recurringEndMonth || null
                    });
                } else {
                    // Use currentMonth but preserve today's day/time if we are in the current month
                    let expenseDate = new Date().toISOString();
                    if (!isThisMonth(currentMonth)) {
                        // If we are in another month, use the 1st of that month at noon to avoid timezone issues
                        const targetDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1, 12, 0, 0);
                        expenseDate = targetDate.toISOString();
                    }
                    await addExpense(data.title, data.amount, data.category, data.payerId, data.splitAmong, data.splitMode, data.customAmounts, expenseDate, data.chargeTo);
                }
            }
            setShowAdd(false);
            setEditingId(null);
        } catch (error) { setFormError(error.message || 'No se pudo guardar el gasto.'); }
        finally { setFormBusy(false); }
    };

    const handleDelete = async () => {
        if (!editingId) return;
        if (confirm("¿Seguro que quieres eliminar este gasto?")) {
            setFormBusy(true); setFormError('');
            try { await deleteExpense(editingId); setShowAdd(false); setEditingId(null); }
            catch (error) { setFormError(error.message || 'No se pudo eliminar el gasto.'); }
            finally { setFormBusy(false); }
        }
    }

    const handleSettleUp = async (debtor, creditor, amount) => {
        const monthLabel = format(currentMonth, 'MMMM yyyy', { locale: es });
        const confirmMsg = `¿Confirmar el pago de ${amount.toFixed(2)}€ de ${debtor.displayName} a ${creditor.displayName} para liquidar ${monthLabel}?`;
        if (settlementBusy || !window.confirm(confirmMsg)) return;

        const today = format(new Date(), 'yyyy-MM-dd');
        const date = today.slice(0, 7) === selectedMonth ? today : `${selectedMonth}-01`;
        setSettlementBusy(true);
        setSettlementError(null);
        try {
            await recordPersonalSettlement({ title: settlementTitle(currentMonth), amount, payerId: debtor.id, recipientId: creditor.id, date });
        } catch (error) {
            setSettlementError({ month: selectedMonth, message: error.message || 'No se pudo registrar la liquidación.' });
        } finally {
            setSettlementBusy(false);
        }
    };

    const toggleSplitMember = (memberId) => {
        if (splitAmong.includes(memberId)) {
            if (splitAmong.length > 1) {
                setSplitAmong(splitAmong.filter(id => id !== memberId));
            }
        } else {
            setSplitAmong([...splitAmong, memberId]);
        }
    }

    const sanitizeAmount = (val) => {
        if (!val) return "";
        if (val.includes('.')) {
            const parts = val.split('.');
            if (parts[1].length > 2) {
                return parts[0] + '.' + parts[1].substring(0, 2);
            }
        }
        return val;
    };

    const handleCustomAmountChange = (uid, val) => {
        setCustomAmounts(prev => ({
            ...prev,
            [uid]: sanitizeAmount(val)
        }));
    };

    const customSum = useMemo(() => {
        return Object.values(customAmounts).reduce((acc, curr) => acc + (Number(curr) || 0), 0);
    }, [customAmounts]);

    const isValidCustom = Math.round(customSum * 100) === Math.round(Number(amount) * 100);

    // --- BALANCES LOGIC (Tricount Style) ---
    const balances = useMemo(() => {
        const balanceMap = new Map(memberIds.map(id => [id, 0]));

        monthlyExpenses.forEach(exp => {
            if (isCommonExpense(exp)) return;
            const payer = exp.payerId;
            balanceMap.set(payer, (balanceMap.get(payer) ?? 0) + cents(exp.amount));
            expenseSharesInCents(exp, memberIds).forEach(([uid, share]) => {
                balanceMap.set(uid, (balanceMap.get(uid) ?? 0) - share);
            });
        });

        return [...balanceMap]
            .map(([uid, amount]) => ({
                uid,
                amount: amount / 100,
                member: membersById.get(uid) || { id: uid, displayName: 'Ex-miembro' }
            }))
            .sort((a, b) => b.amount - a.amount);
    }, [monthlyExpenses, membersById, memberIds]);

    const transactions = useMemo(() => {
        let debtList = [];
        let bals = balances.map(b => ({
            ...b,
            cents: Math.round(b.amount * 100)
        }));

        bals.sort((a, b) => b.cents - a.cents);

        let i = 0;
        let j = bals.length - 1;

        while (i < j) {
            let creditor = bals[i];
            let debtor = bals[j];

            if (creditor.cents <= 0) { i++; continue; }
            if (debtor.cents >= 0) { j--; continue; }

            let amountCents = Math.min(creditor.cents, Math.abs(debtor.cents));

            if (amountCents > 0) {
                debtList.push({
                    from: debtor.member,
                    to: creditor.member,
                    amount: amountCents / 100
                });

                creditor.cents -= amountCents;
                debtor.cents += amountCents;
            }

            if (creditor.cents === 0) i++;
            if (debtor.cents === 0) j--;
        }
        return debtList;
    }, [balances]);

    const totalMonthly = useMemo(() => expenseTotalCents(chartMonthlyExpenses) / 100, [chartMonthlyExpenses]);

    const isSettled = transactions.length === 0 && monthlyExpenses.length > 0;
    const hasPendingBalances = useMemo(() => transactions.length > 0 || monthlyExpenses.some(expense => pendingCents(expense) > 0),
        [transactions, monthlyExpenses]);
    const isMonthSettled = isSettled && !hasPendingBalances;

    // --- YEAR OVERVIEW DATA ---
    const yearMonths = useMemo(() => {
        if (viewMode !== 'year') return [];
        const start = startOfYear(currentMonth);
        const end = endOfYear(currentMonth);
        return eachMonthOfInterval({ start, end }).map(month => ({
            month,
            totalCents: expenseTotalCents(expensesFor(month)) + expenseTotalCents(bankFor(month)),
        }));
    }, [expensesFor, bankFor, currentMonth, viewMode]);
    const today = new Date();
    const elapsedMonths = yearMonths.filter(({ month }) => month <= today);
    const averageMonthlyExpense = elapsedMonths.length
        ? elapsedMonths.reduce((sum, { totalCents }) => sum + totalCents, 0) / elapsedMonths.length / 100
        : null;

    const individualPaid = useMemo(() => {
        const expenseMap = new Map(memberIds.map(id => [id, 0]));

        filteredMonthlyExpenses.forEach(exp => {
            if (exp.category === 'settlement') return;
            expenseSharesInCents(exp, memberIds).forEach(([uid, share]) => {
                expenseMap.set(uid, (expenseMap.get(uid) ?? 0) + share);
            });
        });

        return [...expenseMap].map(([uid, amount]) => ({
            uid,
            amount: amount / 100,
            member: membersById.get(uid)
        })).sort((a, b) => b.amount - a.amount);
    }, [filteredMonthlyExpenses, membersById, memberIds]);

    const individualChartData = useMemo(() => {
        if (!showingCharts) return [];
        const colors = ['#ffb38b', '#64c7b5', '#b5a2ff', '#f7d272', '#f38ea7', '#8dc9ff'];
        const data = individualPaid
            .filter(p => p.amount > 0)
            .map((p, i) => ({
                id: p.uid,
                member: p.member,
                name: p.member?.displayName || 'Ex-miembro',
                value: p.amount,
                color: colors[i % colors.length]
            }));
        const commonTotal = monthlyBankExpenses.reduce((sum, entry) => sum + entry.amount, 0);
        if (commonTotal > 0) data.push({ id: 'bank', name: 'Cuenta común', value: commonTotal, color: '#06B6D4' });
        return data;
    }, [showingCharts, individualPaid, monthlyBankExpenses]);

    const chartData = useMemo(() => {
        if (!showingCharts) return [];
        const data = {};
        categories.forEach(c => {
            if (c.id !== 'settlement') data[c.id] = 0;
        });

        chartMonthlyExpenses.forEach(e => {
            if (e.category === 'settlement') return;
            if (data[e.category] !== undefined) {
                data[e.category] += Number(e.amount);
            } else {
                data.other = (data.other || 0) + Number(e.amount);
            }
        });

        const chartCategories = categories.some(c => c.id === 'other') ? categories : [...categories, OTHER_EXPENSE_CATEGORY];
        return chartCategories
            .filter(c => c.id !== 'settlement' && data[c.id] > 0)
            .map(c => ({
                id: c.id,
                name: c.name,
                icon: c.icon,
                value: data[c.id],
                color: c.color
            }))
            .sort((a, b) => b.value - a.value);
    }, [showingCharts, chartMonthlyExpenses, categories]);

    const statsCategoryIds = useMemo(() => {
        return household?.houseStatsCategories || DEFAULT_HOUSE_STATS_CATEGORIES;
    }, [household]);

    const statsCategories = useMemo(() => {
        const customColors = household?.houseStatsCategoryColors || {};
        return statsCategoryIds.map(id => {
            const cat = categories.find(c => c.id === id);
            if (!cat) return null;
            return {
                ...cat,
                color: customColors[id] || cat.color
            };
        }).filter(Boolean);
    }, [statsCategoryIds, categories, household?.houseStatsCategoryColors]);

    const customPeriod = household?.houseStatsPeriod?.mode === 'custom';
    const yearUtilityData = useMemo(() => {
        if (activeTab !== 'house') return [];
        let start, end;
        if (customPeriod) {
            if (!household.houseStatsPeriod.start || !household.houseStatsPeriod.end) return [];
            start = startOfMonth(parseISO(household.houseStatsPeriod.start));
            end = endOfMonth(parseISO(household.houseStatsPeriod.end));
            if (!(start <= end)) return [];
        } else {
            start = startOfYear(currentMonth);
            end = endOfYear(currentMonth);
        }

        return eachMonthOfInterval({ start, end }).map(month => ({
            name: format(month, start.getFullYear() === end.getFullYear() ? 'MMM' : 'MMM yy', { locale: es }),
            period: format(month, 'MMMM yyyy', { locale: es }),
            ...monthlyStats([...expensesFor(month), ...bankFor(month)], statsCategoryIds, household?.houseStatsPersons ?? []),
        }));
    }, [activeTab, expensesFor, bankFor, currentMonth, statsCategoryIds, customPeriod, household?.houseStatsPeriod, household?.houseStatsPersons]);

    const statsSummary = useMemo(() => {
        const totals = {};
        for (const id of [...statsCategoryIds, 'absoluteTotal']) {
            totals[id] = yearUtilityData.reduce((sum, row) => sum + cents(row[id]), 0) / 100;
        }
        return totals;
    }, [yearUtilityData, statsCategoryIds]);

    const splitControls = (chargeTo === 'people' && <>
                                    {/* Split Mode Toggle */}
                                    <div>
                                        <label className="block text-xs font-medium text-slate-400 mb-2">Para quién (Division)</label>
                                        <div className="bg-slate-900 p-1 rounded-xl mb-3 flex text-sm">
                                            <button
                                                type="button"
                                                onClick={() => setSplitMode('equal')}
                                                className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-2 transition-colors ${splitMode === 'equal' ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-white'}`}
                                            >
                                                <Divide size={16} /> Partes Iguales
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSplitMode('custom')}
                                                className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-2 transition-colors ${splitMode === 'custom' ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-white'}`}
                                            >
                                                <Percent size={16} /> Por Importe
                                            </button>
                                        </div>
                                    </div>

                                    {/* Custom Split Inputs */}
                                    {splitMode === 'custom' && (
                                        <div className="space-y-3">
                                            {householdMembers.map(m => (
                                                <div key={m.id} className="flex items-center gap-2">
                                                    <div className="flex items-center gap-2 w-32">
                                                        <Avatar url={m.photoURL} name={m.displayName} size="xs" />
                                                        <span className="text-sm overflow-hidden text-ellipsis whitespace-nowrap">{m.displayName?.split(' ')[0]}</span>
                                                    </div>
                                                    <div className="relative flex-1">
                                                        <span className="absolute left-3 top-2.5 text-slate-400 text-xs">€</span>
                                                        <input
                                                            type="number"
                                                            step="0.01"
                                                            aria-label={`Importe para ${m.displayName}`}
                                                            value={customAmounts[m.id] || ''}
                                                            onChange={(e) => handleCustomAmountChange(m.id, e.target.value)}
                                                            className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 pl-6 text-sm outline-none focus:border-emerald-500"
                                                            placeholder="0.00"
                                                        />
                                                    </div>
                                                </div>
                                            ))}

                                            {/* Validation Footer */}
                                            <div className={`p-3 rounded-xl text-center text-sm font-bold flex justify-between items-center border ${isValidCustom ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-red-500/10 border-red-500/30 text-red-400'
                                                }`}>
                                                <span>Asignado: {customSum.toFixed(2)}€</span>
                                                <span>Restante: {(Number(amount) - customSum).toFixed(2)}€</span>
                                            </div>
                                        </div>
                                    )}

                                    {/* Equal Split Grid (Only if Equal Mode) */}
                                    {splitMode === 'equal' && (
                                        <div className="grid grid-cols-2 gap-2">
                                            {householdMembers.map(m => {
                                                const isSelected = splitAmong.includes(m.id);
                                                return (
                                                    <button
                                                        type="button"
                                                        key={m.id}
                                                        onClick={() => toggleSplitMember(m.id)}
                                                        className={`flex items-center justify-between p-3 rounded-xl border transition-all ${isSelected ? 'bg-slate-800 border-emerald-500/50 text-white' : 'bg-slate-900 border-slate-800 text-slate-500 opacity-70'
                                                            }`}
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            <Avatar url={m.photoURL} name={m.displayName} size="xs" />
                                                            <span className="text-sm">{m.displayName?.split(' ')[0]}</span>
                                                        </div>
                                                        {isSelected && <Check size={16} className="text-emerald-500" />}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    )}

                                    </>);

    if (expensesLoading || expensesError) {
        return <main className="app-page expenses-page">
            <h1 className="app-page-title">Gastos</h1>
            {expensesError ? <>
                <p className="app-alert-banner" role="alert">{expensesError}</p>
                <button className="app-control" type="button" onClick={retryExpenses}>Reintentar</button>
            </> : <p className="app-loading" role="status">Cargando gastos…</p>}
        </main>;
    }

    return (
        <main className="app-page expenses-page">
            <header className="app-page-header expenses-header">
                <h1 className="app-page-title sr-only sm:not-sr-only">Gastos</h1>
                {activeTab === 'house' ? (
                    <>
                        <button className="app-control" onClick={() => setActiveTab('expenses')} title="Volver">
                            <ArrowLeft size={16} /><span className="sr-only min-[390px]:not-sr-only">Volver</span>
                        </button>
                        {customPeriod ? <span className="expense-range">{yearUtilityData.length
                            ? `${yearUtilityData[0].period} – ${yearUtilityData.at(-1).period}` : 'Periodo'}</span>
                            : <div className="app-period" role="group" aria-label="Año de las estadísticas">
                                <button className="app-control" aria-label="Año anterior" onClick={() => setCurrentMonth(subYears(currentMonth, 1))}><ChevronLeft size={18} /></button>
                                <strong>{currentMonth.getFullYear()}</strong>
                                <button className="app-control" aria-label="Año siguiente" onClick={() => setCurrentMonth(addYears(currentMonth, 1))}><ChevronRight size={18} /></button>
                            </div>}
                    </>
                ) : (
                    <div className="app-panel expense-period">
                        <button
                            onClick={() => setCurrentMonth(viewMode === 'year' ? subYears(currentMonth, 1) : subMonths(currentMonth, 1))}
                            aria-label={viewMode === 'year' ? 'Año anterior' : 'Mes anterior'}
                            className="app-control"
                        >
                            <ChevronLeft size={20} />
                        </button>
                        <div className="expense-period-info">
                            <button
                                onClick={() => setCurrentMonth(new Date())}
                                className="expense-date"
                            >
                                {viewMode === 'year' ? format(currentMonth, 'yyyy') : <><span className="expense-month-long">{format(currentMonth, 'MMMM', { locale: es })}</span><span className="expense-month-short">{format(currentMonth, 'MMM', { locale: es })}</span> {format(currentMonth, 'yyyy')}</>}
                                {!isSameMonth(currentMonth, new Date()) && (
                                    <span className="bg-primary/10 text-primary text-xs px-2 py-0.5 rounded-lg border border-primary/30">
                                        Hoy
                                    </span>
                                )}
                            </button>
                            {viewMode === 'month' && (
                                <div className="expense-total">
                                    <span className="text-xs text-primary font-bold tabular-nums">
                                        Total: {formatMoney(totalMonthly)}
                                    </span>
                                    {isMonthSettled && (
                                        <span className="text-[10px] text-green-400 font-bold bg-green-500/10 px-2 py-0.5 rounded-full border border-green-500/30 flex items-center gap-1">
                                            <Lock size={10} /> CERRADO
                                        </span>
                                    )}
                                </div>
                            )}
                            {viewMode === 'year' && (
                                <p className="text-xs text-slate-400">
                                    Media mensual <strong className="ml-1 text-slate-200">{averageMonthlyExpense === null ? '—' : formatMoney(averageMonthlyExpense)}</strong>
                                </p>
                            )}
                        </div>
                        <button
                            onClick={() => setCurrentMonth(viewMode === 'year' ? addYears(currentMonth, 1) : addMonths(currentMonth, 1))}
                            aria-label={viewMode === 'year' ? 'Año siguiente' : 'Mes siguiente'}
                            className="app-control"
                        >
                            <ChevronRight size={20} />
                        </button>
                    </div>
                )}
                <div className="app-toolbar-actions">
                    {activeTab === 'house' ? (
                        <button onClick={() => setShowHouseSettings(true)} className="app-control" title="Configurar Categorías">
                            <Settings size={19} />
                        </button>
                    ) : (
                        <button onClick={() => { setActiveTab('house'); setViewMode('month'); }} className="app-control" title="Estadísticas de la Casa">
                            <Home size={20} />
                        </button>
                    )}
                    <button
                        onClick={() => {
                            if (activeTab === 'house') {
                                setViewMode('year');
                                setActiveTab('expenses');
                            } else {
                                setViewMode(viewMode === 'year' ? 'month' : 'year');
                            }
                        }}
                        className="app-control"
                        title={viewMode === 'year' ? "Ver Mes" : "Ver Año"}
                    >
                        {viewMode === 'year' ? <Calendar size={20} /> : <Grid size={20} />}
                    </button>
                    {viewMode === 'month' && activeTab !== 'house' && activeTab !== 'bank' && (
                        <button
                            onClick={handleOpenAdd}
                            aria-label="Añadir gasto"
                            className="app-action"
                        >
                            <Plus size={19} /> <span className="hidden sm:inline">Añadir gasto</span>
                        </button>
                    )}
                </div>
            </header>

            {/* === YEAR OVERVIEW === */}
            {viewMode === 'year' && (
                <div className="grid grid-cols-3 gap-3 animate-in fade-in zoom-in-95 duration-200">
                    {yearMonths.map(({ month, totalCents }) => {
                        const mTotal = totalCents / 100;
                        const isCurrent = isSameMonth(month, today);
                        const isFut = month > today;
                        const isPassed = !isCurrent && !isFut;

                        return (
                            <button
                                key={month.toString()}
                                onClick={() => { setCurrentMonth(month); setViewMode('month'); }}
                                disabled={isFut}
                                className={`
                                    relative p-3 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all
                                    ${isCurrent ? 'bg-primary/10 border-primary/60' : ''}
                                    ${isPassed ? 'bg-surface border-slate-700 hover:border-primary/50' : ''}
                                    ${isFut ? 'opacity-30 border-slate-800 cursor-not-allowed' : ''}
                                `}
                            >
                                <span className={`text-xs font-bold uppercase ${isCurrent ? 'text-primary' : 'text-slate-400'}`}>
                                    {format(month, 'MMM', { locale: es })}
                                </span>
                                {(!isFut || isCurrent) && (
                                    <span className={`text-sm font-bold ${mTotal > 0 ? 'text-white' : 'text-slate-600'}`}>
                                        {mTotal.toFixed(0)}€
                                    </span>
                                )}
                                {isPassed && mTotal > 0 && <Check size={12} className="text-emerald-500 absolute top-2 right-2 opacity-50" />}
                            </button>
                        )
                    })}
                </div>
            )}

            {/* === MONTH VIEW CONTENT === */}
            {viewMode === 'month' && (
                <>
                    {/* Tabs */}
                    {activeTab !== 'house' && (
                        <div className="app-subnav expense-views" role="group" aria-label="Vistas de gastos">
                            <button onClick={() => setActiveTab('expenses')} aria-pressed={activeTab === 'expenses'} aria-label={`Listado (${filteredMonthlyExpenses.length})`}>
                                <span className="expense-tab-icon"><List size={16} aria-hidden="true" />{filteredMonthlyExpenses.length}</span>
                                Listado <span className="expense-tab-count">({filteredMonthlyExpenses.length})</span>
                            </button>
                            <button onClick={() => setActiveTab('balances')} aria-pressed={activeTab === 'balances'}>
                                <span className="expense-tab-icon"><ArrowRightLeft size={16} aria-hidden="true" /></span>
                                Saldos {hasPendingBalances && <span aria-label="Importes pendientes" className="expense-pending" />}
                            </button>
                            <button onClick={() => setActiveTab('bank')} aria-pressed={activeTab === 'bank'} aria-label={`Cuenta común (${monthlyBankExpenses.length})`}>
                                <span className="expense-tab-icon"><Landmark size={16} aria-hidden="true" />{monthlyBankExpenses.length}</span>
                                <span className="expense-tab-count">Cuenta común ({monthlyBankExpenses.length})</span>
                                <span className="expense-tab-short">Común</span>
                            </button>
                            <button onClick={() => setActiveTab('charts')} aria-pressed={activeTab === 'charts'}>
                                <span className="expense-tab-icon"><PieChartIcon size={16} aria-hidden="true" /></span>
                                Gráficos
                            </button>
                            <button onClick={() => setActiveTab('recurring')} aria-label="Gastos recurrentes"
                                title="Gastos recurrentes" aria-pressed={activeTab === 'recurring'}>
                                <span className="expense-tab-icon"><Repeat size={16} aria-hidden="true" />{recurringExpenses.length || null}</span>
                                Recurrentes {recurringExpenses.length > 0 && <span className="expense-tab-count">({recurringExpenses.length})</span>}
                            </button>
                        </div>
                    )}

                    {/* --- ADD/EDIT EXPENSE MODAL --- */}
                    {showAdd && (
                        <AppDialog title={editingId ? 'Editar Gasto' : 'Nuevo Gasto'} className="sm:max-w-md"
                            closeLabel="Cerrar gasto" busy={formBusy} onClose={() => setShowAdd(false)}>
                            <form onSubmit={handleSubmit}>
                                <fieldset disabled={formBusy} className="min-w-0 space-y-3">
                                    {/* Amount & Title */}
                                    <div className="expense-editor-fields flex gap-4">
                                        <div className="flex-1">
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Concepto *</label>
                                            <input
                                                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 focus:border-emerald-500 outline-none"
                                                value={title} onChange={e => setTitle(e.target.value)} placeholder="Ej. Compra" autoFocus required
                                            />
                                        </div>
                                        <div className="w-32">
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Importe *</label>
                                            <div className="relative">
                                                <span className="absolute left-3 top-3 text-emerald-500">€</span>
                                                <input
                                                    type="number" step="0.01" min="0.01" className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 pl-7 focus:border-emerald-500 outline-none text-right font-bold"
                                                    value={amount} onChange={e => setAmount(sanitizeAmount(e.target.value))} placeholder="0.00" required
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Category */}
                                    <div>
                                        <label className="block text-xs font-medium text-slate-400 mb-1">Categoría *</label>
                                        <select
                                            className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 outline-none focus:border-emerald-500 font-medium transition-colors cursor-pointer"
                                            value={category} onChange={e => setCategory(e.target.value)}
                                            required
                                        >
                                            <option value="" disabled>Selecciona una categoría</option>
                                            {categories.filter(cat => chargeTo !== 'common' || cat.id !== 'settlement').map(cat => (
                                                <option key={cat.id} value={cat.id}>
                                                    {cat.icon} {cat.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {editedExpense?.category === 'settlement' && category === 'settlement' && (
                                        <label className="block text-xs font-medium text-slate-400">
                                            Mes de liquidación
                                            <input type="month" value={settlementMonth} onChange={event => setSettlementMonth(event.target.value)}
                                                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-white" required />
                                        </label>
                                    )}

                                    {/* Payer */}
                                    <div>
                                        <label className="block text-xs font-medium text-slate-400 mb-1">Pagado por</label>
                                        <div className="bg-slate-900 border border-slate-700 rounded-xl p-2 flex gap-2 overflow-x-auto">
                                            {householdMembers.map(m => (
                                                <button
                                                    type="button"
                                                    key={m.id}
                                                    onClick={() => setPayerId(m.id)}
                                                    className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors whitespace-nowrap border ${payerId === m.id ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800'
                                                        }`}
                                                >
                                                    <Avatar url={m.photoURL} name={m.displayName} size="xs" />
                                                    <span className="text-sm font-medium">{m.displayName?.split(' ')[0]}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {chargeSelector}
                                    {splitControls}
                                    {/* Recurring Expense Toggle (only for new expenses) */}
                                    {!editingId && (
                                        <div className="space-y-3">
                                            <button
                                                type="button"
                                                onClick={() => setIsRecurring(!isRecurring)}
                                                className={`w-full flex items-center justify-between p-3 rounded-xl border transition-all ${isRecurring
                                                    ? 'bg-violet-500/10 border-violet-500/50 text-violet-400'
                                                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500'
                                                    }`}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <Repeat size={18} />
                                                    <span className="text-sm font-bold">Gasto Recurrente</span>
                                                </div>
                                                {isRecurring
                                                    ? <ToggleRight size={24} className="text-violet-400" />
                                                    : <ToggleLeft size={24} className="text-slate-600" />
                                                }
                                            </button>

                                            {isRecurring && (
                                                <div className="bg-violet-500/5 border border-violet-500/20 rounded-xl p-4 space-y-3 animate-in slide-in-from-top-2">
                                                    <p className="text-xs text-violet-300/70">Este gasto se generará automáticamente cada mes dentro del rango que establezcas.</p>
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        <div>
                                                            <label className="block text-xs font-medium text-slate-400 mb-1">Desde *</label>
                                                            <input
                                                                type="month"
                                                                required
                                                                value={recurringStartMonth}
                                                                onChange={(e) => setRecurringStartMonth(e.target.value)}
                                                                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-sm outline-none focus:border-violet-500"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-medium text-slate-400 mb-1">Hasta <span className="text-slate-600">(vacío = indefinido)</span></label>
                                                            <input
                                                                type="month"
                                                                value={recurringEndMonth}
                                                                onChange={(e) => setRecurringEndMonth(e.target.value)}
                                                                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-sm outline-none focus:border-violet-500"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={formBusy || (chargeTo !== 'common' && splitMode === 'custom' && !isValidCustom)}
                                        className="app-action w-full"
                                    >
                                        {formBusy ? 'Guardando…' : editingId ? 'Guardar Cambios' : isRecurring ? '🔄 Crear Gasto Recurrente' : 'Guardar Gasto'}
                                    </button>

                                    {formError && <p role="alert" className="app-alert-banner">{formError}</p>}
                                    {editingId && (
                                        <button disabled={formBusy}
                                            type="button"
                                            onClick={handleDelete}
                                            className="w-full text-red-500 text-xs font-bold py-3 hover:bg-red-500/10 rounded-xl transition-colors flex items-center justify-center gap-2"
                                        >
                                            <Trash size={14} /> Eliminar Gasto
                                        </button>
                                    )}
                                </fieldset>
                            </form>
                        </AppDialog>
                    )}

                    {activeTab === 'bank' && <Suspense fallback={<p role="status" className="app-empty">Cargando movimientos…</p>}>
                        <BankImports key={`${household?.id}-${user?.uid}`} householdId={household?.id} userId={user?.uid} categories={categories}
                            reports={bankReports} loading={bankLoading} loadError={bankError} month={selectedMonth} onSelectMonth={setCurrentMonth} />
                    </Suspense>}

                    {/* === LIST VIEW === */}
                    {activeTab === 'expenses' && (
                        <div className="expense-list animate-in">
                            {/* Individual Summary Row (Filters) */}
                            {monthlyExpenses.length > 0 && (
                                <div className="expense-filters" role="group" aria-label="Filtrar gastos">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedPersons([])}
                                        aria-pressed={selectedPersons.length === 0}
                                        className="app-control shrink-0"
                                    >
                                        Solo común
                                    </button>
                                    {individualPaid.map(p => {
                                        const isSelected = selectedPersons.includes(p.uid);
                                        return (
                                            <button
                                                type="button"
                                                key={p.uid}
                                                onClick={() => togglePersonFilter(p.uid)}
                                                aria-pressed={isSelected}
                                                className="app-control shrink-0"
                                            >
                                                <Avatar url={p.member?.photoURL} name={p.member?.displayName} size="xs" />
                                                <div className="flex flex-col items-start">
                                                    <span className="text-xs leading-none">{p.member?.displayName?.split(' ')[0]}</span>
                                                    <span className="text-sm font-bold leading-none mt-1 tabular-nums text-[color:var(--app-text)]">{formatMoney(p.amount)}</span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {filteredMonthlyExpenses.length === 0 ? (
                                <p className="app-empty">No hay gastos para mostrar.</p>
                            ) : (
                                <ExpenseEntries expenses={filteredMonthlyExpenses} membersById={membersById}
                                    categoriesById={categoriesById} memberCount={householdMembers.length} onEdit={handleEdit} />
                            )}
                        </div>
                    )}

                    {activeTab === 'charts' && (
                        chartData.length ? (
                            <div key={selectedMonth} className="expense-charts grid gap-3 md:grid-cols-2">
                                <ExpenseChart title="Gasto por categorías" icon={Grid} data={chartData} total={totalMonthly} />
                                <ExpenseChart title="Gasto por persona" icon={User} data={individualChartData} total={totalMonthly} />
                            </div>
                        ) : <p className="app-empty">No hay datos suficientes para gráficos.</p>
                    )}

                    {/* === HOUSE STATISTICS VIEW === */}
                    {activeTab === 'house' && (
                        <div className="animate-in slide-in-from-right-4">
                            <section className="app-panel expense-statistics" aria-label="Estadísticas de la Casa">
                                <div className="expense-statistics-heading">
                                    <h2>Estadísticas de la casa</h2>
                                    {!!yearUtilityData.length && <strong>{formatMoney(statsSummary.absoluteTotal)}</strong>}
                                </div>
                                {!yearUtilityData.length ? (
                                    <p className="app-alert-banner" role="alert">Revisa las fechas del periodo.</p>
                                ) : !yearUtilityData.some(month => month.absoluteTotal) ? (
                                    <p className="app-empty">Sin gastos en este periodo.</p>
                                ) : (
                                    <>
                                        {statsCategories.length > 0 && <dl className="expense-stats-key">
                                            {statsCategories.map(cat => (
                                                <div key={cat.id}>
                                                    <dt><span className="expense-swatch" style={{ backgroundColor: cat.color }} />{cat.name}</dt>
                                                    <dd>{formatMoney(statsSummary[cat.id])}
                                                        {statsSummary.absoluteTotal > 0 && <small>{formatShare(statsSummary[cat.id] / statsSummary.absoluteTotal)}</small>}
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>}
                                        <Suspense fallback={<p role="status" className="app-empty">Cargando gráficos…</p>}>
                                            <HouseExpenseCharts months={yearUtilityData} categories={statsCategories} />
                                        </Suspense>
                                    </>
                                )}
                            </section>

                            {/* HOUSE SETTINGS MODAL */}
                            {showHouseSettings && (
                                <AppDialog title="Configurar Estadísticas" className="sm:max-w-md"
                                    closeLabel="Cerrar estadísticas" onClose={() => setShowHouseSettings(false)}
                                    footer={<button onClick={() => setShowHouseSettings(false)} className="app-action w-full">Confirmar Cambios</button>}
                                >
                                    <div className="space-y-8">
                                        {/* Period Selection */}
                                        <div className="space-y-4">
                                            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                                <Calendar size={14} /> Periodo de Visualización
                                            </h4>
                                            <div className="bg-slate-900 p-1 rounded-xl flex">
                                                <button
                                                    onClick={() => updateHouseStatsPeriod({ mode: 'calendar' })}
                                                    className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${household?.houseStatsPeriod?.mode !== 'custom' ? 'bg-slate-700 text-white shadow' : 'text-slate-500 hover:text-white'}`}
                                                >
                                                    Año Natural
                                                </button>
                                                <button
                                                    onClick={() => updateHouseStatsPeriod({
                                                        mode: 'custom',
                                                        start: household?.houseStatsPeriod?.start || format(startOfYear(new Date()), 'yyyy-MM'),
                                                        end: household?.houseStatsPeriod?.end || format(endOfYear(new Date()), 'yyyy-MM')
                                                    })}
                                                    className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${household?.houseStatsPeriod?.mode === 'custom' ? 'bg-slate-700 text-white shadow' : 'text-slate-500 hover:text-white'}`}
                                                >
                                                    Rango Personalizado
                                                </button>
                                            </div>

                                            {household?.houseStatsPeriod?.mode === 'custom' && (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in fade-in slide-in-from-top-2">
                                                    <div className="space-y-1">
                                                        <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Desde</label>
                                                        <input
                                                            type="month"
                                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs outline-none focus:border-emerald-500"
                                                            value={household?.houseStatsPeriod?.start || ''}
                                                            onChange={(e) => updateHouseStatsPeriod({ ...household.houseStatsPeriod, start: e.target.value })}
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Hasta</label>
                                                        <input
                                                            type="month"
                                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs outline-none focus:border-emerald-500"
                                                            value={household?.houseStatsPeriod?.end || ''}
                                                            onChange={(e) => updateHouseStatsPeriod({ ...household.houseStatsPeriod, end: e.target.value })}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {/* Persons Selection */}
                                        <div className="space-y-4">
                                            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                                <Users size={14} /> Filtro por Personas
                                            </h4>
                                            <p className="text-xs text-slate-500">
                                                Si no seleccionas ninguna, se verán los gastos de todos.
                                            </p>
                                            <div className="flex flex-wrap gap-2">
                                                {householdMembers.map(member => {
                                                    const isSelected = (household?.houseStatsPersons || []).includes(member.id);
                                                    return (
                                                        <button
                                                            key={member.id}
                                                            onClick={() => {
                                                                const current = household?.houseStatsPersons || [];
                                                                if (isSelected) {
                                                                    updateHouseStatsPersons(current.filter(id => id !== member.id));
                                                                } else {
                                                                    updateHouseStatsPersons([...current, member.id]);
                                                                }
                                                            }}
                                                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all text-sm font-bold ${isSelected ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400' : 'bg-slate-900 border-slate-700 text-slate-500 hover:border-slate-500'}`}
                                                        >
                                                            <Avatar url={member.photoURL} name={member.displayName} size="xs" />
                                                            {member.displayName?.split(' ')[0]}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Categories Selection & Management */}
                                        <div className="space-y-4">
                                            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                                <Grid size={14} /> Gestión de Categorías
                                            </h4>

                                            <div className="space-y-3">
                                                {categories.filter(c => c.id !== 'settlement').map((cat, index) => {
                                                    const isChecked = statsCategoryIds.includes(cat.id);
                                                    const customColor = household?.houseStatsCategoryColors?.[cat.id] || cat.color;

                                                    return (
                                                        <div key={cat.id} className="bg-slate-900/50 rounded-2xl border border-slate-800 p-3 hover:border-slate-700">
                                                            <div className="expense-category-row">
                                                                {editingCategoryId === cat.id ? (
                                                                    <div className="col-span-full min-w-0 flex gap-2">
                                                                        <input
                                                                            type="text"
                                                                            value={editCatIcon}
                                                                            aria-label="Icono de la categoría"
                                                                            onChange={(e) => setEditCatIcon(e.target.value)}
                                                                            className="w-10 h-10 text-center bg-slate-800 border border-slate-700 rounded-xl outline-none focus:border-emerald-500 text-lg"
                                                                            maxLength={2}
                                                                        />
                                                                        <input
                                                                            type="text"
                                                                            value={editCatName}
                                                                            aria-label="Nombre de la categoría"
                                                                            onChange={(e) => setEditCatName(e.target.value)}
                                                                            className="flex-1 min-w-0 px-3 bg-slate-800 border border-slate-700 rounded-xl text-sm outline-none focus:border-emerald-500"
                                                                        />
                                                                        <button
                                                                            onClick={() => {
                                                                                const newCategories = categories.map(c =>
                                                                                    c.id === cat.id ? { ...c, name: editCatName, icon: editCatIcon } : c
                                                                                );
                                                                                updateAllExpenseCategories(newCategories);
                                                                                setEditingCategoryId(null);
                                                                            }}
                                                                            aria-label="Guardar categoría"
                                                                            className="p-2 bg-emerald-500 text-white rounded-xl hover:bg-emerald-600 shadow-lg shadow-emerald-500/20"
                                                                        >
                                                                            <Check size={18} />
                                                                        </button>
                                                                        <button
                                                                            onClick={() => setEditingCategoryId(null)}
                                                                            aria-label="Cancelar edición"
                                                                            className="p-2 bg-slate-700 text-slate-400 rounded-xl hover:bg-slate-600"
                                                                        >
                                                                            <X size={18} />
                                                                        </button>
                                                                    </div>
                                                                ) : (
                                                                    <>
                                                                        {/* Stats Visibility Toggle */}
                                                                        <button
                                                                            onClick={() => {
                                                                                const newList = isChecked
                                                                                    ? statsCategoryIds.filter(id => id !== cat.id)
                                                                                    : [...statsCategoryIds, cat.id];
                                                                                updateHouseStatsCategories(newList);
                                                                            }}
                                                                            className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${isChecked
                                                                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                                                                : 'bg-transparent border-slate-700 text-transparent hover:border-slate-500'
                                                                                }`}
                                                                            title={isChecked ? "Incluida en estadísticas" : "No incluida en estadísticas"}
                                                                            aria-label={`Incluir ${cat.name} en estadísticas`}
                                                                            aria-pressed={isChecked}
                                                                        >
                                                                            <Check size={14} strokeWidth={3} />
                                                                        </button>

                                                                        <span className="text-2xl w-8 text-center">{cat.icon}</span>
                                                                        <div className="flex-1 min-w-0">
                                                                            <div className="text-sm font-bold text-slate-200 [overflow-wrap:anywhere]">{cat.name}</div>
                                                                            <div className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">
                                                                                {isChecked ? 'En Estadísticas' : 'Solo Gastos'}
                                                                            </div>
                                                                        </div>

                                                                        <div className="expense-category-actions flex items-center gap-1">
                                                                            {/* Move Up */}
                                                                            <button
                                                                                onClick={() => {
                                                                                    if (index === 0) return;
                                                                                    const newCats = [...categories];
                                                                                    [newCats[index - 1], newCats[index]] = [newCats[index], newCats[index - 1]];
                                                                                    updateAllExpenseCategories(newCats);
                                                                                }}
                                                                                disabled={index === 0}
                                                                                aria-label={`Subir ${cat.name}`}
                                                                                className="p-1.5 text-slate-500 hover:text-white hover:bg-slate-800 rounded-lg disabled:opacity-30"
                                                                            >
                                                                                <ChevronUp size={16} />
                                                                            </button>
                                                                            {/* Move Down */}
                                                                            <button
                                                                                onClick={() => {
                                                                                    const filtered = categories.filter(c => c.id !== 'settlement');
                                                                                    if (index === filtered.length - 1) return;
                                                                                    const newCats = [...categories];
                                                                                    const realIdx = categories.findIndex(c => c.id === cat.id);
                                                                                    const nextIdx = categories.findIndex((c, i) => i > realIdx && c.id !== 'settlement');
                                                                                    if (nextIdx !== -1) {
                                                                                        [newCats[realIdx], newCats[nextIdx]] = [newCats[nextIdx], newCats[realIdx]];
                                                                                        updateAllExpenseCategories(newCats);
                                                                                    }
                                                                                }}
                                                                                disabled={index === categories.filter(c => c.id !== 'settlement').length - 1}
                                                                                aria-label={`Bajar ${cat.name}`}
                                                                                className="p-1.5 text-slate-500 hover:text-white hover:bg-slate-800 rounded-lg disabled:opacity-30"
                                                                            >
                                                                                <ChevronDown size={16} />
                                                                            </button>

                                                                            {cat.id !== 'other' && cat.id !== 'settlement' ? (
                                                                                <>
                                                                                    <button
                                                                                        onClick={() => {
                                                                                            setEditingCategoryId(cat.id);
                                                                                            setEditCatName(cat.name);
                                                                                            setEditCatIcon(cat.icon);
                                                                                        }}
                                                                                        className="p-1.5 text-slate-500 hover:text-blue-400 hover:bg-slate-800 rounded-lg"
                                                                                        title="Editar"
                                                                                    aria-label={`Editar ${cat.name}`}
                                                                                    >
                                                                                        <Edit size={16} />
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => {
                                                                                            const firstConfirm = confirm(`¿Estás seguro de que quieres eliminar la categoría "${cat.name}"?`);
                                                                                            if (firstConfirm) {
                                                                                                const secondConfirm = confirm(`¡ATENCIÓN! Al borrarla, TODOS los gastos asociados pasarán a la categoría "OTRO". ¿Confirmas que quieres proceder?`);
                                                                                                if (secondConfirm) {
                                                                                                    deleteExpenseCategory(cat.id);
                                                                                                }
                                                                                            }
                                                                                        }}
                                                                                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded-lg"
                                                                                        title="Eliminar"
                                                                                    aria-label={`Eliminar ${cat.name}`}
                                                                                    >
                                                                                        <Trash size={16} />
                                                                                    </button>
                                                                                </>
                                                                            ) : (
                                                                                <div className="p-1.5 text-slate-700" title="Categoría del sistema bloqueada">
                                                                                    <Lock size={14} />
                                                                                </div>
                                                                            )}
                                                                        </div>

                                                                        <div className="relative group/color">
                                                                            <input
                                                                                type="color"
                                                                                aria-label={`Color de ${cat.name}`}
                                                                                value={customColor}
                                                                                onChange={(e) => {
                                                                                    updateHouseStatsCategoryColor(cat.id, e.target.value);
                                                                                    // Also update master color in categories list
                                                                                    const newCategories = categories.map(c =>
                                                                                        c.id === cat.id ? { ...c, color: e.target.value } : c
                                                                                    );
                                                                                    updateAllExpenseCategories(newCategories);
                                                                                }}
                                                                                className="w-8 h-8 rounded-lg cursor-pointer border-2 border-slate-700 hover:border-emerald-500 transition-colors"
                                                                            />
                                                                            <Palette size={10} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none text-white opacity-0 group-hover/color:opacity-100" />
                                                                        </div>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}

                                                {/* Add New Quick Form */}
                                                <div className="bg-slate-900 border border-dashed border-slate-700 rounded-2xl p-3 flex gap-2">
                                                    <input
                                                        type="text"
                                                        value={newCatIcon}
                                                        aria-label="Icono de la nueva categoría"
                                                        onChange={(e) => setNewCatIcon(e.target.value)}
                                                        className="w-10 h-10 text-center bg-slate-800 border border-slate-700 rounded-xl outline-none focus:border-emerald-500 text-lg"
                                                        placeholder="📦"
                                                        maxLength={2}
                                                    />
                                                    <input
                                                        type="text"
                                                        value={newCatName}
                                                        aria-label="Nueva categoría"
                                                        onChange={(e) => setNewCatName(e.target.value)}
                                                        className="flex-1 px-3 bg-slate-800 border border-slate-700 rounded-xl text-sm outline-none focus:border-emerald-500"
                                                        placeholder="Nueva categoría..."
                                                    />
                                                    <button
                                                        onClick={() => {
                                                            if (!newCatName.trim()) return;
                                                            const newCat = {
                                                                id: `custom_${Date.now()}`,
                                                                name: newCatName.trim(),
                                                                icon: newCatIcon || '📦',
                                                                color: '#64748B'
                                                            };
                                                            updateAllExpenseCategories([...categories, newCat]);
                                                            // Also add to stats by default
                                                            updateHouseStatsCategories([...statsCategoryIds, newCat.id]);
                                                            setNewCatName("");
                                                            setNewCatIcon("📦");
                                                        }}
                                                        disabled={!newCatName.trim()}
                                                        aria-label="Añadir categoría"
                                                        className="p-2 bg-emerald-500 text-white rounded-xl hover:bg-emerald-600 shadow-lg shadow-emerald-500/20 disabled:opacity-50"
                                                    >
                                                        <Plus size={24} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </AppDialog>
                            )}
                        </div>
                    )}

                    {/* === BALANCES VIEW === */}
                    {activeTab === 'balances' && (
                        <div className="space-y-3 animate-in slide-in-from-left-4">

                            <section aria-label="Saldos entre personas" className="space-y-4">
                            {/* Balances Bars */}
                            <div className="bg-surface p-3 rounded-2xl border border-slate-700 space-y-3">
                                <h3 className="font-bold text-lg flex items-center gap-2">
                                    <TrendingUp className="text-emerald-500" /> Entre personas · Mes
                                </h3>

                                {isSettled && (
                                    <div className="bg-green-500/20 text-green-400 p-3 rounded-xl text-sm font-bold flex items-center gap-2">
                                        <Check size={16} /> Este mes está liquidado entre personas.
                                    </div>
                                )}

                                <div className="space-y-4">
                                    {balances.map(b => {
                                        const isPositive = b.amount >= 0.01;
                                        const isNegative = b.amount <= -0.01;
                                        const isZero = !isPositive && !isNegative;
                                        const barWidth = Math.min(Math.abs(b.amount) * 3, 150); // Visual scaling

                                        return (
                                            <div key={b.uid} className="flex items-center gap-3">
                                                <Avatar url={b.member?.photoURL} name={b.member?.displayName} />
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex justify-between gap-3 items-end mb-1">
                                                        <span className="font-medium text-sm break-words">{b.member?.displayName?.split(' ')[0]}</span>
                                                        <span className={`font-bold whitespace-nowrap ${isPositive ? 'text-green-400' : isNegative ? 'text-red-400' : 'text-slate-500'}`}>
                                                            {isPositive ? '+' : ''}{b.amount.toFixed(2)}€
                                                        </span>
                                                    </div>
                                                    {!isZero && (
                                                        <div className="h-2 bg-slate-800 rounded-full overflow-hidden flex">
                                                            {isPositive ? (
                                                                <div className="h-full bg-green-500 rounded-full" style={{ width: `${barWidth}px` }}></div>
                                                            ) : (
                                                                <div className="h-full bg-red-500 rounded-full ml-auto" style={{ width: `${barWidth}px` }}></div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>

                            {/* Transactions (How to settle) */}
                            <div className="space-y-2">
                                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider pl-2">Cómo liquidar deudas</h3>
                                {settlementError?.month === selectedMonth && <p role="alert" className="app-alert-banner">{settlementError.message}</p>}
                                {transactions.length === 0 ? (
                                    <div className="p-4 rounded-xl border border-dashed border-slate-700 text-center text-slate-500 text-sm">
                                        Todo cuadrado 👌
                                    </div>
                                ) : (
                                    transactions.map((t, idx) => (
                                        <div key={idx} className="bg-surface p-4 rounded-xl border border-slate-700 flex flex-col gap-3 shadow-sm">
                                            <div className="flex items-center justify-between gap-3">
                                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                    <div className="flex items-center gap-1">
                                                        <Avatar url={t.from?.photoURL} name={t.from?.displayName} size="xs" />
                                                        <span className="font-bold text-slate-200 text-sm">{t.from?.displayName?.split(' ')[0]}</span>
                                                    </div>
                                                    <span className="text-xs text-slate-500">paga a</span>
                                                    <div className="flex items-center gap-1">
                                                        <Avatar url={t.to?.photoURL} name={t.to?.displayName} size="xs" />
                                                        <span className="font-bold text-slate-200 text-sm">{t.to?.displayName?.split(' ')[0]}</span>
                                                    </div>
                                                </div>
                                                <div className="text-xl font-bold text-white whitespace-nowrap">{t.amount.toFixed(2)}€</div>
                                            </div>
                                            <button
                                                disabled={settlementBusy}
                                                onClick={() => handleSettleUp(t.from, t.to, t.amount)}
                                                className="w-full py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500 hover:text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-40"
                                            >
                                                {settlementBusy ? 'GUARDANDO…' : 'MARCAR COMO PAGADO'}
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                            </section>
                            <CommonAccountBalances key={`${household?.id}-${user?.uid}-${format(currentMonth, 'yyyy-MM')}`} month={currentMonth} expenses={expenses} members={householdMembers} householdId={household?.id} userId={user?.uid} />
                        </div>
                    )}

                    {/* === RECURRING EXPENSES VIEW === */}
                    {activeTab === 'recurring' && (
                        <div className="space-y-4 animate-in slide-in-from-right-4">
                            <div className="flex justify-between items-center">
                                <h3 className="font-bold text-lg flex items-center gap-2">
                                    <Repeat size={20} /> Gastos Recurrentes
                                </h3>
                                <button
                                    onClick={() => {
                                        setEditingRecurringId(null);
                                        setTitle("");
                                        setAmount("");
                                        setCategory("");
                                        setPayerId(user.uid);
                                        setChargeTo('people'); setFormError('');
                                        setSplitAmong(householdMembers.map(m => m.id));
                                        setSplitMode('equal');
                                        setCustomAmounts({});
                                        setRecurringStartMonth(format(currentMonth, 'yyyy-MM'));
                                        setRecurringEndMonth('');
                                        setShowRecurringForm(!showRecurringForm);
                                    }}
                                    className={showRecurringForm ? 'app-control' : 'app-action'}
                                >
                                    {showRecurringForm ? <><X size={16} /> Cancelar</> : <><Plus size={16} /> Nuevo</>}
                                </button>
                            </div>

                            {/* Add/Edit Recurring Form */}
                            {showRecurringForm && (
                                <form
                                    onSubmit={async (e) => {
                                        e.preventDefault();
                                        if (!title || !amount || !category || !recurringStartMonth) return;

                                        const data = {
                                            title,
                                            amount: Number(amount),
                                            category,
                                            payerId,
                                            ...expenseAllocation({ chargeTo, splitAmong, splitMode, customAmounts }, householdMembers),
                                            startMonth: recurringStartMonth,
                                            endMonth: recurringEndMonth || null
                                        };

                                        if (formBusy) return;
                                        setFormBusy(true); setFormError('');
                                        try {
                                            validateExpenseAllocation(data);
                                            if (editingRecurringId) {
                                                await updateRecurringExpense(editingRecurringId, data);
                                            } else {
                                                await addRecurringExpense(data);
                                            }
                                            setShowRecurringForm(false);
                                            setEditingRecurringId(null);
                                        } catch (error) { setFormError(error.message || 'No se pudo guardar la regla.'); }
                                        finally { setFormBusy(false); }
                                    }}
                                    className="app-panel p-5 space-y-4 animate-in slide-in-from-top-4"
                                >
                                    {chargeSelector}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Concepto *</label>
                                            <input
                                                value={title} onChange={e => setTitle(e.target.value)}
                                                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 outline-none focus:border-violet-500 text-sm"
                                                placeholder="Ej. Alquiler" required
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Importe (€) *</label>
                                            <input
                                                type="number" step="0.01" min="0.01"
                                                value={amount} onChange={e => setAmount(sanitizeAmount(e.target.value))}
                                                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 outline-none focus:border-violet-500 text-sm font-bold"
                                                placeholder="0.00" required
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-slate-400 mb-1">Categoría *</label>
                                        <select
                                            className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 outline-none focus:border-violet-500 text-sm cursor-pointer"
                                            value={category} onChange={e => setCategory(e.target.value)} required
                                        >
                                            <option value="" disabled>Selecciona una categoría</option>
                                            {categories.filter(cat => chargeTo !== 'common' || cat.id !== 'settlement').map(cat => (
                                                <option key={cat.id} value={cat.id}>{cat.icon} {cat.name}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Desde *</label>
                                            <input
                                                type="month" required
                                                value={recurringStartMonth}
                                                onChange={(e) => setRecurringStartMonth(e.target.value)}
                                                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-sm outline-none focus:border-violet-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Hasta <span className="text-slate-600">(vacío = ∞)</span></label>
                                            <input
                                                type="month"
                                                value={recurringEndMonth}
                                                onChange={(e) => setRecurringEndMonth(e.target.value)}
                                                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-sm outline-none focus:border-violet-500"
                                            />
                                        </div>
                                    </div>

                                    {/* Payer */}
                                    <div>
                                        <label className="block text-xs font-medium text-slate-400 mb-1">Pagado por</label>
                                        <div className="bg-slate-900 border border-slate-700 rounded-xl p-2 flex gap-2 overflow-x-auto">
                                            {householdMembers.map(m => (
                                                <button
                                                    type="button" key={m.id}
                                                    onClick={() => setPayerId(m.id)}
                                                    className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors whitespace-nowrap border ${payerId === m.id ? 'bg-violet-500/20 text-violet-400 border-violet-500/50' : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800'}`}
                                                >
                                                    <Avatar url={m.photoURL} name={m.displayName} size="xs" />
                                                    <span className="text-sm font-medium">{m.displayName?.split(' ')[0]}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {splitControls}
                                    {formError && <p role="alert" className="app-alert-banner">{formError}</p>}
                                    <button disabled={formBusy}
                                        type="submit"
                                        className="app-action w-full"
                                    >
                                        {editingRecurringId ? 'Actualizar Regla' : '🔄 Crear Recurrente'}
                                    </button>
                                </form>
                            )}

                            {/* Rules List */}
                            {recurringExpenses.length === 0 && !showRecurringForm ? (
                                <div className="app-empty">
                                    <div className="bg-slate-800 w-20 h-20 rounded-full flex items-center justify-center mx-auto text-slate-600">
                                        <Repeat size={40} />
                                    </div>
                                    <p className="text-slate-400">No tienes gastos recurrentes configurados.</p>
                                    <p className="text-xs text-slate-500">Crea uno para que se genere automáticamente cada mes.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {recurringExpenses.map(rule => {
                                        const cat = categoriesById.get(rule.category);
                                        const payer = membersById.get(rule.payerId);
                                        const splitCount = rule.splitAmong?.length || householdMembers.length;
                                        const isIndividual = splitCount === 1;

                                        return (
                                            <div
                                                key={rule.id}
                                                className={`relative p-3 rounded-2xl border transition-all ${rule.active !== false
                                                    ? 'bg-surface border-slate-700 hover:border-violet-500/30'
                                                    : 'bg-slate-900/30 border-slate-800 opacity-60'
                                                    }`}
                                            >
                                                <div className="flex justify-between items-start gap-3">
                                                    <div className="flex items-start gap-3 flex-1 min-w-0">
                                                        <div className="p-2.5 rounded-xl text-lg shrink-0" style={{ backgroundColor: `${cat?.color || '#64748B'}15` }}>
                                                            {cat?.icon || '📦'}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="font-bold text-white truncate">{rule.title}</div>
                                                            <div className="text-xs text-slate-400 flex flex-wrap gap-1.5 mt-1 items-center">
                                                                <span className="bg-slate-800 px-1.5 py-0.5 rounded">{cat?.name || 'Otro'}</span>
                                                                <span>•</span>
                                                                <span>Paga {payer?.displayName?.split(' ')[0] || 'Ex-miembro'}</span>
                                                                {rule.chargeTo === 'common' && <span className="text-sky-300">· A cargo de la CM</span>}
                                                                <span>•</span>
                                                                <span className="flex items-center gap-0.5">
                                                                    {isIndividual ? <User size={10} /> : <Users size={10} />}
                                                                    {splitCount} {splitCount === 1 ? 'persona' : 'personas'}
                                                                </span>
                                                            </div>
                                                            <div className="text-[10px] text-violet-400/70 mt-1.5 flex items-center gap-1 font-medium">
                                                                <Calendar size={10} />
                                                                {rule.startMonth}
                                                                <span className="text-slate-600">→</span>
                                                                {rule.endMonth || '∞ Indefinido'}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="text-right shrink-0">
                                                        <div className="text-lg font-bold text-white">{formatMoney(rule.amount)}</div>
                                                        <div className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">/ mes</div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2 mt-2 pt-1 border-t border-slate-800">
                                                    <button
                                                        onClick={() => {
                                                            setEditingRecurringId(rule.id);
                                                            setTitle(rule.title);
                                                            setAmount(rule.amount);
                                                            setCategory(rule.category);
                                                            setPayerId(rule.payerId);
                                                            setChargeTo(rule.chargeTo || 'people'); setFormError('');
                                                            setSplitAmong(rule.splitAmong || []);
                                                            setSplitMode(rule.splitMode || 'equal');
                                                            setCustomAmounts(rule.customAmounts || {});
                                                            setRecurringStartMonth(rule.startMonth);
                                                            setRecurringEndMonth(rule.endMonth || '');
                                                            setShowRecurringForm(true);
                                                        }}
                                                        className="flex-1 py-2 text-xs font-bold text-slate-400 hover:text-violet-400 hover:bg-violet-500/10 rounded-lg transition-colors flex items-center justify-center gap-1"
                                                    >
                                                        <Edit size={14} /> Editar
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            await updateRecurringExpense(rule.id, { active: rule.active === false ? true : false });
                                                        }}
                                                        className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1 ${rule.active !== false
                                                            ? 'text-amber-400 hover:bg-amber-500/10'
                                                            : 'text-emerald-400 hover:bg-emerald-500/10'
                                                            }`}
                                                    >
                                                        {rule.active !== false ? <><ToggleRight size={14} /> Pausar</> : <><ToggleLeft size={14} /> Activar</>}
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            if (confirm(`¿Eliminar la regla recurrente "${rule.title}"? Los gastos ya generados no se eliminarán.`)) {
                                                                await deleteRecurringExpense(rule.id);
                                                            }
                                                        }}
                                                        className="flex-1 py-2 text-xs font-bold text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors flex items-center justify-center gap-1"
                                                    >
                                                        <Trash size={14} /> Eliminar
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}

        </main>
    );
}
