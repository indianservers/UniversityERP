import { apiClient } from './common/common.js';

const els = {
    source: document.getElementById('log-source'),
    level: document.getElementById('log-level'),
    file: document.getElementById('log-file'),
    limit: document.getElementById('log-limit'),
    refresh: document.getElementById('btn-refresh'),
    copyTopErrors: document.getElementById('btn-copy-top-errors'),
    clear: document.getElementById('btn-clear-logs'),
    deleteFiles: document.getElementById('btn-delete-log-files'),
    deleteAllFiles: document.getElementById('btn-delete-all-log-files'),
    refreshHealth: document.getElementById('btn-refresh-health'),
    runBackupScheduler: document.getElementById('btn-run-backup-scheduler'),
    healthStatus: document.getElementById('health-status'),
    status: document.getElementById('logs-status'),
    currentFile: document.getElementById('logs-current-file'),
    tbody: document.getElementById('logs-tbody'),
};

const maintenanceButtons = [els.refresh, els.copyTopErrors, els.clear, els.deleteFiles, els.deleteAllFiles].filter(Boolean);
let currentRows = [];

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatDetails(details) {
    if (!details || typeof details !== 'object') return '';
    const clone = { ...details };
    if (clone.message && typeof clone.message === 'string' && clone.message.length > 400) {
        clone.message = `${clone.message.slice(0, 400)}...`;
    }
    const text = JSON.stringify(clone, null, 2);
    return text.length > 3000 ? `${text.slice(0, 3000)}\n...details truncated` : text;
}

function buildCopyPayload(row) {
    return {
        timestamp: row.timestamp || '',
        source: row.source || '',
        level: row.level || '',
        event: row.event || '',
        message: row.message || '',
        logger: row.logger || '',
        details: row.details || {},
    };
}

function formatCopyPayload(row) {
    return JSON.stringify(buildCopyPayload(row), null, 2);
}

async function copyText(text) {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
}

async function copyLogRow(index, button) {
    const row = currentRows[index];
    if (!row) return;
    await copyText(formatCopyPayload(row));
    const original = button.innerHTML;
    button.classList.add('is-copied');
    button.innerHTML = '<i class="ph ph-check"></i> Copied';
    els.status.textContent = 'Log entry copied';
    window.setTimeout(() => {
        button.classList.remove('is-copied');
        button.innerHTML = original;
    }, 1500);
}

async function copyTopErrors() {
    const rows = currentRows
        .filter((row) => String(row.level || '').toUpperCase() === 'ERROR')
        .slice(0, 20);
    if (!rows.length) {
        els.status.textContent = 'No error rows available to copy';
        return;
    }

    await copyText(JSON.stringify(rows.map(buildCopyPayload), null, 2));
    const original = els.copyTopErrors.innerHTML;
    els.copyTopErrors.classList.add('is-copied');
    els.copyTopErrors.innerHTML = `<i class="ph ph-check"></i> Copied ${rows.length}`;
    els.status.textContent = `Copied ${rows.length} error entr${rows.length === 1 ? 'y' : 'ies'} with details`;
    window.setTimeout(() => {
        els.copyTopErrors.classList.remove('is-copied');
        els.copyTopErrors.innerHTML = original;
    }, 1800);
}

function compactValue(value, maxLength = 72) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function firstDetailValue(details, keys) {
    if (!details || typeof details !== 'object') return '';
    const nested = details.details && typeof details.details === 'object' ? details.details : {};
    for (const key of keys) {
        if (nested[key] !== undefined && nested[key] !== '') return nested[key];
        if (details[key] !== undefined && details[key] !== '') return details[key];
    }
    return '';
}

function summarizeDetails(details) {
    if (!details || typeof details !== 'object') return 'No details';
    const parts = [
        compactValue(firstDetailValue(details, ['method'])),
        compactValue(firstDetailValue(details, ['endpoint']), 96),
        compactValue(firstDetailValue(details, ['status_code', 'status']), 24),
        compactValue(firstDetailValue(details, ['database']), 64),
        compactValue(firstDetailValue(details, ['tenant_id', 'school_id']), 64),
    ].filter(Boolean);
    return parts.length ? parts.join(' | ') : 'View details';
}

function renderDetails(details) {
    const formatted = formatDetails(details);
    if (!formatted) return '-';
    return `
        <details>
            <summary>${escapeHtml(summarizeDetails(details))}</summary>
            <pre>${escapeHtml(formatted)}</pre>
        </details>
    `;
}

function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
}

function formatBytes(value) {
    const bytes = Number(value || 0);
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
        size /= 1024;
        index += 1;
    }
    return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

