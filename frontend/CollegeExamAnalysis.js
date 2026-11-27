import { API_BASE, apiClient } from './common/common.js';

const $ = id => document.getElementById(id);
const controls = Object.fromEntries(['year', 'department', 'regulation', 'offering', 'section', 'search'].map(key => [key, $(`ce-${key}`)]));
const query = new URLSearchParams(location.search);
const viewPages = {
    analysis: 'CollegeExamAnalysis.html',
    marks: 'CollegeMarksEntry.html',
    publication: 'CollegeResultPublication.html',
};
const state = {
    view: document.body.dataset.workspaceView,
    offerings: [], report: null, request: 0, page: 1, edited: new Map(), pending: null,
};
const actions = {
    draft: [['review', 'Review']],
    reviewed: [['approve', 'Approve'], ['return_to_draft', 'Return to draft']],
    approved: [['publish', 'Publish'], ['return_to_draft', 'Return to draft']],
};

function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function icon(name) {
    const image = node('i', null, `ph ph-${name}`);
    image.setAttribute('aria-hidden', 'true');
    return image;
}

function busyMessage(value = '', isError = false) {
    const message = $('ce-message');
    message.textContent = value;
    message.toggleAttribute('data-error', isError);
}

function select(element, values, placeholder, preferred = element.value) {
    element.replaceChildren(new Option(placeholder, ''), ...values.map(item =>
        typeof item === 'string' ? new Option(item, item) : new Option(item.label, item.value)));
    element.value = [...element.options].some(item => item.value === String(preferred)) ? String(preferred) : '';
}

function text(value) { return String(value || 'not entered').replaceAll('_', ' '); }
function percent(value) { return value == null || value === '' ? '—' : `${Number(value).toFixed(1)}%`; }

function badge(stage) {
    const tag = node('span', text(stage), 'ce-stage');
    tag.dataset.stage = stage || 'not_entered';
    return tag;
}

function table(container, columns, rows, empty) {
    container.replaceChildren();
    if (!rows.length) {
        container.append(node('p', empty, 'ce-empty'));
        return;
    }
    const grid = node('table', null, 'ce-table');
    const header = grid.createTHead().insertRow();
    columns.forEach(label => {
        const th = node('th', label);
        th.scope = 'col';
        header.append(th);
    });
    const body = grid.createTBody();
    rows.forEach(values => {
        const line = body.insertRow();
        values.forEach(value => {
            const cell = line.insertCell();
            if (value instanceof Node) cell.append(value);
            else cell.textContent = value ?? '—';
        });
    });
    container.append(grid);
}

function metrics(summary, affiliated) {
    const cards = [
        ['users-three', 'Registered attempts', summary.registered],
        ['notebook', 'Marks entered', summary.entered],
        ['seal-check', 'Published results', summary.published],
        ['user-minus', 'Absent', summary.absent ?? 0],
        ['trend-up', 'Pass rate', percent(summary.pass_rate)],
        ['chart-line-up', 'Average marks', percent(summary.average_percent)],
    ];
    if (affiliated) cards.push(
        ['building', 'Published college results', summary.published_sources?.college ?? 0],
        ['graduation-cap', 'Published university results', summary.published_sources?.university ?? 0],
    );
    $('ce-metrics').replaceChildren(...cards.map(([glyph, label, amount]) => {
        const card = node('div', null, 'ce-metric');
        const wrapper = node('span', null, 'ce-metric-icon');
        wrapper.append(icon(glyph));
        card.append(wrapper, node('strong', amount, 'ce-metric-value'), node('span', label, 'ce-metric-label'));
        return card;
    }));
}

function gradeDistribution(grades) {
    const target = $('ce-grades');
    const entries = Object.entries(grades).sort(([a], [b]) => a.localeCompare(b));
    if (!entries.length) { target.replaceChildren(node('p', 'No published grades for this selection.', 'ce-empty')); return; }
    const total = entries.reduce((sum, [, count]) => sum + count, 0);
    target.replaceChildren(...entries.map(([grade, count]) => {
        const row = node('div', null, 'ce-bar');
        const track = node('div', null, 'ce-bar-track');
        const fill = node('div', null, 'ce-bar-fill');
        fill.style.width = `${count * 100 / total}%`;
        track.setAttribute('aria-hidden', 'true');
        track.append(fill);
        row.append(node('strong', grade), track, node('span', count));
        return row;
    }));
}

