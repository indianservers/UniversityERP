import { setupBackgroundBackup } from './common/background-backup.js';
import { recordDailyBackup } from './common/backup-reminder.mjs';
import { API_BASE, apiClient, parseResponsePayload, showToast } from './common/common.js';

const state = {
    catalog: [],
    presets: [],
    mode: 'students',
    backups: [],
    autoSnapshots: [],
    autoSnapshotGrouped: {},
    autoSnapshotTimes: [],
    currentStatus: null,
};

const el = {
    presets: document.getElementById('sdt-presets'),
    tableList: document.getElementById('sdt-table-list'),
    selectedMode: document.getElementById('sdt-selected-mode'),
    selectedCount: document.getElementById('sdt-selected-count'),
    selectedRows: document.getElementById('sdt-selected-rows'),
    refresh: document.getElementById('sdt-refresh'),
    selectAll: document.getElementById('sdt-select-all'),
    clearAll: document.getElementById('sdt-clear-all'),
    exportBtn: document.getElementById('sdt-export'),
    fullBackupBtn: document.getElementById('sdt-full-backup'),
    importBtn: document.getElementById('sdt-import'),
    importFile: document.getElementById('sdt-import-file'),
    importFileName: document.getElementById('sdt-import-file-name'),
    importMeta: document.getElementById('sdt-import-meta'),
    overwrite: document.getElementById('sdt-overwrite'),
    currentStatusBtn: document.getElementById('sdt-current-status'),
    createSnapshotBtn: document.getElementById('sdt-create-snapshot'),
    currentStatusPanel: document.getElementById('sdt-current-status-panel'),
    refreshBackups: document.getElementById('sdt-refresh-backups'),
    backupUploadFile: document.getElementById('sdt-backup-upload-file'),
    backupUploadFileName: document.getElementById('sdt-backup-upload-file-name'),
    uploadBackupBtn: document.getElementById('sdt-upload-backup'),
    backupList: document.getElementById('sdt-backup-list'),
    restoreMeta: document.getElementById('sdt-restore-meta'),
    refreshAutoSnapshots: document.getElementById('sdt-refresh-auto-snapshots'),
    autoSnapshotSummary: document.getElementById('sdt-auto-snapshot-summary'),
    autoSnapshotList: document.getElementById('sdt-auto-snapshot-list'),
};

function formatNumber(value) {
    return new Intl.NumberFormat('en-IN').format(Number(value || 0));
}

function shortHash(value) {
    const text = String(value || '');
    return text ? `${text.slice(0, 12)}...` : '-';
}

function formatBytes(bytes) {
    const value = Number(bytes || 0);
    if (!value) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = value;
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
        size /= 1024;
        index += 1;
    }
    return `${size.toFixed(index ? 1 : 0)} ${units[index]}`;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function snapshotSummaryHtml(snapshot = {}) {
    const profile = snapshot.school_profile || {};
    const quality = snapshot.student_quality || {};
    const keyCounts = snapshot.key_counts || {};
    const schoolName = profile.school_name || snapshot.database || 'ERP database';
    const chips = [
        ['Tables', snapshot.table_count],
        ['Rows', snapshot.row_count],
        ['Students', quality.total_students ?? keyCounts.studfulldetails],
        ['Missing Mobile', quality.missing_mobile],
        ['Missing APAAR', quality.missing_apaar],
        ['Missing Aadhaar', quality.missing_aadhaar],
    ].filter(([, value]) => value !== undefined && value !== null && value !== '');
    return `
        <div class="sdt-snapshot">
            <div>
                <strong>${escapeHtml(schoolName)}</strong>
                <span>${escapeHtml(snapshot.captured_at || '')}</span>
                <small>Schema ${escapeHtml(shortHash(snapshot.schema_fingerprint))}</small>
            </div>
            <div class="sdt-snapshot-chips">
                ${chips.map(([label, value]) => `<span>${escapeHtml(label)} <b>${formatNumber(value)}</b></span>`).join('')}
            </div>
        </div>
    `;
}

function getPresetByKey(key) {
    return state.presets.find((preset) => preset.key === key) || null;
}

