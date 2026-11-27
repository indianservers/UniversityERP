import { apiClient } from './common/common.js';
import { renderCollegeTable } from './college-academic-ui.js';

const api = '/college-academics/promotion/registration';
const el = id => document.getElementById(id);
const form = el('registration-form');
const searchForm = el('registration-search');
let record;
let admin = false;
let lines = [];
let busy = false;

function notify(message = '', error = false) {
    const status = el('attendance-status');
    status.textContent = message;
    status.hidden = !message;
    status.dataset.error = error;
}

async function run(action) {
    if (busy) return;
    busy = true;
    form.inert = el('registration-list').inert = true;
    notify();
    try { await action(); } catch (error) { notify(error.message, true); }
    finally { form.inert = el('registration-list').inert = false; busy = false; }
}

async function loadList() {
    const query = new URLSearchParams({ search: searchForm.elements.search.value.trim() });
    const data = await apiClient.get(api + '?' + query);
    admin = data.admin;
    searchForm.hidden = !admin && !data.cashier;
    if (admin) {
        el('registration-home').href = './CollegePromotion.html';
        el('registration-home').textContent = 'College term promotion';
    } else if (data.cashier) {
        el('registration-home').href = './FeePayment.html';
        el('registration-home').textContent = 'Fee Payment';
    }
    const headers = ['Student', 'Programme', 'Regulation', 'Academic year', 'Term', 'Status'];
    if (!data.cashier) headers.push('Subjects');
    renderCollegeTable(el('registration-list'), headers,
        data.rows.map(row => {
            const cells = [row.student_name + ' · ' + row.student_id, row.programme, row.regulation, row.academic_year, row.semester, row.status];
            if (data.cashier) return cells;
            const button = document.createElement('button');
            button.className = 'ca-button secondary';
            button.textContent = 'Open ' + row.student_id + ' · ' + row.academic_year + ' · Term ' + row.semester;
            button.addEventListener('click', () => run(() => openRegistration(row.enrolment_id)));
            return [...cells, button];
        }), 'No promotion registrations are available.');
    return data.cashier ? [] : data.rows;
}

function updateCredits() {
    const selected = lines.filter(line => line.checked.checked);
    const total = selected.reduce((sum, line) => sum + Number(line.subject.credits), 0);
    el('registration-credits').textContent = 'Selected credits: ' + total.toFixed(2) + ' · Allowed: ' +
        record.minimum_credits + '–' + record.maximum_credits;
    lines.forEach(line => {
        if (line.lab) line.lab.disabled = !admin || !line.checked.checked || record.registration.status === 'approved';
    });
}

async function openRegistration(id) {
    record = await apiClient.get(api + '/' + id);
    const { registration, subjects, lab_batches, choices, backlogs } = record;
    const locked = registration.status === 'approved';
    el('registration-title').textContent = [registration.student_name, registration.academic_year,
        (registration.term_type === 'annual' ? 'Year ' : 'Semester ') + registration.semester, registration.status].join(' · ');
    el('registration-backlogs').textContent = backlogs.length
        ? 'Backlogs carried forward: ' + backlogs.map(row => row.code).join(', ') + '. Supplementary attempts stay linked to the original enrolments.'
        : 'No outstanding backlogs carried forward.';
    lines = subjects.map(subject => {
        const checked = document.createElement('input');
        checked.type = 'checkbox';
        checked.setAttribute('aria-label', 'Select ' + subject.code);
        checked.checked = !subject.elective || choices.elective_ids.includes(subject.id);
        checked.disabled = locked || !subject.elective || !subject.prerequisite_met;
        checked.addEventListener('change', updateCredits);
        const available = lab_batches.filter(batch => batch.subject_id === subject.id);
        let lab = null;
        if (available.length) {
            lab = document.createElement('select');
            lab.setAttribute('aria-label', 'Lab batch for ' + subject.code);
            lab.append(new Option('Select lab batch', ''), ...available.map(row => new Option(row.name, row.id)));
            lab.value = choices.lab_batches[subject.id] || '';
        }
        return { subject, checked, lab };
    });
    renderCollegeTable(el('registration-subjects'), ['Select', 'Code', 'Subject', 'Credits', 'Type', 'Prerequisite', 'Lab batch'],
        lines.map(({ subject, checked, lab }) => [checked, subject.code, subject.title, subject.credits,
            subject.elective ? subject.elective_group || 'Elective' : 'Required',
            subject.prerequisite_code ? subject.prerequisite_code + (subject.prerequisite_met ? ' · Passed' : ' · Pending') : '—', lab || '—']));
    el('save-registration').hidden = locked;
    el('approve-registration').hidden = !admin || locked;
    form.hidden = false;
    updateCredits();
}

function choices() {
    return {
        elective_ids: lines.filter(line => line.subject.elective && line.checked.checked).map(line => line.subject.id),
        lab_batches: Object.fromEntries(lines.filter(line => line.checked.checked && line.lab?.value)
            .map(line => [line.subject.id, Number(line.lab.value)])),
    };
}

searchForm.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => { form.hidden = true; await loadList(); });
});

form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
        const id = record.registration.enrolment_id;
        await apiClient.put(api + '/' + id + '/choices', choices());
        await loadList(); await openRegistration(id);
        notify('Subject choices saved for review.');
    });
});
el('approve-registration').addEventListener('click', () => {
    if (!window.confirm('Approve and publish this student’s subject roster?')) return;
    run(async () => {
        const id = record.registration.enrolment_id;
        const submitted = choices();
        const saved = record.choices;
        if (JSON.stringify(submitted.elective_ids) !== JSON.stringify(saved.elective_ids)
            || JSON.stringify(submitted.lab_batches) !== JSON.stringify(saved.lab_batches)) {
            await apiClient.put(api + '/' + id + '/choices', submitted);
        }
        const result = await apiClient.post(api + '/' + id + '/approve', {});
        await loadList(); await openRegistration(id);
        notify('Published ' + result.registered + ' subject registrations.');
    });
});
run(async () => {
    const rows = await loadList();
    if (rows.length === 1) await openRegistration(rows[0].enrolment_id);
});
