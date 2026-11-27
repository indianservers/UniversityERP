import { apiClient, getSessionUserCached } from './common/common.js';
import { initMarksWorkspace } from './marks-workspace.mjs';
import {
    normalizeMark,
    calculateRow,
    marksOf,
    importPreview,
} from './marks-entry-domain.js';

const $ = (id) => document.getElementById(id);
const escape = (value) =>
    String(value ?? '').replace(
        /[&<>"']/g,
        (c) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            })[c],
    );
const state = {
    rows: [],
    papers: [],
    rules: [],
    baseline: new Map(),
    errors: new Map(),
    selected: new Set(),
    undo: [],
    redo: [],
    workflow: { status: 'draft', revision: 0 },
    canApprove: false,
    year: '',
    context: null,
    busy: false,
    loading: false,
    auto: false,
    timer: null,
    query: '',
    filter: 'all',
};
let gridApi;
let workspace;
const context = () => ({
    course: $('mm-course').value,
    section: $('mm-section').value,
    exam: $('mm-exam').value,
    academic_year: state.year,
});
const query = (ctx) => new URLSearchParams(ctx).toString();
const dirtyRows = () =>
    state.rows.filter(
        (row) =>
            JSON.stringify(marksOf(row, state.papers)) !==
            state.baseline.get(row.id),
    );
const editable = () =>
    !state.busy && !state.loading && state.workflow.status === 'draft';