function getSelectedTables() {
    return Array.from(document.querySelectorAll('.sdt-table-check:checked')).map((node) => node.value);
}

function applyPresetSelection(modeKey) {
    state.mode = modeKey;
    const preset = getPresetByKey(modeKey);
    const selected = new Set(modeKey === 'custom' ? getSelectedTables() : (preset?.tables || []));

    document.querySelectorAll('.sdt-table-check').forEach((node) => {
        node.checked = selected.has(node.value);
    });
    renderPresetCards();
    updateSelectionSummary();
}

function renderPresetCards() {
    el.presets.innerHTML = '';
    const cards = [
        ...state.presets,
        {
            key: 'custom',
            label: 'Custom Multi Export',
            description: 'Choose your own table mix and export only those selected tables.',
            tables: getSelectedTables(),
        },
    ];

    cards.filter(preset => preset.key !== 'custom' || !el.tableList.hidden).forEach((preset) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `sdt-preset${state.mode === preset.key ? ' is-active' : ''}`;
        button.innerHTML = `
            <strong>${preset.label}</strong>
            <span>${preset.description}</span>
            <small>${formatNumber((preset.tables || []).length)} tables</small>
        `;
        button.addEventListener('click', () => {
            if (preset.key === 'custom') {
                state.mode = 'custom';
                renderPresetCards();
                updateSelectionSummary();
                return;
            }
            applyPresetSelection(preset.key);
        });
        el.presets.appendChild(button);
    });
}

function renderCatalog() {
    el.tableList.innerHTML = '';
    state.catalog.forEach((table) => {
        const row = document.createElement('label');
        row.className = 'sdt-table-item';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'sdt-table-check';
        checkbox.value = table.name;

        const textWrap = document.createElement('div');
        const nameNode = document.createElement('div');
        nameNode.className = 'sdt-table-name';
        nameNode.textContent = table.name;
        const metaNode = document.createElement('div');
        metaNode.className = 'sdt-table-meta';
        metaNode.textContent = `${table.columns.length} columns`;
        textWrap.appendChild(nameNode);
        textWrap.appendChild(metaNode);

        const badge = document.createElement('div');
        badge.className = 'sdt-badge';
        badge.textContent = `${formatNumber(table.row_count)} rows`;

        row.appendChild(checkbox);
        row.appendChild(textWrap);
        row.appendChild(badge);
        el.tableList.appendChild(row);
    });
    applyPresetSelection(state.mode);
}

function updateSelectionSummary() {
    const selected = getSelectedTables();
    const totalRows = state.catalog
        .filter((table) => selected.includes(table.name))
        .reduce((sum, table) => sum + Number(table.row_count || 0), 0);

    const modeLabel = state.mode === 'custom'
        ? 'Custom'
        : (getPresetByKey(state.mode)?.label || 'Preset');

    el.selectedMode.textContent = modeLabel;
    el.selectedCount.textContent = formatNumber(selected.length);
    el.selectedRows.textContent = formatNumber(totalRows);
    renderPresetCards();
}

async function loadOptions() {
    const result = await apiClient.get('/admin/data-transfer/secure-options');
    state.catalog = result.catalog || [];
    state.presets = result.presets || [];
    renderCatalog();
    const version = await apiClient.get('/system/version');
    if (version.mode === 'multi_tenant') {
        [el.fullBackupBtn, el.currentStatusBtn, el.createSnapshotBtn, el.refreshBackups, el.backupUploadFile, el.uploadBackupBtn, el.refreshAutoSnapshots].filter(Boolean).forEach(control => { control.disabled = true; });
        [el.currentStatusPanel, el.backupList, el.autoSnapshotList].filter(Boolean).forEach(panel => { panel.textContent = 'Shared-server backups, snapshots, and restores are managed by the company operator. Institute data export remains available.'; });
        return;
    }
    backgroundBackup.resume();
    await loadCurrentStatus(false);
    await loadBackups();
    await loadAutoSnapshots();
}

