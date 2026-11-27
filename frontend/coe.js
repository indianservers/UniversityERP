import { createExamSetupView } from './coe-exam-setup.js';
import { apiFetch, clearSessionCache } from './common/common.js';
import { createScanViews } from './coe-scans.js';
import { createFollowupViews } from './coe-followup.js';
import { createEvaluationViews } from './coe-evaluation.js';
import { createMarksViews } from './coe-marks.js';
import { createLiveViews } from './coe-live.js';
import { coeRoles as roleNames, loginUrl } from './coe-session.js';

const byId = id => document.getElementById(id);
const coe = '/coe';
const pages = {
    home: 'Controller Dashboard',
    exams: 'Exams',
    setup: 'Paper Setup',
    duties: 'Exam Duties',
    scans: 'Scanning & Assignments',
    evaluation: 'Evaluation Monitor',
    marks: 'Marks Management',
    audit: 'Audit History',
};
const pageIcons = {
    home:'squares-four', exams:'exam', setup:'clipboard-text', duties:'users-three',
    scans:'scan', evaluation:'chart-line-up', marks:'calculator', audit:'clock-counter-clockwise',
};
const staffHome = {
    coe_scanner: 'Scanning',
    coe_evaluator: 'My Evaluations',
    coe_operator: 'Marks Entry',
    coe_faculty_marks: 'My Marks Entry',
    coe_reviewer: 'My Reviews',
};
const state = { papers: [], preparation: new Map(), paper: '', exam: '', load: 0, identity: null };

function node(tag, value, attributes = {}) {
    const element = document.createElement(tag);
    if (value != null) element.textContent = value;
    for (const [key, attribute] of Object.entries(attributes)) element.setAttribute(key, attribute);
    return element;
}

function icon(name) {
    return node('i', null, {class:`ph ph-${name}`, 'aria-hidden':'true'});
}

function statusBadge(label, tone = 'neutral') {
    return node('span', label, {class:`status-badge status-${tone}`});
}

function button(text, action, primary = false) {
    const element = node('button', text, { type: 'button' });
    if (primary) element.className = 'primary';
    element.addEventListener('click', action);
    return element;
}

function section(parent, title) {
    const element = node('section', null, { class: 'card' });
    if (title) element.append(node('h2', title));
    parent.append(element);
    return element;
}

function field(label, control) {
    const element = node('label', label);
    if (control.tagName === 'SELECT' && !control.hasAttribute('aria-label')) {
        control.setAttribute('aria-label', label);
    }
    element.append(control);
    return element;
}

function select(options, selected = '') {
    const element = node('select');
    for (const [key, label] of options) element.append(node('option', label, { value: key }));
    if ([...element.options].some(option => option.value === String(selected))) element.value = selected;
    return element;
}

function table(parent, headers, rows) {
    const wrapper = node('div', null, { class: 'table-wrap' });
    const grid = node('table');
    const head = grid.createTHead().insertRow();
    for (const label of headers) head.append(node('th', label, { scope: 'col' }));
    const body = grid.createTBody();
    for (const row of rows) {
        const tr = body.insertRow();
        for (const value of row) {
            const cell = tr.insertCell();
            if (value instanceof Node) cell.append(value);
            else cell.textContent = value ?? '—';
        }
    }
    wrapper.append(grid);
    parent.append(wrapper);
}

async function request(path, method = 'GET', body) {
    const options = { method, cache: 'no-store' };
    if (method === 'GET') options.signal = AbortSignal.timeout(15000);
    if (body) {
        if (body instanceof FormData) {
            options.body = body;
        } else {
            options.headers = { 'Content-Type': 'application/json' };
            options.body = JSON.stringify(body);
        }
    }
    const response = await apiFetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const detail = Array.isArray(data.detail) ? data.detail.map(item => item.msg).join(' ') : data.detail?.message || data.detail;
        const error = new Error(detail || 'The examination service could not complete this request.');
        error.status = response.status;
        error.detail = data.detail;
        throw error;
    }
    return data;
}

function showNotice(message = '', error = false) {
    const notice = byId('notice');
    notice.textContent = message;
    notice.hidden = !message;
    notice.classList.toggle('error', error);
}

