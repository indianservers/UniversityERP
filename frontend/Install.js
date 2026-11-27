import { API_BASE, getSetupStatus } from './common/common.js';

const form = document.getElementById('installForm');
const statusBox = document.getElementById('installStatus');
const installBtn = document.getElementById('installBtn');
const loginBtn = document.getElementById('loginBtn');
const validateBtn = document.getElementById('validateBtn');
const reinstallBtn = document.getElementById('reinstallBtn');
const masterDbInput = document.getElementById('db_name');
const schoolCodeInput = document.getElementById('school_code');
const schoolNameInput = document.getElementById('school_name');
const schoolDbInput = document.getElementById('school_db_name');

function applyRecommendedDefaults() {
    if (masterDbInput && !masterDbInput.value.trim()) {
        masterDbInput.value = 'erp_master';
    }
    if (schoolCodeInput && !schoolCodeInput.value.trim()) {
        schoolCodeInput.value = 'DEMO';
    }
    if (schoolDbInput && !schoolDbInput.value.trim()) {
        schoolDbInput.value = 'management_software';
    }
}

function setStatus(message, type = '') {
    statusBox.innerHTML = message;
    statusBox.className = `status-box${type ? ` ${type}` : ''}`;
}

async function readResponsePayload(response) {
    const raw = await response.text();
    if (!raw) {
        return { detail: '' };
    }

    try {
        return JSON.parse(raw);
    } catch {
        return { detail: raw };
    }
}

function buildPayload() {
    return {
        db_host: document.getElementById('db_host').value.trim(),
        db_port: Number(document.getElementById('db_port').value),
        db_user: document.getElementById('db_user').value.trim(),
        db_password: document.getElementById('db_password').value,
        db_name: document.getElementById('db_name').value.trim(),
        school_code: document.getElementById('school_code').value.trim().toUpperCase(),
        school_name: document.getElementById('school_name').value.trim(),
        school_db_name: document.getElementById('school_db_name').value.trim(),
        admin_username: document.getElementById('admin_username').value.trim(),
        admin_password: document.getElementById('admin_password').value,
    };
}

