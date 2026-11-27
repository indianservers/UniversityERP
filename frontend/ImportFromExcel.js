import { apiClient, showToast } from './common/common.js';

const state = {
    headers: [],
    validRows: [],
    previewRows: [],
};

document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('excelFileInput');
    const selectedFileName = document.getElementById('selectedFileName');
    const btnPreview = document.getElementById('btnPreviewImport');
    const btnImport = document.getElementById('btnImportStudents');
    const btnTemplate = document.getElementById('btnDownloadTemplate');
    const btnBack = document.getElementById('btnBackToAddStudent');

    fileInput.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        selectedFileName.textContent = file ? file.name : 'Choose Excel File (.xlsx)';
        clearPreview();
    });

    btnPreview.addEventListener('click', handlePreview);
    btnImport.addEventListener('click', handleImport);
    btnTemplate.addEventListener('click', downloadTemplate);
    btnBack.addEventListener('click', () => {
        window.location.href = './addStudent.html';
    });

    loadTemplateMetadata();
});

async function loadTemplateMetadata() {
    try {
        const response = await apiClient.get('/addStudent/import/template');
        state.headers = response.headers || [];
        document.getElementById('headerPreview').textContent = state.headers.join(', ');
    } catch (error) {
        document.getElementById('headerPreview').textContent = 'Unable to load import headers from server.';
    }
}

async function handlePreview() {
    const fileInput = document.getElementById('excelFileInput');
    const file = fileInput.files?.[0];
    if (!file) {
        showToast('Choose an Excel file before preview.', 'warning');
        return;
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
        showToast('Only .xlsx Excel files are supported.', 'error');
        return;
    }

    const btnPreview = document.getElementById('btnPreviewImport');
    const originalLabel = btnPreview.innerHTML;
    btnPreview.disabled = true;
    btnPreview.innerHTML = '<i class="ph ph-spinner-gap"></i> Reading Excel...';

    try {
        const formData = new FormData();
        formData.append('file', file);
        const response = await apiClient.postForm('/addStudent/import/preview', formData);
        renderPreview(response);
        if (response.header_match === false) {
            showToast('Excel header mismatch found. Fix the sheet and preview again.', 'error');
            return;
        }
        showToast(response.message || 'Preview generated successfully.', response.error_count ? 'warning' : 'success');
    } catch (error) {
        clearPreview();
    } finally {
        btnPreview.disabled = false;
        btnPreview.innerHTML = originalLabel;
    }
}

async function handleImport() {
    if (!state.validRows.length) {
        showToast('No valid rows are ready to import.', 'warning');
        return;
    }

    const errorRows = state.previewRows.filter((row) => row.status === 'error').length;
    if (errorRows > 0) {
        showToast('Resolve preview errors before importing students.', 'error');
        return;
    }

    const btnImport = document.getElementById('btnImportStudents');
    const originalLabel = btnImport.innerHTML;
    btnImport.disabled = true;
    btnImport.innerHTML = '<i class="ph ph-spinner-gap"></i> Importing...';

    try {
        const response = await apiClient.post('/addStudent/import/save', { rows: state.validRows });
        const importedCount = response.imported_count || state.validRows.length;
        showToast(response.message || `${importedCount} students imported successfully.`, 'success', 5000);
        document.getElementById('previewMessage').textContent = `${importedCount} students imported successfully.`;
        document.getElementById('previewBadge').textContent = 'Import Completed';
        document.getElementById('previewBadge').className = 'preview-badge ready';
        state.validRows = [];
        document.getElementById('btnImportStudents').disabled = true;
    } catch (error) {
        btnImport.disabled = false;
    } finally {
        btnImport.innerHTML = originalLabel;
    }
}