const ui = {node, button, section, field, select, table, request, showNotice, statusBadge};
const live = createLiveViews(ui);
const followup = createFollowupViews(ui);
const scans = createScanViews({...ui, liveScans:live.scans, followup});
const evaluation = createEvaluationViews({
    ...ui,
    facultyInbox:followup.facultyInbox,
    openPaper(id) {
        const paper = state.papers.find(item => Number(item.id) === Number(id));
        if (!paper) return;
        state.exam = examKey(paper);
        state.paper = String(paper.id);
        navigate('evaluation');
    },
    openScans(focus) {
        state.scanFocus = focus;
        navigate('scans');
    },
});
const marks = createMarksViews(ui);

function currentPage() {
    const page = location.hash.slice(1);
    return Object.hasOwn(pages, page) ? page : 'home';
}

function navigate(page) {
    if (currentPage() === page) render();
    else location.hash = page;
}

function examKey(paper) {
    return JSON.stringify([paper.name, paper.attempt_type]);
}

function paperLabel(paper) {
    return `${paper.code} · ${paper.title} · ${paper.department} · Semester ${paper.semester}`;
}

function paperPicker(parent) {
    if (!state.papers.length) {
        section(parent).append(node('p', 'No exam offerings for this academic year.'));
        return null;
    }
    const form = node('div', null, { class: 'fields paper-picker' });
    const exams = new Map(state.papers.map(paper => [examKey(paper), `${paper.name} · ${paper.attempt_type}`]));
    const requestedPaper = state.papers.find(paper => String(paper.id) === state.paper);
    const exam = select(exams, requestedPaper ? examKey(requestedPaper) : state.exam);
    const papers = state.papers.filter(paper => examKey(paper) === exam.value);
    const choosePaper = select(papers.map(paper => [paper.id, paperLabel(paper)]), state.paper);
    state.exam = exam.value;
    state.paper = choosePaper.value;
    exam.addEventListener('change', () => { state.exam = exam.value; state.paper = ''; render('Exam'); });
    choosePaper.addEventListener('change', () => { state.paper = choosePaper.value; render('Paper'); });
    const examField = field('Exam', exam);
    const paperField = field('Paper', choosePaper);
    exam.id = 'exam-picker';
    choosePaper.id = 'paper-picker';
    form.append(examField, paperField);
    const selection = node('div', null, {class:'paper-selection'});
    selection.append(form);
    parent.append(selection);
    const paper = papers.find(item => String(item.id) === state.paper);
    selection.append(node('p', [paper.programme, paper.batch, paper.regulation, paper.exam_date].filter(Boolean).join(' · '),
        { class: 'paper-context' }));
    return paper;
}

