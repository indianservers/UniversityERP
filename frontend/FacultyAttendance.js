import {installAttendanceWorkspace} from './faculty-attendance-workspace.mjs';
import {normalizeDay, summarize, dailyPayload, confirmedStatus, needsReview} from './faculty-attendance-domain.mjs';
import {installFacultyUsability} from './faculty-attendance-usability.mjs';
import { getCurrentAcademicYearCached, setCurrentAcademicYearField, apiClient, showToast } from './common/common.js';

const state = {
    facultyMaster: [],
    faculty: [],
    periodRows: [],
    monthlyRows: [],
    monthlyMonths: [],
    monthlyWorkingDays: {},
    faceRows: [],
    faceReport: 'summary',
    faceReportHeaders: [],
    faceReportRows: [],
    summaryRows: [],
    lateRows: [],
    statuses: [],
    loadingDepth: 0,
    revisions: {}, loaded: new Set(), canMark: false, filters: {}, page: 1, pageSize: 25, selected: new Set(), sort: [],
};

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function statusOptions(selected) {
    return (selected === 'Unmarked' ? ['Unmarked', ...state.statuses] : state.statuses).map((status) => `<option value="${escapeHtml(status)}"${status === selected ? ' selected' : ''}>${escapeHtml(status)}</option>`).join('');
}

function statusKey(status) {
    return String(status || 'Unmarked').trim().toLowerCase().replaceAll(' ', '-');
}

function statusPill(status) {
    const label = status || 'Unmarked';
    return `<span class="attendance-status-pill ${escapeHtml(statusKey(label))}">${escapeHtml(label)}</span>`;
}

function selectClass(status) {
    return `attendance-select status-${statusKey(status)}`;
}

function lateClass(minutes) {
    const value = Number(minutes || 0);
    if (value <= 0) return 'late-ok';
    if (value <= 15) return 'late-warn';
    return 'late-danger';
}

function confidenceClass(value) {
    const numeric = Number(value || 0);
    const fraction = numeric > 1 ? numeric / 100 : numeric;
    if (fraction >= 0.8) return 'confidence-high';
    if (fraction >= 0.6) return 'confidence-medium';
    return 'confidence-low';
}

function rowClass(row) {
    const status = statusKey(row.attendance_status || 'Unmarked');
    const classes = [];
    if (status === 'present') classes.push('row-present');
    if (status === 'absent') classes.push('row-absent');
    if (status.includes('leave')) classes.push('row-leave');
    if (Number(row.face_scan_count || 0) > 0) classes.push('row-face');
    if(row.leave_conflict)classes.push('row-conflict');
    if ((status === 'absent' || status.includes('leave')) && Number(row.face_scan_count || 0) > 0) classes.push('row-conflict');
    return classes.join(' ');
}

function setLoading(label, percent) {
    const panel = document.getElementById('attendance-progress');
    const fill = document.getElementById('attendance-progress-fill');
    const text = document.getElementById('attendance-progress-label');
    const count = document.getElementById('attendance-progress-percent');
    const safePercent = Math.max(0, Math.min(100, Math.round(Number(percent || 0))));
    panel.hidden = false;
    text.textContent = label;
    count.textContent = `${safePercent}%`;
    fill.style.width = `${safePercent}%`;
}

function hideLoading() {
    window.setTimeout(() => {
        if (state.loadingDepth > 0) return;
        document.getElementById('attendance-progress').hidden = true;
        document.getElementById('attendance-progress-fill').style.width = '0%';
    }, 250);
}

async function withLoading(label, task) {
    state.loadingDepth += 1;
    setLoading(label, 10);
    try {
        const result = await task((stepLabel, percent) => setLoading(stepLabel, percent));
        setLoading(`${label} complete`, 100);
        return result;
    } finally {
        state.loadingDepth = Math.max(0, state.loadingDepth - 1);
        hideLoading();
    }
}

function facultyHay(row) {
    return `${row.Facultyid || ''} ${row.FullName || ''} ${row.department || ''} ${row.Designation || ''}`.toLowerCase();
}

function getVisibleRows(rows, inputId) {
    const query = (document.getElementById(inputId)?.value || '').trim().toLowerCase();
    const matches=rows.filter((row) => (!query || facultyHay(row).includes(query)) && (!state.filters.source || !('attendance_source' in row) || row.attendance_source===state.filters.source) && (!state.filters.category || row.Teaching_Nonteaching===state.filters.category) && (rows!==state.faculty || !state.filters.kpi || (state.filters.kpi==='present'?['Present','On Duty','Work From Home'].includes(confirmedStatus(row)):state.filters.kpi==='face'?Number(row.face_scan_count)>0:state.filters.kpi==='late'?Number(row.late_minutes)>0:state.filters.kpi==='review'?needsReview(row):confirmedStatus(row)===state.filters.kpi)));
    const filtered=facultyUsability?facultyUsability.filter(matches):matches;
    return filtered.sort((a,b)=>{for(const rule of state.sort){const result=String(a[rule.key]??'').localeCompare(String(b[rule.key]??''),undefined,{numeric:true});if(result)return result*rule.direction;}return 0;});
}

function todayText() {
    return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
}

function updateTabCounts() {
    document.getElementById('tab-count-daily').textContent = state.faculty.length;
    document.getElementById('tab-count-period').textContent = state.periodRows.length;
    document.getElementById('tab-count-monthly').textContent = state.monthlyRows.length;
    document.getElementById('tab-count-face').textContent = state.faceRows.length;
    document.getElementById('tab-count-bio').textContent = state.lateRows.length || state.summaryRows.length;
}

function syncStatusSelectVisuals() {
    document.querySelectorAll('.fa-status, .period-status').forEach((select) => {
        const base = select.className.split(' ').filter((item) => !item.startsWith('status-')).join(' ');
        select.className = `${base} status-${statusKey(select.value)}`;
    });
}

function updateDailyKpis() {
    const rows = getVisibleRows(state.faculty, 'fa-search');
    const {total,present,absent,late,face,review,coverage} = summarize(rows);
    renderIntelligence(rows);
    document.getElementById('att-kpi-total').textContent = total;
    document.getElementById('att-kpi-present').textContent = present;
    document.getElementById('att-kpi-absent').textContent = absent;
    document.getElementById('att-kpi-late').textContent = late;
    document.getElementById('att-kpi-review').textContent = review;
    document.getElementById('att-kpi-face').textContent = `${coverage}%`;
    document.getElementById('att-kpi-face-note').textContent = `${face} of ${total} faculty scanned`;
    document.getElementById('att-date-chip').innerHTML = `<i class="ph ph-calendar"></i> ${escapeHtml(document.getElementById('fa-date').value || todayText())}`;
    document.getElementById('daily-review-panel').innerHTML = [
        ['Face scanned', face, 'Android-backed rows'],
        ['Unmarked', summarize(rows).unmarked, 'No confirmed daily status'],
        ['Conflicts', review, 'Leave or status/scan mismatch'],
    ].map(([title, value, note]) => `
        <div class="attendance-review-card">
            <strong>${escapeHtml(title)}</strong>
            <h3>${escapeHtml(value)}</h3>
            <small>${escapeHtml(note)}</small>
        </div>
    `).join('');
    updateTabCounts();
}

