import { apiClient, getSchoolProfileCached } from './common/common.js';
import { setupExamResults } from './college-exam-results.js';
import { renderCollegeTable, renderCollegeKpis, statusBadge } from './college-academic-ui.js';

const endpoint = '/college-academics';
const setupPage = document.body.hasAttribute('data-academic-setup');
const setupViews = ['setup', 'exams', 'grades'];
const setupPages = { setup: 'CollegeAcademicSetup.html', exams: 'CollegeMasteringExams.html', grades: 'CollegeMasteringGrades.html' };
const examViews = ['dashboard', 'exams', 'grades', 'marks', 'results', 'registration'];
const status = document.querySelector('#academic-status');
const enrolmentSelect = document.querySelector('[name="enrolment_id"]');
const subjectSelect = document.querySelector('[data-resource="registrations"] [name="subject_id"]');
const studentSection = document.querySelector('#student-academics');
let data;
let dataRequest = 0;
let activeView = 'dashboard';
const shell = document.querySelector('.ca-shell');
const activeYear = document.getElementById('ca-active-year');
const selectedStudent = document.getElementById('ca-selected-student');
const studentLookup = document.getElementById('student-lookup');
const subjectSearch = document.getElementById('ca-subject-search');
const subjectCurriculum = document.getElementById('ca-subject-curriculum');
const subjectTerm = document.getElementById('ca-subject-term');
const subjectForm = document.querySelector('[data-resource="subjects"]');
const subjectCreditType = document.getElementById('subject-credit-type');

function updateSubjectFields() {
    const { credits, elective_group, subject_category } = subjectForm.elements;
    credits.disabled = subjectCreditType.value === 'none';
    credits.closest('label').hidden = credits.disabled;
    elective_group.disabled = subject_category.value !== 'elective';
    elective_group.closest('label').hidden = elective_group.disabled;
}

subjectCreditType.addEventListener('change', updateSubjectFields);
subjectForm.elements.subject_category.addEventListener('change', updateSubjectFields);
updateSubjectFields();

function options(select, rows, label) {
    const previous = select.value;
    select.replaceChildren(new Option('Select', ''), ...rows.map(row => new Option(label(row), row.id)));
    if (rows.some(row => String(row.id) === previous)) select.value = previous;
}

function list(id, labels) {
    document.getElementById(id).replaceChildren(...labels.map(label => {
        const item = document.createElement('li');
        item.textContent = label;
        return item;
    }));
}

function curriculumLabel(row) {
    return [row.department, row.programme, row.batch, row.regulation, row.term_type].filter(Boolean).join(' · ');
}

function subjectLabel(row) {
    return `${row.code} · ${row.title} (${row.credits} credits)`;
}

function updateSubjects() {
    const enrolment = data.enrolments.find(row => String(row.id) === enrolmentSelect.value);
    const eligible = enrolment ? data.subjects.filter(row =>
        row.curriculum_id === enrolment.curriculum_id && row.semester === enrolment.semester
    ) : [];
    options(subjectSelect, eligible, subjectLabel);
    updateLabBatches();
}

function updateLabBatches() {
    const subject = data.subjects.find(row => String(row.id) === subjectSelect.value);
    const confirmation = document.getElementById('prerequisite-confirmation');
    const checkbox = confirmation.querySelector('input');
    checkbox.checked = false;
    checkbox.required = Boolean(subject?.prerequisite_code);
    confirmation.hidden = !checkbox.required;
    confirmation.querySelector('span').textContent = checkbox.required
        ? `I verified the student completed ${subject.prerequisite_code}` : '';
    const term = data.enrolments.find(row => String(row.id) === enrolmentSelect.value);
    const batches = data.lab_batches.filter(row =>
        String(row.subject_id) === subjectSelect.value && row.academic_year === term?.academic_year);
    options(document.querySelector('[data-resource="registrations"] [name="lab_batch_id"]'), batches, row => row.name);
}