function showHome(parent, operations) {
    const ready = state.papers.filter(paper => state.preparation.get(paper.id)?.revision).length;
    const staffed = state.papers.filter(paper => state.preparation.get(paper.id)?.assigned_staff > 0).length;
    const total = state.papers.length;
    const hero = node('section',null,{class:'coe-overview','aria-labelledby':'overview-title'});
    const summary = node('div',null,{class:'overview-summary'});
    const title = node('h2','Exam preparation',{id:'overview-title'});
    const progress = node('div',null,{class:'overview-progress'});
    const progressHeading = node('div',null,{class:'progress-heading'});
    const percent = total ? Math.round(ready / total * 100) : 0;
    progressHeading.append(node('span','Paper setup complete'),node('strong',`${percent}%`));
    progress.append(progressHeading,node('progress',null,{value:ready,max:total || 1,'aria-label':'Paper setup complete'}),
        node('p',`${ready} of ${total} papers configured`));
    summary.append(title,progress);
    const shortcuts = node('nav',null,{class:'overview-shortcuts','aria-label':'Examination workflows'});
    for (const [key,label] of [['scans','Review scan batches'],['evaluation','Track evaluation'],['marks','Manage marks']]) {
        const shortcut = node('a',null,{href:`#${key}`});
        shortcut.append(icon(pageIcons[key]),node('span',label),icon('arrow-up-right'));
        shortcuts.append(shortcut);
    }
    hero.append(summary,shortcuts);
    parent.append(hero);
    const metrics = node('div', null, { class: 'metrics' });
    const counts = [
        [new Set(state.papers.map(examKey)).size, 'Exams', 'exam', 'violet'],
        [total, 'Papers', 'files', 'blue'],
        [total - ready, 'Awaiting setup', 'clipboard-text', 'amber'],
        [total - staffed, 'Awaiting staff', 'users-three', 'teal'],
    ];
    for (const [number, label, glyph, tone] of counts) {
        const card = section(metrics);
        card.classList.add('metric-card');
        const mark = node('span',null,{class:`metric-icon tone-${tone}`});
        mark.append(icon(glyph));
        const data = node('div');
        data.append(node('span', label, {class:'metric-label'}),node('strong', number, { class: 'metric-value' }));
        card.append(mark,data);
    }
    parent.append(metrics);
    if (operations) parent.append(operations);
    const queue = section(parent, 'Paper preparation');
    queue.classList.add('paper-queue');
    if (!state.papers.length) {
        queue.append(node('p', 'No exam offerings for this academic year.'));
        return;
    }
    const filters = node('div',null,{class:'fields queue-filters'});
    const search = node('input',null,{type:'search',placeholder:'Search by code, title, or exam','aria-label':'Search papers'});
    const filter = select([['all','All papers'],['setup','Awaiting setup'],['staff','Awaiting staff']]);
    filters.append(field('Find a paper',search),field('Show',filter));
    const rows = node('div',null,{'aria-live':'polite'});
    queue.append(filters,rows);
    function showPapers() {
        const term = search.value.trim().toLocaleLowerCase();
        const matching = state.papers.filter(paper => {
            const progress = state.preparation.get(paper.id);
            return [paperLabel(paper),paper.name].join(' ').toLocaleLowerCase().includes(term)
                && (filter.value !== 'setup' || !progress?.revision)
                && (filter.value !== 'staff' || !progress?.assigned_staff);
        });
        rows.replaceChildren();
        if (!matching.length) {
            rows.append(node('p','No papers match these filters.',{class:'empty-state'}));
            return;
        }
        table(rows, ['Paper', 'Exam', 'Setup', 'Assigned staff'], matching.map(paper => {
            const progress = state.preparation.get(paper.id);
            const link = node('a', `${paper.code} · ${paper.title}`, {href:'#exams',class:'paper-link'});
            link.addEventListener('click',() => {
                state.exam = examKey(paper);
                state.paper = String(paper.id);
            });
            const paperCell = node('div',null,{class:'paper-cell'});
            paperCell.append(link,node('small', [paper.department,paper.semester && `Semester ${paper.semester}`].filter(Boolean).join(' · ')),
                node('small',paper.name,{class:'paper-exam-mobile'}));
            return [paperCell,paper.name,statusBadge(progress?.revision ? 'Ready' : 'Pending',progress?.revision ? 'success' : 'warning'),
                progress?.assigned_staff ?? 0];
        }));
    }
    search.addEventListener('input',showPapers);
    filter.addEventListener('change',showPapers);
    showPapers();
}

