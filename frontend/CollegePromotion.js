import { apiClient } from './common/common.js';
import { renderCollegeTable } from './college-academic-ui.js';

const api = '/college-academics/promotion';
const el = id => document.getElementById(id);
const ruleForm = el('promotion-rule-form');
const preview = el('promotion-preview');
const submission = el('promotion-submit');
const labels = { advance: 'Advance', repeat: 'Repeat term', hold: 'Hold', discontinue: 'Discontinue', complete: 'Programme completed' };
let data;
let context;
let decisions = [];
let currentBatch;
let busy = false;
const asForm = form => Object.fromEntries(new FormData(form));
const curriculumLabel = row => [row.department, row.programme, row.batch, row.regulation].filter(Boolean).join(' · ');

function options(select, entries, placeholder = 'Select') {
    const last = select.value;
    select.replaceChildren(...(placeholder ? [new Option(placeholder, '')] : []), ...entries.map(([id, label]) => new Option(label, id)));
    if (entries.some(([id]) => String(id) === last)) select.value = last;
}

function notify(message = '', failed = false) {
    const status = el('attendance-status');
    status.textContent = message;
    status.hidden = !message;
    status.dataset.error = failed;
}

async function run(action) {
    if (busy) return;
    busy = true;
    const panels = [...document.querySelectorAll('.college-attendance form, #promotion-batches, #promotion-batch-detail')];
    panels.forEach(panel => { panel.inert = true; });
    notify();
    try { await action(); } catch (error) { notify(error.message, true); }
    finally { panels.forEach(panel => { panel.inert = false; }); busy = false; }
}

function ruleLabel(row) {
    const course = data.curricula.find(item => item.id === row.curriculum_id);
    const unit = course.term_type === 'annual' ? 'Year' : 'Semester';
    return curriculumLabel(course) + ' · ' + unit + ' ' + row.source_term + ' → ' + (row.target_term || 'Completion') + ' · v' + row.version;
}

function ruleFields(resetTerm = false) {
    const f = ruleForm.elements;
    const subjects = data.subjects.filter(row => String(row.curriculum_id) === f.curriculum_id.value);
    const terms = [...new Set(subjects.map(row => row.semester))];
    options(f.source_term, terms.map(term => [term, term]));
    if (resetTerm) f.source_term.value = '';
    const source = Number(f.source_term.value);
    const destinations = terms.includes(source + 1) ? [[source + 1, 'Next term ' + (source + 1)]]
        : source && !terms.some(term => term > source) ? [[0, 'Programme completion']] : [];
    options(f.target_term, destinations);
    if (destinations.length === 1) f.target_term.value = String(destinations[0][0]);
    options(f.mandatory_passes, subjects.filter(row => row.semester <= source).map(row => [row.id, row.code + ' · ' + row.title]), '');
}

async function load() {
    data = await apiClient.get(api + '/options');
    el('promotion-rules').hidden = preview.hidden = !data.admin;
    el('promotion-registration').hidden = !data.admin;
    if (!data.admin) {
        el('promotion-home').href = './CollegePortal.html';
        el('promotion-home').textContent = 'Department portal';
    }
    options(ruleForm.elements.curriculum_id, data.curricula.map(row => [row.id, curriculumLabel(row)]));
    ruleFields();
    options(preview.elements.rule_id, data.rules.map(row => [row.id, ruleLabel(row)]));
    const years = data.years.map(year => [year, year]);
    options(preview.elements.source_year, years);
    options(preview.elements.target_year, years);
    options(preview.elements.section, data.sections.map(section => [section, section]), 'All sections');
    renderCollegeTable(el('promotion-batches'), ['Batch', 'Rule', 'Academic year', 'Status', 'Review'],
        data.batches.map(row => {
            const button = document.createElement('button');
            button.className = 'ca-button secondary';
            button.textContent = 'Open Batch ' + row.id;
            button.addEventListener('click', () => run(() => openBatch(row.id)));
            return [row.id, ruleLabel(row), row.source_year + ' → ' + row.target_year, row.status, button];
        }), 'No promotion batches in your scope.');
}

function evidence(row) {
    return [row.student_id, row.student_name, row.section, row.earned_credits, row.backlogs.map(item => item.code).join(', ') || '—', row.explanation];
}
const columns = ['Student ID', 'Student', 'Section', 'Earned credits', 'Backlogs', 'Eligibility'];