function facultyIdSet() {
    const source = state.facultyMaster.length ? state.facultyMaster : state.faculty;
    return new Set(source.map((row) => String(row.Facultyid || '').trim()).filter(Boolean));
}

function isFacultyFaceRow(row) {
    const id = String(row.person_id || row.student_id || '').trim();
    if (!id || !facultyIdSet().has(id)) return false;
    const type = String(row.person_type || '').toLowerCase();
    return !type || ['teacher', 'staff', 'faculty'].includes(type);
}

function facePersonId(row) {
    return String(row.person_id || row.student_id || '').trim();
}

function facePersonName(row) {
    return row.person_name || row.student_name || facePersonId(row) || '-';
}

function faceDate(row) {
    return String(row.attendance_date || row.attendance_time || row.created_at || '').slice(0, 10);
}

function faceDateTime(row) {
    const timeText = String(row.attendance_time || '').trim();
    const raw = row.attendance_date && /^\d{1,2}:\d{2}/.test(timeText)
        ? `${row.attendance_date}T${timeText}`
        : row.attendance_time || row.created_at || `${row.attendance_date || ''} ${row.attendance_time || ''}`;
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
    const text = String(raw || '');
    const match = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!match) return null;
    return new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4] || '00'}`);
}

function minutesOfDay(value) {
    const text = String(value || '').trim();
    const match = text.match(/^(\d{1,2}):(\d{2})/);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
}

function minutesBetweenDates(start, end) {
    if (!start || !end) return 0;
    return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
}

function hoursText(minutes) {
    const safe = Math.max(0, Number(minutes || 0));
    const hours = Math.floor(safe / 60);
    const mins = safe % 60;
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function formatDateObjectTime(value) {
    if (!value) return '-';
    return value.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateObjectDate(value) {
    if (!value) return '-';
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function scanTime(row) {
    return formatTime(row.attendance_time || row.created_at || '');
}

function groupFaceRows(rows) {
    const grouped = new Map();
    rows.forEach((row) => {
        const id = facePersonId(row);
        const day = faceDate(row);
        if (!id || !day) return;
        const key = `${day}::${id}`;
        if (!grouped.has(key)) {
            grouped.set(key, {
                date: day,
                faculty_id: id,
                faculty_name: facePersonName(row),
                rows: [],
            });
        }
        grouped.get(key).rows.push(row);
    });
    return [...grouped.values()].map((group) => {
        const sorted = group.rows
            .map((row) => ({ row, at: faceDateTime(row) }))
            .filter((item) => item.at)
            .sort((a, b) => a.at - b.at);
        const pairs = [];
        let totalMinutes = 0;
        for (let index = 0; index < sorted.length; index += 2) {
            const inScan = sorted[index];
            const outScan = sorted[index + 1];
            const minutes = outScan ? minutesBetweenDates(inScan.at, outScan.at) : 0;
            totalMinutes += minutes;
            pairs.push({ inScan, outScan, minutes });
        }
        const first = sorted[0] || null;
        const last = sorted[sorted.length - 1] || null;
        return {
            ...group,
            sorted,
            pairs,
            scan_count: sorted.length,
            first_in: first?.at || null,
            last_out: sorted.length > 1 ? last?.at : null,
            total_minutes: totalMinutes,
            low_confidence_count: sorted.filter((item) => (item.row.confidence_score ?? item.row.confidence) != null && Number(item.row.confidence_score ?? item.row.confidence) < 0.6).length,
            has_missing_out: sorted.length % 2 === 1,
            rapid_repeat_count: sorted.filter((item, index) => index > 0 && minutesBetweenDates(sorted[index - 1].at, item.at) <= 2).length,
            devices: [...new Set(sorted.map((item) => item.row.device_name || item.row.device_id).filter(Boolean))],
        };
    }).sort((a, b) => `${b.date}${b.faculty_id}`.localeCompare(`${a.date}${a.faculty_id}`));
}

function facePairText(group) {
    return group.pairs.map((pair) => {
        const inText = pair.inScan ? formatDateObjectTime(pair.inScan.at) : '-';
        const outText = pair.outScan ? formatDateObjectTime(pair.outScan.at) : 'Missing Out';
        return `In ${inText}, Out ${outText}`;
    }).join(' | ');
}

function faceStatus(group, requiredMinutes) {
    if (group.has_missing_out) return 'Needs Review';
    if (group.total_minutes < requiredMinutes) return 'Low Hours';
    return 'Complete';
}

function getFaceReportSettings() {
    return {
        graceMinutes: minutesOfDay(document.getElementById('face-grace-time')?.value) ?? 9 * 60 + 15,
        expectedOutMinutes: minutesOfDay(document.getElementById('face-expected-out')?.value) ?? 16 * 60,
        requiredMinutes: Math.round(Number(document.getElementById('face-required-hours')?.value || 7.5) * 60),
    };
}

function renderFaceReport() {
    const report = state.faceReport || 'summary';
    const grouped = groupFaceRows(state.faceRows);
    const settings = getFaceReportSettings();
    const head = document.getElementById('face-report-head');
    const body = document.getElementById('face-report-body');
    let headers = [];
    let rows = [];

    if (report === 'summary') {
        headers = ['Date', 'Faculty ID', 'Name', 'In / Out Pairs', 'First In', 'Last Out', 'Total Hours', 'Status'];
        rows = grouped.map((group) => [
            group.date,
            group.faculty_id,
            group.faculty_name,
            facePairText(group),
            group.first_in ? formatDateObjectTime(group.first_in) : '-',
            group.last_out ? formatDateObjectTime(group.last_out) : '-',
            hoursText(group.total_minutes),
            faceStatus(group, settings.requiredMinutes),
        ]);
    } else if (report === 'logs') {
        headers = ['Date', 'Time', 'Faculty ID', 'Name', 'Type', 'Device', 'Confidence', 'Event'];
        rows = state.faceRows.map((row) => [
            faceDate(row),
            scanTime(row),
            facePersonId(row) || '-',
            facePersonName(row),
            row.person_type || '-',
            row.device_name || row.device_id || '-',
            row.confidence_score ?? row.confidence ?? '-',
            row.event_type || row.sync_status || row.status || '-',
        ]);
    } else if (report === 'missing-out') {
        headers = ['Date', 'Faculty ID', 'Name', 'Last In', 'Scan Count', 'Devices', 'Action'];
        rows = grouped.filter((group) => group.has_missing_out).map((group) => [
            group.date,
            group.faculty_id,
            group.faculty_name,
            group.first_in ? formatDateObjectTime(group.sorted[group.sorted.length - 1].at) : '-',
            group.scan_count,
            group.devices.join(', ') || '-',
            'Verify out scan or mark manual correction',
        ]);
    } else if (report === 'late-early') {
        headers = ['Date', 'Faculty ID', 'Name', 'First In', 'Late By', 'Last Out', 'Early Exit By', 'Status'];
        rows = grouped.map((group) => {
            const firstMinutes = group.first_in ? group.first_in.getHours() * 60 + group.first_in.getMinutes() : null;
            const outMinutes = group.last_out ? group.last_out.getHours() * 60 + group.last_out.getMinutes() : null;
            const late = firstMinutes !== null ? Math.max(0, firstMinutes - settings.graceMinutes) : 0;
            const early = outMinutes !== null ? Math.max(0, settings.expectedOutMinutes - outMinutes) : 0;
            return [
                group.date,
                group.faculty_id,
                group.faculty_name,
                group.first_in ? formatDateObjectTime(group.first_in) : '-',
                hoursText(late),
                group.last_out ? formatDateObjectTime(group.last_out) : '-',
                hoursText(early),
                late || early ? 'Needs Review' : 'On Time',
            ];
        }).filter((row) => row[4] !== '0h 00m' || row[6] !== '0h 00m');
    } else if (report === 'low-hours') {
        headers = ['Date', 'Faculty ID', 'Name', 'Total Hours', 'Required', 'Shortage', 'Scan Count'];
        rows = grouped.filter((group) => group.total_minutes < settings.requiredMinutes).map((group) => [
            group.date,
            group.faculty_id,
            group.faculty_name,
            hoursText(group.total_minutes),
            hoursText(settings.requiredMinutes),
            hoursText(settings.requiredMinutes - group.total_minutes),
            group.scan_count,
        ]);
    } else if (report === 'device') {
        headers = ['Device', 'Logs', 'Faculty Count', 'First Scan', 'Last Scan', 'Low Confidence'];
        const deviceMap = new Map();
        state.faceRows.forEach((row) => {
            const device = row.device_name || row.device_id || 'Unknown Device';
            const entry = deviceMap.get(device) || { device, rows: [], ids: new Set(), low: 0 };
            entry.rows.push(row);
            if (facePersonId(row)) entry.ids.add(facePersonId(row));
            if ((row.confidence_score ?? row.confidence) != null && Number(row.confidence_score ?? row.confidence) < 0.6) entry.low += 1;
            deviceMap.set(device, entry);
        });
        rows = [...deviceMap.values()].map((entry) => {
            const sorted = entry.rows.map((row) => faceDateTime(row)).filter(Boolean).sort((a, b) => a - b);
            return [
                entry.device,
                entry.rows.length,
                entry.ids.size,
                sorted[0] ? `${formatDateObjectDate(sorted[0])} ${formatDateObjectTime(sorted[0])}` : '-',
                sorted[sorted.length - 1] ? `${formatDateObjectDate(sorted[sorted.length - 1])} ${formatDateObjectTime(sorted[sorted.length - 1])}` : '-',
                entry.low,
            ];
        });
    } else if (report === 'exceptions') {
        headers = ['Date', 'Faculty ID', 'Name', 'Issue', 'Severity', 'Detail'];
        grouped.forEach((group) => {
            if (group.has_missing_out) rows.push([group.date, group.faculty_id, group.faculty_name, 'Missing Out', 'High', `${group.scan_count} scan(s), odd in/out pair`]);
            if (group.low_confidence_count) rows.push([group.date, group.faculty_id, group.faculty_name, 'Low Confidence', 'Medium', `${group.low_confidence_count} scan(s) below 60%`]);
            if (group.rapid_repeat_count) rows.push([group.date, group.faculty_id, group.faculty_name, 'Rapid Repeat', 'Low', `${group.rapid_repeat_count} repeat scan(s) within 2 minutes`]);
            if (group.total_minutes < settings.requiredMinutes) rows.push([group.date, group.faculty_id, group.faculty_name, 'Low Working Hours', 'Medium', `${hoursText(group.total_minutes)} of ${hoursText(settings.requiredMinutes)}`]);
        });
    }

    state.faceReportHeaders = headers;
    state.faceReportRows = rows;
    head.innerHTML = `<tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr>`;
    body.innerHTML = rows.length ? rows.map((row) => `
        <tr>${row.map((cell, index) => {
            const header = String(headers[index] || '');
            return `<td>${header.includes('Faculty ID') ? `<span class="attendance-id">${escapeHtml(cell)}</span>` : escapeHtml(cell)}</td>`;
        }).join('')}</tr>
    `).join('') : `<tr><td colspan="${headers.length || 1}" class="faculty-empty">No rows found for this face attendance report.</td></tr>`;
    document.querySelectorAll('.face-report-btn').forEach((button) => button.classList.toggle('active', button.dataset.report === report));
}

function renderAttendanceRows() {
    const tbody = document.getElementById('fa-body');
    const filtered = getVisibleRows(state.faculty, 'fa-search');
    state.page=Math.min(state.page,Math.max(1,Math.ceil(filtered.length/state.pageSize)));
    const rows=filtered.slice((state.page-1)*state.pageSize,state.page*state.pageSize);
    if(document.getElementById('attendance-page-info')) document.getElementById('attendance-page-info').textContent=`Page ${state.page} of ${Math.max(1,Math.ceil(filtered.length/state.pageSize))} · ${filtered.length} filtered faculty`;
    if(document.getElementById('attendance-prev'))document.getElementById('attendance-prev').disabled=state.page<=1;
    if(document.getElementById('attendance-next'))document.getElementById('attendance-next').disabled=state.page>=Math.ceil(filtered.length/state.pageSize);
    const selectPage=document.getElementById('attendance-select-page');
    if(selectPage){selectPage.checked=rows.length>0&&rows.every(r=>state.selected.has(String(r.Facultyid)));selectPage.indeterminate=!selectPage.checked&&rows.some(r=>state.selected.has(String(r.Facultyid)));}
    tbody.innerHTML = rows.length ? rows.map((row) => `
        <tr class="${escapeHtml(rowClass(row))}">
            <td><input type="checkbox" class="attendance-row-select" aria-label="Select ${escapeHtml(row.FullName)}" data-id="${escapeHtml(row.Facultyid)}" ${state.selected.has(String(row.Facultyid))?'checked':''}></td>
            <td><span class="attendance-id">${escapeHtml(row.Facultyid || '-')}</span></td>
            <td><strong>${escapeHtml(row.FullName || '-')}</strong><br><small>${escapeHtml(row.MobileNo || '-')}</small></td>
            <td><span class="attendance-chip">${escapeHtml(row.department || '-')}</span></td>
            <td><span class="attendance-chip">${escapeHtml(row.Designation || '-')}</span></td>
            <td><span class="attendance-time">${escapeHtml(row.first_punch || '-')}</span></td>
            <td><span class="attendance-time">${escapeHtml(row.last_punch || '-')}</span></td>
            <td><span class="attendance-time">${escapeHtml(row.face_first_scan || '-')}</span><br><small>${Number(row.face_scan_count || 0) ? `${escapeHtml(row.face_scan_count)} scan(s)` : 'No face scan'}</small></td>
            <td><span class="attendance-time">${escapeHtml(row.face_last_scan || '-')}</span></td>
            <td>${String(row.face_devices || '').split(',').filter(Boolean).map((item) => `<span class="attendance-device-chip">${escapeHtml(item.trim())}</span>`).join(' ') || '-'}</td>
            <td><span class="${row.late_minutes==null?'attendance-unknown':lateClass(row.late_minutes)}">${escapeHtml(row.late_minutes ?? '—')}</span></td>
            <td>
                ${statusPill(confirmedStatus(row) || 'Unmarked')}${confirmedStatus(row)!==row.attendance_status?`<small>Draft: ${escapeHtml(row.attendance_status)}</small>`:''}${row.attendance_source==='default'?'<small>Unsaved default; not included in saved daily totals</small>':''}${row.approved_leave_status?`<small>Approved leave: ${escapeHtml(row.approved_leave_status)}${row.leave_conflict?' · Manual attendance conflicts; review required':''}</small>`:''}
                <select class="faculty-select fa-status ${selectClass(row.attendance_status || 'Unmarked')}" data-faculty-id="${escapeHtml(row.Facultyid || '')}">
                    ${statusOptions(row.attendance_status || 'Unmarked')}
                </select>
                <small>${escapeHtml(row.attendance_source || '')}${row.pending_corrections?' · Pending correction':''}</small>
            </td>
            <td>${escapeHtml(row.attendance_source || 'Unmarked')}</td>
            <td>${escapeHtml(row.remarks || '—')}</td>
            <td><button type="button" class="faculty-button secondary attendance-review" data-id="${escapeHtml(row.Facultyid)}">Review / correct</button></td>
        </tr>
    `).join('') : `<tr><td colspan="15" class="faculty-empty">No faculty rows match the current search.</td></tr>`;
    syncStatusSelectVisuals();
    updateDailyKpis();
}

async function loadDay() {
    const onDate = document.getElementById('fa-date').value;
    if (!onDate) {
        showToast('Pick an attendance date first.', 'error');
        return;
    }
    await withLoading('Loading daily attendance', async (progress) => {
        progress('Fetching faculty daily register', 48);
        const result = await apiClient.get(`/faculty-hrm/attendance/day?on_date=${encodeURIComponent(onDate)}`);
        state.faculty = normalizeDay(result.rows || []);
        state.revisions.daily=result.revision; state.dailyDate=onDate; state.canMark=result.can_mark; state.loaded.add('daily');
        progress('Rendering daily attendance', 82);
        renderAttendanceRows();
    });
}

async function saveAttendance() {
    const onDate = document.getElementById('fa-date').value;
    if (!onDate) {
        showToast('Pick an attendance date first.', 'error');
        return;
    }
    const rows = dailyPayload(state.faculty);
    return withLoading('Saving daily attendance', async (progress) => {
        progress('Saving faculty rows', 62);
        const response=await apiClient.post('/faculty-hrm/attendance/save', { on_date: onDate, rows, expected_revision: state.revisions.daily, reason: document.getElementById('attendance-save-reason').value.trim() });if(response.queued)return response;
        progress('Refreshing summary', 86);
        const fresh=await apiClient.get(`/faculty-hrm/attendance/day?on_date=${encodeURIComponent(onDate)}`);
        state.faculty=normalizeDay(fresh.rows||[]); state.revisions.daily=fresh.revision;
        renderAttendanceRows();
        showToast(response.message, 'success');
        attendanceWorkspace.refresh().catch(reportFacultyError);
        return response;
    });
}

function faceScannedFacultyIds(visibleOnly = false) {
    const rows = visibleOnly ? getVisibleRows(state.faculty, 'fa-search') : state.faculty;
    return rows.filter((row) => Number(row.face_scan_count || 0) > 0).map((row) => row.Facultyid).filter(Boolean);
}

async function applyFaceScansToDaily(visibleOnly = false) {
    const onDate = document.getElementById('fa-date').value || document.getElementById('face-date-from').value;
    if (!onDate) {
        showToast('Pick an attendance date first.', 'error');
        return;
    }
    const facultyIds = visibleOnly ? faceScannedFacultyIds(true) : [];
    if (visibleOnly && !facultyIds.length) {
        showToast('No visible faculty rows have Android face scans for this date.', 'error');
        return;
    }
    await withLoading('Applying face attendance', async (progress) => {
        progress('Posting faculty face scans', 58);
        const revision=state.dailyDate===onDate?state.revisions.daily:(await apiClient.get(`/faculty-hrm/attendance/day?on_date=${encodeURIComponent(onDate)}`)).revision;
        const result = await apiClient.post('/faculty-hrm/attendance/face/apply', { on_date: onDate, faculty_ids: facultyIds, expected_revision: revision, reason: 'Applying recorded face evidence' });
        if(result.queued){showToast('Face attendance queued offline; not yet saved.','warning');return;}
        showToast(result.message || 'Face attendance applied.', 'success');
        document.getElementById('fa-date').value = onDate;
        progress('Refreshing faculty attendance', 82);
        await Promise.all([loadDay(), loadSummary()]);
    });
}

function renderPeriodGrid() {
    const periodCount = Number(document.getElementById('period-count').value || 8);
    const head = document.getElementById('period-head');
    const body = document.getElementById('period-body');
    const rows = getVisibleRows(state.periodRows, 'period-search');
    const periodHeaders = Array.from({ length: periodCount }, (_, index) => `<th>P${index + 1}</th>`).join('');
    head.innerHTML = `<tr><th>ID</th><th>Faculty</th><th>First Punch</th><th>Last Punch</th>${periodHeaders}<th>Remarks</th></tr>`;
    body.innerHTML = rows.length ? rows.map((row) => {
        const cells = Array.from({ length: periodCount }, (_, index) => {
            const periodNo = String(index + 1);
            const status = (row.periods || {})[periodNo] || 'Unmarked';
            return `
                <td class="faculty-period-cell status-cell-${escapeHtml(statusKey(status))}">
                    ${statusPill(status)}<small>${escapeHtml((row.schedule?.[periodNo]||[]).map(s=>`${s.subject_name||'Subject'} · ${s.class_client_id}`).join(', ')||'No scheduled class linked')} · Presence session</small>
                    <select class="faculty-select period-status ${selectClass(status)}" data-faculty-id="${escapeHtml(row.Facultyid || '')}" data-period="${periodNo}">
                        ${statusOptions(status)}
                    </select>
                </td>
            `;
        }).join('');
        return `
            <tr class="${escapeHtml(rowClass(row))}">
                <td>${escapeHtml(row.Facultyid || '-')}</td>
                <td><strong>${escapeHtml(row.FullName || '-')}</strong><br><small>${escapeHtml(row.department || '-')} | ${escapeHtml(row.Designation || '-')}</small>${row.approved_leave_status?`<small>Approved leave default: ${escapeHtml(row.approved_leave_status)}. Saved period marks take precedence; half-day defaults express an equivalent, not specific missed sessions.</small>`:''}</td>
                <td>${escapeHtml(row.first_punch || '-')}</td>
                <td>${escapeHtml(row.last_punch || '-')}</td>
                ${cells}
                <td><input class="faculty-input period-remarks" data-faculty-id="${escapeHtml(row.Facultyid || '')}" type="text" value="${escapeHtml(row.remarks || '')}" placeholder="Optional"></td>
            </tr>
        `;
    }).join('') : `<tr><td colspan="${5 + periodCount}" class="faculty-empty">No faculty rows match the current search.</td></tr>`;
    syncStatusSelectVisuals();
    updateTabCounts();
}

async function loadPeriodAttendance() {
    const onDate = document.getElementById('period-date').value;
    const periodCount = Number(document.getElementById('period-count').value || 8);
    if (!onDate) {
        showToast('Pick a period attendance date first.', 'error');
        return;
    }
    await withLoading('Loading period attendance', async (progress) => {
        progress('Fetching period grid', 55);
        const result = await apiClient.get(`/faculty-hrm/attendance/periods?on_date=${encodeURIComponent(onDate)}&period_count=${encodeURIComponent(periodCount)}`);
        state.periodRows = result.rows || [];
        state.revisions.period=result.revision; state.loaded.add('period');
        progress('Rendering period grid', 84);
        renderPeriodGrid();
    });
}

async function savePeriodAttendance() {
    const onDate = document.getElementById('period-date').value;
    const periodCount = Number(document.getElementById('period-count').value || 8);
    if (!onDate) {
        showToast('Pick a period attendance date first.', 'error');
        return;
    }
    const rowsByFaculty=new Map(state.periodRows.map(row=>[String(row.Facultyid),{faculty_id:row.Facultyid,periods:row.periods||{},remarks:row.remarks||''}]));
    return withLoading('Saving period attendance', async (progress) => {
        progress('Saving period cells', 62);
        const response=await apiClient.post('/faculty-hrm/attendance/periods/save', {
            on_date: onDate,
            period_count: periodCount,
            expected_revision: state.revisions.period, reason: document.getElementById('attendance-save-reason').value.trim(),
            rows: Array.from(rowsByFaculty.values()),
        });
        if(response.queued)return response;
        state.revisions.period=response.revision;
        const fresh=await apiClient.get(`/faculty-hrm/attendance/periods?on_date=${encodeURIComponent(onDate)}&period_count=${periodCount}`);
        state.periodRows=fresh.rows||[];state.revisions.period=fresh.revision;renderPeriodGrid();
        showToast(response.message, 'success');
        if (document.getElementById('fa-date').value === onDate) await loadDay();return response;
    });
}

function getMonthlyMaxDays(month) {
    return Number(month.max_days || 31);
}

function normalizeMonthlyValue(value, maxDays) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return 0;
    return value === '' ? '' : number;
}

function renderMonthlyGrid() {
    const head = document.getElementById('monthly-head');
    const body = document.getElementById('monthly-body');
    const rows = getVisibleRows(state.monthlyRows, 'monthly-search');
    const months = state.monthlyMonths || [];
    head.innerHTML = `
        <tr>
            <th>ID</th>
            <th>Faculty</th>
            ${months.map((month) => `<th class="faculty-month-col">${escapeHtml(month.label || month.key)}</th>`).join('')}
        </tr>
        <tr>
            <th colspan="2">Working Days</th>
            ${months.map((month) => `
                <th class="faculty-month-col">
                    <input class="faculty-input monthly-working" type="number" min="0" max="${getMonthlyMaxDays(month)}" step="0.5" data-month="${escapeHtml(month.key)}" data-max-days="${getMonthlyMaxDays(month)}" value="${escapeHtml(normalizeMonthlyValue(state.monthlyWorkingDays[month.key], getMonthlyMaxDays(month)))}">
                </th>
            `).join('')}
        </tr>
    `;
    body.innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td>${escapeHtml(row.Facultyid || '-')}</td>
            <td><strong>${escapeHtml(row.FullName || '-')}</strong><br><small>${escapeHtml(row.department || '-')} | ${escapeHtml(row.Designation || '-')}</small></td>
            ${months.map((month) => {
                const present = normalizeMonthlyValue((row.months || {})[month.key], getMonthlyMaxDays(month));
                const working = normalizeMonthlyValue(state.monthlyWorkingDays[month.key] ?? 0, getMonthlyMaxDays(month));
                const ratio = working ? present / working : 0;
                const heat = ratio >= 0.9 ? 'high' : ratio >= 0.65 ? 'mid' : 'low';
                return `
                <td class="faculty-month-col monthly-heat ${heat}">
                    <input class="faculty-input monthly-present" type="number" min="0" max="${getMonthlyMaxDays(month)}" step="0.5" data-faculty-id="${escapeHtml(row.Facultyid || '')}" data-month="${escapeHtml(month.key)}" data-max-days="${getMonthlyMaxDays(month)}" value="${escapeHtml(normalizeMonthlyValue((row.months || {})[month.key], getMonthlyMaxDays(month)))}">
                    <small>${Math.round(ratio * 100)}%</small>
                </td>
            `;
            }).join('')}
        </tr>
    `).join('') : `<tr><td colspan="${2 + months.length}" class="faculty-empty">No faculty rows match the current search.</td></tr>`;
    updateTabCounts();
}

