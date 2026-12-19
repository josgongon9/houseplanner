import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import Admin from './Admin';

vi.mock('../context/StoreContext', () => ({
    useStore: () => ({ user: { uid: 'admin' }, userRole: 'admin' }),
}));
vi.mock('../lib/firebase', () => ({}));

it('keeps household actions outside a long user list and clears the choice when cancelled', () => {
    const preview = {
        households: [{ id: 'home', name: 'Casa', members: ['admin'] }],
        users: [
            { id: 'admin', displayName: 'Alex', householdId: 'home' },
            ...Array.from({ length: 30 }, (_, i) => ({ id: String(i), displayName: `Persona ${i + 1}` })),
        ],
    };
    render(<MemoryRouter><Admin preview={preview} /></MemoryRouter>);
    const views = screen.getByRole('group', { name: 'Vistas de administración' });
    fireEvent.click(within(views).getByRole('button', { name: 'Hogares' }));
    const open = screen.getByRole('button', { name: /\+ añadir/i });
    fireEvent.click(open);
    const modal = screen.getByRole('dialog', { name: 'Añadir usuario a hogar' });
    const dialog = within(modal);
    const list = dialog.getByRole('group', { name: 'Añadir usuario a hogar' });
    const choices = within(list).getAllByRole('button');
    expect(choices).toHaveLength(30);
    const actions = within(modal.querySelector('footer'));
    const add = actions.getByRole('button', { name: 'Añadir' });
    expect(list).not.toContainElement(add);
    expect(add).toBeDisabled();
    expect(choices.at(-1)).toHaveAccessibleName('Persona 30');
    fireEvent.click(choices.at(-1));
    expect(add).toBeEnabled();
    fireEvent.click(actions.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(open);
    const reopened = screen.getByRole('dialog', { name: 'Añadir usuario a hogar' });
    expect(within(reopened.querySelector('footer')).getByRole('button', { name: 'Añadir' })).toBeDisabled();
});
