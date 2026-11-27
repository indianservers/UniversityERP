import { apiClient } from './common/common.js';
import { renderCollegeTable, statusBadge } from './college-academic-ui.js';
import { toCSV } from './class-attendance-tools.mjs';

const get = id => document.getElementById(id);
const api = '/college-operations';
const filter = get('operation-filter');
const table = get('operation-table');
const pageStatus = get('attendance-status');
const dialog = get('operation-dialog');
const fields = form => Object.fromEntries(new FormData(form));
const query = values => new URLSearchParams(values).toString();
const curriculumLabel = row => [row.department, row.programme, row.batch, row.regulation].filter(Boolean).join(' · ');
let identity;

function notice(node, message, error = false) {
    node.textContent = message;
    node.hidden = !message;
    node.dataset.error = String(error);
}

function options(select, entries, placeholder) {
    const selected = select.value;
    select.replaceChildren(...(placeholder === undefined ? [] : [new Option(placeholder, '')]),
        ...entries.map(([value, label]) => new Option(label, value)));
    if (entries.some(([value]) => String(value) === selected)) select.value = selected;
}

function handle(form, action, status = pageStatus) {
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const values = fields(form);
        const button = event.submitter;
        if (button) button.disabled = true;
        notice(status, '');
        try { await action(values); }
        catch (error) { notice(status, error.message, true); }
        finally { if (button) button.disabled = false; }
    });
}

function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'ca-button secondary';
    element.textContent = label;
    element.addEventListener('click', action);
    return element;
}

function dateText(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')].join('-');
}

async function setupContext(form, allCurricula = false) {
    const { contexts } = await apiClient.get('/college-academics/attendance-oversight');
    const year = form.elements.year;
    options(year, [...new Set(contexts.map(row => row.academic_year))].map(value => [value, value]), 'Select year');
    year.value = contexts[0]?.academic_year || '';
    const setCurricula = () => options(form.elements.curriculum,
        contexts.filter(row => row.academic_year === year.value).map(row => [row.id, curriculumLabel(row)]),
        allCurricula ? 'All curricula' : 'Select curriculum');
    year.addEventListener('change', setCurricula);
    setCurricula();
}

async function initAlerts() {
    await setupContext(filter);
    const noteForm = get('mentor-form');
    const history = get('mentor-history');
    const caseStatus = get('case-status');
    let selected;
    let loadedFilters;

    async function loadNotes() {
        const params = { enrolment_id: selected.enrolment_id, subject_id: selected.subject_id };
        const { rows } = await apiClient.get(`${api}/mentor-notes?${query(params)}`);
        renderCollegeTable(history, ['Recorded', 'Staff', 'Note', 'Status', 'Follow-up'],
            rows.map(row => [row.created_at, row.actor, row.reason, statusBadge(row.state), row.follow_up]), 'No follow-up recorded.');
    }

    async function showCase(row) {
        selected = row;
        get('case-heading').textContent = `${row.student_name || row.student_id} · ${row.code}`;
        const summary = get('case-summary');
        summary.hidden = identity.role !== 'admin';
        const today = new Date();
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - 6);
        summary.href = `./MegaCommunication.html?${query({
            campaign: 'college_subject_attendance', year: row.academic_year, student: row.student_id,
            from: dateText(weekStart), through: dateText(today),
        })}`;
        noteForm.reset();
        history.replaceChildren();
        get('case-preview').textContent = 'Loading attendance summary…';
        notice(caseStatus, '');
        dialog.showModal();
        try {
            const [, preview] = await Promise.all([loadNotes(), apiClient.get(`${api}/mentor-summary?${query({
                enrolment_id: row.enrolment_id, subject_id: row.subject_id, through: dateText(today),
            })}`)]);
            if (selected === row) get('case-preview').textContent = preview.summary || 'No held sessions in the last seven days.';
        }
        catch (error) { notice(caseStatus, error.message, true); }
    }

    handle(noteForm, async values => {
        await apiClient.post(`${api}/mentor-notes`, { ...values, follow_up: values.follow_up || null,
            enrolment_id: selected.enrolment_id, subject_id: selected.subject_id });
        noteForm.reset();
        await loadNotes();
        if (loadedFilters) await loadAlerts(loadedFilters);
        notice(caseStatus, 'Follow-up saved.');
    }, caseStatus);

    async function loadAlerts(values) {
        const { rows } = await apiClient.get(`${api}/attendance-alerts?${query({
            academic_year: values.year, curriculum_id: values.curriculum, margin: values.margin,
        })}`);
        loadedFilters = values;
        renderCollegeTable(table, ['Student', 'Subject', 'Held', 'Policy attendance', 'Threshold', 'Alert', 'Follow-up', 'Action'],
            rows.map(row => [`${row.student_name || row.student_id} (${row.student_id})`, `${row.code} · ${row.title}`,
                row.held, `${row.percent}% (${row.calculation_scope === 'aggregate' ? 'term' : 'subject'})`,
                `${row.minimum_percent}%`, statusBadge(row.alert),
                row.follow_up_state ? [row.follow_up_state, row.follow_up_date].filter(Boolean).join(' · ') : '—',
                button('Review case', () => showCase(row))]), 'No attendance alerts for this selection.');
    }
    handle(filter, loadAlerts);
}