async function load(studentId) {
    const request = ++dataRequest;
    const snapshot = await apiClient.get(endpoint + (studentId ? `?student_id=${encodeURIComponent(studentId)}` : ''));
    if (request !== dataRequest) return false;
    data = snapshot;
    document.querySelector('#workspace').hidden = false;
    studentSection.hidden = !data.student;
    document.getElementById('ca-no-student').hidden = Boolean(data.student);
    selectedStudent.hidden = !data.student;
    selectedStudent.querySelector('span').textContent = data.student?.Stud_Name || '';
    for (const select of document.querySelectorAll('[name="curriculum_id"]')) {
        options(select, data.curricula, curriculumLabel);
    }
    for (const select of document.querySelectorAll('select[name="academic_year"]')) {
        options(select, data.academic_years.map(id => ({ id })), row => row.id);
    }
    options(activeYear, data.academic_years.map(id => ({ id })), row => row.id);
    if (!activeYear.value) {
        const requestedYear = initialQuery.get('academic_year');
        activeYear.value = data.academic_years.includes(requestedYear) ? requestedYear : (data.academic_years[0] || '');
    }
    applyActiveYear();
    updateExamLinks();
    options(document.querySelector('[data-resource="lab-batches"] [name="subject_id"]'),
        data.subjects.filter(row => row.component === 'practical'), subjectLabel);
    options(teachingForm.elements.subject_id, data.subjects, row =>
        `${curriculumLabel(data.curricula.find(item => item.id === row.curriculum_id))} / ${subjectLabel(row)}`);
    syncTeachingBatches();
    const termLabel = row => {
        const curriculum = data.curricula.find(item => item.id === row.curriculum_id);
        return `${curriculum?.term_type === 'annual' ? 'Year' : 'Semester'} ${row.semester}`;
    };
    const curricula = new Map(data.curricula.map(row => [row.id, curriculumLabel(row)]));
    const subjects = new Map(data.subjects.map(row => [row.id, subjectLabel(row)]));
    const terms = new Map(data.enrolments.map(row => [row.id, `${row.academic_year} · ${termLabel(row)} · ${curricula.get(row.curriculum_id)}`]));
    options(subjectCurriculum, data.curricula, curriculumLabel);
    subjectCurriculum.options[0].textContent = 'All curricula';
    updateSubjectTerms();
    renderSubjectRegistry();
    if (data.student) {
        document.querySelector('#student-name').textContent = `${data.student.Stud_Name} (${data.student.Stud_ID})`;
    }
    options(enrolmentSelect, data.enrolments, row => terms.get(row.id));
    updateSubjects();
    renderCollegeTable(document.getElementById('registration-list'), ['Term enrolment', 'Subject', 'Lab group'],
        data.registrations.map(row => [terms.get(row.enrolment_id), subjects.get(row.subject_id),
            data.lab_batches.find(batch => batch.id === row.lab_batch_id)?.name]), 'No subjects registered.');
    options(examCurriculum, data.curricula, curriculumLabel);
    examCurriculum.options[0].textContent = 'All curricula';
    updateExamTerms();
    populateExamSubjects();
    renderDashboard();
    updateExamView();
    if (examViews.includes(activeView)) await loadExams();
    if (activeView === 'teaching') await loadTeaching();
    return request === dataRequest;
}

function bind(form, submit) {
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = event.submitter || form.querySelector('button');
        button.disabled = true;
        status.textContent = '';
        try {
            await submit(Object.fromEntries(new FormData(form)));
        } catch (error) {
            status.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    });
}

enrolmentSelect.addEventListener('change', updateSubjects);
subjectSelect.addEventListener('change', updateLabBatches);
bind(document.querySelector('#enrolment-import'), async payload => {
    list('import-errors', []);
    const result = await apiClient.post(`${endpoint}/enrolment-import`, {
        rows: JSON.parse(payload.rows),
        preview: payload.preview === 'on',
    });
    list('import-errors', result.errors.map(error => `Row ${error.row}: ${error.message}`));
    status.textContent = result.errors.length
        ? 'Correct the listed rows before importing.'
        : `${result.total} validated, ${result.imported} imported.`;
    if (result.imported) await load(data.student?.Stud_ID);
});
bind(studentLookup, async payload => {
    ++examRequest;
    examResults.clear();
    if (await load(payload.student_id.trim())) {
        updateLocation();
        if (activeView === 'dashboard') showView('results');
    }
});

document.getElementById('ca-clear-student').addEventListener('click', async () => {
    studentLookup.elements.student_id.value = '';
    ++examRequest;
    examResults.clear();
    try {
        if (await load()) updateLocation();
    } catch (error) {
        reportTeachingError(error);
    }
});

for (const form of document.querySelectorAll('[data-resource]')) {
    bind(form, async payload => {
        const studentId = data.student?.Stud_ID;
        const resource = form.dataset.resource;
        if (resource === 'enrolments') payload.student_id = studentId;
        if (resource === 'registrations' && !payload.lab_batch_id) delete payload.lab_batch_id;
        if (resource === 'subjects' && subjectCreditType.value === 'none') payload.credits = 0;
        await apiClient.post(`${endpoint}/${resource}`, payload);
        status.textContent = 'Saved.';
        await load(studentId);
    });
}

const teachingForm = document.getElementById('teaching-session');
const teachingDetails = document.getElementById('college-teaching');
const teachingSelection = document.getElementById('teaching-session-list');
const attendanceForm = document.getElementById('teaching-attendance');
const changeForm = document.getElementById('teaching-change');
const linksForm = document.getElementById('teaching-links');
let teachingRequest = 0;
let rosterRequest = 0;

function syncTeachingBatches() {
    const { subject_id, academic_year, lab_batch_id } = teachingForm.elements;
    const matching = data.lab_batches.filter(batch =>
        String(batch.subject_id) === subject_id.value && batch.academic_year === academic_year.value);
    options(lab_batch_id, matching, row => row.name);
}

