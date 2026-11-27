export function normalizeMark(value, max) {
    const text = String(value ?? '').trim();
    if (!text) return null;
    if (/^(A|AB|ABSENT)$/i.test(text)) return 'AB';
    if (/^(EX|EXEMPT)$/i.test(text)) return 'EX';
    if (
        !/^\d+(\.\d+)?$/.test(text) ||
        !Number.isFinite(Number(text)) ||
        Number(text) > max
    )
        throw Error(
            `Enter 0–${max}, AB (absent), EX (exempt), or leave blank.`,
        );
    return Number(text);
}
export function calculateRow(row, papers, rules) {
    let total = 0,
        maximum = 0,
        complete = papers.length > 0,
        failed = false;
    for (const p of papers) {
        const value = row[`mark${p.index}`];
        if (value == null || value === '') complete = false;
        if (value === 'EX') continue;
        maximum += Number(p.max);
        total += value === 'AB' ? 0 : Number(value) || 0;
        if (value === 'AB' || Number(value) < Number(p.pass)) failed = true;
    }
    const percentage = maximum ? Math.round((total / maximum) * 1000) / 10 : 0;
    const rule = rules.find(
        (r) =>
            percentage >= Number(r.min ?? r.Min) &&
            percentage <= Number(r.max ?? r.Max),
    );
    return {
        total: Math.round(total * 100) / 100,
        total_max: maximum,
        percentage,
        grade: complete && maximum ? (rule?.grade ?? rule?.Grade ?? '—') : '—',
        result: complete
            ? maximum
                ? failed
                    ? 'Fail'
                    : 'Pass'
                : 'Exempt'
            : 'Incomplete',
        _complete: complete,
    };
}
export function marksOf(row, papers) {
    return Object.fromEntries(
        papers.map((p) => [`mark${p.index}`, row[`mark${p.index}`] ?? null]),
    );
}
export function importPreview(matrix, rows, papers) {
    if (!matrix.length) throw Error('The file is empty.');
    const headers = matrix[0].map((v) => String(v ?? '').trim());
    const idColumn = headers.findIndex((h) =>
        /^(student id|id|admission number|roll number)$/i.test(h),
    );
    if (idColumn < 0) throw Error('Include a Student ID column.');
    const mapping = headers.map((h) =>
        papers.find((p) => p.name.trim().toLowerCase() === h.toLowerCase()),
    );
    for (const p of papers)
        if (mapping.filter((v) => v?.index === p.index).length > 1)
            throw Error(`Duplicate subject column: ${p.name}`);
    if (!mapping.some(Boolean))
        throw Error('No subject headers match this marksheet.');
    const seen = new Set(),
        changes = [],
        errors = [];
    headers.forEach((h, i) => {
        if (
            h &&
            !mapping[i] &&
            !/^(student id|id|admission number|roll number|student name|name|total|percentage|%|overall grade|grade|result|course|section|exam|academic year)$/i.test(
                h,
            )
        )
            errors.push(`Unknown subject column: ${h}`);
    });
    matrix.slice(1).forEach((cells, offset) => {
        if (cells.every((v) => v == null || v === '')) return;
        const id = String(cells[idColumn] ?? '').trim();
        const row = rows.find((r) => String(r.stud_id) === id);
        if (!row || seen.has(id)) {
            errors.push(
                `Row ${offset + 2}: ${!row ? 'Unknown student' : 'Duplicate student'} ${id}`,
            );
            return;
        }
        seen.add(id);
        mapping.forEach((paper, column) => {
            if (!paper) return;
            try {
                changes.push({
                    id: row.id,
                    field: `mark${paper.index}`,
                    value: normalizeMark(cells[column], paper.max),
                });
            } catch (e) {
                errors.push(`Row ${offset + 2}, ${paper.name}: ${e.message}`);
            }
        });
    });
    return { changes, errors, students: seen.size };
}