async function showRoster(parent, paper) {
    const transfer = section(parent, 'Import ERP exam roster');
    const file = node('input', null, { type: 'file', accept: '.json,application/json' });
    transfer.append(field('Roster transfer file', file), button('Import roster', async () => {
        try {
            const selected = file.files[0];
            if (!selected) throw new Error('Choose an ERP roster transfer file.');
            if (selected.size > 5_000_000) throw new Error('Choose a roster file under 5 MB.');
            const data = await request(`${coe}/papers/${paper.id}/roster-import`, 'POST', JSON.parse(await selected.text()));
            await render();
            showNotice(`${data.imported} registrations imported · ${data.existing} already present.`);
        } catch (error) {
            showNotice(error.message, true);
        }
    }));
    const candidate = section(parent, 'Add a registered candidate');
    const registration = node('form', null, {class:'fields'});
    const studentId = node('input', null, {required:'', maxlength:45});
    const enrolmentYear = node('input', null, {required:'', maxlength:45});
    enrolmentYear.value = paper.academic_year;
    const term = node('input', null, {type:'number', required:'', min:1});
    term.value = paper.semester;
    const eligibility = select([['eligible','Eligible'], ['condoned','Condoned'], ['not_required','Not required']]);
    const seat = node('input', null, {maxlength:30});
    const addCandidate = node('button', 'Add candidate', {type:'submit', class:'primary'});
    registration.append(field('Registered student ID', studentId), field('Enrolment year', enrolmentYear),
        field('Enrolment term', term), field('Attendance eligibility', eligibility), field('Seat number', seat), addCandidate);
    registration.addEventListener('submit', async event => {
        event.preventDefault();
        addCandidate.disabled = true;
        try {
            const result = await request(`${coe}/papers/${paper.id}/candidate`, 'POST', {
                student_id:studentId.value.trim(), enrolment_year:enrolmentYear.value.trim(),
                enrolment_term:Number(term.value), eligibility:eligibility.value, seat_number:seat.value.trim() || null,
            });
            await load(1);
            showNotice(result.imported ? 'Candidate added.' : 'Candidate already registered.');
        } catch (error) {
            showNotice(error.message, true);
        } finally {
            addCandidate.disabled = false;
        }
    });
    candidate.append(registration);
    const accounts = section(parent, 'Create a candidate portal account');
    const accountForm = node('form', null, {class:'fields'});
    const accountStudent = node('input', null, {required:'', maxlength:45});
    const accountName = node('input', null, {required:'', maxlength:50, autocomplete:'off'});
    const accountPassword = node('input', null, {type:'password',required:'',minlength:8,autocomplete:'new-password'});
    const saveAccount = node('button', 'Create candidate account', {type:'submit'});
    accountForm.append(field('Candidate ID', accountStudent),field('Portal username', accountName),
        field('Portal password', accountPassword),saveAccount);
    accounts.append(accountForm);
    accountForm.addEventListener('submit', async event => {
        event.preventDefault();
        saveAccount.disabled = true;
        try {
            await request(`${coe}/papers/${paper.id}/candidate-account`, 'POST', {
                student_id:accountStudent.value.trim(), username:accountName.value.trim(), password:accountPassword.value,
            });
            accountForm.reset();
            showNotice('Candidate portal account created.');
        } catch (error) {
            showNotice(error.message, true);
        } finally {
            saveAccount.disabled = false;
        }
    });
    const roster = section(parent, 'Registered students');
    const filters = node('form', null, { class: 'fields' });
    const rows = node('div');
    const student = node('input', null, { type: 'search', maxlength: '100' });
    const sections = select([['', 'All sections']]);
    const submit = node('button', 'Search', { type: 'submit' });
    filters.append(field('Section', sections), field('Student name or ID', student), submit);
    roster.append(filters, rows);
    let query = 0;
    let search = '';
    let selectedSection = '';
    async function load(page) {
        const pending = ++query;
        rows.replaceChildren(node('p', 'Loading roster…'));
        try {
            const parameters = new URLSearchParams({ page, section: selectedSection, student: search });
            const data = await request(`/college-exam-workspace/offerings/${paper.id}?${parameters}`);
            if (pending !== query) return;
            sections.replaceChildren(node('option', 'All sections', { value: '' }), ...data.sections.map(
                value => node('option', value, { value }),
            ));
            sections.value = selectedSection;
            rows.replaceChildren(node('p', `${data.total} students`));
            if (!data.rows.length) return;
            table(rows, ['Student ID', 'Name', 'Section'], data.rows.map(row => [row.student_id, row.student_name, row.section]));
            const controls = node('div', null, { class: 'fields' });
            const previous = button('Previous', () => load(page - 1));
            const next = button('Next', () => load(page + 1));
            previous.disabled = page === 1;
            next.disabled = page * data.page_size >= data.total;
            controls.append(previous, next);
            rows.append(controls);
        } catch (error) {
            if (pending === query) rows.replaceChildren(node('p', error.message, { role: 'alert' }));
        }
    }
    filters.addEventListener('submit', event => {
        event.preventDefault();
        search = student.value.trim();
        selectedSection = sections.value;
        load(1);
    });
    sections.addEventListener('change', () => { selectedSection = sections.value; load(1); });
    await load(1);
}

function marksInput(value) {
    const input = node('input', null, { type: 'number', min: '.01', max: '10000', step: '.01', required: '' });
    input.value = value ?? '';
    return input;
}

