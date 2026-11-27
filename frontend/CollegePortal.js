import { apiClient, getSchoolProfileCached, logoutAsync } from './common/common.js';
import { renderGradeStatement } from './college-exam-results.js';

const get = id => document.getElementById(id);
const status = get('portal-status');
const search = get('portal-search');
const year = get('portal-year');
const term = get('portal-term');
const pageSize = 24;
let rows = [];
let visiblePage = 1;

function el(tag, text = '', className = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
}

function termLabel(row) {
    return `${row.term_type === 'annual' ? 'Year' : 'Semester'} ${row.semester}`;
}

function labelledCell(primary, secondary) {
    const node = el('div', '', 'portal-cell');
    node.append(el('strong', primary));
    if (secondary) node.append(el('small', secondary));
    return node;
}

function renderEnrolments() {
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = rows.filter(row => {
        const label = [row.student_name, row.student_id, row.code, row.title, row.programme, row.lab_batch]
            .filter(Boolean).join(' ').toLowerCase();
        return (!year.value || row.academic_year === year.value)
            && (!term.value || termLabel(row) === term.value)
            && words.every(word => label.includes(word));
    });
    const start = (visiblePage - 1) * pageSize;
    get('portal-enrolment-count').textContent = `${filtered.length.toLocaleString()} ${filtered.length === 1 ? 'record' : 'records'}`;
    get('portal-enrolments').replaceChildren(...filtered.slice(start, start + pageSize).map(row => {
        const item = el('li', '', 'portal-table-row');
        item.append(
            labelledCell(row.student_name || row.student_id, row.student_id),
            labelledCell(row.title || row.code || 'Subjects pending', row.code || row.programme),
            labelledCell(termLabel(row), row.academic_year),
            labelledCell(row.lab_batch || '—'),
        );
        return item;
    }));
    get('portal-enrolment-empty').hidden = filtered.length > 0;
    get('portal-pagination').hidden = filtered.length <= pageSize;
    get('portal-prev').disabled = start === 0;
    get('portal-next').disabled = start + pageSize >= filtered.length;
    get('portal-range').textContent = `${Math.min(start + 1, filtered.length)}–${Math.min(start + pageSize, filtered.length)} of ${filtered.length}`;
}

function renderNotices(notices) {
    get('portal-notices').hidden = !notices.length;
    get('portal-notices-link').hidden = !notices.length;
    get('portal-notice-list').replaceChildren(...notices.map(notice => {
        const item = el('li', '', 'portal-notice');
        const heading = el('div', '', 'portal-notice-heading');
        heading.append(el('strong', `${notice.code} ${notice.title || ''}`.trim()),
            el('span', notice.eligibility.replaceAll('_', ' '), `campus-badge ${notice.eligibility === 'condoned' ? 'campus-badge-good' : 'campus-badge-warning'}`));
        item.append(heading, el('small', [notice.student_id, notice.academic_year,
            notice.percent == null ? '' : `${notice.percent}% attendance`].filter(Boolean).join(' · ')));
        if (notice.reason) item.append(el('p', notice.reason));
        return item;
    }));
}

function renderOverview(notices, results, isHead) {
    const stats = isHead
        ? [['Students', new Set(rows.map(row => row.student_id)).size, 'ph-users'], ['Subjects represented', new Set(rows.filter(row => row.code).map(row => row.code)).size, 'ph-books'], ['Attendance notices', notices.length, 'ph-bell']]
        : [['Cumulative GPA', results?.cumulative.gpa ?? '—', 'ph-chart-line-up'], ['Credits earned', results?.cumulative.earned_credits ?? '—', 'ph-medal'], ['Attendance notices', notices.length, 'ph-bell']];
    get('portal-overview').replaceChildren(...stats.map(([label, value, icon]) => {
        const card = el('article', '', 'portal-metric');
        const symbol = el('i', '', `ph ${icon}`);
        symbol.setAttribute('aria-hidden', 'true');
        card.append(symbol, el('span', label), el('strong', typeof value === 'number' ? value.toLocaleString() : value));
        return card;
    }));
    get('portal-overview').hidden = false;
}

for (const [control, event] of [[search, 'input'], [year, 'change'], [term, 'change']]) {
    control.addEventListener(event, () => { visiblePage = 1; renderEnrolments(); });
}
get('portal-prev').addEventListener('click', () => { if (visiblePage > 1) { visiblePage -= 1; renderEnrolments(); } });
get('portal-next').addEventListener('click', () => { visiblePage += 1; renderEnrolments(); });
get('logout').addEventListener('click', async () => {
    const button = get('logout');
    button.disabled = true;
    try { await logoutAsync(); }
    catch (error) { status.textContent = error.message; button.disabled = false; }
});

try {
    const [{ rows: records, attendance_notices: notices = [], exam_results: results }, identity, profile] = await Promise.all([
        apiClient.get('/college-academics/portal'),
        apiClient.get('/auth/verify').catch(() => ({})),
        getSchoolProfileCached().catch(() => ({})),
    ]);
    rows = records || [];
    const isHead = identity.role === 'college_hod';
    get('portal-attendance-report').hidden = !isHead;
    get('portal-attendance-alerts').hidden = !isHead;
    get('portal-department-reports').hidden = !isHead;
    get('portal-exam-applications').hidden = isHead;
    get('portal-promotion-link').hidden = !isHead;
    get('portal-term-registration').hidden = isHead;
    const institution = profile.school_name || profile.name || '';
    get('portal-role').textContent = institution || (isHead ? 'Department access' : 'Student access');
    get('portal-heading').textContent = isHead ? `${rows[0]?.department || 'Department'} overview` : rows[0]?.student_name || 'Your college records';
    get('portal-intro').textContent = isHead ? 'Find students, subject enrolments and attendance cases for your department.'
        : [rows[0]?.student_id, rows[0]?.programme].filter(Boolean).join(' · ') || 'Your semester records and published results.';
    status.textContent = rows.length ? '' : 'No enrolments are available for your account.';
    get('portal-shortcuts').hidden = false;
    get('portal-enrolment-panel').hidden = !rows.length;
    if (rows.length) renderOverview(notices, results, isHead);
    Array.from(new Set(rows.map(row => row.academic_year).filter(Boolean))).sort().reverse().forEach(value => year.add(new Option(value, value)));
    Array.from(new Set(rows.map(termLabel))).forEach(value => term.add(new Option(value, value)));
    renderEnrolments();
    renderNotices(notices);
    if (results) {
        get('portal-results').hidden = false;
        get('portal-results-link').hidden = false;
        renderGradeStatement(get('portal-grade-statement'), results);
    }
} catch (error) {
    status.textContent = error.message;
    status.dataset.state = 'error';
}
