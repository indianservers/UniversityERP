import { apiClient } from './common/common.js';
import { renderCollegeTable } from './college-academic-ui.js';

const endpoint = '/college-academics/attendance-oversight-mappings';
const form = document.getElementById('role-mapping');
const fields = form.elements;
const table = document.getElementById('attendance-role-table');
const status = document.getElementById('attendance-status');
const kinds = {
    principal: ['Principal', ['staff', 'faculty'], 'All college attendance reports and eligibility decisions.'],
    hod: ['Head of department', ['faculty', 'college_hod'], 'Department attendance reports and eligibility decisions.'],
    class_teacher: ['Class teacher', ['faculty'], 'Read attendance reports for the selected curriculum, year, and section.'],
    mentor: ['Mentor', ['faculty'], 'Read attendance for the assigned student. The mentor may be from any department.'],
};
let accounts = [];
let curricula = new Map();
let saving = false;

function options(select, entries) {
    const previous = select.value;
    select.replaceChildren(new Option('Select', ''), ...entries.map(([id, label]) => new Option(label, id)));
    if (entries.some(([id]) => String(id) === previous)) select.value = previous;
}

function showStatus(message, error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.dataset.error = error;
}

function updateScope() {
    const kind = fields.scope_type.value;
    const [, roles, description] = kinds[kind];
    document.getElementById('role-scope-description').textContent = description;
    options(fields.user_id, accounts.filter(row => roles.includes(row.role))
        .map(row => [row.id, row.username]));
    for (const label of form.querySelectorAll('[data-scope]')) {
        const relevant = label.dataset.scope === kind;
        label.hidden = !relevant;
        const input = label.querySelector('input,select');
        input.required = relevant;
        input.disabled = !relevant;
    }
}

function curriculumLabel(row) {
    return row ? [row.department, row.programme, row.batch, row.regulation].filter(Boolean).join(' · ') : '—';
}

async function loadMappings() {
    const data = await apiClient.get(endpoint);
    accounts = data.accounts;
    options(fields.section, data.sections.map(section => [section, section]));
    updateScope();
    const rows = data.mappings.map(row => {
        const { user_id, scope_type, curriculum_id, academic_year, target } = row;
        const revoke = document.createElement('button');
        revoke.type = 'button';
        revoke.className = 'ca-button secondary';
        revoke.textContent = 'Revoke';
        revoke.setAttribute('aria-label', 'Revoke ' + kinds[scope_type][0] + ' mapping for ' + row.username);
        revoke.addEventListener('click', () => save({ user_id, scope_type, curriculum_id, academic_year, target, enabled: false }));
        const scope = scope_type === 'principal' ? 'All college students' : scope_type === 'class_teacher'
            ? [curriculumLabel(curricula.get(curriculum_id)), academic_year, 'Section ' + target].join(' · ')
            : scope_type === 'mentor' ? [target, row.student_name].filter(Boolean).join(' · ') : target;
        return [row.username, kinds[scope_type][0], scope, revoke];
    });
    rows.push(...data.portal_hods.map(row => [row.username, 'Head of department', row.department, 'From college portal assignment']));
    renderCollegeTable(table, ['Account', 'Responsibility', 'Scope', 'Action'], rows, 'No attendance mappings assigned.');
}

async function save(payload) {
    if (saving) return;
    saving = true;
    form.inert = table.inert = true;
    showStatus('');
    try {
        await apiClient.put(endpoint, payload);
        await loadMappings();
        showStatus(payload.enabled ? 'Attendance mapping saved.' : 'Attendance mapping revoked.');
    } catch (error) {
        showStatus(error.message, true);
    } finally {
        saving = false;
        form.inert = table.inert = false;
    }
}

fields.scope_type.addEventListener('change', updateScope);
form.addEventListener('submit', event => {
    event.preventDefault();
    const { user_id, scope_type, curriculum_id, academic_year, department, section, student_id } = Object.fromEntries(new FormData(form));
    save({ user_id, scope_type, curriculum_id, academic_year, target: department || section || student_id || '', enabled: true });
});

async function initialise() {
    const data = await apiClient.get('/college-academics');
    curricula = new Map(data.curricula.map(row => [row.id, row]));
    options(fields.curriculum_id, data.curricula.map(row => [row.id, curriculumLabel(row)]));
    options(fields.academic_year, data.academic_years.map(year => [year, year]));
    const departments = [...new Set(data.curricula.map(row => row.department))].sort();
    options(fields.department, departments.map(department => [department, department]));
    await loadMappings();
    form.hidden = false;
}

initialise().catch(error => showStatus(error.message, true));