function setupRows(form, title, rows, kind) {
    const container = section(form, title);
    const list = node('div');
    const optional = kind === 'group';
    const entries = new Map();
    function add(row = {}) {
        const line = node('div', null, { class: 'fields' });
        const label = node('input', null, { required: '', maxlength: '45' });
        label.value = row.label ?? '';
        const group = node('input', null, { maxlength: '45' });
        group.value = row.group ?? '';
        const score = optional ? node('input', null, { type: 'number', required: '', min: '1', max: '200' }) : marksInput(row.maximum);
        if (optional) score.value = row.answer_count ?? '';
        const rubric = node('textarea',null,{maxlength:'2000',rows:'2'});
        const partialCredit = node('textarea',null,{maxlength:'2000',rows:'2'});
        const subQuestions = node('textarea',null,{maxlength:'4000',rows:'2',placeholder:'[{"label":"a","maximum":2}]'});
        const choices = node('input',null,{maxlength:'1000',placeholder:'Choice A, Choice B'});
        const learningOutcomes = node('input',null,{maxlength:'1000',placeholder:'LO1, LO2'});
        rubric.value = row.rubric ?? '';
        partialCredit.value = row.partial_credit ?? '';
        subQuestions.value = row.sub_questions?.length ? JSON.stringify(row.sub_questions) : '';
        choices.value = (row.choices || []).join(', ');
        learningOutcomes.value = (row.learning_outcomes || []).join(', ');
        const remove = button('Remove', () => { entries.delete(line); line.remove(); });
        line.append(field(optional ? 'Group label' : 'Question label', label),
            field(optional ? 'Answers to score' : 'Maximum marks', score));
        if (!optional) line.append(field('Optional group label', group));
        line.append(remove);
        if (!optional) {
            const details = node('details',null,{class:'question-rubric-editor'});
            details.append(node('summary','Question rubric'),field('Expected answer or steps',rubric),
                field('Partial-credit guidance',partialCredit),
                field('Sub-questions JSON (label and maximum)',subQuestions),
                field('Choices (comma separated)',choices),
                field('Learning outcomes (comma separated)',learningOutcomes));
            line.append(details);
        }
        list.append(line);
        entries.set(line, () => optional ? { label: label.value, answer_count: score.valueAsNumber } :
            { label: label.value, maximum: score.value, group: group.value.trim() || null,
                rubric:rubric.value, partial_credit:partialCredit.value,
                sub_questions: (() => { if (!subQuestions.value.trim()) return []; try { const value = JSON.parse(subQuestions.value); if (!Array.isArray(value)) throw new Error(); return value; } catch { throw new Error(`Invalid sub-question JSON for ${label.value}.`); } })(),
                choices: choices.value.split(',').map(value => value.trim()).filter(Boolean),
                learning_outcomes: learningOutcomes.value.split(',').map(value => value.trim()).filter(Boolean) });
    }
    rows.forEach(add);
    container.append(list, button(optional ? 'Add optional group' : 'Add question', () => add()));
    return () => [...entries.values()].map(read => read());
}

async function showSetup(parent, paper) {
    const endpoint = `${coe}/papers/${paper.id}/setup`;
    const setup = await request(endpoint);
    const form = node('form', null, { class: 'stack' });
    const details = section(form, 'Paper details');
    const maximum = marksInput(setup.maximum);
    const scheme = node('textarea', null, { rows: '6', maxlength: '40000', required: '' });
    scheme.value = setup.marking_scheme ?? '';
    const fields = node('div', null, { class: 'stack' });
    fields.append(field('Paper maximum', maximum), field('Marking scheme', scheme));
    const questionDifference = marksInput(setup.discrepancy_question ?? 2);
    const totalDifference = marksInput(setup.discrepancy_total ?? 5);
    const discrepancies = node('div',null,{class:'fields'});
    discrepancies.append(field('Question discrepancy threshold (marks)',questionDifference),
        field('Total discrepancy threshold (marks)',totalDifference));
    fields.append(discrepancies);
    details.append(fields);
    const readQuestions = setupRows(form, 'Questions', setup.questions || [{}], 'question');
    const readGroups = setupRows(form, 'Optional questions', setup.optional_groups || [], 'group');
    const submit = node('button', 'Save paper setup', { type: 'submit', class: 'primary' });
    form.append(submit);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        submit.disabled = true;
        try {
            const saved = await request(endpoint, 'PUT', {
                revision: setup.revision,
                maximum: maximum.value,
                marking_scheme: scheme.value,
                discrepancy_question: questionDifference.value,
                discrepancy_total: totalDifference.value,
                questions: readQuestions(),
                optional_groups: readGroups(),
            });
            setup.revision = saved.revision;
            if (parent.isConnected) showNotice('Paper setup saved.');
        } catch (error) {
            if (parent.isConnected) showNotice(error.message, true);
        } finally {
            submit.disabled = false;
        }
    });
    parent.append(form);
}

