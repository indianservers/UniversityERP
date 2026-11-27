import { apiClient } from './common/common.js';
import { renderCollegeKpis, renderCollegeTable, statusBadge } from './college-academic-ui.js';
import { mountCollegeAssessment } from './college-assessment-editor.js';
import { issueNumber, marksDocument } from './college-marks-document.js';
import { downloadUniversityMarksTemplate, readUniversityMarksWorkbook } from './college-university-marks-excel.js';
import './college-exam-results.css';

const get = id => document.getElementById(id);
function appendText(parent, tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
}

export function renderGradeStatement(container, statement) {
    container.replaceChildren();
    const summary = document.createElement('div');
    summary.className = 'ca-kpis';
    renderCollegeKpis(summary, [
        ['CGPA', statement.cumulative.gpa ?? 'Pending'],
        ['Earned credits', statement.cumulative.earned_credits],
        ['Graded credits', statement.cumulative.graded_credits],
    ]);
    container.append(summary);
    if (!statement.terms.length) appendText(container, 'p', 'No term enrolments for this student.');
    for (const term of statement.terms) {
        const name = term.term_type === 'annual' ? 'Year' : 'Semester';
        const section = document.createElement('section');
        section.className = 'ca-term';
        appendText(section, 'h4', `${term.academic_year} · ${name} ${term.semester}`);
        const academicContext = [term.programme, term.batch && `Batch ${term.batch}`,
            term.regulation && `Regulation ${term.regulation}`].filter(Boolean);
        if (academicContext.length) appendText(section, 'p', academicContext.join(' · '));
        appendText(section, 'p', `Term GPA ${term.gpa ?? 'Pending'} · ${term.earned_credits} earned credits · ${term.backlogs} backlogs · Progression ${term.progression.replaceAll('_', ' ')}`);
        const grid = document.createElement('div');
        grid.className = 'ca-table-scroll';
        renderCollegeTable(grid, ['Code', 'Subject', 'Marks %', 'Grade', 'Credits earned', 'Standing'],
            term.subjects.map(subject => {
                const result = subject.result?.result_data;
                return [subject.code, subject.title, result?.percent, result?.grade, result?.earned_credits, statusBadge(subject.standing)];
            }), 'No registered subjects in this term.');
        section.append(grid);
        container.append(section);
    }
}

function openPrintWindow() {
    const view = window.open('', '_blank', 'width=850,height=700');
    if (!view) throw new Error('Allow pop-ups to open the print view.');
    view.opener = null;
    return view;
}

function printPage(title, render, view = openPrintWindow()) {
    view.document.title = title;
    const style = view.document.createElement('style');
    style.textContent = `
        *{box-sizing:border-box}
        body{margin:0;padding:25px;background:#eef3fb;color:#17304a;font:13px/1.5 Inter,Arial,sans-serif}
        main{position:relative;max-width:820px;margin:auto;padding:29px 32px;background:white;border:1px solid #c9d7ed;border-top:6px solid #184781;border-radius:7px}
        h1{font-size:27px;letter-spacing:-.03em;margin:0 0 7px;color:#153459}
        h2,h4{margin:11px 0 5px;color:#183877}
        h2{font-size:17px}
        p{margin:0 0 10px}
        table{width:100%;border-collapse:collapse;margin:12px 0 20px}
        th,td{text-align:left;padding:9px 10px;border-bottom:1px solid #dce5f5}
        th{background:#edf3fd;color:#183877}
        tr:nth-child(even) td{background:#f8faff}
        .ca-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:12px 0 17px}
        .kpi-card{background:#f1f5ff;border:1px solid #d5e1fc;padding:9px 12px;display:grid}
        .kpi-card .value{font-size:19px;color:#18489f}
        .ca-term{break-inside:avoid}
        .ca-pill{text-transform:capitalize}
        .exam-document-band{border-bottom:1px solid #d5e2f5;padding-bottom:12px;margin-bottom:14px}
        .exam-document-band h2{margin-top:0}
        .exam-document-band p{margin:0}
        .exam-document-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:14px}
        .exam-document-field{border:1px solid #d5e1f3;background:#f6f9ff;padding:10px}
        .exam-document-field dt{color:#536b8a;font-weight:650;font-size:11px}
        .exam-document-field dd{margin:1px 0 0;font-size:15px;font-weight:700}
        .exam-document-actions{max-width:820px; margin:0 auto 9px;display:flex;justify-content:flex-end}
        .exam-document-actions button{padding:7px 14px;border:0;border-radius:8px;background:#164781;color:white;font-weight:700;cursor:pointer}
        @media(max-width:520px){body{padding:10px}main{padding:16px}th,td{padding:5px}.ca-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
        @media print{body{padding:0;background:#fff}main{padding:0 0 16px;border-inline:0;border-bottom:0}.exam-document-actions{display:none}}
    `;
    view.document.head.append(style);
    const main = view.document.createElement('main');
    appendText(main, 'h1', title);
    render(main);
    const toolbar = view.document.createElement('div');
    toolbar.className = 'exam-document-actions';
    const print = view.document.createElement('button');
    print.type = 'button';
    print.textContent = 'Print or save PDF';
    print.addEventListener('click', () => view.print());
    toolbar.append(print);
    view.document.body.replaceChildren(toolbar, main);
    view.focus();
}

