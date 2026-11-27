// Three-way merge: untouched local cells follow the server; conflicting edits need a choice.
export function compareMarks(rows, serverRows, baseline, papers) {
    const server = new Map(serverRows.map(row => [String(row.id), row]));
    const changes = [], conflicts = [];
    for (const row of rows) {
        const remote = server.get(String(row.id));
        const base = JSON.parse(baseline.get(row.id) || '{}');
        for (const paper of papers) {
            const field = `mark${paper.index}`, local = row[field] ?? null;
            if (Object.is(local, base[field] ?? null)) continue;
            if (!remote) throw Error(`${row.name}: student is no longer in this marksheet.`);
            const saved = remote[field] ?? null;
            const change = { id: remote.id, field, value: local, saved, before: base[field] ?? null, student: row.name, subject: paper.name };
            if (Object.is(saved, local)) continue;
            (Object.is(saved, base[field] ?? null) ? changes : conflicts).push(change);
        }
    }
    return { changes, conflicts };
}

export function entryChecklist(rows, papers, rules, errors, dirty) {
    return [
        { label: 'Students loaded', count: rows.length ? 0 : 1 },
        { label: 'Subjects configured', count: papers.length ? 0 : 1 },
        { label: 'Missing marks', count: rows.reduce((n,row) => n + papers.filter(p => row[`mark${p.index}`] == null || row[`mark${p.index}`] === '').length, 0) },
        { label: 'Invalid entries', count: errors },
        { label: 'Unsaved students', count: dirty },
        { label: 'Grade rules configured', count: rules.length ? 0 : 1 },
        { label: 'Completed students without a grade', count: rows.filter(row => row._complete && row.result !== 'Exempt' && (!row.grade || row.grade === '—')).length },
    ];
}