async function showDuties(parent, paper) {
    const endpoint = `${coe}/papers/${paper.id}/duties`;
    const data = await request(endpoint);
    const wrapper = section(parent, 'Assigned staff');
    async function change(method, url, control, body) {
        control.disabled = true;
        try {
            await request(url, method, body);
            if (parent.isConnected) await render();
        } catch (error) {
            if (parent.isConnected) showNotice(error.message, true);
        } finally {
            control.disabled = false;
        }
    }
    if (data.assigned.length) {
        table(wrapper, ['Account', 'Duty', 'Status', 'Action'], data.assigned.map(item => {
            const url = `${endpoint}/${item.role}/${encodeURIComponent(item.username)}`;
            const remove = button('Remove', () => change('DELETE', url, remove));
            return [item.username, roleNames[item.role], item.active ? 'Active' : 'Account unavailable', remove];
        }));
    } else {
        wrapper.append(node('p', 'No staff assigned.'));
    }
    const create = section(parent, 'Create an examination staff account');
    const accountForm = node('form', null, {class:'fields'});
    const usernameInput = node('input', null, {required:'', maxlength:50, autocomplete:'off'});
    const passwordInput = node('input', null, {type:'password', required:'', minlength:8, autocomplete:'new-password'});
    const roleInput = select(Object.entries(roleNames).filter(([role]) => role !== 'coe'));
    const createAccount = node('button', 'Create and assign', {type:'submit', class:'primary'});
    accountForm.append(field('Username', usernameInput), field('Temporary password', passwordInput),
        field('Duty role', roleInput), createAccount);
    accountForm.addEventListener('submit', event => {
        event.preventDefault();
        change('POST', `${coe}/papers/${paper.id}/duty-account`, createAccount, {
            username:usernameInput.value.trim(), password:passwordInput.value, role:roleInput.value,
        });
    });
    create.append(accountForm);
    const add = section(parent, 'Assign a duty');
    if (!data.staff.length) {
        add.append(node('p', 'Create an examination staff account above.'));
        return;
    }
    const form = node('form', null, { class: 'fields' });
    const staff = select(data.staff.map((person, index) => [index, `${person.username} · ${roleNames[person.role]}`]));
    const submit = node('button', 'Assign to paper', { class: 'primary', type: 'submit' });
    form.append(field('Examination staff account', staff), submit);
    form.addEventListener('submit', event => {
        event.preventDefault();
        const { role, username } = data.staff[Number(staff.value)];
        change('PUT', endpoint, submit, { role, username });
    });
    add.append(form);
}

function auditDetail(row) {
    const detail = typeof row.detail === 'string' ? JSON.parse(row.detail) : row.detail;
    if (detail.username) return `${detail.username} · ${roleNames[detail.role]}`;
    if (!detail.questions) {
        const fields = {
            batch_id: 'Batch', script_id: 'Script', script_ids: 'Scripts', attempt_id: 'Registration',
            student_id: 'Student ID', evaluator_id: 'Evaluator account ID', due_date: 'Due date',
            label: 'Name', note: 'Reason', status: 'Status', verified: 'Verified', revision: 'Revision', total: 'Total',
            comments: 'Comments', scores: 'Question marks',
            attempt_ids: 'Registrations', component: 'Evaluation component', sample_id: 'Quality check',
            strategy: 'Sampling method', previous_evaluator_id: 'Previous evaluator',
        };
        const summary = Object.entries(detail).filter(([key]) => fields[key]).map(([key, value]) =>
            `${fields[key]} · ${key === 'scores' ? Object.entries(value).map(([label, mark]) => `${label}=${mark}`).join(', ') : value ?? '—'}`).join(' / ');
        if (!detail.previous_draft) return summary;
        const archived = node('div');
        const expansion = node('details');
        const draft = detail.previous_draft;
        expansion.append(node('summary','Archived draft'),node('p',Object.entries(draft.scores || {}).map(([label,mark]) =>
            `Question ${label} · ${mark}${(draft.not_attempted || []).includes(label) ? ' · Not attempted' : ''}`).join('\n') || 'No marks entered.'));
        if (draft.comments) expansion.append(node('p',draft.comments));
        for (const annotation of draft.annotations || []) expansion.append(node('p',
            `Page ${annotation.page} · Question ${annotation.question} · ${annotation.text}`));
        archived.append(node('p',summary),expansion);
        return archived;
    }
    const expansion = node('details');
    expansion.append(node('summary', `Revision ${detail.revision} · ${detail.maximum} marks`),
        node('p', detail.questions.map(question => [question.label, question.maximum, question.group].filter(Boolean).join(' · ')).join('\n')));
    if (detail.optional_groups.length) {
        expansion.append(node('p', detail.optional_groups.map(group => `${group.label} · Score ${group.answer_count}`).join('\n')));
    }
    expansion.append(node('p', detail.marking_scheme));
    return expansion;
}

