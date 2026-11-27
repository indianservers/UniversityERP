import { apiClient, showToast } from './common/common.js';

const TAB_LABELS = {
    dashboard: 'Dashboard',
    live: 'Live Operations',
    inout: 'Daily In/Out Register',
    all: 'All Attendance',
    student: 'Students',
    teacher: 'Teachers',
    staff: 'Staff',
    unknown: 'Unmatched IDs',
    low: 'Low Confidence',
    duplicates: 'Duplicate Scans',
    exceptions: 'Exceptions',
    conflicts: 'Conflict Resolver',
    payroll: 'Payroll',
    workflow: 'Approval Workflow',
    posting: 'Posting',
    devices: 'Devices',
    registry: 'Face Registry',
    audit: 'Audit Trail',
    reports: 'Reports',
    rules: 'Rules',
};

const PERSON_TYPE_LABELS = {
    student: 'Student',
    teacher: 'Teacher',
    staff: 'Staff',
    unknown: 'Unmatched',
};

const state = {
    activeTab: 'dashboard',
    rawRecords: [],
    records: [],
    dailyRows: [],
    exceptions: [],
    payrollRows: [],
    postingHistory: [],
    conflicts: [],
    workflow: [],
    audit: [],
    faceDuplicates: [],
    payrollRules: [],
    devices: [],
    users: [],
    status: null,
    loadingDepth: 0,
    selectedCorrectionEventKey: '',
};

const el = {
    loadingProgress: document.getElementById('loading-progress'),
    loadingProgressLabel: document.getElementById('loading-progress-label'),
    loadingProgressDetail: document.getElementById('loading-progress-detail'),
    loadingProgressPercent: document.getElementById('loading-progress-percent'),
    loadingProgressTrack: document.getElementById('loading-progress-track'),
    loadingProgressFill: document.getElementById('loading-progress-fill'),
    loadingProgressStep: document.getElementById('loading-progress-step'),
    loadingProgressState: document.getElementById('loading-progress-state'),
    enableDateFilter: document.getElementById('enable-date-filter'),
    enableTimeFilter: document.getElementById('enable-time-filter'),
    enablePersonFilter: document.getElementById('enable-person-filter'),
    enableTypeFilter: document.getElementById('enable-type-filter'),
    enableGroupFilter: document.getElementById('enable-group-filter'),
    enableDeviceFilter: document.getElementById('enable-device-filter'),
    filterDateFrom: document.getElementById('filter-date-from'),
    filterDateTo: document.getElementById('filter-date-to'),
    filterTimeFrom: document.getElementById('filter-time-from'),
    filterTimeTo: document.getElementById('filter-time-to'),
    filterPerson: document.getElementById('filter-person'),
    filterPersonType: document.getElementById('filter-person-type'),
    filterGroup: document.getElementById('filter-group'),
    filterDevice: document.getElementById('filter-device'),
    filterLimit: document.getElementById('filter-limit'),
    filterIncludeLowConfidence: document.getElementById('filter-include-low-confidence'),
    filterOnlyDuplicates: document.getElementById('filter-only-duplicates'),
    ruleShiftStart: document.getElementById('rule-shift-start'),
    ruleShiftEnd: document.getElementById('rule-shift-end'),
    ruleGrace: document.getElementById('rule-grace'),
    ruleFullDay: document.getElementById('rule-full-day'),
    ruleHalfDay: document.getElementById('rule-half-day'),
    ruleHourlyRate: document.getElementById('rule-hourly-rate'),
    quickRanges: Array.from(document.querySelectorAll('.quick-range')),
    btnLoad: document.getElementById('btn-load'),
    btnRefresh: document.getElementById('btn-refresh'),
    btnClear: document.getElementById('btn-clear'),
    btnCopy: document.getElementById('btn-copy'),
    btnExport: document.getElementById('btn-export'),
    btnExportDaily: document.getElementById('btn-export-daily'),
    btnExportPayroll: document.getElementById('btn-export-payroll'),
    btnExportExceptions: document.getElementById('btn-export-exceptions'),
    btnPrintReport: document.getElementById('btn-print-report'),
    recordsBody: document.getElementById('records-body'),
    previewPanel: document.getElementById('preview-panel'),
    resultCount: document.getElementById('result-count'),
    recordsTitle: document.getElementById('records-title'),
    recordsDescription: document.getElementById('records-description'),
    attendanceSection: document.getElementById('attendance-section'),
    liveSection: document.getElementById('live-section'),
    inoutSection: document.getElementById('inout-section'),
    exceptionsSection: document.getElementById('exceptions-section'),
    conflictsSection: document.getElementById('conflicts-section'),
    payrollSection: document.getElementById('payroll-section'),
    workflowSection: document.getElementById('workflow-section'),
    postingSection: document.getElementById('posting-section'),
    devicesSection: document.getElementById('devices-section'),
    registrySection: document.getElementById('registry-section'),
    auditSection: document.getElementById('audit-section'),
    reportsSection: document.getElementById('reports-section'),
    rulesSection: document.getElementById('rules-section'),
    tabs: Array.from(document.querySelectorAll('[data-tab]')),
    metricRecords: document.getElementById('metric-records'),
    metricPeople: document.getElementById('metric-people'),
    metricStudents: document.getElementById('metric-students'),
    metricTeachers: document.getElementById('metric-teachers'),
    metricStaff: document.getElementById('metric-staff'),
    metricUnmatched: document.getElementById('metric-unmatched'),
    metricDevices: document.getElementById('metric-devices'),
    metricLatest: document.getElementById('metric-latest'),
    metricRecordsNote: document.getElementById('metric-records-note'),
    metricLatestNote: document.getElementById('metric-latest-note'),
    metricUsers: document.getElementById('metric-users'),
    metricUsersNote: document.getElementById('metric-users-note'),
    metricDevicesTotal: document.getElementById('metric-devices-total'),
    metricDevicesTotalNote: document.getElementById('metric-devices-total-note'),
    liveCount: document.getElementById('live-count'),
    liveSummaryStrip: document.getElementById('live-summary-strip'),
    liveList: document.getElementById('live-list'),
    syncHealthPanel: document.getElementById('sync-health-panel'),
    inoutCount: document.getElementById('inout-count'),
    inoutBody: document.getElementById('inout-body'),
    inoutDigest: document.getElementById('inout-digest'),
    exceptionCount: document.getElementById('exception-count'),
    exceptionsBody: document.getElementById('exceptions-body'),
    exceptionDigest: document.getElementById('exception-digest'),
    payrollCount: document.getElementById('payroll-count'),
    payrollSummaryStrip: document.getElementById('payroll-summary-strip'),
    payrollBody: document.getElementById('payroll-body'),
    payrollDigest: document.getElementById('payroll-digest'),
    postingCount: document.getElementById('posting-count'),
    postingSummaryStrip: document.getElementById('posting-summary-strip'),
    postingBody: document.getElementById('posting-body'),
    postingDigest: document.getElementById('posting-digest'),
    btnApplyFaculty: document.getElementById('btn-apply-faculty'),
    btnSaveFacultyBatch: document.getElementById('btn-save-faculty-batch'),
    btnSaveStudentBatch: document.getElementById('btn-save-student-batch'),
    btnSavePayrollBatch: document.getElementById('btn-save-payroll-batch'),
    btnCopyStudentPacket: document.getElementById('btn-copy-student-packet'),
    btnExportStudentPacket: document.getElementById('btn-export-student-packet'),
    btnCopyPayrollSummary: document.getElementById('btn-copy-payroll-summary'),
    btnRefreshPostingHistory: document.getElementById('btn-refresh-posting-history'),
    postingHistoryList: document.getElementById('posting-history-list'),
    btnRefreshConflicts: document.getElementById('btn-refresh-conflicts'),
    conflictsBody: document.getElementById('conflicts-body'),
    conflictDigest: document.getElementById('conflict-digest'),
    workflowStage: document.getElementById('workflow-stage'),
    workflowPersonType: document.getElementById('workflow-person-type'),
    workflowPersonId: document.getElementById('workflow-person-id'),
    workflowNotes: document.getElementById('workflow-notes'),
    btnSaveWorkflow: document.getElementById('btn-save-workflow'),
    btnRefreshWorkflow: document.getElementById('btn-refresh-workflow'),
    workflowList: document.getElementById('workflow-list'),
    workflowDigest: document.getElementById('workflow-digest'),
    btnRefreshAudit: document.getElementById('btn-refresh-audit'),
    auditList: document.getElementById('audit-list'),
    correctionEventTitle: document.getElementById('correction-event-title'),
    correctionInTime: document.getElementById('correction-in-time'),
    correctionOutTime: document.getElementById('correction-out-time'),
    correctionStatus: document.getElementById('correction-status'),
    correctionLate: document.getElementById('correction-late'),
    correctionReason: document.getElementById('correction-reason'),
    btnSaveCorrection: document.getElementById('btn-save-correction'),
    btnRefreshFaceDuplicates: document.getElementById('btn-refresh-face-duplicates'),
    faceDuplicatesList: document.getElementById('face-duplicates-list'),
    ruleName: document.getElementById('rule-name'),
    rulePersonType: document.getElementById('rule-person-type'),
    ruleGroupLabel: document.getElementById('rule-group-label'),
    ruleLateDeduction: document.getElementById('rule-late-deduction'),
    ruleMissingOutPolicy: document.getElementById('rule-missing-out-policy'),
    ruleOvertimeEnabled: document.getElementById('rule-overtime-enabled'),
    btnSavePayrollRule: document.getElementById('btn-save-payroll-rule'),
    payrollRulesList: document.getElementById('payroll-rules-list'),
    deviceCount: document.getElementById('device-count'),
    userCount: document.getElementById('user-count'),
    deviceList: document.getElementById('device-list'),
    userList: document.getElementById('user-list'),
    reportsGrid: document.getElementById('reports-grid'),
};

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function number(value, digits = 0) {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(Number(value || 0));
}

function setLoadingProgress(percent, label = 'Loading Face Attendance', options = {}) {
    const safePercent = Math.max(0, Math.min(100, Math.round(Number(percent || 0))));
    const detail = options.detail || 'Preparing attendance workspace...';
    const step = options.step || 'Working';
    const status = options.status || (safePercent >= 100 ? 'Complete' : 'Please wait');
    const mode = options.mode || (safePercent >= 100 ? 'complete' : 'active');
    el.loadingProgress.hidden = false;
    el.loadingProgress.classList.toggle('is-complete', mode === 'complete');
    el.loadingProgress.classList.toggle('is-error', mode === 'error');
    el.loadingProgressLabel.textContent = label;
    el.loadingProgressDetail.textContent = detail;
    el.loadingProgressPercent.textContent = `${safePercent}%`;
    el.loadingProgressTrack.setAttribute('aria-valuenow', String(safePercent));
    el.loadingProgressFill.style.width = `${safePercent}%`;
    el.loadingProgressStep.textContent = step;
    el.loadingProgressState.textContent = status;
}

function hideLoadingProgress() {
    const delay = el.loadingProgress.classList.contains('is-error') ? 1500 : 650;
    window.setTimeout(() => {
        if (state.loadingDepth > 0) return;
        el.loadingProgress.hidden = true;
        el.loadingProgress.classList.remove('is-complete', 'is-error');
        el.loadingProgressFill.style.width = '0%';
        el.loadingProgressPercent.textContent = '0%';
        el.loadingProgressTrack.setAttribute('aria-valuenow', '0');
        el.loadingProgressStep.textContent = 'Starting';
        el.loadingProgressState.textContent = 'Please wait';
    }, delay);
}

