/* Statistics.js */
import { setCurrentAcademicYearField, getCurrentAcademicYearCached, apiClient, getTodayIsoDate, loadDependentSections } from './common/common.js';

let matrixGridApi;
let birthdayGridApi;
let genderChart;
let categoryChart;
const commandCharts = {};
const textGridApis = {};
const STATS_LAYOUT_KEY = 'statistics_dashboard_layout_v2';
let commandCenterData = null;
let overviewData = null;
let statisticsRequest = 0;

const TEXT_GRID_IDS = [
    'categoryTextGrid',
    'subCategoryTextGrid',
    'seatTypeTextGrid',
    'courseTextGrid',
    'sectionTextGrid',
    'courseSectionTextGrid',
    'categoryExtendedGrid',
    'subCategoryExtendedGrid',
    'seatTypeExtendedGrid',
    'religionGrid',
    'courseExtendedGrid',
    'courseSectionExtendedGrid',
    'genderTextGrid',
    'hostlerTextGrid',
];

document.addEventListener('DOMContentLoaded', async () => {
    // Initial Load
    initTabs();
    initSubtabs();
    initGrids();
    await loadInitialStats();
    await loadFilterOptions();
    bindCommandCenterControls();
    await loadCommandCenter();

    // Default Dates
    const today = getTodayIsoDate();
    document.getElementById('mat-date').value = today;
    document.getElementById('bd-date').value = today;

    document.getElementById('sel-course').addEventListener('change', async (e) => {
        const course = e.target.value;
        const sections = await loadDependentSections(course);
        populateSelect('sel-section', sections);
        updateSegmentStats();
    });
    document.getElementById('sel-section').addEventListener('change', updateSegmentStats);
    document.getElementById('btn-calc-matrix').addEventListener('click', calculateMatrix);
    document.getElementById('bd-date').addEventListener('change', updateBirthdays);
    document.getElementById('btn-export-matrix')?.addEventListener('click', exportMatrixCsv);
    
    // Auto-load birthdays on init
    updateBirthdays();
});

function formatCurrency(amount) {
    const numeric = Number(amount || 0);
    return new Intl.NumberFormat('en-IN', {
        maximumFractionDigits: 0,
    }).format(numeric);
}

function formatNumber(value) {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(value || 0));
}

function formatPercent(value) {
    return `${Number(value || 0).toFixed(1)}%`;
}

function initTabs() {
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(btn => {
        btn.onclick = () => {
            tabs.forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            
            btn.classList.add('active');
            const target = btn.dataset.tab;
            document.getElementById(target).classList.add('active');
            setTimeout(resizeAllCharts, 60);
        };
    });
}

function initSubtabs() {
    const buttons = document.querySelectorAll('.subtab-btn');
    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            const parentTab = btn.dataset.parentTab;
            const target = btn.dataset.subtab;
            document.querySelectorAll(`.subtab-btn[data-parent-tab="${parentTab}"]`).forEach(node => node.classList.remove('active'));
            document.querySelectorAll(`#${parentTab} .subtab-content`).forEach(node => node.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(target)?.classList.add('active');
            setTimeout(resizeAllCharts, 60);
        });
    });
}

function initGrids() {
    const matrixGridDiv = document.querySelector('#matrixGrid');
    matrixGridApi = agGrid.createGrid(matrixGridDiv, {
        columnDefs: [{ headerName: "Age", field: "age", pinned: 'left', width: 100 }],
        defaultColDef: { sortable: true, resizable: true, filter: true, width: 150 },
        rowData: []
    });

    const bdGridDiv = document.querySelector('#bdGrid');
    birthdayGridApi = agGrid.createGrid(bdGridDiv, {
        columnDefs: [
            { headerName: "ID", field: "Stud_ID", width: 100 },
            { headerName: "Name", field: "Stud_Name", flex: 1 },
            { headerName: "Course", field: "Course", width: 150 },
            { headerName: "Section", field: "Section", width: 100 },
            { headerName: "Birthday", field: "DOB", width: 150 }
        ],
        defaultColDef: { resizable: true, sortable: true },
        rowData: []
    });

    TEXT_GRID_IDS.forEach((gridId) => {
        const gridDiv = document.getElementById(gridId);
        if (!gridDiv) return;
        textGridApis[gridId] = agGrid.createGrid(gridDiv, {
            columnDefs: [
                { headerName: 'Name', field: 'label', flex: 1, minWidth: 75 },
                { headerName: 'Count', field: 'count', width: 70, minWidth: 60, sort: 'desc' },
                { headerName: 'Share %', field: 'percentage', width: 75, minWidth: 65 },
            ],
            defaultColDef: {
                resizable: true,
                sortable: true,
            },
            rowData: [],
            animateRows: true,
        });
    });
}

