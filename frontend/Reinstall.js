import { API_BASE, getSetupStatus, parseResponsePayload } from './common/common.js';

const form = document.getElementById('reinstallForm');
const statusBox = document.getElementById('repairStatus');
const logsBox = document.getElementById('repairLogs');
const repairBtn = document.getElementById('repairBtn');
const verifyBtn = document.getElementById('verifyBtn');
const installBtn = document.getElementById('installBtn');

function setStatus(message, type = '') {
    statusBox.innerHTML = message;
    statusBox.className = `status-box${type ? ` ${type}` : ''}`;
}

function buildPayload() {
    return {
        db_host: document.getElementById('db_host').value.trim(),
        db_port: Number(document.getElementById('db_port').value),
        db_user: document.getElementById('db_user').value.trim(),
        db_password: document.getElementById('db_password').value,
        db_name: document.getElementById('db_name').value.trim(),
        repair_master: Boolean(document.getElementById('repair_master')?.checked),
        master_db_name: document.getElementById('master_db_name')?.value.trim() || 'erp_master',
        school_code: document.getElementById('school_code')?.value.trim().toUpperCase() || 'DEMO',
        school_name: document.getElementById('school_name')?.value.trim(),
        save_config: true,
    };
}

function getMaintenanceKey() {
    return document.getElementById('maintenance_key')?.value.trim() || '';
}