function studentLink(row) {
    const url = new URL('./CollegeAcademics.html', location.href);
    url.search = new URLSearchParams({ student_id: row.student_id, attempt_id: row.attempt_id, view: state.view === 'marks' ? 'marks' : 'results', academic_year: controls.year.value });
    const link = node('a', row.student_name ? `${row.student_name} · ${row.student_id}` : row.student_id);
    link.href = url.href;
    return link;
}

function editInput(row, component, subject) {
    const input = node('input');
    input.type = 'number';
    input.step = '0.01';
    input.min = '0';
    input.max = component.maximum;
    input.setAttribute('aria-label', `${row.student_id}: ${subject.code} ${component.label}`);
    const values = state.edited.get(row.attempt_id) || row.result_data?.marks;
    input.value = values?.[component.code] ?? '';
    input.disabled = Boolean(row.stage && row.stage !== 'draft');
    input.addEventListener('input', () => {
        const next = { ...(state.edited.get(row.attempt_id) || row.result_data?.marks), [component.code]: input.value };
        state.edited.set(row.attempt_id, next);
        input.classList.toggle('ce-mark-edited', input.value !== String(row.result_data?.marks?.[component.code] ?? ''));
        $('ce-save').disabled = false;
    });
    return input;
}

function renderMarksGrid(report) {
    const target = $('ce-roster');
    const subjects = report.subjects;
    const completed = report.rows.filter(row =>
        subjects.every(subject => Boolean(row.attempts[subject.offering_id]?.result_data))).length;
    $('ce-marks-stats').replaceChildren(...[
        ['users', 'Students in selection', report.total],
        ['stack', 'Subjects', subjects.length],
        ['check-circle', 'Complete on this page', completed],
        ['clock', 'Page', report.page],
    ].map(([glyph, label, value]) => {
        const card = node('div', null, 'ce-metric');
        card.append(icon(glyph), node('strong', value), node('span', label));
        return card;
    }));
    $('ce-roster-title').textContent = 'Marks entry';
    $('ce-roster-subtitle').textContent = 'Subjects are columns. Use Tab to move across marks or Enter to move to the next student.';
    target.replaceChildren();
    if (!report.rows.length) {
        target.append(node('p', 'No registered students match these filters.', 'ce-empty'));
    } else {
        const grid = node('table', null, 'ce-table ce-subject-grid');
        const top = grid.createTHead().insertRow();
        const components = grid.tHead.insertRow();
        for (const name of ['Student', 'Section']) {
            const th = node('th', name);
            th.scope = 'col';
            th.rowSpan = 2;
            top.append(th);
        }
        for (const subject of subjects) {
            const fields = subject.assessment_rules?.components || [];
            const th = node('th');
            th.scope = 'colgroup';
            th.colSpan = Math.max(1, fields.length);
            th.append(node('strong', subject.code), node('span', subject.title));
            if (subject.credits != null) th.append(node('small', `${Number(subject.credits)} credits`));
            top.append(th);
            for (const field of fields) {
                const label = node('th');
                label.append(node('span', field.label), node('small', `Max ${field.maximum} · Pass ${field.minimum}`));
                label.scope = 'col';
                components.append(label);
            }
            if (!fields.length) components.append(node('th', 'Setup required'));
        }
        const body = grid.createTBody();
        for (const student of report.rows) {
            const line = body.insertRow();
            const attempt = Object.values(student.attempts)[0];
            const pupil = line.insertCell();
            if (attempt) pupil.append(studentLink({ ...student, attempt_id: attempt.attempt_id }));
            else pupil.textContent = student.student_id;
            line.insertCell().textContent = student.section || '—';
            for (const subject of subjects) {
                const current = student.attempts[subject.offering_id];
                const fields = subject.assessment_rules?.components || [];
                if (!fields.length) {
                    line.insertCell().textContent = '—';
                    continue;
                }
                for (const field of fields) {
                    const cell = line.insertCell();
                    if (current?.result_data?.result_status === 'absent') {
                        cell.append(studentLink({ ...student, attempt_id: current.attempt_id, student_name: 'AB' }));
                    } else if (current) cell.append(editInput({ ...current, student_id: student.student_id }, field, subject));
                    else {
                        cell.textContent = '—';
                        cell.title = 'No registered attempt for this subject';
                    }
                }
            }
        }
        grid.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || !event.target.matches('input')) return;
            event.preventDefault();
            const cell = event.target.closest('td');
            const step = event.shiftKey ? 'previousElementSibling' : 'nextElementSibling';
            for (let row = cell.parentElement[step]; row; row = row[step]) {
                const input = row.cells[cell.cellIndex]?.querySelector('input:not(:disabled)');
                if (!input) continue;
                input.focus();
                input.select();
                break;
            }
        });
        target.append(grid);
    }
    $('ce-save').hidden = !subjects.some(subject => subject.assessment_rules?.components?.length);
    $('ce-save').disabled = !state.edited.size;
    $('ce-source-wrap').hidden = $('ce-save').hidden;
    renderPagination(report, 'students');
}

