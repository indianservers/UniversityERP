import { apiClient, showToast } from './common/common.js';

const $ = (id) => document.getElementById(id);
let state = {};
let currentQualityRows = [];
let currentQualityKey = '';

const auditItems = [
    ['Role-wise dashboard widget visibility', 'Implemented here'],
    ['Page-wise feature toggles', 'Implemented here'],
    ['School logo visibility per screen', 'Partially covered in school setup; print pages untouched'],
    ['Custom login theme per school', 'Feature toggle/control surface added'],
    ['Parent announcement categories', 'Implemented here'],
    ['Announcement start/expiry dates', 'Implemented here'],
    ['Priority banner notices', 'Implemented here'],
    ['Preview as parent/admin', 'Permission tester implemented here'],
    ['Audit log for setup changes', 'Implemented here'],
    ['Restore setup history', 'Implemented for school setup text/settings'],
    ['Global search', 'Implemented here'],
    ['Recent activity', 'Implemented here'],
    ['Compact status widget data', 'Already in Application Logs health dashboard'],
    ['Admin notification center', 'Already present'],
    ['Parent read/unread notifications', 'Already present'],
    ['Message delivery dashboards', 'Already present in communication modules'],
    ['Failed message retry queue', 'Message Queue module exists'],
    ['Student duplicate detection', 'Implemented for Student ID, Admission No, and Aadhaar; mobile duplicates allowed for siblings'],
    ['Parent duplicate detection', 'Implemented here'],
    ['Data quality dashboard', 'Implemented here'],
    ['Bulk class/section edit', 'Implemented here with preview'],
    ['Archive instead of delete', 'Already present in admissions/students areas'],
    ['Soft-delete restore center', 'Already present for students; surfaced via audit'],
    ['Import preview', 'Already present in Excel import'],
    ['Import rollback', 'Use setup snapshots and full DB backup restore'],
    ['PDF template settings', 'Existing templates; print pages untouched'],
    ['Print margin/header/footer setup', 'Not changed due receipt/progress restriction'],
    ['Mobile heavy-page review', 'Existing mobile-ready layer; needs page-by-page QA'],
    ['Keyboard shortcuts', 'Candidate for next pass'],
    ['System permission test', 'Implemented here'],
];

function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
}

function setStatus(text) {
    $('status').textContent = text || '';
}

function idsFromTextarea() {
    return $('bulkIds').value.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean);
}

function renderList(id, rows, emptyText, renderer) {
    const node = $(id);
    node.innerHTML = rows?.length ? rows.map(renderer).join('') : `<div class="pg-item"><small>${esc(emptyText)}</small></div>`;
}

function renderSummary() {
    const quality = state.data_quality || {};
    $('qualityGrid').innerHTML = Object.entries(quality).map(([key, value]) => `
        <button class="pg-kpi" type="button" data-quality-key="${esc(key)}"><span>${esc(key.replaceAll('_', ' '))}</span><strong>${Number(value || 0)}</strong></button>
    `).join('');

    const duplicates = state.duplicates || {};
    const duplicateRows = Object.entries(duplicates).flatMap(([key, rows]) => (rows || []).map((row) => ({ key, ...row })));
    renderList('duplicatesList', duplicateRows, 'No duplicate groups found.', (row) => `
        <div class="pg-item"><strong>${esc(row.key.replaceAll('_', ' '))}</strong><small>${esc(row.value)} | ${row.total} records</small></div>
    `);

    renderList('activityList', state.recent_activity || [], 'No recent activity.', (row) => `
        <div class="pg-item"><strong>${esc(row.title || row.event)}</strong><small>${esc(row.area || row.entity_type || '')} | ${esc(row.created_at || '')}</small></div>
    `);

    renderList('featureList', state.feature_toggles || [], 'No feature toggles saved.', (row) => `
        <div class="pg-item"><strong>${esc(row.label || row.feature_key)}</strong><small>${esc(row.area)} | ${row.enabled ? 'Enabled' : 'Disabled'} | ${esc(row.notes || '')}</small></div>
    `);

    renderList('widgetList', state.widget_visibility || [], 'No widget visibility rules saved.', (row) => `
        <div class="pg-item"><strong>${esc(row.widget_key)}</strong><small>${esc(row.role)} | ${row.visible ? 'Visible' : 'Hidden'}</small></div>
    `);

    renderList('announcementList', state.announcements || [], 'No announcements saved.', (row) => `
        <div class="pg-item"><strong>${esc(row.title)}</strong><small>${esc(row.category)} | ${esc(row.priority)} | ${esc(row.audience)} | ${esc(row.start_date || 'now')} to ${esc(row.expiry_date || 'open')}</small></div>
    `);

    renderList('historyList', state.history || [], 'No setup snapshots yet.', (row) => `
        <div class="pg-item"><strong>${esc(row.setting_area)} #${row.id}</strong><small>${esc(row.created_at)} by ${esc(row.created_by)}</small>
        <button class="pg-btn" type="button" data-download-snapshot="${row.id}"><i class="ph ph-download-simple"></i> Download</button>
        <button class="pg-btn" type="button" data-restore="${row.id}"><i class="ph ph-clock-counter-clockwise"></i> Restore</button></div>
    `);

    $('auditMatrix').innerHTML = auditItems.map(([name, status]) => `
        <div class="pg-item"><strong>${esc(name)}</strong><small>${esc(status)}</small></div>
    `).join('');
}