async function withLoading(label, action) {
    state.loadingDepth += 1;
    setLoadingProgress(8, label, {
        detail: 'Connecting to attendance services and preparing results.',
        step: 'Starting',
        status: 'Working',
    });
    try {
        const result = await action((percent, stepLabel = label, options = {}) => setLoadingProgress(percent, stepLabel, {
            detail: options.detail || 'Processing attendance data...',
            step: options.step || 'Working',
            status: options.status || 'Working',
            mode: options.mode || 'active',
        }));
        setLoadingProgress(100, `${label} complete`, {
            detail: 'Attendance data is ready.',
            step: 'Finished',
            status: 'Complete',
            mode: 'complete',
        });
        return result;
    } catch (error) {
        setLoadingProgress(100, `${label} failed`, {
            detail: error?.message || 'Unable to complete this attendance action.',
            step: 'Stopped',
            status: 'Failed',
            mode: 'error',
        });
        throw error;
    } finally {
        state.loadingDepth = Math.max(0, state.loadingDepth - 1);
        hideLoadingProgress();
    }
}

async function runProgressSteps(label, steps) {
    return withLoading(label, async (progress) => {
        const total = Math.max(steps.length, 1);
        for (let index = 0; index < steps.length; index += 1) {
            const step = steps[index];
            const stepText = `Step ${index + 1} of ${total}`;
            progress(Math.round((index / total) * 92) + 4, step.label, {
                detail: step.detail || `Starting ${step.label.toLowerCase()}.`,
                step: stepText,
            });
            await step.run();
            progress(Math.round(((index + 1) / total) * 92) + 4, step.label, {
                detail: step.detail || `${step.label} loaded.`,
                step: stepText,
            });
        }
    });
}

function formatDateTime(value) {
    if (!value) return '-';
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    return dt.toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}