function renderPagination(report, noun) {
    const first = report.total ? (report.page - 1) * report.page_size + 1 : 0;
    const end = report.total ? Math.min(report.total, report.page * report.page_size) : 0;
    $('ce-range').textContent = `${first}–${end} of ${report.total} ${noun}`;
    $('ce-prev').disabled = report.page <= 1;
    $('ce-next').disabled = end >= report.total;
}

function renderRoster(report) {
    if (state.view === 'marks') return renderMarksGrid(report);
    const isPublication = state.view === 'publication';
    const showSource = !isPublication && report.offering.exam_authority !== 'autonomous';
    $('ce-roster-title').textContent = isPublication ? 'Result workflow' : 'Student results';
    $('ce-roster-subtitle').textContent = isPublication ? 'Review, approve or publish a result directly from its row.'
        : 'Open a student to see components, prior attempts and grade statements.';
    const headers = ['Student', 'Section'];
    headers.push('Workflow', 'Published mark', 'Grade', 'Outcome');
    if (showSource) headers.push('Published source');
    if (isPublication) headers.push('Actions');
    table($('ce-roster'), headers, report.rows.map(row => {
        const values = [studentLink(row), row.section];
        values.push(badge(row.stage), percent(row.published_result?.percent), row.published_result?.grade,
            row.published_result ? badge(row.published_result.result_status === 'absent' ? 'absent'
                : row.published_result.passed ? 'passed' : 'failed') : '—');
        if (showSource) values.push({ college: 'College', university: 'University' }[row.published_source] || '—');
        if (isPublication) {
            const wrapper = node('div', null, 'ce-row-actions');
            for (const [action, title] of actions[row.stage] || []) {
                const button = node('button', title, 'ce-button ce-quiet');
                button.type = 'button';
                button.addEventListener('click', () => openReview(row, action, title));
                wrapper.append(button);
            }
            values.push(wrapper);
        }
        return values;
    }), 'No registered attempts match these filters.');
    renderPagination(report, 'attempts');
}

