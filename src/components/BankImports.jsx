import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, Pencil, Upload, Trash2, X } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { parseBankRows, bankCategoryOptions, bankEntryCategory, bankEntryKey, bankReportId, countOverlappingEntries, duplicateBankFileNameMessage, isBankExpense, normalizeBankFileName } from '../lib/bankImport';
import { saveBankImport, removeBankImport, updateBankEntry } from '../lib/bankImportRepository';
import { formatMoney as euro } from '../lib/money';

const expenseCount = count => `${count} ${count === 1 ? 'gasto' : 'gastos'}`;
const total = entries => entries.reduce((sum, entry) => sum + Math.round(entry.amount * 100), 0) / 100;
const dateLabel = date => date.split('-').reverse().join('/');
const buttonClass = 'app-control';
const categoryOrder = new Intl.Collator('es', { sensitivity: 'base' });
const reimbursementCategory = { id: 'cm_reimbursement', name: 'Reembolso CM (no es gasto)' };
const sortableColumns = [{ id: 'category', label: 'Categoría' }, { id: 'amount', label: 'Importe' }];

function ReportSummary({ entries, selectedMonth, onSelectMonth }) {
    const expenses = entries.filter(isBankExpense);
    const dates = entries.map(entry => entry.date).sort();
    const firstDate = dates[0];
    const lastDate = dates[dates.length - 1];
    const expensesByMonth = new Map();
    if (onSelectMonth) {
        for (const entry of entries) {
            const month = entry.date.slice(0, 7);
            if (!expensesByMonth.has(month)) expensesByMonth.set(month, []);
            if (isBankExpense(entry)) expensesByMonth.get(month).push(entry);
        }
    }

    return <>
        <p>Total del fichero · {expenseCount(expenses.length)} · {euro(total(expenses))}</p>
        {firstDate && <p>{firstDate === lastDate ? dateLabel(firstDate) : `${dateLabel(firstDate)} – ${dateLabel(lastDate)}`}</p>}
        {expensesByMonth.size > 0 && <div className="mt-1 flex flex-wrap gap-1">
            {[...expensesByMonth.keys()].sort().reverse().map(month => (
                <button key={month} type="button" aria-current={month === selectedMonth ? 'date' : undefined}
                    onClick={() => onSelectMonth(parseISO(month))}
                    className="min-h-[44px] rounded-lg px-2 text-left text-emerald-300 hover:bg-slate-700 focus-visible:outline-emerald-400 aria-[current=date]:bg-slate-700">
                    {format(parseISO(month), 'MMMM yyyy', { locale: es })} · {euro(total(expensesByMonth.get(month)))}
                </button>
            ))}
        </div>}
    </>;
}

function MovementDate({ entry, onSave }) {
    const [draft, setDraft] = useState(null);
    if (!onSave) return dateLabel(entry.date);

    if (draft === null) {
        return <button type="button" aria-label={`Editar fecha de ${entry.title}`} onClick={() => setDraft(entry.date)}
            className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg px-2 hover:bg-slate-700 focus-visible:outline-emerald-400">
            {dateLabel(entry.date)} <Pencil size={14} aria-hidden="true" />
        </button>;
    }

    const submit = async event => {
        event.preventDefault();
        if (await onSave(draft)) setDraft(null);
    };

    return <form onSubmit={submit} className="flex flex-wrap items-center gap-1">
        <input type="date" aria-label={`Fecha de ${entry.title}`} value={draft} onChange={event => setDraft(event.target.value)}
            required max="9999-12-31" autoFocus className="min-h-[44px] max-w-full rounded-lg border border-slate-700 bg-slate-900 px-2 text-base text-slate-100 [color-scheme:dark] sm:text-sm" />
        <button type="submit" aria-label="Guardar fecha" disabled={!draft || draft === entry.date}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-emerald-300 hover:bg-slate-700 disabled:opacity-40">
            <Check size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Cancelar edición de fecha" onClick={() => setDraft(null)}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-slate-700">
            <X size={18} aria-hidden="true" />
        </button>
    </form>;
}