async function loadBackups() {
    if (!el.backupList) return;
    el.backupList.innerHTML = '<div class="sdt-table-row"><span>Loading backups...</span></div>';
    try {
        const data = await apiClient.get('/admin/data-transfer/full-backups');
        state.backups = data.backups || [];
        renderBackups();
    } catch (error) {
        el.backupList.innerHTML = '<div class="sdt-table-row"><span>Unable to load backups.</span></div>';
        showToast(error.message || 'Unable to load backups.', 'error');
    }
}

function renderBackups() {
    if (!el.backupList) return;
    if (!state.backups.length) {
        el.backupList.innerHTML = '<div class="sdt-table-row"><span>No complete DB backups found yet.</span></div>';
        return;
    }
    el.backupList.innerHTML = state.backups.map((backup) => {
        const confirmation = `RESTORE ${backup.file_name}`;
        const canRestore = Boolean(backup.manifest_available && backup.sha256);
        const snapshot = {
            database: backup.database,
            captured_at: backup.created_at || backup.modified_at,
            table_count: backup.table_count,
            row_count: backup.row_count,
            schema_fingerprint: backup.schema_fingerprint,
            school_profile: backup.school_profile || {},
            student_quality: backup.student_quality || {},
            key_counts: backup.key_counts || {},
        };
        return `
            <div class="sdt-table-row">
                <div class="sdt-backup-main">
                    <strong>${escapeHtml(backup.file_name)}</strong>
                    <span>${escapeHtml(backup.reason || 'manual')} | ${formatNumber(backup.size_bytes)} bytes | SHA ${escapeHtml(shortHash(backup.sha256 || 'No manifest'))}</span>
                    ${snapshotSummaryHtml(snapshot)}
                </div>
                <div class="sdt-backup-actions">
                    <button class="sdt-btn sdt-btn-muted" type="button" data-download-backup="${escapeHtml(backup.file_name)}">Download SQL</button>
                    <button class="sdt-btn sdt-btn-muted" type="button" data-validate-backup="${escapeHtml(backup.file_name)}">Validate</button>
                    <button class="sdt-btn sdt-btn-backup" type="button" data-test-restore-backup="${escapeHtml(backup.file_name)}" ${canRestore ? '' : 'disabled title="Test restore requires a manifest-backed backup"'}>Test Restore</button>
                    <button class="sdt-btn sdt-btn-danger" type="button" data-restore-backup="${escapeHtml(backup.file_name)}" data-confirmation="${escapeHtml(confirmation)}" ${canRestore ? '' : 'disabled title="Restore requires a manifest-backed backup"'}>Restore</button>
                </div>
            </div>
        `;
    }).join('');
}

async function loadAutoSnapshots() {
    if (!el.autoSnapshotList) return;
    el.autoSnapshotList.innerHTML = '<div class="sdt-table-row"><span>Loading automatic ZIP snapshots...</span></div>';
    try {
        const data = await apiClient.get('/admin/data-transfer/auto-snapshots');
        state.autoSnapshots = data.snapshots || [];
        state.autoSnapshotGrouped = data.grouped || {};
        state.autoSnapshotTimes = data.times || [];
        renderAutoSnapshots();
    } catch (error) {
        el.autoSnapshotList.innerHTML = '<div class="sdt-table-row"><span>Unable to load automatic ZIP snapshots.</span></div>';
        showToast(error.message || 'Unable to load automatic ZIP snapshots.', 'error');
    }
}

function renderAutoSnapshots() {
    const count = state.autoSnapshots.length;
    const totalBytes = state.autoSnapshots.reduce((sum, item) => sum + Number(item.size_bytes || 0), 0);
    if (el.autoSnapshotSummary) {
        el.autoSnapshotSummary.innerHTML = `
            <strong>${formatNumber(count)} ZIP snapshot(s)</strong><br>
            Schedule: ${escapeHtml((state.autoSnapshotTimes || []).join(', ') || '06:00, 18:00')}<br>
            Stored size: ${escapeHtml(formatBytes(totalBytes))}
        `;
    }
    if (!count) {
        el.autoSnapshotList.innerHTML = '<div class="sdt-table-row"><span>No automatic ZIP snapshots found yet. They are created automatically after the scheduled morning/evening times.</span></div>';
        return;
    }

    const months = Object.keys(state.autoSnapshotGrouped).sort().reverse();
    el.autoSnapshotList.innerHTML = months.map((month) => {
        const weeks = state.autoSnapshotGrouped[month] || {};
        return `
            <section class="sdt-auto-month">
                <h3>${escapeHtml(month)}</h3>
                ${Object.keys(weeks).sort().reverse().map((week) => {
                    const days = weeks[week] || {};
                    return `
                        <section class="sdt-auto-week">
                            <h4>${escapeHtml(week)}</h4>
                            ${Object.keys(days).sort().reverse().map((day) => `
                                <section class="sdt-auto-day">
                                    <h5>${escapeHtml(day)}</h5>
                                    ${(days[day] || []).map((snapshot) => renderAutoSnapshotRow(snapshot)).join('')}
                                </section>
                            `).join('')}
                        </section>
                    `;
                }).join('')}
            </section>
        `;
    }).join('');
}