function marksInputs(container, components, values) {
    container.replaceChildren(...components.map(component => {
        const label = document.createElement('label');
        label.append(document.createTextNode(`${component.label} (max ${component.maximum})`));
        const input = document.createElement('input');
        input.name = component.code;
        input.type = 'number';
        input.min = '0';
        input.max = component.maximum;
        input.step = '.01';
        input.required = true;
        input.value = values?.[component.code] ?? '';
        label.append(input);
        return label;
    }));
}

export function setupExamResults({ endpoint, bind, options, list, status }) {
    const assessment = get('exam-assessment');
    const assessmentEditor = mountCollegeAssessment(assessment);
    let selectedOfferingId = '';
    const studentSection = get('exam-student-results');
    const choice = get('exam-attempt-choice');
    const workspace = get('exam-attempt-workspace');
    const receipt = get('exam-receipt');
    const seating = get('exam-seating');
    const internals = get('exam-internals');
    const marks = get('exam-marks');
    const transition = get('exam-transition');
    const attemptOverview = document.createElement('section');
    attemptOverview.className = 'ca-exam-attempt-overview';
    get('exam-attempt-details').after(attemptOverview);
    const directActions = document.createElement('div');
    directActions.className = 'ca-exam-direct-actions';
    transition.before(directActions);
    const printButton = get('exam-print-statement');
    const printToolbar = document.createElement('div');
    printToolbar.className = 'ca-exam-student-toolbar';
    const termLabel = document.createElement('label');
    termLabel.append(document.createTextNode('Term / curriculum'));
    const termChoice = document.createElement('select');
    termLabel.append(termChoice);
    const consolidatedButton = document.createElement('button');
    consolidatedButton.type = 'button';
    consolidatedButton.className = 'btn btn-outline-primary';
    consolidatedButton.textContent = 'Issue consolidated memo';
    const formatLabel = document.createElement('label');
    formatLabel.append(document.createTextNode('Print format'));
    const printFormat = document.createElement('select');
    printFormat.append(new Option('Grades and credits', 'grades'), new Option('Include marks %', 'marks'));
    formatLabel.append(printFormat);
    printButton.before(printToolbar);
    printToolbar.append(termLabel, formatLabel, printButton, consolidatedButton);
    const attemptPrint = get('exam-print-sitting');
    const register = get('exam-document-register');
    const completionPolicy = get('exam-completion-policy');
    const provisional = get('exam-provisional-issue');
    const deepLinkAttempt = new URLSearchParams(location.search).get('attempt_id');
    let deepLinkApplied = false;
    let offerings = [];
    let student;
    let statement;
    let current;
    let latest;
    let loadNumber = 0;
    let attemptNumber = 0;

    function displayRules() {
        const currentId = assessment.elements.offering_id.value;
        const selected = offerings.find(item => String(item.id) === currentId);
        if (selected) selectedOfferingId = currentId;
        assessmentEditor.load(selected);
    }

    function selectOffering(offeringId) {
        const select = assessment.elements.offering_id;
        const value = String(offeringId);
        if (![...select.options].some(option => option.value === value)) return false;
        if (select.value !== value) select.value = value;
        displayRules();
        return true;
    }

    async function loadStatement() {
        const selectedStudent = student;
        const result = await apiClient.get(`${endpoint}/exam-results/statement?student_id=${encodeURIComponent(selectedStudent.Stud_ID)}`);
        if (selectedStudent !== student) return;
        statement = result;
        renderGradeStatement(get('exam-statement'), result);
        options(termChoice, result.terms.map((term, index) => ({
            id: String(index), label: `${term.academic_year} · ${term.term_type === 'annual' ? 'Year' : 'Semester'} ${term.semester}`,
        })), item => item.label);
        if (!termChoice.value && result.terms.length) termChoice.value = String(result.terms.length - 1);
        updatePrintAvailability();
        if (register.open) refreshDocumentRegister().catch(reportDocumentError);
    }

    async function loadAttempt() {
        const request = ++attemptNumber;
        workspace.hidden = true;
        current = latest = null;
        if (!choice.value) return;
        const { attempt, versions, internal_marks } = await apiClient.get(`${endpoint}/exam-attempts/${choice.value}`);
        if (request !== attemptNumber) return;
        current = attempt;
        latest = versions[0];
        attemptPrint.hidden = !versions.some(version => version.status === 'published');
        workspace.hidden = false;
        get('exam-attempt-details').textContent = `Attempt ${attempt.id} · ${attempt.code} · ${attempt.name} · ${attempt.fee_amount || 0} fee${attempt.receipt_no ? ` · Receipt ${attempt.receipt_no}` : ''}`;
        receipt.hidden = !(Number(attempt.fee_amount) && !attempt.receipt_no);
        seating.elements.seat_number.value = attempt.seat_number ?? '';
        seating.elements.invigilator_id.value = attempt.invigilator_id ?? '';
        const components = attempt.assessment_rules?.components || [];
        const internal = components.filter(item => ['internal', 'assignment'].includes(item.kind));
        internals.hidden = !internal.length;
        marksInputs(get('exam-internal-fields'), internal, internal_marks);
        const coeResult = attempt.exam_authority === 'autonomous' || /^(COE:|COE )/.test(latest?.source_reference || '');
        marks.hidden = coeResult || !components.length || Boolean(latest && !['draft', 'published'].includes(latest.status));
        marksInputs(get('exam-mark-fields'), components, latest?.result_data.marks ?? internal_marks);
        marks.elements.result_status.value = latest?.result_data.result_status || 'graded';
        toggleMarks();
        marks.elements.source.value = latest?.source || 'college';
        marks.elements.source_reference.value = latest?.source_reference || '';
        marks.elements.revision_reason.value = '';
        renderCollegeTable(get('exam-version-list'), ['Revision', 'Status', 'Grade', 'Marks %', 'Revision reason'],
            versions.map(version => [version.revision, statusBadge(version.status), version.result_data.grade,
                version.result_data.percent, version.revision_reason || '—']), 'No result has been entered for this attempt.');
        const actions = { draft: ['review'], reviewed: ['approve', 'return_to_draft'], approved: ['publish', 'return_to_draft'] };
        const available = coeResult ? [] : (actions[latest?.status] || []);
        transition.hidden = !available.length;
        transition.elements.reason.value = '';
        options(transition.elements.action, available.map(id => ({ id })), row => row.id.replaceAll('_', ' '));
        renderAttemptOverview(attempt, latest, internal_marks, components);
        directActions.replaceChildren(...available.filter(action => action !== 'return_to_draft').map(action => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-primary';
            button.textContent = { review: 'Review result', approve: 'Approve result', publish: 'Publish result' }[action];
            button.addEventListener('click', () => {
                transition.elements.action.value = action;
                transition.elements.reason.focus();
            });
            return button;
        }));

    }

    function renderAttemptOverview(attempt, version, internalMarks, components) {
        attemptOverview.replaceChildren();
        if (!components.length) return;
        const result = version?.result_data;
        const heading = document.createElement('div');
        heading.className = 'ca-exam-summary-head';
        const copy = document.createElement('div');
        appendText(copy, 'h4', 'Assessment breakdown');
        appendText(copy, 'p', `${attempt.code} · ${attempt.name} · ${attempt.attempt_type.replaceAll('_', ' ')}`);
        heading.append(copy, statusBadge(version?.status || 'not_entered'));
        const kpis = document.createElement('div');
        kpis.className = 'ca-exam-attempt-kpis';
        renderCollegeKpis(kpis, [
            ['Overall mark', result?.result_status === 'absent' ? 'Absent' : result ? `${result.percent}%` : '—'],
            ['Grade', result?.grade || '—'],
            ['Grade points', result?.points ?? '—'],
            ['Earned credits', result?.earned_credits ?? '—'],
        ]);
        const grid = document.createElement('div');
        grid.className = 'ca-table-scroll';
        renderCollegeTable(grid, ['Component', 'Recorded mark', 'Maximum', 'Pass mark', 'Weight'],
            components.map(component => [component.label, result?.marks?.[component.code] ?? internalMarks?.[component.code],
                component.maximum, component.minimum, `${component.weight}%`]));
        attemptOverview.append(heading, kpis, grid);
    }

    function clear() {
        ++loadNumber;
        ++attemptNumber;
        student = statement = current = latest = null;
        studentSection.hidden = true;
        workspace.hidden = true;
        options(assessment.elements.offering_id, [], () => '');
        assessmentEditor.load(null);
    }

    async function load(rows, attempts, selectedStudent) {
        const request = ++loadNumber;
        offerings = rows;
        options(assessment.elements.offering_id, rows, row => `${row.name} · ${row.code} · ${row.attempt_type}`);
        if (!selectedOfferingId || !selectOffering(selectedOfferingId)) displayRules();
        if (!selectedStudent) return;
        student = selectedStudent;
        options(choice, attempts, row => `#${row.id} · ${row.code} · ${row.name} · ${row.attempt_type}`);
        if (!deepLinkApplied && deepLinkAttempt && attempts.some(row => String(row.id) === deepLinkAttempt)) {
            choice.value = deepLinkAttempt;
            deepLinkApplied = true;
        }

        await loadStatement();
        if (request !== loadNumber) return;
        get('exam-statement-name').textContent = `${student.Stud_Name} (${student.Stud_ID})`;
        studentSection.hidden = false;
        await loadAttempt();
    }

    function onClick(id, action) {
        get(id).addEventListener('click', async () => {
            try {
                await action();
            } catch (error) {
                status.textContent = error.message;
            }
        });
    }

    function toggleMarks() {
        const absent = marks.elements.result_status.value === 'absent';
        const fields = get('exam-mark-fields');
        fields.hidden = absent;
        fields.querySelectorAll('input').forEach(input => { input.disabled = absent; });
    }
    marks.elements.result_status.addEventListener('change', toggleMarks);

    assessment.elements.offering_id.addEventListener('change', displayRules);
    choice.addEventListener('change', () => loadAttempt().catch(error => { status.textContent = error.message; }));
    bind(assessment, async ({ offering_id }) => {
        const rules = assessmentEditor.payload();
        if (!rules) return;
        try {
            await apiClient.put(`${endpoint}/exam-offerings/${offering_id}/assessment`, rules);
        } catch (error) {
            assessmentEditor.report(error.message, true);
            throw error;
        }
        const saved = offerings.find(row => String(row.id) === offering_id);
        if (saved) saved.assessment_rules = rules;
        assessmentEditor.saved(offering_id);
        status.textContent = 'Assessment rules saved.';
        await loadAttempt();
    });
    onClick('exam-internal-export', async () => {
        const id = assessment.elements.offering_id.value;
        if (!id) throw new Error('Select an examination offering.');
        const result = await apiClient.get(`${endpoint}/exam-offerings/${id}/internal-export`);
        const url = URL.createObjectURL(new Blob([JSON.stringify(result.rows, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `exam-${id}-internal-marks.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const universityImport = get('exam-import');
    const importQuery = new URLSearchParams(location.search);
    for (const key of ['academic_year', 'exam_name']) {
        universityImport.elements[key].value = importQuery.get(key) || '';
    }
    get('exam-subject-mapping-link').addEventListener('click', event => {
        const link = event.currentTarget;
        const params = new URLSearchParams();
        for (const key of ['academic_year', 'exam_name']) {
            const value = universityImport.elements[key].value.trim();
            if (value) params.set(key, value);
        }
        const target = new URL(link.href);
        target.search = params.toString();
        link.href = target.href;
    });
    const importStatus = get('exam-import-status');
    const importExcel = get('exam-excel-import');
    let excelPreview = null;
    const invalidateExcelPreview = () => {
        excelPreview = null;
        importExcel.disabled = true;
    };
    for (const key of ['academic_year', 'exam_name', 'workbook']) {
        universityImport.elements[key].addEventListener('input', () => {
            invalidateExcelPreview();
            importStatus.textContent = '';
            list('exam-import-errors', []);
        });
    }
    get('exam-excel-template').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            const year = universityImport.elements.academic_year.value.trim();
            const exam = universityImport.elements.exam_name.value.trim();
            if (!year || !exam) throw new Error('Enter the academic year and ERP exam name.');
            const data = await apiClient.get(`${endpoint}/exam-offerings?academic_year=${encodeURIComponent(year)}`);
            const components = data.offerings
                .filter(item => item.academic_year === year && item.name === exam && item.exam_authority !== 'autonomous')
                .flatMap(item => {
                    const rules = typeof item.assessment_rules === 'string' ? JSON.parse(item.assessment_rules) : item.assessment_rules;
                    return (rules?.components || []).map(component => component.code);
                });
            if (!components.length) throw new Error('Select the academic year and enter the exact exam name for an exam with configured assessment components.');
            await downloadUniversityMarksTemplate([...new Set(components)]);
        } catch (error) {
            importStatus.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    });
    universityImport.addEventListener('submit', async event => {
        event.preventDefault();
        const mode = event.submitter?.value || 'preview';
        const payload = Object.fromEntries(new FormData(universityImport));
        const exam = { academic_year: payload.academic_year.trim() || null, exam_name: payload.exam_name.trim() || null };
        universityImport.inert = true;
        importStatus.textContent = 'Checking import…';
        list('exam-import-errors', []);
        try {
            const url = `${endpoint}/exam-results/import`;
            if (mode === 'json') {
                invalidateExcelPreview();
                const result = await apiClient.post(url, {
                    ...exam, rows: JSON.parse(payload.rows), preview: payload.preview === 'on',
                    subject_mapping: JSON.parse(payload.subject_mapping.trim() || '{}'),
                });
                list('exam-import-errors', result.errors.map(error => `Row ${error.row} · ${error.message}`));
                importStatus.textContent = `${result.total} checked · ${result.imported} imported.`;
                if (result.imported) await loadAttempt();
                return;
            }
            if (!exam.academic_year || !exam.exam_name) throw new Error('Enter the academic year and ERP exam name.');
            const previous = excelPreview;
            invalidateExcelPreview();
            if (mode === 'import' && !previous) throw new Error('Preview the workbook and resolve any errors before importing.');
            const workbook = previous && mode === 'import' ? previous : await readUniversityMarksWorkbook(payload.workbook);
            const preview = mode !== 'import';
            const result = workbook.entries.length ? await apiClient.post(url, {
                ...exam, rows: workbook.entries.map((entry, index) => preview ? entry.payload : {
                    ...entry.payload, preview_attempt_id: workbook.resolved_attempts[index],
                }), preview, confirm_preview: true,
            }) : { errors: [], imported: 0 };
            const errors = [...workbook.errors, ...result.errors.map(error => ({
                row: workbook.entries[error.row - 1].row, message: error.message,
            }))].sort((a, b) => a.row - b.row);
            list('exam-import-errors', errors.map(error => `Worksheet row ${error.row} · ${error.message}`));
            if (errors.length) {
                importStatus.textContent = `${workbook.sheetName} · ${workbook.total} checked · ${errors.length} with errors · no marks imported.`;
            } else if (preview) {
                excelPreview = { ...workbook, resolved_attempts: result.resolved_attempts };
                importExcel.disabled = false;
                importStatus.textContent = `${workbook.sheetName} · ${workbook.total} checked · ready to import.`;
            } else {
                importStatus.textContent = `${workbook.sheetName} · ${result.imported} draft ${result.imported === 1 ? 'result' : 'results'} imported.`;
                await loadAttempt();
            }
        } catch (error) {
            invalidateExcelPreview();
            importStatus.textContent = error.message;
        } finally {
            universityImport.inert = false;
        }
    });
    bind(get('exam-progression'), async ({ curriculum_id, ...fields }) => {
        await apiClient.put(`${endpoint}/progression-policy/${curriculum_id}`, fields);
        status.textContent = 'Progression policy saved.';
        if (student) await loadStatement();
    });
    bind(receipt, async payload => {
        await apiClient.post(`${endpoint}/exam-attempts/${current.id}/receipt`, payload);
        status.textContent = 'Fee receipt linked.';
        await loadAttempt();
    });
    bind(seating, async payload => {
        await apiClient.post(`${endpoint}/exam-attempts/${current.id}/seating`, payload);
        status.textContent = 'Seat and invigilator saved.';
        await loadAttempt();
    });
    bind(internals, async payload => {
        await apiClient.put(`${endpoint}/exam-attempts/${current.id}/internals`, { marks: payload });
        status.textContent = 'Internal marks saved.';
        await loadAttempt();
    });
    bind(marks, async ({ source, source_reference, revision_reason, result_status, ...values }) => {
        const result = latest?.result_data;
        const officialGrade = result_status === 'graded' && source === 'university' && result?.calculated_assessment ? {
            passed: result.passed, grade: result.grade, points: result.points, percent: result.percent,
        } : undefined;
        await apiClient.put(`${endpoint}/exam-attempts/${current.id}/marks`, {
            source, source_reference, revision_reason, result_status, marks: values, official_grade: officialGrade,
        });
        status.textContent = 'Result draft saved.';
        await loadAttempt();
    });
    bind(transition, async payload => {
        await apiClient.post(`${endpoint}/exam-results/${latest.id}/transition`, payload);
        status.textContent = 'Result status updated.';
        await Promise.all([loadAttempt(), loadStatement()]);
    });
    function updatePrintAvailability() {
        const term = statement?.terms[Number(termChoice.value)];
        printButton.disabled = !term?.subjects.some(subject => subject.attempts?.some(row => row.attempt_type === 'regular'));
        consolidatedButton.disabled = !term || !statement.terms.some(entry =>
            entry.curriculum_id === term.curriculum_id && entry.subjects.some(subject => subject.result));
    }

    function selectedTerm() {
        return statement?.terms[Number(termChoice.value)];
    }

    function renderIssued(document, view) {
        const snapshot = document.snapshot;
        const term = snapshot.statement.terms.find(entry => entry.id === snapshot.enrolment_id);
        const html = marksDocument({ ...snapshot, term, issue: document });
        view.document.open();
        view.document.write(html);
        view.document.close();
        view.focus();
    }

    async function openIssued(load) {
        const view = openPrintWindow();
        try {
            const document = await load();
            renderIssued(document, view);
            status.textContent = `Issued document ${issueNumber(document.id)} is ready to print.`;
        } catch (error) {
            view.close();
            throw error;
        }
    }

    async function issueStatement(kind, approvalReason) {
        const term = kind === 'attempt' ? statement.terms.find(entry =>
            entry.subjects.some(subject => subject.attempts?.some(row => String(row.attempt_id) === String(current.id))))
            : selectedTerm();
        if (!term) throw new Error('Select a term with published results first.');
        await openIssued(() => apiClient.post(`${endpoint}/exam-documents`, {
            student_id: statement.student.Stud_ID, kind, curriculum_id: term.curriculum_id,
            enrolment_id: term.id, attempt_id: kind === 'attempt' ? current.id : undefined,
            show_marks: printFormat.value === 'marks', approval_reason: approvalReason,
        }));
        if (register.open) await refreshDocumentRegister();
    }

    async function refreshDocumentRegister() {
        const selected = student;
        const term = selectedTerm();
        const table = get('exam-issued-documents');
        table.replaceChildren();
        completionPolicy.hidden = provisional.hidden = !term;
        if (!selected) return;
        const [{ documents }, { policy }] = await Promise.all([
            apiClient.get(`${endpoint}/exam-documents?student_id=${encodeURIComponent(selected.Stud_ID)}`),
            term ? apiClient.get(`${endpoint}/completion-policy/${term.curriculum_id}`) : Promise.resolve({ policy: null }),
        ]);
        if (selected !== student || term !== selectedTerm()) return;
        completionPolicy.elements.final_term.value = policy?.final_term ?? '';
        completionPolicy.elements.minimum_credits.value = policy?.minimum_credits ?? '';
        const labels = { regular: 'Semester / annual memo', attempt: 'Examination attempt memo',
            consolidated: 'Consolidated memo', provisional: 'Provisional certificate' };
        renderCollegeTable(table, ['Document number', 'Type', 'Issued on', 'Issued by', 'Action'],
            documents.map(document => {
                const button = table.ownerDocument.createElement('button');
                button.type = 'button';
                button.textContent = 'Reprint';
                button.addEventListener('click', () => openIssued(() =>
                    apiClient.get(`${endpoint}/exam-documents/${document.id}`)).catch(reportDocumentError));
                return [issueNumber(document.id), labels[document.kind], document.issued_at.replace('T', ' '), document.issued_by, button];
            }), 'No documents have been issued for this student.');
    }

    function reportDocumentError(error) {
        status.textContent = error.message;
    }

    register.addEventListener('toggle', () => {
        if (register.open) refreshDocumentRegister().catch(reportDocumentError);
    });
    termChoice.addEventListener('change', () => {
        updatePrintAvailability();
        if (register.open) refreshDocumentRegister().catch(reportDocumentError);
    });
    bind(completionPolicy, async payload => {
        const term = selectedTerm();
        if (!term) throw new Error('Select a term first.');
        await apiClient.put(`${endpoint}/completion-policy/${term.curriculum_id}`, payload);
        status.textContent = 'Programme completion rules saved.';
    });
    bind(provisional, ({ approval_reason }) => issueStatement('provisional', approval_reason));
    onClick('exam-print-statement', () => issueStatement('regular'));
    onClick('exam-print-sitting', () => issueStatement('attempt'));
    consolidatedButton.addEventListener('click', () => issueStatement('consolidated').catch(reportDocumentError));
    onClick('exam-hall-ticket', async () => {
        const view = openPrintWindow();
        try {
            const { ticket } = await apiClient.get(`${endpoint}/exam-attempts/${current.id}/hall-ticket`);
            printPage('Examination hall ticket', main => {
                const band = document.createElement('div');
                band.className = 'exam-document-band';
                appendText(band, 'h2', ticket.school_name || 'Institution');
                const attemptLabel = { regular: 'Regular', supplementary: 'Supplementary', improvement: 'Improvement' }[ticket.attempt_type];
                appendText(band, 'p', [ticket.name, attemptLabel, ticket.academic_year].filter(Boolean).join(' · '));
                main.append(band);
                const facts = document.createElement('dl');
                facts.className = 'exam-document-grid';
                const fields = [
                    ['Student', ticket.student_name], ['Student ID', ticket.student_id], ['Programme', ticket.programme],
                    ['Department', ticket.department], ['Section', ticket.section], ['Regulation', ticket.regulation],
                    ['Admission batch', ticket.batch], [ticket.term_type === 'annual' ? 'Year' : 'Semester', ticket.semester],
                    ['Subject', `${ticket.code} · ${ticket.title}`], ['Exam date', ticket.exam_date],
                    ['Venue', ticket.venue], ['Ticket number', ticket.id], ['Seat number', ticket.seat_number],
                ];
                for (const [label, value] of fields) {
                    if (value == null || value === '') continue;
                    const item = document.createElement('div');
                    item.className = 'exam-document-field';
                    appendText(item, 'dt', label);
                    appendText(item, 'dd', String(value));
                    facts.append(item);
                }
                main.append(facts);
            }, view);
        } catch (error) {
            view.close();
            throw error;
        }
    });
    displayRules();
    return { load, clear, selectOffering, selectAssessmentTab: assessmentEditor.setTab };
}