function EntriesTable({ entries, categories, isPreview, onCategoryChange, onDateChange }) {
    const [sort, setSort] = useState(null);
    const options = [...bankCategoryOptions(categories, isPreview), reimbursementCategory];
    const categoryNames = new Map(options.map(({ id, name }) => [id, name]));
    const rows = entries.map((entry, index) => {
        const category = bankEntryCategory(entry.category, options);
        return { entry, index, category, categoryName: categoryNames.get(category) };
    });
    if (sort) {
        const direction = sort.direction === 'ascending' ? 1 : -1;
        rows.sort((a, b) => direction * (sort.column === 'category'
            ? categoryOrder.compare(a.categoryName, b.categoryName)
            : a.entry.amount - b.entry.amount));
    }

    const sortBy = column => setSort(current => ({
        column,
        direction: current?.column === column && current.direction === 'ascending' ? 'descending' : 'ascending',
    }));

    return <div className="sm:max-h-[min(480px,65dvh)] sm:overflow-auto sm:scroll-pt-12 sm:rounded-xl sm:border sm:border-slate-700">
        <table className="block sm:table w-full text-sm text-left"><thead className="block sm:table-header-group sm:sticky sm:top-0 bg-slate-900 text-slate-400"><tr className="grid grid-cols-[minmax(0,1fr)_auto] sm:table-row">
            <th scope="col" className="hidden p-3 sm:table-cell">Fecha</th>
            <th scope="col" className="hidden p-3 sm:table-cell">Concepto</th>
            {sortableColumns.map(({ id, label }) => {
                const direction = sort?.column === id ? sort.direction : undefined;
                const SortIcon = direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ArrowUpDown;
                return <th key={id} scope="col" aria-sort={direction} className={id === 'amount' ? 'text-right' : undefined}>
                    <button type="button" onClick={() => sortBy(id)} className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 hover:bg-slate-800 focus-visible:outline-emerald-400 ${direction ? 'text-emerald-300' : ''}`}>
                        {label} <SortIcon size={16} aria-hidden="true" />
                    </button>
                </th>;
            })}
        </tr></thead><tbody className="block sm:table-row-group space-y-3 sm:space-y-0">{rows.map(({ entry, index, category, categoryName }) => <tr key={`${entry.entryIndex ?? index}-${bankEntryKey(entry)}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 p-3 rounded-xl border border-slate-700 bg-surface sm:table-row sm:p-0 sm:rounded-none sm:border-0 sm:border-t sm:border-slate-800">
            <td className={`col-start-1 row-start-2 min-w-0 text-xs text-slate-400 sm:text-sm sm:p-3 ${onDateChange ? 'col-span-2' : ''}`}>
                <MovementDate entry={entry} onSave={onDateChange && (date => onDateChange(index, date))} />
            </td>
            <td className="col-start-1 row-start-1 min-w-0 font-semibold sm:font-normal sm:p-3 break-words [overflow-wrap:anywhere]">{entry.title}</td>
            <td className="col-span-2 row-start-3 min-w-0 sm:p-3">{onCategoryChange ? <select aria-label={`Categoría del movimiento ${index + 1}`} className="w-full sm:w-48 min-w-0 min-h-[44px] bg-slate-900 border border-slate-700 rounded-lg p-2 text-base sm:text-sm focus:ring-2 focus:ring-emerald-400" value={category} onChange={event => onCategoryChange(index, event.target.value)}>
                {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select> : categoryName}</td>
            <td className="col-start-2 row-start-1 text-right font-bold sm:font-normal sm:p-3 whitespace-nowrap tabular-nums">{euro(entry.amount)}</td>
        </tr>)}</tbody></table>
    </div>;
}

function ImportedReport({ report, entries, month, categories, busy, onSelectMonth, onEntryChange, onRemove }) {
    const [expanded, setExpanded] = useState(false);
    const movementsId = `bank-report-${report.id}-movements`;
    const selectMonth = onSelectMonth && (date => {
        setExpanded(true);
        onSelectMonth(date);
    });

    return <div className="rounded-xl border border-slate-700 bg-surface p-3">
        <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
                <button type="button" aria-expanded={expanded} aria-controls={movementsId}
                    onClick={() => setExpanded(open => !open)}
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-slate-800 focus-visible:outline-emerald-400">
                    <ChevronDown size={18} aria-hidden="true" className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{report.fileName}</span>
                </button>
                <div className="mt-1 px-2 text-xs text-slate-400">
                    <ReportSummary entries={report.entries} selectedMonth={month} onSelectMonth={selectMonth} />
                </div>
            </div>
            <button type="button" disabled={busy} aria-label={`Eliminar informe ${report.fileName}`} onClick={() => onRemove(report)} className={`${buttonClass} shrink-0 text-rose-300`}><Trash2 size={18} /></button>
        </div>
        <div id={movementsId} hidden={!expanded}>
            {expanded && (
                <fieldset disabled={busy} aria-label={`Movimientos de ${report.fileName}`} className="mt-3 min-w-0">
                    <EntriesTable entries={entries} categories={categories}
                        onCategoryChange={(index, category) => onEntryChange(report, entries[index], { category })}
                        onDateChange={(index, date) => onEntryChange(report, entries[index], { date })} />
                </fieldset>
            )}
        </div>
    </div>;
}

export default function BankImports({ householdId, userId, categories, reports, loading, loadError, month, onSelectMonth }) {
    const [preview, setPreview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [allowOverlap, setAllowOverlap] = useState(false);
    const hasFileName = fileName => {
        const name = normalizeBankFileName(fileName);
        return reports.some(report => normalizeBankFileName(report.fileName) === name);
    };
    const nameConflict = preview && hasFileName(preview.fileName);
    const unavailable = !householdId || !userId;
    const visibleError = error || loadError || (unavailable ? 'Conecta un hogar para importar informes.' : nameConflict ? duplicateBankFileNameMessage : '');
    const overlap = preview ? countOverlappingEntries(preview.entries, reports) : 0;
    const monthlyReports = useMemo(() => reports.map(report => {
        const entries = [];
        report.entries.forEach((entry, entryIndex) => {
            if (entry.date.slice(0, 7) === month) entries.push({ ...entry, entryIndex });
        });
        entries.sort((a, b) => b.date.localeCompare(a.date));
        return { report, entries };
    }).filter(({ entries }) => entries.length > 0), [reports, month]);
    const monthlyExpenses = useMemo(() => monthlyReports.flatMap(({ entries }) => entries.filter(isBankExpense)), [monthlyReports]);
    const monthLabel = format(parseISO(month), 'MMMM yyyy', { locale: es });

    const changeEntry = async (report, entry, changes) => {
        if (busy) return false;
        setBusy(true); setError(''); setMessage('');
        try {
            await updateBankEntry(householdId, report.id, {
                index: entry.entryIndex, entryKey: bankEntryKey(entry), createdAt: report.createdAt,
            }, changes);
            const updatedMonth = changes.date?.slice(0, 7);
            setMessage(updatedMonth && updatedMonth !== month
                ? `Movimiento trasladado a ${format(parseISO(updatedMonth), 'MMMM yyyy', { locale: es })}`
                : 'Movimiento actualizado');
            return true;
        } catch (err) {
            setError(err.code === 'permission-denied' ? 'Firebase no permite editar movimientos de este informe.' : err.message || 'No se pudo actualizar el movimiento.');
            return false;
        }
        finally { setBusy(false); }
    };
    const readFile = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setError(''); setMessage(''); setPreview(null); setAllowOverlap(false); setBusy(true);
        try {
            if (!/\.xlsx$/i.test(file.name)) throw new Error('Selecciona un fichero .xlsx.');
            if (hasFileName(file.name)) throw new Error(duplicateBankFileNameMessage);
            if (file.size > 10 * 1024 * 1024) throw new Error('El fichero supera los 10 MB. Exporta un periodo más corto.');
            const { readSheet } = await import('read-excel-file/browser');
            const parsed = parseBankRows(await readSheet(file), categories);
            const id = await bankReportId(parsed.entries);
            if (reports.some(report => report.id === id)) throw new Error('Este informe ya está importado.');
            setPreview({ ...parsed, fileName: file.name });
        } catch (err) { setError(err.message || 'No se pudo leer el fichero.'); }
        finally { setBusy(false); }
    };
    const save = async () => {
        setBusy(true); setError('');
        try {
            await saveBankImport(householdId, userId, preview);
            setMessage('Informe importado'); setPreview(null);
        } catch (err) { setError(err.code === 'permission-denied' ? 'Firebase no permite guardar importaciones. Revisa las reglas de acceso.' : err.message); }
        finally { setBusy(false); }
    };
    const remove = async report => {
        if (!window.confirm(`¿Eliminar «${report.fileName}» y sus movimientos de todos los meses?`)) return;
        setBusy(true); setError(''); setMessage('');
        try { await removeBankImport(householdId, report.id); setMessage('Informe eliminado'); }
        catch { setError('No se pudo eliminar el informe. Vuelve a intentarlo.'); }
        finally { setBusy(false); }
    };

    return <section aria-label="Gastos de la cuenta común" className="min-w-0 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3"><h2 className="text-lg font-bold">Cuenta común</h2>
            <label className={`${buttonClass} flex items-center justify-center gap-2 focus-within:ring-2 focus-within:ring-emerald-400 ${busy || loading || loadError ? 'opacity-40' : 'cursor-pointer'}`}><Upload size={18} /> Importar BBVA
                <input aria-label="Importar informe BBVA" className="sr-only" type="file" accept=".xlsx" disabled={unavailable || busy || loading || !!loadError} onChange={readFile} />
            </label>
        </div>
        {visibleError && <p role="alert" className="app-alert-banner">{visibleError}</p>}
        {(busy || loading || message) && <p role="status" className="text-slate-400">{busy ? 'Procesando…' : loading ? 'Cargando…' : message}</p>}
        {preview && <div className="bg-surface p-3 sm:p-5 rounded-2xl border border-emerald-500/40 space-y-4">
            <div className="flex items-start justify-between gap-4"><div className="min-w-0"><h3 className="font-semibold break-all">{preview.fileName}</h3>
                <div className="text-sm text-slate-400 mt-2">
                    <ReportSummary entries={preview.entries} />
                    {preview.excluded > 0 && <p>Ingresos o importes cero excluidos ({preview.excluded})</p>}
                </div></div>
                <button aria-label="Cancelar importación" disabled={busy} onClick={() => setPreview(null)} className={`${buttonClass} shrink-0`}><X size={18} /></button></div>
            <fieldset disabled={busy} className="min-w-0"><EntriesTable entries={preview.entries} categories={categories} isPreview onCategoryChange={(index, category) => setPreview({ ...preview, entries: preview.entries.map((entry, i) => i === index ? { ...entry, category } : entry) })} /></fieldset>
            {overlap > 0 && <label className="flex items-start gap-3 text-amber-300 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-emerald-500" checked={allowOverlap} disabled={busy} onChange={event => setAllowOverlap(event.target.checked)} />{overlap} movimientos coinciden con otros informes. Incluirlos de nuevo.</label>}
            <button disabled={unavailable || busy || loading || !!loadError || nameConflict || (overlap > 0 && !allowOverlap)} onClick={save} className="app-action w-full sm:w-auto">Importar informe</button>
        </div>}
        <div className="flex justify-between gap-2 text-sm text-slate-300"><span><span className="capitalize">{monthLabel}</span> · {expenseCount(monthlyExpenses.length)}</span><strong className="whitespace-nowrap">{euro(total(monthlyExpenses))}</strong></div>
        {!loading && !loadError && !monthlyReports.length && <p className="text-sm text-slate-400">Sin movimientos este mes</p>}
        {monthlyReports.length > 0 && <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-400">Ficheros importados</h3>
            {monthlyReports.map(({ report, entries }) => (
                <ImportedReport key={`${report.id}-${report.createdAt}`} report={report} entries={entries} month={month} categories={categories}
                    busy={busy} onSelectMonth={onSelectMonth} onEntryChange={changeEntry} onRemove={remove} />
            ))}
        </div>}
    </section>;
}