function validatePayload(payload) {
    if (!/^[A-Za-z0-9_]+$/.test(payload.db_name)) {
        setStatus('Master database name can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!/^[A-Za-z0-9_]+$/.test(payload.school_code)) {
        setStatus('Institute code can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!/^[A-Za-z0-9_]+$/.test(payload.school_db_name)) {
        setStatus('School database name can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!payload.db_host || !payload.db_user) {
        setStatus('Database host and database user are required.', 'error');
        return false;
    }
    if (!payload.school_name) {
        setStatus('Institute name is required.', 'error');
        return false;
    }
    if (!payload.admin_username || payload.admin_username.length < 3) {
        setStatus('Admin username must be at least 3 characters.', 'error');
        return false;
    }
    if (!payload.admin_password || payload.admin_password.length < 8) {
        setStatus('Admin password must be at least 8 characters.', 'error');
        return false;
    }
    return true;
}

async function hydrateStatus() {
    try {
        const status = await getSetupStatus();
        if (status.repair_required) {
            const warnings = Array.isArray(status.warnings) && status.warnings.length
                ? `<ul style="margin:10px 0 0 18px;">${status.warnings.map((warning) => `<li>${warning}</li>`).join('')}</ul>`
                : '';
            const steps = `
                <div style="margin-top:10px;">
                    <strong>What to do now:</strong>
                    <ol style="margin:8px 0 0 18px;">
                        <li>Open <b>Repair Database</b>.</li>
                        <li>Use institute DB <code>${status.configured_database || 'management_software'}</code>.</li>
                        <li>Use master DB <code>${status.configured_master_database || 'erp_master'}</code>.</li>
                        <li>Keep <b>Repair master registry also</b> checked so <code>erp_schools</code> maps your institute code to the institute DB.</li>
                        <li>Run <b>Repair Tables</b>, then login with institute code <code>${status.default_school_code || schoolCodeInput?.value || 'DEMO'}</code>.</li>
                    </ol>
                    <small>Fresh install is blocked because existing config/data was found. For a true clean install, first take a backup, then use a new empty institute DB name or remove the old config/databases manually.</small>
                </div>
            `;
            setStatus(`Existing ERP data or database configuration was found, but the system needs repair/verification.${warnings}${steps}`, 'error');
            installBtn.hidden = true;
            validateBtn.hidden = true;
            loginBtn.hidden = true;
            reinstallBtn.hidden = false;
        } else if (!status.needs_setup && !status.first_run_required) {
            setStatus('ERP 2.4.16 is already installed. You can continue to the login screen.', 'success');
            installBtn.hidden = true;
            validateBtn.hidden = true;
            loginBtn.hidden = false;
        } else {
            const configLine = status.config_path ? `<br><small>Config file: <code>${status.config_path}</code></small>` : '';
            const masterConfigLine = status.master_config_path ? `<br><small>Master config: <code>${status.master_config_path}</code></small>` : '';
            const permissionLine = status.config_writable
                ? '<br><small>Config path is writable.</small>'
                : `<br><small>Config path is not writable. ${status.config_error || ''}</small>`;
            setStatus(`Enter your MySQL details, master DB name, institute code, institute name, and the first administrator password.<br><small>Recommended for your current setup: master DB <code>erp_master</code>, institute DB <code>management_software</code>.</small>${configLine}${masterConfigLine}${permissionLine}`, status.config_writable ? '' : 'error');
            installBtn.hidden = false;
            validateBtn.hidden = false;
            loginBtn.hidden = true;
        }
    } catch (error) {
        setStatus('The backend is not reachable yet. Start the API service before running installation.', 'error');
    }
}

loginBtn.addEventListener('click', () => {
    window.location.href = 'Login.html';
});

reinstallBtn.addEventListener('click', () => {
    window.location.href = 'Reinstall.html';
});

validateBtn.addEventListener('click', async () => {
    const payload = buildPayload();
    if (!validatePayload(payload)) {
        return;
    }

    validateBtn.disabled = true;
    installBtn.disabled = true;
    setStatus('Checking backend write permissions and database server connectivity...');

    try {
        const response = await fetch(`${API_BASE}/setup/validate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        const data = await readResponsePayload(response);
        if (!response.ok) {
            throw new Error(data.detail || data.message || `Validation failed (${response.status})`);
        }
        setStatus(`${data.message}<br><small>School config target: <code>${data.config_path || 'backend/db_config.json'}</code></small><br><small>Master config target: <code>${data.master_config_path || 'backend/master_db_config.json'}</code></small>`, 'success');
    } catch (error) {
        setStatus(error.message || 'Validation failed', 'error');
    } finally {
        validateBtn.disabled = false;
        installBtn.disabled = false;
    }
});

form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = buildPayload();
    if (!validatePayload(payload)) {
        return;
    }

    installBtn.disabled = true;
    validateBtn.disabled = true;
    loginBtn.hidden = true;
    setStatus('Creating database, importing schema, and creating the admin account...');

    try {
        const response = await fetch(`${API_BASE}/setup/install`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });

        const data = await readResponsePayload(response);
        if (!response.ok) {
            throw new Error(data.detail || data.message || `Installation failed (${response.status})`);
        }

        setStatus('Installation completed successfully. Your ERP is ready to log in.', 'success');
        installBtn.hidden = true;
        validateBtn.hidden = true;
        loginBtn.hidden = false;
    } catch (error) {
        setStatus(error.message || 'Installation failed', 'error');
        installBtn.disabled = false;
        validateBtn.disabled = false;
    }
});

document.addEventListener('DOMContentLoaded', () => {
    applyRecommendedDefaults();
    hydrateStatus();
});