function renderPreview(rows) {
    decisions = rows.map(row => {
        const include = document.createElement('input');
        include.type = 'checkbox';
        include.checked = true;
        include.setAttribute('aria-label', 'Include ' + row.student_id);
        const decision = document.createElement('select');
        decision.setAttribute('aria-label', 'Decision for ' + row.student_id);
        options(decision, Object.entries(labels), '');
        decision.value = row.suggested === 'repeat' && context.source_year === context.target_year ? 'hold' : row.suggested;
        const reason = document.createElement('input');
        reason.setAttribute('aria-label', 'Reason for ' + row.student_id);
        reason.placeholder = 'Reason for override';
        reason.maxLength = 255;
        if (decision.value !== row.suggested) reason.value = 'Repeat requires a later academic year.';
        return { row, include, decision, reason };
    });
    renderCollegeTable(el('promotion-rows'), ['Include', ...columns, 'Decision', 'Reason'],
        decisions.map(({ row, include, decision, reason }) => [include, ...evidence(row), decision, reason]), 'No unprocessed students match this cohort.');
    submission.hidden = false;
    submission.querySelector('button').disabled = !rows.length;
}

async function openBatch(id) {
    const { batch, rule } = await apiClient.get(api + '/batches/' + id);
    currentBatch = batch;
    el('promotion-batch-heading').textContent = 'Batch ' + id + ' · ' + batch.status;
    el('promotion-batch-audit').textContent = [ruleLabel(rule), 'Submitted by ' + batch.created_by,
        batch.reviewed_by && 'Reviewed by ' + batch.reviewed_by, batch.applied_by && 'Applied by ' + batch.applied_by].filter(Boolean).join(' · ');
    renderCollegeTable(el('promotion-batch-rows'), [...columns, 'Decision', 'Reason'],
        batch.decisions.map(row => [...evidence(row), labels[row.decision], row.reason || '—']));
    el('review-batch').hidden = batch.status !== 'submitted';
    el('apply-batch').hidden = !data.admin || batch.status !== 'reviewed';
    el('promotion-batch-detail').hidden = false;
}

ruleForm.elements.curriculum_id.addEventListener('change', () => ruleFields(true));
ruleForm.elements.source_term.addEventListener('change', () => ruleFields());
ruleForm.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
        const values = asForm(ruleForm);
        const mandatory_passes = new FormData(ruleForm).getAll('mandatory_passes').map(Number);
        const result = await apiClient.post(api + '/rules', { ...values, mandatory_passes });
        await load();
        preview.elements.rule_id.value = String(result.id);
        notify('Saved progression rule version ' + result.version + '.');
    });
});
preview.addEventListener('change', event => {
    if (context && Object.hasOwn(context, event.target.name) && event.target.value !== context[event.target.name]) {
        submission.hidden = true;
    }
});
preview.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
        context = asForm(preview);
        const result = await apiClient.post(api + '/preview', context);
        renderPreview(result.rows);
    });
});
submission.addEventListener('submit', event => {
    event.preventDefault();
    const selected = decisions.filter(row => row.include.checked);
    if (!selected.length) return notify('Select at least one student.', true);
    run(async () => {
        const result = await apiClient.post(api + '/batches', { ...context, decisions: selected.map(({ row, decision, reason }) =>
            ({ source_enrolment_id: row.source_enrolment_id, decision: decision.value, reason: reason.value })) });
        submission.hidden = true;
        await load();
        await openBatch(result.id);
        notify('Submitted batch ' + result.id + ' for review.');
    });
});
el('select-promotion-rows').addEventListener('click', () => decisions.forEach(row => { row.include.checked = true; }));
el('clear-promotion-rows').addEventListener('click', () => decisions.forEach(row => { row.include.checked = false; }));
el('review-batch').addEventListener('click', () => run(async () => {
    await apiClient.post(api + '/batches/' + currentBatch.id + '/review', {});
    await load(); await openBatch(currentBatch.id);
    notify('Batch reviewed.');
}));
el('apply-batch').addEventListener('click', () => {
    if (!window.confirm('Apply this reviewed batch and create the next enrolments?')) return;
    run(async () => {
        const result = await apiClient.post(api + '/batches/' + currentBatch.id + '/apply', {});
        await load(); await openBatch(currentBatch.id);
        notify(Object.entries(result).map(([key, value]) => key + ': ' + value).join(' · '));
    });
});
run(load);
