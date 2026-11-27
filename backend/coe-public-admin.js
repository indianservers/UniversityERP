const form = document.getElementById('release-upload');
const input = document.getElementById('release');
const status = document.getElementById('status');
const submit = form?.querySelector('button');
const login = document.getElementById('admin-login');
const logout = document.getElementById('admin-logout');

async function adminRequest(path, type, body) {
    const response = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': type, 'X-COE-Admin-Request': '1' },
        body,
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401 && path !== '/admin/login') location.replace('/admin/login');
    if (!response.ok) throw new Error(result.detail || 'The request failed. Try again.');
    return result;
}

login?.addEventListener('submit', async event => {
    event.preventDefault();
    const button = login.querySelector('button');
    button.disabled = true;
    status.textContent = '';
    try {
        await adminRequest('/admin/login', 'application/json', JSON.stringify(Object.fromEntries(new FormData(login))));
        location.replace('/admin/');
    } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
    }
});

logout?.addEventListener('click', async () => {
    logout.disabled = true;
    try {
        await adminRequest('/admin/logout', 'application/json');
        location.replace('/admin/login');
    } catch (error) {
        status.setAttribute('data-error', '');
        status.textContent = error.message;
        logout.disabled = false;
    }
});

form?.addEventListener('submit', async event => {
    event.preventDefault();
    const file = input.files[0];
    status.removeAttribute('data-error');
    if (!file || file.size > 10 * 1024 * 1024) {
        status.setAttribute('data-error', '');
        status.textContent = 'Choose a signed results ZIP no larger than 10 MB.';
        return;
    }
    submit.disabled = true;
    input.disabled = true;
    status.textContent = 'Verifying the signed release…';
    try {
        const result = await adminRequest('/admin/import', 'application/zip', file);
        status.textContent = result.status === 'already_imported'
            ? `Release ${result.sequence} is already active.`
            : `Release ${result.sequence} is live. ${result.results} published ${result.results === 1 ? 'result' : 'results'} imported.`;
        form.reset();
    } catch (error) {
        status.setAttribute('data-error', '');
        status.textContent = error.message || 'The release could not be uploaded.';
    } finally {
        submit.disabled = false;
        input.disabled = false;
    }
});