function render() {
    const report = state.report;
    const marksMode = state.view === 'marks';
    if (marksMode) {
        $('ce-marks-rule').hidden = false;
        $('ce-marks-stats').hidden = !report;
        $('ce-keyboard').hidden = !report;
    }
    $('ce-empty').hidden = Boolean(report);
    $('ce-roster-card').hidden = !report;
    for (const link of document.querySelectorAll('[data-ce-view], #ce-setup')) {
        const url = new URL(link.href);
        for (const [name, value] of [['academic_year', controls.year.value], ['offering_id', controls.offering.value]]) {
            if (value) url.searchParams.set(name, value);
            else url.searchParams.delete(name);
        }
        link.href = url.href;
    }
    if (state.view === 'analysis') document.querySelector('[data-ce-panel="analysis"]').hidden = !report;
    const line = $('ce-context-line');
    const tools = $('ce-workflow-tools');
    const offeringId = String(report?.offering.id ?? '');
    const previousUpload = tools.dataset.offeringId === offeringId ? tools.querySelector('input[type="file"]') : null;
    tools.replaceChildren();
    tools.dataset.offeringId = offeringId;
    line.hidden = !report;
    if (!report) return;
    const offering = report.offering;
    line.textContent = [offering.department, offering.programme, `Batch ${offering.batch}`, `Regulation ${offering.regulation}`, text(offering.attempt_type)].filter(Boolean).join(' · ');
    const autonomous = offering.exam_authority === 'autonomous';
    if (autonomous) {
        const link = node('a', 'Open COE workspace', 'ce-button ce-quiet');
        link.href = './COELogin.html';
        const download = node('button', 'Export COE roster', 'ce-button ce-quiet');
        download.type = 'button';
        download.addEventListener('click', async () => {
            download.disabled = true;
            try {
                const roster = await apiClient.get(`/college-exam-workspace/offerings/${offering.id}/coe-roster`);
                const url = URL.createObjectURL(new Blob([JSON.stringify(roster, null, 2)], { type: 'application/json' }));
                const file = document.createElement('a');
                file.href = url;
                file.download = `coe-roster-${offering.id}.json`;
                file.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch (error) {
                busyMessage(error.message, true);
            } finally {
                download.disabled = false;
            }
        });
        tools.append(link, download);
        if (state.view === 'publication') {
            const file = previousUpload || node('input');
            file.type = 'file';
            file.accept = '.json,application/json';
            file.setAttribute('aria-label', 'Signed COE results file');
            const upload = node('button', 'Import signed COE results', 'ce-button ce-quiet');
            upload.type = 'button';
            upload.addEventListener('click', async () => {
                const selected = file.files[0];
                if (!selected || selected.size > 43 * 1024 * 1024) {
                    busyMessage('Choose a signed COE results file under 43 MB.', true);
                    return;
                }
                upload.disabled = true;
                try {
                    const payload = JSON.parse(await selected.text());
                    const result = await apiClient.post(`/college-exam-workspace/offerings/${offering.id}/coe-results`, payload);
                    busyMessage(result.imported ? `Imported ${result.imported} published results.` : 'This release is already imported.');
                    file.value = '';
                } catch (error) {
                    busyMessage(error.message, true);
                } finally {
                    upload.disabled = false;
                }
            });
            tools.append(file, upload);
        }
        if (state.view !== 'analysis') {
            $('ce-roster-card').hidden = true;
            if (marksMode) {
                $('ce-marks-rule').hidden = true;
                $('ce-marks-stats').hidden = true;
                $('ce-save').hidden = true;
            }
            return;
        }
    } else if (marksMode) {
        const link = node('a', 'Import university marks', 'ce-button ce-quiet');
        const params = new URLSearchParams({ academic_year: offering.academic_year, exam_name: offering.name });
        link.href = `./CollegeAcademics.html?view=registration&${params}#exam-import`;
        tools.append(link);
        if (offering.exam_authority === 'affiliated') {
            const setup = node('a', 'Subject mapping setup', 'ce-button ce-quiet');
            setup.href = `./CollegeUniversitySubjectMappings.html?${params}`;
            tools.append(setup);
        }
    } else if (offering.exam_authority === 'affiliated' && state.view === 'publication') {
        const publish = node('button', 'Create public release', 'ce-button ce-quiet');
        publish.type = 'button';
        publish.disabled = !report.summary.published;
        const files = node('span', null, 'ce-roster-actions');
        publish.addEventListener('click', async () => {
            publish.disabled = true;
            try {
                const path = `/college-exam-workspace/offerings/${offering.id}/public-release`;
                const { sequence } = await apiClient.post(path, {});
                const base = API_BASE.replace(/\/$/, '') + path + `/${sequence}`;
                const archive = node('a', 'Download public ZIP', 'ce-button ce-quiet');
                archive.href = base + '/zip';
                const codes = node('a', 'Download private access codes', 'ce-button ce-quiet');
                codes.href = base + '/codes';
                files.replaceChildren(archive, codes);
            } catch (error) {
                busyMessage(error.message, true);
            } finally {
                publish.disabled = false;
            }
        });
        tools.append(publish, files);
    }
    if (state.view === 'analysis') {
        metrics(report.summary, !autonomous);
        gradeDistribution(report.summary.grades);
        table($('ce-sections'), ['Section', 'Registered', 'Published', 'Pass rate', 'Average'],
            report.section_summary.map(section => [section.section, section.registered, section.published,
                percent(section.pass_rate), percent(section.average_percent)]), 'No section data for this selection.');
    }
    renderRoster(report);
}

function allowDiscard() {
    if (!state.edited.size) return true;
    if (!window.confirm('Discard unsaved marks before changing the selection?')) return false;
    state.edited.clear();
    return true;
}

function syncFilters(preferred = controls.offering.value) {
    let visible = state.offerings.filter(row =>
        (!controls.department.value || row.department === controls.department.value) &&
        (!controls.regulation.value || row.regulation === controls.regulation.value));
    const marksMode = state.view === 'marks';
    if (marksMode) {
        const key = row => JSON.stringify([row.curriculum_id, row.semester, row.academic_year, row.name, row.attempt_type]);
        const chosen = visible.find(row => String(row.id) === String(preferred));
        const exams = new Map();
        for (const row of visible) {
            if (!exams.has(key(row))) exams.set(key(row), row);
        }
        if (chosen) exams.set(key(chosen), chosen);
        visible = [...exams.values()];
    }
    $('ce-offering-label').textContent = marksMode ? 'Exam' : 'Exam offering';
    select(controls.offering, visible.map(row => ({
        value: row.id,
        label: marksMode
            ? `${row.name} · ${row.department} · Batch ${row.batch} · ${row.regulation} · Term ${row.semester}`
            : `${row.code} · ${row.name} · ${row.regulation}`,
    })), marksMode ? 'Select an exam' : 'Select an exam offering', preferred);
    if (!controls.offering.value && visible.length) {
        controls.offering.value = visible.find(row => row.attempt_type === 'regular')?.id || visible[0].id;
    }
}

async function loadWorkspace({ resetSection = false, notice = '' } = {}) {
    const request = ++state.request;
    if (resetSection) select(controls.section, [], 'All sections', '');
    const id = controls.offering.value;
    if (!id) { state.report = null; render(); return; }
    const params = new URLSearchParams({ section: controls.section.value, student: controls.search.value, page: state.page });
    busyMessage('Loading examination results…');
    $('ce-roster-card').inert = true;
    try {
        const marksGrid = state.view === 'marks' ? '/marks-grid' : '';
        const report = await apiClient.get(`/college-exam-workspace/offerings/${id}${marksGrid}?${params}`);
        if (request !== state.request) return;
        state.report = report;
        select(controls.section, report.sections, 'All sections');
        render();
        busyMessage(notice);
    } catch (error) {
        if (request !== state.request) return;
        state.report = null;
        render();
        busyMessage(error.message, true);
    } finally {
        if (request === state.request) $('ce-roster-card').inert = false;
    }
}

async function loadYear({ preferred = '' } = {}) {
    const request = ++state.request;
    state.report = null;
    render();
    if (!controls.year.value) return;
    busyMessage('Loading exam offerings…');
    const params = new URLSearchParams({ academic_year: controls.year.value });
    try {
        const data = await apiClient.get(`/college-academics/exam-offerings?${params}`);
        if (request !== state.request) return;
        state.offerings = data.offerings || [];
        select(controls.department, [...new Set(state.offerings.map(row => row.department).filter(Boolean))].sort(), 'All departments');
        select(controls.regulation, [...new Set(state.offerings.map(row => row.regulation).filter(Boolean))].sort(), 'All regulations');
        syncFilters(preferred);
        busyMessage('');
        await loadWorkspace({ resetSection: true });
    } catch (error) {
        if (request === state.request) busyMessage(error.message, true);
    }
}

function openReview(row, action, title) {
    state.pending = { versionId: row.version_id, action, title };
    $('ce-review-title').textContent = `${title} result`;
    $('ce-review-context').textContent = `${row.student_id} · ${state.report.offering.code}`;
    $('ce-review-reason').value = '';
    $('ce-review-message').textContent = '';
    $('ce-review-submit').textContent = title;
    $('ce-review').showModal();
}

$('ce-close-review')?.addEventListener('click', () => $('ce-review').close());
$('ce-review-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const { versionId, action, title } = state.pending;
    const button = $('ce-review-submit');
    button.disabled = true;
    try {
        await apiClient.post(`/college-academics/exam-results/${versionId}/transition`, {
            action, reason: $('ce-review-reason').value.trim(),
        });
        $('ce-review').close();
        await loadWorkspace({ notice: `${title} completed.` });
    } catch (error) {
        $('ce-review-message').textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

$('ce-save')?.addEventListener('click', async () => {
    const report = state.report;
    const defaultSource = $('ce-result-source').value;
    const defaultReference = $('ce-source').value.trim();
    const rows = [];
    const subjects = new Map(report.subjects.map(subject => [String(subject.offering_id), subject]));
    const attempts = report.rows.flatMap(student =>
        Object.entries(student.attempts).map(([key, attempt]) => ({
            ...attempt, student_id: student.student_id, subject: subjects.get(key),
        })));
    for (const row of attempts) {
        const marks = state.edited.get(row.attempt_id);
        if (!marks) continue;
        for (const component of row.subject.assessment_rules.components) {
            const item = marks[component.code];
            if (item == null || String(item).trim() === '' || Number(item) < 0 || Number(item) > Number(component.maximum)) {
                busyMessage(`${row.student_id} · ${row.subject.code}: enter ${component.label} between 0 and ${component.maximum}.`, true);
                return;
            }
        }
        const source = row.source || defaultSource;
        const sourceReference = source === 'university' ? row.source_reference || defaultReference : '';
        if (source === 'university' && !sourceReference) {
            busyMessage(`${row.student_id}: enter a university result reference.`, true);
            return;
        }
        const official = row.result_data?.calculated_assessment;
        const preservedOfficialGrade = official ? {
            passed: row.result_data.passed,
            grade: row.result_data.grade,
            points: row.result_data.points,
            percent: row.result_data.percent,
        } : undefined;
        rows.push({ attempt_id: row.attempt_id, marks, source, source_reference: sourceReference,
            revision_reason: row.revision_reason || '', official_grade: preservedOfficialGrade });
    }
    if (!rows.length) return;
    $('ce-save').disabled = true;
    $('ce-roster-card').inert = true;
    try {
        const result = await apiClient.put(`/college-exam-workspace/offerings/${report.offering.id}/marks-grid`, { rows });
        state.edited.clear();
        await loadWorkspace({ notice: `Saved ${result.saved} draft${result.saved === 1 ? '' : 's'}.` });
    } catch (error) {
        busyMessage(error.message, true);
    } finally {
        $('ce-roster-card').inert = false;
        $('ce-save').disabled = state.edited.size === 0;
    }
});

for (const key of ['year', 'department', 'regulation', 'offering', 'section']) {
    const element = controls[key];
    element.addEventListener('focus', () => { element.dataset.before = element.value; });
    element.addEventListener('change', () => {
        if (!allowDiscard()) { element.value = element.dataset.before || ''; return; }
        element.dataset.before = element.value;
        state.page = 1;
        if (key === 'year') { loadYear(); return; }
        if (key === 'department' || key === 'regulation') syncFilters();
        loadWorkspace({ resetSection: key !== 'section' });
    });
}

let searchTimer;
controls.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        if (state.edited.size) { busyMessage('Save or discard draft edits before searching.'); return; }
        state.page = 1;
        loadWorkspace();
    }, 250);
});
$('ce-prev').addEventListener('click', () => { if (allowDiscard()) { state.page -= 1; loadWorkspace(); } });
$('ce-next').addEventListener('click', () => { if (allowDiscard()) { state.page += 1; loadWorkspace(); } });
document.addEventListener('keydown', event => {
    if (state.view !== 'marks' || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    if (!$('ce-save').disabled && !$('ce-save').hidden) $('ce-save').click();
});
window.addEventListener('beforeunload', event => { if (state.edited.size) { event.preventDefault(); event.returnValue = ''; } });

async function init() {
    const legacyView = query.get('view');
    if (state.view === 'analysis' && ['marks', 'publication'].includes(legacyView)) {
        const url = new URL(viewPages[legacyView], location.href);
        query.delete('view');
        url.search = query.toString();
        location.replace(url);
        return;
    }
    busyMessage('Loading academic years…');
    try {
        const data = await apiClient.get('/college-academics');
        const years = data.academic_years || [];
        select(controls.year, years, 'Select year', query.get('academic_year') || years[0]);
        await loadYear({ preferred: query.get('offering_id') || '' });
    } catch (error) {
        busyMessage(error.message, true);
        render();
    }
}
init();