function renderPreview(response) {
    const headerMismatchBox = document.getElementById('headerMismatchBox');
    const previewBody = document.getElementById('previewTableBody');
    const previewMessage = document.getElementById('previewMessage');
    const previewBadge = document.getElementById('previewBadge');

    state.validRows = response.valid_rows || [];
    state.previewRows = response.rows || [];

    if (response.header_match === false) {
        state.validRows = [];
        state.previewRows = [];
        headerMismatchBox.classList.remove('hidden');
        headerMismatchBox.textContent = [
            response.message || 'Excel headers must match exactly.',
            '',
            `Expected: ${(response.expected_headers || []).join(', ')}`,
            `Received: ${(response.received_headers || []).join(', ')}`,
        ].join('\n');
        previewMessage.textContent = 'Header mismatch found. Fix the Excel sheet and preview again.';
        previewBadge.textContent = 'Header Mismatch';
        previewBadge.className = 'preview-badge has-errors';
        setStats(0, 0, 0, false);
        previewBody.innerHTML = '<tr class="empty-row"><td colspan="12">Preview not available until headers match exactly.</td></tr>';
        document.getElementById('btnImportStudents').disabled = true;
        return;
    }

    headerMismatchBox.classList.add('hidden');
    headerMismatchBox.textContent = '';

    const rows = response.rows || [];
    if (!rows.length) {
        previewBody.innerHTML = '<tr class="empty-row"><td colspan="12">No student rows found in the uploaded Excel file.</td></tr>';
    } else {
        previewBody.innerHTML = rows.map((row) => {
            const statusClass = row.status === 'error' ? 'error' : 'ok';
            const errorMarkup = row.errors?.length
                ? `<ul class="row-errors">${row.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join('')}</ul>`
                : '<ul class="row-errors empty"><li>No errors</li></ul>';

            return `
                <tr>
                    <td>${escapeHtml(String(row.row_number ?? ''))}</td>
                    <td><span class="row-status ${statusClass}">${row.status === 'error' ? 'Error' : 'Valid'}</span></td>
                    <td>${escapeHtml(row.course || '')}</td>
                    <td>${escapeHtml(row.section || '')}</td>
                    <td>${escapeHtml(row.student_id || '')}</td>
                    <td>${escapeHtml(row.admission_no || '')}</td>
                    <td>${escapeHtml(row.student_name || '')}</td>
                    <td>${escapeHtml(row.father_name || '')}</td>
                    <td>${escapeHtml(row.mother_name || '')}</td>
                    <td>${escapeHtml(row.gender || '')}</td>
                    <td>${escapeHtml(row.student_aadhar || '')}</td>
                    <td>${errorMarkup}</td>
                </tr>
            `;
        }).join('');
    }

    const totalRows = response.total_rows || rows.length;
    const validCount = response.valid_count || 0;
    const errorCount = response.error_count || 0;
    const ready = totalRows > 0 && errorCount === 0 && validCount > 0;

    previewMessage.textContent = response.message || 'Preview generated successfully.';
    previewBadge.textContent = ready ? 'Ready To Import' : (errorCount > 0 ? 'Errors Found' : 'Preview Ready');
    previewBadge.className = `preview-badge ${ready ? 'ready' : (errorCount > 0 ? 'has-errors' : '')}`.trim();
    setStats(totalRows, validCount, errorCount, ready);
    document.getElementById('btnImportStudents').disabled = !ready;
}

function setStats(total, valid, errors, ready) {
    document.getElementById('statTotalRows').textContent = String(total);
    document.getElementById('statValidRows').textContent = String(valid);
    document.getElementById('statErrorRows').textContent = String(errors);
    document.getElementById('statReadyState').textContent = ready ? 'Yes' : 'No';
}

function clearPreview() {
    state.validRows = [];
    state.previewRows = [];
    document.getElementById('previewTableBody').innerHTML = '<tr class="empty-row"><td colspan="12">No preview generated yet.</td></tr>';
    document.getElementById('previewMessage').textContent = 'Upload a file and generate preview to review rows.';
    document.getElementById('previewBadge').textContent = 'Awaiting Preview';
    document.getElementById('previewBadge').className = 'preview-badge';
    document.getElementById('headerMismatchBox').classList.add('hidden');
    document.getElementById('headerMismatchBox').textContent = '';
    document.getElementById('btnImportStudents').disabled = true;
    setStats(0, 0, 0, false);
}

function downloadTemplate() {
    const headers = state.headers?.length ? state.headers : [];
    if (!headers.length) {
        showToast('Template headers are not loaded yet.', 'warning');
        return;
    }

    const csvLines = [
        headers.join(','),
        headers.map(() => '').join(','),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'student_import_template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}