function renderAutoSnapshotRow(snapshot) {
    const confirmationRestore = `RESTORE ${snapshot.file_name}`;
    const confirmationDelete = `DELETE ${snapshot.file_name}`;
    const summary = snapshot.status_snapshot || {};
    const profile = summary.school_profile || {};
    const label = [snapshot.period, snapshot.local_created_at || snapshot.created_at].filter(Boolean).join(' | ');
    return `
        <div class="sdt-auto-snapshot-row">
            <div>
                <strong>${escapeHtml(snapshot.file_name)}</strong>
                <span>${escapeHtml(label)} | ${escapeHtml(formatBytes(snapshot.size_bytes))} | ${escapeHtml(profile.school_name || snapshot.database || '')} | SHA ${escapeHtml(shortHash(snapshot.sha256))}</span>
            </div>
            <div class="sdt-backup-actions">
                <button class="sdt-btn sdt-btn-backup" type="button" data-auto-test-restore="${escapeHtml(snapshot.relative_path)}">Test Restore</button>
                <button class="sdt-btn sdt-btn-danger" type="button" data-auto-restore="${escapeHtml(snapshot.relative_path)}" data-confirmation="${escapeHtml(confirmationRestore)}">Restore ZIP</button>
                <button class="sdt-btn sdt-btn-muted" type="button" data-auto-delete="${escapeHtml(snapshot.relative_path)}" data-confirmation="${escapeHtml(confirmationDelete)}">Delete</button>
            </div>
        </div>
    `;
}

async function loadCurrentStatus(showToastOnSuccess = true) {
    if (!el.currentStatusPanel) return;
    try {
        const data = await apiClient.get('/admin/data-transfer/current-status');
        state.currentStatus = data.snapshot || null;
        el.currentStatusPanel.innerHTML = `<h3>Current ERP Status</h3>${snapshotSummaryHtml(state.currentStatus || {})}`;
        el.currentStatusPanel.classList.remove('hidden');
        if (showToastOnSuccess) showToast('Current ERP status refreshed.');
    } catch (error) {
        el.currentStatusPanel.textContent = error.message || 'Unable to load current ERP status.';
        el.currentStatusPanel.classList.remove('hidden');
        showToast(error.message || 'Unable to load current ERP status.', 'error');
    }
}

async function createStatusSnapshot() {
    if (!confirm('Create a server-side restore point of the current ERP status now?')) return;
    el.createSnapshotBtn.disabled = true;
    el.createSnapshotBtn.innerHTML = '<i class="ph ph-spinner-gap"></i> Taking...';
    try {
        const data = await apiClient.post('/admin/data-transfer/status-snapshot', {
            reason: 'manual-status-snapshot',
        });
        const backup = data.backup || {};
        el.restoreMeta.innerHTML = `<h3>Snapshot Created</h3><p>${escapeHtml(backup.file_name || '')}</p>${snapshotSummaryHtml(backup.status_snapshot || {})}`;
        el.restoreMeta.classList.remove('hidden');
        showToast('ERP status snapshot created.');
        await loadCurrentStatus(false);
        await loadBackups();
    } catch (error) {
        showToast(error.message || 'Snapshot failed.', 'error');
    } finally {
        el.createSnapshotBtn.disabled = false;
        el.createSnapshotBtn.innerHTML = 'Take Snapshot';
    }
}

