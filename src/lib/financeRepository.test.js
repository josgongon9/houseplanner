import { expect, it, vi } from 'vitest';
import { setDoc } from './firebase';
import { financeRepository } from './financeRepository';

vi.mock('./firebase', () => ({ db: {}, doc: (_, ...parts) => parts.join('/'), setDoc: vi.fn() }));

it('replaces only the balance for the same user and date', async () => {
    const records = new Map();
    setDoc.mockImplementation((path, data) => records.set(path, data));
    await financeRepository.saveBalance('u1', '2026-10-19', 100);
    await financeRepository.saveBalance('u2', '2026-10-19', 70);
    await financeRepository.saveBalance('u1', '2026-10-20', 300);
    await financeRepository.saveBalance('u1', '2026-10-19', 120.45);

    expect(records.size).toBe(3);
    expect(records.get('users/u1/investments/balance-2026-10-19')).toMatchObject({
        type: 'balance', date: '2026-10-19', amount: 120.45,
    });
    expect(records.get('users/u2/investments/balance-2026-10-19').amount).toBe(70);
    expect(records.get('users/u1/investments/balance-2026-10-20').amount).toBe(300);
});
