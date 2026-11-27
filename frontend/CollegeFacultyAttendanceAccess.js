import { apiClient } from './common/common.js';
import { renderCollegeTable } from './college-academic-ui.js';

const endpoint = '/college-academics/faculty-attendance-access';
const form = document.getElementById('attendance-grant');
const department = document.getElementById('attendance-department');
const status = document.getElementById('attendance-status');
const table = document.getElementById('attendance-assignments');
let subjects = [];
let curricula = new Map();
let saving = false;

function options(select, entries) {
    const previous = select.value;
    select.replaceChildren(new Option('Select', ''), ...entries.map(([id, label]) => new Option(label, id)));
    if (entries.some(([id]) => String(id) === previous)) select.value = previous;
}

function filterSubjects() {
    options(form.elements.subject_id, subjects.filter(row => curricula.get(row.curriculum_id)?.department === department.value)
        .map(row => {
            const curriculum = curricula.get(row.curriculum_id);
            return [row.id, [row.code, row.title, curriculum.programme, curriculum.regulation, 'Term ' + row.semester].join(' · ')];
        }));
}

async function loadAssignments() {
    const data = await apiClient.get(endpoint);
    options(form.elements.user_id, data.faculty.map(row => [row.id, row.username]));
    options(form.elements.section, data.sections.map(section => [section, section]));
    renderCollegeTable(table, ['Faculty account', 'Department', 'Academic year', 'Section', 'Subject', 'Action'],
        data.assignments.map(row => {
            const revoke = document.createElement('button');
            revoke.type = 'button';
            revoke.className = 'ca-button secondary';
            revoke.textContent = 'Revoke';
            revoke.setAttribute('aria-label', 'Revoke ' + row.username + ' permission for ' + row.code + ', section ' + row.section + ', ' + row.academic_year);
            const { user_id, subject_id, academic_year, section } = row;
            revoke.addEventListener('click', () => save({ user_id, subject_id, academic_year, section, enabled: false }));
            return [row.username, row.department, row.academic_year, row.section, row.code + ' · ' + row.title, revoke];
        }), 'No faculty attendance permissions assigned.');
}

async function save(payload) {
    if (saving) return;
    saving = true;
    form.inert = table.inert = true;
    status.textContent = '';
    try {
        await apiClient.put(endpoint, payload);
        await loadAssignments();
        status.textContent = payload.enabled ? 'Attendance permission granted.' : 'Attendance permission revoked.';
    } catch (error) {
        status.textContent = error.message;
    } finally {
        saving = false;
        form.inert = table.inert = false;
    }
}

department.addEventListener('change', filterSubjects);
form.addEventListener('submit', event => {
    event.preventDefault();
    save({ ...Object.fromEntries(new FormData(form)), enabled: true });
});

async function initialise() {
    const data = await apiClient.get('/college-academics');
    subjects = data.subjects;
    curricula = new Map(data.curricula.map(row => [row.id, row]));
    const departments = [...new Set(data.curricula.map(row => row.department))].sort();
    options(department, departments.map(value => [value, value]));
    options(form.elements.academic_year, data.academic_years.map(value => [value, value]));
    filterSubjects();
    await loadAssignments();
    form.hidden = false;
}

initialise().catch(error => { status.textContent = error.message; });
