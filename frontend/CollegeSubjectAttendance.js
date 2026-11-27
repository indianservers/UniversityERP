import { apiClient, getSessionUserCached } from './common/common.js';
import { renderCollegeTable } from './college-academic-ui.js';
import { attendanceAnalysis, attendanceTrends } from './college-attendance-analysis.js';

const endpoint = '/college-academics';
const el = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const [year, curriculum, term, subject, date, session] = ['academic-year', 'curriculum', 'term', 'subject', 'session-date', 'session'].map(el);
const rosterForm = el('roster-form');
const policyForm = el('attendance-policy');
const decisionForm = el('eligibility-decision');
const rosterSection = el('roster-section');
const reportSection = el('report-section');
const status = el('attendance-status');
const states = { present: 'Present', absent: 'Absent', duty_leave: 'Duty leave' };
let data;
let sessions = [];
let roster = [];
let report = [];
let reportDetails = { sessions: [], marks: [] };
let exportData;
let sessionPage = 0;
let facultyMode = false;
let oversightMode = false;
let decisionEnrolments = new Set();
const mode = document.body.dataset.attendanceView;
let request = 0;
let working = false;

function notify(message = '', error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.dataset.error = error;
}

function options(select, rows, label, placeholder) {
    const previous = select.value;
    select.replaceChildren(new Option(placeholder, ''), ...rows.map(row => new Option(label(row), row.id)));
    if (rows.some(row => String(row.id) === previous)) select.value = previous;
}

function summary(id, entries) {
    el(id).replaceChildren(...entries.map(([label, value]) => {
        const card = document.createElement('div');
        const title = document.createElement('small');
        const total = document.createElement('strong');
        title.textContent = label;
        total.textContent = value;
        card.append(title, total);
        return card;
    }));
}

function sectionOptions(select, rows) {
    const values = [...new Set(rows.map(row => row.section).filter(Boolean))].sort();
    options(select, values.map(id => ({ id })), ({ id }) => id, 'All sections');
    if (query.has('section') && values.includes(query.get('section'))) {
        select.value = query.get('section');
        query.delete('section');
    }
}

function badge(value) {
    const label = document.createElement('span');
    label.className = 'ca-pill';
    label.dataset.state = value;
    label.textContent = String(value || '—').replaceAll('_', ' ');
    return label;
}

function scopedSubjects() {
    return data.subjects.filter(row => (!curriculum.value || String(row.curriculum_id) === curriculum.value)
        && (!term.value || String(row.semester) === term.value));
}

function updateScopes() {
    const subjects = data.subjects.filter(row => !curriculum.value || String(row.curriculum_id) === curriculum.value);
    const terms = [...new Set(subjects.map(row => Number(row.semester)))].sort((a, b) => a - b);
    const selected = data.curricula.find(row => String(row.id) === curriculum.value);
    options(term, terms.map(id => ({ id })), row => `${selected?.term_type === 'annual' ? 'Year' : selected ? 'Semester' : 'Term'} ${row.id}`, 'All terms');
    options(subject, scopedSubjects(), row => `${row.code} · ${row.title}`, 'All subjects');
}

