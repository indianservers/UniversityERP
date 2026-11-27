import { apiClient, showToast } from './common/common.js';

const el = {
    backendUrl: document.getElementById('backendUrl'),
    branchUrl: document.getElementById('branchUrl'),
    syncPath: document.getElementById('syncPath'),
    syncEndpoint: document.getElementById('syncEndpoint'),
    manualToken: document.getElementById('manualToken'),
    saveManualToken: document.getElementById('saveManualToken'),
    generateToken: document.getElementById('generateToken'),
    generatedToken: document.getElementById('generatedToken'),
    copyGeneratedToken: document.getElementById('copyGeneratedToken'),
    reloadSettings: document.getElementById('reloadSettings'),
    tokenStatus: document.getElementById('tokenStatus'),
    tokenMessage: document.getElementById('tokenMessage'),
    tenantId: document.getElementById('tenantId'),
    branchCode: document.getElementById('branchCode'),
    tokenFingerprint: document.getElementById('tokenFingerprint'),
    tokenUpdated: document.getElementById('tokenUpdated'),
};

let lastGeneratedToken = '';

async function runAction(action, fallbackMessage = 'Action failed') {
    try {
        return await action();
    } catch (error) {
        const message = error?.message || fallbackMessage;
        showToast(message, 'error', 5500);
        if (el.tokenMessage) el.tokenMessage.textContent = message;
        return null;
    }
}

function setLoading(button, loading) {
    if (!button) return;
    button.disabled = loading;
    button.style.opacity = loading ? '0.65' : '';
}

function formatDate(value) {
    if (!value) return '-';
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return value;
    return dt.toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function renderSettings(settings) {
    el.backendUrl.value = settings.backend_url || '';
    el.branchUrl.value = settings.website_url || '';
    el.syncPath.value = settings.sync_api_path || 'api/face-attendance/sync';
    el.syncEndpoint.value = settings.sync_endpoint || '';
    el.tenantId.textContent = settings.tenant_id || settings.display_name || 'Single Tenant ERP';
    el.branchCode.textContent = settings.branch_code || '-';
    el.tokenFingerprint.textContent = settings.token_fingerprint || '-';
    el.tokenUpdated.textContent = formatDate(settings.token_last_updated_at);

    if (settings.has_token) {
        el.tokenStatus.className = 'status';
        el.tokenStatus.innerHTML = '<i class="ph ph-check-circle"></i> Token saved';
        if (!lastGeneratedToken) {
            el.tokenMessage.textContent = 'Use the existing branch token on every Android device. Generate again only when rotating the token.';
        }
    } else {
        el.tokenStatus.className = 'status warn';
        el.tokenStatus.innerHTML = '<i class="ph ph-warning-circle"></i> Token missing';
        el.tokenMessage.textContent = 'Generate a branch token, copy it once, and use it to connect Android devices.';
    }
}

async function loadSettings() {
    setLoading(el.reloadSettings, true);
    try {
        const result = await apiClient.get('/face-attendance/sync-settings');
        renderSettings(result.settings || {});
    } finally {
        setLoading(el.reloadSettings, false);
    }
}

async function saveToken(payload) {
    const result = await apiClient.post('/face-attendance/sync-settings/token', payload);
    renderSettings(result.settings || {});
    lastGeneratedToken = result.token || '';
    el.generatedToken.textContent = lastGeneratedToken || 'Token saved.';
    el.tokenMessage.textContent = lastGeneratedToken
        ? 'Copy this token now and paste it into Android app settings.'
        : 'Token saved.';
    el.manualToken.value = '';
    showToast(result.message || 'Token saved', 'success');
}

async function copyText(value, label = 'Value') {
    if (!value) {
        showToast(`${label} is empty`, 'warning');
        return;
    }
    await navigator.clipboard.writeText(value);
    showToast(`${label} copied`, 'success');
}

el.generateToken.addEventListener('click', async () => {
    setLoading(el.generateToken, true);
    try {
        await runAction(() => saveToken({ generate: true }), 'Failed to generate token');
    } finally {
        setLoading(el.generateToken, false);
    }
});

el.saveManualToken.addEventListener('click', async () => {
    const token = el.manualToken.value.trim();
    if (token.length < 24) {
        showToast('Token must be at least 24 characters', 'warning');
        return;
    }
    setLoading(el.saveManualToken, true);
    try {
        await runAction(() => saveToken({ token, generate: false }), 'Failed to save token');
    } finally {
        setLoading(el.saveManualToken, false);
    }
});

el.copyGeneratedToken.addEventListener('click', () => runAction(() => copyText(lastGeneratedToken, 'Generated token'), 'Failed to copy token'));
el.reloadSettings.addEventListener('click', () => runAction(loadSettings, 'Failed to refresh settings'));

document.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => {
        const target = document.getElementById(button.dataset.copy);
        runAction(
            () => copyText(target?.value || '', target?.closest('.field')?.querySelector('label')?.textContent || 'Value'),
            'Failed to copy value',
        );
    });
});

runAction(loadSettings, 'Failed to load face attendance sync settings');