async function loadTeaching() {
    const request = ++teachingRequest;
    const year = teachingForm.elements.academic_year.value;
    if (!year) {
        options(teachingSelection, [], () => '');
        attendanceForm.hidden = true;
        changeForm.hidden = true;
        linksForm.hidden = true;
        return;
    }
    const result = await apiClient.get(`${endpoint}/teaching?academic_year=${encodeURIComponent(year)}`);
    if (request !== teachingRequest) return;
    options(teachingForm.elements.faculty_id, result.faculty, row => `${row.name} (${row.id})`);
    options(changeForm.elements.faculty_id, result.faculty, row => `${row.name} (${row.id})`);
    options(teachingForm.elements.timetable_slot_id, result.timetable_slots, row =>
        [row.class_label, row.day_label, `Period ${row.period}`, row.subject_name, row.teacher_name, row.room_name]
            .filter(Boolean).join(' · '));
    options(teachingSelection, result.sessions, row =>
        `${row.session_date} · Period ${row.period} · ${row.code} · ${[row.target_section, row.batch_name || row.faculty_name, row.status].filter(Boolean).join(' · ')}`);
    for (const [index, row] of result.sessions.entries()) {
        teachingSelection.options[index + 1].dataset.sessionDate = row.session_date;
    }
    await loadRoster();
}

async function loadRoster() {
    const request = ++rosterRequest;
    updateAttendanceLinks();
    attendanceForm.hidden = true;
    changeForm.hidden = true;
    linksForm.hidden = true;
    list('teaching-audit', []);
    if (!teachingSelection.value) return;
    const { session, roster } = await apiClient.get(`${endpoint}/teaching/${teachingSelection.value}`);
    if (request !== rosterRequest) return;
    const editable = session.status === 'scheduled';
    const correctable = session.status === 'held';
    changeForm.hidden = !editable;
    linksForm.hidden = false;
    linksForm.elements.lesson_plan_id.value = session.lesson_plan_id ?? '';
    linksForm.elements.assignment_id.value = session.assignment_id ?? '';
    linksForm.elements.reason.value = '';
    if (editable) {
        for (const key of ['faculty_id', 'session_date', 'period']) changeForm.elements[key].value = session[key];
        changeForm.elements.reason.value = '';
    }
    const reasonLabel = document.getElementById('correction-reason');
    reasonLabel.hidden = !correctable;
    attendanceForm.elements.reason.value = '';
    attendanceForm.elements.reason.required = correctable;
    const correctionButton = attendanceForm.querySelector('[value="correction"]');
    correctionButton.hidden = !correctable;
    correctionButton.disabled = !correctable;
    document.getElementById('teaching-session-detail').textContent = editable && !roster.length
        ? 'No eligible students are registered for this session.' : session.status;
    rosterSearch.value = '';
    markPresent.hidden = !editable || !roster.length;
    renderCollegeTable(document.getElementById('teaching-roster'), ['Student', 'Attendance'], roster.map(row => {
        const select = document.createElement('select');
        select.name = String(row.id);
        select.setAttribute('aria-label', `Attendance for ${row.student_id}`);
        select.required = true;
        select.disabled = !editable && !correctable;
        options(select, [
            { id: 'present', label: 'Present' }, { id: 'absent', label: 'Absent' },
            { id: 'duty_leave', label: 'Duty leave' }
        ], entry => entry.label);
        select.value = row.status || '';
        return [row.student_id, select];
    }), 'No students for this session.');
    attendanceForm.querySelector('[value="held"]').disabled = !editable || !roster.length;
    attendanceForm.querySelector('[value="cancelled"]').disabled = !editable;
    attendanceForm.hidden = false;
    const { events } = await apiClient.get(`${endpoint}/teaching/${session.id}/audit`);
    if (request !== rosterRequest) return;
    list('teaching-audit', events.map(event =>
        `${event.created_at} · ${event.actor} · ${event.event.replaceAll('_', ' ')} · ${event.reason}`));
}

const rosterSearch = document.getElementById('ca-roster-search');
const markPresent = document.getElementById('ca-mark-present');
rosterSearch.addEventListener('input', () => {
    const query = rosterSearch.value.trim().toLowerCase();
    document.querySelectorAll('#teaching-roster tbody tr').forEach(row => {
        row.hidden = !row.cells[0].textContent.toLowerCase().includes(query);
    });
});
markPresent.addEventListener('click', () => {
    document.querySelectorAll('#teaching-roster select:not(:disabled)').forEach(select => { select.value = 'present'; });
});

function reportTeachingError(error) {
    status.textContent = error.message;
}