async function initTimetable() {
    const academic = await apiClient.get('/college-academics');
    const year = filter.elements.year;
    const mappings = get('slot-mappings');
    options(year, academic.academic_years.map(value => [value, value]), 'Select year');
    year.value = academic.academic_years[0] || '';
    filter.elements.start_date.value = dateText(new Date());
    filter.elements.end_date.value = filter.elements.start_date.value;
    const schedule = () => apiClient.get(`/college-academics/teaching?${query({ academic_year: year.value })}`);
    let source = year.value ? await schedule() : { timetable_slots: [], faculty: [] };

    function mappingField(label, required = true) {
        const control = document.createElement('select');
        control.required = required;
        const wrapper = document.createElement('label');
        wrapper.textContent = label;
        wrapper.append(control);
        return [wrapper, control];
    }

    function addMapping() {
        if (!source.timetable_slots.length) {
            notice(pageStatus, 'Save teaching slots in Timetable Builder 2.0 first.');
            return;
        }
        const row = document.createElement('div');
        row.className = 'ca-fields';
        const [slotField, slot] = mappingField('Saved slot');
        const [subjectField, subject] = mappingField('College subject');
        const [facultyField, faculty] = mappingField('Faculty');
        const [batchField, batch] = mappingField('Lab batch', false);
        slot.name = 'slot';
        subject.name = 'subject';
        faculty.name = 'faculty';
        batch.name = 'batch';
        const section = document.createElement('input');
        section.name = 'section';
        section.maxLength = 45;
        const sectionField = document.createElement('label');
        sectionField.textContent = 'Section (optional)';
        sectionField.append(section);
        options(slot, source.timetable_slots.map(item => [item.id,
            [item.class_label, item.day_label, `Period ${item.period}`, item.subject_name, item.teacher_name, item.room_name]
                .filter(Boolean).join(' · ')]), 'Select slot');
        const curricula = new Map(academic.curricula.map(item => [item.id, item]));
        options(subject, academic.subjects.map(item => [item.id,
            `${item.code} · ${item.title} · ${curriculumLabel(curricula.get(item.curriculum_id))}`]), 'Select subject');
        options(faculty, source.faculty.map(item => [item.id, item.name]), 'Select faculty');
        function setLabBatches() {
            options(batch, academic.lab_batches.filter(item => item.academic_year === year.value
                && String(item.subject_id) === subject.value).map(item => [item.id, item.name]), 'Whole subject');
        }
        subject.addEventListener('change', setLabBatches);
        slot.addEventListener('change', () => {
            const item = source.timetable_slots.find(item => String(item.id) === slot.value);
            const subjects = academic.subjects.filter(subject => [subject.code, subject.title].includes(item?.subject_name));
            const teachers = source.faculty.filter(faculty => faculty.name === item?.teacher_name);
            if (subjects.length === 1) subject.value = subjects[0].id;
            if (teachers.length === 1) faculty.value = teachers[0].id;
            setLabBatches();
        });
        setLabBatches();
        row.append(slotField, subjectField, facultyField, batchField, sectionField, button('Remove mapping', () => row.remove()));
        mappings.append(row);
    }

    get('add-mapping').addEventListener('click', addMapping);
    year.addEventListener('change', async () => {
        mappings.replaceChildren();
        source = { timetable_slots: [], faculty: [] };
        if (!year.value) return;
        try { source = await schedule(); addMapping(); }
        catch (error) { notice(pageStatus, error.message, true); }
    });
    if (year.value) addMapping();

    handle(filter, async values => {
        const selected = [...mappings.children].map(row => {
            const value = name => row.querySelector(`select[name="${name}"]`).value;
            return { timetable_slot_id: Number(value('slot')), subject_id: Number(value('subject')),
                faculty_id: value('faculty'), lab_batch_id: Number(value('batch')) || null,
                target_section: row.querySelector('input[name="section"]').value.trim() || null };
        });
        if (!selected.length) throw new Error('Add at least one slot mapping.');
        const result = await apiClient.post(`${api}/timetable/generate`, {
            academic_year: values.year, start_date: values.start_date, end_date: values.end_date, mappings: selected,
        });
        notice(pageStatus, `${result.scheduled} sessions generated. ${result.skipped} existing sessions skipped.`);
    });
}

