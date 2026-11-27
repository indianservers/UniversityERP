import { apiClient } from './common/common.js';
import { renderCollegeTable } from './college-academic-ui.js';

const endpoint = '/admin/school-promotion';
const node = id => document.getElementById(id);
const filters = node('promotion-context');
const fields = filters.elements;
const decisionForm = node('promotion-decisions');
const destinationCourse = node('promotion-class');
const destinationSection = node('promotion-section');
const labels = { promote: 'Promote', retain: 'Retain / repeat', dropout: 'Dropout', dismissed: 'Dismissed' };
let classes = [];
let cohort = null;
let decisions = [];
let loading = false;

function options(select, values) {
    const previous = select.value;
    select.replaceChildren(new Option('Select', ''), ...values.map(value => new Option(value, value)));
    if (values.includes(previous)) select.value = previous;
}

function sections(course, select) {
    options(select, classes.filter(row => row.course === course).map(row => row.section));
}

function status(message, error = false) {
    const box = node('attendance-status');
    box.textContent = message;
    box.hidden = !message;
    box.dataset.error = error;
}

function createDecision(student) {
    const choice = document.createElement('select');
    const reason = document.createElement('input');
    const leaving = document.createElement('input');
    choice.setAttribute('aria-label', 'Decision for ' + student.student_id);
    reason.setAttribute('aria-label', 'Reason for ' + student.student_id);
    leaving.setAttribute('aria-label', 'Leaving date for ' + student.student_id);
    choice.replaceChildren(new Option('Undecided', ''), ...Object.entries(labels).map(([value, label]) => new Option(label, value)));
    reason.placeholder = 'Reason';
    reason.maxLength = 255;
    leaving.type = 'date';
    const update = () => {
        reason.hidden = reason.disabled = !choice.value || choice.value === 'promote';
        reason.required = !reason.disabled;
        leaving.hidden = leaving.disabled = !['dropout', 'dismissed'].includes(choice.value);
        leaving.required = !leaving.disabled;
    };
    choice.addEventListener('change', update);
    update();
    decisions.push({ student, choice, reason, leaving, update });
    return [student.student_id, student.student_name || '—', student.admission_no || '—', choice, reason, leaving];
}

async function showHistory(year) {
    const result = await apiClient.get(endpoint + '/history?' + new URLSearchParams({ target_year: year }));
    renderCollegeTable(node('promotion-history'), ['Student', 'Previous placement', 'New placement', 'Decision', 'Reason', 'Leaving date', 'Applied by'],
        result.rows.map(row => [
            row.student_id + ' · ' + (row.student_name || '—'),
            [row.source_year, row.source_course, row.source_section].join(' · '),
            [row.target_year, row.target_course, row.target_section].filter(Boolean).join(' · '),
            labels[row.decision], row.reason || '—', row.leaving_date || '—', row.decided_by,
        ]), 'No decisions have been applied for this year.');
    node('promotion-audit').hidden = false;
}

async function loadRoster(context) {
    const result = await apiClient.get(endpoint + '/roster?' + new URLSearchParams(context));
    cohort = context;
    decisions = [];
    node('promotion-cohort').textContent = [context.course, context.section, context.source_year + ' → ' + context.target_year].join(' · ');
    options(destinationCourse, [...new Set(classes.map(row => row.course))].filter(course => course !== cohort.course));
    sections(destinationCourse.value, destinationSection);
    renderCollegeTable(node('promotion-roster'), ['Student ID', 'Student', 'Admission no.', 'Decision', 'Reason', 'Leaving date'],
        result.rows.map(createDecision), 'No unprocessed active students in this class and section.');
    decisionForm.querySelector('button[type=submit]').disabled = !decisions.length;
    node('default-promote').disabled = !decisions.length;
    node('promotion-review').hidden = false;
    await showHistory(context.target_year);
}

async function run(action) {
    if (loading) return;
    loading = true;
    filters.inert = node('promotion-review').inert = true;
    status('');
    try { await action(); } catch (error) { status(error.message, true); }
    finally {
        loading = false;
        filters.inert = node('promotion-review').inert = false;
    }
}

filters.addEventListener('change', event => {
    const name = event.target.name;
    if (cohort && Object.hasOwn(cohort, name) && event.target.value !== cohort[name]) {
        node('promotion-review').hidden = node('promotion-audit').hidden = true;
    }
});
fields.course.addEventListener('change', () => sections(fields.course.value, fields.section));
destinationCourse.addEventListener('change', () => sections(destinationCourse.value, destinationSection));
filters.addEventListener('submit', event => {
    event.preventDefault();
    run(() => loadRoster(Object.fromEntries(new FormData(filters))));
});
node('default-promote').addEventListener('click', () => {
    for (const row of decisions) {
        if (!row.choice.value) { row.choice.value = 'promote'; row.update(); }
    }
});
decisionForm.addEventListener('submit', event => {
    event.preventDefault();
    const rows = decisions.filter(row => row.choice.value).map(({ student, choice, reason, leaving }) => ({
        student_id: student.student_id, decision: choice.value, reason: reason.disabled ? '' : reason.value,
        target_course: choice.value === 'promote' ? destinationCourse.value || null : null,
        target_section: choice.value === 'promote' ? destinationSection.value || null : null,
        leaving_date: leaving.disabled ? null : leaving.value,
    }));
    if (!rows.length) return status('Select at least one decision.', true);
    if (rows.some(row => row.decision === 'promote' && (!row.target_course || !row.target_section))) {
        return status('Select the destination class and section for promoted students.', true);
    }
    const counts = Object.entries(labels).map(([id, label]) => [label, rows.filter(row => row.decision === id).length])
        .filter(([, total]) => total).map(([label, total]) => label + ': ' + total).join(', ');
    if (!window.confirm('Apply these decisions for ' + cohort.target_year + '? ' + counts)) return;
    run(async () => {
        const result = await apiClient.post(endpoint + '/apply', { ...cohort, rows });
        await loadRoster(cohort);
        status('Applied ' + result.applied + ' student decisions.');
    });
});

run(async () => {
    const data = await apiClient.get(endpoint + '/options');
    classes = data.classes;
    options(fields.source_year, data.years);
    options(fields.target_year, data.years);
    fields.target_year.value = data.current_year || '';
    options(fields.course, [...new Set(classes.map(row => row.course))]);
    sections('', fields.section);
    filters.hidden = false;
});
