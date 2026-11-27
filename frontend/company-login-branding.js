let client, revision = '', busy = false, initialized = false;
const slots = [
    ['logo', 'Login logo', 'Square image, ideally 512 × 512 px.'],
    ['header', 'Header image', 'Square image, ideally 512 × 512 px.'],
    ['left', 'Left-side image', 'Portrait image, ideally 900 × 1200 px.'],
    ['footer', 'Footer image', 'Wide image, ideally 1200 × 240 px.'],
];
const section = () => document.getElementById('companyLoginBranding');
const status = text => { document.getElementById('company-branding-status').textContent = text; };

export function lockCompanyLoginBranding() {
    section().hidden = true;
    revision = '';
}

function render(result) {
    revision = result.revision;
    section().hidden = !result.enabled;
    if (!result.enabled) return;
    for (const [slot] of slots) {
        const image = document.getElementById('company-branding-preview-' + slot);
        const key = slot === 'logo' ? 'logo_url' : `login_${slot}_image_url`;
        image.src = result.images[key] || '';
        image.hidden = !result.images[key];
        document.getElementById('company-branding-empty-' + slot).hidden = !!result.images[key];
    }
}

async function save(slot, remove, form) {
    if (busy) return;
    if (!revision) { status('Refresh login images before saving.'); return; }
    const file = form.elements.image.files[0];
    if (!remove && !file) { status('Choose an image first.'); return; }
    if (file && !remove && file.size > 2 * 1024 * 1024) { status('Choose an image no larger than 2 MB.'); return; }
    if (remove && !confirm('Reset this image on the shared login page for every school?')) return;
    const body = new FormData();
    body.set('expected_revision', revision); body.set('remove', String(remove));
    if (!remove) body.set('image', file);
    busy = true;
    const controls = section().querySelectorAll('button,input');
    controls.forEach(control => { control.disabled = true; });
    status('Saving shared login image…');
    try {
        const result = await client('/login-branding/' + slot, {method: 'POST', body, headers: {'X-ERP-Company-Branding': '1'}});
        render(result); form.reset();
        status('Saved. The shared login page now uses these images. School workspace logos are unchanged.');
    } catch (error) { status(error.message); }
    finally { busy = false; controls.forEach(control => { control.disabled = false; }); }
}

export async function loadCompanyLoginBranding(api) {
    client = api;
    if (!initialized) {
        initialized = true;
        const grid = document.getElementById('company-branding-grid');
        for (const [slot, title, hint] of slots) {
            const form = document.createElement('form'); form.className = 'company-branding-card';
            const heading = document.createElement('h3'); heading.textContent = title;
            const preview = document.createElement('div'); preview.className = 'company-branding-preview';
            const image = document.createElement('img'); image.id = 'company-branding-preview-' + slot; image.alt = title + ' preview'; image.hidden = true;
            const empty = document.createElement('span'); empty.id = 'company-branding-empty-' + slot; empty.textContent = 'No image selected'; preview.append(image, empty);
            const description = document.createElement('p'); description.textContent = hint;
            const input = document.createElement('input'); input.type = 'file'; input.name = 'image'; input.accept = 'image/png,image/jpeg,image/webp'; input.setAttribute('aria-label', title + ' file');
            const actions = document.createElement('div'); actions.className = 'actions';
            const upload = document.createElement('button'); upload.type = 'submit'; upload.className = 'btn-primary'; upload.textContent = 'Upload ' + title.toLowerCase();
            const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'btn-light'; reset.textContent = 'Reset ' + title.toLowerCase(); reset.onclick = () => save(slot, true, form);
            actions.append(upload, reset); form.append(heading, preview, description, input, actions); grid.append(form);
            form.onsubmit = event => { event.preventDefault(); save(slot, false, form); };
        }
        document.getElementById('company-branding-refresh').onclick = () => loadCompanyLoginBranding(client);
    }
    try { render(await client('/login-branding')); status('PNG, JPEG or WebP · Up to 2 MB per image. Resetting the logo restores the default platform mark.'); }
    catch (error) { section().hidden = false; revision = ''; status('Login image settings could not be loaded: ' + error.message); }
}
