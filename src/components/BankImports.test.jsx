import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import BankImports from './BankImports';
import { bankEntryKey } from '../lib/bankImport';
import { readSheet } from 'read-excel-file/browser';
import { saveBankImport, removeBankImport, updateBankEntry } from '../lib/bankImportRepository';
vi.mock('read-excel-file/browser', () => ({ readSheet: vi.fn() }));
vi.mock('../lib/bankImportRepository', () => ({ saveBankImport: vi.fn(), removeBankImport: vi.fn(), updateBankEntry: vi.fn() }));
const categories = [{ id: 'other', name: 'Otro' }, { id: 'dining', name: 'Restaurantes' }];
const entry = { title: 'Café', amount: 8, category: 'dining', date: '2026-09-19' };
const props = { householdId: 'h1', userId: 'u1', reports: [], loading: false, loadError: '', categories, month: '2026-09' };
const upload = (fileName = 'test.xlsx') => fireEvent.change(screen.getByLabelText('Importar informe BBVA'), { target: { files: [new File(['test'], fileName)] } });

describe('Bank report review and removal', () => {
    it('expands reports independently and updates the original movement after filtering and sorting', async () => {
        const reports = [
            { id: 'report2', fileName: 'latest.xlsx', entries: [{ ...entry, title: 'Pan' }] },
            { id: 'report1', fileName: 'previous.xlsx', entries: [
                { ...entry, title: 'Compra de agosto', date: '2026-08-10' },
                { ...entry, title: 'Compra anterior', date: '2026-09-10', amount: 2 },
                entry
            ] }
        ];
        render(<BankImports {...props} reports={reports} />);
        const latest = screen.getByRole('button', { name: 'latest.xlsx' });
        const previous = screen.getByRole('button', { name: 'previous.xlsx' });
        expect(latest).toHaveAttribute('aria-expanded', 'false');
        expect(previous).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        expect(screen.getByText('18,00 €', { selector: 'strong' })).toBeInTheDocument();

        fireEvent.click(latest);
        expect(screen.getByText('Pan')).toBeInTheDocument();
        expect(screen.queryByText('Café')).not.toBeInTheDocument();
        fireEvent.click(previous);
        expect(screen.getByText('Pan')).toBeInTheDocument();
        expect(screen.getByText('Café')).toBeInTheDocument();
        expect(screen.queryByText('Compra de agosto')).not.toBeInTheDocument();

        const movements = within(screen.getByRole('group', { name: 'Movimientos de previous.xlsx' }));
        fireEvent.click(movements.getByRole('button', { name: 'Importe' }));
        expect(movements.getAllByRole('row')[1]).toHaveTextContent('Compra anterior');
        fireEvent.change(movements.getByLabelText('Categoría del movimiento 1'), { target: { value: 'cm_reimbursement' } });
        await waitFor(() => expect(updateBankEntry).toHaveBeenCalledWith('h1', 'report1', {
            index: 2, entryKey: bankEntryKey(entry), createdAt: undefined,
        }, { category: 'cm_reimbursement' }));
        expect(await screen.findByText('Movimiento actualizado')).toBeInTheDocument();
        expect(saveBankImport).not.toHaveBeenCalled();

        fireEvent.click(previous);
        expect(previous).toHaveAttribute('aria-expanded', 'false');
        expect(latest).toHaveAttribute('aria-expanded', 'true');
        expect(screen.queryByText('Café')).not.toBeInTheDocument();
        expect(screen.getByText('Pan')).toBeInTheDocument();
    });
    beforeEach(() => {
        vi.resetAllMocks();
        readSheet.mockResolvedValue([['Fecha', 'Categoría', 'Subcategoría', 'Importe', 'Concepto'], ['19/09/2026', 'Ocio', 'Bares y restaurantes', '-8,00', 'Café'], ['19/09/2026', 'Ingresos', '', '100,00', 'Ingreso']]);
        saveBankImport.mockResolvedValue('id');
        removeBankImport.mockResolvedValue(undefined);
    });
    it('only offers the household Otros when an imported movement uses a deleted category', () => {
        const reports = [{ id: 'report1', fileName: 'previous.xlsx', entries: [{ ...entry, category: 'deleted' }] }];
        render(<BankImports {...props} reports={reports} categories={[...categories, { id: 'custom_otros', name: 'Otros' }]} />);
        fireEvent.click(screen.getByRole('button', { name: 'previous.xlsx' }));
        const select = screen.getByLabelText('Categoría del movimiento 1');
        expect(select).toHaveValue('custom_otros');
        expect(within(select).queryByRole('option', { name: 'Otro' })).not.toBeInTheDocument();
        expect(within(select).getByRole('option', { name: 'Otros' })).toBeInTheDocument();
    });
    it('sorts the preview by displayed category and numeric amount and saves edits to the right row', async () => {
        readSheet.mockResolvedValue([
            ['Fecha', 'Categoría', 'Subcategoría', 'Importe', 'Concepto'],
            ['19/09/2026', 'Transferencias', '', '-100,00', 'Bizum enviado'],
            ['19/09/2026', 'Cajeros', '', '-20,00', 'Ret. efectivo a debito con tarj. en cajero. aut.'],
            ['19/09/2026', 'Ocio', 'Bares y restaurantes', '-8,00', 'Café'],
        ]);
        render(<BankImports {...props} />);
        upload();
        const table = within(await screen.findByRole('table'));
        const categoryHeader = table.getByRole('columnheader', { name: 'Categoría' });
        const amountHeader = table.getByRole('columnheader', { name: 'Importe' });
        const concepts = () => table.getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[1].textContent);
        const withdrawal = 'Ret. efectivo a debito con tarj. en cajero. aut.';
        expect(table.getByLabelText('Categoría del movimiento 1')).toHaveDisplayValue('Bizum');
        expect(table.getByLabelText('Categoría del movimiento 2')).toHaveDisplayValue('Dinero efectivo');

        fireEvent.click(within(categoryHeader).getByRole('button'));
        expect(categoryHeader).toHaveAttribute('aria-sort', 'ascending');
        expect(concepts()).toEqual(['Bizum enviado', withdrawal, 'Café']);
        fireEvent.click(within(categoryHeader).getByRole('button'));
        expect(categoryHeader).toHaveAttribute('aria-sort', 'descending');
        expect(concepts()).toEqual(['Café', withdrawal, 'Bizum enviado']);

        fireEvent.click(within(amountHeader).getByRole('button'));
        expect(amountHeader).toHaveAttribute('aria-sort', 'ascending');
        expect(categoryHeader).not.toHaveAttribute('aria-sort');
        expect(concepts()).toEqual(['Café', withdrawal, 'Bizum enviado']);
        fireEvent.click(within(amountHeader).getByRole('button'));
        expect(amountHeader).toHaveAttribute('aria-sort', 'descending');
        expect(concepts()).toEqual(['Bizum enviado', withdrawal, 'Café']);

        fireEvent.click(within(amountHeader).getByRole('button'));
        fireEvent.change(within(table.getAllByRole('row')[1]).getByRole('combobox'), { target: { value: 'other' } });
        fireEvent.click(screen.getByRole('button', { name: 'Importar informe' }));
        await screen.findByText('Informe importado');
        expect(saveBankImport.mock.calls[0][2].entries.map(({ title, category }) => [title, category])).toEqual([
            ['Bizum enviado', 'bbva_bizum'], [withdrawal, 'bbva_cash'], ['Café', 'other'],
        ]);
    });
    it('discards an open date editor when the report is replaced', () => {
        const report = { id: 'report1', fileName: 'previous.xlsx', entries: [entry], createdAt: '2026-09-20T12:00:00Z' };
        const { rerender } = render(<BankImports {...props} reports={[report]} />);
        fireEvent.click(screen.getByRole('button', { name: report.fileName }));
        fireEvent.click(screen.getByRole('button', { name: 'Editar fecha de Café' }));
        fireEvent.change(screen.getByLabelText('Fecha de Café'), { target: { value: '2026-10-01' } });
        expect(screen.getByRole('button', { name: 'Guardar fecha' })).toBeEnabled();
        rerender(<BankImports {...props} reports={[{ ...report, createdAt: '2026-09-21T12:00:00Z' }]} />);
        fireEvent.click(screen.getByRole('button', { name: report.fileName }));
        expect(screen.getByRole('button', { name: 'Editar fecha de Café' })).toHaveTextContent('19/09/2026');
        expect(screen.queryByRole('button', { name: 'Guardar fecha' })).not.toBeInTheDocument();
    });
    it('distinguishes the full report from the selected month and excludes reimbursements from both expense summaries', () => {
        const reports = [{ id: 'report1', fileName: 'previous.xlsx', entries: [
            { ...entry, title: 'Compra de octubre', date: '2026-10-01', amount: 12.5 },
            entry,
            { ...entry, title: 'Reembolso', date: '2026-10-02', amount: 20, category: 'cm_reimbursement' }
        ] }];
        const { rerender } = render(<BankImports {...props} reports={reports} month="2026-10" />);

        expect(screen.getByText('Total del fichero · 2 gastos · 20,50 €')).toBeInTheDocument();
        expect(screen.getByText('19/09/2026 – 02/10/2026')).toBeInTheDocument();
        expect(screen.getByText('octubre 2026').parentElement).toHaveTextContent('octubre 2026 · 1 gasto');
        expect(screen.getByText('12,50 €', { selector: 'strong' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'previous.xlsx' }));
        expect(screen.getByText('Reembolso')).toBeInTheDocument();
        expect(screen.queryByText('Café')).not.toBeInTheDocument();

        rerender(<BankImports {...props} reports={reports} />);

        expect(screen.getByText('Total del fichero · 2 gastos · 20,50 €')).toBeInTheDocument();
        expect(screen.getByText('septiembre 2026').parentElement).toHaveTextContent('septiembre 2026 · 1 gasto');
        expect(screen.getByText('8,00 €', { selector: 'strong' })).toBeInTheDocument();
        expect(screen.getByText('Café')).toBeInTheDocument();

        const november = { id: 'report2', fileName: 'noviembre.xlsx', entries: [
            { ...entry, title: 'Devolución', date: '2026-11-02', category: 'cm_reimbursement' },
        ] };
        rerender(<BankImports {...props} reports={[...reports, november]} month="2026-11" />);
        expect(screen.queryByRole('button', { name: 'previous.xlsx' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'noviembre.xlsx' }));
        expect(screen.getByText('Devolución')).toBeInTheDocument();
        expect(screen.getByText('0,00 €', { selector: 'strong' })).toBeInTheDocument();
    });
    it('requires review before saving and retains the preview when saving fails', async () => {
        saveBankImport.mockRejectedValueOnce(new Error('Sin conexión'));
        render(<BankImports {...props} />); upload();
        const save = await screen.findByRole('button', { name: 'Importar informe' });
        expect(saveBankImport).not.toHaveBeenCalled();
        expect(screen.getByText('Ingresos o importes cero excluidos (1)')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Categoría del movimiento 1'), { target: { value: 'other' } });
        fireEvent.click(save);
        expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
        expect(screen.getByText('Café')).toBeInTheDocument();
        fireEvent.click(save);
        await screen.findByText('Informe importado');
        expect(saveBankImport.mock.calls[1][2].entries[0]).toMatchObject({ category: 'other', amount: 8 });
    });
    it('rejects a repeated filename before reading the XLSX', async () => {
        const saved = { id: 'previous', fileName: 'Test.xlsx', entries: [{ ...entry, title: 'Compra distinta' }] };
        render(<BankImports {...props} reports={[saved]} month="2026-11" />);
        expect(screen.queryByRole('button', { name: saved.fileName })).not.toBeInTheDocument();
        upload('TEST.xlsx');

        expect(await screen.findByRole('alert')).toHaveTextContent('con ese nombre');
        expect(readSheet).not.toHaveBeenCalled();
        expect(saveBankImport).not.toHaveBeenCalled();
    });
    it('disables saving if the filename is imported by another tab after previewing', async () => {
        const { rerender } = render(<BankImports {...props} />);
        upload();
        const save = await screen.findByRole('button', { name: 'Importar informe' });
        expect(save).toBeEnabled();
        rerender(<BankImports {...props} reports={[{ id: 'new-report', fileName: 'test.xlsx', entries: [{ ...entry, title: 'Compra distinta' }] }]} />);
        expect(save).toBeDisabled();
        expect(screen.getByRole('alert')).toHaveTextContent('con ese nombre');
    });
    it('requires explicit acceptance of overlapping charges', async () => {
        render(<BankImports {...props} reports={[{ id: 'different', fileName: 'previous.xlsx', entries: [entry] }]} month="2026-11" />); upload();
        const save = await screen.findByRole('button', { name: 'Importar informe' });
        expect(save).toBeDisabled();
        fireEvent.click(screen.getByRole('checkbox'));
        expect(save).toBeEnabled();
    });
    it('deletes a whole report only after confirmation and surfaces a failed deletion', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        removeBankImport.mockRejectedValueOnce(new Error('offline'));
        render(<BankImports {...props} reports={[{ id: 'report1', fileName: 'previous.xlsx', entries: [entry] }]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar informe previous.xlsx' }));
        expect(removeBankImport).not.toHaveBeenCalled();
        confirm.mockReturnValue(true);
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar informe previous.xlsx' }));
        await waitFor(() => expect(removeBankImport).toHaveBeenCalledWith('h1', 'report1'));
        expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo eliminar');
        confirm.mockRestore();
    });
});
