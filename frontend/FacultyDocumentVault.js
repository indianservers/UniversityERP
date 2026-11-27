import { attachDocuments } from './common/drive-documents.js';
import { API_BASE, apiClient, showToast } from './common/common.js';

const DOCUMENT_TYPES = [
    '10th Certificate',
    '10th Rank Card',
    'Intermediate Certificate',
    'Intermediate Rank Card',
    'Degree Certificate',
    'Degree Marks Memo',
    'PG Certificate',
    'Specialization Certificate',
    'Qualification Certificate',
    'Rank Card',
    'Certificate',
    'Joining Letter',
    'ID Proof',
    'Bank Document',
    'Contract',
    'Resume',
    'Other',
];

let MANDATORY_TYPES = [
    '10th Certificate',
    'Intermediate Certificate',
    'Degree Certificate',
    'Qualification Certificate',
    'ID Proof',
];

let policy = {rules: [], reminder_days: 30};

function mandatoryFor(faculty) {
    return [...new Set([...MANDATORY_TYPES, ...policy.rules.filter(rule=>(!rule.department||rule.department===faculty.department)&&(!rule.designation||rule.designation===faculty.Designation)).flatMap(rule=>rule.mandatory)])];
}

const state = {
    faculty: [],
    documents: [],
    reminders: [],
    documentTypes: DOCUMENT_TYPES,
    activeTab: 'all',
    insight: '',
    page: 1, pageSize: 20, admin: false, view: 'list',
    selectedIds: new Set(),
};