async function loadSystemHealth() {
    if (!els.healthStatus) return;
    els.healthStatus.textContent = 'Checking...';
    try {
        const health = await apiClient.get('/admin/system-health');
        setText('health-backend', health.backend?.reachable ? 'Online' : 'Offline');
        setText('health-backend-note', `${health.backend?.health_check_ms || 0} ms`);
        setText('health-db', health.database?.reachable ? 'Connected' : 'Failed');
        setText('health-db-note', health.database?.reachable ? `${health.database?.database || '-'} | ${health.database?.table_count || 0} tables` : (health.database?.error || 'DB unavailable'));

        const latestBackup = health.backup?.latest || {};
        setText('health-backup', latestBackup.file_name ? latestBackup.file_name : 'No backup');
        setText('health-backup-note', latestBackup.file_name ? `${latestBackup.created_at || latestBackup.modified_at || ''} | ${latestBackup.manifest_available ? 'verified manifest' : 'no manifest'}` : 'Create a complete DB backup');

        const lastRestore = health.backup?.last_restore || {};
        setText('health-restore', lastRestore.timestamp ? lastRestore.status : 'No restore');
        setText('health-restore-note', lastRestore.timestamp || '');

        const disk = health.disk?.project || {};
        setText('health-disk', formatBytes(disk.free));
        setText('health-disk-note', `${disk.used_percent || 0}% used`);

        const logs = health.logs || {};
        setText('health-errors', `${logs.error_count || 0} / ${logs.failed_api_count || 0}`);
        setText('health-errors-note', 'log errors / failed API calls');

        const scheduler = health.backup?.scheduler || {};
        els.healthStatus.textContent = scheduler.enabled
            ? `Scheduler ${scheduler.started ? 'running' : 'not started'}`
            : 'Scheduler disabled';
    } catch (error) {
        els.healthStatus.textContent = error.message || 'Health check failed';
    }
}

async function runBackupSchedulerNow() {
    const confirmed = window.confirm('Run scheduled backup cycle now? This creates due daily/weekly/monthly backups and applies retention.');
    if (!confirmed) return;
    els.runBackupScheduler.disabled = true;
    els.runBackupScheduler.innerHTML = '<i class="ph ph-spinner-gap"></i> Running...';
    try {
        const result = await apiClient.post('/admin/data-transfer/scheduled-backups/run', {});
        els.healthStatus.textContent = `Backup scheduler finished: ${result.status}. Created ${result.created?.length || 0}.`;
        await loadSystemHealth();
    } catch (error) {
        els.healthStatus.textContent = error.message || 'Backup scheduler failed';
    } finally {
        els.runBackupScheduler.disabled = false;
        els.runBackupScheduler.innerHTML = '<i class="ph ph-database"></i> Run Backup Scheduler';
    }
}

function renderFileOptions(catalog) {
    const source = els.source.value;
    const options = ['<option value="">Latest Matching Files</option>'];
    let files = [];

    if (source === 'all') {
        const merged = new Set([
            ...(catalog.sources.backend || []),
            ...(catalog.sources.frontend || []),
        ]);
        files = Array.from(merged);
    } else {
        files = catalog.sources[source] || [];
    }

    files.forEach((name) => {
        options.push(`<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`);
    });

    els.file.innerHTML = options.join('');
}

async function loadCatalog() {
    const catalog = await apiClient.get('/system/logs/catalog');
    renderFileOptions(catalog);
    return catalog;
}