async function validateBackup(fileName) {
    try {
        const data = await apiClient.get(`/admin/data-transfer/full-backups/${encodeURIComponent(fileName)}/validate`);
        const backup = data.backup || {};
        el.restoreMeta.innerHTML = `
            <h3>Backup Validated</h3>
            <p>${escapeHtml(backup.file_name)} | Hash ${backup.hash_verified ? 'verified' : 'calculated'}: ${escapeHtml(backup.sha256 || '-')}</p>
            ${snapshotSummaryHtml(backup.status_snapshot || backup.manifest?.status_snapshot || {})}
        `;
        el.restoreMeta.classList.remove('hidden');
        showToast('Backup validation completed.');
    } catch (error) {
        showToast(error.message || 'Backup validation failed.', 'error');
    }
}

function testRestoreHtml(result = {}) {
    const expected = result.expected || {};
    const restored = result.restored || {};
    const checks = result.checks || {};
    const rows = [
        ['Tables', expected.table_count, restored.table_count, checks.table_count_match],
        ['Rows', expected.row_count, restored.row_count, checks.row_count_match],
        ['Schema', shortHash(expected.schema_fingerprint), shortHash(restored.schema_fingerprint), checks.schema_fingerprint_match],
    ];
    return `
        <div class="sdt-test-restore">
            <div>
                <strong>${result.passed ? 'Test Restore Passed' : 'Test Restore Needs Review'}</strong>
                <span>Executed ${formatNumber(result.executed_statements)} SQL statements in a temporary database. Live ERP was not changed.</span>
            </div>
            <div class="sdt-test-grid">
                ${rows.map(([label, before, after, ok]) => `
                    <span class="${ok ? 'is-ok' : 'is-bad'}">
                        <b>${escapeHtml(label)}</b>
                        Expected ${escapeHtml(before ?? '-')} | Restored ${escapeHtml(after ?? '-')}
                    </span>
                `).join('')}
            </div>
        </div>
    `;
}

async function testRestoreBackup(fileName) {
    el.restoreMeta.innerHTML = `<h3>Testing Restore</h3><p>Restoring ${escapeHtml(fileName)} into a temporary database...</p>`;
    el.restoreMeta.classList.remove('hidden');
    try {
        const data = await apiClient.post('/admin/data-transfer/full-backups/test-restore', {
            file_name: fileName,
        });
        el.restoreMeta.innerHTML = `
            <h3>Backup Test Restore</h3>
            <p>${escapeHtml(fileName)}</p>
            ${testRestoreHtml(data.test_restore || {})}
            ${snapshotSummaryHtml(data.test_restore?.status_snapshot || {})}
        `;
        showToast('Test restore passed. Live ERP was not changed.');
    } catch (error) {
        showToast(error.message || 'Test restore failed.', 'error');
    }
}

function downloadStoredBackup(fileName) {
    const anchor = document.createElement('a');
    anchor.href = `${API_BASE}/admin/data-transfer/full-backups/${encodeURIComponent(fileName)}/download`;
    anchor.download = fileName;
    anchor.click();
    showToast('Download started. Check your browser downloads for completion.');
}

async function restoreBackup(fileName, confirmationText) {
    const typed = prompt(`This will replace the current database from backup.\n\nType exactly:\n${confirmationText}`);
    if (typed !== confirmationText) {
        showToast('Restore cancelled. Confirmation text did not match.', 'warning');
        return;
    }
    try {
        const data = await apiClient.post('/admin/data-transfer/full-backups/restore', {
            file_name: fileName,
            confirmation: typed,
        });
        const safety = data.safety_backup?.file_name ? ` Safety backup: ${data.safety_backup.file_name}` : '';
        el.restoreMeta.innerHTML = `
            <h3>Restore Completed</h3>
            <p>Restored from ${escapeHtml(fileName)}. Executed ${formatNumber(data.executed_statements)} SQL statements.${escapeHtml(safety)}</p>
            ${testRestoreHtml(data.test_restore || {})}
            <div class="sdt-compare">
                <div><h4>Before Restore</h4>${snapshotSummaryHtml(data.pre_restore_status || {})}</div>
                <div><h4>After Restore</h4>${snapshotSummaryHtml(data.post_restore_status || {})}</div>
            </div>
        `;
        el.restoreMeta.classList.remove('hidden');
        showToast(`Database restored.${safety}`);
        await loadCurrentStatus(false);
        await loadBackups();
    } catch (error) {
        showToast(error.message || 'Restore failed.', 'error');
    }
}