async function loadInitialStats() {
    try {
        const res = await apiClient.get('/stats/dashboard');
        if (res.status === 'success') {
            const data = res.data;
            overviewData = data;
            document.getElementById('stat-total-students').textContent = data.total_students;
            document.getElementById('stat-males').textContent = data.total_males;
            document.getElementById('stat-females').textContent = data.total_females;
            document.getElementById('stat-hostlers').textContent = data.total_hostlers;
            document.getElementById('stat-last-id').textContent = data.last_student_id;
            document.getElementById('stat-last-adm').textContent = data.last_admission_id || data.last_admn_no;
            document.getElementById('stat-day-scholars').textContent = data.total_day_scholars ?? 0;
            document.getElementById('stat-fee-realized').textContent = formatCurrency(data.fee_realized);
            document.getElementById('stat-open-tickets').textContent = data.open_tickets ?? 0;
            document.getElementById('stat-unread-notices').textContent = data.unread_notices ?? 0;
            document.getElementById('stat-total-courses').textContent = data.total_courses ?? 0;
            
            initGenderChart(data.total_males, data.total_females);
            initCategoryChart(data.categories);
            renderDistributionBoards(data);
        }
    } catch (e) { console.error(e); }
}

function initGenderChart(males, females) {
    const ctx = document.getElementById('genderChart');
    if (genderChart) genderChart.destroy();
    
    genderChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Male', 'Female'],
            datasets: [{
                data: [males, females],
                backgroundColor: ['#3b82f6', '#ec4899'],
                borderWidth: 0,
                hoverOffset: 10
            }]
        },
        options: {
            plugins: {
                legend: { position: 'bottom', labels: { font: { family: 'Outfit', weight: 'bold' } } }
            },
            maintainAspectRatio: false
        }
    });
}

function initCategoryChart(categories) {
    const ctx = document.getElementById('categoryChart');
    if (categoryChart) categoryChart.destroy();
    const labels = Object.keys(categories);
    const data = Object.values(categories);
    
    categoryChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Students',
                data: data,
                backgroundColor: '#8b5cf6',
                borderRadius: 8
            }]
        },
        options: {
            indexAxis: 'y',
            plugins: { legend: { display: false } },
            scales: { x: { grid: { display: false } }, y: { grid: { display: false } } },
            maintainAspectRatio: false
        }
    });
}