function el(id) {
    return document.getElementById(id);
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (!value) return '-';
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function dateValue(value) {
    if (!value) return 0;
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? 0 : time;
}

function certificateId(row) {
    return `FCERT-${String(row.id || '').padStart(5, '0')}`;
}

function downloadUrl(row) {
    return `${API_BASE}/faculty-hrm/documents/${encodeURIComponent(row.id)}/download`;
}

function selectedFaculty() {
    const facultyId = el('doc-faculty').value;
    return state.faculty.find((row) => row.Facultyid === facultyId) || {};
}

function facultyLabel(row = selectedFaculty()) {
    const id = row.Facultyid || el('doc-faculty').value || '-';
    const name = row.FullName || id;
    return `${name} (${id})`;
}

function rowFacultyLabel(row) {
    const id = row.FacultyID || '-';
    const name = String(row.FacultyName || '').trim() || id;
    return `${name} (${id})`;
}

function documentStatusKey(row) {
    if (row.is_expired) return 'expired';
    const expiry = dateValue(row.ExpiryDate);
    if (expiry && expiry >= new Date().setHours(0,0,0,0) && expiry <= Date.now() + 90 * 86400000) return 'attention';
    return 'active';
}

function documentStatus(row) {
    const key = documentStatusKey(row);
    if (key === 'expired') return '<span class="faculty-pill rejected">Expired</span>';
    if (key === 'attention') return '<span class="faculty-pill pending">Attention</span>';
    return `<span class="faculty-pill ${row.VerificationStatus === 'Verified' ? 'approved' : 'pending'}">${escapeHtml(row.VerificationStatus || 'Pending')}</span>`;
}

function fillDocumentTypeControls(types = state.documentTypes) {
    const options = types.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join('');
    el('doc-type').innerHTML = options;
    el('doc-type-filter').innerHTML = `<option value="">All Certificate Types</option>${options}`;
}

function fillFacultyControls() {
    const facultyOptions = state.faculty.map((row) => `<option value="${escapeHtml(row.Facultyid)}">${escapeHtml(row.FullName || row.Facultyid)} (${escapeHtml(row.Facultyid)})</option>`).join('');
    el('doc-faculty').innerHTML = `<option value="">All Faculty / Select For Upload</option>${facultyOptions}`;
    const departments = [...new Set(state.faculty.map((row) => row.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const designations = [...new Set(state.faculty.map((row) => row.Designation).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    el('doc-department-filter').innerHTML = `<option value="">All Departments</option>${departments.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('')}`;
    el('doc-designation-filter').innerHTML = `<option value="">All Designations</option>${designations.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('')}`;
}

function missingMandatoryRows(allFaculty = false) {
    const docsByFaculty = new Map();
    state.documents.forEach((row) => {
        const facultyId = row.FacultyID;
        if (!docsByFaculty.has(facultyId)) docsByFaculty.set(facultyId, new Set());
        docsByFaculty.get(facultyId).add(row.DocumentType);
    });
    const selectedFacultyId = allFaculty ? null : selectedFaculty().Facultyid;
    const facultyRows = selectedFacultyId
        ? state.faculty.filter((faculty) => faculty.Facultyid === selectedFacultyId)
        : state.faculty;
    return facultyRows.filter(faculty=>allFaculty||((!el('doc-department-filter').value||faculty.department===el('doc-department-filter').value)&&(!el('doc-designation-filter').value||faculty.Designation===el('doc-designation-filter').value))).map((faculty) => {
        const present = docsByFaculty.get(faculty.Facultyid) || new Set();
        const missing = mandatoryFor(faculty).filter((type) => !present.has(type));
        return { faculty, missing };
    }).filter((item) => item.missing.length);
}

function filteredDocuments(ignoreTab = false) {
    const query = (el('doc-search').value || '').trim().toLowerCase();
    const type = el('doc-type-filter').value;
    const status = el('doc-status-filter').value;
    const department = el('doc-department-filter').value;
    const designation = el('doc-designation-filter').value;
    const from = dateValue(el('doc-date-from').value);
    const to = dateValue(el('doc-date-to').value);
    const activeFacultyId = selectedFaculty().Facultyid || '';
    const rows = state.documents.filter((row) => {
        const hay = [
            certificateId(row),
            row.id,
            row.FacultyID,
            row.FacultyName,
            row.department,
            row.Designation,
            row.DocumentType,
            row.Title,
            row.FileName,
            row.Remarks,
            row.UploadedBy,
        ].join(' ').toLowerCase();
        const uploaded = dateValue(row.UploadedOn);
        const tabMatch = ignoreTab
            || state.activeTab === 'all'
            || (state.activeTab === 'faculty' && (!activeFacultyId || row.FacultyID === activeFacultyId))
            || (state.activeTab === 'verified' && row.VerificationStatus === 'Verified')
            || documentStatusKey(row) === state.activeTab;
        return tabMatch
            && (state.insight !== 'pending' || (row.VerificationStatus || 'Pending') === 'Pending')
            && (state.insight !== 'duplicates' || state.documents.some(other=>other.id!==row.id&&other.FacultyID===row.FacultyID&&other.FileName===row.FileName&&other.FileSize===row.FileSize))
            && (!['30','60','90'].includes(state.insight) || (dateValue(row.ExpiryDate)>=new Date().setHours(0,0,0,0)&&dateValue(row.ExpiryDate)<=Date.now()+Number(state.insight)*86400000))
            && (!activeFacultyId || row.FacultyID === activeFacultyId)
            && (!el('vault-verification').value || (row.VerificationStatus || 'Pending') === el('vault-verification').value)
            && (!el('vault-issue-from').value || String(row.IssueDate || '') >= el('vault-issue-from').value)
            && (!el('vault-expiry-to').value || (row.ExpiryDate && String(row.ExpiryDate) <= el('vault-expiry-to').value))
            && (!query || hay.includes(query))
            && (!type || row.DocumentType === type)
            && (!status || documentStatusKey(row) === status)
            && (!department || row.department === department)
            && (!designation || row.Designation === designation)
            && (!from || uploaded >= from)
            && (!to || uploaded <= to);
    });
    return sortDocuments(rows);
}

function sortDocuments(rows) {
    const mode = el('doc-sort').value;
    return [...rows].sort((a, b) => {
        if (mode === 'uploaded_asc') return dateValue(a.UploadedOn) - dateValue(b.UploadedOn);
        if (mode === 'expiry_asc') return (dateValue(a.ExpiryDate) || Number.MAX_SAFE_INTEGER) - (dateValue(b.ExpiryDate) || Number.MAX_SAFE_INTEGER);
        if (mode === 'faculty_asc') return rowFacultyLabel(a).localeCompare(rowFacultyLabel(b));
        if (mode === 'type_asc') return String(a.DocumentType || '').localeCompare(String(b.DocumentType || ''));
        return dateValue(b.UploadedOn) - dateValue(a.UploadedOn);
    });
}

function renderKpis() {
    const attention = state.documents.filter((row) => documentStatusKey(row) === 'attention').length;
    const expired = state.documents.filter((row) => row.is_expired).length;
    const missing = missingMandatoryRows(true).reduce((total, item) => total + item.missing.length, 0);
    el('doc-kpi-faculty').textContent = state.faculty.length;
    el('doc-kpi-verified').textContent = state.documents.filter(row => row.VerificationStatus === 'Verified').length;
    el('doc-kpi-total').textContent = state.documents.length;
    el('doc-kpi-attention').textContent = attention;
    el('doc-kpi-expired').textContent = expired;
    el('doc-kpi-missing').textContent = missing;
    el('doc-tab-all').textContent = state.documents.length;
    el('doc-tab-attention').textContent = attention;
    el('doc-tab-expired').textContent = expired;
    el('doc-tab-missing').textContent = missing;
    el('doc-tab-faculty').textContent = selectedFaculty().Facultyid
        ? state.documents.filter((row) => row.FacultyID === selectedFaculty().Facultyid).length
        : state.documents.length;
}

function renderReminders() {
    const reminders=state.reminders.filter(row=>!selectedFaculty().Facultyid||row.FacultyID===selectedFaculty().Facultyid);
    el('doc-reminders-list').innerHTML = reminders.length ? reminders.map((row) => `
        <button class="faculty-list-item faculty-attention-item ${row.is_expired ? 'warning' : ''} doc-preview-link" type="button" data-id="${escapeHtml(row.id)}">
            <strong>${escapeHtml(certificateId(row))} | ${escapeHtml(row.Title || row.DocumentType || '-')}</strong>
            <small>${escapeHtml(row.FileName || '-')} | Expiry: ${escapeHtml(row.ExpiryDate || '-')} | Reminder: ${escapeHtml(row.RenewalReminderDate || '-')}</small>
            <small>${row.is_expired ? 'Expired' : 'Needs attention'} | ${escapeHtml(rowFacultyLabel(row))}</small>
        </button>
    `).join('') : '<div class="faculty-empty">No renewal reminders for this faculty.</div>';
}

function renderMissingPanel() {
    const rows = missingMandatoryRows();
    el('doc-missing-panel').hidden = state.activeTab !== 'missing';
    if (state.activeTab !== 'missing') return;
    el('doc-missing-panel').innerHTML = rows.length ? rows.map(({ faculty, missing }) => `
        <div class="faculty-list-item">
            <strong>${escapeHtml(faculty.FullName || faculty.Facultyid || '-')} (${escapeHtml(faculty.Facultyid || '-')})</strong>
            <small>${escapeHtml(faculty.department || '-')} | ${escapeHtml(faculty.Designation || '-')}</small>
            <small>Missing: ${escapeHtml(missing.join(', '))}</small>
        </div>
    `).join('') : '<div class="faculty-empty">No mandatory certificate gaps found.</div>';
}

function renderDocuments() {
    renderKpis();
    renderReminders();
    renderMissingPanel();
    requestLibrary();
    document.querySelectorAll('.doc-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === state.activeTab));
    const rows = state.activeTab === 'missing' ? [] : (state.serverRows || filteredDocuments());
    el('doc-result-count').textContent = `${state.serverRows ? state.serverTotal : rows.length} matching | ${state.selectedIds.size} selected`;
    el('doc-select-all').checked = rows.length > 0 && rows.every((row) => state.selectedIds.has(String(row.id)));
    el('doc-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td><input class="doc-row-check" type="checkbox" data-id="${escapeHtml(row.id)}" ${state.selectedIds.has(String(row.id)) ? 'checked' : ''} aria-label="Select ${escapeHtml(certificateId(row))}"></td>
            <td><strong>${escapeHtml(row.Title || row.DocumentType)}</strong><br><small>${escapeHtml(certificateId(row))}</small></td>
            <td>${escapeHtml(rowFacultyLabel(row))}<br><small>${escapeHtml(row.department || '-')} | ${escapeHtml(row.Designation || '-')}</small></td>
            <td>${escapeHtml(row.DocumentType || '-')}</td>
            <td>${escapeHtml(row.Title || '-')}<br><small>${escapeHtml(row.Remarks || '-')}</small></td>
            <td><strong>${escapeHtml(row.FileName || '-')}</strong><br><small>${escapeHtml(row.MimeType || '-')} | ${formatSize(row.FileSize)}</small></td>
            <td>${escapeHtml(row.IssueDate || '-')}</td>
            <td>${escapeHtml(row.ExpiryDate || '-')}</td>
            <td>${escapeHtml(row.RenewalReminderDate || '-')}<br><small>Uploaded: ${escapeHtml(row.UploadedOn || '-')}</small></td>
            <td>${documentStatus(row)}</td>
            <td>
                <div class="faculty-inline-actions">
                    <button class="faculty-button secondary doc-preview-btn" type="button" data-id="${escapeHtml(row.id)}"><i class="ph ph-eye"></i> Preview</button>
                    <a class="faculty-button secondary" href="${escapeHtml(downloadUrl(row))}"><i class="ph ph-download-simple"></i> Download</a>
                    <button class="faculty-button secondary doc-copy-link-btn" type="button" data-id="${escapeHtml(row.id)}"><i class="ph ph-link"></i> Link</button>
                    <button class="faculty-button secondary doc-share-btn" type="button" data-id="${escapeHtml(row.id)}"><i class="ph ph-share-network"></i> Share</button>
                    <button class="faculty-button warning doc-delete-btn" type="button" data-id="${escapeHtml(row.id)}"><i class="ph ph-trash"></i> Delete</button>
                </div>
            </td>
        </tr>
    `).join('') : `<tr><td colspan="11" class="faculty-empty">${state.activeTab === 'missing' ? 'Use the missing panel above.' : 'No certificates match the selected filters.'}</td></tr>`;
    bindDynamicActions();
    document.querySelectorAll('.faculty-table tr').forEach(tr => [...tr.children].forEach((cell,i) => { if (state.hiddenColumns?.has(i)) cell.hidden=true; }));
    renderInsights();
    paginateRows(rows.length);
    ['doc-bulk-whatsapp-btn','doc-bulk-delete-btn','vault-bulk-download'].forEach(id => { if (el(id)) el(id).disabled = !state.selectedIds.size; });
    document.querySelectorAll('.doc-delete-btn').forEach(button => button.hidden = !state.admin);
}

function selectedRows() {
    return state.documents.filter((row) => state.selectedIds.has(String(row.id)));
}

function buildShareText(rows) {
    const faculty = facultyLabel();
    if (!rows.length) return `No faculty certificates found for ${faculty}.`;
    const lines = rows.slice(0, 30).map((row, index) => [
        `${index + 1}. ${certificateId(row)} - ${row.DocumentType || 'Document'}`,
        `Faculty: ${rowFacultyLabel(row)}`,
        `Title: ${row.Title || '-'}`,
        `File: ${row.FileName || '-'}`,
        `Issue: ${row.IssueDate || '-'} | Expiry: ${row.ExpiryDate || '-'}`,
        `Status: ${documentStatusKey(row)}`,
    ].join('\n'));
    return `Faculty Document Vault\n${lines.join('\n\n')}`;
}

async function copyText(text, message) {
    await navigator.clipboard.writeText(text);
    showToast(message, 'success');
}

async function copyShareText(rows = filteredDocuments()) {
    await copyText(buildShareText(rows), 'Certificate share text copied.');
}

function openWhatsApp(rows = filteredDocuments()) {
    const text = encodeURIComponent(buildShareText(rows));
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener');
}

function csvValue(value) {
    const text=String(value ?? '');
    return `"${(/^[=+@\-\t\r]/.test(text)?"'"+text:text).replaceAll('"','""')}"`;
}

function exportCsv() {
    const rows = filteredDocuments();
    const csvRows = [
        ['Certificate ID', 'DB ID', 'Faculty ID', 'Faculty Name', 'Department', 'Designation', 'Type', 'Title', 'File', 'Issue Date', 'Expiry Date', 'Reminder Date', 'Status', 'Uploaded On', 'Remarks'],
        ...rows.map((row) => [
            certificateId(row),
            row.id,
            row.FacultyID,
            row.FacultyName,
            row.department,
            row.Designation,
            row.DocumentType,
            row.Title,
            row.FileName,
            row.IssueDate,
            row.ExpiryDate,
            row.RenewalReminderDate,
            documentStatusKey(row),
            row.UploadedOn,
            row.Remarks,
        ]),
    ].map((row) => row.map(csvValue).join(',')).join('\n');
    const blob = new Blob([csvRows], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `faculty-document-vault-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
}

function downloadBackup(scope = 'all') {
    const facultyId = el('doc-faculty').value;
    if (scope === 'faculty' && !facultyId) {
        showToast('Select a faculty member first for faculty backup.', 'error');
        return;
    }
    const query = scope === 'faculty' ? `?faculty_id=${encodeURIComponent(facultyId)}` : '';
    const link = document.createElement('a');
    link.href = `${API_BASE}/faculty-hrm/documents/backup/export${query}`;
    link.download = '';
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(scope === 'faculty' ? 'Selected faculty backup started.' : 'All certificates backup started.', 'success');
}

function backupManifestExample() {
    return JSON.stringify({
        format: 'faculty-document-vault-backup',
        version: 1,
        exported_at: new Date().toISOString(),
        document_count: 1,
        documents: [{
            certificate_id: 'FCERT-00001',
            original_db_id: 1,
            faculty_id: 'FAC001',
            faculty_name: 'Faculty Name',
            department: 'Department',
            designation: 'Designation',
            document_type: 'Degree Certificate',
            title: 'Degree Certificate',
            file_name: 'degree-certificate.pdf',
            mime_type: 'application/pdf',
            file_size: 123456,
            issue_date: '2026-06-28',
            expiry_date: '',
            renewal_reminder_date: '',
            remarks: 'Certificate reference note',
            uploaded_by: 'admin',
            uploaded_on: '2026-06-28 10:00:00',
            backup_path: 'files/FAC001/FCERT-00001-degree-certificate.pdf',
        }],
    }, null, 2);
}

async function importBackup(preview = false) {
    const fileInput = el('doc-backup-file');
    if (!fileInput.files?.length) {
        showToast('Choose a Faculty Document Vault backup ZIP first.', 'error');
        return;
    }
    if (state.backupBusy) return;
    if (!preview && !window.confirm('Import this certificate backup? Existing duplicates will be skipped when that option is enabled.')) return;
    const formData = new FormData();
    formData.append('preview', preview ? 'true' : 'false');
    formData.append('backup_file', fileInput.files[0]);
    formData.append('skip_duplicates', el('doc-backup-skip-duplicates').checked ? 'true' : 'false');
    el('doc-backup-result').textContent = 'Importing backup...';
    state.backupBusy=true;
    let result;
    try {result=await apiClient.postForm('/faculty-hrm/documents/backup/import',formData);} finally {state.backupBusy=false;}
    el('doc-backup-result').textContent = [
        `${preview ? 'Ready to import' : 'Imported'}: ${result.imported || 0}`,
        `Duplicates skipped: ${result.skipped_duplicates || 0}`,
        `Missing faculty skipped: ${result.skipped_missing_faculty || 0}`,
        `Invalid skipped: ${result.skipped_invalid || 0}`,
    ].join(' | ');
    if (result.errors?.length) {
        el('doc-backup-result').textContent += ` | Errors: ${result.errors.slice(0, 3).join('; ')}`;
    }
    showToast(result.message || 'Backup import completed.', 'success');
    if (!preview) { fileInput.value = ''; await loadDocuments(); }
}

function printRegister() {
    el('vault-print-register')?.remove();
    const panel=document.createElement('section');panel.id='vault-print-register';
    panel.innerHTML=`<h1>Faculty Document Register</h1><p>${filteredDocuments().length} matching documents</p><table><thead><tr>${['Certificate ID','Faculty','Type','Title','Issue','Expiry','Verification'].map(label=>`<th>${label}</th>`).join('')}</tr></thead><tbody>${filteredDocuments().map(row=>`<tr>${[certificateId(row),rowFacultyLabel(row),row.DocumentType,row.Title,row.IssueDate,row.ExpiryDate,row.VerificationStatus||'Pending'].map(value=>`<td>${escapeHtml(value||'—')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    document.body.append(panel);document.body.classList.add('vault-printing');
    window.print();document.body.classList.remove('vault-printing');panel.remove();
}

async function loadMeta() {
    const meta = await apiClient.get('/faculty-hrm/meta');
    state.faculty = meta.faculty || [];
    state.admin = meta.user?.role === 'admin';
    fillFacultyControls();
    fillDocumentTypeControls();
    const saved = await apiClient.get('/faculty-hrm/document-policy');
    if (Array.isArray(saved.mandatory)) { MANDATORY_TYPES=saved.mandatory; policy={rules:saved.rules||[],reminder_days:saved.reminder_days||30}; }
}

async function loadDocuments() {
    const typeFilter = el('doc-type-filter').value;
    if(state.loading)return;
    state.loading=true;
    el('doc-body').setAttribute('aria-busy','true');
    let result;
    try { result=await apiClient.get('/faculty-hrm/documents'); } finally {state.loading=false;el('doc-body').removeAttribute('aria-busy');}
    state.admin = !!result.permissions?.admin;
    state.documents = result.documents || [];
    state.reminders = result.reminders || [];
    state.documentTypes = result.document_types || DOCUMENT_TYPES;
    state.selectedIds.clear();
    state.libraryKey = ''; state.serverRows = null;
    fillDocumentTypeControls(state.documentTypes);
    el('doc-type-filter').value = typeFilter;
    el('doc-bulk-delete-btn').hidden = !state.admin;
    document.querySelector('[data-workspace="settings"]').hidden = !state.admin;
    ['doc-backup-import-btn','doc-backup-export-all-btn','doc-backup-export-faculty-btn'].forEach(id => el(id).disabled = !state.admin);
    renderDocuments();
}

async function uploadDocument(event) {
    event.preventDefault();
    const facultyId = el('doc-faculty').value;
    const fileInput = el('doc-file');
    if (!facultyId) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    if (!fileInput.files?.length) {
        showToast('Choose a document file first.', 'error');
        return;
    }
    const chosen = fileInput.files[0];
    if (!['application/pdf','image/png','image/jpeg'].includes(chosen.type) || !chosen.size || chosen.size > 10 * 1024 * 1024) { showToast('Choose a PDF, PNG or JPEG up to 10 MB.', 'error'); return; }
    if (state.documents.some(row => row.FacultyID === facultyId && row.FileName === chosen.name && Number(row.FileSize) === chosen.size) && !confirm('A file with this name and size already exists for this faculty. Upload another copy?')) return;
    const issue = el('doc-issue-date').value;
    const expiry = el('doc-expiry-date').value;
    const reminder = el('doc-reminder-date').value;
    if (issue && expiry && expiry < issue) {
        showToast('Expiry date cannot be before issue date.', 'error');
        return;
    }
    if (reminder && expiry && reminder > expiry) {
        showToast('Reminder date cannot be after expiry date.', 'error');
        return;
    }
    const submit = el('doc-upload-form').querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    const progress = el('doc-upload-progress');
    progress.hidden = false;
    progress.setAttribute('aria-label','Uploading document');
    progress.classList.add('vault-uploading');
    const formData = new FormData();
    formData.append('faculty_id', facultyId);
    formData.append('document_type', el('doc-type').value);
    formData.append('title', el('doc-title').value.trim());
    formData.append('issue_date', el('doc-issue-date').value);
    formData.append('expiry_date', el('doc-expiry-date').value);
    formData.append('renewal_reminder_date', el('doc-reminder-date').value);
    formData.append('remarks', el('doc-remarks').value.trim());
    formData.append('file', fileInput.files[0]);
    try {
        await apiClient.postForm('/faculty-hrm/documents/upload', formData);
        progress.classList.remove('vault-uploading');
        showToast('Faculty certificate/document uploaded.', 'success');
        el('doc-title').value = '';
        el('doc-file').value = '';
        el('doc-remarks').value = '';
        await loadDocuments();
    } catch (error) {
        showToast(error.message || 'Upload failed. Your file and details are retained for retry.', 'error');
    } finally {
        submit.disabled = false;
        progress.hidden = true;
        progress.classList.remove('vault-uploading');
    }
}

async function openPreview(documentId) {
    const row = state.documents.find((item) => String(item.id) === String(documentId));
    if (!row) return;
    try { Object.assign(row, await apiClient.get(`/faculty-hrm/documents/${encodeURIComponent(documentId)}/details`)); } catch(error) {showToast(error.message,'error');return;}
    el('doc-preview-title').textContent = `${certificateId(row)} | ${row.Title || row.DocumentType || 'Document'}`;
    el('doc-preview-meta').textContent = `${rowFacultyLabel(row)} | ${row.FileName || '-'} | ${documentStatusKey(row)}`;
    const url = downloadUrl(row);
    const mime = String(row.MimeType || '').toLowerCase();
    const preview = mime.includes('image') || mime.includes('pdf')
        ? `<iframe title="Document preview" src="${escapeHtml(url)}?inline=true" loading="lazy"></iframe>`
        : `<div class="faculty-empty">Preview is not available for this file type. Download the original document.</div>`;
    el('doc-preview-body').innerHTML = `
        <div class="faculty-grid two">
            <div class="faculty-list">
                <div class="faculty-list-item"><strong>Certificate ID</strong><small>${escapeHtml(certificateId(row))}</small></div>
                <div class="faculty-list-item"><strong>Type</strong><small>${escapeHtml(row.DocumentType || '-')}</small></div>
                <div class="faculty-list-item"><strong>Issue / Expiry</strong><small>${escapeHtml(row.IssueDate || '-')} | ${escapeHtml(row.ExpiryDate || '-')}</small></div>
                <div class="faculty-list-item"><strong>Remarks</strong><small>${escapeHtml(row.Remarks || '-')}</small></div>
                <a class="faculty-button primary" href="${escapeHtml(url)}"><i class="ph ph-download-simple"></i> Download Original</a>
            </div>
            <div class="doc-preview-frame">${preview}</div>
        </div>
    `;
    appendMetadataEditor(row);
    el('doc-preview-modal').hidden = false;
    el('doc-preview-close').focus();
}

async function deleteDocument(documentId) {
    if (!window.confirm('Delete this faculty certificate/document?')) return;
    await apiClient.delete(`/faculty-hrm/documents/${encodeURIComponent(documentId)}`);
    state.selectedIds.delete(String(documentId));
    showToast('Document deleted.', 'success');
    await loadDocuments();
}

async function deleteSelected() {
    const ids = [...state.selectedIds];
    if (!ids.length) {
        showToast('Select one or more documents first.', 'error');
        return;
    }
    if (!window.confirm(`Delete ${ids.length} selected certificate/document(s)?`)) return;
    for (const id of ids) {
        await apiClient.delete(`/faculty-hrm/documents/${encodeURIComponent(id)}`);
    }
    showToast('Selected documents deleted.', 'success');
    await loadDocuments();
}

function bindDynamicActions() {
    document.querySelectorAll('.doc-row-check').forEach((checkbox) => {
        checkbox.addEventListener('change', () => {
            if (checkbox.checked) state.selectedIds.add(String(checkbox.dataset.id));
            else state.selectedIds.delete(String(checkbox.dataset.id));
            renderDocuments();
        });
    });
    document.querySelectorAll('.doc-delete-btn').forEach((button) => {
        button.addEventListener('click', () => deleteDocument(button.dataset.id).catch((error) => showToast(error.message || 'Delete failed.', 'error')));
    });
    document.querySelectorAll('.doc-share-btn').forEach((button) => {
        button.addEventListener('click', () => {
            const row = state.documents.find((item) => String(item.id) === String(button.dataset.id));
            if (row) openWhatsApp([row]);
        });
    });
    document.querySelectorAll('.doc-copy-link-btn').forEach((button) => {
        button.addEventListener('click', () => {
            const row = state.documents.find((item) => String(item.id) === String(button.dataset.id));
            if (row) copyText(downloadUrl(row), 'Download link copied.').catch((error) => showToast(error.message || 'Copy failed.', 'error'));
        });
    });
    document.querySelectorAll('.doc-preview-btn, .doc-preview-link').forEach((button) => {
        button.addEventListener('click', () => openPreview(button.dataset.id));
    });
}

function clearFilters() {
    ['doc-search', 'doc-date-from', 'doc-date-to','vault-issue-from','vault-expiry-to','vault-verification','doc-faculty'].forEach((id) => { el(id).value = ''; });
    ['doc-type-filter', 'doc-status-filter', 'doc-department-filter', 'doc-designation-filter'].forEach((id) => { el(id).value = ''; });
    el('doc-sort').value = 'uploaded_desc';
    state.activeTab = 'all';
    state.insight = '';
    state.selectedIds.clear();
    renderDocuments();
}

function bindEvents() {
    el('doc-upload-form').addEventListener('submit', uploadDocument);
    el('doc-load-btn').addEventListener('click', () => loadDocuments().catch(error=>showToast(error.message,'error')));
    el('doc-faculty').addEventListener('change', () => { state.page = 1; renderDocuments(); if(!el('vault-drive').hidden)el('vault-drive').querySelector('[data-refresh]')?.click(); });
    ['doc-search', 'doc-type-filter', 'doc-status-filter', 'doc-department-filter', 'doc-designation-filter', 'doc-date-from', 'doc-date-to', 'doc-sort'].forEach((id) => {
        el(id).addEventListener('input', () => { state.page = 1; renderDocuments(); });
        el(id).addEventListener('change', () => { state.page = 1; renderDocuments(); });
    });
    document.querySelectorAll('.doc-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            state.activeTab = tab.dataset.tab || 'all';
            state.insight = '';
            state.page = 1;
            renderDocuments();
        });
    });
    el('doc-select-all').addEventListener('change', () => {
        filteredDocuments().forEach((row) => {
            if (el('doc-select-all').checked) state.selectedIds.add(String(row.id));
            else state.selectedIds.delete(String(row.id));
        });
        renderDocuments();
    });
    el('doc-copy-share-btn').addEventListener('click', () => copyShareText().catch((error) => showToast(error.message || 'Copy failed.', 'error')));
    el('doc-whatsapp-btn').addEventListener('click', () => openWhatsApp());
    el('doc-bulk-whatsapp-btn').addEventListener('click', () => openWhatsApp(selectedRows()));
    el('doc-copy-ids-btn').addEventListener('click', () => copyText(filteredDocuments().map(certificateId).join('\n'), 'Certificate IDs copied.').catch((error) => showToast(error.message || 'Copy failed.', 'error')));
    el('doc-export-csv-btn').addEventListener('click', exportCsv);
    el('doc-backup-export-all-btn').addEventListener('click', () => downloadBackup('all'));
    el('doc-backup-export-faculty-btn').addEventListener('click', () => downloadBackup('faculty'));
    el('doc-backup-import-btn').addEventListener('click', () => importBackup().catch((error) => {
        el('doc-backup-result').textContent = error.message || 'Backup import failed.';
        showToast(error.message || 'Backup import failed.', 'error');
    }));
    el('doc-backup-copy-format-btn').addEventListener('click', () => copyText(backupManifestExample(), 'Backup manifest JSON format copied.').catch((error) => showToast(error.message || 'Copy failed.', 'error')));
    el('doc-print-btn').addEventListener('click', printRegister);
    el('doc-bulk-delete-btn').addEventListener('click', () => deleteSelected().catch((error) => showToast(error.message || 'Bulk delete failed.', 'error')));
    el('doc-clear-filters-btn').addEventListener('click', clearFilters);
    el('doc-preview-close').addEventListener('click', () => { el('doc-preview-modal').hidden = true; });
    el('doc-drop-zone').tabIndex=0;
    el('doc-drop-zone').setAttribute('role','button');
    el('doc-drop-zone').setAttribute('aria-label','Choose document file');
    el('doc-drop-zone').onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();el('doc-file').click();}};
    el('doc-drop-zone').addEventListener('click', () => el('doc-file').click());
    el('doc-drop-zone').addEventListener('dragover', (event) => {
        event.preventDefault();
        el('doc-drop-zone').classList.add('active');
    });
    el('doc-drop-zone').addEventListener('dragleave', () => el('doc-drop-zone').classList.remove('active'));
    el('doc-drop-zone').addEventListener('drop', (event) => {
        event.preventDefault();
        el('doc-drop-zone').classList.remove('active');
        if (event.dataTransfer.files?.length) { el('doc-file').files = event.dataTransfer.files; el('doc-file').dispatchEvent(new Event('change')); }
    });
}

async function init() {
    await loadMeta();
    setupWorkspace();
    bindEvents();
    await loadDocuments();
}

init().catch((error) => {showToast(error.message || 'Failed to load Document Vault.', 'error');document.querySelectorAll('.vault-kpi strong').forEach(node=>node.textContent='—');el('doc-body').innerHTML='<tr><td colspan="11" class="faculty-empty">Documents could not be loaded. Reload the page to retry.</td></tr>';});

attachDocuments({host:'#vault-drive',context:()=>({record_type:'staff',record_id:document.getElementById('doc-faculty')?.value||''}),categories:['employment','qualification','staff_other'],title:'Staff documents · Drive'});


function workspace(name) {
    if (name === 'settings' && !state.admin) return;
    document.querySelectorAll('.vault-pane').forEach(panel => panel.hidden = panel.id !== `vault-${name}`);
    document.querySelectorAll('.vault-tabs [data-workspace]').forEach(button => {
        button.classList.toggle('active', button.dataset.workspace === name);
        button.setAttribute('aria-current', button.dataset.workspace === name ? 'page' : 'false');
    });
    const field = el('doc-faculty').closest('.faculty-field');
    (name === 'upload' ? el('vault-upload-faculty') : name === 'drive' ? el('vault-drive-faculty') : name === 'backup' ? el('vault-backup-faculty') : el('vault-filter-fields')).prepend(field);
    if (name === 'settings') renderPolicy();
}

function setupWorkspace() {
    const filters = el('vault-filter-fields');
    const toolbar = document.querySelector('.doc-vault-toolbar');
    const search = el('doc-search').closest('.faculty-field');
    search.classList.add('vault-search');
    toolbar.before(search);
    const faculty = el('doc-faculty').closest('.faculty-field');
    const uploadHost = document.createElement('div'); uploadHost.id = 'vault-upload-faculty'; faculty.before(uploadHost);
    filters.append(faculty);
    ['doc-type-filter','doc-status-filter','doc-department-filter','doc-designation-filter','doc-date-from','doc-date-to'].forEach(id => filters.append(el(id).closest('.faculty-field')));
    filters.insertAdjacentHTML('beforeend', `<div class="faculty-field"><label for="vault-verification">Verification</label><select id="vault-verification" class="faculty-select"><option value="">All verification states</option>${['Pending','Verified','Rejected','Requires correction'].map(v=>`<option>${v}</option>`).join('')}</select></div><div class="faculty-field"><label for="vault-issue-from">Issue date from</label><input type="date" id="vault-issue-from" class="faculty-input"></div><div class="faculty-field"><label for="vault-expiry-to">Expiry date before</label><input type="date" id="vault-expiry-to" class="faculty-input"></div>`);
    ['vault-verification','vault-issue-from','vault-expiry-to'].forEach(id=>el(id).onchange=()=>{state.page=1;renderDocuments();});
    filters.append(el('doc-clear-filters-btn'));
    const backupHost=document.createElement('div');backupHost.id='vault-backup-faculty';el('vault-backup').prepend(backupHost);
    toolbar.insertAdjacentHTML('afterbegin', '<button type="button" class="faculty-button secondary" id="vault-filter-toggle"><i class="ph ph-funnel"></i> Filters</button><button type="button" class="faculty-button secondary" id="vault-insights-toggle">Insights</button><button type="button" class="faculty-button secondary" id="vault-view"><i class="ph ph-squares-four"></i> Card view</button><button type="button" class="faculty-button secondary" id="vault-bulk-download">Download selected</button><details class="vault-columns"><summary>Columns</summary><div id="vault-columns"></div></details>');
    document.querySelectorAll('.vault-tabs [data-workspace],.faculty-top-actions [data-workspace]').forEach(button=>button.onclick=()=>workspace(button.dataset.workspace));
    document.querySelectorAll('[data-kpi]').forEach(button=>button.onclick=()=>{state.activeTab=button.dataset.kpi;state.insight='';state.page=1;workspace('documents');renderDocuments();});
    const inspect=document.createElement('button');inspect.type='button';inspect.className='faculty-button secondary';inspect.textContent='Validate & preview backup';inspect.onclick=()=>{inspect.disabled=true;importBackup(true).catch(error=>{el('doc-backup-result').textContent=error.message;}).finally(()=>inspect.disabled=false);};el('doc-backup-import-btn').before(inspect);
    el('vault-insights-toggle').onclick=()=>el('vault-documents').classList.toggle('insights-collapsed');
    el('vault-filter-toggle').onclick=()=>el('vault-documents').classList.toggle('filters-collapsed');
    el('vault-view').onclick=()=>{state.view=state.view==='list'?'cards':'list';el('vault-documents').classList.toggle('card-view',state.view==='cards');el('vault-view').textContent=state.view==='cards'?'List view':'Card view';};
    el('vault-bulk-download').onclick=()=>selectedRows().forEach(row=>{const a=document.createElement('a');a.href=downloadUrl(row);a.download='';a.click();});
    document.querySelector('.vault-library').insertAdjacentHTML('beforeend','<div id="vault-pagination" class="vault-pagination"></div>');
    state.hiddenColumns = new Set([4,5,8]);
    document.querySelectorAll('.faculty-table th').forEach((th,index)=>{
        if (!index) return;
        const label=index===1?'Document':th.textContent; if(index===1)th.textContent='Document';
        const entry=document.createElement('label');entry.innerHTML=`<input type="checkbox" ${state.hiddenColumns.has(index)?'':'checked'}> ${escapeHtml(label)}`;
        if(state.hiddenColumns.has(index))th.hidden=true;
        entry.querySelector('input').onchange=e=>{if(e.target.checked)state.hiddenColumns.delete(index);else state.hiddenColumns.add(index);document.querySelectorAll(`.faculty-table tr > :nth-child(${index+1})`).forEach(cell=>cell.hidden=!e.target.checked);};
        el('vault-columns').append(entry);
        th.style.resize='horizontal';th.style.overflow='auto';
    });
    document.addEventListener('keydown',event=>{if(event.key==='Escape')el('doc-preview-modal').hidden=true;if(event.key==='Tab'&&!el('doc-preview-modal').hidden){const nodes=[...el('doc-preview-modal').querySelectorAll('button,a,input,select,iframe')].filter(n=>!n.disabled&&!n.hidden);const first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
    el('doc-preview-modal').addEventListener('click',event=>{if(event.target===el('doc-preview-modal'))el('doc-preview-modal').hidden=true;});
    el('doc-expiry-date').addEventListener('change',()=>{const value=el('doc-expiry-date').value;if(value&&!el('doc-reminder-date').value){const d=new Date(value+'T12:00:00');d.setDate(d.getDate()-policy.reminder_days);el('doc-reminder-date').value=d.toISOString().slice(0,10);}});
    let uploadPreviewUrl;
    el('doc-file').addEventListener('change',()=>{if(uploadPreviewUrl)URL.revokeObjectURL(uploadPreviewUrl);el('vault-upload-preview')?.remove();const chosen=el('doc-file').files[0];if(chosen&&['application/pdf','image/png','image/jpeg'].includes(chosen.type)){uploadPreviewUrl=URL.createObjectURL(chosen);const preview=document.createElement('iframe');preview.id='vault-upload-preview';preview.title='Selected file preview';preview.src=uploadPreviewUrl;el('doc-drop-zone').after(preview);}const file=el('doc-file').files[0];el('doc-drop-zone').querySelector('strong').textContent=file?`${file.name} · ${formatSize(file.size)}`:'Drop certificate here';});
}

function paginateRows(total) {
    if(state.serverRows)total=state.serverTotal;
    const pages=Math.max(1,Math.ceil(total/state.pageSize));state.page=Math.min(state.page,pages);
    [...el('doc-body').children].forEach((row,index)=>row.hidden=!state.serverRows&&total>0&&(index<(state.page-1)*state.pageSize||index>=state.page*state.pageSize));
    el('vault-pagination').innerHTML=`<span>${total} documents · Page ${state.page} of ${pages}</span><button type="button" class="faculty-button secondary" id="vault-prev" ${state.page===1?'disabled':''}>Previous</button><button type="button" class="faculty-button secondary" id="vault-next" ${state.page===pages?'disabled':''}>Next</button>`;
    el('vault-prev').onclick=()=>{state.page--;renderDocuments();};el('vault-next').onclick=()=>{state.page++;renderDocuments();};
}

function renderInsights() {
    const faculty=selectedFaculty();const rows=state.documents.filter(row=>!faculty.Facultyid||row.FacultyID===faculty.Facultyid);
    const groups=faculty.Facultyid?[faculty]:state.faculty;
    const gaps=groups.map(f=>mandatoryFor(f).filter(type=>!state.documents.some(row=>row.FacultyID===f.Facultyid&&row.DocumentType===type)));
    const required=groups.reduce((n,f)=>n+mandatoryFor(f).length,0);const missing=gaps.reduce((n,g)=>n+g.length,0);const percent=required?Math.round((required-missing)/required*100):0;
    el('vault-insights').innerHTML=`<div class="vault-person"><div class="vault-avatar"><i class="ph ph-user-circle"></i></div><div><h3>${escapeHtml(faculty.FullName||'Institution insights')}</h3><small>${escapeHtml(faculty.Facultyid?`${faculty.Facultyid} · ${faculty.department||'Faculty'}`:'All faculty document profiles')}</small></div></div><h4>Document completion</h4><div class="vault-ring" style="--completion:${percent}%"><strong>${percent}%</strong></div><p class="vault-caption">${required-missing} / ${required} mandatory certificates present</p><p>${rows.length} uploaded · ${rows.filter(row=>row.VerificationStatus==='Verified').length} verified</p><button type="button" class="faculty-button secondary" id="vault-show-gaps">${missing} missing mandatory documents</button><div class="vault-monitoring"><h4>Monitoring</h4>${[['pending','Awaiting verification'],['30','Expiring in 30 days'],['60','Expiring in 60 days'],['90','Expiring in 90 days'],['duplicates','Possible duplicate files']].map(([key,label])=>`<button type="button" class="faculty-button secondary" data-insight="${key}">${label}</button>`).join('')}</div><h4>Recent activity</h4>${rows.slice(0,4).map(row=>`<button type="button" class="vault-activity doc-preview-link" data-id="${escapeHtml(row.id)}"><i class="ph ph-file-pdf"></i><span><strong>${escapeHtml(row.Title||row.DocumentType)}</strong><small>${escapeHtml(row.UpdatedOn||row.UploadedOn||'')} · ${escapeHtml(row.UploadedBy||'')}</small></span></button>`).join('')||'<p>No document activity yet. Upload the first certificate to get started.</p>'}<a class="faculty-button secondary" href="FacultyProfile360.html${faculty.Facultyid?'?faculty_id='+encodeURIComponent(faculty.Facultyid):''}">Open Profile 360 <i class="ph ph-arrow-square-out"></i></a>`;
    el('vault-insights').querySelectorAll('[data-insight]').forEach(button=>button.onclick=()=>{state.activeTab='all';state.insight=button.dataset.insight;state.page=1;renderDocuments();});
    el('vault-show-gaps').onclick=()=>{state.activeTab='missing';renderDocuments();};
    el('vault-insights').querySelectorAll('.doc-preview-link').forEach(b=>b.onclick=()=>openPreview(b.dataset.id));
}

function appendMetadataEditor(row) {
    let history=[];try{history=JSON.parse(row.HistoryJSON||'[]');}catch{/* Older documents may have no history. */}
    el('doc-preview-body').insertAdjacentHTML('beforeend',`<p>Uploaded by ${escapeHtml(row.UploadedBy||'Unknown')} · ${escapeHtml(row.UploadedOn||'')}<br>Last updated: ${escapeHtml(row.UpdatedOn||'No changes recorded')}<br>Verification: ${escapeHtml(row.VerificationStatus||'Pending')} ${row.VerifiedBy?'by '+escapeHtml(row.VerifiedBy):''}</p><h4>Document history</h4>${history.map(event=>`<p>${escapeHtml(event.at)} · ${escapeHtml(event.by)} · ${escapeHtml(event.action)}</p>`).join('')||'<p>No recorded changes.</p>'}`);
    if(!state.admin)return;
    el('doc-preview-body').insertAdjacentHTML('beforeend', `<label class="faculty-field">Replace file (original retained)<input id="vault-replacement" type="file" accept=".pdf,.png,.jpg,.jpeg"></label><button type="button" class="faculty-button secondary" id="vault-replace">Replace document</button>${history.filter(event=>event.version_id).map(event=>`<p><a href="${API_BASE}/faculty-hrm/documents/${encodeURIComponent(row.id)}/versions/${encodeURIComponent(event.version_id)}">Download original version · ${escapeHtml(event.at)}</a></p>`).join('')}`);
    el('vault-replace').onclick=async()=>{const file=el('vault-replacement').files[0];if(!file)return showToast('Choose a replacement file.','error');if(!confirm('Replace this document? The original is retained and verification resets to Pending.'))return;el('vault-replace').disabled=true;try{const data=new FormData();data.append('file',file);await apiClient.postForm(`/faculty-hrm/documents/${encodeURIComponent(row.id)}/replace`,data);await loadDocuments();openPreview(row.id);}catch(error){showToast(error.message,'error');}finally{if(el('vault-replace'))el('vault-replace').disabled=false;}};
    const form=document.createElement('form');form.className='vault-metadata faculty-form-grid two';
    form.innerHTML=`<h4>Edit metadata & verification</h4>${[['title','Title',row.Title,'text'],['issue_date','Issue date',row.IssueDate,'date'],['expiry_date','Expiry date (optional)',row.ExpiryDate,'date'],['reminder_date','Reminder date',row.RenewalReminderDate,'date'],['remarks','Remarks',row.Remarks,'text']].map(([name,label,value,type])=>`<label class="faculty-field">${label}<input class="faculty-input" name="${name}" type="${type}" value="${escapeHtml(value||'')}"></label>`).join('')}<label class="faculty-field">Verification<select class="faculty-select" name="verification_status">${['Pending','Verified','Rejected','Requires correction'].map(status=>`<option ${row.VerificationStatus===status?'selected':''}>${status}</option>`).join('')}</select></label><button class="faculty-button primary" type="submit">Save changes</button>`;
    form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('button');button.disabled=true;try{await apiClient.post(`/faculty-hrm/documents/${encodeURIComponent(row.id)}/metadata`,{...Object.fromEntries(new FormData(form)),expected_updated_on:row.UpdatedOn||''});await loadDocuments();openPreview(row.id);showToast('Document updated.','success');}catch(error){showToast(error.message,'error');}finally{button.disabled=false;}};
    el('doc-preview-body').append(form);
}

function renderPolicy() {
    el('vault-policy-status').textContent='Requirements apply institution-wide, with additional department and designation rules.';
    el('vault-policy').innerHTML=`<form id="vault-policy-form"><div class="faculty-grid two"><div><h4>Mandatory documents</h4>${state.documentTypes.map(type=>`<label class="vault-policy-check"><input type="checkbox" name="mandatory" value="${escapeHtml(type)}" ${MANDATORY_TYPES.includes(type)?'checked':''}> ${escapeHtml(type)}</label>`).join('')}</div><div><h4>Expiry & verification</h4><label class="faculty-field">Default reminder period (days before expiry)<input class="faculty-input" type="number" name="reminder_days" min="1" max="365" value="${policy.reminder_days}" required></label><p>Expiry dates remain optional. The dashboard monitors the next 90 days.</p><p>Pending → Verified / Rejected / Requires correction</p><h4>Additional requirement rules</h4><p>Optional department and designation scope. Each matching rule adds the selected document type.</p><div id="vault-rules"></div><button type="button" class="faculty-button secondary" id="vault-add-rule">Add rule</button><h4>Permissions</h4><p>Administrators verify, edit, replace, delete and import/export. Faculty retain existing viewing, upload and sharing access. Private Staff Drive enforces its own permissions.</p></div></div><button type="submit" class="faculty-button primary">Save policy</button><p id="vault-policy-feedback" role="status"></p></form>`;
    function addRule(rule={}) {
        const node=document.createElement('div');node.className='vault-rule';
        node.innerHTML=`<label>Department<input class="faculty-input" name="department" placeholder="All departments" value="${escapeHtml(rule.department||'')}"></label><label>Designation<input class="faculty-input" name="designation" placeholder="All designations" value="${escapeHtml(rule.designation||'')}"></label><label>Required document<select class="faculty-select" name="type">${state.documentTypes.map(t=>`<option ${rule.type===t?'selected':''}>${escapeHtml(t)}</option>`).join('')}</select></label><button type="button" class="faculty-button secondary">Remove</button>`;
        node.querySelector('button').onclick=()=>node.remove();el('vault-rules').append(node);
    }
    policy.rules.forEach(rule=>rule.mandatory.forEach(type=>addRule({...rule,type})));
    el('vault-add-rule').onclick=()=>addRule();
    el('vault-policy-form').onsubmit=async event=>{
        event.preventDefault();const form=event.currentTarget;const data=new FormData(form);
        const saved={mandatory:data.getAll('mandatory'),reminder_days:Number(data.get('reminder_days')),rules:[...el('vault-rules').children].map(node=>({department:node.querySelector('[name=department]').value.trim(),designation:node.querySelector('[name=designation]').value.trim(),mandatory:[node.querySelector('[name=type]').value]}))};
        const button=form.querySelector('[type=submit]');button.disabled=true;
        try{await apiClient.post('/faculty-hrm/document-policy',saved);MANDATORY_TYPES=saved.mandatory;policy=saved;renderDocuments();el('vault-policy-feedback').textContent='Policy saved.';}catch(error){el('vault-policy-feedback').textContent=error.message;}finally{button.disabled=false;}
    };
}


function requestLibrary() {
    if(state.activeTab==='missing'){state.serverRows=null;state.libraryKey='';clearTimeout(state.libraryTimer);return;}
    const params=new URLSearchParams({page:String(state.page),page_size:String(state.pageSize),faculty_id:el('doc-faculty').value,search:el('doc-search').value,type:el('doc-type-filter').value,status:el('doc-status-filter').value,department:el('doc-department-filter').value,designation:el('doc-designation-filter').value,verification:el('vault-verification').value,from_date:el('doc-date-from').value,to_date:el('doc-date-to').value,issue_from:el('vault-issue-from').value,expiry_to:el('vault-expiry-to').value,sort:el('doc-sort').value,tab:state.activeTab,insight:state.insight});
    const key=params.toString();
    if(state.libraryKey===key)return;
    state.libraryKey=key;state.serverRows=null;clearTimeout(state.libraryTimer);
    state.libraryTimer=setTimeout(async()=>{
        try{const result=await apiClient.get('/faculty-hrm/documents/library?'+key);if(state.libraryKey!==key)return;
            if(Array.isArray(result.documents)&&typeof result.total==='number'){state.serverRows=result.documents;state.serverTotal=result.total;renderDocuments();}
        }catch(error){if(state.libraryKey===key)showToast(error.message||'Unable to refresh document library.','error');}
    },150);
}
