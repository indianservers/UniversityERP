const form = document.querySelector('#signupForm');
const status = document.querySelector('#status');
const stages = Array.from(form.querySelectorAll('[data-stage]'));
const steps = Array.from(form.querySelectorAll('[data-go-step]'));
const back = document.querySelector('#signup-back');
const next = document.querySelector('#signup-next');
const submit = document.querySelector('#signup-submit');
const moduleBox = document.querySelector('#requestedModules');
let active = 0;
let furthest = 0;
let submitting = false;

function showStage(index, focus = true) {
    active = index;
    furthest = Math.max(furthest, index);
    stages.forEach((section, position) => { section.hidden = position !== index; });
    steps.forEach((button, position) => {
        button.disabled = position > furthest;
        button.toggleAttribute('data-complete', position < index);
        if (position === index) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
    });
    back.hidden = index === 0;
    next.hidden = index === stages.length - 1;
    submit.hidden = !next.hidden;
    if (focus) stages[index].querySelector('h3').focus();
}

function showStatus(text, state) {
    status.textContent = text;
    status.dataset.state = state;
}

function validate(index) {
    const invalid = Array.from(stages[index].querySelectorAll('input,select,textarea'))
        .find(field => !field.checkValidity());
    if (!invalid) return true;
    showStage(index, false);
    invalid.reportValidity();
    return false;
}

function advance() {
    showStatus('', '');
    if (active < stages.length - 1 && validate(active)) showStage(active + 1);
}

back.addEventListener('click', () => { showStatus('', ''); showStage(active - 1); });
next.addEventListener('click', advance);
steps.forEach((button, index) => {
    button.addEventListener('click', () => {
        showStatus('', '');
        if (index <= active || validate(active)) showStage(index);
    });
});
const telephone = form.elements.phone;
telephone.addEventListener('input', () => {
    const value = telephone.value.trim();
    telephone.setCustomValidity(!value || /^\+[1-9][0-9 ()-]{6,28}$/.test(value) ? '' : 'Include a country code, for example +91 9999999999.');
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submitting) return;
    if (active < stages.length - 1) { advance(); return; }
    if (!stages.every((_, index) => validate(index))) return;
    const fields = new FormData(form);
    const payload = Object.fromEntries(fields);
    payload.modules = fields.getAll('modules');
    if (!payload.modules.length) {
        showStatus('Select at least one requested module.', 'error');
        moduleBox.querySelector('input')?.focus();
        return;
    }
    for (const key of ['authorized', 'terms', 'consent']) payload[key] = form.elements[key].checked;
    for (const key of ['students', 'staff', 'campuses']) payload[key] = Number(payload[key]);
    submitting = true;
    submit.disabled = true;
    showStatus('Submitting your application…', '');
    try {
        const response = await fetch('/api/public/college-signups', {
            method: 'POST', signal: AbortSignal.timeout(20000), credentials: 'omit',
            headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok) {
            const details = Array.isArray(result.detail) ? result.detail.map(error => error.msg).join(' ') : result.detail;
            throw new Error(details || 'Please check your details and try again.');
        }
        form.hidden = true;
        document.querySelector('#signup-heading').textContent = 'Application received';
        showStatus(result.message, 'success');
    } catch (error) {
        showStatus(error.name === 'TimeoutError'
            ? 'Submission timed out. Please retry. Repeated requests will not create duplicate applications.'
            : error.message || 'Unable to submit. Please try again.', 'error');
    } finally {
        submitting = false;
        submit.disabled = false;
    }
});

async function loadCatalogue() {
    const state = moduleBox.querySelector('p');
    state.textContent = 'Loading module catalogue…';
    moduleBox.querySelector('[data-catalogue-retry]')?.remove();
    try {
        const response = await fetch('/api/public/college-signups/catalogue', {signal: AbortSignal.timeout(10000)});
        if (!response.ok) throw new Error('Unable to load modules.');
        const {modules} = await response.json();
        state.hidden = true;
        for (const [id, title] of Object.entries(modules || {})) {
            const label = document.createElement('label');
            label.className = 'application-module';
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.name = 'modules';
            box.value = id;
            label.append(box, document.createTextNode(title));
            moduleBox.append(label);
        }
    } catch (error) {
        state.textContent = error.message;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.dataset.catalogueRetry = 'true';
        retry.className = 'campus-secondary';
        retry.textContent = 'Retry loading modules';
        retry.addEventListener('click', loadCatalogue);
        moduleBox.append(retry);
    }
}

showStage(0, false);
loadCatalogue();
