const kinds = [
    ['internal', 'Internal'], ['external', 'External'], ['theory', 'Theory'],
    ['practical', 'Practical'], ['viva', 'Viva'], ['project', 'Project'], ['assignment', 'Assignment'],
];
const componentFields = [
    ['code', 'Component code', 'text', { maxLength: 24 }],
    ['label', 'Component name', 'text', { maxLength: 80 }],
    ['kind', 'Assessment type', 'select'],
    ['maximum', 'Maximum marks', 'number', { min: .01, max: 10000 }],
    ['minimum', 'Pass marks', 'number', { min: 0, max: 10000 }],
    ['weight', 'Weight (%)', 'number', { min: .01, max: 100 }],
];
const gradeFields = [
    ['grade', 'Grade', 'text', { maxLength: 12 }],
    ['minimum_percent', 'Minimum (%)', 'number', { min: 0, max: 100 }],
    ['points', 'Grade points', 'number', { min: 0, max: 100 }],
];
const starterRules = {
    components: [
        { code: 'INT', label: 'Internal marks', kind: 'internal', maximum: 30, minimum: 12, weight: 30 },
        { code: 'EXT', label: 'External marks', kind: 'external', maximum: 70, minimum: 28, weight: 70 },
    ],
    overall_minimum: 40,
    grades: [
        { minimum_percent: 80, grade: 'A', points: 10 },
        { minimum_percent: 60, grade: 'B', points: 8 },
        { minimum_percent: 40, grade: 'C', points: 6 },
    ],
};

function findInvalidNumber(value, minimum, maximum) {
    const text = String(value ?? '').trim();
    const number = Number(text);
    return !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) || number < minimum || number > maximum;
}

export function validateCollegeAssessment(rules) {
    const codes = new Set();
    let weight = 0;
    for (const [index, item] of rules.components.entries()) {
        const label = `Component ${index + 1}`;
        if (!/^[\w-]{1,24}$/.test(item.code.trim())) {
            return { tab: 'components', message: `${label}: enter a valid code using letters, digits, underscores or hyphens.` };
        }
        const code = item.code.trim().toLowerCase();
        if (codes.has(code)) return { tab: 'components', message: `${label}: component codes must be unique.` };
        codes.add(code);
        if (!item.label.trim()) return { tab: 'components', message: `${label}: enter a name.` };
        if (findInvalidNumber(item.maximum, .01, 10000) || findInvalidNumber(item.minimum, 0, 10000)) {
            return { tab: 'components', message: `${label}: enter valid maximum and pass marks.` };
        }
        if (Number(item.minimum) > Number(item.maximum)) {
            return { tab: 'components', message: `${label}: pass marks cannot exceed maximum marks.` };
        }
        if (findInvalidNumber(item.weight, .01, 100)) {
            return { tab: 'components', message: `${label}: enter a weight greater than 0 and at most 100%.` };
        }
        weight += Math.round(Number(item.weight) * 100);
    }
    if (!rules.components.length || weight !== 10000) return { tab: 'components', message: 'Component weights must add up to 100%.' };
    if (findInvalidNumber(rules.overall_minimum, 0, 100)) return { tab: 'grades', message: 'Enter an overall pass percentage from 0 to 100.' };
    const thresholds = new Set();
    for (const [index, band] of rules.grades.entries()) {
        const label = `Grade band ${index + 1}`;
        if (!band.grade.trim()) return { tab: 'grades', message: `${label}: enter a grade label.` };
        if (findInvalidNumber(band.minimum_percent, 0, 100) || findInvalidNumber(band.points, 0, 100)) {
            return { tab: 'grades', message: `${label}: enter a valid minimum percentage and grade points from 0 to 100.` };
        }
        const threshold = Number(band.minimum_percent);
        if (thresholds.has(threshold)) return { tab: 'grades', message: 'Each grade band needs a different minimum percentage.' };
        thresholds.add(threshold);
    }
    if (!thresholds.size || Math.min(...thresholds) > Number(rules.overall_minimum)) {
        return { tab: 'grades', message: 'The lowest grade band must start at or below the overall pass percentage.' };
    }
    return null;
}

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function action(label, callback) {
    const button = element('button', label, 'btn btn-secondary');
    button.type = 'button';
    button.addEventListener('click', callback);
    return button;
}

function numberInput(settings, label) {
    const input = element('input');
    input.type = 'number';
    input.step = '.01';
    Object.assign(input, settings);
    input.setAttribute('aria-label', label);
    return input;
}

function mountInput(config, label, value, onChange) {
    const [key, , type, attrs] = config;
    let control;
    if (type === 'select') {
        control = element('select');
        control.append(...kinds.map(([value, caption]) => new Option(caption, value)));
        control.setAttribute('aria-label', label);
    } else if (type === 'number') {
        control = numberInput(attrs, label);
    } else {
        control = element('input');
        control.type = 'text';
        Object.assign(control, attrs);
        control.setAttribute('aria-label', label);
    }
    control.dataset.field = key;
    control.value = value;
    control.addEventListener(type === 'select' ? 'change' : 'input', () => onChange(key, control.value));
    return control;
}