async function initExams() {
    const coe = identity.role === 'coe';
    const admin = identity.role === 'admin' || coe;
    const examFilter = get('exam-filter');
    const form = get('application-form');
    const reviewForm = get('exam-review');
    const caseStatus = get('case-status');
    let applicationOptions = [];
    let selected;

    function showStudentReceipt() {
        const row = applicationOptions[form.elements.option.value];
        get('student-receipt').hidden = !(Number(row?.fee_amount) > 0);
        if (get('student-receipt').hidden) form.elements.receipt_no.value = '';
    }

    function showReview(row) {
        selected = row;
        reviewForm.reset();
        get('case-heading').textContent = `${row.student_id} · ${row.code} · ${row.kind}`;
        reviewForm.elements.receipt_no.value = row.receipt_no || '';
        options(reviewForm.elements.action, row.status === 'approved' ? [['complete', 'Complete after publication']]
            : [['approve', 'Approve'], ['reject', 'Reject']]);
        setReceiptVisibility();
        notice(caseStatus, '');
        dialog.showModal();
    }

    function setReceiptVisibility() {
        const required = Number(selected?.fee_amount) > 0
            && reviewForm.elements.action.value === 'approve';
        get('receipt-field').hidden = !required;
        reviewForm.elements.receipt_no.required = required;
    }

    function reviewAction(row) {
        if (row.status === 'submitted') return button('Review', () => showReview(row));
        if (row.status !== 'approved' || row.kind !== 'revaluation') return '—';
        if (row.published_revision > row.baseline_revision) return button('Complete review', () => showReview(row));
        const link = document.createElement('a');
        link.className = 'ca-button secondary';
        link.href = coe ? `./COE.html?${query({ paper: row.offering_id, year: row.academic_year })}#marks`
            : `./CollegeMarksEntry.html?${query({ attempt_id: row.attempt_id })}`;
        link.textContent = 'Open marks entry';
        if (!coe) return link;
        const actions = document.createElement('div');
        const assign = button('Assign revaluation', async () => {
            assign.disabled = true;
            try {
                const endpoint = `/coe/papers/${row.offering_id}`;
                const {assigned} = await apiClient.get(endpoint + '/duties');
                const people = assigned.filter(person => person.role === 'coe_evaluator' && person.active);
                if (!people.length) throw new Error('Assign faculty evaluators to the paper first.');
                const chooser = document.createElement('select');
                chooser.setAttribute('aria-label', 'Revaluation evaluator');
                options(chooser, people.map(person => [person.user_id, person.username]), 'Choose evaluator');
                const save = button('Send to evaluator', async () => {
                    if (!chooser.value) return;
                    save.disabled = true;
                    try {
                        await apiClient.post(endpoint + `/revaluations/${row.id}/assign`, {
                            evaluator_id:Number(chooser.value),
                        });
                        notice(pageStatus, 'Answer script assigned for revaluation.');
                        chooser.remove();
                        save.remove();
                    } catch (error) {
                        notice(pageStatus, error.message, true);
                        save.disabled = false;
                    }
                });
                actions.append(chooser, save);
            } catch (error) {
                notice(pageStatus, error.message, true);
                assign.disabled = false;
            }
        });
        actions.append(assign, link);
        return actions;
    }

    async function load() {
        const year = admin && examFilter.elements.year.value;
        const result = await apiClient.get(`${api}/exam-applications${year ? `?${query({ academic_year: year })}` : ''}`);
        applicationOptions = result.options;
        options(form.elements.option, applicationOptions.map((row, index) => [index,
            `${row.kind === 'revaluation' ? 'Revaluation' : 'Supplementary'} · ${row.code} · ${row.name} · ${row.academic_year}`
            + (Number(row.fee_amount) > 0 ? ` · Fee ₹${row.fee_amount} (${row.fee_type})` : '')]),
        applicationOptions.length ? 'Select result or offering' : 'No available results or offerings');
        showStudentReceipt();
        renderCollegeTable(table, ['ID', ...(admin ? ['Student'] : []), 'Application', 'Reason', 'Status', 'Review note', ...(admin ? ['Action'] : [])],
            result.rows.map(row => [
                row.id, ...(admin ? [row.student_id] : []), `${row.kind} · ${row.code} · ${row.name}`, row.reason,
                statusBadge(row.status), row.review_note,
                ...(admin ? [reviewAction(row)] : []),
            ]), 'No exam applications found.');
    }

    if (admin) {
        const { years } = coe ? await apiClient.get('/coe/home')
            : {years:(await apiClient.get('/college-academics')).academic_years};
        options(examFilter.elements.year, years.map(value => [value, value]), 'All years');
        examFilter.hidden = false;
        get('operation-back').href = coe ? './COE.html#marks' : './CollegeResultPublication.html';
        get('operation-back').textContent = coe ? 'COE marks management' : 'Result publication';
        handle(examFilter, load);
        initRevaluationPolicy(years);
    } else {
        get('exam-submit').hidden = false;
        form.elements.option.addEventListener('change', showStudentReceipt);
        handle(form, async values => {
            const row = applicationOptions[values.option];
            await apiClient.post(`${api}/exam-applications`, {
                enrolment_id: row.enrolment_id, offering_id: row.offering_id, kind: row.kind, reason: values.reason,
                receipt_no: get('student-receipt').hidden ? null : Number(values.receipt_no) || null,
            });
            form.reset();
            await load();
            notice(pageStatus, 'Application submitted.');
        });
    }
    reviewForm.elements.action.addEventListener('change', setReceiptVisibility);
    handle(reviewForm, async values => {
        await apiClient.post(`${api}/exam-applications/${selected.id}/review`, {
            action: values.action, note: values.note, receipt_no: Number(values.receipt_no) || null,
        });
        dialog.close();
        await load();
        notice(pageStatus, 'Application updated.');
    }, caseStatus);
    await load();
}

