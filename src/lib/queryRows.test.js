import { expect, it, vi } from 'vitest';
import { queryRows } from './queryRows';

const record = (id, value = id) => ({ id, data: vi.fn(() => ({ value })) });

it('applies ordered changes without reading unchanged documents or mutating previous rows', () => {
    const publish = vi.fn();
    const receive = queryRows(publish);
    const docs = Array.from({ length: 10 }, (_, i) => record(String(i)));
    receive({ docs });
    const before = publish.mock.calls[0][0];
    receive({ docChanges: () => [
        { doc: record('2', 'new date'), oldIndex: 2, newIndex: 0 },
        { doc: docs[1], oldIndex: 2, newIndex: -1 },
        { doc: record('new'), oldIndex: -1, newIndex: 1 },
        { doc: record('3', 'edited'), oldIndex: 3, newIndex: 3 },
    ] });
    const after = publish.mock.calls[1][0];
    expect(after.map(row => row.value)).toEqual(['new date', 'new', '0', 'edited', '4', '5', '6', '7', '8', '9']);
    expect(before.map(row => row.id)).toEqual(docs.map(doc => doc.id));
    expect(after[2]).toBe(before[0]);
    docs.forEach(doc => expect(doc.data).toHaveBeenCalledOnce());
    receive({ docChanges: () => [] });
    expect(publish).toHaveBeenCalledTimes(2);
});

it('rebuilds the ordered result for bulk updates and resets after an empty snapshot', () => {
    const publish = vi.fn();
    const receive = queryRows(publish);
    receive({ docs: [record('a'), record('b')] });
    receive({ docs: [], docChanges: () => [
        { doc: record('a'), oldIndex: 0, newIndex: -1 },
        { doc: record('b'), oldIndex: 0, newIndex: -1 },
    ] });
    expect(publish).toHaveBeenLastCalledWith([]);
    receive({ docs: [record('c')] });
    expect(publish).toHaveBeenLastCalledWith([{ id: 'c', value: 'c' }]);
});