function mapCountsToRows(countMap) {
    const entries = Object.entries(countMap || {});
    const total = entries.reduce((sum, [, count]) => sum + Number(count || 0), 0);
    return entries
        .map(([label, count]) => ({
            label: label || 'Unknown',
            count: Number(count || 0),
            percentage: total > 0 ? Number(((Number(count || 0) / total) * 100).toFixed(2)) : 0,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function setGridRows(gridId, countMap, badgeId = null) {
    const rows = mapCountsToRows(countMap);
    const grid = textGridApis[gridId];
    if (grid) {
        grid.setGridOption('rowData', rows);
        setTimeout(() => {
            try {
                grid.sizeColumnsToFit();
            } catch (_) {
                // ignored for hidden grids; they will size when visible later
            }
        }, 50);
    }
    if (badgeId) {
        const node = document.getElementById(badgeId);
        if (node) node.textContent = `${rows.length} groups`;
    }
}

function renderDistributionBoards(data) {
    setGridRows('categoryTextGrid', data.categories, 'category-total');
    setGridRows('subCategoryTextGrid', data.sub_categories, 'subcategory-total');
    setGridRows('seatTypeTextGrid', data.seat_types, 'seat-type-total');
    setGridRows('courseTextGrid', data.courses, 'course-total');
    setGridRows('sectionTextGrid', data.sections, 'section-total');
    setGridRows('courseSectionTextGrid', data.course_sections, 'course-section-total');

    setGridRows('categoryExtendedGrid', data.categories);
    setGridRows('subCategoryExtendedGrid', data.sub_categories);
    setGridRows('seatTypeExtendedGrid', data.seat_types);
    setGridRows('religionGrid', data.religions);
    setGridRows('courseExtendedGrid', data.courses);
    setGridRows('courseSectionExtendedGrid', data.course_sections);
    setGridRows('genderTextGrid', { Male: data.total_males, Female: data.total_females });
    setGridRows('hostlerTextGrid', data.hostler_split);
}

async function loadFilterOptions() {
    try {
        // Use existing search filters endpoint
        const res = await apiClient.get('/search/filters');
        if (res.status === 'success') {
            const courses = res.filters.courses;
            populateSelect('sel-course', courses);
            populateSelect('stats-course-filter', courses);
            populateSelect('mat-category', res.filters.categories);
        }
    } catch (e) { console.error(e); }
    try {
        setCurrentAcademicYearField('stats-academic-year', await getCurrentAcademicYearCached());
    } catch (e) {
        console.warn('Academic year lookup unavailable', e);
        throw e;
    }
}

function populateSelect(id, items) {
    const select = document.getElementById(id);
    if (!select) return;
    const firstOption = select.options[0].text;
    select.innerHTML = `<option value="">${firstOption}</option>`;
    items.forEach(item => {
        if (!item) return;
        const opt = document.createElement('option');
        opt.value = item;
        opt.textContent = item;
        select.appendChild(opt);
    });
}

function bindCommandCenterControls() {
    document.getElementById('stats-refresh-btn')?.addEventListener('click', async () => { await loadInitialStats(); await loadCommandCenter(); });
    document.getElementById('stats-export-pdf')?.addEventListener('click', () => window.print());
    document.getElementById('stats-export-excel')?.addEventListener('click', exportCommandCenterCsv);
    document.getElementById('stats-academic-year')?.addEventListener('change', loadCommandCenter);
    document.getElementById('stats-course-filter')?.addEventListener('change', async (event) => {
        const sections = await loadDependentSections(event.target.value);
        populateSelect('stats-section-filter', sections);
        await loadCommandCenter();
    });
    document.getElementById('stats-section-filter')?.addEventListener('change', loadCommandCenter);
    document.getElementById('stats-range-filter')?.addEventListener('change', loadCommandCenter);
    document.getElementById('stats-compact-mode')?.addEventListener('change', (event) => {
        document.body.classList.toggle('stats-compact', event.target.checked);
    });
    document.getElementById('stats-save-layout')?.addEventListener('click', () => {
        const layout = {
            compact: Boolean(document.getElementById('stats-compact-mode')?.checked),
            range: document.getElementById('stats-range-filter')?.value || '30',
        };
        localStorage.setItem(STATS_LAYOUT_KEY, JSON.stringify(layout));
        alert('Statistics layout saved for this browser.');
    });
    document.getElementById('stats-preview-admin')?.addEventListener('click', () => {
        document.querySelector('.tab-btn[data-tab="tab-operations"]')?.click();
    });

    try {
        const saved = JSON.parse(localStorage.getItem(STATS_LAYOUT_KEY) || '{}');
        // Historical ranges are unavailable in the current API.
        if (saved.compact) {
            document.getElementById('stats-compact-mode').checked = true;
            document.body.classList.add('stats-compact');
        }
    } catch (_) {
        // ignore old layout values
    }
}

async function loadCommandCenter() {
    const request = ++statisticsRequest;
    const params = new URLSearchParams();
    const academicYear = document.getElementById('stats-academic-year')?.value || '';
    const course = document.getElementById('stats-course-filter')?.value || '';
    const section = document.getElementById('stats-section-filter')?.value || '';
    if (academicYear) params.set('academic_year', academicYear);
    if (course) params.set('course', course);
    if (section) params.set('section', section);
    try {
        const res = await apiClient.get(`/stats/command-center?${params.toString()}`);
        if (request !== statisticsRequest) return;
        commandCenterData = res;
        renderCommandCenter(res);
        renderOverview(res);
        const updated = document.getElementById('stats-updated-at');
        if (updated) updated.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    } catch (error) {
        console.error(error);
        document.getElementById("overview-error").textContent = "Live statistics could not be refreshed. Any previously loaded values may be out of date.";
        ['operations-metric-grid', 'academic-metric-grid', 'admission-metric-grid', 'campus-system-grid', 'actionFeatureGrid'].forEach((id) => {
            const node = document.getElementById(id);
            if (node) node.innerHTML = `<div class="glass-panel p-4 stats-error">Unable to load statistics: ${escapeHtml(error.message || 'Unknown error')}</div>`;
        });
    }
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderCommandCenter(data) {
    const m = data.metrics || {};
    renderMetricGrid('operations-metric-grid', [
        metric('Student Strength', m.students?.total, 'ph-users-three', 'Total active students', 'blue'),
        metric('Male Students', m.students?.male, 'ph-gender-male', 'Gender-wise student count', 'purple'),
        metric('Female Students', m.students?.female, 'ph-gender-female', 'Gender-wise student count', 'pink'),
        metric('Archived / Withdrawn', m.students?.archived, 'ph-archive', 'Withdrawn or archived records', 'orange'),
        metric('Fee Collected', formatCurrency(m.fees?.collected), 'ph-currency-inr', 'Collection in selected year', 'teal'),
        metric('Fee Pending', formatCurrency(m.fees?.pending), 'ph-warning', 'Pending fee estimate', 'rose'),
        metric('Collection Rate', formatPercent(m.fees?.collection_rate), 'ph-gauge', 'Assigned vs collected fee', 'emerald'),
        metric('Today Absent', m.attendance?.today_absent, 'ph-calendar-x', 'Today absent entries', 'indigo'),
        metric('Attendance %', formatPercent(m.attendance?.overall_percentage), 'ph-calendar-check', 'Today attendance health', 'cyan'),
        metric('Data Quality Score', formatPercent(m.quality?.score), 'ph-shield-check', 'Required-field completion', 'gold'),
    ]);

    renderMetricGrid('academic-metric-grid', [
        metric('Average Marks', m.exams?.average_marks, 'ph-chart-line-up', 'Exam performance overview', 'blue'),
        metric('Marks Records', m.exams?.marks_records, 'ph-exam', 'Marks entered', 'purple'),
        metric('Grade Records', m.exams?.grade_records, 'ph-medal', 'Grade rows available', 'gold'),
        metric('Needs Attention', m.exams?.needs_attention, 'ph-warning-circle', 'Absent/weak records', 'rose'),
        metric('Attendance Records', m.attendance?.records, 'ph-list-checks', 'Attendance ledger rows', 'teal'),
        metric('Low Attendance Warning', m.attendance?.low_attendance, 'ph-bell-ringing', 'Students needing follow-up', 'orange'),
    ]);

    renderMetricGrid('admission-metric-grid', [
        metric('Total Leads', m.admissions?.total_leads, 'ph-funnel', 'Admissions pipeline size', 'blue'),
        metric('Open Leads', m.admissions?.open, 'ph-folder-open', 'Leads still open', 'indigo'),
        metric('Won', m.admissions?.won, 'ph-trophy', 'Converted admissions', 'emerald'),
        metric('Lost', m.admissions?.lost, 'ph-x-circle', 'Lost leads', 'rose'),
        metric('Conversion Rate', formatPercent(m.admissions?.conversion_rate), 'ph-chart-pie-slice', 'Won / total leads', 'gold'),
        metric('Overdue Follow-ups', m.admissions?.overdue_followups, 'ph-clock-countdown', 'Follow-ups requiring action', 'orange'),
    ]);

    renderMetricGrid('campus-system-grid', [
        metric('Faculty', m.campus?.faculty, 'ph-chalkboard-teacher', 'Faculty strength', 'blue'),
        metric('Faculty Leaves', m.campus?.faculty_leaves, 'ph-airplane-tilt', 'Leave requests', 'orange'),
        metric('Transport Routes', m.campus?.transport_routes, 'ph-bus', 'Route coverage', 'indigo'),
        metric('Hostel Occupancy', m.campus?.hostel_occupancy, 'ph-bed', 'Hostel student profiles', 'teal'),
        metric('Open Grievances', m.campus?.open_grievances, 'ph-chat-teardrop-text', 'Pending grievance tickets', 'rose'),
        metric('Visitors Today', m.campus?.visitors_today, 'ph-identification-badge', 'Today visitor entries', 'purple'),
        metric('Backend', m.system?.backend_status, 'ph-heartbeat', 'Backend status', 'emerald'),
        metric('DB', m.system?.db_status, 'ph-database', 'Database connection', 'emerald'),
        metric('Last Backup', m.system?.last_backup?.updated_at || m.system?.backup_status, 'ph-hard-drives', 'Backup status', 'gold'),
        metric('Disk Free', `${m.system?.disk_free_gb || 0} GB`, 'ph-disc', 'Available server disk', 'cyan'),
        metric('Log Errors', m.system?.backend_errors + m.system?.frontend_errors, 'ph-bug', 'Recent backend/frontend errors', 'rose'),
        metric('Failed API Calls', m.system?.failed_api_calls, 'ph-plugs-connected-x', 'Frontend failed API logs', 'orange'),
    ]);

    renderCharts(data);
    renderRecentActivity(data.recent_activity || []);
    renderDataQuality(m.quality || {});
    renderList('lostReasonList', data.charts?.lost_reasons || {}, 'No lost reason data.');
    renderParentCommunication(m.parents || {});
    renderAcademicInsights(m);
    renderSystemDetails(m);
    renderActionCenter(m);
}

function metric(title, value, icon, note, color) {
    return { title, value: value ?? 0, icon, note, color };
}

function renderMetricGrid(containerId, metrics) {
    const host = document.getElementById(containerId);
    if (!host) return;
    host.innerHTML = metrics.map((item) => `
        <article class="feature-metric-card accent-${escapeHtml(item.color || 'blue')}">
            <span class="feature-metric-card__icon"><i class="ph ${escapeHtml(item.icon)}"></i></span>
            <div>
                <strong>${escapeHtml(item.value)}</strong>
                <span>${escapeHtml(item.title)}</span>
                <small>${escapeHtml(item.note)}</small>
            </div>
        </article>
    `).join('');
}

function renderCharts(data) {
    const charts = data.charts || {};
    chartFromMap('classStrengthChart', 'bar', charts.class_strength, '#2563eb');
    chartFromMap('paymentModeChart', 'doughnut', charts.payment_modes, ['#2563eb', '#0f766e', '#d97706', '#be123c', '#7c3aed']);
    chartFromValues('attendanceHealthChart', ['Present %', 'Absent %'], [data.metrics?.attendance?.overall_percentage || 0, Math.max(0, 100 - (data.metrics?.attendance?.overall_percentage || 0))], 'doughnut', ['#16a34a', '#dc2626']);
    chartFromValues('examOverviewChart', ['Average Marks', 'Needs Attention'], [data.metrics?.exams?.average_marks || 0, data.metrics?.exams?.needs_attention || 0], 'bar', ['#2563eb', '#f97316']);
    chartFromMap('leadStageChart', 'bar', charts.lead_stages, '#7c3aed');
    chartFromMap('leadSourceChart', 'doughnut', charts.lead_sources, ['#2563eb', '#059669', '#d97706', '#be123c', '#0891b2']);
    chartFromValues('systemHealthChart', ['Disk Free', 'Disk Used'], [data.metrics?.system?.disk_free_gb || 0, Math.max((data.metrics?.system?.disk_total_gb || 0) - (data.metrics?.system?.disk_free_gb || 0), 0)], 'doughnut', ['#16a34a', '#64748b']);
    chartFromValues('campusMixChart', ['Faculty', 'Routes', 'Hostel', 'Grievances', 'Events'], [
        data.metrics?.campus?.faculty || 0,
        data.metrics?.campus?.transport_routes || 0,
        data.metrics?.campus?.hostel_occupancy || 0,
        data.metrics?.campus?.open_grievances || 0,
        data.metrics?.campus?.events || 0,
    ], 'bar', ['#2563eb', '#0891b2', '#0f766e', '#be123c', '#7c3aed']);
}

function chartFromMap(canvasId, type, countMap = {}, colors = '#2563eb') {
    const labels = Object.keys(countMap || {});
    const values = Object.values(countMap || {});
    chartFromValues(canvasId, labels.length ? labels : ['No data'], labels.length ? values : [0], type, colors);
}

function chartFromValues(canvasId, labels, values, type, colors) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    if (commandCharts[canvasId]) commandCharts[canvasId].destroy();
    commandCharts[canvasId] = new Chart(canvas, {
        type,
        data: {
            labels,
            datasets: [{
                data: values,
                backgroundColor: Array.isArray(colors) ? colors : labels.map(() => colors),
                borderRadius: type === 'bar' ? 8 : 0,
                borderWidth: 0,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom' } },
            scales: type === 'bar' ? { y: { beginAtZero: true, grid: { color: '#e2e8f0' } }, x: { grid: { display: false } } } : {},
        },
    });
}

function resizeAllCharts() {
    Object.values(commandCharts).forEach((chart) => chart?.resize?.());
    genderChart?.resize?.();
    categoryChart?.resize?.();
}

function renderRecentActivity(items) {
    const host = document.getElementById('recentActivityList');
    if (!host) return;
    host.innerHTML = items.map((item) => `
        <div class="stats-list-row">
            <span>${escapeHtml(item.kind)}</span>
            <strong>${escapeHtml(item.label)}</strong>
            <b>${escapeHtml(item.value)}</b>
        </div>
    `).join('');
}

function renderDataQuality(quality) {
    const host = document.getElementById('dataQualityPanel');
    if (!host) return;
    const missing = Object.entries(quality.missing || {});
    host.innerHTML = `
        <div class="quality-score">
            <strong>${formatPercent(quality.score || 0)}</strong>
            <span>Data quality score</span>
        </div>
        <div class="stats-list">
            ${missing.map(([label, count]) => `<div class="stats-list-row"><span>${escapeHtml(label)}</span><b>${formatNumber(count)}</b></div>`).join('')}
            <div class="stats-list-row"><span>Duplicate student phones</span><b>${formatNumber(quality.duplicate_students || 0)}</b></div>
            <div class="stats-list-row"><span>Duplicate parent contacts</span><b>${formatNumber(quality.duplicate_parents || 0)}</b></div>
        </div>
    `;
}

function renderList(containerId, countMap, emptyText) {
    const host = document.getElementById(containerId);
    if (!host) return;
    const rows = mapCountsToRows(countMap);
    host.innerHTML = rows.length
        ? rows.map((row) => `<div class="stats-list-row"><span>${escapeHtml(row.label)}</span><b>${formatNumber(row.count)}</b></div>`).join('')
        : `<div class="stats-empty">${escapeHtml(emptyText)}</div>`;
}

function renderParentCommunication(parentMetrics) {
    const host = document.getElementById('parentCommunicationList');
    if (!host) return;
    const rows = {
        'Parent logins': parentMetrics.parent_logins || 0,
        'Unread parent notifications': parentMetrics.unread_notifications || 0,
        'Failed messages retry queue': parentMetrics.failed_messages || 0,
        'Duplicate parent contacts': parentMetrics.duplicate_parents || 0,
    };
    renderList('parentCommunicationList', rows, 'No parent communication data.');
}

function renderAcademicInsights(metrics) {
    const host = document.getElementById('academic-insight-grid');
    if (!host) return;
    const cards = [
        ['Class-wise average marks', `${metrics.exams?.average_marks || 0}`, 'ph-chart-line-up'],
        ['Subject-wise weak performance', `${metrics.exams?.needs_attention || 0} attention rows`, 'ph-warning-circle'],
        ['Top performers list', 'Use Marks Analysis drilldown', 'ph-trophy'],
        ['Needs-attention list', 'Review absents and low scores', 'ph-first-aid-kit'],
        ['Monthly attendance trend', `${metrics.attendance?.records || 0} records`, 'ph-calendar-dots'],
        ['Low attendance warning list', `${metrics.attendance?.low_attendance || 0} warning rows`, 'ph-bell'],
    ];
    renderFeatureCards(host, cards);
}

function renderSystemDetails(metrics) {
    const host = document.getElementById('systemDetailGrid');
    if (!host) return;
    const backup = metrics.system?.last_backup || {};
    const cards = [
        ['Backend status', metrics.system?.backend_status || 'Unknown', 'ph-heartbeat'],
        ['DB connection', metrics.system?.db_status || 'Unknown', 'ph-database'],
        ['Backup status', `${backup.status || 'Unknown'} ${backup.updated_at || ''}`, 'ph-hard-drives'],
        ['Last restore', metrics.system?.last_restore || 'No restore recorded', 'ph-clock-counter-clockwise'],
        ['Log errors', `${metrics.system?.backend_errors || 0} backend, ${metrics.system?.frontend_errors || 0} frontend`, 'ph-bug'],
        ['Failed API calls', `${metrics.system?.failed_api_calls || 0}`, 'ph-plugs-connected-x'],
    ];
    renderFeatureCards(host, cards);
}

function renderActionCenter(metrics) {
    const host = document.getElementById('actionFeatureGrid');
    if (!host) return;
    const cards = [
        ['Export statistics to PDF/Excel', 'Use the top-right export buttons.', 'ph-file-arrow-down'],
        ['Date range / class / section filters', 'Use the filter strip above the tabs.', 'ph-funnel'],
        ['Saved dashboard layout', 'Save compact mode and preferred range.', 'ph-floppy-disk'],
        ['Fee pending drilldown', `${formatCurrency(metrics.fees?.pending || 0)} pending`, 'ph-currency-inr'],
        ['Admissions follow-up queue', `${metrics.admissions?.overdue_followups || 0} overdue follow-ups`, 'ph-phone-call'],
        ['Parent notification tracking', `${metrics.parents?.unread_notifications || 0} unread`, 'ph-bell-ringing'],
        ['Failed message retry dashboard', `${metrics.parents?.failed_messages || 0} failed`, 'ph-arrow-clockwise'],
        ['Student duplicate detection', `${metrics.quality?.duplicate_students || 0} duplicate contact groups`, 'ph-copy'],
        ['Parent duplicate detection', `${metrics.quality?.duplicate_parents || 0} duplicate contact groups`, 'ph-users-three'],
        ['Data quality dashboard', `${formatPercent(metrics.quality?.score || 0)} score`, 'ph-shield-check'],
        ['Recent activity panel', 'Shown in Operations tab.', 'ph-clock'],
        ['System permission test page', 'Use User Management page-wise roles.', 'ph-user-gear'],
    ];
    renderFeatureCards(host, cards);
}

function renderFeatureCards(host, cards) {
    host.innerHTML = cards.map(([title, detail, icon]) => `
        <article class="feature-card glass-panel">
            <i class="ph ${escapeHtml(icon)}"></i>
            <strong>${escapeHtml(title)}</strong>
            <span>${escapeHtml(detail)}</span>
        </article>
    `).join('');
}

function exportCommandCenterCsv() {
    if (!commandCenterData) return;
    const rows = [['Section', 'Metric', 'Value']];
    Object.entries(commandCenterData.metrics || {}).forEach(([section, values]) => {
        Object.entries(values || {}).forEach(([key, value]) => {
            if (typeof value === 'object' && value !== null) return;
            rows.push([section, key, value]);
        });
    });
    downloadCsv('statistics-command-center.csv', rows);
}

function exportMatrixCsv() {
    const rows = [];
    matrixGridApi?.forEachNode((node) => rows.push(node.data));
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    downloadCsv('age-wise-matrix.csv', [headers, ...rows.map((row) => headers.map((header) => row[header]))]);
}

function downloadCsv(fileName, rows) {
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}

async function updateSegmentStats() {
    const course = document.getElementById('sel-course').value;
    const section = document.getElementById('sel-section').value;
    if (!course) return;

    try {
        const res = await apiClient.get(`/stats/course-section?course=${course}&section=${section}`);
        if (res.status === 'success') {
            const data = res.data;
            document.getElementById('seg-total').textContent = data.total;
            document.getElementById('seg-male').textContent = data.males;
            document.getElementById('seg-female').textContent = data.females;
            document.getElementById('seg-hostler').textContent = data.hostlers;
            renderSegmentList('seg-categories', data.categories);
            renderSegmentList('seg-sub-categories', data.sub_categories);
            renderSegmentList('seg-religions', data.religions);
            renderSegmentList('seg-seat-types', data.seat_types);
            renderSegmentList('seg-genders', data.genders);

            document.getElementById('segment-stats-summary').classList.remove('hidden');
        }
    } catch (e) { console.error(e); }
}

function renderSegmentList(containerId, countMap) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    const rows = mapCountsToRows(countMap);
    if (!rows.length) {
        const empty = document.createElement('div');
        empty.className = 'segment-pill segment-pill--empty';
        empty.textContent = 'No data';
        container.appendChild(empty);
        return;
    }

    rows.forEach((row) => {
        const item = document.createElement('div');
        item.className = 'segment-pill';
        item.innerHTML = `<strong>${row.label}</strong><span>${row.count}</span>`;
        container.appendChild(item);
    });
}

async function calculateMatrix() {
    const payload = {
        start_age: document.getElementById('mat-start-age').value,
        end_age: document.getElementById('mat-end-age').value,
        as_of_date: document.getElementById('mat-date').value,
        category: document.getElementById('mat-category').value
    };

    setMatrixLoader(true);
    try {
        const res = await apiClient.post('/stats/age-wise-matrix', payload);
        if (res.status === 'success') {
            // Update Columns based on courses returned
            const colDefs = [{ headerName: "Age", field: "age", pinned: 'left', width: 80 }];
            res.courses.forEach(course => {
                colDefs.push({ headerName: course, field: course, width: 140 });
            });
            
            matrixGridApi.setGridOption('columnDefs', colDefs);
            matrixGridApi.setGridOption('rowData', res.data);
            
            setTimeout(() => matrixGridApi.autoSizeAllColumns(), 100);
        }
    } catch (e) {
        console.error(e);
    } finally {
        setMatrixLoader(false);
    }
}

async function updateBirthdays() {
    const date = document.getElementById('bd-date').value;
    if (!date) return;

    try {
        const res = await apiClient.get(`/stats/birthdays?date_str=${date}`);
        if (res.status === 'success') {
            birthdayGridApi.setGridOption('rowData', res.data);
            document.getElementById('bd-count').textContent = `${res.data.length} Birthdays`;
        }
    } catch (e) { console.error(e); }
}

function setMatrixLoader(show) {
    const l = document.getElementById('matrix-loader');
    if (show) l.classList.remove('hidden'); else l.classList.add('hidden');
}

function renderOverview(data) {
    const m = data.metrics || {}, d = overviewData || {};
    const students = m.students || {}, fees = m.fees || {}, quality = m.quality || {};
    const total = Number(students.total || 0);
    const money = value => value == null ? '—' : `₹${formatCurrency(value)}`;
    const pct = (n, denominator) => denominator ? formatPercent(n / denominator * 100) : '—';
    const cell = (title, value, icon, note, color = 'blue') => metric(title, value ?? '—', icon, note, color);
    document.getElementById('overview-error').textContent = '';
    document.getElementById('overview-updated').textContent = `Last updated: ${new Date().toLocaleString('en-IN')}`;
    // Student counts follow the class/section scope; financial and system figures retain their API scope.
    document.getElementById('stat-total-students').textContent = formatNumber(total);
    document.getElementById('stat-males').textContent = formatNumber(students.male);
    document.getElementById('stat-females').textContent = formatNumber(students.female);
    initGenderChart(students.male, students.female);
    document.getElementById('overview-kpis').innerHTML = [
        cell('Classes Active', Object.keys(data.charts?.class_strength || {}).length, 'ph-graduation-cap', 'Selected student scope', 'purple'),
        cell('Sections Active', Object.keys(data.charts?.section_strength || {}).length, 'ph-stack', 'Selected student scope', 'purple'),
        cell('Male Share', pct(students.male, total), 'ph-gender-male', 'Of selected students', 'blue'),
        cell('Fee Assigned', money(fees.assigned), 'ph-receipt', 'Academic year · all classes', 'gold'),
        cell('Collection Rate', fees.assigned ? formatPercent(fees.collection_rate) : '—', 'ph-gauge', 'Academic year · all classes', 'emerald'),
        cell('Fee Pending', money(fees.pending), 'ph-currency-inr', 'Academic year · all classes', 'rose'),
        cell('Open Leads', m.admissions?.open, 'ph-user-plus', 'Admissions pipeline · all records', 'blue'),
        cell('Completeness', quality.score == null ? '—' : formatPercent(quality.score), 'ph-shield-check', 'Required fields · all records', 'teal'),
    ].map(item => `<div class="card glass-panel accent-${item.color}"><div class="card-icon"><i class="ph ${item.icon}"></i></div><div class="card-details"><h4>${escapeHtml(item.value)}</h4><span>${escapeHtml(item.title)}</span><small>${escapeHtml(item.note)}</small></div></div>`).join('');
    const panel = (title, value, note, icon) => `<section class="glass-panel snapshot"><i class="ph ${icon}"></i><div><h3>${escapeHtml(title)}</h3><strong>${escapeHtml(value)}</strong><p>${escapeHtml(note)}</p></div></section>`;
    document.getElementById('overview-snapshots').innerHTML = [
        panel('Attendance Snapshot', m.attendance?.records ? formatPercent(m.attendance.overall_percentage) : 'N/A', m.attendance?.records ? `${formatNumber(m.attendance.records)} attendance ledger records · academic year` : 'No attendance records available', 'ph-calendar-check'),
        panel('Admissions Conversion', m.admissions?.total_leads ? formatPercent(m.admissions.conversion_rate) : 'N/A', `${formatNumber(m.admissions?.won)} won of ${formatNumber(m.admissions?.total_leads)} leads · all records`, 'ph-target'),
        panel('Category Count', Object.keys(d.categories || {}).length, `${formatNumber(d.total_students)} students in master · all records`, 'ph-users-three'),
    ].join('');
    chartFromMap('overviewStrengthChart', 'bar', data.charts?.class_strength, '#6947ff');
    const missing = Object.entries(quality.missing || {});
    document.getElementById('overview-quality').innerHTML = `<div class="quality-head"><strong>${quality.score == null ? '—' : formatPercent(quality.score)}</strong><span>Required-field completeness · all records</span></div>` + missing.map(([name, count]) => `<div class="quality-line"><span>${escapeHtml(name.replaceAll('_', ' '))}</span><b>${formatNumber(count)} missing</b></div>`).join('');
    document.getElementById('overview-insights').innerHTML = [
        panel('Student composition', `${formatNumber(students.male)} male · ${formatNumber(students.female)} female`, `${formatNumber(total)} students in selected class / section scope`, 'ph-users-three'),
        panel('Day Scholars', pct(d.total_day_scholars, d.total_students), `${formatNumber(d.total_day_scholars)} of ${formatNumber(d.total_students)} students · all records`, 'ph-sun'),
        panel('Fee Realized', money(fees.collected), 'Recorded collections · academic year, all classes', 'ph-currency-inr'),
        panel('Follow-ups Due', formatNumber(m.admissions?.overdue_followups), 'Overdue admissions follow-ups · all records', 'ph-clock'),
    ].join('');
    document.getElementById('overview-bottom').innerHTML = [
        panel('Birthday Finder', 'Celebrate your students', 'Find birthdays for a specific date using live student records.', 'ph-cake'),
        panel('Action Center', `${formatNumber(m.campus?.open_grievances)} open grievances`, `${formatNumber(m.parents?.unread_notifications)} unread parent notifications`, 'ph-lightning'),
        panel('System Snapshot', m.system?.db_status || 'Unavailable', `${formatNumber(m.campus?.faculty)} faculty · ${formatNumber(m.campus?.transport_routes)} transport routes`, 'ph-database'),
    ].join('');
    const birthday = document.createElement('button');
    birthday.className = 'btn btn-secondary'; birthday.textContent = 'View Birthday Finder →';
    birthday.onclick = () => document.querySelector('[data-tab="tab-birthdays"]').click();
    document.querySelector('#overview-bottom section').append(birthday);
    document.querySelectorAll('#dashboard-summary .stats-grid .card').forEach(card => {
        let note = card.querySelector('small');
        if (!note) { note = document.createElement('small'); card.querySelector('.card-details').append(note); }
        note.textContent = ['stat-total-students', 'stat-males', 'stat-females'].includes(card.querySelector('h4')?.id) ? 'Selected student scope' : 'All records · live database';
    });
}