teachingForm.elements.academic_year.addEventListener('change', () => {
    ++rosterRequest;
    attendanceForm.hidden = true;
    syncTeachingBatches();
    loadTeaching().catch(reportTeachingError);
});
teachingForm.elements.subject_id.addEventListener('change', syncTeachingBatches);
teachingSelection.addEventListener('change', () => loadRoster().catch(reportTeachingError));
teachingDetails.addEventListener('toggle', () => {
    if (teachingDetails.open) loadTeaching().catch(reportTeachingError);
});

bind(teachingForm, async payload => {
    for (const field of ['lab_batch_id', 'repeat_until', 'timetable_slot_id']) {
        if (!payload[field]) delete payload[field];
    }
    const result = await apiClient.post(`${endpoint}/teaching`, payload);
    status.textContent = `${result.scheduled} teaching session(s) scheduled.`;
    await loadTeaching();
});
bind(changeForm, async payload => {
    await apiClient.post(`${endpoint}/teaching/${teachingSelection.value}/change`, payload);
    status.textContent = 'Session updated.';
    await loadTeaching();
});
bind(linksForm, async payload => {
    for (const field of ['lesson_plan_id', 'assignment_id']) {
        if (!payload[field]) delete payload[field];
    }
    await apiClient.post(`${endpoint}/teaching/${teachingSelection.value}/links`, payload);
    status.textContent = 'Teaching links saved.';
    await loadRoster();
});
attendanceForm.addEventListener('submit', async event => {
    event.preventDefault();
    const sessionId = teachingSelection.value;
    const action = event.submitter?.value;
    if (!action || !sessionId) return;
    const { reason, ...rosterMarks } = Object.fromEntries(new FormData(attendanceForm));
    const marks = action === 'cancelled' ? {} : rosterMarks;
    const correction = action === 'correction';
    const controls = [...attendanceForm.querySelectorAll('button')];
    const disabled = controls.map(button => button.disabled);
    controls.forEach(button => { button.disabled = true; });
    attendanceForm.hidden = true;
    try {
        const actionPath = correction ? 'correction' : 'attendance';
        await apiClient.post(`${endpoint}/teaching/${sessionId}/${actionPath}`,
            correction ? { reason, marks } : { status: action, marks });
        status.textContent = correction ? 'Correction saved.' : action === 'held' ? 'Attendance saved.' : 'Session cancelled.';
        await loadTeaching();
    } catch (error) {
        reportTeachingError(error);
        if (teachingSelection.value === sessionId) {
            controls.forEach((button, index) => { button.disabled = disabled[index]; });
            attendanceForm.hidden = false;
        }
    }
});

const examSearch = document.getElementById('exam-search');
const examRegulation = document.getElementById('exam-regulation');
let offeringRows = [];

function matchRows(rows, query, keys) {
    const parts = query.trim().toLowerCase().split(/\s+/);
    return rows.filter(row => {
        const text = keys.map(key => row[key] ?? '').join(' ').toLowerCase();
        return parts.every(part => text.includes(part));
    });
}

const examCurriculum = document.getElementById('ca-me-curriculum');
const examTerm = document.getElementById('ca-me-term');
const examList = document.getElementById('exam-offerings');
let selectedOfferingId = '';

function scopedOfferings() {
    return offeringRows.filter(row =>
        (!examCurriculum.value || String(row.curriculum_id) === examCurriculum.value)
        && (!examTerm.value || String(row.semester) === examTerm.value)
        && (!examRegulation.value || row.regulation === examRegulation.value));
}

function selectedSubjectRows() {
    return (data?.subjects || []).filter(row =>
        (!examCurriculum.value || String(row.curriculum_id) === examCurriculum.value)
        && (!examTerm.value || String(row.semester) === examTerm.value));
}

function updateExamTerms() {
    const termNumbers = [...new Set((data?.subjects || []).filter(row =>
        !examCurriculum.value || String(row.curriculum_id) === examCurriculum.value).map(row => Number(row.semester)))].sort((left, right) => left - right);
    const curriculum = data?.curricula.find(row => String(row.id) === examCurriculum.value);
    const title = curriculum?.term_type === 'annual' ? 'Year' : 'Semester';
    options(examTerm, termNumbers.map(id => ({ id })), row => `${title} ${row.id}`);
    examTerm.options[0].textContent = 'All terms';
}

function populateExamSubjects() {
    options(examForm.elements.subject_id, selectedSubjectRows(), row =>
        examCurriculum.value ? subjectLabel(row) : `${row.code} · ${row.title} · ${data.curricula.find(item => item.id === row.curriculum_id)?.regulation || ''}`);
}

