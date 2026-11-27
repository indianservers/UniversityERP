const required = ['university_number', 'university_subject_code', 'source_reference'];
const optional = ['result_status', 'revision_reason', 'official_grade', 'official_passed', 'official_points', 'official_percent'];
const componentHeader = /^marks\.([A-Za-z0-9_-]{1,24})$/i;
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const officialDecimal = /^\+?(?:\d+(?:\.\d{0,2}0*)?|\.\d{1,2}0*)$/;

function text(value) {
    return String(value ?? '').trim();
}

function rowPayload(cells, headers) {
    const values = Object.fromEntries([...headers].map(([column, name]) => {
        const cell = cells.get(column);
        if (cell?.f != null || cell?.F != null || cell?.t === 'e') {
            throw new Error(`Replace the formula or Excel error in ${name} with a value.`);
        }
        const identifier = name === 'university_number' || name === 'university_subject_code';
        return [name, text(identifier ? cell?.w ?? cell?.v : cell?.v)];
    }));
    for (const [name, max] of [['university_number', 60], ['university_subject_code', 45], ['source_reference', 120]]) {
        if (!values[name] || values[name].length > max) throw new Error(`Enter ${name} using 1–${max} characters.`);
    }
    const result_status = values.result_status?.toLowerCase() || 'graded';
    if (!['graded', 'absent'].includes(result_status)) throw new Error('Result status must be graded or absent.');
    const marks = Object.create(null);
    for (const [name, value] of Object.entries(values)) {
        const match = componentHeader.exec(name);
        if (!match || !value) continue;
        if (!decimal.test(value) || !Number.isFinite(Number(value))) throw new Error(`Enter a numeric mark in ${name}.`);
        marks[match[1]] = value;
    }
    if (Object.keys(marks).length > 20) throw new Error('Enter at most 20 component marks per row.');
    const revision_reason = values.revision_reason || '';
    if (revision_reason.length > 255) throw new Error('Revision reason must be 255 characters or fewer.');
    const row = { university_number: values.university_number, university_subject_code: values.university_subject_code,
        source_reference: values.source_reference, result_status, revision_reason, marks };
    if (['official_grade', 'official_passed', 'official_points', 'official_percent'].some(name => values[name])) {
        const passed = { true: true, false: false, yes: true, no: false, 1: true, 0: false }[values.official_passed?.toLowerCase()];
        if (!values.official_grade || values.official_grade.length > 12 || typeof passed !== 'boolean'
            || !decimal.test(values.official_points) || !decimal.test(values.official_percent)) {
            throw new Error('Provide all official grade fields, including a pass value of yes or no and numeric points and percent.');
        }
        for (const value of [values.official_points, values.official_percent]) {
            if (!officialDecimal.test(value) || Number(value) > 100) {
                throw new Error('Official points and percent must be between 0 and 100 with at most two decimal places.');
            }
        }
        row.official_grade = { grade: values.official_grade, passed, points: values.official_points, percent: values.official_percent };
    }
    return row;
}

export async function readUniversityMarksWorkbook(file) {
    if (!file || !/\.xlsx$/i.test(file.name) || file.size > 4 * 1024 * 1024) {
        throw new Error('Choose an Excel .xlsx file of 4 MB or smaller.');
    }
    const { read, utils } = await import('xlsx');
    let book;
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error();
        book = read(bytes, { cellFormula: true });
    } catch {
        throw new Error('Excel could not read this workbook. Save it as an .xlsx file and try again.');
    }
    const sheetName = book.SheetNames.includes('Marks') ? 'Marks' : book.SheetNames[0];
    const sheet = book.Sheets[sheetName];
    if (!sheet) throw new Error('The workbook has no worksheet to import.');
    const records = new Map();
    for (const [address, cell] of Object.entries(sheet)) {
        if (address.startsWith('!') || (!text(cell.v) && cell.f == null && cell.F == null && cell.t !== 'e')) continue;
        const { r, c } = utils.decode_cell(address);
        if (!records.has(r)) records.set(r, new Map());
        records.get(r).set(c, cell);
        if (records.size > 251) throw new Error('Import at most 250 data rows per workbook.');
    }
    const headers = new Map();
    const used = new Set();
    for (const [column, cell] of records.get(0) || []) {
        const value = text(cell.v);
        const mark = componentHeader.exec(value);
        const name = mark ? `marks.${mark[1]}` : value.toLowerCase();
        if (cell.f != null || (!mark && !required.includes(name) && !optional.includes(name)) || used.has(name)) {
            throw new Error(`Check worksheet row 1. Unrecognized or duplicate column: ${value || utils.encode_col(column)}.`);
        }
        headers.set(column, name);
        used.add(name);
    }
    if (required.some(name => !used.has(name))) throw new Error(`Worksheet row 1 needs ${required.join(', ')}.`);
    records.delete(0);
    if (!records.size || records.size > 250) throw new Error('Import between 1 and 250 data rows.');
    const entries = [];
    const errors = [];
    for (const [index, cells] of [...records].sort(([a], [b]) => a - b)) {
        try {
            if ([...cells.keys()].some(column => !headers.has(column))) throw new Error('A value appears in a column without a header.');
            entries.push({ row: index + 1, payload: rowPayload(cells, headers) });
        } catch (error) {
            errors.push({ row: index + 1, message: error.message });
        }
    }
    return { sheetName, total: records.size, entries, errors };
}

export async function downloadUniversityMarksTemplate(components) {
    const { utils, writeFile } = await import('xlsx');
    const workbook = utils.book_new();
    const headers = [...required, ...components.map(code => `marks.${code}`), ...optional];
    const sheet = utils.aoa_to_sheet([headers]);
    sheet['!cols'] = headers.map(name => ({ wch: Math.max(name.length + 2, 16) }));
    utils.book_append_sheet(workbook, sheet, 'Marks');
    writeFile(workbook, 'university-marks-template.xlsx');
}
