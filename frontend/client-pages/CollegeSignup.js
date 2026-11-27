const form = document.querySelector('#signupForm');
const status = document.querySelector('#status');
let submitting=false;
form.addEventListener('submit', async event => {
    event.preventDefault();
    if(submitting)return;
    submitting=true;
    const button = form.querySelector('button');
    button.disabled = true;
    status.className = '';
    status.textContent = 'Submitting your application…';
    try {
        const payload = Object.fromEntries(new FormData(form));
        for (const key of ['authorized','terms','consent']) payload[key] = form.elements[key].checked;
        for (const key of ['students','staff','campuses']) payload[key] = Number(payload[key]);
        payload.modules = new FormData(form).getAll('modules');
        if (!payload.modules.length) throw new Error('Select at least one requested module.');
        const response = await fetch('/api/public/college-signups', {method:'POST', signal:AbortSignal.timeout(20000), credentials:'omit', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
        const result = await response.json();
        if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Please check your details and try again.');
        form.hidden = true;
        status.className = 'success';
        status.textContent = '';
        document.querySelector('#confirmation-message').textContent = result.message || 'Your request was submitted successfully.';
        const confirmation = document.querySelector('#confirmation');
        confirmation.hidden = false;
        confirmation.focus();
        confirmation.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (error) {
        status.className = 'error';
        status.textContent = error.name==='TimeoutError'?'Submission timed out. Please retry; repeated requests will not create duplicate applications.':error.message || 'Unable to submit. Please try again.';
    } finally { button.disabled = false; submitting=false; }
});

async function loadCatalogue() {
    const box = document.querySelector('#requestedModules');
    try {
        const response = await fetch('/api/public/college-signups/catalogue');
        if (!response.ok) throw new Error('Unable to load modules. Reload to retry.');
        const data = await response.json();
        box.querySelector('p').remove();
        for (const [id, title] of Object.entries(data.modules)) {
            const label = document.createElement('label'); label.className = 'check';
            const input = document.createElement('input'); input.type = 'checkbox'; input.name = 'modules'; input.value = id;
            label.append(input, document.createTextNode(title)); box.append(label);
        }
    } catch (error) { box.querySelector('p').textContent = error.message; }
}
loadCatalogue();