function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function renderOfferings() {
    const scoped = scopedOfferings();
    const matches = matchRows(scoped, examSearch.value, ['name', 'code', 'title', 'attempt_type', 'department', 'batch', 'regulation']);
    const curriculum = data?.curricula.find(row => String(row.id) === examCurriculum.value);
    document.getElementById('ca-me-year').textContent = activeYear.value || '—';
    document.getElementById('ca-me-summary-curriculum').textContent = curriculum ? `${curriculum.department} · ${curriculum.regulation}` : 'All';
    document.getElementById('ca-me-summary-count').textContent = scoped.length;
    document.getElementById('ca-me-summary-subjects').textContent = selectedSubjectRows().length;
    document.getElementById('ca-me-summary-configured').textContent = scoped.filter(row => row.assessment_rules).length;
    document.getElementById('ca-me-count').textContent = matches.length;
    if (!matches.length) {
        examList.replaceChildren(node('li', scoped.length ? 'No exams match your search.' : 'No exam offerings in this scope.', 'empty-state'));
        return;
    }
    examList.replaceChildren(...matches.map(row => {
        const item = node('li');
        item.classList.toggle('selected', String(row.id) === selectedOfferingId);
        const button = node('button', '', 'ca-me-exam-button');
        button.type = 'button';
        button.dataset.offeringId = row.id;
        button.setAttribute('aria-pressed', String(String(row.id) === selectedOfferingId));
        const icon = node('i', '', 'ph ph-exam');
        icon.setAttribute('aria-hidden', 'true');
        const text = node('span');
        text.append(node('strong', row.name), node('small', [row.code, row.department, row.regulation,
            row.attempt_type?.replaceAll('_', ' ')].filter(Boolean).join(' · ')));
        const chevron = node('i', '', 'ph ph-caret-right');
        chevron.setAttribute('aria-hidden', 'true');
        button.append(icon, text, chevron);
        item.append(button);
        return item;
    }));
}

function renderPapersPanel() {
    const offering = offeringRows.find(row => String(row.id) === selectedOfferingId);
    const subject = offering && data?.subjects.find(row => String(row.id) === String(offering.subject_id));
    const details = document.getElementById('ca-me-exam-context');
    details.hidden = !offering;
    document.getElementById('ca-me-exam-empty').hidden = Boolean(offering);
    document.getElementById('ca-me-assessment').hidden = !offering;
    document.getElementById('ca-me-selected').textContent = offering?.name || 'No exam selected';
    details.replaceChildren();
    const marksLink = document.getElementById('ca-me-open-marks');
    if (!offering) return;
    const values = [
        ['Subject code', offering.code],
        ['Subject', offering.title],
        ['Credits', subject?.credits],
        ['Regulation', offering.regulation],
        ['Batch', offering.batch],
        [examCurriculum.value && data.curricula.find(row => String(row.id) === examCurriculum.value)?.term_type === 'annual'
            ? 'Year' : 'Semester', offering.semester],
    ];
    for (const [label, value] of values) {
        const field = node('div');
        field.append(node('span', label), node('strong', String(value ?? '—')));
        details.append(field);
    }
    marksLink.href = `./CollegeMarksEntry.html?${new URLSearchParams({ offering_id: offering.id, academic_year: offering.academic_year })}`;
}

function selectSetupOffering(id, syncEditor = true) {
    const offering = offeringRows.find(row => String(row.id) === String(id));
    if (!offering) return false;
    if (syncEditor && !examResults.selectOffering?.(offering.id)) return false;
    selectedOfferingId = String(offering.id);
    renderOfferings();
    renderPapersPanel();
    updateExamLinks();
    return true;
}

function handleSetupScope() {
    populateExamSubjects();
    if (!scopedOfferings().some(row => String(row.id) === selectedOfferingId)) selectedOfferingId = '';
    renderOfferings();
    renderPapersPanel();
    updateExamLinks();
}