function handleBackupUploadFileChange(event) {
    const [file] = event.target.files || [];
    el.backupUploadFileName.textContent = file ? file.name : 'Upload SQL backup or ZIP snapshot';
}

async function uploadBackupForRestore() {
    const [file] = el.backupUploadFile.files || [];
    if (!file) {
        showToast('Choose a .sql backup or .zip snapshot first.', 'warning');
        return;
    }
    el.uploadBackupBtn.disabled = true;
    el.uploadBackupBtn.innerHTML = '<i class="ph ph-spinner-gap"></i> Uploading...';
    try {
        const formData = new FormData();
        formData.append('file', file);
        const response = await fetch(`${API_BASE}/admin/data-transfer/full-backups/upload`, {
            method: 'POST',
            credentials: 'include',
            body: formData,
        });
        const data = await parseResponsePayload(response);
        if (!response.ok) throw new Error(data?.detail || 'Backup upload failed.');
        const backup = data.backup || {};
        el.restoreMeta.innerHTML = `
            <h3>Backup Uploaded</h3>
            <p>${escapeHtml(backup.file_name || file.name)} is ready in the restore list.</p>
            ${snapshotSummaryHtml(backup.validation?.status_snapshot || backup.manifest?.status_snapshot || {})}
        `;
        el.restoreMeta.classList.remove('hidden');
        showToast('Backup uploaded and validated.');
        el.backupUploadFile.value = '';
        el.backupUploadFileName.textContent = 'Upload SQL backup or ZIP snapshot';
        await loadBackups();
    } catch (error) {
        showToast(error.message || 'Backup upload failed.', 'error');
    } finally {
        el.uploadBackupBtn.disabled = false;
        el.uploadBackupBtn.innerHTML = '<i class="ph ph-upload-simple"></i> Upload Backup For Restore';
    }
}

async function restoreAutoSnapshot(relativePath, confirmationText) {
    const typed = prompt(`This will restore the database from the selected ZIP snapshot.\n\nType exactly:\n${confirmationText}`);
    if (typed !== confirmationText) {
        showToast('Snapshot restore cancelled. Confirmation text did not match.', 'warning');
        return;
    }
    try {
        const data = await apiClient.post('/admin/data-transfer/auto-snapshots/restore', {
            relative_path: relativePath,
            confirmation: typed,
        });
        const safety = data.safety_backup?.file_name ? ` Safety backup: ${data.safety_backup.file_name}` : '';
        el.restoreMeta.innerHTML = `
            <h3>ZIP Snapshot Restore Completed</h3>
            <p>Restored ${escapeHtml(data.snapshot?.file_name || relativePath)}. Executed ${formatNumber(data.executed_statements)} SQL statements.${escapeHtml(safety)}</p>
            ${testRestoreHtml(data.test_restore || {})}
            <div class="sdt-compare">
                <div><h4>Before Restore</h4>${snapshotSummaryHtml(data.pre_restore_status || {})}</div>
                <div><h4>After Restore</h4>${snapshotSummaryHtml(data.post_restore_status || {})}</div>
            </div>
        `;
        el.restoreMeta.classList.remove('hidden');
        showToast(`ZIP snapshot restored.${safety}`);
        await loadCurrentStatus(false);
        await loadBackups();
    } catch (error) {
        showToast(error.message || 'ZIP snapshot restore failed.', 'error');
    }
}