function updateUrl() {
    const params = new URLSearchParams({ academic_year: year.value });
    for (const [key, field] of Object.entries({ curriculum_id: curriculum, term, subject_id: subject, session_date: date, session_id: session })) {
        if (field?.value) params.set(key, field.value);
    }
    const section = rosterSection?.value || reportSection?.value;
    if (section) params.set('section', section);
    history.replaceState(null, '', `?${params}`);
    el('teaching-link').href = `./CollegeAcademics.html?${new URLSearchParams({ view: 'teaching', academic_year: year.value })}`;
    document.querySelectorAll('[data-tab]').forEach(link => {
        const target = new URL(link.dataset.tab === 'report' ? './CollegeSubjectAttendanceReport.html' : './CollegeSubjectAttendance.html', location.href);
        target.search = params;
        if (link.dataset.tab === 'report') {
            target.searchParams.delete('session_date');
            target.searchParams.delete('session_id');
        }
        link.href = target.href;
        if (link.dataset.tab === mode) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
}

function matching(text, search) {
    return search.trim().toLowerCase().split(/\s+/).every(token => text.toLowerCase().includes(token));
}

function attendanceInputs() {
    return [...el('student-roster').querySelectorAll('select')];
}

function filterRoster() {
    const search = el('student-search').value;
    let visible = 0;
    attendanceInputs().forEach(input => {
        const row = input.closest('tr');
        row.hidden = Boolean(rosterSection.value && row.cells[2].textContent !== rosterSection.value)
            || !matching(`${row.cells[0].textContent} ${row.cells[1].textContent}`, search);
        if (!row.hidden) visible++;
    });
    el('roster-hint').textContent = visible === roster.length ? '' : `Showing ${visible} of ${roster.length} students. Saving includes the full roster.`;
    el('roster-hint').hidden = visible === roster.length;
    el('mark-present').disabled = el('mark-filtered-absent').disabled = !visible;
}

function updateRosterSummary() {
    const marks = attendanceInputs().map(input => input.value);
    summary('roster-summary', [
        ['Enrolled', roster.length],
        ...Object.entries(states).map(([value, label]) => [label, marks.filter(mark => mark === value).length]),
        ['Unmarked', marks.filter(mark => !mark).length],
    ]);
    el('save-attendance').disabled = working || !marks.length || marks.some(mark => !mark);
}

async function loadRoster(message = '') {
    const id = session.value;
    const current = ++request;
    updateUrl();
    rosterForm.hidden = true;
    if (!id) return;
    const sessionApi = facultyMode ? 'attendance-workspace/sessions' : 'teaching';
    const response = await apiClient.get(`${endpoint}/${sessionApi}/${id}`);
    if (current !== request) return;
    roster = response.roster;
    const state = response.session.status;
    const editable = state === 'scheduled' || state === 'held';
    const correction = state === 'held';
    el('session-state').replaceWith(Object.assign(badge(state), { id: 'session-state' }));
    el('correction-field').hidden = !correction;
    rosterForm.elements.reason.value = '';
    rosterForm.elements.reason.required = correction;
    el('save-attendance').hidden = !editable;
    el('save-attendance').value = correction ? 'correction' : 'held';
    el('save-attendance').textContent = correction ? 'Save Correction' : 'Save Attendance';
    el('cancel-session').hidden = facultyMode || state !== 'scheduled';
    el('mark-present').hidden = el('mark-filtered-absent').hidden = !editable || !roster.length;
    el('student-search').value = '';
    sectionOptions(rosterSection, roster);
    renderCollegeTable(el('student-roster'), ['Student ID', 'Student name', 'Section', 'Attendance'], roster.map(row => {
        const field = document.createElement('select');
        field.name = String(row.id);
        field.disabled = !editable;
        field.required = editable;
        field.setAttribute('aria-label', `Attendance for ${row.student_id}`);
        options(field, Object.entries(states).map(([id, label]) => ({ id, label })), entry => entry.label, 'Unmarked');
        field.value = row.status || '';
        field.dataset.state = field.value;
        return [row.student_id, row.student_name || '—', row.section || '—', field];
    }), state === 'cancelled' ? 'This session was cancelled.' : 'No registered students for this session.');
    el('session-audit').hidden = true;
    rosterForm.hidden = false;
    filterRoster();
    updateUrl();
    updateRosterSummary();
    if (message) notify(message);
    if (facultyMode) return;
    const { events } = await apiClient.get(`${endpoint}/teaching/${id}/audit`);
    if (current !== request || !events.length) return;
    el('session-audit').querySelector('ul').replaceChildren(...events.map(event => {
        const row = document.createElement('li');
        row.textContent = [event.created_at, event.actor, event.event.replaceAll('_', ' '), event.reason].filter(Boolean).join(' · ');
        return row;
    }));
    el('session-audit').hidden = false;
}

function showSessions(selected = session.value) {
    const subjects = new Set(scopedSubjects().map(row => String(row.id)));
    const scoped = sessions.filter(row => subjects.has(String(row.subject_id)) && (!subject.value || String(row.subject_id) === subject.value));
    options(session, scoped, row => [row.session_date, `Period ${row.period}`, row.code, row.target_section, row.batch_name || row.faculty_name, row.status]
        .filter(Boolean).join(' · '), 'Select a teaching session');
    session.value = scoped.some(row => String(row.id) === selected) ? selected : (scoped.length === 1 ? String(scoped[0].id) : '');
    el('session-hint').textContent = scoped.length ? `${scoped.length} session(s) for the selected filters.` : 'No teaching sessions for the selected filters.';
}

async function loadSessions(selected) {
    const current = ++request;
    const params = new URLSearchParams({ academic_year: year.value });
    if (date.value) params.set('session_date', date.value);
    rosterForm.hidden = true;
    sessions = [];
    showSessions();
    if (!year.value) return;
    el('session-hint').textContent = 'Loading teaching sessions…';
    const sessionApi = facultyMode ? 'attendance-workspace/sessions' : 'teaching';
    const response = await apiClient.get(`${endpoint}/${sessionApi}?${params}`);
    if (current !== request) return;
    sessions = response.sessions;
    showSessions(selected);
    await loadRoster();
}

const reportIdentity = ['Student ID', 'Student name', 'Section', 'Lab batch', 'Subject'];
const percent = value => value == null ? '—' : `${Number(value).toFixed(2)}%`;
const studentColumns = row => [row.student_id, row.student_name, row.section, row.lab_batch, `${row.code} · ${row.title}`];
const sessionLabel = item => `${item.session_date} · P${item.period}${item.lab_batch ? ` · ${item.lab_batch}` : ''}`;
const today = () => {
    const now = new Date();
    return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function sessionState(item) {
    if (!item) return '—';
    if (item.status === 'cancelled') return 'Cancelled';
    if (item.status === 'held') return states[item.mark];
    if (item.mark) return `${states[item.mark]} (submitted, session open)`;
    return item.session_date <= today() ? 'Awaiting submission' : 'Scheduled';
}

function studentHistory(row) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ca-button secondary';
    button.textContent = row.student_name || row.student_id;
    button.addEventListener('click', () => {
        el('student-session-title').textContent = `${row.student_name || row.student_id} · ${row.code}`;
        renderCollegeTable(el('student-session-history'), ['Date', 'Period', 'Lab batch', 'Attendance'],
            row.window.map(item => [item.session_date, item.period, item.lab_batch, sessionState(item)]));
        el('student-session-dialog').showModal();
    });
    return button;
}

function reportGrid(rows, view, cutoff) {
    el('session-grid-pages').hidden = true;
    if (view === 'sessions') {
        const subjects = new Map(rows.map(row => [row.subject_id, row.code]));
        const sessions = [...new Map(rows.flatMap(row => row.window.map(item => [item.id, item]))).values()]
            .sort((a, b) => a.session_date.localeCompare(b.session_date) || a.period - b.period || a.id - b.id);
        const mapped = rows.map(row => ({ row, byId: new Map(row.window.map(item => [item.id, item])) }));
        const grid = columns => ({
            headings: [...reportIdentity, ...columns.map(item => `${subjects.get(item.subject_id)} · ${sessionLabel(item)}`)],
            values: mapped.map(({ row, byId }) => [...studentColumns(row), ...columns.map(item => sessionState(byId.get(item.id)))]),
        });
        sessionPage = Math.max(0, Math.min(sessionPage, Math.ceil(sessions.length / 20) - 1));
        const start = sessionPage * 20;
        el('session-grid-pages').hidden = sessions.length <= 20;
        el('session-grid-prev').disabled = start === 0;
        el('session-grid-next').disabled = start + 20 >= sessions.length;
        el('session-grid-range').textContent = `Sessions ${start + 1}–${Math.min(start + 20, sessions.length)} of ${sessions.length}`;
        return { ...grid(sessions.slice(start, start + 20)), download: () => grid(sessions) };
    }
    if (view === 'trends') {
        const byLab = el('trend-group').value === 'lab';
        const groups = attendanceTrends(rows, row => `${row.code} · ${byLab ? row.lab_batch || 'No lab batch' : row.section || 'No section'}`);
        const headings = ['Week starting', byLab ? 'Subject / Lab batch' : 'Subject / Section', 'Classes held', 'Student marks', 'Attendance'];
        const values = groups.map(item => [item.week, item.group, item.sessions.size, item.marks, percent(item.attended * 100 / item.marks)]);
        const display = values.map(([week, group, held, marks, rate], index) => {
            const chart = document.createElement('span');
            const meter = document.createElement('meter');
            meter.className = 'ca-trend-meter';
            meter.max = 100;
            meter.value = groups[index].attended * 100 / marks;
            meter.setAttribute('aria-label', 'Weekly attendance');
            chart.append(meter, rate);
            return [week, group, held, marks, chart];
        });
        return { headings, values, display };
    }
    if (view === 'shortages') {
        const shortages = rows.filter(row => row.needed > 0).sort((a, b) => b.needed - a.needed || b.missed - a.missed);
        return {
            headings: [...reportIdentity, 'Subject attendance through cutoff', 'Minimum', 'Consecutive absences in date range',
                'Classes needed', 'Future scheduled classes', 'Recovery'],
            values: shortages.map(row => [...studentColumns(row), percent(row.cutoffTotals.percent), percent(row.minimum_percent),
                row.missed, Number.isFinite(row.needed) ? row.needed : 'Impossible', row.remaining,
                !Number.isFinite(row.needed) ? 'Cannot reach minimum' : !row.remaining ? 'Schedule unavailable'
                    : row.needed > row.remaining ? 'Needs more classes than currently scheduled' : 'Can recover on current schedule']),
        };
    }
    if (view === 'eligibility') {
        return {
            headings: [...reportIdentity, 'Subject attendance through cutoff', 'Term aggregate', 'Minimum', 'Rule', 'Cutoff', 'Decision', 'Decision reason'],
            values: rows.map(row => [...studentColumns(row), percent(row.cutoffTotals.percent),
                row.calculation_scope === 'aggregate' ? percent(row.eligibilityPercent) : '—', percent(row.minimum_percent),
                row.minimum_percent == null ? 'Policy missing' : row.calculation_scope === 'aggregate' ? 'Term aggregate' : 'Per subject',
                cutoff || 'Latest recorded', row.eligibility, row.reason]),
        };
    }
    const headings = [...reportIdentity, 'Held', 'Present', 'Absent', 'Duty leave', 'Subject attendance', 'Minimum', 'Eligibility'];
    const values = rows.map(row => [...studentColumns(row), row.held, row.present, row.absent, row.duty_leave,
        percent(row.percent), percent(row.minimum_percent), row.eligibility]);
    const display = values.map(([id, , ...cells], index) => [id, studentHistory(rows[index]), ...cells.slice(0, -1), badge(cells.at(-1))]);
    return { headings, values, display };
}

function showReport() {
    const from = el('report-from').value;
    const to = el('report-to').value;
    const cutoff = el('report-cutoff').value;
    const view = el('report-view').value;
    const currentDay = today();
    const lab = el('report-lab');
    const ids = new Set(scopedSubjects().map(row => String(row.id)));
    const scoped = attendanceAnalysis(report, reportDetails, { from, to, cutoff, today: currentDay }).filter(row =>
        ids.has(String(row.subject_id)) && (!subject.value || subject.value === String(row.subject_id))
        && (!reportSection.value || row.section === reportSection.value));
    const labs = new Map(scoped.filter(row => row.lab_batch_id).map(row => [row.lab_batch_id, row.lab_batch]));
    options(lab, [...labs].map(([id, name]) => ({ id, name })), row => row.name, 'All lab batches');
    const group = scoped.filter(row => !lab.value || String(row.lab_batch_id) === lab.value);
    const validRange = !from || !to || from <= to;
    const filteredReport = validRange ? group.filter(row =>
        (!el('report-state').value || row.eligibility === el('report-state').value)
        && matching([row.student_id, row.student_name, row.code, row.title].join(' '), el('report-search').value)) : [];
    const held = new Set();
    const pending = new Set();
    let marks = 0;
    let attended = 0;
    for (const row of filteredReport) {
        marks += row.held;
        attended += row.attended;
        for (const item of row.window) {
            if (item.status === 'held') held.add(item.id);
            if (item.status === 'scheduled' && !item.mark && item.session_date <= currentDay) pending.add(item.id);
        }
    }
    summary('report-summary', [
        ['Students', new Set(filteredReport.map(row => row.student_id)).size],
        ['Classes held', held.size], ['Awaiting submission', pending.size],
        ['Average attendance', percent(marks ? attended * 100 / marks : null)],
        ['Students below minimum at cutoff', new Set(filteredReport.filter(row => row.needed > 0).map(row => row.student_id)).size],
    ]);
    const decisionRows = oversightMode ? filteredReport.filter(row => decisionEnrolments.has(row.enrolment_id)) : filteredReport;
    options(decisionForm.elements.registration, decisionRows.map(row => ({ ...row, id: `${row.enrolment_id}:${row.subject_id}` })),
        row => [row.student_id, row.student_name, row.code, row.eligibility].filter(Boolean).join(' · '), 'Select student and subject');
    decisionForm.querySelector('button').disabled = !decisionRows.length;
    exportData = reportGrid(filteredReport, view, cutoff);
    exportData.minimum = [...new Set(filteredReport.map(row => percent(row.minimum_percent)))].join(', ');
    el('trend-group-field').hidden = view !== 'trends';
    el('export-report').disabled = !exportData.values.length;
    el('report-context').textContent = validRange
        ? `Class activity uses the date range. Shortages and eligibility use attendance through ${cutoff || 'the latest recorded class'}. Saved decisions apply to cutoff previews.`
        : 'Choose a From date on or before the To date.';
    renderCollegeTable(el('attendance-report'), exportData.headings, exportData.display || exportData.values,
        curriculum.value ? 'No records match the selected filters.' : 'Select a curriculum to view subject attendance.');
}

async function loadReport(message = '') {
    const current = ++request;
    const context = { academic_year: year.value, curriculum_id: curriculum.value };
    const selectedLab = el('report-lab').value;
    el('report-settings').hidden = true;
    decisionEnrolments = new Set();
    report = [];
    reportDetails = { sessions: [], marks: [] };
    showReport();
    if (!context.academic_year || !context.curriculum_id) {
        sectionOptions(reportSection, []);
        return;
    }
    const route = oversightMode ? 'attendance-oversight/report' : 'attendance-eligibility';
    const params = new URLSearchParams(context);
    const [result, details] = await Promise.all([
        apiClient.get(`${endpoint}/${route}?${params}`),
        apiClient.get(`${endpoint}/attendance-report/sessions?${params}`),
    ]);
    if (current !== request) return;
    report = result.rows;
    reportDetails = details;
    decisionEnrolments = new Set(result.decision_enrolments || []);
    sectionOptions(reportSection, report);
    policyForm.elements.minimum_percent.value = result.policy?.minimum_percent ?? '';
    policyForm.elements.duty_leave_counts.checked = result.policy ? Boolean(result.policy.duty_leave_counts) : true;
    policyForm.elements.calculation_scope.value = result.policy?.calculation_scope || 'subject';
    policyForm.elements.reason.value = '';
    decisionForm.elements.reason.value = '';
    policyForm.closest('details').hidden = oversightMode;
    decisionForm.closest('details').hidden = oversightMode && !decisionEnrolments.size;
    el('report-settings').hidden = oversightMode && !decisionEnrolments.size;
    showReport();
    if (selectedLab && Array.from(el('report-lab').options).some(option => option.value === selectedLab)) {
        el('report-lab').value = selectedLab;
        showReport();
    }
    updateUrl();
    if (message) notify(message);
}

function refreshScope(resetSession = false) {
    updateScopes();
    if (resetSession && session) session.value = '';
    updateUrl();
    notify();
    if (mode === 'report') run(() => loadReport());
    else run(() => loadSessions(session.value));
}

async function run(action) {
    try { await action(); } catch (error) { notify(error.message, true); }
}

function markRoster(value, visibleOnly = false) {
    for (const input of attendanceInputs()) {
        if (input.disabled || (visibleOnly && input.closest('tr').hidden)) continue;
        input.value = value;
        input.dataset.state = value;
    }
    updateRosterSummary();
}

async function persist(form, action) {
    if (working) return;
    working = true;
    const buttons = Array.from(form.querySelectorAll('button'));
    const previous = buttons.map(button => button.disabled);
    buttons.forEach(button => { button.disabled = true; });
    notify();
    try { await action(); } catch (error) { notify(error.message, true); }
    finally {
        working = false;
        buttons.forEach((button, index) => { button.disabled = previous[index]; });
        if (form === rosterForm) updateRosterSummary();
    }
}

for (const field of [year, curriculum, term, subject, date].filter(Boolean)) field.addEventListener('change', () => {
    if (!data) return;
    if (field === year && oversightMode) {
        populateCurricula();
        term.value = '';
        subject.value = '';
    }
    if (field === curriculum) term.value = '';
    if (field === curriculum || field === term) subject.value = '';
    if (mode === 'report' && (field === subject || field === term)) {
        updateScopes();
        showReport();
        updateUrl();
    } else refreshScope(true);
});
session?.addEventListener('change', () => { notify(); run(() => loadRoster()); });
el('student-search')?.addEventListener('input', filterRoster);
el('student-roster')?.addEventListener('change', event => {
    event.target.dataset.state = event.target.value;
    updateRosterSummary();
});
el('mark-present')?.addEventListener('click', () => markRoster('present', true));
el('mark-filtered-absent')?.addEventListener('click', () => markRoster('absent', true));
el('report-search')?.addEventListener('input', showReport);
el('report-state')?.addEventListener('change', showReport);
for (const id of ['report-from', 'report-to', 'report-cutoff', 'report-view', 'report-lab', 'trend-group']) {
    el(id)?.addEventListener('change', () => { sessionPage = 0; showReport(); });
}
el('session-grid-prev')?.addEventListener('click', () => { sessionPage--; showReport(); });
el('session-grid-next')?.addEventListener('click', () => { sessionPage++; showReport(); });
rosterSection?.addEventListener('change', () => { filterRoster(); updateUrl(); });
reportSection?.addEventListener('change', () => { showReport(); updateUrl(); });
el('export-report')?.addEventListener('click', () => {
    const cell = value => {
        const text = String(value ?? '');
        return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
    };
    const { headings, values } = exportData.download?.() || exportData;
    const selection = field => field.selectedOptions[0]?.textContent || 'All';
    const metadata = [
        ['Academic year', year.value], ['Curriculum', selection(curriculum)], ['Semester / year', selection(term)],
        ['Subject', selection(subject)], ['Section', selection(reportSection)], ['Lab batch', selection(el('report-lab'))],
        ['From', el('report-from').value || 'Start'], ['To', el('report-to').value || 'Latest'],
        ['Eligibility cutoff', el('report-cutoff').value || 'Latest recorded'],
        ['Minimum attendance', exportData.minimum],
    ];
    const csv = [...metadata, [], headings, ...values].map(row => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `subject-attendance-${el('report-view').value}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});
rosterForm?.addEventListener('submit', event => {
    event.preventDefault();
    const id = session.value;
    const action = event.submitter?.value;
    if (!id || !action) return;
    if (action === 'cancelled' && !window.confirm('Cancel this teaching session?')) return;
    const reason = rosterForm.elements.reason.value.trim();
    const marks = Object.fromEntries(attendanceInputs().map(input => [input.name, input.value]));
    persist(rosterForm, async () => {
        const correction = action === 'correction';
        const sessionApi = facultyMode ? 'attendance-workspace/sessions' : 'teaching';
        const result = await apiClient.post(`${endpoint}/${sessionApi}/${id}/${correction ? 'correction' : 'attendance'}`,
            correction ? { reason, marks } : { status: action, marks: action === 'cancelled' ? {} : marks });
        if (session.value !== id || mode !== 'marking') return;
        const selected = sessions.find(row => String(row.id) === id);
        if (selected && !correction) selected.status = result.status;
        showSessions(id);
        const notice = correction ? 'Attendance correction saved.' : action === 'cancelled' ? 'Session cancelled.'
            : facultyMode && result.status === 'scheduled'
                ? 'Attendance saved. The session stays scheduled until the remaining sections are marked.' : 'Attendance saved.';
        await loadRoster(notice);
    });
});
policyForm?.addEventListener('submit', event => {
    event.preventDefault();
    const fields = policyForm.elements;
    const context = { academic_year: year.value, curriculum_id: curriculum.value };
    persist(policyForm, async () => {
        await apiClient.post(`${endpoint}/attendance-policy/${context.curriculum_id}`, {
            academic_year: context.academic_year, minimum_percent: fields.minimum_percent.value,
            calculation_scope: fields.calculation_scope.value, duty_leave_counts: fields.duty_leave_counts.checked, reason: fields.reason.value.trim(),
        });
        if (mode === 'report' && year.value === context.academic_year && curriculum.value === context.curriculum_id) {
            await loadReport('Attendance policy saved.');
        }
    });
});
decisionForm?.addEventListener('submit', event => {
    event.preventDefault();
    const fields = decisionForm.elements;
    const [enrolment_id, subject_id] = fields.registration.value.split(':');
    const context = { academic_year: year.value, curriculum_id: curriculum.value };
    persist(decisionForm, async () => {
        await apiClient.post(`${endpoint}/${oversightMode ? 'attendance-oversight' : 'attendance-eligibility'}/decision`, {
            enrolment_id, subject_id, decision: fields.decision.value, reason: fields.reason.value.trim(),
        });
        if (mode === 'report' && year.value === context.academic_year && curriculum.value === context.curriculum_id) {
            await loadReport('Eligibility decision saved.');
        }
    });
});

function populateCurricula() {
    const curricula = oversightMode ? data.curricula.filter(row => row.academic_year === year.value) : data.curricula;
    options(curriculum, curricula, row => [row.department, row.regulation, row.batch, row.programme].filter(Boolean).join(' · '), 'Select curriculum');
    if (oversightMode && curricula.length === 1) curriculum.value = String(curricula[0].id);
}

async function initialise() {
    const requested = query.get('view');
    if ((requested === 'report' || requested === 'marking') && requested !== mode) {
        const target = new URL(requested === 'report' ? './CollegeSubjectAttendanceReport.html' : './CollegeSubjectAttendance.html', location.href);
        query.delete('view');
        target.search = query;
        location.replace(target.href);
        return;
    }
    const access = mode === 'marking' ? await apiClient.get(`${endpoint}/attendance-workspace`) : null;
    facultyMode = Boolean(access?.faculty);
    if (mode === 'marking') el('attendance-permissions-link').hidden = facultyMode;
    if (facultyMode) {
        el('teaching-link').hidden = true;
        document.querySelector('[data-tab="report"]').hidden = true;
        if (!access.academic_years.length) notify('Ask your college administrator to assign attendance permission.');
    }
    if (mode === 'report') {
        const user = await getSessionUserCached();
        oversightMode = user?.role !== 'admin';
        if (oversightMode) {
            const scoped = await apiClient.get(`${endpoint}/attendance-oversight`);
            data = { curricula: scoped.contexts, subjects: scoped.subjects,
                academic_years: [...new Set(scoped.contexts.map(row => row.academic_year))] };
            el('teaching-link').hidden = true;
            document.querySelector('[data-tab="marking"]').hidden = true;
            if (user?.role === 'college_hod') el('attendance-portal-link').hidden = false;
            if (!data.academic_years.length) notify('No student attendance is available in your assigned scope.');
        }
    }
    data ||= facultyMode ? access : await apiClient.get(endpoint);
    options(year, data.academic_years.map(id => ({ id })), row => row.id, 'Select academic year');
    year.value = data.academic_years.includes(query.get('academic_year')) ? query.get('academic_year') : data.academic_years[0] || '';
    populateCurricula();
    if (query.has('curriculum_id')) curriculum.value = query.get('curriculum_id');
    updateScopes();
    if (query.has('term')) term.value = query.get('term');
    updateScopes();
    if (query.has('subject_id')) subject.value = query.get('subject_id');
    if (date) date.value = query.get('session_date') || '';
    updateUrl();
    if (mode === 'report') await loadReport();
    else await loadSessions(query.get('session_id') || '');
}

run(initialise);