examSearch.addEventListener('input', renderOfferings);
document.getElementById('ca-me-clear').addEventListener('click', () => {
    examSearch.value = '';
    renderOfferings();
    examSearch.focus();
});
examRegulation.addEventListener('change', handleSetupScope);
examTerm.addEventListener('change', handleSetupScope);
examCurriculum.addEventListener('change', () => { updateExamTerms(); handleSetupScope(); });
examList.addEventListener('click', event => {
    const item = event.target.closest('[data-offering-id]');
    if (!item) return;
    if (selectSetupOffering(item.dataset.offeringId)) {
        examList.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
});
document.querySelector('#exam-assessment [name="offering_id"]').addEventListener('change', event => {
    if (event.target.value) selectSetupOffering(event.target.value, false);
});

const examForm = document.getElementById('exam-offering');
const examRegistration = document.getElementById('exam-registration');
let examRequest = 0;
const examResults = setupExamResults({ endpoint, bind, options, list, status });

async function loadExams() {
    const request = ++examRequest;
    examRegistration.hidden = true;
    offeringRows = [];
    renderOfferings();
    list('exam-attempts', []);
    examResults.clear();
    const year = examForm.elements.academic_year.value;
    if (!year || !data) return;
    const student = data.student;
    const query = new URLSearchParams({ academic_year: year });
    if (student) query.set('student_id', student.Stud_ID);
    const { offerings, registrations, attempts } = await apiClient.get(`${endpoint}/exam-offerings?${query}`);
    if (request !== examRequest) return;
    offeringRows = offerings;
    const regulations = [...new Set(offerings.map(row => row.regulation).filter(Boolean))].sort();
    options(examRegulation, regulations.map(id => ({ id })), row => row.id);
    examRegulation.options[0].textContent = 'All regulations';
    renderOfferings();
    renderDashboard();
    await examResults.load(offerings, attempts, student);
    if (request !== examRequest) return;
    const preferred = selectedOfferingId || initialQuery.get('offering_id');
    if (!selectSetupOffering(preferred)) {
        selectedOfferingId = '';
        renderOfferings();
        renderPapersPanel();
    }
    if (!student) return;
    const optionsForStudent = offerings.flatMap(offering => registrations
        .filter(registration => registration.subject_id === offering.subject_id
            && (offering.attempt_type !== 'regular' || registration.academic_year === offering.academic_year)
            && !attempts.some(attempt => attempt.offering_id === offering.id && attempt.enrolment_id === registration.enrolment_id))
        .map(registration => ({
            id: `${offering.id}:${registration.enrolment_id}`,
            label: `${offering.name} · ${offering.code} · ${offering.attempt_type} · Enrolled ${registration.academic_year}`,
        })));
    options(examRegistration.elements.registration, optionsForStudent, row => row.label);
    document.getElementById('exam-student').textContent = `${student.Stud_Name} (${student.Stud_ID})`;
    examRegistration.hidden = !optionsForStudent.length;
    list('exam-attempts', attempts.map(attempt =>
        `${attempt.name} · ${attempt.code} · ${attempt.attempt_type} · Attendance: ${attempt.eligibility_at_registration}`));
}

examForm.elements.academic_year.addEventListener('change', () => loadExams().catch(reportTeachingError));
bind(examForm, async payload => {
    if (!payload.exam_date) delete payload.exam_date;
    if (!payload.fee_amount) delete payload.fee_amount;
    const result = await apiClient.post(`${endpoint}/exam-offerings`, {
        ...payload, attendance_required: payload.attendance_required === 'on',
    });
    selectedOfferingId = String(result.id || '');
    examForm.closest('details').open = false;
    examForm.elements.name.value = '';
    status.textContent = 'Examination offering created.';
    await loadExams();
});
bind(examRegistration, async ({ registration }) => {
    const [offering_id, enrolment_id] = registration.split(':');
    await apiClient.post(`${endpoint}/exam-attempts`, { offering_id, enrolment_id });
    status.textContent = 'Examination attempt registered.';
    await loadExams();
});

const viewButtons = [...document.querySelectorAll('[data-view]')];
const viewPanels = [...document.querySelectorAll('[data-panel]')];
const setupLinks = [...document.querySelectorAll('[data-setup-link]')];
const examPageLabels = {
    exams: ['Mastering Exams & Subjects', 'Configure examinations, subject codes, and passing criteria.'],
    grades: ['Mastering Grades', 'Set percentage ranges and grade points for the selected examination.'],
    marks: ['Marks entry', 'Enter internal, assignment and final marks for a selected attempt.'],
    results: ['Student results', 'Review grades, credits, publication status and grade statements.'],
    registration: ['Exam registration', 'Register eligible students for regular, supplementary, or improvement attempts.'],
};

function renderDashboard() {
    if (!data) return;
    renderCollegeKpis(document.getElementById('ca-overview-kpis'), [
        ['Departments', new Set(data.curricula.map(row => row.department)).size],
        ['Curricula', data.curricula.length],
        ['Subjects', data.subjects.length],
        ['Examination offerings', offeringRows.length],
    ]);
    document.getElementById('ca-calendar-year').textContent = activeYear.value;
    const schedule = offeringRows.slice().sort((left, right) => {
        const leftDate = left.exam_date || left.registration_closes || '';
        const rightDate = right.exam_date || right.registration_closes || '';
        return leftDate.localeCompare(rightDate);
    });
    renderCollegeTable(document.getElementById('ca-dashboard-calendar'), ['Exam', 'Subject', 'Date', 'Type'],
        schedule.slice(0, 7).map(row => [row.name, row.code, row.exam_date || 'To be scheduled', statusBadge(row.attempt_type)]),
        'No offering has been created for this academic year.');
}

function updateSubjectTerms() {
    const curriculum = data?.curricula.find(row => String(row.id) === subjectCurriculum.value);
    const scope = (data?.subjects || []).filter(row => !curriculum || row.curriculum_id === curriculum.id);
    const termNumbers = [...new Set(scope.map(row => Number(row.semester)))].sort((left, right) => left - right);
    const title = curriculum?.term_type === 'annual' ? 'Year' : 'Semester';
    options(subjectTerm, termNumbers.map(id => ({ id })), row => `${title} ${row.id}`);
    subjectTerm.options[0].textContent = 'All terms';
}

function renderSubjectRegistry() {
    if (!data) return;
    const curriculum = data.curricula.find(row => String(row.id) === subjectCurriculum.value);
    const scope = data.subjects.filter(row =>
        (!curriculum || row.curriculum_id === curriculum.id) && (!subjectTerm.value || String(row.semester) === subjectTerm.value));
    const rows = scope.map(subject => {
        const course = data.curricula.find(row => row.id === subject.curriculum_id);
        return { ...subject, programme: course?.programme, regulation: course?.regulation, batch: course?.batch,
            term: `${course?.term_type === 'annual' ? 'Year' : 'Sem'} ${subject.semester}` };
    });
    const matches = matchRows(rows, subjectSearch.value,
        ['code', 'title', 'programme', 'regulation', 'batch', 'term', 'subject_category', 'elective_group']);
    document.getElementById('ca-subject-regulation').textContent = curriculum?.regulation || 'All';
    document.getElementById('ca-subject-batch').textContent = curriculum?.batch || 'All';
    document.getElementById('ca-subject-count').textContent = scope.length;
    document.getElementById('ca-subject-credits').textContent =
        scope.reduce((sum, row) => sum + Number(row.credits || 0), 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
    document.getElementById('ca-subject-year').textContent = activeYear.value || '—';
    renderCollegeTable(document.getElementById('subject-list'),
        ['Code', 'Subject / Paper Name', 'Regulation', 'Batch', 'Term', 'Credits'],
        matches.map(row => [
            row.code,
            row.subject_category === 'elective'
                ? `${row.title} · Elective${row.elective_group ? ` (${row.elective_group})` : ''}` : row.title,
            row.regulation, row.batch, row.term, Number(row.credits) === 0 ? 'Non-credit' : row.credits,
        ]));
}

subjectSearch.addEventListener('input', renderSubjectRegistry);
subjectCurriculum.addEventListener('change', () => {
    updateSubjectTerms();
    if (subjectCurriculum.value) subjectForm.elements.curriculum_id.value = subjectCurriculum.value;
    if (subjectTerm.value) subjectForm.elements.semester.value = subjectTerm.value;
    renderSubjectRegistry();
});
subjectTerm.addEventListener('change', () => {
    if (subjectTerm.value) subjectForm.elements.semester.value = subjectTerm.value;
    renderSubjectRegistry();
});

function applyActiveYear() {
    for (const select of document.querySelectorAll('select[name="academic_year"]')) {
        if ([...select.options].some(option => option.value === activeYear.value)) select.value = activeYear.value;
    }
    if (data) syncTeachingBatches();
}

activeYear.addEventListener('change', () => {
    applyActiveYear();
    renderSubjectRegistry();
    updateLocation();
    if (activeView === 'teaching') loadTeaching().catch(reportTeachingError);
    if (examViews.includes(activeView)) loadExams().catch(reportTeachingError);
});

function updateExamView() {
    const [title, description] = examPageLabels[activeView] || examPageLabels.exams;
    document.getElementById('ca-exam-view-title').textContent = title;
    document.getElementById('ca-exam-view-description').textContent = description;
    const setupView = ['exams', 'grades'].includes(activeView);
    document.getElementById('ca-exam-registration-tools').hidden = !setupView;
    document.getElementById('ca-me-registration-only').hidden = activeView !== 'registration';
    document.querySelector('.ca-me-create').hidden = activeView === 'grades';
    document.getElementById('ca-me-papers-title').textContent = activeView === 'grades' ? 'Grade Configuration' : 'Papers Configuration';
    document.getElementById('ca-exam-student-prompt').hidden = Boolean(data?.student) || setupView || activeView === 'registration';
    if (setupView) examResults.selectAssessmentTab?.(activeView === 'grades' ? 'grades' : 'components');
    const link = document.getElementById('ca-exam-workspace-link');
    link.dataset.examLink = activeView === 'marks' ? 'marks' : activeView === 'results' ? 'publication' : 'analysis';
    link.querySelector('span').textContent = { marks: 'Bulk marks entry', publication: 'Publication queue', analysis: 'Exam analysis' }[link.dataset.examLink];
    updateExamLinks();
}

function updateExamLinks() {
    document.querySelectorAll('[data-exam-link]').forEach(link => {
        const page = { marks: 'CollegeMarksEntry.html', publication: 'CollegeResultPublication.html' }[link.dataset.examLink];
        const url = new URL(page || './CollegeExamAnalysis.html', window.location.href);
        if (activeYear.value) url.searchParams.set('academic_year', activeYear.value);
        link.href = url.href;
    });
    updateAttendanceLinks();
    setupLinks.forEach(link => { link.href = workspaceUrl(link.dataset.setupLink, true); });
    document.querySelectorAll('[data-academics-link]').forEach(link => {
        link.href = workspaceUrl(link.dataset.academicsLink, false);
    });
}

function updateAttendanceLinks() {
    document.querySelectorAll('[data-attendance-link]').forEach(link => {
        const page = link.dataset.attendanceLink === 'report' ? './CollegeSubjectAttendanceReport.html' : './CollegeSubjectAttendance.html';
        const url = new URL(page, window.location.href);
        if (activeYear.value) url.searchParams.set('academic_year', activeYear.value);
        if (link.id === 'teaching-attendance-link' && teachingSelection.value) {
            url.searchParams.set('session_id', teachingSelection.value);
            const date = teachingSelection.selectedOptions[0]?.dataset.sessionDate;
            if (date) url.searchParams.set('session_date', date);
        }
        link.href = url.href;
    });
}

function workspaceUrl(view, isSetup, search = '') {
    const url = new URL(isSetup ? setupPages[view] : 'CollegeAcademics.html', window.location.href);
    url.search = search;
    if (isSetup) {
        url.searchParams.delete('view');
        if (selectedOfferingId && view !== 'setup') url.searchParams.set('offering_id', selectedOfferingId);
    } else url.searchParams.set('view', view);
    if (activeYear.value) url.searchParams.set('academic_year', activeYear.value);
    if (!isSetup && data?.student) url.searchParams.set('student_id', data.student.Stud_ID);
    if (isSetup) url.searchParams.delete('student_id');
    return url.href;
}

function updateLocation() {
    const url = new URL(window.location.href);
    url.searchParams.set('view', activeView);
    if (activeYear.value) url.searchParams.set('academic_year', activeYear.value);
    if (data?.student) url.searchParams.set('student_id', data.student.Stud_ID);
    else if (data) url.searchParams.delete('student_id');
    window.history.replaceState(null, '', url);
    updateExamLinks();
}

function showView(view, updateUrl = true) {
    if (view === 'attendance') {
        const target = new URL('./CollegeSubjectAttendanceReport.html', window.location.href);
        target.search = window.location.search;
        target.searchParams.delete('view');
        window.location.replace(target.href);
        return;
    }
    const isSetup = setupViews.includes(view);
    if (isSetup !== setupPage || (setupPage && !location.pathname.endsWith('/' + setupPages[view]))) {
        window.location.replace(workspaceUrl(view, isSetup, updateUrl ? '' : window.location.search));
        return;
    }
    const previous = activeView;
    activeView = setupPage ? view : viewButtons.some(button => button.dataset.view === view) ? view : 'dashboard';
    shell.dataset.currentView = activeView;
    viewButtons.forEach(button => {
        const active = button.dataset.view === activeView;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    });
    setupLinks.forEach(link => {
        const active = setupPage && link.dataset.setupLink === activeView;
        link.hidden = !setupPage && link.dataset.setupLink !== 'setup';
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    viewPanels.forEach(panel => { panel.hidden = !panel.dataset.panel.split(' ').includes(activeView); });
    updateExamView();
    if (updateUrl) {
        updateLocation();
        window.scrollTo(0, 0);
    }
    if (!data) return;
    if (activeView === 'teaching') loadTeaching().catch(reportTeachingError);
    const sameSetup = ['exams', 'grades'].includes(previous) && ['exams', 'grades'].includes(activeView);
    if (!sameSetup && examViews.includes(activeView)) loadExams().catch(reportTeachingError);
}

viewButtons.forEach(button => {
    if (setupPage) {
        const link = document.createElement('a');
        link.href = workspaceUrl(button.dataset.view, false);
        link.dataset.academicsLink = button.dataset.view;
        link.append(...button.childNodes);
        button.replaceWith(link);
    } else {
        button.addEventListener('click', () => showView(button.dataset.view));
    }
});
document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => showView(button.dataset.go)));
document.querySelectorAll('.ca-shell form button:not([type="button"])').forEach(button => button.classList.add('ca-primary'));

getSchoolProfileCached().then(profile => {
    const name = profile?.school_name || profile?.name;
    if (name) document.getElementById('ca-school-name').textContent = name;
}).catch(() => {});

const initialQuery = new URLSearchParams(window.location.search);
const initialStudent = setupPage ? null : initialQuery.get('student_id');
const initialView = initialQuery.get('view') || (setupPage ? document.body.dataset.academicSetup || 'setup' : initialStudent ? 'results' : 'dashboard');
if (setupPage) {
    document.querySelector('.ca-brand strong').textContent = 'Academic Setup';
    studentLookup.hidden = true;
}
showView(initialView, false);
if (initialStudent) studentLookup.elements.student_id.value = initialStudent;
load(initialStudent).catch(async error => {
    status.textContent = error.message;
    if (initialStudent) {
        try {
            await load();
        } catch (fallbackError) {
            status.textContent = fallbackError.message;
        }
    }
});
document.getElementById('exam-import')?.closest('details')?.toggleAttribute('open', location.hash === '#exam-import');
