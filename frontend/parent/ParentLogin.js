import { apiFetch, clearOfflineSyncCache, clearSessionCache, getSetupStatus, parseResponsePayload, redirectIfSetupRequired } from '../common/common.js';
import { hallTicketPage } from './hall-ticket-link.mjs';

const form = document.getElementById('parentLoginForm');
const btn = document.getElementById('p_login_btn');
const loginError = document.getElementById('parent-login-error');
const schoolCodeInput = document.getElementById('p_school_code');
const usernameInput = document.getElementById('p_username');

function showLoginError(message) {
    loginError.textContent = message;
    loginError.hidden = !message;
}

const schoolNameText = document.getElementById('p_school_name_text');
const rememberDeviceInput = document.getElementById('p_remember_device');
const forgotPasswordLink = document.getElementById('forgotPasswordLink');
const forgotPasswordPanel = document.getElementById('forgotPasswordPanel');
const forgotIdentifier = document.getElementById('forgotIdentifier');
const forgotSubmit = document.getElementById('forgotSubmit');
const forgotStatus = document.getElementById('forgotStatus');
const resetPasswordPanel = document.getElementById('resetPasswordPanel');
const resetNewPassword = document.getElementById('resetNewPassword');
const resetSubmit = document.getElementById('resetSubmit');
const resetStatus = document.getElementById('resetStatus');
const parentLoginTicker = document.getElementById('parentLoginTicker');
const parentInstallBtn = document.getElementById('parentInstallBtn');
const parentInstallHelp = document.getElementById('parentInstallHelp');
const PARENT_DEVICE_STORAGE_KEY = 'erp_parent_device_token';
let deferredInstallPrompt = null;
const params = new URLSearchParams(window.location.search);
const dashboardPage = hallTicketPage('./ParentDashboard.html', window.location.search);
const resetToken = params.get('reset_token') || '';
const schoolCodeFromLink = normalizeSchoolCode(params.get('school_code') || params.get('schoolcode'));
const SCHOOL_CODE_STORAGE_KEY = 'erp_parent_school_code';
const announcementPanel = parentLoginTicker.closest('.announcement-ticker');
let fixedSchool = false;
let schoolLookup;

function normalizeSchoolCode(value) {
    return (value || '').trim().toUpperCase();
}

function getSchoolCode() {
    const code = normalizeSchoolCode(schoolCodeInput.value);
    schoolCodeInput.value = code;
    if (!code) {
        schoolCodeInput.reportValidity();
        return '';
    }
    return code;
}

function clearSchoolInfo() {
    schoolLookup?.abort();
    schoolNameText.textContent = fixedSchool ? '' : 'Use the code provided by your school.';
    announcementPanel.hidden = true;
    announcementPanel.open = false;
    parentLoginTicker.replaceChildren();
}

async function loadSchoolInfoForLogin(code, fallbackName = '') {
    clearSchoolInfo();
    schoolNameText.textContent = fallbackName || schoolNameText.textContent;
    if (!code || resetToken) return;
    schoolLookup = new AbortController();
    const signal = schoolLookup.signal;
    try {
        const res = await apiFetch(`/school/login-info?code=${encodeURIComponent(code)}`, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
        });
        if (!res.ok) return;
        const info = await parseResponsePayload(res);
        if (!info || signal.aborted) return;
        schoolNameText.textContent = info.name || schoolNameText.textContent;
        const lines = String(info.login_ticker_text || '').split(/\r?\n|\|/).map(line => line.trim()).filter(Boolean);
        if (info.show_parent_login_news === false || !lines.length) return;
        for (const line of lines) {
            const item = document.createElement('span');
            item.textContent = line;
            parentLoginTicker.appendChild(item);
        }
        announcementPanel.hidden = false;
    } catch {
        // School information is optional. Sign-in still validates the code.
    }
}

function getRememberedDevice() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PARENT_DEVICE_STORAGE_KEY) || 'null');
        if (!parsed?.token || !parsed?.school_code) return null;
        if (parsed.expires_at && Number(parsed.expires_at) * 1000 < Date.now()) {
            localStorage.removeItem(PARENT_DEVICE_STORAGE_KEY);
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

async function restoreRememberedDevice(schoolCode) {
    const remembered = getRememberedDevice();
    if (!remembered || remembered.school_code !== schoolCode) return false;
    try {
        const res = await apiFetch('/auth/parent/device-login', {
            method: 'POST',
            signal: AbortSignal.timeout(15000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ school_code: schoolCode, device_token: remembered.token }),
        });
        if (!res.ok) {
            if (res.status === 401) localStorage.removeItem(PARENT_DEVICE_STORAGE_KEY);
            return false;
        }
        clearSessionCache();
        await clearOfflineSyncCache();
        window.location.href = dashboardPage;
        return true;
    } catch {
        return false;
    }
}