async function loadMonthlyAttendance() {
    const academicYear = document.getElementById('monthly-academic-year').value;
    const startMonth = document.getElementById('monthly-start-month').value || '6';
    const params = new URLSearchParams({ academic_year: academicYear, start_month: startMonth });
    await withLoading('Loading monthly attendance', async (progress) => {
        progress('Fetching month-wise register', 55);
        const result = await apiClient.get(`/faculty-hrm/attendance/monthly?${params.toString()}`);
        state.monthlyRows = result.rows || [];
        state.revisions.monthly=result.revision; state.monthlyScope=`${result.academic_year}|${startMonth}`; state.loaded.add('monthly');
        state.monthlyMonths = result.months || [];
        state.monthlyWorkingDays = result.working_days || {};
        document.getElementById('monthly-academic-year').value = result.academic_year || academicYear;
        progress('Rendering monthly heatmap', 84);
        renderMonthlyGrid();
    });
}

function readMonthlyWorkingDays() {
    const values = {};
    document.querySelectorAll('.monthly-working').forEach((input) => {
        values[input.dataset.month] = normalizeMonthlyValue(input.value, input.dataset.maxDays);
    });
    return values;
}

async function saveMonthlyAttendance() {
    const workingDays = readMonthlyWorkingDays();
    const facultyMonths=Object.fromEntries(state.monthlyRows.map(row=>[row.Facultyid,row.months||{}]));
    return withLoading('Saving monthly attendance', async (progress) => {
        progress('Saving month-wise values', 66);
        const response=await apiClient.post('/faculty-hrm/attendance/monthly/save', {
            academic_year: document.getElementById('monthly-academic-year').value,
            start_month: Number(document.getElementById('monthly-start-month').value || 6),
            expected_revision: state.revisions.monthly, reason: document.getElementById('attendance-save-reason').value.trim(),
            working_days: workingDays,
            faculty_months: facultyMonths,
        });
        if(response.queued)return response;
        state.revisions.monthly=response.revision;
        showToast('Faculty month-wise attendance saved.', 'success');return response;
    });
}

