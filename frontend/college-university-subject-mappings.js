import { apiClient } from './common/common.js';

const endpoint = '/college-academics/university-subject-mappings';
const form = document.getElementById('mapping-form');
const university = form.elements.university_subject_code;
const erp = form.elements.erp_subject_code;
const status = document.getElementById('mapping-status');
const save = document.getElementById('mapping-save');
const cancel = document.getElementById('mapping-cancel');
const list = document.getElementById('mapping-list');
const table = document.getElementById('mapping-table');
const link = document.getElementById('mapping-import-link');
const query = new URLSearchParams(location.search);
const importUrl = new URL(link.href);
for (const key of ['academic_year', 'exam_name']) {
    if (query.has(key)) importUrl.searchParams.set(key, query.get(key));
}
link.href = importUrl.href;

function notice(message, error = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', error);
}

function resetForm() {
    university.readOnly = false;
    form.reset();
    cancel.hidden = true;
}

function action(label, callback) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ce-button ce-quiet';
    button.textContent = label;
    button.addEventListener('click', callback);
    return button;
}

async function runChange(callback) {
    form.inert = true;
    list.inert = true;
    try {
        const message = await callback();
        resetForm();
        await load();
        notice(message);
    } catch (error) {
        notice(error.message, true);
    } finally {
        form.inert = false;
        list.inert = false;
    }
}

async function load() {
    const { mappings, subjects } = await apiClient.get(endpoint);
    const titles = new Map(subjects.map(subject => [subject.code, `${subject.code} · ${subject.title}`]));
    erp.replaceChildren(new Option('Select an ERP subject', ''),
        ...subjects.map(subject => new Option(titles.get(subject.code), subject.code)));
    const rows = mappings.map(mapping => {
        const code = mapping.university_subject_code;
        const row = document.createElement('tr');
        row.insertCell().textContent = code;
        row.insertCell().textContent = titles.get(mapping.erp_subject_code) || mapping.erp_subject_code;
        const controls = document.createElement('div');
        controls.className = 'ce-row-actions';
        controls.append(action('Edit', () => {
            university.value = code;
            university.readOnly = true;
            erp.value = mapping.erp_subject_code;
            cancel.hidden = false;
            erp.focus();
        }), action('Remove', () => {
            if (!window.confirm(`Remove the saved mapping for ${code}?`)) return;
            runChange(async () => {
                await apiClient.delete(`${endpoint}?university_subject_code=${encodeURIComponent(code)}`);
                return `Mapping removed for ${code}.`;
            });
        }));
        row.insertCell().append(controls);
        return row;
    });
    table.tBodies[0].replaceChildren(...rows);
    table.hidden = !rows.length;
    document.getElementById('mapping-empty').hidden = Boolean(rows.length);
    form.hidden = false;
    list.hidden = false;
    save.disabled = !subjects.length;
}

cancel.addEventListener('click', resetForm);
form.addEventListener('submit', event => {
    event.preventDefault();
    const mapping = Object.fromEntries(new FormData(form));
    mapping.university_subject_code = mapping.university_subject_code.trim();
    if (!mapping.university_subject_code) {
        notice('Enter a university subject code.', true);
        return;
    }
    runChange(async () => {
        await apiClient.put(endpoint, mapping);
        return `Mapping saved for ${mapping.university_subject_code}.`;
    });
});

load().then(() => notice('')).catch(error => notice(error.message, true));
