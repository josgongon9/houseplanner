import React from 'react';
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Link, Routes, Route, useLocation } from 'react-router-dom';
import PaletteBar from './PaletteBar';

function Demo() {
    const { search } = useLocation();
    return <><PaletteBar /><Link to={'/meals' + search}>Comidas</Link></>;
}

function openDemo(query = '') {
    return render(
        <MemoryRouter initialEntries={['/?demo=1' + query]}>
            <Routes>
                <Route path="/" element={<Demo />} />
                <Route path="/meals" element={<Demo />} />
            </Routes>
        </MemoryRouter>
    );
}

const press = name => fireEvent.click(screen.getByRole('button', { name }));
const root = document.documentElement;

describe('PaletteBar', () => {
    it('keeps the mode on palette and page changes, and clears preview styles on exit', () => {
        const { unmount } = openDemo();
        expect(root.dataset.palette).toBe('material');
        expect(root.dataset.mode).toBe('claro');
        press('Oscuro');
        press('Oliva');
        fireEvent.click(screen.getByRole('link', { name: 'Comidas' }));
        expect(root.dataset.section).toBe('/meals');
        expect(root.dataset.palette).toBe('oliva');
        expect(root.dataset.mode).toBe('oscuro');
        press('Material');
        expect(root.dataset.mode).toBe('oscuro');
        press('Claro');
        expect(root.dataset.mode).toBe('claro');
        expect(screen.getByRole('link', { name: 'Salir de la demo' })).toHaveAttribute('href', '/meals');
        unmount();
        expect(root).not.toHaveAttribute('data-mode');
        expect(root).not.toHaveAttribute('data-section');
        expect(root).not.toHaveAttribute('data-palette');
    });

    it('preserves the original dark palette for old demo links', () => {
        openDemo('&paleta=original');
        expect(root).not.toHaveAttribute('data-palette');
        expect(screen.getByRole('button', { name: 'Oscuro' })).toHaveAttribute('aria-pressed', 'true');
        press('Claro');
        expect(root.dataset.palette).toBe('original');
        press('Oscuro');
        expect(root).not.toHaveAttribute('data-mode');
    });
});
