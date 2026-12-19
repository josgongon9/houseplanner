const readRow = doc => ({ ...doc.data(), id: doc.id });

// Each Firestore subscription owns its previous result, in the query's original order.
export function queryRows(onRows, read = readRow) {
    let rows;
    return snapshot => {
        const changes = rows?.length ? snapshot.docChanges() : null;
        if (!changes || changes.length > rows.length / 2) {
            // Rebuilding is cheaper than repeatedly shifting the array for large batches.
            rows = snapshot.docs.map(read);
        } else {
            if (!changes.length) return;
            const next = rows.slice();
            // Indices apply sequentially, including moves when a sort field changes.
            for (const { doc, oldIndex, newIndex } of changes) {
                if (oldIndex === newIndex) {
                    next[newIndex] = read(doc);
                } else {
                    if (oldIndex !== -1) next.splice(oldIndex, 1);
                    if (newIndex !== -1) next.splice(newIndex, 0, read(doc));
                }
            }
            rows = next;
        }
        onRows(rows);
    };
}