function copyWorkingDaysToFaculty() {
    const workingDays = readMonthlyWorkingDays();
    document.querySelectorAll('.monthly-present').forEach((input) => {
        input.value = String(normalizeMonthlyValue(workingDays[input.dataset.month], input.dataset.maxDays));const row=state.monthlyRows.find(r=>String(r.Facultyid)===input.dataset.facultyId);if(row){row.months ||= {};row.months[input.dataset.month]=Number(input.value);}
    });
    showToast('Working days copied to faculty month cells.', 'success');
}

function csvValue(value) {
    return `"${String(value ?? '').replace(/^[=+@-]/,"'$&").replaceAll('"', '""')}"`;
}

function downloadCsv(filename, rows) {
    rows=[['Faculty attendance export',new Date().toISOString(),'Department',document.getElementById('fu-department').value||'All','Designation',document.getElementById('fu-designation').value||'All','Status',document.getElementById('fu-filter').value||'All'],['Daily date',document.getElementById('fa-date').value,'Period date',document.getElementById('period-date').value],['Academic year',document.getElementById('monthly-academic-year').value,'Units','days or individual period statuses; unknown hours remain blank'],...rows];
    const csv = rows.map((row) => row.map(csvValue).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
}

function exportDailyCsv() {
    const rows = getVisibleRows(state.faculty, 'fa-search');
    downloadCsv(`faculty-daily-attendance-${document.getElementById('fa-date').value || todayText()}.csv`, [
        ['Faculty ID', 'Name', 'Department', 'Designation', 'First Punch', 'Last Punch', 'Face First', 'Face Last', 'Face Scans', 'Late Minutes', 'Status', 'Source', 'Remarks'],
        ...rows.map((row) => [row.Facultyid, row.FullName, row.department, row.Designation, row.first_punch, row.last_punch, row.face_first_scan, row.face_last_scan, row.face_scan_count, row.late_minutes, row.attendance_status, row.attendance_source, row.remarks]),
    ]);
}

function exportPeriodCsv() {
    const periodCount = Number(document.getElementById('period-count').value || 8);
    const rows = getVisibleRows(state.periodRows, 'period-search');
    downloadCsv(`faculty-period-attendance-${document.getElementById('period-date').value || todayText()}.csv`, [
        ['Faculty ID', 'Name', 'Department', ...Array.from({ length: periodCount }, (_, index) => `P${index + 1}`), 'Remarks'],
        ...rows.map((row) => [row.Facultyid, row.FullName, row.department, ...Array.from({ length: periodCount }, (_, index) => (row.periods || {})[String(index + 1)] || 'Present'), row.remarks || '']),
    ]);
}

function exportMonthlyCsv() {
    const rows = getVisibleRows(state.monthlyRows, 'monthly-search');
    downloadCsv(`faculty-monthly-attendance-${document.getElementById('monthly-academic-year').value || 'year'}.csv`, [
        ['Faculty ID', 'Name', 'Department', ...state.monthlyMonths.map((month) => month.label || month.key)],
        ...rows.map((row) => [row.Facultyid, row.FullName, row.department, ...state.monthlyMonths.map((month) => (row.months || {})[month.key] || 0)]),
    ]);
}

function exportFaceCsv() {
    renderFaceReport();
    downloadCsv(`faculty-face-${state.faceReport}-${new Date().toISOString().slice(0, 10)}.csv`, [
        state.faceReportHeaders,
        ...state.faceReportRows,
    ]);
}

function exportBiometricCsv() {
    downloadCsv(`faculty-biometric-late-${document.getElementById('fa-late-month').value || 'month'}.csv`, [
        ['Date', 'Faculty ID', 'Faculty', 'Department', 'Designation', 'First Punch', 'Last Punch', 'Grace', 'Late Minutes', 'Severity'],
        ...state.lateRows.map((row) => [row.OnDate, row.FacultyID, row.FacultyName, row.department, row.Designation, row.FirstPunch, row.LastPunch, row.GraceTime, row.LateMinutes, row.Severity]),
    ]);
}

async function loadFaceAttendance() {
    const params = new URLSearchParams();
    const fromDate = document.getElementById('face-date-from').value;
    const toDate = document.getElementById('face-date-to').value;
    const personType = document.getElementById('face-person-type').value;
    const personId = document.getElementById('face-id-search').value.trim();
    if (fromDate && toDate && fromDate !== toDate) {
        params.set('date_from', fromDate);
        params.set('date_to', toDate);
    } else if (fromDate || toDate) {
        params.set('attendance_date', fromDate || toDate);
    }
    if (personType) params.set('person_type', personType);
    if (personId) params.set('student_id', personId);
    params.set('limit', '300');

    await withLoading('Loading faculty face logs', async (progress) => {
        progress('Fetching Android face logs', 52);
        const result = await apiClient.get(`/face-attendance/records?${params.toString()}`);
        const sourceRows = result.records || result.rows || [];
        const rows = sourceRows.filter(isFacultyFaceRow);
        state.faceRows = rows;
        document.getElementById('face-review-panel').innerHTML = [
            ['Faculty logs', rows.length, 'Shown in this tab'],
            ['Filtered out', Math.max(0, sourceRows.length - rows.length), 'Non-faculty rows removed'],
            ['Low confidence', rows.filter((row) => (row.confidence_score ?? row.confidence) != null && Number(row.confidence_score ?? row.confidence) < 0.6).length, 'Review before payroll'],
        ].map(([title, value, note]) => `
            <div class="attendance-review-card">
                <strong>${escapeHtml(title)}</strong>
                <h3>${escapeHtml(value)}</h3>
                <small>${escapeHtml(note)}</small>
            </div>
        `).join('');
        progress('Rendering faculty face logs', 82);
        renderFaceReport();
        updateTabCounts();
    });
}

function formatTime(value) {
    if (!value) return '-';
    const text = String(value);
    if (/^\d{2}:\d{2}/.test(text)) return text.slice(0, 8);
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return text;
    return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

async function loadSummary() {
    const month = document.getElementById('fa-month').value;
    const result = await apiClient.get(`/faculty-hrm/attendance/summary${month ? `?month=${encodeURIComponent(month)}` : ''}`);
    const tbody = document.getElementById('fa-summary-body');
    const rows = result.summary || [];
    state.summaryRows = rows;
    tbody.innerHTML = rows.length ? rows.map((row) => {
        const percent = Number(row.attendance_percentage ?? 0);
        const heat = percent >= 90 ? 'confidence-high' : percent >= 75 ? 'confidence-medium' : 'confidence-low';
        return `
        <tr>
            <td><strong>${escapeHtml(row.faculty_name || row.faculty_id)}</strong><br><small>${escapeHtml(row.department || '-')} | ${escapeHtml(row.designation || '-')}</small></td>
            <td>${escapeHtml(row.working_days ?? 0)}</td>
            <td>${escapeHtml(row.present_days ?? 0)}</td>
            <td>${escapeHtml(row.leave_days ?? 0)}</td>
            <td><span class="${heat}">${row.attendance_percentage===null?'Calendar unknown':escapeHtml(row.attendance_percentage)+'%'}</span></td>
        </tr>
    `;
    }).join('') : `<tr><td colspan="5" class="faculty-empty">No monthly summary found for this period yet.</td></tr>`;
    updateTabCounts();
}

async function loadLateRegister() {
    const month = document.getElementById('fa-late-month').value;
    const result = await apiClient.get(`/faculty-hrm/attendance/late-register${month ? `?month=${encodeURIComponent(month)}` : ''}`);
    const rows = result.rows || [];
    state.lateRows = rows;
    updateTabCounts();
    document.getElementById('fa-late-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td>${escapeHtml(row.OnDate || '-')}</td>
            <td><strong>${escapeHtml(row.FacultyName || row.FacultyID || '-')}</strong><br><small>${escapeHtml(row.department || '-')} | ${escapeHtml(row.Designation || '-')}</small></td>
            <td>${escapeHtml(row.FirstPunch || '-')}</td>
            <td>${escapeHtml(row.LastPunch || '-')}</td>
            <td>${escapeHtml(row.GraceTime || '-')}</td>
            <td>${escapeHtml(row.LateMinutes ?? '—')}</td>
            <td><span class="faculty-pill ${escapeHtml(String(row.Severity || '').toLowerCase().replaceAll(' ', '-'))}">${escapeHtml(row.Severity || '-')}</span></td>
            <td>${escapeHtml(row.Notes || '—')}</td>
            <td><button type="button" class="faculty-button secondary attendance-review" data-id="${escapeHtml(row.FacultyID)}" data-date="${escapeHtml(row.OnDate)}">Review / correct</button></td>
        </tr>
    `).join('') : `<tr><td colspan="9" class="faculty-empty">No late register rows found for this month.</td></tr>`;
}

function activateTab(tab) {
    document.querySelectorAll('.faculty-tab-link').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
    document.querySelectorAll('.faculty-tab-content').forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === tab));
    facultyUsability?.update();
}

function bindEvents() {
    document.querySelectorAll('.faculty-tab-link').forEach((button) => {
        button.addEventListener('click', () => {activateTab(button.dataset.tab);attendanceWorkspace.activate(button.dataset.tab).catch(reportFacultyError);});
    });
    document.getElementById('fa-date').addEventListener('change', loadDay);
    document.getElementById('fa-search').addEventListener('input', renderAttendanceRows);
    document.getElementById('daily-refresh-btn').addEventListener('click', loadDay);
    document.getElementById('daily-export-btn').addEventListener('click', exportDailyCsv);
    document.getElementById('daily-print-btn').addEventListener('click', () => window.print());
    document.getElementById('save-faculty-attendance-btn').addEventListener('click', saveAttendance);
    document.getElementById('apply-face-visible-btn').addEventListener('click', () => applyFaceScansToDaily(true).catch(reportFacultyError));
    document.getElementById('fa-reset-btn').addEventListener('click', () => {
        document.getElementById('fa-search').value = '';
        renderAttendanceRows();
    });
    document.getElementById('fa-apply-all-btn').addEventListener('click', () => {
        const bulkStatus = document.getElementById('fa-default-status').value;
        document.querySelectorAll('.fa-status').forEach((select) => { if(state.selected.size&&!state.selected.has(String(select.dataset.facultyId)))return; select.value = bulkStatus; const row=state.faculty.find(item=>String(item.Facultyid)===String(select.dataset.facultyId));if(row)row.attendance_status=bulkStatus; });
        renderAttendanceRows();
    });
    document.getElementById('fa-body').addEventListener('change', (event) => {
        if (!event.target.classList.contains('fa-status')) return;
        const row = state.faculty.find((item) => String(item.Facultyid) === String(event.target.dataset.facultyId));
        if (row) row.attendance_status = event.target.value;
        renderAttendanceRows();
    });

    document.getElementById('period-load-btn').addEventListener('click', loadPeriodAttendance);
    document.getElementById('period-save-btn').addEventListener('click', savePeriodAttendance);
    document.getElementById('period-export-btn').addEventListener('click', exportPeriodCsv);
    document.getElementById('period-search').addEventListener('input', renderPeriodGrid);
    document.getElementById('period-count').addEventListener('change', loadPeriodAttendance);
    document.getElementById('period-apply-btn').addEventListener('click', () => {
        const bulkStatus = document.getElementById('period-bulk-status').value;
        document.querySelectorAll('.period-status').forEach((select) => { select.value = bulkStatus; const row=state.periodRows.find(item=>String(item.Facultyid)===String(select.dataset.facultyId));if(row){row.periods ||= {};row.periods[select.dataset.period]=bulkStatus;} });
        syncStatusSelectVisuals();
    });
    document.getElementById('period-body').addEventListener('change', (event) => {
        if (!event.target.classList.contains('period-status')) return;
        const row = state.periodRows.find((item) => String(item.Facultyid) === String(event.target.dataset.facultyId));
        if (row) {
            if (!row.periods) row.periods = {};
            row.periods[event.target.dataset.period] = event.target.value;
        }
        renderPeriodGrid();
    });

    document.getElementById('monthly-load-btn').addEventListener('click', loadMonthlyAttendance);
    document.getElementById('monthly-save-btn').addEventListener('click', saveMonthlyAttendance);
    document.getElementById('monthly-export-btn').addEventListener('click', exportMonthlyCsv);
    document.getElementById('monthly-copy-working-btn').addEventListener('click', copyWorkingDaysToFaculty);
    document.getElementById('monthly-search').addEventListener('input', renderMonthlyGrid);
    document.getElementById('monthly-start-month').addEventListener('change', loadMonthlyAttendance);

    document.getElementById('face-load-btn').addEventListener('click', () => loadFaceAttendance().catch(reportFacultyError));
    document.getElementById('face-export-btn').addEventListener('click', exportFaceCsv);
    document.getElementById('face-apply-btn').addEventListener('click', async () => {
        const faceDate = document.getElementById('face-date-from').value || document.getElementById('face-date-to').value;
        if (faceDate) document.getElementById('fa-date').value = faceDate;
        await applyFaceScansToDaily(false).catch(reportFacultyError);
    });
    document.querySelectorAll('.face-report-btn').forEach((button) => {
        button.addEventListener('click', () => {
            state.faceReport = button.dataset.report;
            renderFaceReport();
        });
    });
    ['face-grace-time', 'face-expected-out', 'face-required-hours'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', renderFaceReport);
    });
    document.getElementById('summary-load-btn').addEventListener('click', () => loadSummary().catch(reportFacultyError));
    document.getElementById('late-load-btn').addEventListener('click', () => loadLateRegister().catch(reportFacultyError));
    document.getElementById('biometric-export-btn').addEventListener('click', exportBiometricCsv);
    document.getElementById('fa-month').addEventListener('change', () => loadSummary().catch(reportFacultyError));
    document.getElementById('fa-late-month').addEventListener('change', () => loadLateRegister().catch(reportFacultyError));
}

async function init() {
    const meta = await apiClient.get('/faculty-hrm/meta?attendance_scope=true');
    state.facultyMaster = meta.faculty || [];
    state.user=meta.user;
    state.statuses = meta.attendance_statuses || ['Present', 'Absent', 'Half Day', 'On Leave', 'On Duty', 'Work From Home', 'Holiday'];
    document.getElementById('fa-default-status').innerHTML = statusOptions('Present');
    document.getElementById('period-bulk-status').innerHTML = statusOptions('Present');
    const today = meta.today || todayText();
    document.getElementById('fa-date').value = today;
    document.getElementById('period-date').value = today;
    document.getElementById('fa-month').value = today.slice(0, 7);
    document.getElementById('fa-late-month').value = today.slice(0, 7);
    document.getElementById('face-date-from').value = today;
    document.getElementById('face-date-to').value = today;
    setCurrentAcademicYearField('monthly-academic-year', await getCurrentAcademicYearCached());

    bindEvents();
    const loads = await Promise.allSettled([loadDay()]);
    state.initialized=true;facultyUsability?.update();
    await attendanceWorkspace.start();
    const failedLoad = loads.find((item) => item.status === 'rejected');
    if (failedLoad) {
        showToast(failedLoad.reason?.message || 'Some attendance data could not be loaded.', 'error');
    }
}

function reportFacultyError(error){if(![...document.querySelectorAll('#toast-container .toast.error')].some(toast=>toast.textContent===error.message))showToast(error.message,'error');}
let facultyUsability;
facultyUsability=installFacultyUsability({state,escapeHtml,renderAttendanceRows,renderPeriodGrid,renderMonthlyGrid});
for(const name of ['daily','period','monthly']){
 const loader={daily:loadDay,period:loadPeriodAttendance,monthly:loadMonthlyAttendance}[name],saver={daily:saveAttendance,period:savePeriodAttendance,monthly:saveMonthlyAttendance}[name];
 const load=()=>facultyUsability.load(name,loader).catch(error=>{state.loaded.delete(name);reportFacultyError(error);if(name==='daily'&&!state.faculty.length)document.querySelectorAll('.attendance-kpi h3').forEach(value=>value.textContent='—');});
 const save=()=>facultyUsability.save(name,saver).catch(reportFacultyError);
 if(name==='daily'){loadDay=load;saveAttendance=save;}if(name==='period'){loadPeriodAttendance=load;savePeriodAttendance=save;}if(name==='monthly'){loadMonthlyAttendance=load;saveMonthlyAttendance=save;}
}
for(const key of ['daily','period','monthly']){const original={daily:renderAttendanceRows,period:renderPeriodGrid,monthly:renderMonthlyGrid}[key];const wrapped=()=>{original();facultyUsability?.rendered();};if(key==='daily')renderAttendanceRows=wrapped;if(key==='period')renderPeriodGrid=wrapped;if(key==='monthly')renderMonthlyGrid=wrapped;}
for(const id of ['fa-apply-all-btn','period-apply-btn','monthly-copy-working-btn','apply-face-visible-btn','face-apply-btn']) {
 document.getElementById(id).addEventListener('click',event=>{
  let inputs=[...document.querySelectorAll(id==='period-apply-btn'?'.period-status':id==='monthly-copy-working-btn'?'.monthly-present':'.fa-status')];
  if(id==='fa-apply-all-btn'&&state.selected.size)inputs=inputs.filter(input=>state.selected.has(String(input.dataset.facultyId)));
  const status=id==='fa-apply-all-btn'?document.getElementById('fa-default-status').value:id==='period-apply-btn'?document.getElementById('period-bulk-status').value:'monthly working-day totals';
  const scope=id==='apply-face-visible-btn'?`${faceScannedFacultyIds(true).length} filtered faculty with synced face evidence`:id==='face-apply-btn'?'All faculty with eligible synced face evidence on the selected date':`${inputs.length} selected / visible cells → ${status}`;
  const samples=id.includes('face')?'Existing attendance conflicts become correction requests. No saved status is silently overwritten.':inputs.slice(0,4).map(input=>`${input.dataset.facultyId}: ${input.value} → ${id==='monthly-copy-working-btn'?state.monthlyWorkingDays[input.dataset.month]??0:status}`).join('\n');
  if(!confirm(`Review bulk action: ${scope}.\n${samples}\nContinue?`)){event.preventDefault();event.stopImmediatePropagation();}
 },true);
}
const attendanceWorkspace=installAttendanceWorkspace({state,apiClient,showToast,escapeHtml,renderAttendanceRows:()=>renderAttendanceRows(),renderPeriodGrid:()=>renderPeriodGrid(),renderMonthlyGrid:()=>renderMonthlyGrid(),loadDay:()=>loadDay(),loadPeriodAttendance:()=>loadPeriodAttendance(),loadMonthlyAttendance:()=>loadMonthlyAttendance(),loadSummary,loadLateRegister,loadFaceAttendance,facultyUsability:()=>facultyUsability});
init().catch((error) => showToast(error.message || 'Failed to load faculty attendance page.', 'error'));

function renderIntelligence(rows) {
 const panel=document.getElementById('attendance-distribution');
 if(!panel)return;
 const summary=summarize(rows);
 const statuses=[['Present',summary.present,'#15b84d'],['Absent',summary.absent,'#f43f5e'],['Approved / recorded leave',summary.leave,'#8b5cf6'],['Half day',summary.half,'#f59e0b'],['Holiday',summary.holiday,'#94a3b8'],['Unmarked',summary.unmarked,'#cbd5e1']];
 let offset=0;
 const stops=statuses.map(([,n,color])=>{const start=offset;offset+=summary.total?n/summary.total*100:0;return `${color} ${start}% ${offset}%`;});
 panel.innerHTML=`<div class="attendance-donut" style="background:conic-gradient(${summary.total?stops.join(','):'#e2e8f0 0% 100%'})"><div><strong>${summary.percentage.toFixed(1)}%</strong><span>Confirmed present</span></div></div><div class="intelligence-legend">${statuses.map(([label,n,color])=>`<span><i style="background:${color}"></i>${label}<b>${n}</b></span>`).join('')}</div>`;
 document.getElementById('attendance-completeness').innerHTML=`<strong>${summary.total-summary.unmarked}<small> / ${summary.total}</small></strong><p>Faculty with a recorded daily status</p><progress max="${summary.total||1}" value="${summary.total-summary.unmarked}"></progress><p>${summary.unmarked} unmarked · ${summary.review} conflicts to review</p>`;
}