async function testRestoreAutoSnapshot(relativePath) {
    el.restoreMeta.innerHTML = `<h3>Testing ZIP Snapshot</h3><p>Restoring selected ZIP into a temporary database...</p>`;
    el.restoreMeta.classList.remove('hidden');
    try {
        const data = await apiClient.post('/admin/data-transfer/auto-snapshots/test-restore', {
            relative_path: relativePath,
        });
        el.restoreMeta.innerHTML = `
            <h3>ZIP Snapshot Test Restore</h3>
            <p>${escapeHtml(data.snapshot?.file_name || relativePath)}</p>
            ${testRestoreHtml(data.test_restore || {})}
            ${snapshotSummaryHtml(data.test_restore?.status_snapshot || {})}
        `;
        showToast('ZIP snapshot test restore passed. Live ERP was not changed.');
    } catch (error) {
        showToast(error.message || 'ZIP snapshot test restore failed.', 'error');
    }
}

async function deleteAutoSnapshot(relativePath, confirmationText) {
    const typed = prompt(`Delete this ZIP snapshot permanently?\n\nType exactly:\n${confirmationText}`);
    if (typed !== confirmationText) {
        showToast('Delete cancelled. Confirmation text did not match.', 'warning');
        return;
    }
    try {
        const res = await fetch(`${API_BASE}/admin/data-transfer/auto-snapshots`, {
            method: 'DELETE',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ relative_path: relativePath, confirmation: typed }),
        });
        const data = await parseResponsePayload(res);
        if (!res.ok) throw new Error(data?.detail || 'Delete failed.');
    } catch (error) {
        showToast(error.message || 'Delete failed.', 'error');
        return;
    }
    showToast('ZIP snapshot deleted.');
    await loadAutoSnapshots();
}

async function exportBundle() {
    const selectedTables = getSelectedTables();
    if (!selectedTables.length) {
        showToast('Select at least one table to export.', 'warning');
        return;
    }

    el.exportBtn.disabled = true;
    el.exportBtn.innerHTML = '<i class="ph ph-spinner-gap"></i> Exporting...';

    try {
        const payload = state.mode === 'custom'
            ? { mode: 'custom', tables: selectedTables }
            : { mode: state.mode, tables: [] };

        const response = await fetch(`${API_BASE}/admin/data-transfer/secure-export`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });

        if (!response.ok) {
            const errorData = await parseResponsePayload(response);
            const message = errorData?.detail || errorData?.message || 'Export failed.';
            throw new Error(message);
        }

        const blob = await response.blob();
        const disposition = response.headers.get('content-disposition') || '';
        const fileMatch = disposition.match(/filename="([^"]+)"/i);
        const filename = fileMatch?.[1] || `erp-secure-export-${Date.now()}.zip`;

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        URL.revokeObjectURL(url);

        document.dispatchEvent(new CustomEvent('erp-transfer-complete', { detail: {kind:'export'} }));
        recordDailyBackup('zip');
        showToast('Signed ZIP bundle exported successfully.');
    } catch (error) {
        showToast(error.message || 'Export failed.', 'error');
    } finally {
        el.exportBtn.disabled = false;
        el.exportBtn.innerHTML = '<i class="ph ph-download-simple"></i> Export Secure ZIP';
    }
}

const backgroundBackup = setupBackgroundBackup(el.fullBackupBtn);
const downloadCompleteDbBackup = backgroundBackup.start;

function handleImportFileChange(event) {
    const [file] = event.target.files || [];
    if (!file) {
        el.importFileName.textContent = 'Choose signed ZIP file';
        el.importMeta.classList.add('hidden');
        return;
    }

    el.importFileName.textContent = file.name;
    el.importMeta.textContent = `Ready to import ${file.name}. The backend will verify signature, manifest, file hashes, and allowed tables before accepting it.`;
    el.importMeta.classList.remove('hidden');
}

