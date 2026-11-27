import { API_BASE, clearSessionCache } from './common/common.js';
import { workspaceUrl } from './coe-session.js';

const form = document.querySelector('#coe-sign-in');
const error = document.querySelector('#sign-in-error');
const institute = form.elements.school_code;
institute.value = new URLSearchParams(location.search).get('school_code') || '';

const password = form.elements.password;
const showPassword = document.querySelector('#show-password');
showPassword.addEventListener('click', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    showPassword.setAttribute('aria-pressed', String(visible));
    showPassword.textContent = visible ? 'Hide password' : 'Show password';
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    button.textContent = 'Signing in...';
    error.hidden = true;
    const credentials = Object.fromEntries(new FormData(form));
    credentials.username = credentials.username.trim();
    credentials.school_code = credentials.school_code.trim().toUpperCase();
    try {
        const response = await fetch(`${API_BASE}/auth/coe/login`, {
            method: 'POST',
            credentials: 'include',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(credentials),
            signal: AbortSignal.timeout(15000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Sign-in is unavailable. Try again.');
        clearSessionCache();
        location.replace(workspaceUrl);
    } catch (failure) {
        error.textContent = failure.message;
        error.hidden = false;
    } finally {
        button.disabled = false;
        button.textContent = 'Sign in';
    }
});