function renderQualityDetails(key, rows) {
    currentQualityKey = key;
    currentQualityRows = rows || [];
    $('qualityDetailTitle').textContent = `${key.replaceAll('_', ' ')} (${currentQualityRows.length})`;
    if (!currentQualityRows.length) {
        $('qualityDetailHead').innerHTML = '';
        $('qualityDetailBody').innerHTML = '<tr><td>No detail rows found.</td></tr>';
        return;
    }
    const isParent = key.startsWith('parents_');
    const columns = isParent
        ? ['Stud_ID', 'Stud_Name', 'Course', 'Section', 'username', 'parent_name', 'relationship_type', 'mobile1', 'email']
        : ['Stud_ID', 'Stud_Name', 'AdmnNo', 'Course', 'Section', 'DOB', 'MobileNumber', 'Student_Aadhar_Number', 'PEN', 'APAAR_Number'];
    $('qualityDetailHead').innerHTML = `<tr>${columns.map((col) => `<th>${esc(col.replaceAll('_', ' '))}</th>`).join('')}</tr>`;
    $('qualityDetailBody').innerHTML = currentQualityRows.map((row) => `
        <tr>${columns.map((col) => `<td>${esc(row[col] || '')}</td>`).join('')}</tr>
    `).join('');
}

async function loadQualityDetails(key) {
    setStatus(`Loading ${key.replaceAll('_', ' ')} details...`);
    const data = await apiClient.get(`/project-governance/data-quality/${encodeURIComponent(key)}`);
    renderQualityDetails(key, data.rows || []);
    setStatus('Ready.');
}