async function showAudit(parent, paper) {
    const activity = section(parent, 'Paper activity');
    async function load(before = 0) {
        const result = await request(`${coe}/papers/${paper.id}/audit?before=${before}`);
        activity.replaceChildren(node('h2', 'Paper activity'));
        if (!result.rows.length) activity.append(node('p', 'No activity recorded.'));
        else table(activity, ['Time', 'Account', 'Action', 'Details'], result.rows.map(row =>
            [row.created_at.replace('T', ' '), row.actor, row.action, auditDetail(row)]));
        if (before) activity.append(button('Latest activity', () => load(0).catch(report)));
        if (result.next) activity.append(button('Older activity', () => load(result.next).catch(report)));
    }
    function report(error) {
        if (parent.isConnected) showNotice(error.message, true);
    }
    await load();
}

const showExamCreation = createExamSetupView({node, field, select, request, showNotice});

async function render(focus = '') {
    if (state.identity?.role !== 'coe') return;
    const current = ++state.load;
    const page = currentPage();
    byId('title').textContent = pages[page];
    for (const link of byId('navigation').children) {
        if (link.hash === `#${page}`) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }
    showNotice();
    const content = node('div');
    byId('view').replaceChildren(content);
    const year = state.identity.current_year;
    if (!year) {
        section(content).append(node('p', 'Set an academic year in Institute Setup to list exam offerings.'));
        return;
    }
    try {
        if (state.year !== year || page === 'home') {
            content.append(node('p', 'Loading exams…'));
            const query = new URLSearchParams({ academic_year: year });
            const reference = request(`/college-academics/exam-offerings?${query}`);
            const progress = page === 'home' ? request(`${coe}/preparation?${query}`) : Promise.resolve([]);
            const [data, preparation] = await Promise.all([reference, progress]);
            if (current !== state.load) return;
            state.year = year;
            state.papers = data.offerings.filter(paper => paper.exam_authority !== 'affiliated');
            state.preparation = new Map(preparation.map(row => [row.id, row]));
            content.replaceChildren();
        }
        if (page === 'home') {
            const operations = state.papers.length ? section(node('div'), 'Live paper operations') : null;
            if (operations) {
                const paper = paperPicker(operations);
                const queues = node('div', null, {class:'dashboard-queues'});
                operations.append(queues);
                showHome(content, operations);
                live.scans(queues, paper);
                live.evaluations(queues, paper);
            }
            if (!operations) showHome(content);
            if (operations && focus) byId(focus === 'Exam' ? 'exam-picker' : 'paper-picker').focus();
            if (state.papers.length) followup.daily(content,year,(id,page)=>{
                const paper = state.papers.find(row=>Number(row.id)===Number(id));
                if (!paper) return;
                state.exam = examKey(paper);
                state.paper = String(id);
                navigate(page);
            });
            return;
        }
        if (page === 'exams') await showExamCreation(content, year, async id => {
            state.year = null;
            state.paper = String(id);
            await render();
        });
        const paper = paperPicker(content);
        if (!paper) return;
        if (focus) byId(focus === 'Exam' ? 'exam-picker' : 'paper-picker').focus();
        const scanFocus = state.scanFocus;
        delete state.scanFocus;
        const renderPage = { exams: showRoster, setup: showSetup, duties: showDuties, audit: showAudit,
            scans: (target, selected) => scans.showScans(target, selected, true,scanFocus), evaluation: evaluation.monitor,
            marks: (target, selected) => marks.paperMarks(target, selected, 'coe') };
        await renderPage[page](content, paper);
    } catch (error) {
        if (current === state.load) {
            content.querySelector('p')?.remove();
            showNotice(error.message, true);
        }
    }
}