function isStandaloneMode() {
    return window.matchMedia?.('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
}

function isMobileBrowser() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
        || window.matchMedia?.('(max-width: 760px)').matches;
}

function updateInstallButtonVisibility() {
    if (!parentInstallBtn) return;
    parentInstallBtn.classList.toggle('show', !isStandaloneMode() && isMobileBrowser());
}

function showInstallHelp(message) {
    if (!parentInstallHelp) return;
    parentInstallHelp.textContent = message;
    parentInstallHelp.classList.add('show');
}

async function registerParentAppServiceWorker() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    try {
        await navigator.serviceWorker.register('../parent-sw.js');
    } catch {
        // The manual install help still works when registration is blocked.
    }
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallButtonVisibility();
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    parentInstallBtn?.classList.remove('show');
    parentInstallHelp?.classList.remove('show');
});

parentInstallBtn?.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => null);
        deferredInstallPrompt = null;
        return;
    }
    const isiOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    showInstallHelp(isiOS
        ? 'Tap Share, then Add to Home Screen to install the Parent Portal.'
        : 'Open the browser menu and choose Install app or Add to Home screen.');
});

async function initializeLogin() {
    updateInstallButtonVisibility();
    registerParentAppServiceWorker();
    const rememberedSchool = getRememberedDevice()?.school_code;
    const savedSchool = localStorage.getItem(SCHOOL_CODE_STORAGE_KEY);
    const setupStatus = getSetupStatus();
    let setupTimer;
    const boundedStatus = Promise.race([
        setupStatus,
        new Promise(resolve => { setupTimer = setTimeout(() => resolve(null), 3500); }),
    ]).finally(() => clearTimeout(setupTimer));
    if (await redirectIfSetupRequired(boundedStatus)) return;
    const status = await boundedStatus.catch(() => null);
    const defaultCode = normalizeSchoolCode(status?.default_school_code);
    fixedSchool = Boolean((status?.tenant_id && defaultCode) || (resetToken && schoolCodeFromLink));
    const code = status?.tenant_id && defaultCode
        ? defaultCode
        : normalizeSchoolCode(schoolCodeFromLink || savedSchool || rememberedSchool || defaultCode);
    schoolCodeInput.value = code;
    schoolCodeInput.readOnly = fixedSchool;
    schoolCodeInput.disabled = false;
    if (resetToken) {
        form.hidden = true;
        resetPasswordPanel.classList.add('open');
        resetNewPassword.focus();
        return;
    }
    loadSchoolInfoForLogin(code, code === defaultCode ? status?.default_school_name : '');
    if (await restoreRememberedDevice(code)) return;
    btn.disabled = false;
    forgotPasswordLink.disabled = false;
}

schoolCodeInput.addEventListener('input', clearSchoolInfo);
schoolCodeInput.addEventListener('change', () => loadSchoolInfoForLogin(normalizeSchoolCode(schoolCodeInput.value)));

forgotPasswordLink?.addEventListener('click', () => {
    forgotPasswordPanel?.classList.toggle('open');
    forgotPasswordLink.setAttribute('aria-expanded', String(forgotPasswordPanel?.classList.contains('open')));
    if (forgotPasswordPanel.classList.contains('open')) {
        forgotIdentifier.value ||= usernameInput.value.trim();
        forgotIdentifier.focus();
    }
});

forgotPasswordPanel.addEventListener('submit', async (event) => {
    event.preventDefault();
    const identifier = forgotIdentifier?.value.trim() || '';
    const school_code = getSchoolCode();
    if (!school_code) return;
    if (!identifier) {
        forgotStatus.textContent = 'Enter your registered mobile number or email.';
        return;
    }
    forgotSubmit.disabled = true;
    forgotStatus.textContent = 'Sending reset link...';
    try {
        const res = await apiFetch('/auth/parent/forgot-password', {
            method: 'POST',
            signal: AbortSignal.timeout(15000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier, school_code }),
        });
        const data = await parseResponsePayload(res) || {};
        forgotStatus.textContent = data.message || (typeof data.detail === 'string' ? data.detail : '') || (res.ok ? 'Reset link request submitted.' : 'Unable to send reset link.');
    } catch {
        forgotStatus.textContent = 'Network error. Please try again.';
    } finally {
        forgotSubmit.disabled = false;
    }
});