function toast(message, error = false) {
    const el = $('toast');
    el.textContent = message;
    el.classList.remove('hidden');
    el.style.background = error ? '#b91c1c' : '#087c35';
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.classList.remove('show'); el.classList.add('hidden'); }, 5000);
}
function options(el, items, placeholder) {
    el.replaceChildren(new Option(placeholder, ''));
    items.forEach((item) => el.add(new Option(item, item)));
}
function confirmDiscard() {
    if (!dirtyRows().length && !state.errors.size) return true;
    if (!window.confirm('Discard unsaved marks and invalid entries?')) return false;
    workspace?.discardDraft();
    return true;
}
function errorKey(id, field) {
    return `${id}:${field}`;
}
function scheduleSave() {
    workspace?.scheduleDraft();
    clearTimeout(state.timer);
    if (state.auto && editable() && !state.errors.size)
        state.timer = setTimeout(() => saveMarks(true), 1500);
}
function recalculate(row) {
    Object.assign(row, calculateRow(row, state.papers, state.rules));
}
function matches(row) {
    const search = `${row.name} ${row.stud_id} ${row.admn_no || ''}`
        .toLowerCase()
        .includes(state.query.toLowerCase());
    const errors = [...state.errors.keys()].some((k) =>
        k.startsWith(`${row.id}:`),
    );
    const dirty =
        JSON.stringify(marksOf(row, state.papers)) !==
        state.baseline.get(row.id);
    return (
        search &&
        {
            all: true,
            completed: row._complete,
            incomplete: !row._complete,
            failed: row.result === 'Fail',
            absent: state.papers.some((p) => row[`mark${p.index}`] === 'AB'),
            invalid: errors,
            edited: dirty,
            selected: state.selected.has(row.id),
        }[state.filter]
    );
}
function refresh({ cells = true } = {}) {
    state.rows.forEach(recalculate);
    if (cells) gridApi?.refreshCells({ force: true });
    gridApi?.onFilterChanged();
    const complete = state.rows.filter((r) => r._complete).length;
    const pending = state.rows.filter(
        (r) =>
            !r._complete ||
            [...state.errors.keys()].some((k) => k.startsWith(`${r.id}:`)),
    ).length;
    const percent = state.rows.length
        ? Math.round((complete / state.rows.length) * 100)
        : 0;
    Object.entries({
        'mm-students': state.rows.length,
        'mm-subjects': state.papers.length,
        'mm-completed': complete,
        'mm-pending': pending,
    }).forEach(([id, v]) => ($(id).textContent = v));
    $('mm-entry-label').textContent =
        `${percent}% (${complete} of ${state.rows.length} students)`;
    $('mm-entry-progress').value = percent;
    $('mm-dirty').textContent = state.busy
        ? 'Saving…'
        : state.errors.size
          ? `${state.errors.size} invalid entries`
          : dirtyRows().length
            ? `${dirtyRows().length} students with unsaved changes`
            : 'All changes saved';
    $('mm-review-state').textContent =
        state.workflow.status[0].toUpperCase() + state.workflow.status.slice(1);
    $('mm-selection-count').textContent = `${state.selected.size} selected`;
    $('mm-undo').disabled = !state.undo.length || !editable();
    $('mm-redo').disabled = !state.redo.length || !editable();
    $('mm-save').disabled =
        !editable() || !dirtyRows().length || !!state.errors.size;
    $('mm-mobile-count').textContent =
        `${state.rows.filter(matches).length} students`;
    renderMobile();
    workspace?.refresh();
}
function applyChanges(changes, record = true) {
    if (!editable())
        return toast('Return this marksheet to draft before editing.', true);
    const batch = [];
    for (const change of changes) {
        const row = state.rows.find((r) => r.id === change.id);
        if (!row) continue;
        const oldValue = row[change.field] ?? null;
        state.errors.delete(errorKey(row.id, change.field));
        if (Object.is(oldValue, change.value)) continue;
        row[change.field] = change.value;
        batch.push({ ...change, oldValue });
    }
    if (record && batch.length) {
        state.undo.push(batch);
        if (state.undo.length > 100) state.undo.shift();
        state.redo = [];
    }
    refresh();
    scheduleSave();
}
function undo() {
    if (!editable()) return;
    const changes = state.undo.pop();
    if (!changes) return;
    applyChanges(
        changes.map((c) => ({ ...c, value: c.oldValue })),
        false,
    );
    state.redo.push(changes);
    refresh();
}
function redo() {
    if (!editable()) return;
    const changes = state.redo.pop();
    if (!changes) return;
    applyChanges(changes, false);
    state.undo.push(changes);
    refresh();
}
function inputFor(row, paper) {
    const input = document.createElement('input');
    const field = `mark${paper.index}`,
        key = errorKey(row.id, field);
    input.className = 'mm-score';
    input.type = 'text';
    input.inputMode = 'decimal';
    input.value = state.errors.get(key)?.raw ?? row[field] ?? '';
    input.dataset.row = row.id;
    input.dataset.field = field;
    input.setAttribute(
        'aria-label',
        `${row.name}, ${paper.name}, maximum ${paper.max}, pass ${paper.pass}`,
    );
    input.title = `0–${paper.max} · Pass ${paper.pass} · AB absent · EX exempt`;
    input.setAttribute('aria-describedby', 'mm-input-error');
    input.disabled = !editable();
    if (state.errors.has(key)) {
        input.setAttribute('aria-invalid', 'true');
        input.title = state.errors.get(key).message;
    }
    const saved = JSON.parse(state.baseline.get(row.id) || '{}')[field];
    if (!Object.is(saved, row[field] ?? null)) input.classList.add('mm-edited');
    if (row[field] == null) input.classList.add('mm-empty');
    input.addEventListener('focus', () => {
        input.select();
        state.focus = { id: row.id, field };
    });
    input.addEventListener('input', () => {
        if (!editable()) {
            input.value = row[field] ?? '';
            return;
        }
        // Commit valid input immediately without replacing the field being typed into.
        try {
            const value = normalizeMark(input.value, paper.max);
            input.removeAttribute('aria-invalid');
            input.title = `0–${paper.max} · Pass ${paper.pass} · AB absent · EX exempt`;
            state.errors.delete(key);
            const oldValue = row[field] ?? null;
            if (!Object.is(oldValue, value)) {
                row[field] = value;
                state.undo.push([{ id: row.id, field, value, oldValue }]);
                if (state.undo.length > 100) state.undo.shift();
                state.redo = [];
            }
            recalculate(row);
            input.classList.toggle('mm-edited', !Object.is(saved, value));
            input.classList.toggle('mm-empty', value == null);
            gridApi?.refreshCells({
                columns: ['total', 'percentage', 'grade', 'result'],
                force: true,
            });
            refresh({ cells: false });
            scheduleSave();
        } catch (e) {
            clearTimeout(state.timer);
            state.errors.set(key, { raw: input.value, message: e.message });
            workspace?.scheduleDraft();
            input.setAttribute('aria-invalid', 'true');
            input.title = e.message;
            $('mm-input-error').textContent =
                `${row.name}, ${paper.name}: ${e.message}`;
            refresh({ cells: false });
        }
    });
    input.addEventListener('blur', () => {
        if (!state.errors.has(key)) $('mm-input-error').textContent = '';
    });
    input.addEventListener('paste', (event) => {
        const text = event.clipboardData.getData('text');
        if (!/[\t\n]/.test(text)) return;
        event.preventDefault();
        pasteBlock(text, row.id, field);
    });
    input.addEventListener('keydown', (event) => {
        const keys = [
            'Enter',
            'ArrowDown',
            'ArrowUp',
            'ArrowLeft',
            'ArrowRight',
        ];
        if (!keys.includes(event.key)) return;
        if (
            ['ArrowLeft', 'ArrowRight'].includes(event.key) &&
            input.selectionStart !== input.selectionEnd
        )
            return;
        event.preventDefault();
        event.stopPropagation();
        const navigationPapers=workspace?.papers()||state.papers;
        const visible = state.rows.filter(matches),
            ri = visible.indexOf(row),
            pi = navigationPapers.indexOf(paper);
        const nextRow =
            visible[
                ri +
                    (event.key === 'ArrowUp' ||
                    (event.key === 'Enter' && event.shiftKey)
                        ? -1
                        : ['ArrowDown', 'Enter'].includes(event.key)
                          ? 1
                          : 0)
            ];
        const nextPaper =
            navigationPapers[
                pi +
                    (event.key === 'ArrowLeft'
                        ? -1
                        : event.key === 'ArrowRight'
                          ? 1
                          : 0)
            ];
        if (nextRow && nextPaper)
            focusCell(nextRow.id, `mark${nextPaper.index}`);
    });
    return input;
}
function focusCell(id, field) {
    if (window.matchMedia('(max-width: 700px)').matches) {
        $('mm-mobile-student').value = String(id);
        document.activeElement?.blur();
        renderMobile();
        requestAnimationFrame(() =>
            $('mm-mobile-card')
                .querySelector(`input[data-field="${field}"]`)
                ?.focus(),
        );
        return;
    }
    let node;
    gridApi?.forEachNode((n) => {
        if (n.data.id === id) node = n;
    });
    if (node) {
        gridApi.ensureIndexVisible(node.rowIndex);
        gridApi.ensureColumnVisible(field);
    }
    requestAnimationFrame(() =>
        document
            .querySelector(
                `.ag-center-cols-container input[data-row="${id}"][data-field="${field}"]`,
            )
            ?.focus(),
    );
}
function buildGrid() {
    gridApi?.destroy();
    $('mm-grid').replaceChildren();
    const columns = [
        {
            field: 'stud_id',
            headerName: 'ID',
            width: 145,
            pinned: 'left',
            cellRenderer: (params) => {
                const label = document.createElement('label');
                label.className = 'mm-row-select';
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.checked = state.selected.has(params.data.id);
                box.setAttribute('aria-label', `Select ${params.data.name}`);
                box.addEventListener('change', () => {
                    if (box.checked) state.selected.add(params.data.id);
                    else state.selected.delete(params.data.id);
                    refresh({ cells: false });
                });
                label.append(box, document.createTextNode(params.value));
                return label;
            },
        },
        {
            field: 'name',
            headerName: 'Student Name',
            width: 180,
            pinned: 'left',
        },
    ];
    state.papers.forEach((p) =>
        columns.push({
            field: `mark${p.index}`,
            headerName: p.name,
            width: 130,
            minWidth: 110,
            flex: 1,
            headerTooltip: `Maximum ${p.max} · Pass ${p.pass}`,
            headerComponent: class {
                init() {
                    this.el = document.createElement('div');
                    const field=`mark${p.index}`;
                    const completed=state.rows.filter(row=>row[field]!=null&&row[field]!==''&&!state.errors.has(errorKey(row.id,field))).length;
                    this.el.innerHTML = `<span>${escape(p.name)}</span><small class="mm-subject-limits">Max ${p.max} · Pass ${p.pass}</small><small class="mm-subject-completion" data-paper="${p.index}">${completed}/${state.rows.length} entered</small>`;
                }
                getGui() {
                    return this.el;
                }
            },
            cellRenderer: (params) => inputFor(params.data, p),
            suppressKeyboardEvent: (params) =>
                params.event.target instanceof HTMLInputElement,
            cellClass: 'mm-mark-cell',
        }),
    );
    columns.push(
        ...[
            { field: 'total', headerName: 'Total', width: 110 },
            { field: 'percentage', headerName: '%', width: 90 },
            { field: 'grade', headerName: 'Overall Grade', width: 150 },
            { field: 'result', headerName: 'Result', width: 115 },
        ].map((c) => ({
            ...c,
            pinned: window.innerWidth > 1100 ? 'right' : null,
            cellRenderer: (params) => {
                const value = document.createElement('span');
                value.className =
                    c.field === 'result'
                        ? `mm-result-value mm-badge-${String(params.value || 'incomplete').toLowerCase()}`
                        : 'mm-summary-value';
                value.textContent = params.value ?? '—';
                return value;
            },
            cellClass: (params) =>
                c.field === 'result'
                    ? `mm-result-cell mm-result-${String(params.value || 'incomplete').toLowerCase()}`
                    : 'mm-summary-cell',
        })),
    );
    gridApi = agGrid.createGrid($('mm-grid'), {
        theme: 'legacy',
        columnDefs: columns,
        rowData: state.rows,
        rowHeight: 60,
        headerHeight: 64,
        defaultColDef: { resizable: true, sortable: false },
        getRowId: (params) => String(params.data.id),
        isExternalFilterPresent: () =>
            state.query !== '' || state.filter !== 'all',
        doesExternalFilterPass: (node) => matches(node.data),
        getRowClass: (params) =>
            state.selected.has(params.data.id) ? 'mm-selected-row' : '',
        onCellClicked: (event) => {
            if (event.colDef.field === 'name') {
                state.selected.clear();
                state.selected.add(event.data.id);
                refresh();
            }
        },
        overlayNoRowsTemplate:
            '<span>Select course, section and exam, then load the marksheet.</span>',
    });
}
function renderMobile() {
    if (!window.matchMedia('(max-width: 700px)').matches) return;
    const select = $('mm-mobile-student'),
        visible = state.rows.filter(matches),
        old = select.value;
    if (
        Array.from(select.options)
            .map((o) => o.value)
            .join() !== visible.map((r) => String(r.id)).join()
    ) {
        select.replaceChildren(
            ...visible.map((r) => new Option(`${r.stud_id} · ${r.name}`, r.id)),
        );
        if (visible.some((r) => String(r.id) === old)) select.value = old;
    }
    const row = visible.find((r) => String(r.id) === select.value);
    const card = $('mm-mobile-card');
    if (card.contains(document.activeElement) && editable()) {
        if (row)
            $('mm-mobile-summary').textContent =
                `Total ${row.total} · ${row.percentage}% · ${row.grade} · ${row.result}`;
        return;
    }
    card.replaceChildren();
    if (!row) return;
    const selection = document.createElement('label');
    selection.className = 'mm-mobile-selection';
    selection.textContent = 'Select this student';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.selected.has(row.id);
    checkbox.onchange = () => {
        if (checkbox.checked) state.selected.add(row.id);
        else state.selected.delete(row.id);
        refresh({ cells: false });
    };
    selection.append(checkbox);
    card.append(selection);
    state.papers.forEach((p) => {
        const label = document.createElement('label');
        label.textContent = `${p.name} (Max ${p.max} · Pass ${p.pass})`;
        label.append(inputFor(row, p));
        card.append(label);
    });
    const summary = document.createElement('p');
    summary.id = 'mm-mobile-summary';
    summary.textContent = `Total ${row.total} · ${row.percentage}% · ${row.grade} · ${row.result}`;
    card.append(summary);
}
function dialog(title, body, buttons = []) {
    const d = $('mm-dialog');
    if (d.open) d.close();
    $('mm-dialog-title').textContent = title;
    $('mm-dialog-body').innerHTML = body;
    const actions = $('mm-dialog-actions');
    actions.replaceChildren();
    for (const b of buttons) {
        const button = document.createElement('button');
        button.className = `btn ${b.primary ? 'btn-primary' : 'btn-secondary'}`;
        button.textContent = b.label;
        button.disabled = !!b.disabled;
        button.onclick = b.run;
        actions.append(button);
    }
    const close = document.createElement('button');
    close.className = 'btn btn-secondary';
    close.textContent = 'Close';
    close.onclick = () => d.close();
    actions.append(close);
    d.showModal();
}
function previewChanges(title, changes, errors = [], extra = '') {
    clearTimeout(state.timer);
    const lines = changes
        .slice(0, 100)
        .map((c) => {
            const row = state.rows.find((r) => r.id === c.id),
                p = state.papers.find((p) => `mark${p.index}` === c.field);
            return `<tr><td>${escape(row?.name)}</td><td>${escape(p?.name)}</td><td>${escape(row?.[c.field] ?? 'Missing')}</td><td>${escape(c.value ?? 'Missing')}</td></tr>`;
        })
        .join('');
    dialog(
        title,
        `<p>${changes.length} cells across ${new Set(changes.map((c) => c.id)).size} students. ${extra}</p>${errors.length ? `<ul class="mm-error-list">${errors.map((e) => `<li>${escape(e)}</li>`).join('')}</ul>` : ''}<div class="mm-preview-scroll"><table><thead><tr><th>Student</th><th>Subject</th><th>Current</th><th>New</th></tr></thead><tbody>${lines}</tbody></table></div>${changes.length > 100 ? '<p>First 100 changes shown.</p>' : ''}`,
        [
            ...(errors.length ? [{label:'Download errors',run:()=>workspace?.importErrors(errors)}] : []),
            {
                label: 'Apply changes',
                primary: true,
                disabled: !!errors.length || !changes.length || !editable(),
                run: () => {
                    applyChanges(changes);
                    $('mm-dialog').close();
                    toast('Changes applied. Review and save.');
                },
            },
        ],
    );
}
function pasteBlock(text, id, field) {
    const rows = state.rows.filter(matches),
        start = rows.findIndex((r) => r.id === id),
        column = state.papers.findIndex((p) => `mark${p.index}` === field);
    const matrix = text
            .replace(/\r/g, '')
            .replace(/\n$/, '')
            .split('\n')
            .map((line) => line.split('\t')),
        changes = [],
        errors = [];
    matrix.forEach((cells, ri) =>
        cells.forEach((raw, ci) => {
            const row = rows[start + ri],
                p = state.papers[column + ci];
            if (!row || !p) {
                errors.push(
                    `Pasted cell ${ri + 1},${ci + 1} exceeds the grid.`,
                );
                return;
            }
            try {
                changes.push({
                    id: row.id,
                    field: `mark${p.index}`,
                    value: normalizeMark(raw, p.max),
                });
            } catch (e) {
                errors.push(`${row.name}, ${p.name}: ${e.message}`);
            }
        }),
    );
    previewChanges('Review pasted marks', changes, errors);
}
async function importFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
        if (file.size > 5 * 1024 * 1024)
            throw Error('Choose a file under 5 MB.');
        const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const matrix = XLSX.utils.sheet_to_json(
            workbook.Sheets[workbook.SheetNames[0]],
            { header: 1, defval: '' },
        );
        const preview = importPreview(matrix, state.rows, state.papers);
        previewChanges(
            'Review Excel import',
            preview.changes,
            preview.errors,
            `${preview.students} student IDs matched. Blank cells clear existing marks.`,
        );
    } catch (e) {
        toast(e.message, true);
    }
}
async function copyPrevious() {
    if (!state.context) return toast('Load a marksheet first.', true);
    const exams = Array.from($('mm-exam').options).filter(
        (o) => o.value && o.value !== state.context.exam,
    );
    dialog(
        'Copy Previous Exam Marks',
        `<label for="mm-source-exam">Source exam</label><select id="mm-source-exam">${exams.map((o) => `<option value="${escape(o.value)}">${escape(o.text)}</option>`).join('')}</select><p>Match students by ID and subjects by name. Preview before applying.</p>`,
        [
            {
                label: 'Preview marks',
                primary: true,
                disabled: !exams.length,
                run: async () => {
                    try {
                        const source = await apiClient.get(
                            `/marks/copy-source?${query({ ...state.context, exam: $('mm-source-exam').value })}`,
                        );
                        const changes = [],
                            errors = [];
                        for (const row of state.rows) {
                            const sr = (
                                source.students ||
                                source.marks ||
                                []
                            ).find(
                                (r) =>
                                    String(r.stud_id) === String(row.stud_id),
                            );
                            if (!sr) {
                                errors.push(`No source marks for ${row.name}.`);
                                continue;
                            }
                            for (const p of state.papers) {
                                const sp = (source.papers || []).find(
                                    (v) =>
                                        v.name?.trim().toLowerCase() ===
                                        p.name.trim().toLowerCase(),
                                );
                                if (!sp) {
                                    errors.push(
                                        `Source has no subject ${p.name}.`,
                                    );
                                    continue;
                                }
                                try {
                                    changes.push({
                                        id: row.id,
                                        field: `mark${p.index}`,
                                        value: normalizeMark(
                                            sr[`mark${sp.index}`],
                                            p.max,
                                        ),
                                    });
                                } catch (e) {
                                    errors.push(
                                        `${row.name}, ${p.name}: ${e.message}`,
                                    );
                                }
                            }
                        }
                        previewChanges(
                            'Review copied marks',
                            changes,
                            [...new Set(errors)],
                            'Source marks are copied without scaling.',
                        );
                    } catch (e) {
                        toast(e.message, true);
                    }
                },
            },
        ],
    );
}
function bulk(value) {
    if (!state.selected.size)
        return toast('Select students using the ID checkboxes first.', true);
    dialog(
        value === 'AB'
            ? 'Mark selected students absent'
            : 'Clear selected marks',
        `<p>${state.selected.size} selected students</p><label for="mm-bulk-subject">Subject</label><select id="mm-bulk-subject"><option value="all">Entire exam</option>${state.papers.map((p) => `<option value="${p.index}">${escape(p.name)}</option>`).join('')}</select>`,
        [
            {
                label: 'Preview changes',
                primary: true,
                run: () => {
                    const subject = $('mm-bulk-subject').value;
                    previewChanges(
                        'Review bulk changes',
                        state.rows
                            .filter((r) => state.selected.has(r.id))
                            .flatMap((r) =>
                                state.papers
                                    .filter(
                                        (p) =>
                                            subject === 'all' ||
                                            String(p.index) === subject,
                                    )
                                    .map((p) => ({
                                        id: r.id,
                                        field: `mark${p.index}`,
                                        value,
                                    })),
                            ),
                    );
                },
            },
        ],
    );
}
async function saveMarks(automatic = false) {
    clearTimeout(state.timer);
    if (!editable()) return;
    if (state.errors.size)
        return toast(
            'Correct highlighted invalid entries before saving.',
            true,
        );
    const changed = dirtyRows();
    if (!changed.length) return;
    state.busy = true;
    refresh();
    const entries = changed.map((row) => ({
        id: row.id,
        version: row.version,
        marks: marksOf(row, state.papers),
    }));
    try {
        const result = await apiClient.put('/marks/save', { entries });
        for (const entry of entries) {
            const row = state.rows.find((r) => r.id === entry.id);
            row.version = result.saved.find((r) => r.id === entry.id).version;
            state.baseline.set(row.id, JSON.stringify(entry.marks));
        }
        if (result.workflow) state.workflow = result.workflow;
        else state.workflow.revision++;
        $('mm-last-saved').textContent = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
        });
        $('mm-save-result').textContent =
            `Saved ${entries.length} students. ${state.rows.filter((r) => !r._complete).length} remain incomplete.`;
        if (!automatic) toast($('mm-save-result').textContent);
        workspace?.saved();
    } catch (e) {
        state.auto = false;
        $('mm-auto').checked = false;
        $('mm-auto-label').textContent = 'Off';
        $('mm-save-result').textContent =
            `Save failed. No changes were saved. ${e.message}`;
        dialog(
            'Save needs attention',
            `<p>${escape(e.message)}</p><p>Your edits remain in this page. If another staff member changed these marks, export your edits before reloading and comparing.</p>`,
            [
                { label: 'Compare with saved marks', run: () => workspace?.resolveConflict() },
                { label: 'Export my edits', run: exportExcel },
                {
                    label: 'Retry save',
                    primary: true,
                    run: () => {
                        $('mm-dialog').close();
                        saveMarks();
                    },
                },
                {
                    label: 'Reload marksheet',
                    run: () => {
                        if (confirmDiscard()) {
                            $('mm-dialog').close();
                            loadMarks(true);
                        }
                    },
                },
            ],
        );
    } finally {
        state.busy = false;
        refresh();
    }
}
function showLoadHint(visible) {
    $('mm-load-hint').hidden = !visible;
    $('mm-load-marksheet').classList.toggle('mm-load-ready', visible);
}
async function loadMarks(confirmed = false) {
    if (state.busy || state.loading) return;
    const ctx = context();
    if (!ctx.course || !ctx.section || !ctx.exam)
        return toast('Select course, section and exam.', true);
    if (!confirmed && !confirmDiscard()) return;
    showLoadHint(false);
    clearTimeout(state.timer);
    state.loading = true;
    $('loader').classList.remove('hidden');
    try {
        const data = await apiClient.get(`/marks/list?${query(ctx)}`);
        state.context = ctx;
        state.rows = data.marks || [];
        state.papers = (data.papers || []).slice(0, data.total_papers);
        state.rules = data.grade_rules || [];
        state.workflow = data.workflow || { status: 'draft', revision: 0 };
        state.canApprove = !!data.can_approve;
        state.baseline = new Map(
            state.rows.map((r) => [
                r.id,
                JSON.stringify(marksOf(r, state.papers)),
            ]),
        );
        state.errors.clear();
        state.selected.clear();
        state.undo = [];
        state.redo = [];
        state.loading = false;
        state.rows.forEach(recalculate);
        buildGrid();
        $('mm-last-saved').textContent =
            data.workflow?.updated_by && data.workflow?.updated_at
                ? String(data.workflow.updated_at)
                      .replace('T', ' ')
                      .slice(0, 16)
                : 'Not saved yet';
        $('mm-context-values').innerHTML =
            `<span>Class: <b>${escape(ctx.course)}</b></span><span>Section: <b>${escape(ctx.section)}</b></span><span>Exam: <b>${escape(ctx.exam)}</b></span>`;
        $('mm-context-rules').textContent =
            'Rules: AB = absent · EX = exempt · Blank = missing';
        $('mm-save-result').textContent = state.rules.length
            ? ''
            : 'Grade rules are missing. Configure grades before submission.';
        refresh();
        toast(`${state.rows.length} students loaded`);
        await workspace?.loaded();
    } catch (e) {
        toast(e.message, true);
    } finally {
        state.loading = false;
        $('loader').classList.add('hidden');
        if (!state.context) showLoadHint(true);
    }
}
function exportExcel() {
    if (!state.rows.length) return toast('Load a marksheet first.', true);
    const rows = state.rows
        .filter(matches)
        .map((row) => ({
            'Student ID': row.stud_id,
            'Student Name': row.name,
            ...Object.fromEntries(
                state.papers.map((p) => [p.name, row[`mark${p.index}`] ?? '']),
            ),
            Total: row.total,
            Percentage: row.percentage,
            'Overall Grade': row.grade,
            Result: row.result,
        }));
    if (!rows.length) return toast('No matching students to export.', true);
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = Object.keys(rows[0]).map(() => ({ wch: 18 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Marks');
    XLSX.writeFile(
        wb,
        `Marks_${state.context.course}_${state.context.section}_${state.context.exam}.xlsx`.replace(
            /[<>:"/\\|?*]/g,
            '_',
        ),
    );
}
async function showHistory(before = 0, append = false) {
    if (!state.context) return toast('Load a marksheet first.', true);
    try {
        const data = await apiClient.get(
            `/marks/history?${query({ ...state.context, before_id: before })}`,
        );
        const html = data.history
            .map((item) => {
                const changes = state.papers
                    .filter(
                        (p) =>
                            item.before[`mark${p.index}`] !==
                            item.after[`mark${p.index}`],
                    )
                    .map(
                        (p) =>
                            `${p.name}: ${item.before[`mark${p.index}`] ?? 'Missing'} → ${item.after[`mark${p.index}`] ?? 'Missing'}`,
                    )
                    .join(' · ');
                return `<li><b>${escape(item.student || 'Marksheet')} · ${escape(item.action)}</b><p>${escape(changes || (item.before.status ? `${item.before.status} → ${item.after.status}` : 'Correction request reviewed'))}</p>${item.after.reason?`<p>${escape(item.after.reason)}</p>`:''}<small>${escape(item.actor)} · ${escape(item.created_at)}</small></li>`;
            })
            .join('');
        if (!append)
            dialog(
                'Marks edit history',
                '<ul id="mm-history-list" class="mm-history"></ul><button id="mm-history-more" class="btn btn-secondary">Load older changes</button>',
            );
        $('mm-history-list').insertAdjacentHTML(
            'beforeend',
            html || '<li>No earlier changes.</li>',
        );
        $('mm-history-more').hidden = data.history.length < 100;
        $('mm-history-more').onclick = () =>
            showHistory(data.history.at(-1).id, true);
    } catch (e) {
        toast(e.message, true);
    }
}
function showGrades() {
    dialog(
        'Grade rules and entry states',
        `<p>${state.rows.filter((r) => r._complete && r.result !== 'Exempt' && r.grade === '—').length} completed students have no matching grade rule.</p>${state.rules.length ? `<table><thead><tr><th>Grade</th><th>Minimum %</th><th>Maximum %</th></tr></thead><tbody>${state.rules.map((r) => `<tr><td>${escape(r.grade ?? r.Grade)}</td><td>${escape(r.min ?? r.Min)}</td><td>${escape(r.max ?? r.Max)}</td></tr>`).join('')}</tbody></table>` : '<p class="mm-error-list">No configured grade rules. <a href="MasteringGrades.html">Configure grades</a> before submitting.</p>'}<p><b>Missing:</b> blank, entry incomplete. <b>Zero:</b> entered numeric score. <b>AB:</b> absent, zero score and subject failure. <b>EX:</b> exempt, excluded from maximum marks. An entirely exempt exam has no percentage grade.</p><p>A student must meet every subject’s pass mark. A high overall percentage cannot override a failed subject.</p>`,
    );
}
function review() {
    if (!state.context) return toast('Load a marksheet first.', true);
    const transitions = {
        draft: [['submit', 'Submit for review']],
        submitted: [
            ['approve', 'Approve marks'],
            ['return', 'Return to draft'],
        ],
        approved: [
            ['lock', 'Lock marksheet'],
            ['revise', 'Return to draft'],
        ],
        locked: [['reopen', 'Reopen as draft']],
    };
    const allowed = (transitions[state.workflow.status] || []).filter(
        ([action]) => action === 'submit' || state.canApprove,
    );
    dialog(
        'Review and approval',
        `<p>Status: <b>${escape(state.workflow.status)}</b></p><ul class="mm-checklist">${(workspace?.checklist()||[]).map(item=>`<li>${item.count?'⚠':'✓'} ${escape(item.label)}${item.count?`: ${item.count}`:''}</li>`).join('')}</ul><p>Submitted, approved and locked marksheets are read-only. Every transition is recorded in history.</p>`,
        allowed.map(([action, label]) => ({
            label,
            primary: true,
            disabled: state.busy || !!dirtyRows().length || !!state.errors.size || (action==='submit' && workspace?.checklist().some(item=>item.count)),
            run: async () => {
                try {
                    const result = await apiClient.post('/marks/workflow', {
                        ...state.context,
                        action,
                        revision: state.workflow.revision,
                    });
                    state.workflow = result.workflow;
                    refresh();
                    $('mm-dialog').close();
                    toast(label + ' completed');
                } catch (e) {
                    toast(e.message, true);
                }
            },
        })),
    );
}
function tools() {
    $('mm-tools').hidden = !$('mm-tools').hidden;
    $('mm-tools-toggle').setAttribute(
        'aria-expanded',
        String(!$('mm-tools').hidden),
    );
    if (!$('mm-tools').hidden) $('mm-search').focus();
}
async function provisionMarks() {
    if (!state.context) return toast('Load a marksheet first.', true);
    if (!confirmDiscard()) return;
    try {
        await apiClient.post(`/marks/provision?${query(state.context)}`, {});
        await loadMarks(true);
    } catch (e) {
        toast(e.message, true);
    }
}
window.marksEngine = {
    loadMarks,
    saveMarks,
    exportExcel,
    provisionMarks,
    markSelectedAbsent: () => bulk('AB'),
    clearSelectedRow: () => bulk(null),
    copyPrevious,
};
document.addEventListener('DOMContentLoaded', async () => {
    $('mm-copy').onclick = () =>
        copyPrevious().catch((e) => toast(e.message, true));
    $('mm-tools-toggle').onclick = tools;
    $('mm-undo').onclick = undo;
    $('mm-redo').onclick = redo;
    $('mm-import').onclick = () => {
        $('mm-import-file').click();
    };
    $('mm-import-file').onchange = importFile;
    $('mm-history').onclick = () => showHistory();
    $('mm-grades').onclick = showGrades;
    $('mm-review').onclick = review;
    $('mm-auto').onchange = (event) => {
        state.auto = event.target.checked;
        $('mm-auto-label').textContent = state.auto ? 'On' : 'Off';
        if (state.auto) scheduleSave();
        else clearTimeout(state.timer);
    };
    $('mm-search').oninput = (event) => {
        state.query = event.target.value;
        refresh({ cells: false });
    };
    $('mm-filter').onchange = (event) => {
        state.filter = event.target.value;
        refresh({ cells: false });
    };
    $('mm-select-visible').onclick = () => {
        state.rows.filter(matches).forEach((r) => state.selected.add(r.id));
        refresh();
    };
    $('mm-clear-selection').onclick = () => {
        state.selected.clear();
        refresh();
    };
    $('mm-mobile-student').onchange = () => renderMobile();
    for (const [index, filter] of [
        [0, 'all'],
        [2, 'completed'],
        [3, 'incomplete'],
    ]) {
        const card = document.querySelectorAll('.mm-stats>div')[index];
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        const activate = () => {
            state.filter = filter;
            $('mm-filter').value = filter;
            if ($('mm-tools').hidden) tools();
            refresh();
        };
        card.onclick = activate;
        card.onkeydown = (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                activate();
            }
        };
    }
    let filterSnapshot = { course: '', section: '', exam: '' };
    async function filterChange(event) {
        if (state.busy || state.loading || !confirmDiscard()) {
            Object.entries(filterSnapshot).forEach(
                ([key, value]) => ($(`mm-${key}`).value = value),
            );
            return;
        }
        clearTimeout(state.timer);
        state.rows = [];
        state.papers = [];
        state.rules = [];
        state.baseline.clear();
        state.errors.clear();
        state.selected.clear();
        state.context = null;
        state.justSaved = false;
        showLoadHint(false);
        state.undo = [];
        state.redo = [];
        state.workflow = { status: 'draft', revision: 0 };
        gridApi?.setGridOption('rowData', []);
        refresh();
        const course = $('mm-course').value;
        if (event.target.id === 'mm-course') {
            options($('mm-section'), [], 'Loading…');
            options($('mm-exam'), [], 'Loading…');
            $('mm-course').disabled = true;
            try {
                if (course) {
                    const [sections, exams] = await Promise.all([
                        apiClient.get(
                            `/exams/sections?course=${encodeURIComponent(course)}`,
                        ),
                        apiClient.get(
                            `/exams/list?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(state.year)}`,
                        ),
                    ]);
                    options(
                        $('mm-section'),
                        sections.sections || [],
                        'Select Section',
                    );
                    options(
                        $('mm-exam'),
                        (exams.exams || []).map((e) => e.Exam),
                        'Select Exam',
                    );
                    if (sections.sections?.length === 1)
                        $('mm-section').value = sections.sections[0];
                } else {
                    options($('mm-section'), [], 'Select Section');
                    options($('mm-exam'), [], 'Select Exam');
                }
            } catch (e) {
                options($('mm-section'), [], 'Select Section');
                options($('mm-exam'), [], 'Select Exam');
                toast(e.message, true);
            } finally {
                $('mm-course').disabled = false;
            }
        }
        filterSnapshot = {
            course: $('mm-course').value,
            section: $('mm-section').value,
            exam: $('mm-exam').value,
        };
        showLoadHint(!!(filterSnapshot.course && filterSnapshot.section && filterSnapshot.exam));
        workspace?.remember();
    }
    ['mm-course', 'mm-section', 'mm-exam'].forEach(
        (id) => ($(id).onchange = filterChange),
    );
    try {
        const [setup, year] = await Promise.all([
            apiClient.get('/exams/courses'),
            apiClient.get('/admin/currentAcademicYear'),
        ]);
        state.year =
            year.data?.AcademicYear ||
            setup.current_academic_year ||
            '';
        options($('mm-course'), setup.courses || [], 'Select Course');
        options($('mm-section'), [], 'Select Section');
        options($('mm-exam'), [], 'Select Exam');
        $('mm-current-year-note').textContent =
            `Current Academic Year: ${state.year || '—'}`;
        const user=await getSessionUserCached();
        workspace=initMarksWorkspace({$,state,escape,client:apiClient,user:user||{username:'Staff'},dirtyRows,refresh,focusCell,dialog,toast,applyChanges,loadMarks,marksOf,normalizeMark,context,matches,renderMobile,buildGrid,grid:()=>gridApi});
        const remembered=workspace.selection();
        if(remembered?.academic_year===state.year && [...$('mm-course').options].some(o=>o.value===remembered.course)) {
            $('mm-course').value=remembered.course;
            await filterChange({target:$('mm-course')});
            for(const key of ['section','exam'])if([...$(`mm-${key}`).options].some(o=>o.value===remembered[key]))$(`mm-${key}`).value=remembered[key];
            await filterChange({target:$('mm-exam')});
        }
    } catch (e) {
        toast(e.message, true);
    }
    refresh();
});
window.addEventListener('beforeunload', (event) => {
    if (dirtyRows().length || state.errors.size || state.busy) {
        event.preventDefault();
        event.returnValue = '';
    }
});
document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 's') {
        event.preventDefault();
        saveMarks();
    }
    if (key === 'z') {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
    }
    if (key === 'y') {
        event.preventDefault();
        redo();
    }
});
window.addEventListener('resize', () => { renderMobile(); workspace?.refresh(); });