async function start() {
    const status = byId('access-status');
    try {
        state.identity = await request(`${coe}/home`);
        const { role, username, current_year: year } = state.identity;
        byId('account').textContent = username;
        byId('account').title = roleNames[role];
        byId('account-role').textContent = roleNames[role];
        byId('account-avatar').textContent = username.slice(0,2).toUpperCase();
        byId('logout').addEventListener('click', async event => {
            const control = event.currentTarget;
            control.disabled = true;
            try {
                await request('/auth/logout', 'POST');
                clearSessionCache();
                location.replace(loginUrl);
            } catch (error) {
                showNotice(error.message, true);
                control.disabled = false;
            }
        });
        status.hidden = true;
        byId('workspace').hidden = false;
        if (role !== 'coe') {
            byId('title').textContent = staffHome[role];
            try {
                if (role === 'coe_evaluator') await evaluation.facultyHome(byId('view'));
                else if (role === 'coe_scanner') await scans.scannerHome(byId('view'));
                else if (role === 'coe_reviewer') {
                    const navigation = byId('navigation');
                    const scripts = button('Script reviews', () => switchReview('scripts'));
                    const batches = button('Marks reviews', () => switchReview('marks'));
                    scripts.prepend(icon('clipboard-text'));
                    batches.prepend(icon('checks'));
                    navigation.append(scripts, batches);
                    enableMenu();
                    async function switchReview(view) {
                        scripts.setAttribute('aria-pressed', String(view === 'scripts'));
                        batches.setAttribute('aria-pressed', String(view === 'marks'));
                        const panel = node('div');
                        byId('view').replaceChildren(panel);
                        showNotice();
                        try {
                            if (view === 'scripts') await evaluation.reviewerHome(panel);
                            else await marks.staffMarks(panel, role);
                        } catch (error) {
                            if (panel.isConnected) showNotice(error.message, true);
                        }
                    }
                    await switchReview('scripts');
                } else await marks.staffMarks(byId('view'), role);
            } catch (error) {
                showNotice(error.message, true);
            }
            return;
        }
        for (const [key, title] of Object.entries(pages)) {
            const link = node('a',null,{href:`#${key}`});
            link.append(icon(pageIcons[key]),node('span',title));
            byId('navigation').append(link);
        }
        enableMenu();
        const applications = node('a', null, {href:'./CollegeExamApplications.html'});
        applications.append(icon('clipboard-text'), node('span','Revaluation applications'));
        byId('navigation').append(applications);
        const parameters = new URLSearchParams(location.search);
        state.paper = parameters.get('paper') || '';
        byId('year').textContent = year || 'Not configured';
        byId('year-field').hidden = false;
        window.addEventListener('hashchange', () => { render(); byId('title').focus(); });
        await render();
    } catch (error) {
        if (error.status === 401) {
            location.replace(loginUrl);
            return;
        }
        status.classList.add('error');
        status.textContent = error.message;
        status.append(' ', node('a', 'COE sign in', {href:loginUrl}));
    }
}

function enableMenu() {
    const toggle = byId('menu-toggle');
    const navigation = byId('navigation');
    toggle.hidden = false;
    toggle.addEventListener('click',() => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded',String(open));
        navigation.classList.toggle('is-open',open);
    });
    navigation.addEventListener('click',event => {
        if (!event.target.closest('a, button') || !matchMedia('(max-width: 760px)').matches) return;
        toggle.setAttribute('aria-expanded','false');
        navigation.classList.remove('is-open');
        toggle.focus();
    });
}

document.querySelector('.skip-link').addEventListener('click', event => {
    event.preventDefault();
    byId('main-content').focus();
});

start();
