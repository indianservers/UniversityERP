import { attachDocuments } from './common/drive-documents.js';
import { apiClient, showToast } from './common/common.js';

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
    document.getElementById(id).textContent = value ?? '0';
}

function pill(value) {
    const text = String(value || '-');
    return `<span class="faculty-pill ${escapeHtml(text.toLowerCase().replaceAll(' ', '-'))}">${escapeHtml(text)}</span>`;
}

function listRow(label, value) {
    return `<div class="faculty-list-item"><strong>${escapeHtml(label)}</strong><small>${escapeHtml(value || '-')}</small></div>`;
}

function money(value) {
    return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function formatDate(value) {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

async function loadMeta() {
    const meta = await apiClient.get('/faculty-hrm/meta');
    const options = (meta.faculty || []).map((row) => `<option value="${escapeHtml(row.Facultyid)}">${escapeHtml(row.FullName || row.Facultyid)} (${escapeHtml(row.Facultyid)})</option>`).join('');
    document.getElementById('p360-faculty').innerHTML = `<option value="">Select Faculty</option>${options}`;
    const requestedFaculty = new URLSearchParams(window.location.search).get('faculty_id');
    if (requestedFaculty) {
        document.getElementById('p360-faculty').value = requestedFaculty;
    }
    return requestedFaculty;
}

function timelineEvent(date, type, title, detail, icon) {
    return { date: date || '', type, title, detail, icon };
}

function renderTimeline(data) {
    const attendanceRows = data.attendance?.recent_rows || [];
    const leaveRows = data.leave_applications || [];
    const documents = data.documents || [];
    const performanceRows = data.performance?.rows || [];
    const payrollTotals = data.payroll?.totals || {};

    const events = [
        ...attendanceRows.map((row) => timelineEvent(
            row.OnDate,
            'Attendance',
            `Attendance ${row.Leave || 'Marked'}`,
            `Date ${row.OnDate || '-'} from faculty attendance register.`,
            'ph-calendar-check',
        )),
        ...leaveRows.map((row) => timelineEvent(
            row.AppliedOn || row.FromDate,
            'Leave',
            `${row.LeaveType || 'Leave'} ${row.Status || ''}`.trim(),
            `${row.FromDate || '-'} to ${row.ToDate || '-'} | ${row.TotalDays ?? 0} day(s)`,
            'ph-airplane-tilt',
        )),
        ...documents.map((row) => timelineEvent(
            row.UploadedOn || row.ExpiryDate,
            'Document',
            row.Title || row.DocumentType || 'Faculty Document',
            `${row.FileName || '-'} | Expiry: ${row.ExpiryDate || '-'}`,
            'ph-folder-lock',
        )),
        ...performanceRows.map((row) => timelineEvent(
            row.CreatedOn || row.UpdatedOn,
            'Performance',
            row.Exam || 'Performance Record',
            `${row.Course || '-'} ${row.Section || ''} | ${row.SubjectTitle || '-'}`.trim(),
            'ph-chart-line-up',
        )),
    ];

    if (Number(payrollTotals.additions || 0) || Number(payrollTotals.deductions || 0) || Number(payrollTotals.increments || 0)) {
        events.push(timelineEvent(
            '',
            'Payroll',
            'Payroll Snapshot Available',
            `Additions ${money(payrollTotals.additions)} | Deductions ${money(payrollTotals.deductions)} | Net ${money(payrollTotals.net_adjustment)}`,
            'ph-currency-inr',
        ));
    }

    events.sort((a, b) => {
        const aTime = a.date ? new Date(a.date).getTime() : 0;
        const bTime = b.date ? new Date(b.date).getTime() : 0;
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
    });

    document.getElementById('p360-timeline').innerHTML = events.length ? events.slice(0, 20).map((event) => `
        <div class="faculty-timeline-item">
            <div class="faculty-timeline-date">${escapeHtml(formatDate(event.date))}</div>
            <div class="faculty-timeline-body">
                <strong><i class="ph ${escapeHtml(event.icon)}"></i> ${escapeHtml(event.title)}</strong>
                <small>${escapeHtml(event.type)} | ${escapeHtml(event.detail)}</small>
            </div>
        </div>
    `).join('') : '<div class="faculty-empty">No timeline events found for this faculty.</div>';
}

function renderProfile(data) {
    const profile = data.profile || {};
    const attendance = data.attendance || {};
    const leaveBalance = data.leave_balance || {};
    const payroll = data.payroll || {};
    const documents = data.documents || [];

    setText('p360-attendance-percent', `${attendance.attendance_percentage ?? 0}%`);
    setText('p360-present-days', attendance.present_days ?? 0);
    setText('p360-leave-balance', Number(leaveBalance.casual_balance || 0) + Number(leaveBalance.sick_balance || 0) + Number(leaveBalance.earned_balance || 0));
    setText('p360-documents-count', documents.length);

    document.getElementById('p360-profile-list').innerHTML = [
        listRow('Faculty ID', profile.faculty_id),
        listRow('Name', [profile.first_name, profile.last_name].filter(Boolean).join(' ')),
        listRow('Department', profile.department),
        listRow('Designation', profile.designation),
        listRow('Teaching Type', profile.teaching_nonteaching),
        listRow('Employment Type', profile.employment_type),
        listRow('Mobile', profile.mobile_no),
        listRow('Email', profile.email),
    ].join('');

    const subjects = (data.subjects || []).join(', ') || '-';
    const classRoles = (data.class_teacher_roles || []).map((row) => `${row.course || '-'} ${row.section || ''}`.trim()).join(', ') || '-';
    const timetable = (data.timetable_rows || []).slice(0, 6).map((row) => (
        `${escapeHtml(row.course || '-')} ${escapeHtml(row.section || '')} | ${escapeHtml(row.subject || '-')} | ${escapeHtml(row.semester || '-')}`
    )).join('<br>') || '-';
    document.getElementById('p360-role-list').innerHTML = [
        listRow('Subjects', subjects),
        listRow('Class Teacher Roles', classRoles),
        `<div class="faculty-list-item"><strong>Timetable</strong><small>${timetable}</small></div>`,
    ].join('');

    document.getElementById('p360-attendance-body').innerHTML = (attendance.recent_rows || []).length
        ? attendance.recent_rows.map((row) => `<tr><td>${escapeHtml(row.OnDate || '-')}</td><td>${pill(row.Leave)}</td></tr>`).join('')
        : '<tr><td colspan="2" class="faculty-empty">No attendance rows found for this month.</td></tr>';

    document.getElementById('p360-leave-body').innerHTML = (data.leave_applications || []).length
        ? data.leave_applications.map((row) => `
            <tr>
                <td>${escapeHtml(row.LeaveType || '-')}</td>
                <td>${escapeHtml(row.FromDate || '-')}<br><small>${escapeHtml(row.ToDate || '-')}</small></td>
                <td>${escapeHtml(row.TotalDays ?? 0)}</td>
                <td>${pill(row.Status)}</td>
            </tr>
        `).join('')
        : '<tr><td colspan="4" class="faculty-empty">No leave applications found.</td></tr>';

    document.getElementById('p360-payroll-list').innerHTML = [
        listRow('Additions', money(payroll.totals?.additions)),
        listRow('Deductions', money(payroll.totals?.deductions)),
        listRow('Increments', money(payroll.totals?.increments)),
        listRow('Net Adjustment', money(payroll.totals?.net_adjustment)),
        listRow('Paid Leave Days', payroll.leave_payroll?.paid_leave_days),
        listRow('LOP Days', payroll.leave_payroll?.lop_days),
    ].join('');

    const attentionDocs = documents.filter((row) => row.is_expired || row.needs_attention).length;
    document.getElementById('p360-documents-list').innerHTML = [
        listRow('Total Documents', documents.length),
        listRow('Needs Attention', attentionDocs),
        listRow('Latest Upload', documents[0]?.UploadedOn || '-'),
    ].join('');

    renderTimeline(data);

    const performanceRows = data.performance?.rows || [];
    document.getElementById('p360-performance-body').innerHTML = performanceRows.length
        ? performanceRows.map((row) => `
            <tr>
                <td>${escapeHtml(row.Course || '-')}</td>
                <td>${escapeHtml(row.Section || '-')}</td>
                <td>${escapeHtml(row.Exam || '-')}</td>
                <td>${escapeHtml(row.SubjectTitle || '-')}</td>
            </tr>
        `).join('')
        : '<tr><td colspan="4" class="faculty-empty">No performance records found.</td></tr>';
}

async function loadProfile360() {
    const facultyId = document.getElementById('p360-faculty').value;
    if (!facultyId) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    const data = await apiClient.get(`/faculty-hrm/profile360/${encodeURIComponent(facultyId)}`);
    renderProfile(data);
}

async function init() {
    const requestedFaculty = await loadMeta();
    document.getElementById('p360-load-btn').addEventListener('click', loadProfile360);
    if (requestedFaculty && document.getElementById('p360-faculty').value) {
        await loadProfile360();
    }
}

init().catch((error) => showToast(error.message || 'Failed to load Profile 360.', 'error'));

attachDocuments({context:()=>({record_type:'staff',record_id:document.getElementById('p360-faculty')?.value||''}),categories:['employment','qualification','staff_other'],title:'Staff profile documents · Drive'});
