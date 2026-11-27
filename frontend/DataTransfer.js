import { setupBackgroundBackup } from './common/background-backup.js';
import { API_BASE, apiClient, parseResponsePayload, showToast, SOFTWARE_VERSION_LABEL } from './common/common.js';

document.getElementById('dt-version').textContent = SOFTWARE_VERSION_LABEL;

function recordTransfer(kind) {
    document.getElementById(`dt-last-${kind}`).textContent = new Date().toLocaleString('en-IN', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
}

document.addEventListener('erp-transfer-complete', event => {
    if (['export','import'].includes(event.detail?.kind)) recordTransfer(event.detail.kind);
    if (event.detail?.kind === 'import' && event.detail?.source !== 'json') loadCatalog().catch(error => showToast(error.message, 'error'));
});

const state = {
    catalog: [],
    importPayload: null,
};

const el = {
    tableList: document.getElementById('dt-table-list'),
    selectedCount: document.getElementById('dt-selected-count'),
    selectedRows: document.getElementById('dt-selected-rows'),
    selectAll: document.getElementById('dt-select-all'),
    clearAll: document.getElementById('dt-clear-all'),
    refresh: document.getElementById('dt-refresh'),
    exportBtn: document.getElementById('dt-export'),
    fullBackupBtn: document.getElementById('dt-full-backup'),
    importBtn: document.getElementById('dt-import'),
    importFile: document.getElementById('dt-import-file'),
    importFileName: document.getElementById('dt-import-file-name'),
    importMeta: document.getElementById('dt-import-meta'),
    overwrite: document.getElementById('dt-overwrite'),
};

function renderCatalog() {
    el.tableList.textContent = 'All available school data is included in the JSON backup.';
    updateSelectionSummary();
}

function getSelectedTables() {
    return state.catalog.map(table => table.name);
}

function updateSelectionSummary() {
    const selected = getSelectedTables();
    const totalRows = state.catalog
        .filter((table) => selected.includes(table.name))
        .reduce((sum, table) => sum + Number(table.row_count || 0), 0);

    el.selectedCount.textContent = new Intl.NumberFormat('en-IN').format(selected.length);
    el.selectedRows.textContent = new Intl.NumberFormat('en-IN').format(totalRows);
}

async function loadCatalog() {
    const result = await apiClient.get('/admin/data-transfer/catalog');
    if (!Array.isArray(result?.tables)) throw new Error('Table catalog unavailable.');
    state.catalog = result.tables;
    renderCatalog();
}

async function exportJsonBackup() {
    const tables = getSelectedTables();
    if (!tables.length) {
        showToast('Select at least one table to export.', 'warning');
        return;
    }

    el.exportBtn.disabled = true;
    el.exportBtn.innerHTML = '<i class="ph ph-spinner-gap"></i> Exporting...';

    try {
        const response = await fetch(`${API_BASE}/admin/data-transfer/export`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tables }),
        });

        const data = await parseResponsePayload(response);
        if (!response.ok) {
            throw new Error(data.detail || 'Export failed.');
        }

        const blob = new Blob([JSON.stringify(data.payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        anchor.href = url;
        anchor.download = `erp-data-backup-${stamp}.json`;
        anchor.click();
        URL.revokeObjectURL(url);
        recordTransfer('export');
        showToast('JSON backup exported successfully.');
    } catch (error) {
        showToast(error.message || 'Export failed.', 'error');
    } finally {
        el.exportBtn.disabled = false;
        el.exportBtn.innerHTML = '<i class="ph ph-download-simple"></i> Export JSON';
    }
}

const backgroundBackup = setupBackgroundBackup(el.fullBackupBtn);
const downloadCompleteDbBackup = backgroundBackup.start;

function renderImportMeta(payload) {
    const tables = payload?.tables && typeof payload.tables === 'object' ? Object.keys(payload.tables) : [];
    const rowCount = tables.reduce((sum, tableName) => sum + ((payload.tables[tableName] || []).length), 0);
    el.importMeta.innerHTML = `
        <strong>Backup ready for import</strong><br>
        Format: ${payload?.format || 'Unknown'}<br>
        Tables: ${new Intl.NumberFormat('en-IN').format(tables.length)}<br>
        Rows: ${new Intl.NumberFormat('en-IN').format(rowCount)}
    `;
    el.importMeta.classList.remove('hidden');
}

async function handleImportFileChange(event) {
    const [file] = event.target.files || [];
    if (!file) {
        state.importPayload = null;
        el.importFileName.textContent = 'Choose or drag & drop JSON file';
        el.importMeta.classList.add('hidden');
        return;
    }

    el.importFileName.textContent = file.name;

    try {
        const text = await file.text();
        const payload = JSON.parse(text);
        if (!payload || payload.format !== 'erp-data-transfer-v1' || typeof payload.tables !== 'object') {
            throw new Error('This JSON file is not a valid ERP data-transfer backup.');
        }
        state.importPayload = payload;
        renderImportMeta(payload);
        showToast('Import file loaded.');
    } catch (error) {
        state.importPayload = null;
        el.importMeta.classList.add('hidden');
        showToast(error.message || 'Invalid JSON file.', 'error');
    }
}

async function importJsonBackup() {
    if (!state.importPayload) {
        showToast('Choose a valid JSON backup first.', 'warning');
        return;
    }

    const selectedTables = getSelectedTables();
    if (!selectedTables.length) {
        showToast('Select at least one table to import.', 'warning');
        return;
    }

    el.importBtn.disabled = true;
    el.importBtn.innerHTML = '<i class="ph ph-spinner-gap"></i> Importing...';

    try {
        const result = await apiClient.post('/admin/data-transfer/import', {
            tables: selectedTables,
            overwrite_existing: el.overwrite.checked,
            payload: state.importPayload,
        });
        recordTransfer('import');
        document.dispatchEvent(new CustomEvent('erp-transfer-complete', {detail:{kind:'import',source:'json'}}));
        const importedTables = Object.keys(result.tables || {}).length;
        const backupNote = result.safety_backup?.file_name ? ` Safety backup: ${result.safety_backup.file_name}` : '';
        showToast(`Import completed for ${importedTables} table(s).${backupNote}`);
        await loadCatalog();
    } catch (error) {
        showToast(error.message || 'Import failed.', 'error');
    } finally {
        el.importBtn.disabled = false;
        el.importBtn.innerHTML = '<i class="ph ph-upload-simple"></i> Import JSON';
    }
}

document.addEventListener('change', (event) => {
    if (event.target.classList.contains('dt-table-check')) {
        updateSelectionSummary();
    }
});

el.refresh.addEventListener('click', () => loadCatalog().catch(error => showToast(error.message, 'error')));
el.exportBtn.addEventListener('click', exportJsonBackup);
el.fullBackupBtn.addEventListener('click', downloadCompleteDbBackup);
el.importBtn.addEventListener('click', importJsonBackup);
const dropZone = document.querySelector('.dt-upload');
['dragenter', 'dragover'].forEach(name => dropZone.addEventListener(name, event => { event.preventDefault(); dropZone.classList.add('is-dragging'); }));
['dragleave', 'drop'].forEach(name => dropZone.addEventListener(name, event => { event.preventDefault(); dropZone.classList.remove('is-dragging'); }));
dropZone.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) { showToast('Choose a JSON backup file.', 'warning'); return; }
    handleImportFileChange({ target: { files: [file] } });
});
el.importFile.addEventListener('change', handleImportFileChange);

loadCatalog().catch((error) => {
    showToast(error.message || 'Failed to load data transfer catalog.', 'error');
});

apiClient.get('/system/version').then(version => {
    if (version.mode === 'multi_tenant') {
        el.fullBackupBtn.disabled = true;
        const backupNote = document.getElementById('dt-full-backup-note');
        if (backupNote) backupNote.hidden = false;
        el.fullBackupBtn.title = 'Complete database backups are managed by the company operator in shared-server mode.';
        return;
    }
    backgroundBackup.resume();
}).catch(error => showToast(error.message, 'error'));