function initRevaluationPolicy(years) {
    const panel = get('revaluation-panel');
    const form = get('revaluation-policy');
    const { year, offering_id: offering, opens_on: opens, closes_on: closes,
        fee_type: type, fee_amount: fee } = form.elements;
    let policies = [];
    options(year, years.map(value => [value, value]), 'Select year');
    panel.hidden = false;

    function selectPolicy() {
        const policy = policies.find(row => String(row.id) === offering.value);
        opens.value = policy?.opens_on || '';
        closes.value = policy?.closes_on || '';
        type.value = policy?.fee_type || '';
        fee.value = policy?.fee_amount || '0';
    }

    async function loadPolicies() {
        const requestedYear = year.value;
        options(offering, [], 'Select offering');
        selectPolicy();
        if (!requestedYear) return;
        try {
            const { rows } = await apiClient.get(`${api}/revaluation-policies?${query({ academic_year: requestedYear })}`);
            if (year.value !== requestedYear) return;
            policies = rows;
            options(offering, rows.map(row => [row.id, `${row.name} · ${row.code} · ${row.title}`]), 'Select offering');
        } catch (error) {
            notice(pageStatus, error.message, true);
        }
    }
    year.addEventListener('change', loadPolicies);
    offering.addEventListener('change', selectPolicy);
    handle(form, async values => {
        await apiClient.put(`${api}/revaluation-policies`, {
            offering_id: Number(values.offering_id), opens_on: values.opens_on, closes_on: values.closes_on,
            fee_type: values.fee_type, fee_amount: values.fee_amount,
        });
        const policy = policies.find(row => String(row.id) === values.offering_id);
        Object.assign(policy, values);
        notice(pageStatus, 'Revaluation policy saved.');
    });
}

