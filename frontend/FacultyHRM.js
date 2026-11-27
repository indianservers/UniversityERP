import { attachDocuments } from './common/drive-documents.js';
import { apiClient, showToast } from './common/common.js';

const state = {
    meta: {},
    dashboard: {},
    faculty: [],
    attendance: [],
    leaves: [],
    documents: [],
    faceStatus: {},
    faceDevices: [],
    workflow: {},
    hrSetup: { defaults: {}, policies: {}, summary: {} },
    monthlyHRSummary: { summary: {}, rows: [] },
    selectedHRFacultyId: '',
    hrSetupSection: 'salary',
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

function setText(id, value) {
    const node = el(id);
    if (node) node.textContent = value;
}

function statusPill(status) {
    const text = String(status || 'Unmarked');
    return `<span class="faculty-pill ${escapeHtml(text.toLowerCase().replaceAll(' ', '-'))}">${escapeHtml(text)}</span>`;
}

function formatDate(value) {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function money(value) {
    return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function listItem(title, detail, href, icon, tone = '') {
    return `
        <a class="faculty-list-item faculty-attention-item ${tone}" href="${href}">
            <strong><i class="ph ${icon}"></i> ${escapeHtml(title)}</strong>
            <small>${escapeHtml(detail)}</small>
        </a>
    `;
}

function moduleCard({ title, detail, href, icon, stat, note, tone }) {
    return `
        <a class="faculty-card faculty-module-card faculty-hrm-module ${tone || ''}" href="${href}">
            <i class="ph ${icon}"></i>
            <strong>${escapeHtml(title)}</strong>
            <p>${escapeHtml(detail)}</p>
            <div class="faculty-hrm-module-foot"><span>${escapeHtml(stat)}</span><small>${escapeHtml(note)}</small></div>
        </a>
    `;
}

function attendanceCounts() {
    const counts = {};
    state.attendance.forEach((row) => {
        const status = row.attendance_status || 'Unmarked';
        counts[status] = (counts[status] || 0) + 1;
    });
    return counts;
}

function riskScore(kpis) {
    const active = Number(kpis.active_faculty || 0) || 1;
    const pending = Number(kpis.pending_leave || 0);
    const leave = Number(kpis.leave_today || 0);
    const present = Number(kpis.present_today || 0);
    const unmarked = Math.max(0, active - present - leave);
    return Math.min(100, Math.round(((pending * 2 + unmarked + leave) / active) * 35));
}

function renderHero() {
    const kpis = state.dashboard.kpis || {};
    const score = riskScore(kpis);
    setText('faculty-hrm-role', `Signed in as ${state.meta.user?.username || '-'} (${state.meta.user?.role || '-'})`);
    setText('faculty-hrm-year', `Academic Year: ${state.meta.academic_year || '--'}`);
    setText('faculty-hrm-date', new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' }));
    setText('faculty-hrm-headline', `${kpis.active_faculty || 0} active faculty under HRM`);
    setText('faculty-hrm-today-note', `${kpis.present_today || 0} present today, ${kpis.leave_today || 0} on leave/holiday, ${kpis.pending_leave || 0} leave request(s) pending.`);
    el('faculty-risk-meter').style.width = `${score}%`;
    setText('faculty-risk-note', score >= 60 ? 'High follow-up load today.' : score >= 30 ? 'Moderate HR follow-up today.' : 'Faculty HR pulse looks steady.');

    setText('kpi-active-faculty', kpis.active_faculty ?? 0);
    setText('kpi-present-today', kpis.present_today ?? 0);
    setText('kpi-leave-today', kpis.leave_today ?? 0);
    setText('kpi-pending-leave', kpis.pending_leave ?? 0);
    setText('kpi-active-note', `${state.faculty.filter((row) => !row.Active).length} inactive records`);
    setText('kpi-present-note', `${Math.round(((kpis.present_today || 0) / Math.max(1, kpis.active_faculty || 1)) * 100)}% of active faculty`);
    setText('kpi-leave-note', `${Math.round(((kpis.leave_today || 0) / Math.max(1, kpis.active_faculty || 1)) * 100)}% away`);
    setText('kpi-pending-note', Number(kpis.pending_leave || 0) ? 'Approval action needed' : 'No pending approval');
}

function renderModules() {
    const kpis = state.dashboard.kpis || {};
    const holidays = state.dashboard.holidays || [];
    const modules = [
        { title: 'Faculty Management', detail: 'Master records, active/inactive status, contact and employment data.', href: 'FacultyManagement.html', icon: 'ph-identification-card', stat: `${kpis.active_faculty || 0} active`, note: 'Master strength', tone: 'blue' },
        { title: 'Profile 360', detail: 'Single faculty snapshot across attendance, leave, payroll, documents, and performance.', href: 'FacultyHRMProfile360.html', icon: 'ph-user-focus', stat: '360 view', note: 'Read-only profile', tone: 'teal' },
        { title: 'Document Vault', detail: 'Faculty certificates, contracts, IDs, reminders, downloads, and WhatsApp sharing.', href: 'FacultyDocumentVault.html', icon: 'ph-folder-lock', stat: 'Vault', note: 'Certificates', tone: 'amber' },
        { title: 'Faculty Attendance', detail: 'Daily, period-wise, month-wise, face app, biometric and late register.', href: 'FacultyAttendance.html', icon: 'ph-calendar-check', stat: `${kpis.present_today || 0} present`, note: 'Today', tone: 'green' },
        { title: 'Faculty Leaves', detail: 'Applications, approval queue, balances, holidays and leave planning.', href: 'FacultyLeaves.html', icon: 'ph-airplane-tilt', stat: `${kpis.pending_leave || 0} pending`, note: 'Approvals', tone: Number(kpis.pending_leave || 0) ? 'red' : 'green' },
        { title: 'Faculty Payroll', detail: 'Payroll heads, increments, salary slip generation, and salary history.', href: 'FacultyPayroll.html', icon: 'ph-currency-inr', stat: 'Payroll', note: 'Salary desk', tone: 'purple' },
        { title: 'HRM Setup', detail: 'Leave rules, salary components, payroll formulas, and institute HR defaults.', href: 'FacultyHRMSetup.html', icon: 'ph-sliders-horizontal', stat: 'Setup', note: 'Rules', tone: 'blue' },
        { title: 'Holidays', detail: 'Faculty holiday calendar and institutional closure planning.', href: 'FacultyLeaves.html', icon: 'ph-calendar-dots', stat: `${holidays.length} listed`, note: 'Calendar', tone: 'slate' },
        { title: 'Face Sync', detail: 'Android facial attendance sync settings, tokens, and device flow.', href: 'FaceAttendanceSyncSettings.html', icon: 'ph-scan-smiley', stat: 'Android', note: 'Face app', tone: 'teal' },
        { title: 'Full Face Viewer', detail: 'Inspect synced teacher, staff, and student face attendance events.', href: 'FaceAttendanceViewer.html', icon: 'ph-database', stat: 'Logs', note: 'Sync records', tone: 'blue' },
    ];
    el('module-grid').innerHTML = modules.map(moduleCard).join('');
}

function missingFacultyFields(row) {
    const checks = [
        ['Mobile', row.MobileNo],
        ['Email', row.email],
        ['Department', row.department],
        ['Designation', row.Designation],
        ['Employment', row.Employment_Type],
        ['Type', row.Teaching_Nonteaching],
    ];
    return checks.filter(([, value]) => !String(value || '').trim()).map(([label]) => label);
}

function renderDataQuality() {
    const rows = state.faculty.map((row) => ({ row, missing: missingFacultyFields(row) })).filter((item) => item.missing.length);
    const complete = state.faculty.length - rows.length;
    el('data-quality-list').innerHTML = `
        <div class="faculty-list-item"><strong>${complete} complete records</strong><small>${rows.length} faculty records need master-data attention.</small></div>
        ${rows.slice(0, 8).map(({ row, missing }) => `
            <a class="faculty-list-item faculty-attention-item warning" href="FacultyManagement.html">
                <strong>${escapeHtml(row.FullName || row.Facultyid || '-')}</strong>
                <small>${escapeHtml(row.Facultyid || '-')} | Missing: ${escapeHtml(missing.join(', '))}</small>
            </a>
        `).join('') || '<div class="faculty-empty">No missing core master data found.</div>'}
    `;
}

function renderDepartmentAnalytics() {
    const counts = new Map();
    state.faculty.forEach((row) => {
        const key = row.department || 'Not Set';
        counts.set(key, (counts.get(key) || 0) + 1);
    });
    const total = Math.max(1, state.faculty.length);
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const teaching = state.faculty.filter((row) => /teaching/i.test(row.Teaching_Nonteaching || '')).length;
    const nonTeaching = state.faculty.length - teaching;
    el('department-analytics').innerHTML = `
        <div class="faculty-hrm-bar-row"><span>Teaching</span><div><i style="width:${Math.round((teaching / total) * 100)}%"></i></div><strong>${teaching}</strong></div>
        <div class="faculty-hrm-bar-row"><span>Other</span><div><i style="width:${Math.round((nonTeaching / total) * 100)}%"></i></div><strong>${nonTeaching}</strong></div>
        ${rows.map(([label, count]) => `
            <div class="faculty-hrm-bar-row"><span>${escapeHtml(label)}</span><div><i style="width:${Math.round((count / total) * 100)}%"></i></div><strong>${count}</strong></div>
        `).join('')}
    `;
}

function renderFaceSyncHealth() {
    const status = state.faceStatus || {};
    const devices = state.faceDevices || [];
    el('face-sync-health').innerHTML = `
        <div class="faculty-list-item"><strong>${Number(status.records || 0).toLocaleString('en-IN')} face logs</strong><small>Latest attendance sync: ${escapeHtml(status.latest_record || status.latest_attendance || '-')}</small></div>
        <div class="faculty-list-item"><strong>${Number(status.users || 0).toLocaleString('en-IN')} face templates</strong><small>Latest user sync: ${escapeHtml(status.latest_user_sync || '-')}</small></div>
        <div class="faculty-list-item"><strong>${devices.length} Android device(s)</strong><small>${escapeHtml(devices.slice(0, 3).map((device) => device.device_name || device.device_id).join(', ') || 'No devices yet')}</small></div>
        <a class="faculty-list-item faculty-attention-item" href="FaceAttendanceSyncSettings.html"><strong><i class="ph ph-gear-six"></i> Sync Settings</strong><small>Token and Android app endpoint setup.</small></a>
    `;
}

function renderDocumentAlerts() {
    const docs = state.documents || [];
    const alerts = docs.filter((row) => row.is_expired || row.needs_attention);
    el('document-alert-list').innerHTML = alerts.length ? alerts.slice(0, 10).map((row) => `
        <a class="faculty-list-item faculty-attention-item warning" href="FacultyDocumentVault.html">
            <strong>${escapeHtml(row.Title || row.DocumentType || 'Document')} ${row.is_expired ? '(Expired)' : ''}</strong>
            <small>${escapeHtml(row.FacultyName || row.FacultyID || '-')} | ${escapeHtml(row.FileName || '-')} | Expiry: ${escapeHtml(row.ExpiryDate || '-')}</small>
        </a>
    `).join('') : '<div class="faculty-empty">No document expiry or reminder alerts found.</div>';
}

function findDuplicates(field, label) {
    const buckets = new Map();
    state.faculty.forEach((row) => {
        const value = String(row[field] || '').trim().toLowerCase();
        if (!value) return;
        if (!buckets.has(value)) buckets.set(value, []);
        buckets.get(value).push(row);
    });
    return [...buckets.entries()]
        .filter(([, rows]) => rows.length > 1)
        .map(([value, rows]) => ({ label, value, rows }));
}

function renderDuplicateAudit() {
    const duplicates = [
        ...findDuplicates('MobileNo', 'Mobile'),
        ...findDuplicates('email', 'Email'),
        ...findDuplicates('AadhaarNo', 'Aadhaar'),
        ...findDuplicates('PanNo', 'PAN'),
        ...findDuplicates('BiometricEnrollID', 'Biometric ID'),
    ];
    el('duplicate-audit-list').innerHTML = duplicates.length ? duplicates.slice(0, 10).map((item) => `
        <a class="faculty-list-item faculty-attention-item warning" href="FacultyManagement.html">
            <strong>${escapeHtml(item.label)} duplicate: ${escapeHtml(item.value)}</strong>
            <small>${escapeHtml(item.rows.map((row) => row.FullName || row.Facultyid).join(', '))}</small>
        </a>
    `).join('') : '<div class="faculty-empty">No duplicate risk found in loaded faculty fields.</div>';
}

function workflowSummaryText() {
    const summary = state.workflow.summary || {};
    const payroll = state.workflow.payroll || {};
    return [
        'Faculty HRM Workflow Summary',
        `Open tasks: ${summary.open_tasks || 0}`,
        `Urgent tasks: ${summary.urgent_tasks || 0}`,
        `Pending leaves: ${summary.pending_leaves || 0}`,
        `Document alerts: ${summary.document_alerts || 0}`,
        `Salary slips pending (${payroll.salary_month || '-'}): ${summary.salary_slips_pending || 0}`,
    ].join('\n');
}

function workflowCsv() {
    const rows = [
        ['ID', 'Faculty ID', 'Faculty Name', 'Type', 'Title', 'Owner', 'Due Date', 'Priority', 'Status', 'Source', 'Notes'],
        ...(state.workflow.tasks || []).map((task) => [
            task.id,
            task.FacultyID || '',
            task.FacultyName || '',
            task.TaskType || '',
            task.TaskTitle || '',
            task.OwnerName || '',
            task.DueDate || '',
            task.Priority || '',
            task.Status || '',
            task.Source || '',
            task.Notes || '',
        ]),
    ];
    return rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
}

function downloadWorkflowCsv() {
    const blob = new Blob([workflowCsv()], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `faculty-hrm-workflow-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
}

async function copyWorkflowSummary() {
    await navigator.clipboard.writeText(workflowSummaryText());
    showToast('Workflow summary copied.', 'success');
}

function taskCard(task) {
    const done = task.Status === 'Done';
    return `
        <div class="faculty-list-item faculty-workflow-task ${done ? 'done' : ''}">
            <strong>${escapeHtml(task.TaskTitle || '-')}</strong>
            <small>${escapeHtml(task.TaskType || 'General')} | ${escapeHtml(task.FacultyName || task.FacultyID || 'General')} | Due: ${escapeHtml(task.DueDate || '-')}</small>
            <div class="faculty-chip-row">
                <span class="faculty-mini-chip ${task.Priority === 'Urgent' || task.Priority === 'High' ? 'warning' : ''}">${escapeHtml(task.Priority || 'Normal')}</span>
                <span class="faculty-mini-chip ${done ? 'good' : 'muted'}">${escapeHtml(task.Status || 'Open')}</span>
                <span class="faculty-mini-chip muted">${escapeHtml(task.OwnerName || 'Unassigned')}</span>
            </div>
            ${task.Notes ? `<small>${escapeHtml(task.Notes)}</small>` : ''}
            <div class="faculty-inline-actions" style="margin-top:10px;">
                ${done ? '' : `<button class="faculty-button secondary workflow-done-btn" type="button" data-task-id="${escapeHtml(task.id)}"><i class="ph ph-check"></i> Done</button>`}
                <button class="faculty-button secondary workflow-delete-btn" type="button" data-task-id="${escapeHtml(task.id)}"><i class="ph ph-trash"></i> Delete</button>
            </div>
        </div>
    `;
}

function renderWorkflowBoard() {
    const workflow = state.workflow || {};
    const summary = workflow.summary || {};
    const tasks = workflow.tasks || [];
    setText('workflow-open-count', `${summary.open_tasks || 0} open`);
    el('workflow-task-list').innerHTML = tasks.length
        ? tasks.slice(0, 16).map(taskCard).join('')
        : '<div class="faculty-empty">No HR workflow tasks yet.</div>';

    el('workflow-queue-list').innerHTML = (workflow.system_queues || []).map((queue) => `
        <a class="faculty-list-item faculty-attention-item ${queue.tone === 'warning' ? 'warning' : ''}" href="${escapeHtml(queue.href || 'FacultyHRM.html')}">
            <strong>${escapeHtml(queue.queue || '-')}</strong>
            <small>${Number(queue.count || 0).toLocaleString('en-IN')} item(s) need attention.</small>
        </a>
    `).join('') || '<div class="faculty-empty">No system queues available.</div>';

    el('workflow-export-actions').innerHTML = `
        <button class="faculty-button secondary" id="workflow-copy-summary" type="button"><i class="ph ph-copy"></i> Copy Summary</button>
        <button class="faculty-button secondary" id="workflow-download-csv" type="button"><i class="ph ph-download-simple"></i> Download CSV</button>
    `;
    el('workflow-copy-summary').addEventListener('click', copyWorkflowSummary);
    el('workflow-download-csv').addEventListener('click', downloadWorkflowCsv);

    document.querySelectorAll('.workflow-done-btn').forEach((button) => {
        button.addEventListener('click', () => completeWorkflowTask(button.dataset.taskId));
    });
    document.querySelectorAll('.workflow-delete-btn').forEach((button) => {
        button.addEventListener('click', () => deleteWorkflowTask(button.dataset.taskId));
    });
}

function renderLeaveApprovalDesk() {
    const leaves = state.workflow.pending_leaves || [];
    el('workflow-leave-approvals').innerHTML = leaves.length ? leaves.slice(0, 8).map((row) => `
        <div class="faculty-list-item">
            <strong>${escapeHtml(row.FacultyName || row.FacultyID || '-')}</strong>
            <small>${escapeHtml(row.LeaveType || '-')} | ${escapeHtml(row.FromDate || '-')} to ${escapeHtml(row.ToDate || '-')} | ${escapeHtml(row.TotalDays ?? 0)} day(s)</small>
            <small>${escapeHtml(row.Reason || 'No reason recorded')}</small>
            <div class="faculty-inline-actions" style="margin-top:10px;">
                <button class="faculty-button secondary workflow-leave-decision" type="button" data-id="${escapeHtml(row.id)}" data-status="Approved"><i class="ph ph-check"></i> Approve</button>
                <button class="faculty-button warning workflow-leave-decision" type="button" data-id="${escapeHtml(row.id)}" data-status="Rejected"><i class="ph ph-x"></i> Reject</button>
            </div>
        </div>
    `).join('') : '<div class="faculty-empty">No pending faculty leave approvals.</div>';

    document.querySelectorAll('.workflow-leave-decision').forEach((button) => {
        button.addEventListener('click', () => decideLeave(button.dataset.id, button.dataset.status));
    });
}

function renderPayrollReadiness() {
    const payroll = state.workflow.payroll || {};
    const active = Number(payroll.active_faculty || 0);
    const generated = Number(payroll.generated_slips || 0);
    const percent = Math.round((generated / Math.max(1, active)) * 100);
    el('workflow-payroll-readiness').innerHTML = `
        <div class="faculty-list-item">
            <strong>${percent}% salary cycle ready</strong>
            <small>${generated} generated, ${Number(payroll.pending_slips || 0)} pending for ${escapeHtml(payroll.salary_month || '-')}.</small>
            <div class="faculty-progress" style="margin-bottom:0;"><span style="width:${percent}%"></span></div>
        </div>
        ${(payroll.recent_slips || []).slice(0, 5).map((row) => `
            <div class="faculty-list-item">
                <strong>${escapeHtml(row.FacultyID || '-')} | Net ${Number(row.NetPay || 0).toLocaleString('en-IN')}</strong>
                <small>${escapeHtml(row.SalaryMonth || '-')} | Generated ${escapeHtml(row.GeneratedOn || '-')}</small>
            </div>
        `).join('') || '<a class="faculty-list-item faculty-attention-item warning" href="FacultyPayroll.html"><strong>Generate Salary Slips</strong><small>No recent slips found for this cycle.</small></a>'}
    `;
}

function renderSelfServiceReview() {
    const documents = state.workflow.document_alerts || [];
    const summary = state.workflow.summary || {};
    el('workflow-self-service').innerHTML = `
        <a class="faculty-list-item faculty-attention-item ${documents.length ? 'warning' : ''}" href="FacultyDocumentVault.html">
            <strong>Document Review</strong>
            <small>${documents.length} certificate/document reminder(s) need HR review.</small>
        </a>
        <a class="faculty-list-item faculty-attention-item ${summary.open_tasks ? 'warning' : ''}" href="FacultyHRM.html">
            <strong>Faculty Requests</strong>
            <small>${summary.open_tasks || 0} open HR workflow task(s) assigned or pending.</small>
        </a>
        <a class="faculty-list-item faculty-attention-item" href="FacultyManagement.html">
            <strong>Master Updates</strong>
            <small>Use Faculty Management for profile corrections, inactive flow, and onboarding details.</small>
        </a>
    `;
}

function renderWorkflow() {
    renderWorkflowBoard();
    renderLeaveApprovalDesk();
    renderPayrollReadiness();
    renderSelfServiceReview();
}

function renderAttendancePulse() {
    const counts = attendanceCounts();
    const total = Math.max(1, state.attendance.length);
    const rows = Object.entries({
        Present: counts.Present || 0,
        'On Leave': counts['On Leave'] || 0,
        Absent: counts.Absent || 0,
        Unmarked: counts.Unmarked || 0,
    });
    el('attendance-bars').innerHTML = rows.map(([label, count]) => `
        <div class="faculty-hrm-bar-row">
            <span>${escapeHtml(label)}</span>
            <div><i style="width:${Math.round((count / total) * 100)}%"></i></div>
            <strong>${count}</strong>
        </div>
    `).join('');

    el('today-attendance-body').innerHTML = state.attendance.length ? state.attendance.slice(0, 12).map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.FacultyName || row.FacultyID || '-')}</strong><br><small>${escapeHtml(row.FacultyID || '')}</small></td>
            <td>${statusPill(row.attendance_status)}</td>
            <td>${escapeHtml(row.first_punch || '-')}</td>
            <td>${escapeHtml(row.last_punch || '-')}</td>
        </tr>
    `).join('') : '<tr><td colspan="4" class="faculty-empty">No attendance rows found for today.</td></tr>';
}

function renderLeaves() {
    const leaves = state.leaves;
    const pending = leaves.filter((row) => row.Status === 'Pending').length;
    const approved = leaves.filter((row) => row.Status === 'Approved').length;
    const rejected = leaves.filter((row) => row.Status === 'Rejected').length;
    el('leave-summary-strip').innerHTML = `
        <span class="faculty-mini-chip warning">Pending ${pending}</span>
        <span class="faculty-mini-chip good">Approved ${approved}</span>
        <span class="faculty-mini-chip">Rejected ${rejected}</span>
    `;
    el('leave-apps-body').innerHTML = leaves.length ? leaves.slice(0, 8).map((row) => `
        <tr>
            <td>${escapeHtml(row.FacultyName || row.FacultyID || '-')}</td>
            <td>${escapeHtml(row.LeaveType || '-')}</td>
            <td>${escapeHtml(row.FromDate || '-')}<br><small>${escapeHtml(row.ToDate || '-')}</small></td>
            <td>${statusPill(row.Status)}</td>
        </tr>
    `).join('') : '<tr><td colspan="4" class="faculty-empty">No recent leave applications.</td></tr>';
}

function renderFinder() {
    const query = (el('hrm-search').value || '').trim().toLowerCase();
    const department = el('hrm-department-filter').value;
    const status = el('hrm-status-filter').value;
    const statusMap = new Map(state.attendance.map((row) => [String(row.FacultyID || ''), row.attendance_status || 'Unmarked']));
    const rows = state.faculty.filter((row) => {
        const hay = `${row.Facultyid || ''} ${row.FullName || ''} ${row.department || ''} ${row.Designation || ''}`.toLowerCase();
        const matchesSearch = !query || hay.includes(query);
        const matchesDepartment = !department || row.department === department;
        const matchesStatus = !status || (statusMap.get(String(row.Facultyid || '')) || 'Unmarked') === status;
        return matchesSearch && matchesDepartment && matchesStatus;
    }).slice(0, 18);
    el('faculty-finder-count').textContent = `${rows.length} shown`;
    el('faculty-finder-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td>${escapeHtml(row.Facultyid || '-')}</td>
            <td><strong>${escapeHtml(row.FullName || '-')}</strong><br><small>${escapeHtml(row.Designation || '-')}</small></td>
            <td>${escapeHtml(row.department || '-')}</td>
            <td>
                <div class="faculty-inline-actions">
                    <a class="faculty-button secondary" href="FacultyHRMProfile360.html?faculty_id=${encodeURIComponent(row.Facultyid || '')}">360</a>
                    <a class="faculty-button secondary" href="FacultyManagement.html">Edit</a>
                </div>
            </td>
        </tr>
    `).join('') : '<tr><td colspan="4" class="faculty-empty">No faculty match the filters.</td></tr>';
}

function renderAttention() {
    const kpis = state.dashboard.kpis || {};
    const unmarked = Math.max(0, Number(kpis.active_faculty || 0) - Number(kpis.present_today || 0) - Number(kpis.leave_today || 0));
    const items = [
        listItem('Close Today Attendance', `${unmarked} faculty still unmarked or not present in today snapshot.`, 'FacultyAttendance.html', 'ph-calendar-check', unmarked ? 'warning' : ''),
        listItem('Review Pending Leaves', `${kpis.pending_leave || 0} leave request(s) waiting for decision.`, 'FacultyLeaves.html', 'ph-airplane-tilt', Number(kpis.pending_leave || 0) ? 'warning' : ''),
        listItem('Check Document Vault', 'Review certificates, expiring documents, and institute references.', 'FacultyDocumentVault.html', 'ph-folder-lock'),
        listItem('Generate Salary Slips', 'Open payroll desk for salary slip and adjustment work.', 'FacultyPayroll.html', 'ph-currency-inr'),
        listItem('Audit Faculty Master', 'Search missing contact, department, designation, bank, and ID details.', 'FacultyManagement.html', 'ph-identification-card'),
    ];
    el('hr-attention-list').innerHTML = items.join('');
}

function renderHolidays() {
    const holidays = state.dashboard.holidays || [];
    el('holiday-list').innerHTML = holidays.length ? holidays.slice(0, 8).map((row) => `
        <div class="faculty-list-item">
            <strong>${escapeHtml(row.Title || '-')}</strong>
            <small>${escapeHtml(formatDate(row.HolidayDate))} | ${escapeHtml(row.HolidayType || '-')} | ${escapeHtml(row.AppliesTo || '-')}</small>
            <small>${escapeHtml(row.Remarks || 'No remarks')}</small>
        </div>
    `).join('') : '<div class="faculty-empty">No upcoming faculty holidays configured.</div>';
}

function renderQuickActions() {
    const actions = [
        ['New Faculty', 'FacultyManagement.html?mode=new', 'ph-plus-circle'],
        ['Upload Certificate', 'FacultyDocumentVault.html', 'ph-upload-simple'],
        ['HRM Setup', 'FacultyHRMSetup.html', 'ph-sliders-horizontal'],
        ['Mark Attendance', 'FacultyAttendance.html', 'ph-calendar-check'],
        ['Add Leave', 'FacultyLeaves.html', 'ph-paper-plane-tilt'],
        ['Generate Slip', 'FacultyPayroll.html', 'ph-receipt'],
        ['Face Settings', 'FaceAttendanceSyncSettings.html', 'ph-gear-six'],
    ];
    el('quick-actions').innerHTML = actions.map(([label, href, icon]) => `
        <a class="faculty-button secondary" href="${href}"><i class="ph ${icon}"></i> ${label}</a>
    `).join('');
}

function renderDepartments() {
    const departments = [...new Set(state.faculty.map((row) => row.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    el('hrm-department-filter').innerHTML = `<option value="">All Departments</option>${departments.map((department) => `<option value="${escapeHtml(department)}">${escapeHtml(department)}</option>`).join('')}`;
}

function currentHRDefaults() {
    return {
        use_default: true,
        effective_from: '',
        basic_pay: 0,
        hra: 0,
        ta: 0,
        da: 0,
        other_allowance: 0,
        lop_per_day: 0,
        extra_hour_rate: 0,
        replacement_class_rate: 0,
        cl_total: 12,
        sl_total: 12,
        el_total: 15,
        special_leave_total: 0,
        leave_carry_forward: false,
        opening_leave_balance: 0,
        shift_start: '09:00',
        shift_end: '16:00',
        grace_minutes: 15,
        late_allowed_per_month: 3,
        full_day_hours: 7.5,
        half_day_hours: 4,
        missing_punch_rule: 'Needs Review',
        late_deduction_rule: 'Warn after limit',
        remarks: '',
        ...(state.hrSetup.defaults || {}),
    };
}

function getSelectedHRPolicy() {
    const defaults = currentHRDefaults();
    const saved = state.hrSetup.policies?.[state.selectedHRFacultyId] || {};
    return { ...defaults, ...saved };
}

function setValue(id, value) {
    const node = el(id);
    if (node) node.value = value ?? '';
}

function setHRForm(policy) {
    setValue('hr-setup-mode', policy.use_default ? 'default' : 'custom');
    setValue('hr-effective-from', policy.effective_from || '');
    setValue('hr-basic-pay', policy.basic_pay);
    setValue('hr-hra', policy.hra);
    setValue('hr-ta', policy.ta);
    setValue('hr-da', policy.da);
    setValue('hr-other-allowance', policy.other_allowance);
    setValue('hr-lop-per-day', policy.lop_per_day);
    setValue('hr-extra-hour-rate', policy.extra_hour_rate);
    setValue('hr-replacement-class-rate', policy.replacement_class_rate);
    setValue('hr-cl-total', policy.cl_total);
    setValue('hr-sl-total', policy.sl_total);
    setValue('hr-el-total', policy.el_total);
    setValue('hr-special-leave-total', policy.special_leave_total);
    setValue('hr-opening-leave-balance', policy.opening_leave_balance);
    setValue('hr-leave-carry-forward', String(Boolean(policy.leave_carry_forward)));
    setValue('hr-shift-start', policy.shift_start || '09:00');
    setValue('hr-shift-end', policy.shift_end || '16:00');
    setValue('hr-grace-minutes', policy.grace_minutes);
    setValue('hr-late-allowed', policy.late_allowed_per_month);
    setValue('hr-full-day-hours', policy.full_day_hours);
    setValue('hr-half-day-hours', policy.half_day_hours);
    setValue('hr-missing-punch-rule', policy.missing_punch_rule || 'Needs Review');
    setValue('hr-late-deduction-rule', policy.late_deduction_rule || 'Warn after limit');
    setValue('hr-policy-remarks', policy.remarks || '');
}

function collectHRForm() {
    return {
        use_default: el('hr-setup-mode').value === 'default',
        effective_from: el('hr-effective-from').value || null,
        basic_pay: toNumber(el('hr-basic-pay').value),
        hra: toNumber(el('hr-hra').value),
        ta: toNumber(el('hr-ta').value),
        da: toNumber(el('hr-da').value),
        other_allowance: toNumber(el('hr-other-allowance').value),
        lop_per_day: toNumber(el('hr-lop-per-day').value),
        extra_hour_rate: toNumber(el('hr-extra-hour-rate').value),
        replacement_class_rate: toNumber(el('hr-replacement-class-rate').value),
        cl_total: toNumber(el('hr-cl-total').value),
        sl_total: toNumber(el('hr-sl-total').value),
        el_total: toNumber(el('hr-el-total').value),
        special_leave_total: toNumber(el('hr-special-leave-total').value),
        leave_carry_forward: el('hr-leave-carry-forward').value === 'true',
        opening_leave_balance: toNumber(el('hr-opening-leave-balance').value),
        shift_start: el('hr-shift-start').value || '09:00',
        shift_end: el('hr-shift-end').value || '16:00',
        grace_minutes: Math.round(toNumber(el('hr-grace-minutes').value)),
        late_allowed_per_month: Math.round(toNumber(el('hr-late-allowed').value)),
        full_day_hours: toNumber(el('hr-full-day-hours').value),
        half_day_hours: toNumber(el('hr-half-day-hours').value),
        missing_punch_rule: el('hr-missing-punch-rule').value || 'Needs Review',
        late_deduction_rule: el('hr-late-deduction-rule').value || 'Warn after limit',
        remarks: el('hr-policy-remarks').value.trim() || null,
    };
}

function renderHRPreview(policyInput) {
    const policy = policyInput && !policyInput.target ? policyInput : collectHRForm();
    const gross = policy.basic_pay + policy.hra + policy.ta + policy.da + policy.other_allowance;
    const lop = policy.lop_per_day || Math.round((gross / 30) * 100) / 100;
    const totalLeaves = policy.cl_total + policy.sl_total + policy.el_total + policy.special_leave_total + policy.opening_leave_balance;
    const modeText = policy.use_default ? 'Using institute default' : 'Custom for selected faculty';
    setText('hr-setup-mode-pill', policy.use_default ? 'Using Default' : 'Custom Policy');
    el('hr-setup-summary').innerHTML = `
        <div class="faculty-mini-card"><strong>${escapeHtml(modeText)}</strong><small>Policy mode</small></div>
        <div class="faculty-mini-card"><strong>Rs. ${money(gross)}</strong><small>Monthly gross setup</small></div>
        <div class="faculty-mini-card"><strong>${escapeHtml(totalLeaves)} day(s)</strong><small>Total leave bucket</small></div>
        <div class="faculty-mini-card"><strong>${escapeHtml(policy.late_allowed_per_month)}</strong><small>Late allowed per month</small></div>
    `;
    el('hr-preview-grid').innerHTML = `
        <div class="faculty-mini-card"><strong>Rs. ${money(gross)}</strong><small>Basic + HRA + TA + DA + other</small></div>
        <div class="faculty-mini-card"><strong>Rs. ${money(lop)}</strong><small>Loss of pay per day</small></div>
        <div class="faculty-mini-card"><strong>Rs. ${money(policy.extra_hour_rate)}</strong><small>Extra hour rate</small></div>
        <div class="faculty-mini-card"><strong>Rs. ${money(policy.replacement_class_rate)}</strong><small>Replacement class rate</small></div>
    `;
    el('hr-preview-notes').innerHTML = `
        <div class="faculty-list-item"><strong>Leave rule</strong><small>CL ${escapeHtml(policy.cl_total)}, SL ${escapeHtml(policy.sl_total)}, EL ${escapeHtml(policy.el_total)}, Special ${escapeHtml(policy.special_leave_total)}. Carry forward: ${policy.leave_carry_forward ? 'Yes' : 'No'}.</small></div>
        <div class="faculty-list-item"><strong>Attendance rule</strong><small>${escapeHtml(policy.shift_start)} to ${escapeHtml(policy.shift_end)}, ${escapeHtml(policy.grace_minutes)} minute grace, full day after ${escapeHtml(policy.full_day_hours)} hours, half day after ${escapeHtml(policy.half_day_hours)} hours.</small></div>
        <div class="faculty-list-item"><strong>Late and missing punch</strong><small>${escapeHtml(policy.late_deduction_rule)}. Missing punch: ${escapeHtml(policy.missing_punch_rule)}.</small></div>
    `;
    document.querySelectorAll('.faculty-hr-setup-section').forEach((section) => section.classList.toggle('disabled', policy.use_default && section.dataset.hrSection !== 'preview'));
}

function renderHRSetup() {
    const facultyRows = state.hrSetup.faculty?.length ? state.hrSetup.faculty : state.faculty;
    if (!state.selectedHRFacultyId && facultyRows.length) {
        state.selectedHRFacultyId = facultyRows[0].Facultyid || '';
    }
    el('hr-setup-faculty').innerHTML = facultyRows.map((row) => (
        `<option value="${escapeHtml(row.Facultyid || '')}">${escapeHtml(row.FullName || row.Facultyid || '-')} (${escapeHtml(row.Facultyid || '-')})</option>`
    )).join('');
    el('hr-setup-faculty').value = state.selectedHRFacultyId;
    setHRForm(getSelectedHRPolicy());
    switchHRSetupSection(state.hrSetupSection || 'salary');
    renderHRPreview(getSelectedHRPolicy());
}

function switchHRSetupSection(sectionName) {
    state.hrSetupSection = sectionName;
    document.querySelectorAll('.hr-setup-tab').forEach((button) => button.classList.toggle('active', button.dataset.section === sectionName));
    document.querySelectorAll('.faculty-hr-setup-section').forEach((section) => section.classList.toggle('active', section.dataset.hrSection === sectionName));
}

function monthValue() {
    return new Date().toISOString().slice(0, 7);
}

function validateHRPolicy(policy) {
    if (!state.selectedHRFacultyId) return 'Select a faculty first.';
    if (policy.half_day_hours > policy.full_day_hours) return 'Half day hours cannot be more than full day hours.';
    if (!policy.shift_start || !policy.shift_end) return 'Enter start time and end time.';
    return '';
}

async function saveHRSetup() {
    const payload = collectHRForm();
    const error = validateHRPolicy(payload);
    if (error) {
        showToast(error, 'error');
        return;
    }
    const result = await apiClient.put(`/faculty-hrm/hr-setup/${encodeURIComponent(state.selectedHRFacultyId)}`, payload);
    state.hrSetup.policies = {
        ...(state.hrSetup.policies || {}),
        [state.selectedHRFacultyId]: result.policy || payload,
    };
    showToast('Faculty HR setup saved.', 'success');
    renderHRSetup();
}

function renderMonthlyHRSummaryControls() {
    if (!el('hr-summary-month').value) el('hr-summary-month').value = monthValue();
    const facultyRows = state.hrSetup.faculty?.length ? state.hrSetup.faculty : state.faculty;
    el('hr-summary-faculty').innerHTML = `<option value="">All Faculty</option>${facultyRows.map((row) => (
        `<option value="${escapeHtml(row.Facultyid || '')}">${escapeHtml(row.FullName || row.Facultyid || '-')} (${escapeHtml(row.Facultyid || '-')})</option>`
    )).join('')}`;
}

function leaveText(leaves) {
    const entries = Object.entries(leaves || {}).filter(([, value]) => Number(value || 0) > 0);
    return entries.length ? entries.map(([type, days]) => `${type}: ${days}`).join(', ') : '-';
}

function issueText(row) {
    return (row.issues || []).length ? row.issues.join(', ') : 'Clear';
}

function renderMonthlyHRSummary() {
    const data = state.monthlyHRSummary || { summary: {}, rows: [] };
    const summary = data.summary || {};
    const showIssues = el('hr-summary-view')?.value === 'issues';
    const rows = (data.rows || []).filter((row) => !showIssues || (row.issues || []).length);
    el('hr-summary-kpis').innerHTML = `
        <div class="faculty-mini-card"><strong>${escapeHtml(summary.faculty || 0)}</strong><small>Faculty reviewed</small></div>
        <div class="faculty-mini-card"><strong>${escapeHtml(summary.lop_days || 0)}</strong><small>Estimated LOP days</small></div>
        <div class="faculty-mini-card"><strong>${escapeHtml(summary.late_beyond_allowed || 0)}</strong><small>Late beyond allowed</small></div>
        <div class="faculty-mini-card"><strong>Rs. ${money(summary.estimated_deduction || 0)}</strong><small>Estimated deduction</small></div>
    `;
    const issueRows = (data.rows || []).filter((row) => (row.issues || []).length).slice(0, 8);
    el('hr-summary-issues').innerHTML = issueRows.length ? issueRows.map((row) => `
        <div class="faculty-list-item faculty-attention-item warning">
            <strong>${escapeHtml(row.faculty_name || row.faculty_id)}</strong>
            <small>${escapeHtml(issueText(row))}</small>
        </div>
    `).join('') : '<div class="faculty-empty">No HR issues found for this month.</div>';
    el('hr-summary-guidance').innerHTML = `
        <div class="faculty-list-item"><strong>Review before payroll</strong><small>Approve missing punches, confirm LOP, and check late deductions before generating salary.</small></div>
        <div class="faculty-list-item"><strong>Leave balance check</strong><small>Leaves beyond CL, SL, EL, or Special Leave setup are shown as LOP risk.</small></div>
        <div class="faculty-list-item"><strong>Policy source</strong><small>Custom faculty policy overrides institute default when calculating monthly impact.</small></div>
    `;
    el('hr-summary-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.faculty_name || '-')}</strong><br><small>${escapeHtml(row.faculty_id || '-')} | ${escapeHtml(row.department || '-')}</small></td>
            <td>${escapeHtml(row.policy_mode || 'Default')}<br><small>Gross Rs. ${money(row.gross_pay || 0)}</small></td>
            <td>${escapeHtml(row.present_days || 0)} / ${escapeHtml(row.working_days || 0)}<br><small>Absent ${escapeHtml(row.absent_days || 0)}</small></td>
            <td>${escapeHtml(leaveText(row.monthly_leaves))}</td>
            <td>${escapeHtml(row.late_count || 0)}<br><small>Allowed ${escapeHtml(row.late_allowed || 0)}, Extra ${escapeHtml(row.late_beyond_allowed || 0)}</small></td>
            <td>${escapeHtml(row.missing_punches || 0)}</td>
            <td>${escapeHtml(row.lop_days || 0)}<br><small>Rs. ${money(row.lop_per_day || 0)} / day</small></td>
            <td><strong>Rs. ${money(row.estimated_deduction || 0)}</strong></td>
            <td>${(row.issues || []).length ? `<span class="faculty-mini-chip warning">${escapeHtml(issueText(row))}</span>` : '<span class="faculty-mini-chip good">Clear</span>'}</td>
        </tr>
    `).join('') : '<tr><td colspan="9" class="faculty-empty">No monthly HR summary rows found.</td></tr>';
}

async function loadMonthlyHRSummary() {
    const month = el('hr-summary-month').value || monthValue();
    const facultyId = el('hr-summary-faculty').value;
    const params = new URLSearchParams({ month });
    if (facultyId) params.set('faculty_id', facultyId);
    state.monthlyHRSummary = await apiClient.get(`/faculty-hrm/hr-summary/monthly?${params.toString()}`);
    renderMonthlyHRSummary();
}

function renderWorkflowControls() {
    const workflow = state.workflow || {};
    el('workflow-task-faculty').innerHTML = `<option value="">General Task</option>${state.faculty.map((row) => (
        `<option value="${escapeHtml(row.Facultyid || '')}">${escapeHtml(row.FullName || row.Facultyid || '-')} (${escapeHtml(row.Facultyid || '-')})</option>`
    )).join('')}`;
    el('workflow-task-type').innerHTML = (workflow.task_types || ['General']).map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('');
    el('workflow-task-priority').innerHTML = (workflow.priorities || ['Normal']).map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('');
    el('workflow-task-priority').value = 'Normal';
}

async function loadWorkflowBoard() {
    state.workflow = await apiClient.get('/faculty-hrm/workflow/board').catch(() => ({
        tasks: [],
        pending_leaves: [],
        document_alerts: [],
        payroll: {},
        system_queues: [],
        summary: {},
        task_types: ['General'],
        priorities: ['Normal'],
    }));
    renderWorkflowControls();
    renderWorkflow();
}

async function submitWorkflowTask(event) {
    event.preventDefault();
    const payload = {
        faculty_id: el('workflow-task-faculty').value || null,
        task_type: el('workflow-task-type').value || 'General',
        task_title: el('workflow-task-title').value.trim(),
        owner_name: el('workflow-task-owner').value.trim() || null,
        due_date: el('workflow-task-due').value || null,
        priority: el('workflow-task-priority').value || 'Normal',
        status: 'Open',
        source: 'Manual',
        notes: el('workflow-task-notes').value.trim() || null,
    };
    if (!payload.task_title) {
        showToast('Enter a task title.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/workflow/tasks', payload);
    el('workflow-task-form').reset();
    showToast('Faculty HR task added.', 'success');
    await loadWorkflowBoard();
}

async function completeWorkflowTask(taskId) {
    const task = (state.workflow.tasks || []).find((item) => String(item.id) === String(taskId));
    if (!task) return;
    await apiClient.put(`/faculty-hrm/workflow/tasks/${encodeURIComponent(taskId)}`, {
        faculty_id: task.FacultyID || null,
        task_type: task.TaskType || 'General',
        task_title: task.TaskTitle || 'HR Task',
        owner_name: task.OwnerName || null,
        due_date: task.DueDate || null,
        priority: task.Priority || 'Normal',
        status: 'Done',
        source: task.Source || 'Manual',
        notes: task.Notes || null,
    });
    showToast('Task marked done.', 'success');
    await loadWorkflowBoard();
}

async function deleteWorkflowTask(taskId) {
    await apiClient.delete(`/faculty-hrm/workflow/tasks/${encodeURIComponent(taskId)}`);
    showToast('Task deleted.', 'success');
    await loadWorkflowBoard();
}

async function decideLeave(applicationId, status) {
    const detail=await apiClient.get(`/faculty-hrm/leaves/applications/${encodeURIComponent(applicationId)}/history`);
    if(!detail.can_decide&&status!=='Cancelled')throw new Error('This request is outside your current approval scope.');
    await apiClient.put(`/faculty-hrm/leaves/applications/${encodeURIComponent(applicationId)}`, {
        status,
        approver_note: `Decision from Faculty HRM workflow board: ${status}`,
        expected_revision:detail.application.Revision??0,
    });
    showToast(`Leave ${status.toLowerCase()}.`, 'success');
    const [dashboard] = await Promise.all([
        apiClient.get('/faculty-hrm/dashboard').catch(() => state.dashboard),
        loadWorkflowBoard(),
    ]);
    state.dashboard = dashboard || state.dashboard;
    state.leaves = state.dashboard.recent_leave_applications || [];
    renderHero();
    renderLeaves();
    renderAttention();
}

function switchMainHRMTab(tabName) {
    const target = tabName || 'overview';
    document.querySelectorAll('[data-hrm-tab]').forEach((button) => {
        const active = button.dataset.hrmTab === target;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-hrm-panel]').forEach((panel) => {
        const active = panel.dataset.hrmPanel === target;
        panel.classList.toggle('active', active);
        panel.hidden = !active;
    });
}

function bindEvents() {
    ['hrm-search', 'hrm-department-filter', 'hrm-status-filter'].forEach((id) => {
        el(id).addEventListener('input', () => {
            renderFinder();
            if (id === 'hrm-search' && el(id).value.trim()) switchMainHRMTab('finder');
        });
    });
    el('hrm-clear-btn').addEventListener('click', () => {
        el('hrm-search').value = '';
        el('hrm-department-filter').value = '';
        el('hrm-status-filter').value = '';
        renderFinder();
    });
    document.querySelectorAll('[data-hrm-tab]').forEach((button) => {
        button.addEventListener('click', () => switchMainHRMTab(button.dataset.hrmTab));
    });
    el('workflow-task-form').addEventListener('submit', submitWorkflowTask);
    el('workflow-refresh-btn').addEventListener('click', loadWorkflowBoard);
    el('hr-setup-faculty').addEventListener('change', () => {
        state.selectedHRFacultyId = el('hr-setup-faculty').value;
        setHRForm(getSelectedHRPolicy());
        renderHRPreview(getSelectedHRPolicy());
    });
    el('hr-setup-mode').addEventListener('change', () => {
        if (el('hr-setup-mode').value === 'default') {
            setHRForm(currentHRDefaults());
        }
        renderHRPreview();
    });
    el('hr-setup-reset-btn').addEventListener('click', () => {
        setHRForm(currentHRDefaults());
        renderHRPreview(currentHRDefaults());
        showToast('HR setup reset to institute defaults. Save to apply.', 'success');
    });
    el('hr-setup-save-btn').addEventListener('click', saveHRSetup);
    el('hr-summary-refresh-btn').addEventListener('click', loadMonthlyHRSummary);
    el('hr-summary-month').addEventListener('change', loadMonthlyHRSummary);
    el('hr-summary-faculty').addEventListener('change', loadMonthlyHRSummary);
    el('hr-summary-view').addEventListener('change', renderMonthlyHRSummary);
    document.querySelectorAll('.hr-setup-tab').forEach((button) => {
        button.addEventListener('click', () => switchHRSetupSection(button.dataset.section));
    });
    document.querySelectorAll('.hr-policy-input').forEach((input) => {
        input.addEventListener('input', renderHRPreview);
        input.addEventListener('change', renderHRPreview);
    });
}

function renderAll() {
    renderHero();
    renderModules();
    renderDataQuality();
    renderDepartmentAnalytics();
    renderFaceSyncHealth();
    renderDocumentAlerts();
    renderDuplicateAudit();
    renderWorkflowControls();
    renderWorkflow();
    renderAttendancePulse();
    renderLeaves();
    renderDepartments();
    renderHRSetup();
    renderMonthlyHRSummaryControls();
    renderMonthlyHRSummary();
    renderFinder();
    renderAttention();
    renderHolidays();
    renderQuickActions();
}

async function init() {
    try {
        const currentMonth = monthValue();
        const [meta, dashboard, docsResult, faceStatusResult, faceDevicesResult, workflowResult, hrSetupResult, monthlySummaryResult] = await Promise.all([
            apiClient.get('/faculty-hrm/meta'),
            apiClient.get('/faculty-hrm/dashboard'),
            apiClient.get('/faculty-hrm/documents').catch(() => ({ documents: [] })),
            apiClient.get('/face-attendance/status').catch(() => ({})),
            apiClient.get('/face-attendance/devices').catch(() => ({ devices: [] })),
            apiClient.get('/faculty-hrm/workflow/board').catch(() => ({})),
            apiClient.get('/faculty-hrm/hr-setup').catch(() => ({ defaults: {}, policies: {}, summary: {}, faculty: [] })),
            apiClient.get(`/faculty-hrm/hr-summary/monthly?month=${encodeURIComponent(currentMonth)}`).catch(() => ({ summary: {}, rows: [] })),
        ]);
        state.meta = meta || {};
        state.dashboard = dashboard || {};
        state.faculty = dashboard.faculty || [];
        state.attendance = dashboard.today_attendance || [];
        state.leaves = dashboard.recent_leave_applications || [];
        state.documents = docsResult.documents || [];
        state.faceStatus = faceStatusResult || {};
        state.faceDevices = faceDevicesResult.devices || [];
        state.workflow = workflowResult || {};
        state.hrSetup = hrSetupResult || { defaults: {}, policies: {}, summary: {}, faculty: [] };
        state.monthlyHRSummary = monthlySummaryResult || { summary: {}, rows: [] };
        bindEvents();
        renderAll();
    } catch (error) {
        showToast(error.message || 'Failed to load Faculty HRM dashboard.', 'error');
        setText('faculty-hrm-today-note', 'Unable to load HR pulse.');
        el('module-grid').innerHTML = '<div class="faculty-empty">Unable to load module status.</div>';
        el('hr-attention-list').innerHTML = '<div class="faculty-empty">Unable to load HR attention queue.</div>';
        el('holiday-list').innerHTML = '<div class="faculty-empty">Unable to load holidays.</div>';
    }
}

await init();

attachDocuments({context:()=>({record_type:'staff',record_id:state.selectedHRFacultyId||''}),categories:['employment','qualification','staff_other'],title:'Selected staff documents · Drive'});