function grid(columns, variant) {
    const clip = element('div', null, 'ca-assessment-table-scroll');
    const table = element('table', null, `data-table ca-assessment-grid ca-assessment-${variant}`);
    const row = table.createTHead().insertRow();
    for (const column of columns) {
        const heading = element('th', column);
        heading.scope = 'col';
        row.append(heading);
    }
    const rows = table.createTBody();
    clip.append(table);
    return { clip, rows };
}

export function mountCollegeAssessment(form) {
    const legacy = form.elements.rules;
    const host = element('div', null, 'ca-assessment-editor');
    if (legacy) (legacy.closest('label') || legacy).replaceWith(host);
    else (form.querySelector('fieldset') || form).append(host);

    const tabs = element('div', null, 'ca-assessment-tabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Assessment configuration');
    const componentsPanel = element('section', null, 'ca-assessment-panel');
    const gradesPanel = element('section', null, 'ca-assessment-panel');
    const feedback = element('p', null, 'ca-assessment-feedback');
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    const activity = element('p', null, 'ca-assessment-instructions');
    const footer = element('div', null, 'ca-assessment-footer');
    const paperGrid = grid(['No.', ...componentFields.map(field => field[1]), 'Actions'], 'papers');
    const gradeGrid = grid(['Grade', 'Minimum %', 'Upper bound', 'Grade points', 'Actions'], 'grades');
    const weightTotal = element('span', null, 'ca-assessment-weight');
    const componentTools = element('div', null, 'ca-assessment-tools');
    const gradeTools = element('div', null, 'ca-assessment-tools');
    const drafts = new Map();

    let offering;
    let rules;
    let activeTab = 'components';
    let readOnly = false;

    function setTab(next) {
        activeTab = next === 'grades' ? 'grades' : 'components';
        for (const button of tabs.querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button.dataset.assessmentTab === activeTab));
        }
        componentsPanel.hidden = !rules || activeTab !== 'components';
        gradesPanel.hidden = !rules || activeTab !== 'grades';
    }

    for (const [key, label] of [['components', 'Papers & components'], ['grades', 'Grade bands']]) {
        const button = action(label, () => setTab(key));
        button.dataset.assessmentTab = key;
        tabs.append(button);
    }
    const overallLabel = element('label', 'Overall pass %');
    const overall = numberInput({ min: 0, max: 100 }, 'Overall pass percentage');
    overallLabel.append(overall);
    overall.addEventListener('input', () => {
        rules.overall_minimum = overall.value;
        changed();
    });
    const makeBulkField = (title, range) => {
        const titleNode = element('label', title);
        const input = numberInput(range, title);
        titleNode.append(input);
        return [titleNode, input];
    };
    const [bulkMaxLabel, maxAll] = makeBulkField('Max for all', { min: .01, max: 10000 });
    const [bulkPassLabel, passAll] = makeBulkField('Pass for all', { min: 0, max: 10000 });

    const addComponent = action('Add component', () => {
        if (rules.components.length >= 20) return;
        rules.components.push({ code: '', label: '', kind: 'theory', maximum: '', minimum: '', weight: '' });
        changed();
        renderComponents();
        paperGrid.rows.lastElementChild.querySelector('input')?.focus();
    });
    const applyBulk = action('Apply marks to rows', () => {
        if (findInvalidNumber(maxAll.value, .01, 10000) || findInvalidNumber(passAll.value, 0, Number(maxAll.value))) {
            report('Enter valid bulk maximum and pass marks before applying.', true);
            return;
        }
        for (const component of rules.components) {
            component.maximum = maxAll.value;
            component.minimum = passAll.value;
        }
        changed();
        renderComponents();
        report('Maximum and pass marks applied to every component.');
    });
    const addGrade = action('Add grade band', () => {
        if (rules.grades.length >= 20) return;
        rules.grades.push({ grade: '', minimum_percent: '', points: '' });
        changed();
        renderGrades();
        gradeGrid.rows.lastElementChild.querySelector('input')?.focus();
    });

    componentTools.append(addComponent, bulkMaxLabel, bulkPassLabel, applyBulk, weightTotal);
    gradeTools.append(addGrade, overallLabel);
    componentsPanel.append(componentTools, paperGrid.clip);
    gradesPanel.append(gradeTools,
        element('p', 'Each band ends before the next band begins. The highest band includes 100%.', 'ca-assessment-instructions'),
        gradeGrid.clip);
    footer.append(feedback);
    host.append(activity, tabs, componentsPanel, gradesPanel, footer);
    setTab(activeTab);

    function report(message, error = false) {
        feedback.textContent = message;
        feedback.toggleAttribute('data-error', error);
    }

    function updateWeight() {
        const weight = rules.components.reduce((sum, item) => sum + Math.round((Number(item.weight) || 0) * 100), 0);
        weightTotal.textContent = `Total weight ${weight / 100}% / 100%`;
        weightTotal.toggleAttribute('data-valid', weight === 10000);
    }

    function changed() {
        if (offering) drafts.set(String(offering.id), rules);
        report('Unsaved changes');
        updateWeight();
    }

    function setEnabled() {
        if (!rules) return;
        addComponent.disabled = readOnly || rules.components.length >= 20;
        addGrade.disabled = readOnly || rules.grades.length >= 20;
        applyBulk.disabled = readOnly;
        maxAll.disabled = readOnly;
        passAll.disabled = readOnly;
        overall.disabled = readOnly;
    }

    function renderComponents() {
        paperGrid.rows.replaceChildren();
        for (const [index, item] of rules.components.entries()) {
            const row = paperGrid.rows.insertRow();
            row.insertCell().textContent = String(index + 1);
            for (const config of componentFields) {
                const control = mountInput(config, `Component ${index + 1}: ${config[1]}`, item[config[0]], (key, value) => {
                    item[key] = value;
                    changed();
                });
                control.disabled = readOnly;
                row.insertCell().append(control);
            }
            const remove = action('Remove', () => {
                rules.components.splice(index, 1);
                changed();
                renderComponents();
            });
            remove.setAttribute('aria-label', `Remove component ${index + 1}`);
            remove.disabled = readOnly || rules.components.length < 2;
            row.insertCell().append(remove);
        }
        setEnabled();
        updateWeight();
    }

    function updateGradeBounds() {
        const valid = rules.grades.map(row => row.minimum_percent).filter(value => !findInvalidNumber(value, 0, 100)).map(Number);
        for (const [index, band] of rules.grades.entries()) {
            const minimum = Number(band.minimum_percent);
            const next = Math.min(...valid.filter(value => value > minimum));
            gradeGrid.rows.rows[index].cells[2].textContent = findInvalidNumber(band.minimum_percent, 0, 100)
                ? '—' : Number.isFinite(next) ? `Below ${next}%` : '100%';
        }
    }

    function renderGrades() {
        gradeGrid.rows.replaceChildren();
        overall.value = rules.overall_minimum;
        for (const [index, item] of rules.grades.entries()) {
            const row = gradeGrid.rows.insertRow();
            for (const config of gradeFields) {
                if (config[0] === 'points') row.insertCell();
                const control = mountInput(config, `Grade band ${index + 1}: ${config[1]}`, item[config[0]], (key, value) => {
                    item[key] = value;
                    changed();
                    updateGradeBounds();
                });
                control.disabled = readOnly;
                row.insertCell().append(control);
            }
            const remove = action('Remove', () => {
                rules.grades.splice(index, 1);
                changed();
                renderGrades();
            });
            remove.setAttribute('aria-label', `Remove grade band ${index + 1}`);
            remove.disabled = readOnly || rules.grades.length < 2;
            row.insertCell().append(remove);
        }
        updateGradeBounds();
        setEnabled();
    }

    function load(selected) {
        offering = selected;
        const submit = form.querySelector('button[type="submit"]');
        if (!selected) {
            rules = null;
            tabs.hidden = componentsPanel.hidden = gradesPanel.hidden = true;
            activity.textContent = 'Select an offering to configure its papers and grades.';
            report('');
            if (submit) submit.disabled = true;
            return;
        }
        tabs.hidden = false;
        const stored = typeof selected.assessment_rules === 'string' ? JSON.parse(selected.assessment_rules) : selected.assessment_rules;
        rules = drafts.get(String(selected.id)) || structuredClone(stored || starterRules);
        readOnly = Boolean(selected.assessment_locked);
        activity.textContent = readOnly ? 'Papers and grades are locked because marks have been recorded.'
            : stored ? 'Changes to papers and grade bands are saved together.' : 'Edit the suggested configuration before saving this offering.';
        if (submit) submit.disabled = readOnly;
        renderComponents();
        renderGrades();
        setTab(activeTab);
        report(drafts.has(String(selected.id)) ? 'Unsaved changes' : '');
    }

    function payload() {
        if (!offering || !rules || readOnly) throw new Error('Select an editable examination offering.');
        const problem = validateCollegeAssessment(rules);
        if (problem) {
            setTab(problem.tab);
            report(problem.message, true);
            return null;
        }
        return {
            components: rules.components.map(item => ({ ...item, code: item.code.trim(), label: item.label.trim() })),
            overall_minimum: rules.overall_minimum,
            grades: rules.grades.map(item => ({ ...item, grade: item.grade.trim() })),
        };
    }

    function saved(id) {
        drafts.delete(String(id));
        if (String(offering?.id) === String(id)) report('Papers and grade bands saved.');
    }

    return { load, payload, saved, setTab, report };
}