async function loadEntries() {
    els.status.textContent = 'Loading log entries...';
    maintenanceButtons.forEach((button) => {
        button.disabled = true;
    });

    try {
        const params = new URLSearchParams({
            source: els.source.value,
            level: els.level.value || 'ERROR',
            file_name: els.file.value,
            issues_only: 'true',
            limit: String(Math.max(20, Math.min(2000, Number(els.limit.value) || 200))),
        });
        const payload = await apiClient.get(`/system/logs/entries?${params.toString()}`);
        const rows = payload.entries || [];
        currentRows = rows;

        if (!rows.length) {
            els.tbody.innerHTML = '<tr><td colspan="8">No log entries matched the selected filters.</td></tr>';
        } else {
            els.tbody.innerHTML = rows.map((row, index) => {
                const sourceClass = escapeHtml((row.source || 'backend').toLowerCase());
                const levelClass = escapeHtml((row.level || 'INFO').toLowerCase());
                return `
                    <tr>
                        <td>${escapeHtml(row.timestamp)}</td>
                        <td><span class="badge ${sourceClass}">${escapeHtml(row.source)}</span></td>
                        <td><span class="badge ${levelClass === 'error' ? 'error' : 'info'}">${escapeHtml(row.level)}</span></td>
                        <td>${escapeHtml(row.event || '-')}</td>
                        <td class="message-cell">${escapeHtml(row.message || '-')}</td>
                        <td>${escapeHtml(row.logger || '-')}</td>
                        <td class="details-cell">${renderDetails(row.details)}</td>
                        <td class="copy-cell">
                            <button type="button" class="copy-log-btn" data-copy-log-index="${index}" title="Copy log entry">
                                <i class="ph ph-copy"></i> Copy
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        }

        els.status.textContent = `${payload.count || rows.length} log entries loaded`;
        els.currentFile.textContent = els.file.value ? `File: ${els.file.value}` : 'File: latest matching logs';
    } catch (error) {
        currentRows = [];
        els.tbody.innerHTML = `<tr><td colspan="8">${escapeHtml(error.message || 'Failed to load logs')}</td></tr>`;
        els.status.textContent = 'Failed to load logs';
        els.currentFile.textContent = '';
    } finally {
        maintenanceButtons.forEach((button) => {
            button.disabled = false;
        });
    }
}

function buildMaintenanceParams(deleteFiles, allFiles = false) {
    return new URLSearchParams({
        source: allFiles ? 'all' : els.source.value,
        file_name: allFiles ? '' : els.file.value,
        delete_files: deleteFiles ? 'true' : 'false',
        confirm: 'DELETE_LOGS',
    });
}

async function requestLogMaintenance(params) {
    return apiClient.post(`/system/logs/entries/clear?${params.toString()}`, {});
}

async function requestDeleteAllLogFiles() {
    const params = new URLSearchParams({ confirm: 'DELETE_ALL_LOGS' });
    try {
        return await apiClient.post(`/system/logs/entries/delete-all?${params.toString()}`, {});
    } catch (error) {
        console.warn('POST delete-all logs failed, trying fallback link', error);
        return apiClient.get(`/system/logs/entries/delete-all-link?${params.toString()}`);
    }
}

function formatMaintenanceStatus(payload) {
    if (payload.delete_files) {
        const failed = Array.isArray(payload.failed_files) && payload.failed_files.length
            ? ` Failed: ${payload.failed_files.join(', ')}`
            : '';
        return `Deleted ${payload.files_deleted || 0} log file(s), cleared ${payload.active_files_cleared || 0} active file(s).${failed}`;
    }
    return `Cleared ${payload.entries_removed || 0} entries from ${payload.files_changed || 0} file(s)`;
}

async function runLogMaintenance(deleteFiles, allFiles = false) {
    const sourceLabel = els.source.options[els.source.selectedIndex]?.textContent || els.source.value;
    const fileLabel = allFiles ? '' : (els.file.value ? ` from ${els.file.value}` : '');
    const actionTarget = allFiles ? 'all sources' : `${sourceLabel}${fileLabel}`;
    const actionLabel = allFiles ? 'Delete all log files for' : (deleteFiles ? 'Delete log files for' : 'Clear log entries for');
    const effectLabel = allFiles
        ? 'This deletes every old log file and clears the currently active backend/frontend log files.'
        : deleteFiles
        ? 'This deletes matching old log files and clears the currently active log file.'
        : 'This removes matching entries from the server log files.';
    const confirmed = window.confirm(`${actionLabel} ${actionTarget}? ${effectLabel}`);
    if (!confirmed) return;

    els.status.textContent = deleteFiles ? 'Deleting log files...' : 'Clearing log entries...';
    maintenanceButtons.forEach((button) => {
        button.disabled = true;
    });

    try {
        const payload = allFiles
            ? await requestDeleteAllLogFiles()
            : await requestLogMaintenance(buildMaintenanceParams(deleteFiles, allFiles));
        els.status.textContent = formatMaintenanceStatus(payload);
        await loadCatalog();
        await loadEntries();
    } catch (error) {
        els.status.textContent = error.message || (deleteFiles ? 'Failed to delete log files' : 'Failed to clear logs');
    } finally {
        maintenanceButtons.forEach((button) => {
            button.disabled = false;
        });
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    const version = await apiClient.get('/system/version');
    if (version.mode === 'multi_tenant') {
        [...maintenanceButtons, els.refreshHealth, els.runBackupScheduler, els.source, els.level, els.file, els.limit].filter(Boolean).forEach(control => { control.disabled = true; });
        els.status.textContent = 'Server-wide logs are restricted to the company operator on a shared backend. Institute accounts cannot read or delete another institute’s log entries.';
        if (els.healthStatus) els.healthStatus.textContent = 'Shared-server maintenance is managed by the company operator.';
        return;
    }
    await loadSystemHealth();
    await loadCatalog();
    await loadEntries();

    els.source.addEventListener('change', async () => {
        await loadCatalog();
        await loadEntries();
    });
    els.level.addEventListener('change', loadEntries);
    els.file.addEventListener('change', loadEntries);
    els.refresh.addEventListener('click', loadEntries);
    els.copyTopErrors?.addEventListener('click', async () => {
        try {
            await copyTopErrors();
        } catch (error) {
            els.status.textContent = error.message || 'Failed to copy top errors';
        }
    });
    els.refreshHealth?.addEventListener('click', loadSystemHealth);
    els.runBackupScheduler?.addEventListener('click', runBackupSchedulerNow);
    els.clear.addEventListener('click', () => runLogMaintenance(false));
    els.deleteFiles.addEventListener('click', () => runLogMaintenance(true));
    els.deleteAllFiles.addEventListener('click', () => runLogMaintenance(true, true));
    els.tbody.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-copy-log-index]');
        if (!button) return;
        try {
            await copyLogRow(Number(button.dataset.copyLogIndex), button);
        } catch (error) {
            els.status.textContent = error.message || 'Failed to copy log entry';
        }
    });
});