async function initReports() {
    await setupContext(filter, true);
    if (identity.role === 'college_hod') {
        get('operation-back').href = './CollegePortal.html';
        get('operation-back').textContent = 'Department portal';
    }
    if (identity.role === 'admin') {
        const placement = get('placement-form');
        await setupContext(placement);
        get('placement-panel').hidden = false;
        handle(placement, async values => {
            await apiClient.put(`${api}/department-report/placements`, {
                academic_year: values.year, curriculum_id: Number(values.curriculum),
                eligible: Number(values.eligible), placed: Number(values.placed), evidence: values.evidence,
            });
            notice(pageStatus, 'Placement outcomes saved. Reload the report to include the updated figures.');
            get('export-report').disabled = true;
        });
    }
    const exportButton = get('export-report');
    const headers = ['Department', 'Programme', 'Batch', 'Regulation', 'Students', 'Term enrolments',
        'Progression eligible', 'Published outcomes', 'Passed', 'Pass rate (%)', 'Pending outcomes', 'Backlogs', 'Programme completed', 'Placement eligible', 'Placed', 'Placement source'];
    let rows = [];
    let reportYear = '';
    filter.addEventListener('change', () => { exportButton.disabled = true; table.replaceChildren(); });
    handle(filter, async values => {
        const params = { academic_year: values.year };
        if (values.curriculum) params.curriculum_id = values.curriculum;
        const result = await apiClient.get(`${api}/department-report?${query(params)}`);
        rows = result.rows.map(row => [row.department, row.programme, row.batch, row.regulation, row.students,
            row.term_enrolments, row.progression_eligible, row.published, row.passed, row.pass_rate,
            row.pending, row.backlogs, row.completion_policy ? row.completed : 'Policy missing',
            row.placement?.eligible, row.placement?.placed, row.placement?.evidence]);
        reportYear = values.year;
        renderCollegeTable(table, headers, rows);
        exportButton.disabled = !rows.length;
    });
    exportButton.addEventListener('click', () => {
        const csv = toCSV(rows.map(row => Object.fromEntries(headers.map((heading, index) => [heading, row[index]]))));
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `College-Department-Report-${reportYear}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
}

try {
    identity = await apiClient.get('/auth/verify');
    await ({ alerts: initAlerts, timetable: initTimetable, exams: initExams, reports: initReports })[
        document.body.dataset.collegeOperation]();
} catch (error) {
    notice(pageStatus, error.message, true);
}