function formatTimeOnly(value) {
    if (!value) return '-';
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function minutesFromClock(clock) {
    if (!clock) return 0;
    const [hours, minutes] = String(clock).split(':').map((value) => Number(value || 0));
    return (hours * 60) + minutes;
}

function minutesOfDay(value) {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return null;
    return (dt.getHours() * 60) + dt.getMinutes();
}

function minutesBetween(start, end) {
    const first = new Date(start);
    const last = new Date(end);
    if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return 0;
    return Math.max(0, Math.round((last.getTime() - first.getTime()) / 60000));
}

function validDateValue(value, attendanceDate = '') {
    if (!value) return '';
    const raw = String(value).trim();
    const clockOnly = /^\d{1,2}:\d{2}(:\d{2})?$/.test(raw);
    const normalized = clockOnly && attendanceDate ? `${attendanceDate}T${raw}` : raw;
    const dt = new Date(normalized);
    return Number.isNaN(dt.getTime()) ? '' : normalized;
}

function rowPunchTimes(row) {
    return [
        row.attendance_time,
        row.first_seen_at,
        row.last_seen_at,
        row.first_punch,
        row.last_punch,
        row.in_time,
        row.out_time,
    ].map((value) => validDateValue(value, row.attendance_date)).filter(Boolean);
}

function compareDateValues(a, b) {
    return new Date(a).getTime() - new Date(b).getTime();
}

function uniqueSortedTimes(times = []) {
    return [...new Set(times.filter(Boolean))].sort(compareDateValues);
}

function formatDuration(minutes) {
    const value = Math.max(0, Number(minutes || 0));
    const hours = Math.floor(value / 60);
    const mins = value % 60;
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function formatGps(row) {
    const lat = row.latitude ?? row.lat;
    const lng = row.longitude ?? row.lng;
    const accuracy = row.gps_accuracy_meters ?? row.gps_accuracy ?? null;
    const parts = [];
    if (lat !== null && lat !== undefined && lng !== null && lng !== undefined) {
        parts.push(`${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`);
    }
    if (accuracy !== null && accuracy !== undefined && accuracy !== '') {
        parts.push(`+/-${Number(accuracy).toFixed(1)}m`);
    }
    return parts.length ? parts.join('<br>') : '-';
}

function formatConfidence(value) {
    if (value === null || value === undefined || value === '') return '-';
    const numeric = Number(value);
    if (Number.isNaN(numeric)) return String(value);
    return `${Math.round(numeric * 100)}%`;
}

function personId(row) {
    return row.person_id || row.student_id || '';
}

function personName(row) {
    return row.person_name || row.student_name || personId(row) || 'Unknown Person';
}

function personType(row) {
    return row.person_type || (row.student_exists ? 'student' : 'unknown');
}

function personGroup(row) {
    return row.group_label || row.department || row.course || row.section || row.designation || '-';
}

function rules() {
    return {
        shiftStart: minutesFromClock(el.ruleShiftStart.value || '09:00'),
        shiftEnd: minutesFromClock(el.ruleShiftEnd.value || '16:30'),
        grace: Number(el.ruleGrace.value || 0),
        fullDayHours: Number(el.ruleFullDay.value || 7),
        halfDayHours: Number(el.ruleHalfDay.value || 3.5),
        hourlyRate: Number(el.ruleHourlyRate.value || 0),
        overtimeEnabled: true,
        lateDeductionPerMinute: Number(el.ruleLateDeduction?.value || 0),
        missingOutPolicy: el.ruleMissingOutPolicy?.value || 'review',
    };
}

function ruleForDailyRow(row) {
    const activeRules = state.payrollRules.filter((rule) => Number(rule.is_active ?? 1));
    const matched = activeRules.find((rule) => {
        const typeOk = !rule.person_type || rule.person_type === row.person_type;
        const groupOk = !rule.group_label || String(row.group || '').toLowerCase().includes(String(rule.group_label || '').toLowerCase());
        return typeOk && groupOk;
    }) || activeRules.find((rule) => !rule.person_type && !rule.group_label);
    if (!matched) return rules();
    return {
        shiftStart: minutesFromClock(matched.shift_start || '09:00'),
        shiftEnd: minutesFromClock(matched.shift_end || '16:30'),
        grace: Number(matched.grace_minutes ?? 10),
        fullDayHours: Number(matched.full_day_hours ?? 7),
        halfDayHours: Number(matched.half_day_hours ?? 3.5),
        hourlyRate: Number(matched.hourly_rate ?? 0),
        overtimeEnabled: Boolean(Number(matched.overtime_enabled ?? 1)),
        lateDeductionPerMinute: Number(matched.late_deduction_per_minute ?? 0),
        missingOutPolicy: matched.missing_out_policy || 'review',
    };
}

function duplicateKeys(rows) {
    const counts = new Map();
    rows.forEach((row) => {
        const key = `${row.attendance_date || ''}|${personId(row)}`;
        counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
}

function rapidRepeatCount(rows) {
    let count = 0;
    const sorted = uniqueSortedTimes(rows.flatMap(rowPunchTimes));
    sorted.forEach((time, index) => {
        if (index === 0) return;
        if (minutesBetween(sorted[index - 1], time) <= 2) count += 1;
    });
    return count;
}

function dayDecision(minutes, inTime, outTime, scanCount) {
    const config = rules();
    const workedHours = minutes / 60;
    const inMinutes = minutesOfDay(inTime);
    const outMinutes = minutesOfDay(outTime);
    if (!scanCount) return { label: 'Absent', tone: 'danger' };
    if (inTime && !outTime) return { label: 'Out Pending', tone: 'warn' };
    if (workedHours < config.halfDayHours) return { label: 'Short Day', tone: 'danger' };
    if (inMinutes !== null && inMinutes > config.shiftStart + config.grace) return { label: 'Late', tone: 'warn' };
    if (outMinutes !== null && outMinutes < config.shiftEnd) return { label: 'Early Exit', tone: 'warn' };
    return { label: 'On Time', tone: 'ok' };
}

function buildDailyRows() {
    const groups = new Map();
    state.records.forEach((row) => {
        const key = `${row.attendance_date || ''}|${personId(row)}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    });
    return [...groups.values()].map((items) => {
        const sorted = items.sort((a, b) => new Date(a.attendance_time) - new Date(b.attendance_time));
        const dayTimes = uniqueSortedTimes(sorted.flatMap(rowPunchTimes));
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        const inTime = dayTimes[0] || first.attendance_time;
        const outTime = dayTimes.length > 1 ? dayTimes[dayTimes.length - 1] : '';
        const scanCount = Math.max(sorted.length, dayTimes.length, Number(first.daily_scan_count || 0));
        const durationMinutes = outTime ? minutesBetween(inTime, outTime) : 0;
        const decision = dayDecision(durationMinutes, inTime, outTime, scanCount);
        const missingOut = Boolean(inTime && !outTime);
        return {
            key: `${first.attendance_date || ''}|${personId(first)}`,
            date: first.attendance_date || '',
            person_id: personId(first),
            person_name: personName(first),
            person_type: personType(first),
            group: personGroup(first),
            in_time: inTime,
            out_time: outTime,
            duration_minutes: durationMinutes,
            scan_count: scanCount,
            timeline: dayTimes.length ? dayTimes : sorted.map((row) => row.attendance_time),
            devices: [...new Set(sorted.map((row) => row.device_name || row.device_id).filter(Boolean))],
            low_confidence_count: sorted.filter((row) => Number(row.confidence_score || 0) < 0.6).length,
            missing_gps_count: sorted.filter((row) => row.latitude === null || row.latitude === undefined || row.longitude === null || row.longitude === undefined).length,
            rapid_repeat_count: rapidRepeatCount(sorted),
            source_rows: sorted,
            decision,
            missing_out: missingOut,
            warning: missingOut ? 'Single scan - Out time missing' : '',
        };
    }).sort((a, b) => `${b.date}${b.in_time}`.localeCompare(`${a.date}${a.in_time}`));
}

function buildPayrollRows() {
    return state.dailyRows
        .filter((row) => ['teacher', 'staff'].includes(row.person_type))
        .map((row) => {
            const config = ruleForDailyRow(row);
            const workedHours = row.duration_minutes / 60;
            const payableHours = Math.min(config.fullDayHours, workedHours);
            const overtimeHours = config.overtimeEnabled ? Math.max(0, workedHours - config.fullDayHours) : 0;
            const shortfallHours = Math.max(0, config.fullDayHours - workedHours);
            const inMinutes = minutesOfDay(row.in_time);
            const outMinutes = minutesOfDay(row.out_time);
            const lateMinutes = inMinutes === null ? 0 : Math.max(0, inMinutes - (config.shiftStart + config.grace));
            const earlyExitMinutes = outMinutes === null ? 0 : Math.max(0, config.shiftEnd - outMinutes);
            const lateDeduction = lateMinutes * (config.lateDeductionPerMinute || 0);
            const amount = Math.max(0, config.hourlyRate ? ((payableHours + overtimeHours) * config.hourlyRate) - lateDeduction : 0);
            const missingOutReview = config.missingOutPolicy === 'review' && !row.out_time;
            const approvalStage = workflowStageFor(row);
            const workflowReady = ['approved', 'payroll_locked', 'posted'].includes(approvalStage);
            const payrollLocked = ['payroll_locked', 'posted'].includes(approvalStage);
            const needsReview = !workflowReady || missingOutReview || row.low_confidence_count || row.rapid_repeat_count || row.person_type === 'unknown';
            return {
                ...row,
                worked_hours: workedHours,
                payable_hours: payableHours,
                overtime_hours: overtimeHours,
                shortfall_hours: shortfallHours,
                late_minutes: lateMinutes,
                early_exit_minutes: earlyExitMinutes,
                late_deduction: lateDeduction,
                rule_policy: config.missingOutPolicy,
                approval_stage: approvalStage || 'raw_logs',
                payroll_locked: payrollLocked,
                amount,
                payroll_status: needsReview ? 'Review' : 'Ready',
            };
        });
}

function workflowStageFor(row) {
    const exact = state.workflow.find((item) => item.attendance_date === row.date && item.student_id === row.person_id);
    if (exact) return exact.stage || 'raw_logs';
    const typeWide = state.workflow.find((item) => item.attendance_date === row.date && !item.student_id && (!item.person_type || item.person_type === row.person_type));
    if (typeWide) return typeWide.stage || 'raw_logs';
    const dayWide = state.workflow.find((item) => item.attendance_date === row.date && !item.student_id && !item.person_type);
    return dayWide?.stage || 'raw_logs';
}

function buildExceptions() {
    const issues = [];
    state.dailyRows.forEach((row) => {
        if (row.person_type === 'unknown') issues.push(exception('High', 'Unmatched ID', row, 'Create/fix ERP master data before posting attendance.'));
        if (row.missing_out) issues.push(exception('High', 'Missing Out Time', row, 'Ask user to check out or approve single-scan attendance.'));
        if (row.low_confidence_count) issues.push(exception('Medium', 'Low Confidence', row, 'Review face match before payroll/student attendance posting.'));
        if (row.rapid_repeat_count) issues.push(exception('Medium', 'Rapid Repeat Scan', row, 'Multiple scans within 2 minutes. Keep first as in-time and latest for audit.'));
        if (row.missing_gps_count) issues.push(exception('Low', 'Missing GPS', row, 'Check device permissions/location settings.'));
        if (row.decision.label === 'Late') issues.push(exception('Medium', 'Late Arrival', row, 'ERP can mark late minutes for HR/payroll review.'));
        if (row.decision.label === 'Early Exit') issues.push(exception('Medium', 'Early Exit', row, 'Review early exit before payroll lock.'));
    });
    state.devices.forEach((device) => {
        const lastSeen = new Date(device.last_seen_at || 0).getTime();
        const hoursOld = lastSeen ? (Date.now() - lastSeen) / 36e5 : 999;
        if (hoursOld > 24) {
            issues.push({
                severity: 'Medium',
                issue: 'Stale Device',
                date: '-',
                person_id: device.device_id || '-',
                person_name: device.device_name || 'Device',
                person_type: 'device',
                details: `Last seen ${formatDateTime(device.last_seen_at)}`,
                action: 'Open Android app and sync attendance logs.',
            });
        }
    });
    return issues;
}

function exception(severity, issue, row, action) {
    return {
        severity,
        issue,
        date: row.date,
        person_id: row.person_id,
        person_name: row.person_name,
        person_type: row.person_type,
        details: `${row.scan_count} scan(s), In ${formatTimeOnly(row.in_time)}, Out ${row.out_time ? formatTimeOnly(row.out_time) : 'Pending'}, ${formatDuration(row.duration_minutes)}`,
        action,
    };
}

function recomputeDerived() {
    state.dailyRows = buildDailyRows();
    state.payrollRows = buildPayrollRows();
    state.exceptions = buildExceptions();
}

function applyClientFilters() {
    let rows = [...state.rawRecords];
    const groupQuery = el.enableGroupFilter.checked ? el.filterGroup.value.trim().toLowerCase() : '';
    if (groupQuery) {
        rows = rows.filter((row) => [
            row.group_label,
            row.course,
            row.section,
            row.department,
            row.designation,
            personName(row),
        ].some((value) => String(value || '').toLowerCase().includes(groupQuery)));
    }
    if (el.filterIncludeLowConfidence.checked) {
        rows = rows.filter((row) => Number(row.confidence_score || 0) < 0.6);
    }
    if (el.filterOnlyDuplicates.checked) {
        const counts = duplicateKeys(rows);
        rows = rows.filter((row) => counts.get(`${row.attendance_date || ''}|${personId(row)}`) > 1);
    }
    state.records = rows;
    recomputeDerived();
}

function visibleAttendanceRows() {
    if (state.activeTab === 'all') return state.records;
    if (['student', 'teacher', 'staff', 'unknown'].includes(state.activeTab)) {
        return state.records.filter((row) => personType(row) === state.activeTab);
    }
    if (state.activeTab === 'low') return state.records.filter((row) => Number(row.confidence_score || 0) < 0.6);
    if (state.activeTab === 'duplicates') {
        const counts = duplicateKeys(state.records);
        return state.records.filter((row) => counts.get(`${row.attendance_date || ''}|${personId(row)}`) > 1);
    }
    return state.records;
}

function countByType(rows, type) {
    return rows.filter((row) => personType(row) === type).length;
}

function uniqueCount(rows, keyFn) {
    return new Set(rows.map(keyFn).filter(Boolean)).size;
}

function badge(label, tone = 'muted', icon = '') {
    return `<span class="badge ${tone}">${icon ? `<i class="ph ${icon}"></i>` : ''}${escapeHtml(label)}</span>`;
}

function personBadge(row) {
    const type = personType(row);
    const label = PERSON_TYPE_LABELS[type] || 'Unknown';
    return badge(label, type === 'unknown' ? 'warn' : 'ok', type === 'unknown' ? 'ph-warning-circle' : 'ph-check-circle');
}

function decisionBadge(decision) {
    const tone = decision.tone === 'danger' ? 'danger' : decision.tone === 'warn' ? 'warn' : 'ok';
    return badge(decision.label, tone);
}

function timelineHtml(times) {
    return `<div class="timeline">${times.slice(0, 10).map((time) => `<span>${escapeHtml(formatTimeOnly(time))}</span>`).join('')}${times.length > 10 ? `<span>+${times.length - 10}</span>` : ''}</div>`;
}

function updateSummary() {
    const rows = state.records;
    const visibleRows = visibleAttendanceRows();
    const latest = [...rows].sort((a, b) => new Date(b.attendance_time) - new Date(a.attendance_time))[0]?.attendance_time || null;
    el.metricRecords.textContent = number(rows.length);
    el.metricPeople.textContent = number(uniqueCount(rows, personId));
    el.metricStudents.textContent = number(countByType(rows, 'student'));
    el.metricTeachers.textContent = number(countByType(rows, 'teacher'));
    el.metricStaff.textContent = number(countByType(rows, 'staff'));
    el.metricUnmatched.textContent = number(countByType(rows, 'unknown'));
    el.metricDevices.textContent = number(uniqueCount(rows, (row) => row.device_id));
    el.metricLatest.textContent = latest ? formatDateTime(latest) : '--';
    el.metricRecordsNote.textContent = `${number(state.dailyRows.length)} daily In/Out rows derived`;
    el.metricLatestNote.textContent = latest ? 'Latest scan time in this view' : 'No timestamp available';
    el.metricUsers.textContent = number(state.users.length);
    el.metricDevicesTotal.textContent = number(state.devices.length);
    el.metricUsersNote.textContent = state.status?.latest_user_sync ? `Last face sync: ${formatDateTime(state.status.latest_user_sync)}` : 'Face templates stored in ERP database';
    el.metricDevicesTotalNote.textContent = state.status?.latest_record_time ? `Last device activity: ${formatDateTime(state.status.latest_record_time)}` : 'Devices known to the sync registry';
    el.resultCount.textContent = `${number(visibleRows.length)} row${visibleRows.length === 1 ? '' : 's'}`;
}

function renderPreview(row) {
    if (!row) {
        el.previewPanel.innerHTML = `
            <div class="record-card">
                <h3>No data yet</h3>
                <p>Choose filters and load records. The first row will be summarized here so you can inspect the sync payload at a glance.</p>
            </div>
        `;
        return;
    }
    const typeLabel = PERSON_TYPE_LABELS[personType(row)] || 'Unknown';
    const matchingDaily = state.dailyRows.find((item) => item.date === row.attendance_date && item.person_id === personId(row));
    el.previewPanel.innerHTML = `
        <div class="record-card">
            <h3>${escapeHtml(personName(row))}</h3>
            <p>
                <strong>ID:</strong> ${escapeHtml(personId(row) || '-')}<br>
                <strong>Type:</strong> ${escapeHtml(typeLabel)}<br>
                <strong>Group:</strong> ${escapeHtml(personGroup(row))}<br>
                <strong>Scan:</strong> ${escapeHtml(formatDateTime(row.attendance_time))}
            </p>
        </div>
        <div class="record-card">
            <h3>Daily In/Out</h3>
            <p>
                <strong>In:</strong> ${escapeHtml(formatTimeOnly(matchingDaily?.in_time))}<br>
                <strong>Out:</strong> ${escapeHtml(matchingDaily?.out_time ? formatTimeOnly(matchingDaily.out_time) : 'Pending')}<br>
                <strong>Duration:</strong> ${escapeHtml(formatDuration(matchingDaily?.duration_minutes || 0))}<br>
                <strong>Decision:</strong> ${escapeHtml(matchingDaily?.decision?.label || '-')}
            </p>
        </div>
        <div class="record-card">
            <h3>Sync Details</h3>
            <p>
                <strong>Device:</strong> ${escapeHtml(row.device_name || row.device_id || '-')}<br>
                <strong>Confidence:</strong> ${escapeHtml(formatConfidence(row.confidence_score))}<br>
                <strong>GPS:</strong> ${row.latitude !== null && row.latitude !== undefined ? escapeHtml(`${Number(row.latitude).toFixed(5)}, ${Number(row.longitude).toFixed(5)}`) : '-'}<br>
                <strong>ERP Match:</strong> ${personType(row) === 'unknown' ? 'No' : 'Yes'}
            </p>
        </div>
    `;
}

function renderRows() {
    const rows = visibleAttendanceRows();
    if (!rows.length) {
        el.recordsBody.innerHTML = '<tr><td colspan="13" class="empty">No attendance records found for this tab/filter.</td></tr>';
        renderPreview(null);
        updateSummary();
        return;
    }
    el.recordsBody.innerHTML = rows.map((row) => `
        <tr>
            <td>${escapeHtml(row.attendance_date || '')}</td>
            <td>${escapeHtml(formatTimeOnly(row.attendance_time))}</td>
            <td class="id-cell">${escapeHtml(personId(row) || '-')}</td>
            <td><strong>${escapeHtml(personName(row))}</strong></td>
            <td>${personBadge(row)}</td>
            <td>${escapeHtml(personGroup(row))}</td>
            <td>${escapeHtml(row.device_name || '-')}<br><span class="subtle">${escapeHtml(row.device_id || '-')}</span></td>
            <td>${escapeHtml(row.location_text || '-')}</td>
            <td>${formatGps(row)}</td>
            <td>${escapeHtml(formatConfidence(row.confidence_score))}</td>
            <td>${escapeHtml(row.remarks || row.sync_status || 'synced')}</td>
            <td><span class="badge muted wrap-anywhere">${escapeHtml(row.event_key || '-')}</span></td>
            <td><button class="btn secondary btn-correct-event" type="button" data-event-key="${escapeHtml(row.event_key || '')}"><i class="ph ph-pencil-simple"></i> Correct</button></td>
        </tr>
    `).join('');
    renderPreview(rows[0]);
    updateSummary();
}

function renderInOut() {
    el.inoutCount.textContent = `${number(state.dailyRows.length)} daily row${state.dailyRows.length === 1 ? '' : 's'}`;
    el.inoutBody.innerHTML = state.dailyRows.length ? state.dailyRows.map((row) => `
        <tr>
            <td>${escapeHtml(row.date)}</td>
            <td class="id-cell">${escapeHtml(row.person_id || '-')}</td>
            <td><strong>${escapeHtml(row.person_name)}</strong></td>
            <td>${badge(PERSON_TYPE_LABELS[row.person_type] || row.person_type, row.person_type === 'unknown' ? 'warn' : 'ok')}</td>
            <td>${escapeHtml(row.group)}</td>
            <td>${escapeHtml(formatTimeOnly(row.in_time))}</td>
            <td>${escapeHtml(row.out_time ? formatTimeOnly(row.out_time) : 'Pending')}</td>
            <td>${escapeHtml(formatDuration(row.duration_minutes))}</td>
            <td>${badge(`${row.scan_count} scan(s)`, row.scan_count > 1 ? 'blue' : 'warn')}</td>
            <td>${decisionBadge(row.decision)}</td>
            <td>${row.missing_out ? `${badge('Out missing', 'warn')}<br>` : ''}${timelineHtml(row.timeline)}</td>
        </tr>
    `).join('') : '<tr><td colspan="11" class="empty">No In/Out rows available.</td></tr>';
    const pending = state.dailyRows.filter((row) => row.missing_out).length;
    const multiple = state.dailyRows.filter((row) => row.scan_count > 1).length;
    el.inoutDigest.innerHTML = `
        <div class="record-card"><h3>${number(state.dailyRows.length)} Daily Rows</h3><p>Derived from ${number(state.records.length)} raw face logs.</p></div>
        <div class="record-card"><h3>${number(multiple)} Multiple Scan Days</h3><p>First scan is In Time and latest scan is Out Time; intermediate scans stay in the timeline.</p></div>
        <div class="record-card"><h3>${number(pending)} Out Pending</h3><p>Single-scan days need review before payroll or final attendance posting.</p></div>
    `;
}

function renderLive() {
    const inside = state.dailyRows.filter((row) => row.missing_out);
    const checkedOut = state.dailyRows.filter((row) => row.out_time);
    const late = state.dailyRows.filter((row) => row.decision.label === 'Late').length;
    el.liveCount.textContent = `${number(inside.length)} inside / out pending`;
    el.liveSummaryStrip.innerHTML = [
        ['Inside Campus', inside.length, 'blue'],
        ['Checked Out', checkedOut.length, 'ok'],
        ['Late Today', late, late ? 'warn' : 'ok'],
        ['Exceptions', state.exceptions.length, state.exceptions.length ? 'warn' : 'ok'],
    ].map(([label, value, tone]) => `<span class="summary-chip">${badge(`${label}: ${number(value)}`, tone)}</span>`).join('');
    el.liveList.innerHTML = inside.length ? inside.slice(0, 30).map((row) => `
        <div class="mini-item">
            <strong>${escapeHtml(row.person_name)} (${escapeHtml(row.person_id)})</strong>
            <div>${badge(PERSON_TYPE_LABELS[row.person_type] || row.person_type, row.person_type === 'unknown' ? 'warn' : 'ok')} ${decisionBadge(row.decision)}</div>
            <div class="subtle">In: ${escapeHtml(formatTimeOnly(row.in_time))} | Group: ${escapeHtml(row.group)}</div>
            <div class="subtle">Device: ${escapeHtml(row.devices.join(', ') || '-')}</div>
        </div>
    `).join('') : '<div class="empty">No one is currently pending checkout in the loaded result set.</div>';
    const latest = state.records.sort((a, b) => new Date(b.attendance_time) - new Date(a.attendance_time))[0];
    el.syncHealthPanel.innerHTML = `
        <div class="record-card"><h3>Latest Scan</h3><p>${escapeHtml(latest ? formatDateTime(latest.attendance_time) : '-')}</p></div>
        <div class="record-card"><h3>Devices Used</h3><p>${number(uniqueCount(state.records, (row) => row.device_id))} devices in current result, ${number(state.devices.length)} registered.</p></div>
        <div class="record-card"><h3>Face Registry</h3><p>${number(state.users.length)} registered templates available for sync to Android devices.</p></div>
    `;
}

function renderExceptions() {
    el.exceptionCount.textContent = `${number(state.exceptions.length)} issue${state.exceptions.length === 1 ? '' : 's'}`;
    el.exceptionsBody.innerHTML = state.exceptions.length ? state.exceptions.map((item) => `
        <tr>
            <td>${badge(item.severity, item.severity === 'High' ? 'danger' : item.severity === 'Medium' ? 'warn' : 'muted')}</td>
            <td><strong>${escapeHtml(item.issue)}</strong></td>
            <td>${escapeHtml(item.date)}</td>
            <td class="id-cell">${escapeHtml(item.person_id)}</td>
            <td>${escapeHtml(item.person_name)}</td>
            <td>${escapeHtml(PERSON_TYPE_LABELS[item.person_type] || item.person_type)}</td>
            <td>${escapeHtml(item.details)}</td>
            <td>${escapeHtml(item.action)}</td>
        </tr>
    `).join('') : '<tr><td colspan="8" class="empty">No exceptions in the loaded result set.</td></tr>';
    const high = state.exceptions.filter((item) => item.severity === 'High').length;
    const medium = state.exceptions.filter((item) => item.severity === 'Medium').length;
    el.exceptionDigest.innerHTML = `
        <div class="record-card"><h3>${number(high)} High Priority</h3><p>Resolve before payroll or final attendance posting.</p></div>
        <div class="record-card"><h3>${number(medium)} Medium Priority</h3><p>Review low confidence, late, early exit, and rapid repeat scans.</p></div>
        <div class="record-card"><h3>Approval Flow</h3><p>Use exceptions as the review queue before locking payroll-ready attendance.</p></div>
    `;
}

function renderPayroll() {
    const totals = state.payrollRows.reduce((acc, row) => {
        acc.payable += row.payable_hours;
        acc.ot += row.overtime_hours;
        acc.shortfall += row.shortfall_hours;
        acc.amount += row.amount;
        acc.review += row.payroll_status === 'Review' ? 1 : 0;
        return acc;
    }, { payable: 0, ot: 0, shortfall: 0, amount: 0, review: 0 });
    el.payrollCount.textContent = `${number(state.payrollRows.length)} payroll row${state.payrollRows.length === 1 ? '' : 's'}`;
    el.payrollSummaryStrip.innerHTML = [
        ['Payable Hours', number(totals.payable, 2), 'ok'],
        ['OT Hours', number(totals.ot, 2), totals.ot ? 'blue' : 'muted'],
        ['Shortfall Hours', number(totals.shortfall, 2), totals.shortfall ? 'warn' : 'ok'],
        ['Review Rows', totals.review, totals.review ? 'warn' : 'ok'],
        ['Amount Preview', number(totals.amount, 2), 'blue'],
    ].map(([label, value, tone]) => `<span class="summary-chip">${badge(`${label}: ${value}`, tone)}</span>`).join('');
    el.payrollBody.innerHTML = state.payrollRows.length ? state.payrollRows.map((row) => `
        <tr>
            <td>${escapeHtml(row.date)}</td>
            <td class="id-cell">${escapeHtml(row.person_id)}</td>
            <td><strong>${escapeHtml(row.person_name)}</strong></td>
            <td>${escapeHtml(PERSON_TYPE_LABELS[row.person_type] || row.person_type)}</td>
            <td>${escapeHtml(formatTimeOnly(row.in_time))}</td>
            <td>${escapeHtml(row.out_time ? formatTimeOnly(row.out_time) : 'Pending')}</td>
            <td>${number(row.worked_hours, 2)}</td>
            <td>${number(row.payable_hours, 2)}</td>
            <td>${number(row.overtime_hours, 2)}</td>
            <td>${number(row.shortfall_hours, 2)}</td>
            <td>${number(row.late_minutes)}</td>
            <td>${number(row.early_exit_minutes)}</td>
            <td>${number(row.amount, 2)}</td>
            <td>${badge(row.payroll_status, row.payroll_status === 'Review' ? 'warn' : 'ok')}<br><span class="subtle">${escapeHtml(String(row.approval_stage || 'raw_logs').replaceAll('_', ' '))}</span></td>
        </tr>
    `).join('') : '<tr><td colspan="14" class="empty">No teacher/staff payroll rows available in this result set.</td></tr>';
    el.payrollDigest.innerHTML = `
        <div class="record-card"><h3>Payroll Draft</h3><p>Face logs are converted into payable hours. Payroll packets use only rows that are Payroll Locked or Posted.</p></div>
        <div class="record-card"><h3>Rule Inputs</h3><p>Shift ${escapeHtml(el.ruleShiftStart.value)}-${escapeHtml(el.ruleShiftEnd.value)}, grace ${escapeHtml(el.ruleGrace.value)} min, full day ${escapeHtml(el.ruleFullDay.value)}h.</p></div>
        <div class="record-card"><h3>Exports</h3><p>Use Payroll CSV for salary processing, Daily In/Out for HR records, and Exceptions for approval follow-up.</p></div>
    `;
}

function facultyPostingGroups() {
    const groups = new Map();
    state.dailyRows
        .filter((row) => ['teacher', 'staff'].includes(row.person_type) && row.person_id && row.decision.label !== 'Short Day')
        .forEach((row) => {
            if (!groups.has(row.date)) groups.set(row.date, []);
            groups.get(row.date).push(row);
        });
    return [...groups.entries()].map(([date, rows]) => ({ date, rows }));
}

function studentPostingRows() {
    return state.dailyRows.filter((row) => row.person_type === 'student' && row.person_id);
}

function payrollPostingRows() {
    return state.payrollRows.filter((row) => row.payroll_status === 'Ready' && row.payroll_locked);
}

function studentPacketCsv(rows = studentPostingRows()) {
    return csv(rows, ['Date', 'Student ID', 'Student Name', 'Class / Section', 'In Time', 'Out Time', 'Duration Minutes', 'Face Decision', 'Suggested Status'], (row) => [
        row.date,
        row.person_id,
        row.person_name,
        row.group,
        formatTimeOnly(row.in_time),
        row.out_time ? formatTimeOnly(row.out_time) : '',
        row.duration_minutes,
        row.decision.label,
        row.decision.label === 'Short Day' ? 'Review' : 'Present',
    ]);
}

function payrollPostingSummaryText() {
    const rows = state.payrollRows;
    const ready = payrollPostingRows();
    const review = rows.filter((row) => row.payroll_status === 'Review');
    const totals = rows.reduce((acc, row) => {
        acc.payable += row.payable_hours;
        acc.ot += row.overtime_hours;
        acc.shortfall += row.shortfall_hours;
        acc.amount += row.amount;
        return acc;
    }, { payable: 0, ot: 0, shortfall: 0, amount: 0 });
    return [
        'Face Attendance Payroll Posting Summary',
        `Rows: ${rows.length}`,
        `Ready: ${ready.length}`,
        `Review: ${review.length}`,
        `Payable Hours: ${number(totals.payable, 2)}`,
        `Overtime Hours: ${number(totals.ot, 2)}`,
        `Shortfall Hours: ${number(totals.shortfall, 2)}`,
        `Amount Preview: ${number(totals.amount, 2)}`,
        '',
        'Use Export Payroll CSV for row-level salary processing.',
    ].join('\n');
}

function postingDateRange() {
    const dates = state.dailyRows.map((row) => row.date).filter(Boolean).sort();
    return {
        from: el.filterDateFrom.value || dates[0] || null,
        to: el.filterDateTo.value || dates[dates.length - 1] || dates[0] || null,
    };
}

function batchSummary(rows, readyRows = rows, reviewRows = []) {
    return {
        row_count: rows.length,
        ready_count: readyRows.length,
        review_count: reviewRows.length,
        total_payable_hours: rows.reduce((sum, row) => sum + Number(row.payable_hours || 0), 0),
        total_amount: rows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
        source: 'FaceAttendanceViewer',
        generated_at: new Date().toISOString(),
    };
}

function dailyRowPayload(row) {
    return {
        date: row.date,
        person_id: row.person_id,
        person_name: row.person_name,
        person_type: row.person_type,
        group: row.group,
        in_time: row.in_time,
        out_time: row.out_time,
        duration_minutes: row.duration_minutes,
        scan_count: row.scan_count,
        decision: row.decision.label,
        devices: row.devices,
    };
}

function payrollRowPayload(row) {
    return {
        ...dailyRowPayload(row),
        worked_hours: Number(row.worked_hours.toFixed(2)),
        payable_hours: Number(row.payable_hours.toFixed(2)),
        overtime_hours: Number(row.overtime_hours.toFixed(2)),
        shortfall_hours: Number(row.shortfall_hours.toFixed(2)),
        late_minutes: row.late_minutes,
        early_exit_minutes: row.early_exit_minutes,
        amount: Number(row.amount.toFixed(2)),
        payroll_status: row.payroll_status,
    };
}

function buildBatchPayload(batchType) {
    const { from, to } = postingDateRange();
    if (batchType === 'faculty_attendance') {
        const rows = facultyPostingGroups().flatMap((group) => group.rows);
        const reviewRows = rows.filter((row) => row.missing_out || row.low_confidence_count);
        return {
            batch_type: batchType,
            date_from: from,
            date_to: to,
            status: reviewRows.length ? 'review' : 'approved',
            notes: 'Faculty face attendance batch prepared from Face Attendance Viewer.',
            summary: batchSummary(rows, rows, reviewRows),
            rows: rows.map(dailyRowPayload),
        };
    }
    if (batchType === 'student_attendance') {
        const rows = studentPostingRows();
        const readyRows = rows.filter((row) => row.decision.label !== 'Short Day');
        const reviewRows = rows.filter((row) => row.decision.label === 'Short Day' || row.missing_out);
        return {
            batch_type: batchType,
            date_from: from,
            date_to: to,
            status: reviewRows.length ? 'review' : 'approved',
            notes: 'Student face attendance packet prepared for Student Attendance review.',
            summary: batchSummary(rows, readyRows, reviewRows),
            rows: rows.map(dailyRowPayload),
        };
    }
    if (batchType === 'payroll') {
        const rows = state.payrollRows;
        const readyRows = payrollPostingRows();
        const reviewRows = rows.filter((row) => row.payroll_status === 'Review');
        return {
            batch_type: batchType,
            date_from: from,
            date_to: to,
            status: reviewRows.length ? 'review' : 'locked',
            notes: 'Payroll-ready face attendance batch prepared for Faculty Payroll.',
            summary: batchSummary(rows, readyRows, reviewRows),
            rows: rows.map(payrollRowPayload),
        };
    }
    return {
        batch_type: 'exceptions',
        date_from: from,
        date_to: to,
        status: 'review',
        notes: 'Face attendance exception review batch.',
        summary: batchSummary(state.exceptions, [], state.exceptions),
        rows: state.exceptions,
    };
}

async function savePostingBatch(batchType) {
    await withLoading('Saving posting batch', async (progress) => {
        progress(18, 'Preparing posting batch');
        const payload = buildBatchPayload(batchType);
        if (!payload.rows.length) {
            showToast('No rows available for this batch.', 'error');
            return;
        }
        progress(58, 'Saving posting batch');
        const result = await apiClient.post('/face-attendance/posting-batches', payload);
        progress(82, 'Refreshing posting history');
        showToast(`Posting batch saved: #${result.batch_id}`, 'success');
        await loadPostingHistory();
    });
}

async function loadPostingHistory() {
    const result = await apiClient.get('/face-attendance/posting-batches?limit=20').catch(() => ({ batches: [] }));
    state.postingHistory = result.batches || [];
    renderPostingHistory();
}

function postingBatchActions(batch) {
    const status = String(batch.status || '').toLowerCase();
    const actions = [];
    if (status === 'draft' || status === 'review') {
        actions.push(['approved', 'Approve']);
    }
    if (status === 'approved') {
        actions.push(['locked', 'Lock']);
    }
    if (status === 'locked') {
        actions.push(['posted', 'Mark Posted']);
    }
    if (!actions.length) return '';
    return `
        <div class="batch-actions">
            ${actions.map(([nextStatus, label]) => `
                <button class="btn secondary" type="button" data-batch-action="${escapeHtml(nextStatus)}" data-batch-id="${escapeHtml(batch.id)}">
                    <i class="ph ph-check-circle"></i> ${escapeHtml(label)}
                </button>
            `).join('')}
        </div>
    `;
}

async function updatePostingBatchStatus(batchId, status) {
    if (!batchId || !status) return;
    await withLoading('Updating posting batch', async (progress) => {
        progress(30, `Marking batch ${status}`);
        const notes = `Marked ${status} from Face Attendance Posting Center.`;
        const result = await apiClient.put(`/face-attendance/posting-batches/${encodeURIComponent(batchId)}/status`, { status, notes });
        progress(78, 'Refreshing posting history');
        showToast(result.message || `Batch marked ${status}.`, 'success');
        await loadPostingHistory();
    });
}

function renderPostingHistory() {
    el.postingHistoryList.innerHTML = state.postingHistory.length ? state.postingHistory.map((batch) => `
        <div class="mini-item">
            <strong>#${escapeHtml(batch.id)} | ${escapeHtml(batch.batch_type || '-')} | ${escapeHtml(batch.status || '-')}</strong>
            <div class="subtle">${escapeHtml(batch.date_from || '-')} to ${escapeHtml(batch.date_to || '-')} | Rows ${number(batch.row_count)} | Ready ${number(batch.ready_count)} | Review ${number(batch.review_count)}</div>
            <div class="subtle">Payable ${number(batch.total_payable_hours, 2)}h | Amount ${number(batch.total_amount, 2)} | By ${escapeHtml(batch.created_by || '-')}</div>
            <div class="subtle">Created ${escapeHtml(formatDateTime(batch.created_at))} | Approved ${escapeHtml(formatDateTime(batch.approved_at))} | Locked ${escapeHtml(formatDateTime(batch.locked_at))} | Posted ${escapeHtml(formatDateTime(batch.posted_at))}</div>
            ${postingBatchActions(batch)}
        </div>
    `).join('') : '<div class="empty">No saved posting batches yet.</div>';
}

function workflowDate() {
    return el.filterDateFrom.value || new Date().toISOString().slice(0, 10);
}

async function loadConflicts() {
    const params = new URLSearchParams();
    if (el.filterDateFrom.value && el.filterDateFrom.value === el.filterDateTo.value) params.set('attendance_date', el.filterDateFrom.value);
    else {
        if (el.filterDateFrom.value) params.set('date_from', el.filterDateFrom.value);
        if (el.filterDateTo.value) params.set('date_to', el.filterDateTo.value);
    }
    const result = await apiClient.get(`/face-attendance/conflicts?${params.toString()}`).catch(() => ({ conflicts: [] }));
    state.conflicts = result.conflicts || [];
    renderConflicts();
}

function renderConflicts() {
    const counts = state.conflicts.reduce((acc, item) => {
        acc[item.severity || 'Unknown'] = (acc[item.severity || 'Unknown'] || 0) + 1;
        return acc;
    }, {});
    el.conflictDigest.innerHTML = [
        ['High', counts.High || 0, 'Resolve before approval'],
        ['Medium', counts.Medium || 0, 'Review before payroll'],
        ['Low', counts.Low || 0, 'Operational follow-up'],
    ].map(([label, value, note]) => `<div class="record-card"><h3>${escapeHtml(label)}: ${number(value)}</h3><p>${escapeHtml(note)}</p></div>`).join('');
    el.conflictsBody.innerHTML = state.conflicts.length ? state.conflicts.map((item) => {
        const row = item.row || {};
        return `
            <tr>
                <td>${badge(item.severity || '-', item.severity === 'High' ? 'danger' : item.severity === 'Medium' ? 'warn' : 'muted')}</td>
                <td><strong>${escapeHtml(item.type || '-')}</strong></td>
                <td>${escapeHtml(item.message || '-')}</td>
                <td>${escapeHtml(row.attendance_date || row.OnDate || '-')}</td>
                <td class="id-cell">${escapeHtml(row.student_id || row.FacultyID || '-')}</td>
                <td>${escapeHtml(row.person_name || row.student_name || row.FacultyName || '-')}</td>
                <td>${escapeHtml(row.device_name || row.device_id || row.first_punch || row.attendance_time || '-')}</td>
            </tr>
        `;
    }).join('') : '<tr><td colspan="7" class="empty">No conflicts found for the selected date range.</td></tr>';
}

async function loadWorkflow() {
    const params = new URLSearchParams();
    if (el.filterDateFrom.value) params.set('attendance_date', workflowDate());
    const result = await apiClient.get(`/face-attendance/workflow?${params.toString()}`).catch(() => ({ workflow: [], stages: {} }));
    state.workflow = result.workflow || [];
    recomputeDerived();
    renderWorkflow();
    renderPayroll();
    renderPosting();
}

function renderWorkflow() {
    const counts = state.workflow.reduce((acc, row) => {
        acc[row.stage || 'raw_logs'] = (acc[row.stage || 'raw_logs'] || 0) + 1;
        return acc;
    }, {});
    el.workflowDigest.innerHTML = ['raw_logs', 'reviewed', 'approved', 'payroll_locked', 'posted']
        .map((stage) => `<div class="record-card"><h3>${escapeHtml(stage.replaceAll('_', ' '))}: ${number(counts[stage] || 0)}</h3><p>${escapeHtml(stage === 'payroll_locked' ? 'Ready for salary processing.' : 'Workflow state audit is preserved.')}</p></div>`)
        .join('');
    el.workflowList.innerHTML = state.workflow.length ? state.workflow.map((row) => `
        <div class="mini-item">
            <strong>${escapeHtml(row.attendance_date || '-')} | ${escapeHtml(row.student_id || 'Full Day')} | ${escapeHtml(row.stage || 'raw_logs')}</strong>
            <div class="subtle">${escapeHtml(row.person_type || 'all')} | By ${escapeHtml(row.changed_by || '-')} | Updated ${escapeHtml(formatDateTime(row.updated_at))}</div>
            <div class="subtle">${escapeHtml(row.notes || '-')}</div>
        </div>
    `).join('') : '<div class="empty">No workflow transitions saved yet.</div>';
}

async function saveWorkflowStage() {
    const payload = {
        attendance_date: workflowDate(),
        student_id: el.workflowPersonId.value.trim(),
        person_type: el.workflowPersonType.value,
        stage: el.workflowStage.value,
        notes: el.workflowNotes.value.trim(),
    };
    const result = await apiClient.post('/face-attendance/workflow', payload);
    showToast(result.message || 'Workflow stage saved.', 'success');
    await Promise.all([loadWorkflow(), loadAudit()]);
}

async function loadAudit() {
    const result = await apiClient.get('/face-attendance/audit?limit=100').catch(() => ({ audit: [] }));
    state.audit = result.audit || [];
    renderAudit();
}

function renderAudit() {
    el.auditList.innerHTML = state.audit.length ? state.audit.map((row) => `
        <div class="mini-item">
            <strong>${escapeHtml(row.action || '-')} | ${escapeHtml(row.entity_type || '-')} | ${escapeHtml(row.entity_id || '-')}</strong>
            <div class="subtle">By ${escapeHtml(row.changed_by || '-')} | ${escapeHtml(formatDateTime(row.changed_at))}</div>
            <div class="subtle wrap-anywhere">${escapeHtml(row.details_json || row.after_json || '-')}</div>
        </div>
    `).join('') : '<div class="empty">No audit events yet.</div>';
}

function selectCorrectionEvent(eventKey) {
    state.selectedCorrectionEventKey = eventKey || '';
    const row = state.records.find((item) => item.event_key === eventKey);
    el.correctionEventTitle.textContent = row ? `${personName(row)} | ${eventKey}` : 'No event selected';
    if (row) {
        el.correctionInTime.value = formatTimeOnly(row.attendance_time).slice(0, 5);
        el.correctionStatus.value = '';
        el.correctionReason.value = '';
    }
    setActiveTab('audit');
}

async function saveCorrection() {
    if (!state.selectedCorrectionEventKey) {
        showToast('Select an attendance event first.', 'error');
        return;
    }
    const payload = {
        corrected_in_time: el.correctionInTime.value,
        corrected_out_time: el.correctionOutTime.value,
        corrected_status: el.correctionStatus.value.trim(),
        corrected_late_minutes: el.correctionLate.value ? Number(el.correctionLate.value) : null,
        reason: el.correctionReason.value.trim(),
    };
    if (!payload.reason) {
        showToast('Correction reason is required.', 'error');
        return;
    }
    const result = await apiClient.post(`/face-attendance/records/${encodeURIComponent(state.selectedCorrectionEventKey)}/correction`, payload);
    showToast(result.message || 'Correction saved.', 'success');
    await Promise.all([loadAudit(), loadConflicts()]);
}

function renderPosting() {
    const facultyGroups = facultyPostingGroups();
    const facultyRows = facultyGroups.flatMap((group) => group.rows);
    const students = studentPostingRows();
    const payrollReady = payrollPostingRows();
    const payrollReview = state.payrollRows.filter((row) => row.payroll_status === 'Review');
    const reviewRows = state.dailyRows.filter((row) => row.decision.label === 'Short Day' || row.missing_out || row.person_type === 'unknown');
    el.postingCount.textContent = `${number(facultyRows.length + students.length + payrollReady.length)} ready`;
    el.postingSummaryStrip.innerHTML = [
        ['Faculty Ready', facultyRows.length, facultyRows.length ? 'ok' : 'muted'],
        ['Student Packet Rows', students.length, students.length ? 'blue' : 'muted'],
        ['Payroll Ready', payrollReady.length, payrollReady.length ? 'ok' : 'muted'],
        ['Needs Review', reviewRows.length + payrollReview.length, (reviewRows.length + payrollReview.length) ? 'warn' : 'ok'],
    ].map(([label, value, tone]) => `<span class="summary-chip">${badge(`${label}: ${number(value)}`, tone)}</span>`).join('');

    const postRows = [
        ...facultyGroups.map((group) => ({
            type: 'Faculty Attendance',
            date: group.date,
            rows: group.rows.length,
            ready: group.rows.length,
            review: group.rows.filter((row) => row.missing_out || row.low_confidence_count).length,
            target: '/api/faculty-hrm/attendance/face/apply',
            status: 'Direct Apply Available',
        })),
        {
            type: 'Student Attendance Packet',
            date: `${el.filterDateFrom.value || '-'} to ${el.filterDateTo.value || '-'}`,
            rows: students.length,
            ready: students.filter((row) => row.decision.label !== 'Short Day').length,
            review: students.filter((row) => row.decision.label === 'Short Day' || row.missing_out).length,
            target: 'StudentAttendance.html',
            status: 'Export / Review',
        },
        {
            type: 'Payroll Packet',
            date: `${el.filterDateFrom.value || '-'} to ${el.filterDateTo.value || '-'}`,
            rows: state.payrollRows.length,
            ready: payrollReady.length,
            review: payrollReview.length,
            target: 'FacultyPayroll.html',
            status: 'Export / Review',
        },
    ];
    el.postingBody.innerHTML = postRows.length ? postRows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.type)}</strong></td>
            <td>${escapeHtml(row.date)}</td>
            <td>${number(row.rows)}</td>
            <td>${badge(number(row.ready), row.ready ? 'ok' : 'muted')}</td>
            <td>${badge(number(row.review), row.review ? 'warn' : 'ok')}</td>
            <td>${escapeHtml(row.target)}</td>
            <td>${badge(row.status, row.status.includes('Direct') ? 'blue' : 'muted')}</td>
        </tr>
    `).join('') : '<tr><td colspan="7" class="empty">No posting rows available.</td></tr>';
    el.postingDigest.innerHTML = `
        <div class="record-card"><h3>Faculty Direct Posting</h3><p>Uses the existing faculty face attendance apply API per selected date.</p></div>
        <div class="record-card"><h3>Student Packet</h3><p>Exports present/review rows for Student Attendance because student posting needs class and section confirmation.</p></div>
        <div class="record-card"><h3>Payroll Packet</h3><p>Exports ready payroll rows with payable, overtime, shortfall, late, and early-exit values.</p></div>
    `;
    renderPostingHistory();
}

async function applyFacultyAttendance() {
    await withLoading('Applying faculty attendance', async (progress) => {
        const groups = facultyPostingGroups();
        if (!groups.length) {
            showToast('No faculty/staff face attendance rows are ready to apply.', 'error');
            return;
        }
        let updated = 0, pendingCorrections = 0;
        for (let index = 0; index < groups.length; index += 1) {
            const group = groups[index];
            progress(Math.round((index / groups.length) * 82) + 10, `Applying ${group.date}`);
            const facultyIds = [...new Set(group.rows.map((row) => row.person_id).filter(Boolean))];
            const register = await apiClient.get(`/faculty-hrm/attendance/day?on_date=${encodeURIComponent(group.date)}`);
            const result = await apiClient.post('/faculty-hrm/attendance/face/apply', {
                on_date: group.date,
                faculty_ids: facultyIds,
                expected_revision: register.revision,
                reason: "Apply recorded faculty face attendance evidence",
            });
            if(result.queued) { showToast("Face application queued offline; not saved yet.", "warning"); return; }
            updated += Number(result.updated || result.written || 0);
            pendingCorrections += (result.correction_ids || []).length;
        }
        showToast(`Applied faculty face attendance for ${updated} record(s); ${pendingCorrections} conflicts require attendance correction approval.`, 'success');
    });
}

function renderDevices(devices) {
    el.deviceCount.textContent = `${number(devices.length)} device${devices.length === 1 ? '' : 's'}`;
    el.deviceList.innerHTML = devices.length ? devices.map((device) => `
        <div class="mini-item">
            <strong>${escapeHtml(device.device_name || device.device_id || 'Unknown Device')}</strong>
            <div class="subtle">${badge(device.health_status || 'Healthy', device.health_status === 'Healthy' ? 'ok' : device.health_status === 'Failed Logs' ? 'danger' : 'warn')} ${escapeHtml(device.device_id || '-')}</div>
            <div class="subtle">Last seen: ${escapeHtml(formatDateTime(device.last_seen_at))}</div>
            <div class="subtle">Device: ${escapeHtml([device.device_manufacturer, device.device_model].filter(Boolean).join(' ') || '-')}</div>
            <div class="subtle">Android: ${escapeHtml(device.android_version || '-')} | App: ${escapeHtml(device.app_version || '-')}</div>
            <div class="subtle">Today scans: ${escapeHtml(String(device.today_scans || 0))} | Total logs: ${escapeHtml(String(device.total_logs || 0))}</div>
            <div class="subtle">Pending: ${escapeHtml(String(device.pending_logs || 0))} | Failed: ${escapeHtml(String(device.failed_logs || 0))} | Seen ${escapeHtml(String(device.hours_since_seen ?? '-'))}h ago</div>
            <div class="subtle">Battery: ${escapeHtml(device.battery_level || '-')} | Network: ${escapeHtml(device.network_type || '-')} | IP: ${escapeHtml(device.last_sync_ip || '-')}</div>
            ${device.is_duplicate_device_name ? '<div class="subtle">Duplicate device name detected.</div>' : ''}
        </div>
    `).join('') : '<div class="empty">No synced devices yet.</div>';
}

function renderUsers(users) {
    el.userCount.textContent = `${number(users.length)} registered face${users.length === 1 ? '' : 's'}`;
    el.userList.innerHTML = users.length ? users.slice(0, 100).map((user) => `
        <div class="mini-item">
            <strong>${escapeHtml(user.person_name || user.name || user.id || 'Unknown Person')}</strong>
            <div>${personBadge(user)}</div>
            <div class="subtle">${escapeHtml(user.person_id || user.id || '-')}</div>
            <div class="subtle">${escapeHtml(user.group_label || user.department || user.designation || '-')}</div>
            <div class="subtle">Embedding length: ${escapeHtml(String(user.embedding_length || 0))}</div>
            <div class="subtle">Source: ${escapeHtml(user.source_device_name || user.source_device_id || '-')}</div>
            <div class="subtle">Synced: ${escapeHtml(formatDateTime(user.last_synced_at))}</div>
            <div class="toolbar">
                <button
                    class="btn danger compact btn-remove-face"
                    type="button"
                    data-person-id="${escapeHtml(user.person_id || user.id || '')}"
                    data-person-name="${escapeHtml(user.person_name || user.name || user.id || 'Unknown Person')}"
                ><i class="ph ph-trash"></i> Remove Face</button>
            </div>
        </div>
    `).join('') : '<div class="empty">No face templates synced yet.</div>';
}

async function removeRegisteredFace(personId, personName, button) {
    const id = String(personId || '').trim();
    if (!id) {
        showToast('Unable to remove this face because the person ID is missing.', 'error');
        return;
    }
    const confirmed = window.confirm(
        `Remove the registered face for ${personName || id} (${id}) from the server?\n\n`
        + 'Attendance history will be kept. This person must register their face again before face attendance can identify them.'
    );
    if (!confirmed) return;

    button.disabled = true;
    button.innerHTML = '<i class="ph ph-spinner-gap"></i> Removing...';
    try {
        const result = await apiClient.delete(`/face-attendance/users/${encodeURIComponent(id)}`);
        showToast(result.message || 'Registered face removed.', 'success');
        await Promise.all([loadUsers(), loadStatus(), loadFaceDuplicates(), loadAudit()]);
    } finally {
        if (button.isConnected) {
            button.disabled = false;
            button.innerHTML = '<i class="ph ph-trash"></i> Remove Face';
        }
    }
}

async function loadFaceDuplicates() {
    const result = await apiClient.get('/face-attendance/users/duplicates').catch(() => ({ duplicate_groups: [] }));
    state.faceDuplicates = result.duplicate_groups || [];
    renderFaceDuplicates();
}

function renderFaceDuplicates() {
    el.faceDuplicatesList.innerHTML = state.faceDuplicates.length ? state.faceDuplicates.map((group) => `
        <div class="mini-item">
            <strong>${number(group.duplicate_count)} IDs share one face hash</strong>
            <div class="subtle wrap-anywhere">${escapeHtml(group.face_hash || '-')}</div>
            ${(group.users || []).map((user) => `
                <div class="subtle">${escapeHtml(user.person_name || user.name || user.id)} | ${escapeHtml(user.person_id || user.id)} | ${escapeHtml(user.person_type || '-')} | ${escapeHtml(user.source_device_name || user.source_device_id || '-')}</div>
            `).join('')}
        </div>
    `).join('') : '<div class="empty">No duplicate face hashes detected.</div>';
}

async function loadPayrollRules() {
    const result = await apiClient.get('/face-attendance/payroll-rules').catch(() => ({ rules: [] }));
    state.payrollRules = result.rules || [];
    renderPayrollRules();
    recomputeDerived();
    renderPayroll();
    renderPosting();
}

function renderPayrollRules() {
    el.payrollRulesList.innerHTML = state.payrollRules.length ? state.payrollRules.map((rule) => `
        <div class="mini-item">
            <strong>${escapeHtml(rule.rule_name || 'Rule')} | ${escapeHtml(rule.person_type || 'all')} | ${escapeHtml(rule.group_label || 'all groups')}</strong>
            <div class="subtle">Shift ${escapeHtml(rule.shift_start || '-')} - ${escapeHtml(rule.shift_end || '-')} | Grace ${number(rule.grace_minutes)} min | Full ${number(rule.full_day_hours, 2)}h | Half ${number(rule.half_day_hours, 2)}h</div>
            <div class="subtle">Rate ${number(rule.hourly_rate, 2)} | Late deduction ${number(rule.late_deduction_per_minute, 2)}/min | Missing out: ${escapeHtml(rule.missing_out_policy || 'review')}</div>
        </div>
    `).join('') : '<div class="empty">No saved payroll rules yet. Current input values are used as default.</div>';
}

async function savePayrollRule() {
    const payload = {
        rule_name: el.ruleName.value.trim() || 'Default',
        person_type: el.rulePersonType.value,
        group_label: el.ruleGroupLabel.value.trim(),
        shift_start: el.ruleShiftStart.value || '09:00',
        shift_end: el.ruleShiftEnd.value || '16:30',
        grace_minutes: Number(el.ruleGrace.value || 0),
        full_day_hours: Number(el.ruleFullDay.value || 7),
        half_day_hours: Number(el.ruleHalfDay.value || 3.5),
        hourly_rate: Number(el.ruleHourlyRate.value || 0),
        overtime_enabled: el.ruleOvertimeEnabled.checked,
        late_deduction_per_minute: Number(el.ruleLateDeduction.value || 0),
        missing_out_policy: el.ruleMissingOutPolicy.value || 'review',
        is_active: true,
    };
    const result = await apiClient.post('/face-attendance/payroll-rules', payload);
    showToast(result.message || 'Shift/payroll rule saved.', 'success');
    await Promise.all([loadPayrollRules(), loadAudit()]);
}

function renderReports() {
    const rows = visibleAttendanceRows();
    const cards = [
        ['Visible Raw Records', rows.length],
        ['Daily In/Out Rows', state.dailyRows.length],
        ['Inside / Out Pending', state.dailyRows.filter((row) => row.missing_out).length],
        ['Multiple Scan Days', state.dailyRows.filter((row) => row.scan_count > 1).length],
        ['Payroll Ready Rows', state.payrollRows.filter((row) => row.payroll_status === 'Ready').length],
        ['Payroll Review Rows', state.payrollRows.filter((row) => row.payroll_status === 'Review').length],
        ['Exceptions', state.exceptions.length],
        ['Low Confidence Scans', state.records.filter((row) => Number(row.confidence_score || 0) < 0.6).length],
    ];
    el.reportsGrid.innerHTML = cards.map(([label, value]) => `
        <article class="report-card">
            <span>${escapeHtml(label)}</span>
            <strong>${number(value)}</strong>
        </article>
    `).join('');
}

function renderAllViews() {
    renderRows();
    renderInOut();
    renderLive();
    renderExceptions();
    renderConflicts();
    renderPayroll();
    renderWorkflow();
    renderPosting();
    renderAudit();
    renderReports();
    updateSummary();
}

function setActiveTab(tab) {
    state.activeTab = tab;
    el.tabs.forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
    const isAttendanceTab = ['all', 'student', 'teacher', 'staff', 'unknown', 'low', 'duplicates'].includes(tab);
    el.attendanceSection.hidden = !isAttendanceTab;
    el.liveSection.hidden = tab !== 'live';
    el.inoutSection.hidden = tab !== 'inout';
    el.exceptionsSection.hidden = tab !== 'exceptions';
    el.conflictsSection.hidden = tab !== 'conflicts';
    el.payrollSection.hidden = tab !== 'payroll';
    el.workflowSection.hidden = tab !== 'workflow';
    el.postingSection.hidden = tab !== 'posting';
    el.devicesSection.hidden = tab !== 'devices';
    el.registrySection.hidden = tab !== 'registry';
    el.auditSection.hidden = tab !== 'audit';
    el.reportsSection.hidden = tab !== 'reports' && tab !== 'dashboard';
    el.rulesSection.hidden = tab !== 'rules';
    if (isAttendanceTab) {
        el.recordsTitle.textContent = TAB_LABELS[tab] || 'Attendance';
        el.recordsDescription.textContent = {
            unknown: 'IDs scanned by Android devices that were not found in student/faculty ERP master data.',
            low: 'Scans below 60% confidence that should be reviewed before trusting the match.',
            duplicates: 'People scanned more than once on the same date. Use first scan as in-time and latest scan as out-time.',
        }[tab] || 'Facial attendance events synced from Android devices and resolved by ERP ID.';
        renderRows();
    }
    if (tab === 'live') renderLive();
    if (tab === 'inout') renderInOut();
    if (tab === 'exceptions') renderExceptions();
    if (tab === 'conflicts') renderConflicts();
    if (tab === 'payroll') renderPayroll();
    if (tab === 'workflow') renderWorkflow();
    if (tab === 'posting') renderPosting();
    if (tab === 'audit') renderAudit();
    if (tab === 'reports' || tab === 'dashboard') renderReports();
    updateSummary();
}

async function loadStatus() {
    state.status = await apiClient.get('/face-attendance/status');
    updateSummary();
}

async function loadDevices() {
    const result = await apiClient.get('/face-attendance/devices/health').catch(() => apiClient.get('/face-attendance/devices'));
    state.devices = result.devices || [];
    renderDevices(state.devices);
    recomputeDerived();
    renderExceptions();
    updateSummary();
}

async function loadUsers() {
    const result = await apiClient.get('/face-attendance/users?include_embeddings=false&limit=500');
    state.users = result.users || [];
    renderUsers(state.users);
    updateSummary();
}

async function loadRecords(progress = () => {}) {
    progress(12, 'Preparing attendance filters');
    const params = new URLSearchParams();
    if (el.enableDateFilter.checked) {
        if (el.filterDateFrom.value && el.filterDateFrom.value === el.filterDateTo.value) {
            params.set('attendance_date', el.filterDateFrom.value);
        } else {
            if (el.filterDateFrom.value) params.set('date_from', el.filterDateFrom.value);
            if (el.filterDateTo.value) params.set('date_to', el.filterDateTo.value);
        }
    }
    if (el.enableTimeFilter.checked && el.filterTimeFrom.value) params.set('time_from', el.filterTimeFrom.value);
    if (el.enableTimeFilter.checked && el.filterTimeTo.value) params.set('time_to', el.filterTimeTo.value);
    if (el.enablePersonFilter.checked && el.filterPerson.value.trim()) params.set('student_id', el.filterPerson.value.trim());
    if (el.enableTypeFilter.checked && el.filterPersonType.value) params.set('person_type', el.filterPersonType.value);
    if (el.enableDeviceFilter.checked && el.filterDevice.value.trim()) params.set('device_id', el.filterDevice.value.trim());
    params.set('limit', el.filterLimit.value || '100');
    progress(45, 'Fetching attendance records');
    const result = await apiClient.get(`/face-attendance/records?${params.toString()}`);
    state.rawRecords = result.records || [];
    progress(72, 'Applying attendance filters');
    applyClientFilters();
    progress(88, 'Rendering attendance dashboard');
    renderAllViews();
}

async function loadViewerData() {
    await runProgressSteps('Loading Face Attendance', [
        { label: 'Loading sync status', run: loadStatus },
        { label: 'Loading device registry', run: loadDevices },
        { label: 'Loading face registry', run: loadUsers },
        { label: 'Detecting duplicate faces', run: loadFaceDuplicates },
        { label: 'Loading payroll rules', run: loadPayrollRules },
        { label: 'Loading posting history', run: loadPostingHistory },
        { label: 'Loading conflicts', run: loadConflicts },
        { label: 'Loading workflow', run: loadWorkflow },
        { label: 'Loading audit trail', run: loadAudit },
        { label: 'Loading attendance records', run: () => loadRecords(() => {}) },
    ]);
}

function clearFilters() {
    el.enableDateFilter.checked = false;
    el.enableTimeFilter.checked = false;
    el.enablePersonFilter.checked = false;
    el.enableTypeFilter.checked = false;
    el.enableGroupFilter.checked = false;
    el.enableDeviceFilter.checked = false;
    el.filterDateFrom.value = '';
    el.filterDateTo.value = '';
    el.filterTimeFrom.value = '';
    el.filterTimeTo.value = '';
    el.filterPerson.value = '';
    el.filterPersonType.value = '';
    el.filterGroup.value = '';
    el.filterDevice.value = '';
    el.filterLimit.value = '100';
    el.filterIncludeLowConfidence.checked = false;
    el.filterOnlyDuplicates.checked = false;
    setQuickRange('');
}

function isoDate(date) {
    return date.toISOString().slice(0, 10);
}

function setDateRange(from, to) {
    el.filterDateFrom.value = from || '';
    el.filterDateTo.value = to || from || '';
}

function setQuickRange(range) {
    el.quickRanges.forEach((checkbox) => {
        checkbox.checked = checkbox.value === range;
    });
}

function applyQuickRange(range) {
    el.enableDateFilter.checked = true;
    const today = new Date();
    const start = new Date(today);
    if (range === 'today') setDateRange(isoDate(today), isoDate(today));
    else if (range === 'yesterday') {
        start.setDate(today.getDate() - 1);
        setDateRange(isoDate(start), isoDate(start));
    } else if (range === '7days') {
        start.setDate(today.getDate() - 6);
        setDateRange(isoDate(start), isoDate(today));
    } else if (range === 'month') {
        start.setDate(1);
        setDateRange(isoDate(start), isoDate(today));
    }
    setQuickRange(range);
}

function csv(rows, headers, mapRow) {
    return [headers, ...rows.map(mapRow)]
        .map((line) => line.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(','))
        .join('\n');
}

function rawRowsCsv(rows) {
    return csv(rows, ['Date', 'Time', 'ID', 'Name', 'Type', 'Group', 'Device', 'Location', 'GPS', 'Confidence', 'Remarks', 'Event Key'], (row) => [
        row.attendance_date || '',
        formatTimeOnly(row.attendance_time),
        personId(row),
        personName(row),
        PERSON_TYPE_LABELS[personType(row)] || 'Unknown',
        personGroup(row),
        row.device_name || row.device_id || '',
        row.location_text || '',
        formatGps(row).replaceAll('<br>', ' '),
        formatConfidence(row.confidence_score),
        row.remarks || row.sync_status || '',
        row.event_key || '',
    ]);
}

function dailyRowsCsv(rows) {
    return csv(rows, ['Date', 'ID', 'Name', 'Type', 'Group', 'In Time', 'Out Time', 'Duration Minutes', 'Scan Count', 'Decision', 'Warning', 'Devices'], (row) => [
        row.date,
        row.person_id,
        row.person_name,
        PERSON_TYPE_LABELS[row.person_type] || row.person_type,
        row.group,
        formatTimeOnly(row.in_time),
        row.out_time ? formatTimeOnly(row.out_time) : '',
        row.duration_minutes,
        row.scan_count,
        row.decision.label,
        row.warning || '',
        row.devices.join(' | '),
    ]);
}

function payrollRowsCsv(rows) {
    return csv(rows, ['Date', 'ID', 'Name', 'Type', 'Group', 'In Time', 'Out Time', 'Worked Hours', 'Payable Hours', 'Overtime Hours', 'Shortfall Hours', 'Late Minutes', 'Early Exit Minutes', 'Amount Preview', 'Status'], (row) => [
        row.date,
        row.person_id,
        row.person_name,
        PERSON_TYPE_LABELS[row.person_type] || row.person_type,
        row.group,
        formatTimeOnly(row.in_time),
        row.out_time ? formatTimeOnly(row.out_time) : '',
        row.worked_hours.toFixed(2),
        row.payable_hours.toFixed(2),
        row.overtime_hours.toFixed(2),
        row.shortfall_hours.toFixed(2),
        row.late_minutes,
        row.early_exit_minutes,
        row.amount.toFixed(2),
        row.payroll_status,
    ]);
}

function exceptionRowsCsv(rows) {
    return csv(rows, ['Severity', 'Issue', 'Date', 'ID', 'Name', 'Type', 'Details', 'Suggested Action'], (row) => [
        row.severity,
        row.issue,
        row.date,
        row.person_id,
        row.person_name,
        row.person_type,
        row.details,
        row.action,
    ]);
}

function downloadCsv(filename, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

async function copyVisibleRows() {
    const text = state.activeTab === 'inout'
        ? dailyRowsCsv(state.dailyRows)
        : state.activeTab === 'payroll'
            ? payrollRowsCsv(state.payrollRows)
            : state.activeTab === 'exceptions'
                ? exceptionRowsCsv(state.exceptions)
                : rawRowsCsv(visibleAttendanceRows());
    await navigator.clipboard.writeText(text);
    showToast('Visible attendance report copied.', 'success');
}

function bindEvents() {
    el.tabs.forEach((button) => button.addEventListener('click', () => setActiveTab(button.dataset.tab)));
    el.btnLoad.addEventListener('click', () => withLoading('Loading attendance records', (progress) => loadRecords(progress)).catch((error) => showToast(error.message || 'Failed to load attendance.', 'error')));
    el.btnRefresh.addEventListener('click', () => loadViewerData().catch((error) => showToast(error.message || 'Failed to refresh face attendance data.', 'error')));
    el.btnClear.addEventListener('click', () => {
        clearFilters();
        withLoading('Loading attendance records', (progress) => loadRecords(progress)).catch((error) => showToast(error.message || 'Failed to load attendance.', 'error'));
    });
    el.btnCopy.addEventListener('click', () => copyVisibleRows().catch((error) => showToast(error.message || 'Copy failed.', 'error')));
    el.btnExport.addEventListener('click', () => downloadCsv(`facial-attendance-raw-${new Date().toISOString().slice(0, 10)}.csv`, rawRowsCsv(visibleAttendanceRows())));
    el.btnExportDaily.addEventListener('click', () => downloadCsv(`facial-attendance-inout-${new Date().toISOString().slice(0, 10)}.csv`, dailyRowsCsv(state.dailyRows)));
    el.btnExportPayroll.addEventListener('click', () => downloadCsv(`facial-attendance-payroll-${new Date().toISOString().slice(0, 10)}.csv`, payrollRowsCsv(state.payrollRows)));
    el.btnExportExceptions.addEventListener('click', () => downloadCsv(`facial-attendance-exceptions-${new Date().toISOString().slice(0, 10)}.csv`, exceptionRowsCsv(state.exceptions)));
    el.btnPrintReport.addEventListener('click', () => window.print());
    el.btnSaveFacultyBatch.addEventListener('click', () => savePostingBatch('faculty_attendance').catch((error) => showToast(error.message || 'Unable to save faculty batch.', 'error')));
    el.btnApplyFaculty.addEventListener('click', () => applyFacultyAttendance().catch((error) => showToast(error.message || 'Faculty attendance apply failed.', 'error')));
    el.btnSaveStudentBatch.addEventListener('click', () => savePostingBatch('student_attendance').catch((error) => showToast(error.message || 'Unable to save student batch.', 'error')));
    el.btnSavePayrollBatch.addEventListener('click', () => savePostingBatch('payroll').catch((error) => showToast(error.message || 'Unable to save payroll batch.', 'error')));
    el.btnCopyStudentPacket.addEventListener('click', async () => {
        await navigator.clipboard.writeText(studentPacketCsv());
        showToast('Student attendance packet copied.', 'success');
    });
    el.btnExportStudentPacket.addEventListener('click', () => downloadCsv(`facial-attendance-student-packet-${new Date().toISOString().slice(0, 10)}.csv`, studentPacketCsv()));
    el.btnCopyPayrollSummary.addEventListener('click', async () => {
        await navigator.clipboard.writeText(payrollPostingSummaryText());
        showToast('Payroll posting summary copied.', 'success');
    });
    el.btnRefreshPostingHistory.addEventListener('click', () => withLoading('Loading posting history', async (progress) => {
        progress(55, 'Fetching posting history');
        await loadPostingHistory();
    }).catch((error) => showToast(error.message || 'Unable to load posting history.', 'error')));
    el.btnRefreshConflicts.addEventListener('click', () => withLoading('Loading conflicts', async (progress) => {
        progress(55, 'Fetching conflict resolver');
        await loadConflicts();
    }).catch((error) => showToast(error.message || 'Unable to load conflicts.', 'error')));
    el.btnRefreshWorkflow.addEventListener('click', () => loadWorkflow().catch((error) => showToast(error.message || 'Unable to load workflow.', 'error')));
    el.btnSaveWorkflow.addEventListener('click', () => saveWorkflowStage().catch((error) => showToast(error.message || 'Unable to save workflow stage.', 'error')));
    document.querySelectorAll('.workflow-quick').forEach((button) => {
        button.addEventListener('click', () => {
            el.workflowStage.value = button.dataset.stage;
            el.workflowPersonId.value = '';
            saveWorkflowStage().catch((error) => showToast(error.message || 'Unable to save workflow stage.', 'error'));
        });
    });
    el.btnRefreshAudit.addEventListener('click', () => loadAudit().catch((error) => showToast(error.message || 'Unable to load audit trail.', 'error')));
    el.btnSaveCorrection.addEventListener('click', () => saveCorrection().catch((error) => showToast(error.message || 'Unable to save correction.', 'error')));
    el.btnRefreshFaceDuplicates.addEventListener('click', () => loadFaceDuplicates().catch((error) => showToast(error.message || 'Unable to detect duplicate faces.', 'error')));
    el.userList.addEventListener('click', (event) => {
        const button = event.target.closest('.btn-remove-face');
        if (!button) return;
        removeRegisteredFace(button.dataset.personId, button.dataset.personName, button)
            .catch((error) => showToast(error.message || 'Unable to remove registered face.', 'error'));
    });
    el.btnSavePayrollRule.addEventListener('click', () => savePayrollRule().catch((error) => showToast(error.message || 'Unable to save payroll rule.', 'error')));
    el.recordsBody.addEventListener('click', (event) => {
        const button = event.target.closest('.btn-correct-event');
        if (!button) return;
        selectCorrectionEvent(button.dataset.eventKey);
    });
    el.postingHistoryList.addEventListener('click', (event) => {
        const button = event.target.closest('[data-batch-action]');
        if (!button) return;
        updatePostingBatchStatus(button.dataset.batchId, button.dataset.batchAction)
            .catch((error) => showToast(error.message || 'Unable to update posting batch.', 'error'));
    });
    el.filterGroup.addEventListener('input', () => {
        if (el.filterGroup.value.trim()) el.enableGroupFilter.checked = true;
        applyClientFilters();
        renderAllViews();
    });
    [el.filterIncludeLowConfidence, el.filterOnlyDuplicates].forEach((node) => node.addEventListener('change', () => {
        applyClientFilters();
        renderAllViews();
    }));
    el.filterPersonType.addEventListener('change', () => {
        if (el.filterPersonType.value) el.enableTypeFilter.checked = true;
        const selectedTab = el.filterPersonType.value || 'all';
        if (['student', 'teacher', 'staff', 'unknown'].includes(selectedTab)) setActiveTab(selectedTab);
    });
    el.quickRanges.forEach((checkbox) => checkbox.addEventListener('change', () => {
        if (checkbox.checked) applyQuickRange(checkbox.value);
        else {
            setQuickRange('');
            el.enableDateFilter.checked = false;
        }
    }));
    [
        el.enableGroupFilter,
        el.enableDateFilter,
        el.enableTimeFilter,
        el.enablePersonFilter,
        el.enableTypeFilter,
        el.enableDeviceFilter,
    ].forEach((checkbox) => checkbox.addEventListener('change', () => {
        applyClientFilters();
        renderAllViews();
    }));
    [el.ruleShiftStart, el.ruleShiftEnd, el.ruleGrace, el.ruleFullDay, el.ruleHalfDay, el.ruleHourlyRate].forEach((node) => {
        node.addEventListener('input', () => {
            recomputeDerived();
            renderAllViews();
        });
    });
    [
        [el.filterPerson, el.enablePersonFilter],
        [el.filterDevice, el.enableDeviceFilter],
        [el.filterTimeFrom, el.enableTimeFilter],
        [el.filterTimeTo, el.enableTimeFilter],
        [el.filterDateFrom, el.enableDateFilter],
        [el.filterDateTo, el.enableDateFilter],
    ].forEach(([input, checkbox]) => input.addEventListener('input', () => {
        if (input.value) checkbox.checked = true;
    }));
}

document.addEventListener('DOMContentLoaded', async () => {
    applyQuickRange('today');
    bindEvents();
    setActiveTab('dashboard');
    try {
        await loadViewerData();
    } catch (error) {
        showToast(error.message || 'Failed to initialize viewer.', 'error');
    }
});