function downloadJson(filename, payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

function downloadQualityDetails() {
    if (!currentQualityRows.length) {
        showToast('Open a data quality detail first.', 'warning');
        return;
    }
    downloadJson(`${currentQualityKey || 'data-quality'}-${new Date().toISOString().slice(0, 10)}.json`, {
        key: currentQualityKey,
        rows: currentQualityRows,
    });
}

async function loadSummary() {
    setStatus('Loading governance information…');
    $('status').dataset.state = 'loading';
    try {
        state = await apiClient.get('/project-governance/summary', { onError: () => {} });
        renderSummary();
        setStatus('Governance information is up to date.');
        $('status').dataset.state = 'ready';
    } catch (error) {
        setStatus('Governance information could not be refreshed. Check your connection and select Refresh to retry. Any previously loaded information remains visible.');
        $('status').dataset.state = 'error';
        for (const id of ['qualityGrid', 'duplicatesList', 'activityList']) {
            const node = $(id);
            if (!node.children.length) {
                const note = document.createElement('p');
                note.textContent = 'Information is unavailable until the workspace loads.';
                node.append(note);
            }
        }
        throw error;
    }
}

async function saveFeature() {
    await apiClient.post('/project-governance/feature-toggles', {
        feature_key: $('featureKey').value.trim(),
        label: $('featureLabel').value.trim(),
        area: $('featureArea').value.trim() || 'General',
        enabled: $('featureEnabled').value === 'true',
        notes: $('featureNotes').value.trim(),
    });
    showToast('Feature toggle saved.', 'success');
    await loadSummary();
}

async function saveWidget() {
    await apiClient.post('/project-governance/dashboard-widgets', {
        widget_key: $('widgetKey').value.trim(),
        role: $('widgetRole').value.trim() || 'admin',
        visible: $('widgetVisible').value === 'true',
    });
    showToast('Widget visibility saved.', 'success');
    await loadSummary();
}

async function saveAnnouncement() {
    await apiClient.post('/project-governance/announcements', {
        title: $('annTitle').value.trim(),
        message: $('annMessage').value.trim(),
        category: $('annCategory').value.trim() || 'General',
        priority: $('annPriority').value,
        audience: $('annAudience').value,
        start_date: $('annStart').value || null,
        expiry_date: $('annExpiry').value || null,
        is_active: true,
    });
    showToast('Announcement saved.', 'success');
    await loadSummary();
}

async function globalSearch() {
    const q = $('searchQ').value.trim();
    if (!q) return;
    const data = await apiClient.get(`/project-governance/global-search?q=${encodeURIComponent(q)}`);
    renderList('searchResults', data.results || [], 'No results.', (row) => `
        <div class="pg-item"><strong>${esc(row.type)}: ${esc(row.title || row.id)}</strong><small>${esc(row.subtitle || '')}</small></div>
    `);
}

async function permissionTest() {
    const username = $('permUser').value.trim();
    const page = $('permPage').value.trim();
    const data = await apiClient.get(`/project-governance/permission-test?username=${encodeURIComponent(username)}&page=${encodeURIComponent(page)}`);
    $('permissionResult').innerHTML = `<div class="pg-item"><strong>${data.allowed ? 'Allowed' : 'Blocked'}</strong><small>${esc(data.username)} (${esc(data.role)}) -> ${esc(data.page)}</small></div>`;
}

async function bulkStudent(previewOnly = true) {
    const payload = {
        student_ids: idsFromTextarea(),
        course: $('bulkCourse').value.trim() || null,
        section: $('bulkSection').value.trim() || null,
    };
    const endpoint = previewOnly ? '/project-governance/bulk-student-preview' : '/project-governance/bulk-student-update';
    const data = await apiClient.post(endpoint, payload);
    const rows = data.rows || [{ Stud_ID: `${data.updated || 0} records updated`, Stud_Name: '', Course: '', Section: '' }];
    renderList('bulkResult', rows, 'No students matched.', (row) => `
        <div class="pg-item"><strong>${esc(row.Stud_ID)} ${esc(row.Stud_Name || '')}</strong><small>${esc(row.Course || '')} ${esc(row.Section || '')}</small></div>
    `);
    if (!previewOnly) await loadSummary();
}

async function snapshotSetup(settingArea = 'governance_setup') {
    await apiClient.post('/project-governance/snapshots', { setting_area: settingArea });
    showToast(settingArea === 'school_profile' ? 'School profile snapshot created.' : 'Governance setup snapshot created.', 'success');
    await loadSummary();
}

async function downloadSnapshot(id) {
    const data = await apiClient.get(`/project-governance/snapshots/${id}/download`);
    downloadJson(`project-governance-snapshot-${id}.json`, data);
}

async function uploadSnapshot(file) {
    if (!file) return;
    const text = await file.text();
    const payload = JSON.parse(text);
    const snapshot = payload.snapshot || payload;
    await apiClient.post('/project-governance/snapshots/import', {
        setting_area: snapshot.setting_area || 'governance_setup',
        snapshot,
    });
    showToast('Snapshot uploaded into setup history.', 'success');
    await loadSummary();
}

async function restoreSnapshot(id) {
    if (!confirm(`Restore school setup snapshot #${id}?`)) return;
    await apiClient.post(`/project-governance/snapshots/${id}/restore`, {});
    showToast('Snapshot restored.', 'success');
    await loadSummary();
}

document.addEventListener('click', (event) => {
    const restoreId = event.target.closest('[data-restore]')?.dataset.restore;
    if (restoreId) restoreSnapshot(restoreId);
    const downloadId = event.target.closest('[data-download-snapshot]')?.dataset.downloadSnapshot;
    if (downloadId) downloadSnapshot(downloadId);
    const qualityKey = event.target.closest('[data-quality-key]')?.dataset.qualityKey;
    if (qualityKey) loadQualityDetails(qualityKey);
});

$('refreshBtn').addEventListener('click', () => loadSummary().catch(() => {}));
$('saveFeature').addEventListener('click', saveFeature);
$('saveWidget').addEventListener('click', saveWidget);
$('saveAnnouncement').addEventListener('click', saveAnnouncement);
$('searchBtn').addEventListener('click', globalSearch);
$('permBtn').addEventListener('click', permissionTest);
$('bulkPreview').addEventListener('click', () => bulkStudent(true));
$('bulkUpdate').addEventListener('click', () => bulkStudent(false));
$('snapshotBtn').addEventListener('click', () => snapshotSetup('governance_setup'));
$('snapshotProfileBtn').addEventListener('click', () => snapshotSetup('school_profile'));
$('snapshotUpload').addEventListener('change', (event) => uploadSnapshot(event.target.files?.[0]).finally(() => { event.target.value = ''; }));
$('qualityDownloadBtn').addEventListener('click', downloadQualityDetails);

loadSummary().catch(() => {});