async function importBundle() {
    const [file] = el.importFile.files || [];
    if (!file) {
        showToast('Choose a signed ZIP file first.', 'warning');
        return;
    }

    el.importBtn.disabled = true;
    el.importBtn.innerHTML = '<i class="ph ph-spinner-gap"></i> Importing...';

    try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('overwrite_existing', el.overwrite.checked ? 'true' : 'false');

        const response = await fetch(`${API_BASE}/admin/data-transfer/secure-import`, {
            method: 'POST',
            credentials: 'include',
            body: formData,
        });

        const data = await parseResponsePayload(response) || {};
        if (!response.ok) {
            throw new Error(data.detail || 'Import failed.');
        }

        const importedTables = Object.keys(data.tables || {}).length;
        const backupNote = data.safety_backup?.file_name ? ` Safety backup: ${data.safety_backup.file_name}` : '';
        document.dispatchEvent(new CustomEvent('erp-transfer-complete', { detail: {kind:'import'} }));
        showToast(`Secure import completed for ${importedTables} table(s).${backupNote}`);
        el.importMeta.textContent = `Imported ${importedTables} tables from ${data.manifest?.export_mode || 'bundle'} export created at ${data.manifest?.exported_at || 'unknown time'}.${backupNote}`;
        el.importMeta.classList.remove('hidden');
        await loadOptions();
    } catch (error) {
        showToast(error.message || 'Import failed.', 'error');
    } finally {
        el.importBtn.disabled = false;
        el.importBtn.innerHTML = '<i class="ph ph-upload-simple"></i> Import Secure ZIP';
    }
}

document.addEventListener('change', (event) => {
    if (event.target.classList.contains('sdt-table-check')) {
        state.mode = 'custom';
        updateSelectionSummary();
    }
});

document.addEventListener('click', (event) => {
    const downloadButton = event.target.closest('[data-download-backup]');
    if (downloadButton) {
        downloadStoredBackup(downloadButton.dataset.downloadBackup);
        return;
    }
    const validateButton = event.target.closest('[data-validate-backup]');
    if (validateButton) {
        validateBackup(validateButton.dataset.validateBackup);
        return;
    }
    const testRestoreButton = event.target.closest('[data-test-restore-backup]');
    if (testRestoreButton) {
        testRestoreBackup(testRestoreButton.dataset.testRestoreBackup);
        return;
    }
    const restoreButton = event.target.closest('[data-restore-backup]');
    if (restoreButton) {
        restoreBackup(restoreButton.dataset.restoreBackup, restoreButton.dataset.confirmation);
        return;
    }
    const autoTestRestoreButton = event.target.closest('[data-auto-test-restore]');
    if (autoTestRestoreButton) {
        testRestoreAutoSnapshot(autoTestRestoreButton.dataset.autoTestRestore);
        return;
    }
    const autoRestoreButton = event.target.closest('[data-auto-restore]');
    if (autoRestoreButton) {
        restoreAutoSnapshot(autoRestoreButton.dataset.autoRestore, autoRestoreButton.dataset.confirmation);
        return;
    }
    const autoDeleteButton = event.target.closest('[data-auto-delete]');
    if (autoDeleteButton) {
        deleteAutoSnapshot(autoDeleteButton.dataset.autoDelete, autoDeleteButton.dataset.confirmation);
    }
});

el.refresh.addEventListener('click', loadOptions);
el.selectAll.addEventListener('click', () => {
    state.mode = 'custom';
    document.querySelectorAll('.sdt-table-check').forEach((node) => { node.checked = true; });
    updateSelectionSummary();
});
el.clearAll.addEventListener('click', () => {
    state.mode = 'custom';
    document.querySelectorAll('.sdt-table-check').forEach((node) => { node.checked = false; });
    updateSelectionSummary();
});
el.exportBtn.addEventListener('click', exportBundle);
el.fullBackupBtn.addEventListener('click', downloadCompleteDbBackup);
el.currentStatusBtn?.addEventListener('click', () => loadCurrentStatus(true));
el.createSnapshotBtn?.addEventListener('click', createStatusSnapshot);
el.refreshBackups?.addEventListener('click', loadBackups);
el.backupUploadFile?.addEventListener('change', handleBackupUploadFileChange);
el.uploadBackupBtn?.addEventListener('click', uploadBackupForRestore);
el.refreshAutoSnapshots?.addEventListener('click', loadAutoSnapshots);
el.importBtn.addEventListener('click', importBundle);
el.importFile.addEventListener('change', handleImportFileChange);

loadOptions().catch((error) => {
    showToast(error.message || 'Failed to load secure data transfer options.', 'error');
});

// Refresh the signed catalog after JSON imports in the unified transfer center.
document.addEventListener('erp-transfer-complete', event => {
    if (event.detail?.kind === 'import' && event.detail?.source === 'json') {
        loadOptions().catch(error => showToast(error.message, 'error'));
    }
});