resetPasswordPanel.addEventListener('submit', async (event) => {
    event.preventDefault();
    const new_password = resetNewPassword?.value || '';
    const school_code = getSchoolCode();
    if (!school_code) return;
    if (new_password.length < 6) {
        resetStatus.textContent = 'New password must be at least 6 characters.';
        return;
    }
    resetSubmit.disabled = true;
    resetStatus.textContent = 'Resetting password...';
    try {
        const res = await apiFetch('/auth/parent/reset-password', {
            method: 'POST',
            signal: AbortSignal.timeout(15000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: resetToken, school_code, new_password }),
        });
        const data = await parseResponsePayload(res) || {};
        resetStatus.textContent = data.message || (typeof data.detail === 'string' ? data.detail : '') || (res.ok ? 'Password reset successfully.' : 'Unable to reset password.');
        if (res.ok) {
            clearSessionCache();
            await clearOfflineSyncCache();
            localStorage.removeItem(PARENT_DEVICE_STORAGE_KEY);
            resetNewPassword.value = '';
            resetNewPassword.disabled = true;
            resetSubmit.hidden = true;
            const signInLink = document.createElement('a');
            const signInUrl = new URL('./ParentLogin.html', window.location.href);
            signInUrl.searchParams.set('school_code', school_code);
            history.replaceState(null, '', signInUrl);
            signInLink.href = signInUrl.href;
            signInLink.textContent = 'Continue to sign in';
            resetStatus.after(signInLink);
            signInLink.focus();
        }
    } catch {
        resetStatus.textContent = 'Network error. Please try again.';
    } finally {
        resetSubmit.disabled = false;
    }
});

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (btn.disabled) return;
    showLoginError('');
    const username = usernameInput.value.replace(/\D+/g, '');
    if (!username) {
        showLoginError('Enter your registered mobile number.');
        usernameInput.focus();
        return;
    }

    const school_code = getSchoolCode();
    if (!school_code) return;
    const password = document.getElementById('p_password').value;
    const remember_device = rememberDeviceInput.checked;
    btn.disabled = true;
    btn.textContent = 'Signing in…';

    try {
        const res = await apiFetch('/auth/parent/login', {
            method: 'POST',
            signal: AbortSignal.timeout(15000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password, school_code, remember_device }),
        });
        const data = await parseResponsePayload(res) || {};
        if (!res.ok) {
            const messages = {
                401: 'The mobile number or password is incorrect. Check the school code and try again.',
                404: 'Check your school code or open the parent portal link provided by your school.',
                429: 'Too many sign-in attempts. Wait a minute and try again.',
                503: 'The school portal is temporarily unavailable. Try again shortly.',
            };
            showLoginError(messages[res.status] || 'Unable to sign in. Please try again.');
            return;
        }

        clearSessionCache();
        await clearOfflineSyncCache();
        const signedInSchool = data.school_code || school_code;
        localStorage.setItem(SCHOOL_CODE_STORAGE_KEY, signedInSchool);
        if (data.device_token) {
            localStorage.setItem(PARENT_DEVICE_STORAGE_KEY, JSON.stringify({
                token: data.device_token,
                school_code: signedInSchool,
                expires_at: data.device_token_expires_at || 0,
            }));
        } else if (!remember_device) {
            localStorage.removeItem(PARENT_DEVICE_STORAGE_KEY);
        }
        window.location.replace(dashboardPage);
    } catch {
        showLoginError('Unable to reach the school portal. Check your connection and try again.');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Sign in to parent portal';
    }
});

document.getElementById('passwordVisibility')?.addEventListener('click', (event) => {
    const input = document.getElementById('p_password');
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    event.currentTarget.textContent = visible ? 'Hide' : 'Show';
    event.currentTarget.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    event.currentTarget.setAttribute('aria-pressed', String(visible));
});
forgotPasswordPanel?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    forgotPasswordPanel.classList.remove('open');
    forgotPasswordLink.setAttribute('aria-expanded', 'false');
    forgotPasswordLink.focus();
});

initializeLogin();