function validatePayload(payload) {
    if (!/^[A-Za-z0-9_]+$/.test(payload.db_name)) {
        setStatus('Database name can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (payload.repair_master && !/^[A-Za-z0-9_]+$/.test(payload.master_db_name)) {
        setStatus('Master database name can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (payload.repair_master && !/^[A-Za-z0-9_]+$/.test(payload.school_code)) {
        setStatus('Institute code can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!payload.db_host || !payload.db_user) {
        setStatus('Database host and database user are required.', 'error');
        return false;
    }
    if (payload.repair_master && !payload.school_name) {
        setStatus('Institute name is required for master registry repair.', 'error');
        return false;
    }
    return true;
}

function renderMaintenanceRestrictedHelp() {
    const status = `
        <strong>Setup maintenance access is restricted.</strong><br>
        <small>
            This repair API is intentionally blocked from public browser requests unless a maintenance key is configured.
            Open this page on the server through <code>127.0.0.1</code>, or set backend <code>SETUP_MAINTENANCE_KEY</code>
            and enter that key in the Maintenance Key field above.
        </small>
        <div class="status-actions">
            <a href="#" onclick="event.preventDefault(); document.getElementById('maintenance_key').focus();">
                <i class="ph ph-key"></i> Enter Maintenance Key
            </a>
        </div>
    `;
    const command = `python3 - <<'PY'
import json, requests
from pathlib import Path

db = json.loads(Path("backend/db_config.json").read_text())
master = json.loads(Path("backend/master_db_config.json").read_text())
payload = {
    "db_host": db["host"],
    "db_port": db["port"],
    "db_name": db["database"],
    "db_user": db["user"],
    "db_password": db["password"],
    "repair_master": True,
    "master_db_name": master.get("database", "erp_master"),
    "school_code": "MAIN",
    "school_name": "School ERP Main",
    "save_config": True,
    "verify_only": False,
}
r = requests.post("http://127.0.0.1:8000/api/setup/reinstall", json=payload)
print(r.status_code)
print(json.dumps(r.json(), indent=2))
PY`;
    setStatus(status, 'error');
    logsBox.innerHTML = `
        <div class="log-item warn">
            <div class="log-stage">Local repair command</div>
            <div class="log-message">Run from the deployment folder on the server if you do not want to expose a maintenance key.</div>
            <div class="log-meta"><pre>${escapeHtml(command)}</pre></div>
        </div>
    `;
}

function renderLogs(logs = []) {
    if (!Array.isArray(logs) || !logs.length) {
        logsBox.innerHTML = '<div class="log-item"><div class="log-stage">Info</div><div class="log-message">No logs were returned.</div></div>';
        return;
    }

    logsBox.innerHTML = logs.map((entry) => {
        const stage = entry.stage || 'step';
        const message = entry.message || '';
        const createdCount = Number(entry.created_count || 0);
        const missingTables = Number(entry.missing_tables || 0);
        const hasMissingColumns = entry.missing_columns && Object.keys(entry.missing_columns).length > 0;
        const tone = /failed|error|not reachable|needs repair/i.test(message) || missingTables > 0 || hasMissingColumns
            ? 'bad'
            : createdCount > 0 || /created|saved|registered|ensured|completed|executed|verified/i.test(message)
                ? 'good'
                : 'warn';
        const meta = { ...entry };
        delete meta.stage;
        delete meta.message;
        const metaText = Object.keys(meta).length ? `<div class="log-meta"><pre>${escapeHtml(JSON.stringify(meta, null, 2))}</pre></div>` : '';
        return `
            <div class="log-item ${tone}">
                <div class="log-stage">${escapeHtml(stage)}</div>
                <div class="log-message">${escapeHtml(message)}</div>
                ${metaText}
            </div>
        `;
    }).join('');
}

function yesNo(value) {
    return value ? 'YES' : 'NO';
}

function renderRepairSummary(data, payload) {
    const missingAfter = data.missing_tables_after || [];
    const missingColumnsAfter = data.missing_columns_after || {};
    const created = data.created_tables || [];
    const missingBefore = data.missing_tables_before || [];
    const missingColumnsBefore = data.missing_columns_before || {};
    const verificationPassed = Boolean(data.verification_passed);
    const adminReady = Boolean(data.admin_ready);
    const masterReady = !payload.repair_master || Boolean(data.school_registered);
    const loginReady = Boolean(data.login_ready);
    const healthCards = [
        ['Institute DB', data.database || payload.db_name, verificationPassed],
        ['Master Registry', data.master_database ? `${data.master_database} / ${yesNo(data.school_registered)}` : 'Skipped', masterReady],
        ['Admin User', yesNo(adminReady), adminReady],
        ['Login Ready', yesNo(loginReady), loginReady],
    ].map(([label, value, good]) => `
        <div class="health-card ${good ? 'good' : 'bad'}">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
        </div>
    `).join('');

    const detailRows = [
        `Missing tables before: ${missingBefore.length}`,
        `Missing columns before: ${Object.keys(missingColumnsBefore).length}`,
        `Created tables: ${created.length}`,
        `Missing tables after: ${missingAfter.length}`,
        `Missing columns after: ${Object.keys(missingColumnsAfter).length}`,
        `Verification: ${verificationPassed ? 'PASSED' : 'FAILED'}`,
    ].map((item) => `<small>${escapeHtml(item)}</small>`).join('<br>');

    const action = loginReady
        ? '<div class="status-actions"><a href="Login.html?setupfix=20260430"><i class="ph ph-sign-in"></i> Go to Login</a></div>'
        : `<div class="status-actions"><a href="#" onclick="event.preventDefault(); document.getElementById('repairBtn').click();"><i class="ph ph-wrench"></i> Run Repair Again</a></div>`;

    return `
        <strong>${escapeHtml(data.message || 'Repair completed.')}</strong>
        <div class="health-grid">${healthCards}</div>
        ${detailRows}
        <br><small>Next action: <code>${escapeHtml(data.next_action || (loginReady ? 'Open Login.html and sign in.' : 'Check logs below.'))}</code></small>
        ${action}
    `;
}

function escapeHtml(text) {
    return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

async function runRepair(verifyOnly = false) {
    const payload = buildPayload();
    if (!validatePayload(payload)) return;
    payload.save_config = true;
    payload.verify_only = Boolean(verifyOnly);

    repairBtn.disabled = true;
    verifyBtn.disabled = true;
    setStatus(verifyOnly ? 'Verifying database structure...' : 'Repairing database tables...');
    logsBox.innerHTML = '<div class="log-item"><div class="log-stage">Running</div><div class="log-message">Please wait while the backend repairs the schema.</div></div>';

    try {
        const headers = { 'Content-Type': 'application/json' };
        const maintenanceKey = getMaintenanceKey();
        if (maintenanceKey) {
            headers['X-Setup-Maintenance-Key'] = maintenanceKey;
        }
        const response = await fetch(`${API_BASE}/setup/reinstall`, {
            method: 'POST',
            headers,
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        const data = await parseResponsePayload(response) || {};

        if (!response.ok) {
            if (response.status === 403 && /maintenance access is restricted/i.test(data.detail || '')) {
                renderMaintenanceRestrictedHelp();
                return;
            }
            throw new Error(data.detail || 'Repair failed');
        }

        renderLogs(data.logs || []);

        const summary = renderRepairSummary(data, payload);

        if (data.login_ready) {
            setStatus(summary, 'success');
        } else {
            setStatus(`${summary}<br><strong>Repair finished but login is not ready yet. Check the health cards and logs below.</strong>`, 'error');
        }
    } catch (error) {
        setStatus(error.message || 'Repair failed', 'error');
        logsBox.innerHTML = `
            <div class="log-item">
                <div class="log-stage">Error</div>
                <div class="log-message">${escapeHtml(error.message || 'Repair failed')}</div>
            </div>
        `;
    } finally {
        repairBtn.disabled = false;
        verifyBtn.disabled = false;
    }
}

verifyBtn.addEventListener('click', () => runRepair(true));
form.addEventListener('submit', (event) => {
    event.preventDefault();
    runRepair(false);
});

installBtn.addEventListener('click', () => {
    window.location.href = 'Install.html';
});

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const status = await getSetupStatus();
        if (status.configured_database && document.getElementById('db_name')) {
            document.getElementById('db_name').value = status.configured_database;
        }
        if (status.configured_master_database && document.getElementById('master_db_name')) {
            document.getElementById('master_db_name').value = status.configured_master_database;
        }
        if (status.default_school_code && document.getElementById('school_code')) {
            document.getElementById('school_code').value = status.default_school_code;
        }
        if (status.default_school_name && document.getElementById('school_name')) {
            document.getElementById('school_name').value = status.default_school_name;
        }
        if (!status.needs_setup) {
            const registryNote = status.registry_repair_required
                ? '<br><small>Master registry repair is required. Keep "Repair master registry also" checked.</small>'
                : '';
            setStatus(`The ERP has existing data/configuration. Use this page to verify or repair database structure safely.${registryNote}`, status.repair_required ? 'error' : 'success');
        }
    } catch {
        setStatus('Backend not reachable yet. Start the API service before repairing tables.', 'error');
    }
});
