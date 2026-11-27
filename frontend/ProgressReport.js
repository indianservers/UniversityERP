import qrcode from 'qrcode-generator';
import { weightedPercentage } from './progress-workspace-domain.mjs';
import { initPremiumWorkspace, applyReportContent } from './progress-workspace.mjs';
import { initReportSharing } from './progress-report-sharing.mjs';
import { attachDocuments, saveGeneratedPdf } from './common/drive-documents.js';
import {
    setCurrentAcademicYearField,
    getCurrentAcademicYearCached,
    apiClient,
    API_BASE,
    showToast,
    verifySessionAsync,
    rememberFieldValue,
    applyRememberedValue,
    initThemeSwitcher,
} from './common/common.js';

const backendOrigin = API_BASE.replace(/\/api$/, '');
const charts = [];

const els = {
    academicYear: document.getElementById('pr-academic-year'),
    template: document.getElementById('pr-template'),
    course: document.getElementById('pr-course'),
    section: document.getElementById('pr-section'),
    student: document.getElementById('pr-student'),
    examList: document.getElementById('pr-exam-list'),
    remarks: document.getElementById('pr-remarks'),
    remarksPreset: document.getElementById('pr-remarks-preset'),
    signLeft: document.getElementById('pr-sign-left'),
    signCenter: document.getElementById('pr-sign-center'),
    signRight: document.getElementById('pr-sign-right'),
    generate: document.getElementById('pr-generate'),
    exportPdf: document.getElementById('pr-export-pdf'),
    whatsapp: document.getElementById('pr-whatsapp'),
    examsAll: document.getElementById('pr-exams-all'),
    examsClear: document.getElementById('pr-exams-clear'),
    includeAttendance: document.getElementById('pr-include-attendance'),
    includePhoto: document.getElementById('pr-include-photo'),
    displayMode: document.getElementById('pr-display-mode'),
    printLength: document.getElementById('pr-print-length'),
    printLayout: document.getElementById('pr-print-layout'),
    printChartType: document.getElementById('pr-print-chart-type'),
    chartPlacement: document.getElementById('pr-chart-placement'),
    printBw: document.getElementById('pr-print-bw'),
    printCharts: document.getElementById('pr-print-charts'),
    printClassAvg: document.getElementById('pr-print-class-avg'),
    printSummary: document.getElementById('pr-print-summary'),
    printAttendance: document.getElementById('pr-print-attendance'),
    printRemarks: document.getElementById('pr-print-remarks'),
    printSignatures: document.getElementById('pr-print-signatures'),
    printTermComparison: document.getElementById('pr-print-term-comparison'),
    printSubjectImprovement: document.getElementById('pr-print-subject-improvement'),
    printTopper: document.getElementById('pr-print-topper'),
    printGradeDistribution: document.getElementById('pr-print-grade-distribution'),
    printResultStatus: document.getElementById('pr-print-result-status'),
    printSkills: document.getElementById('pr-print-skills'),
    printQr: document.getElementById('pr-print-qr'),
    print: document.getElementById('pr-print'),
    empty: document.getElementById('pr-empty'),
    report: document.getElementById('pr-report'),
    batchStack: document.getElementById('pr-batch-stack'),
    currentYearNote: document.getElementById('pr-current-year-note'),
    currentYearChip: document.getElementById('pr-current-year-chip'),
    todayChip: document.getElementById('pr-today-chip'),
    selectionCourse: document.getElementById('pr-selection-course'),
    selectionSection: document.getElementById('pr-selection-section'),
    selectionStudent: document.getElementById('pr-selection-student'),
    selectionExams: document.getElementById('pr-selection-exams'),
    scopeNote: document.getElementById('pr-scope-note'),
    templateCards: document.getElementById('pr-template-cards'),
    templateDesc: document.getElementById('pr-template-desc'),
    chartTypeChips: document.getElementById('pr-chart-type-chips'),
};

let sectionsMap = {};
let lastProfile = null;
let currentTemplate = 'academic-classic';
let latestSingleReport = null;
let latestBatchReports = [];
let latestSubjectCatalog = [];
let generationVersion = 0;
let studentLoadVersion = 0;
let examLoadVersion = 0;
let batchFailures = [];
let batchContext = null;

const CHART_CHIPS = [
    { value: 'bar', icon: 'ph-chart-bar', label: 'Bar' },
    { value: 'line', icon: 'ph-trend-up', label: 'Line' },
    { value: 'area', icon: 'ph-chart-line-up', label: 'Area' },
    { value: 'radar', icon: 'ph-polygon', label: 'Radar' },
    { value: 'doughnut', icon: 'ph-circle-dashed', label: 'Donut' },
    { value: 'horizontal-bar', icon: 'ph-rows', label: 'H. Bar' },
    { value: 'progress', icon: 'ph-list', label: 'Progress' },
    { value: 'heatmap', icon: 'ph-table', label: 'Heatmap' },
    { value: 'comparison-bars', icon: 'ph-arrows-left-right', label: 'Compare' },
    { value: 'mini-cards', icon: 'ph-squares-four', label: 'Cards' },
];

const PRESETS = {
    'parent-meeting': {
        printBw: false, includePhoto: 'yes', printCharts: true, printSummary: true,
        printAttendance: true, printRemarks: true, printSignatures: true, printClassAvg: true,
    },
    'school-archive': {
        printBw: true, includePhoto: 'no', printCharts: false, printSummary: true,
        printAttendance: true, printRemarks: true, printSignatures: true,
        printTermComparison: true, printSubjectImprovement: true, printClassAvg: true,
    },
    'exam-review': {
        template: 'with-charts', printCharts: true, printSummary: false,
        printAttendance: false, includeAttendance: 'no', chartPlacement: 'inside', printBw: false,
    },
    'minimal': {
        printLength: '1', printLayout: 'compact', printCharts: false, printSummary: false,
        printAttendance: false, printRemarks: false, printSignatures: true,
        printTermComparison: false, printSubjectImprovement: false, printTopper: false,
        printGradeDistribution: false, printResultStatus: false, printSkills: false, printQr: false,
    },
};

const REPORT_TEMPLATES = [
    { id: 'academic-classic', label: 'Academic Classic', note: 'Balanced school report for family review and parent meetings.', chartStudent: '#2563eb', chartAverage: 'rgba(37, 99, 235, 0.26)' },
    { id: 'executive-brief', label: 'Executive Brief', note: 'Boardroom-style summary with stronger KPI focus and crisp sectional hierarchy.', chartStudent: '#0f766e', chartAverage: 'rgba(15, 118, 110, 0.24)' },
    { id: 'parent-journal', label: 'Parent Journal', note: 'Warm, conversational layout with supportive learning language and softer structure.', chartStudent: '#db2777', chartAverage: 'rgba(219, 39, 119, 0.22)' },
    { id: 'future-lab', label: 'Future Lab', note: 'High-energy intelligence sheet with dashboard framing and sharper data contrast.', chartStudent: '#7c3aed', chartAverage: 'rgba(124, 58, 237, 0.22)' },
    { id: 'heritage-ledger', label: 'Heritage Ledger', note: 'Formal ledger-inspired report with institutional presence and archival tone.', chartStudent: '#92400e', chartAverage: 'rgba(146, 64, 14, 0.2)' },
    { id: 'portfolio-board', label: 'Portfolio Board', note: 'Portfolio-style composition for showcasing strengths, consistency, and growth.', chartStudent: '#1d4ed8', chartAverage: 'rgba(30, 64, 175, 0.24)' },
    { id: 'mentor-notebook', label: 'Mentor Notebook', note: 'Teacher-friendly review sheet with notebook cues and compact visual grouping.', chartStudent: '#059669', chartAverage: 'rgba(5, 150, 105, 0.22)' },
    { id: 'studio-profile', label: 'Studio Profile', note: 'Magazine-like presentation with broader spacing and showcase-oriented blocks.', chartStudent: '#ea580c', chartAverage: 'rgba(234, 88, 12, 0.22)' },
    { id: 'scholar-certificate', label: 'Scholar Certificate', note: 'Ceremonial format with certificate framing for polished print output.', chartStudent: '#ca8a04', chartAverage: 'rgba(202, 138, 4, 0.22)' },
    { id: 'insight-grid', label: 'Subject Rows + Multi-Exam Columns', note: 'New format: subjects stay in rows, selected exams/class average/grade appear as comparison columns. Attendance can stay optional.', chartStudent: '#0891b2', chartAverage: 'rgba(8, 145, 178, 0.24)' },
    { id: 'with-charts', label: 'with charts', note: 'Exam-only chart report focused on selected exams, marks, class averages, ranks, and subject performance.', chartStudent: '#2563eb', chartAverage: 'rgba(14, 165, 233, 0.26)' },
];

function clearCharts() {
    while (charts.length) {
        charts.pop()?.destroy();
    }
}

function getTemplateConfig(templateId = currentTemplate) {
    return REPORT_TEMPLATES.find((template) => template.id === templateId) || REPORT_TEMPLATES[0];
}

function populateTemplateOptions() {
    els.template.innerHTML = REPORT_TEMPLATES.map((template) => `
        <option value="${escapeHtml(template.id)}">${escapeHtml(template.label)}</option>
    `).join('');
    els.template.value = currentTemplate;
    populateTemplateCards();
}

function populateTemplateCards() {
    if (!els.templateCards) return;
    els.templateCards.innerHTML = REPORT_TEMPLATES.map((template) => `
        <button type="button" class="template-card ${currentTemplate === template.id ? 'active' : ''}"
            data-template-id="${escapeHtml(template.id)}"
            style="--card-accent:${escapeHtml(template.chartStudent)}">
            <strong class="template-card-name">${escapeHtml(template.label)}</strong>
            <small class="template-card-note">${escapeHtml(template.note)}</small>
        </button>
    `).join('');
    updateTemplateDesc();
}

function updateTemplateDesc() {
    if (!els.templateDesc) return;
    const template = getTemplateConfig(els.template?.value || currentTemplate);
    els.templateDesc.textContent = template?.note || '';
}

function populateChartTypeChips() {
    if (!els.chartTypeChips) return;
    const currentType = els.printChartType?.value || 'bar';
    els.chartTypeChips.innerHTML = CHART_CHIPS.map((chip) => `
        <button type="button" class="chart-chip ${currentType === chip.value ? 'active' : ''}"
            data-chart-type="${escapeHtml(chip.value)}">
            <i class="ph ${escapeHtml(chip.icon)}"></i>
            <span>${escapeHtml(chip.label)}</span>
        </button>
    `).join('');
}

function applyPreset(presetName) {
    const preset = PRESETS[presetName];
    if (!preset) return;
    if (preset.template) {
        els.template.value = preset.template;
        applyTemplate(preset.template);
        els.templateCards?.querySelectorAll('.template-card').forEach((card) => {
            card.classList.toggle('active', card.dataset.templateId === preset.template);
        });
        updateTemplateDesc();
    }
    if (preset.includeAttendance !== undefined) els.includeAttendance.value = preset.includeAttendance;
    if (preset.includePhoto !== undefined) els.includePhoto.value = preset.includePhoto;
    if (preset.printLength !== undefined) els.printLength.value = preset.printLength;
    if (preset.printLayout !== undefined) els.printLayout.value = preset.printLayout;
    if (preset.chartPlacement !== undefined) els.chartPlacement.value = preset.chartPlacement;
    const boolMap = {
        printBw: els.printBw, printCharts: els.printCharts, printClassAvg: els.printClassAvg,
        printSummary: els.printSummary, printAttendance: els.printAttendance,
        printRemarks: els.printRemarks, printSignatures: els.printSignatures,
        printTermComparison: els.printTermComparison, printSubjectImprovement: els.printSubjectImprovement,
        printTopper: els.printTopper, printGradeDistribution: els.printGradeDistribution,
        printResultStatus: els.printResultStatus, printSkills: els.printSkills, printQr: els.printQr,
    };
    Object.entries(boolMap).forEach(([key, element]) => {
        if (preset[key] !== undefined && element) element.checked = preset[key];
    });
    refreshGeneratedReportForPrintOptions();
    showToast(`Preset applied: ${presetName.replace(/-/g, ' ')}.`);
}

function updateScopeNote() {
    if (!els.scopeNote) return;
    const scopeInput = document.querySelector('input[name="pr-scope"]:checked');
    const scope = scopeInput?.value || 'student';
    if (scope === 'student') {
        els.scopeNote.classList.add('hidden');
        return;
    }
    if (scope === 'section') {
        const count = Math.max(0, (els.student.options.length || 1) - 1);
        const sectionName = els.section.value;
        els.scopeNote.textContent = sectionName
            ? `${count} student${count !== 1 ? 's' : ''} in ${sectionName}`
            : 'Select a section first';
    } else {
        const sections = sectionsMap[els.course.value] || [];
        els.scopeNote.textContent = sections.length
            ? `${sections.length} section${sections.length !== 1 ? 's' : ''} across ${els.course.value || 'course'}`
            : 'Select a course first';
    }
    els.scopeNote.classList.remove('hidden');
}

function applyTemplate(templateId = currentTemplate) {
    currentTemplate = templateId;
    const template = getTemplateConfig(templateId);
    els.report.classList.remove(...REPORT_TEMPLATES.map((item) => `template-${item.id}`));
    els.report.classList.add(`template-${template.id}`);
    els.report.classList.toggle('exam-only-report', template.id === 'with-charts');
}

function isWithChartsTemplate(templateId = currentTemplate) {
    return getTemplateConfig(templateId).id === 'with-charts';
}

function isBlackWhitePrintEnabled() {
    return els.printBw?.checked !== false;
}

function shouldPrintExamCharts() {
    return els.printCharts?.checked || isWithChartsTemplate();
}

function shouldPrintClassAverage() {
    return els.printClassAvg?.checked !== false;
}

function getPrintChartType() {
    return els.printChartType?.value || 'bar';
}

function getPrintLayout() {
    return els.printLayout?.value || 'detailed';
}

function getPrintReportLength() {
    return els.printLength?.value || '2';
}

function getPrintChartPlacement() {
    return els.chartPlacement?.value || 'inside';
}

function isChecked(element, fallback = false) {
    return element ? element.checked : fallback;
}

function shouldPrintAttendanceBlock() {
    return els.includeAttendance.value !== 'no' && isChecked(els.printAttendance, true);
}

function getPreviewChartOptions(type = getPrintChartType()) {
    const base = {
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
    };
    if (['horizontal-bar', 'progress', 'heatmap', 'comparison-bars'].includes(type)) {
        return { ...base, indexAxis: 'y', scales: { x: { beginAtZero: true } } };
    }
    if (type === 'radar') {
        return { ...base, scales: { r: { beginAtZero: true } } };
    }
    if (type === 'doughnut') {
        return base;
    }
    return { ...base, scales: { y: { beginAtZero: true } } };
}

function getPreviewChartType(type = getPrintChartType()) {
    if (type === 'line' || type === 'area') return 'line';
    if (type === 'radar') return 'radar';
    if (type === 'doughnut') return 'doughnut';
    return 'bar';
}

function getPreviewChartDatasets(labelPrefix, studentData, averageData, template, type = getPrintChartType()) {
    if (type === 'doughnut') {
        return [{
            label: labelPrefix,
            data: studentData,
            backgroundColor: ['#2563eb', '#0f766e', '#ca8a04', '#db2777', '#7c3aed', '#0891b2', '#ea580c', '#475569'],
        }];
    }
    return [
        {
            label: labelPrefix,
            data: studentData,
            backgroundColor: type === 'line' || type === 'area' || type === 'radar' ? 'rgba(37, 99, 235, 0.14)' : template.chartStudent,
            borderColor: template.chartStudent,
            borderWidth: type === 'line' || type === 'area' || type === 'radar' ? 2 : 0,
            borderRadius: type === 'bar' || type === 'horizontal-bar' || type === 'progress' || type === 'heatmap' ? 8 : 0,
            tension: type === 'line' || type === 'area' ? 0.28 : 0,
            fill: type === 'line' || type === 'area' || type === 'radar',
        },
        ...(shouldPrintClassAverage() ? [{
            label: 'Class Average',
            data: averageData,
            backgroundColor: type === 'line' || type === 'area' || type === 'radar' ? 'rgba(14, 165, 233, 0.1)' : template.chartAverage,
            borderColor: '#0ea5e9',
            borderWidth: type === 'line' || type === 'area' || type === 'radar' ? 2 : 0,
            borderRadius: type === 'bar' || type === 'horizontal-bar' || type === 'progress' || type === 'heatmap' ? 8 : 0,
            tension: type === 'line' || type === 'area' ? 0.28 : 0,
            fill: type === 'area',
        }] : []),
    ];
}

function clampPercent(value) {
    return Math.max(0, Math.min(100, Number(value) || 0));
}

function softenResultLabel(value) {
    const normalized = String(value || '').toLowerCase();
    if (normalized === 'fail') return 'Progressing';
    if (normalized === 'pass') return 'On Track';
    return value || 'Developing';
}

function attendanceTone(percentage) {
    const score = Number(percentage || 0);
    if (score >= 95) return 'Excellent Engagement';
    if (score >= 85) return 'Strong Engagement';
    if (score >= 70) return 'Steady Engagement';
    return 'Building Consistency';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTodayLabel() {
    return new Date().toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

function average(numbers) {
    if (!numbers.length) return 0;
    return numbers.reduce((sum, value) => sum + Number(value || 0), 0) / numbers.length;
}

function updateSelectionSnapshot() {
    const selectedStudentOption = els.student.options[els.student.selectedIndex];
    els.selectionCourse.textContent = els.course.value || 'Not selected';
    els.selectionSection.textContent = els.section.value || 'Not selected';
    els.selectionStudent.textContent = els.student.value
        ? (selectedStudentOption?.textContent || els.student.value)
        : 'Not selected';
    els.selectionExams.textContent = `${getSelectedExams().length} selected`;
}

function buildNarrative(student, attendance, examReports) {
    const score = weightedPercentage(examReports || []);
    const maximum = (examReports || []).reduce((sum,exam)=>sum+Number(exam.total_max||0),0);
    const parts = [`${student.name || 'This learner'} has ${maximum ? `a weighted score of ${score.toFixed(1)}%` : 'no recorded examination marks'} across ${examReports.length} selected examination(s).`];
    if (shouldPrintClassAverage() && maximum) {
        const gap=score-weightedPercentage(examReports,'class_average_total');
        parts.push(`The score is ${Math.abs(gap).toFixed(1)} percentage points ${gap>=0?'above':'below'} the recorded cohort average.`);
    }
    if (shouldPrintAttendanceBlock()) parts.push(Number(attendance.total_working_days)>0 ? `Recorded attendance is ${attendance.percentage}%.` : 'Attendance has not been recorded for this period.');
    return parts.join(' ');
}

function renderReportIntelligence(student, attendance, examReports) {
    const overallScore = weightedPercentage(examReports || []);
    const classAverage = weightedPercentage(examReports || [], 'class_average_total');
    const totalStudentMarks = (examReports || []).reduce((sum, exam) => sum + Number(exam.student_total || 0), 0);
    const totalMaxMarks = (examReports || []).reduce((sum, exam) => sum + Number(exam.total_max || 0), 0);
    const classGap = overallScore - classAverage;
    const dominantOverallGrade = (examReports || []).find((exam) => exam.student_grade)?.student_grade || '-';
    const rankedExams = (examReports || []).filter((exam) => Number(exam.student_rank) > 0 && Number(exam.class_strength) > 0);
    const bestRank = rankedExams.reduce((best, exam) => (!best || Number(exam.student_rank) < Number(best.student_rank) ? exam : best), null);
    const avgPercentile = average(rankedExams.map((exam) => Number(exam.student_percentile || 0)));
    const subjectCount = latestSubjectCatalog.length
        || new Set((examReports || []).flatMap((exam) => (exam.subjects || []).map((subject) => subject.name))).size;

    document.getElementById('pr-intel-overall').textContent = `${overallScore.toFixed(1)}%`;
    document.getElementById('pr-intel-total').textContent = `${totalStudentMarks} / ${totalMaxMarks} total marks`;
    document.getElementById('pr-intel-class-gap').textContent = `${classGap >= 0 ? '+' : ''}${classGap.toFixed(1)}%`;
    document.getElementById('pr-intel-class-note').textContent = classGap >= 0
        ? 'Above the class average trend'
        : 'Below the class average trend';
    document.getElementById('pr-intel-attendance').textContent = `${attendance.percentage || 0}%`;
    document.getElementById('pr-intel-attendance-note').textContent = `${attendanceTone(attendance.percentage || 0)} in AY ${attendance.academic_year || els.academicYear.value || '---'}`;
    document.getElementById('pr-intel-rank').textContent = bestRank ? `${bestRank.student_rank} / ${bestRank.class_strength}` : '-';
    document.getElementById('pr-intel-rank-note').textContent = bestRank
        ? `Best rank in ${bestRank.exam}; avg percentile ${avgPercentile.toFixed(1)}`
        : 'Rank data is not available for selected exams';
    document.getElementById('pr-intel-coverage').textContent = `${examReports.length || 0} exams`;
    document.getElementById('pr-intel-coverage-note').textContent = `${subjectCount} subjects profiled for ${student.name || 'the learner'}`;
    document.getElementById('pr-summary-narrative').textContent = `${buildNarrative(student, attendance, examReports)} Overall grade signal: ${dominantOverallGrade}.`;
}

function setEmptyStateDefault() {
    els.empty.innerHTML = `
        <div class="empty-illustration">
            <i class="ph ph-chart-line-up"></i>
        </div>
        <h2>No report generated yet</h2>
        <p>Select the report scope, students and exams, then click Preview Report.</p>
    `;
}

function setBatchProgress(current, total, label = 'Preparing progress reports') {
    const safeTotal = Math.max(Number(total) || 0, 1);
    const safeCurrent = Math.min(Math.max(Number(current) || 0, 0), safeTotal);
    const percent = Math.round((safeCurrent / safeTotal) * 100);
    els.empty.classList.remove('hidden');
    els.empty.innerHTML = `
        <div class="empty-illustration progress-illustration">
            <i class="ph ph-printer"></i>
        </div>
        <h2>${escapeHtml(label)}</h2>
        <p>Generating ${safeCurrent} / ${safeTotal} student report${safeTotal === 1 ? '' : 's'}... Please keep this page open.</p>
        <div class="batch-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${safeTotal}" aria-valuenow="${safeCurrent}">
            <div class="batch-progress-fill" style="width: ${percent}%"></div>
        </div>
        <strong class="batch-progress-count">${percent}% complete</strong>
    `;
}

const STUDENT_PHOTO_PLACEHOLDER = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMjEwIiB2aWV3Qm94PSIwIDAgMTYwIDIxMCI+PHJlY3Qgd2lkdGg9IjE2MCIgaGVpZ2h0PSIyMTAiIGZpbGw9IiNlMmU4ZjAiLz48Y2lyY2xlIGN4PSI4MCIgY3k9IjY0IiByPSIzMiIgZmlsbD0iIzk0YTNiOCIvPjxyZWN0IHg9IjMwIiB5PSIxMTIiIHdpZHRoPSIxMDAiIGhlaWdodD0iNTIiIHJ4PSIyNiIgZmlsbD0iIzk0YTNiOCIvPjx0ZXh0IHg9IjgwIiB5PSIxODAiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGZvbnQtc2l6ZT0iMTIiIGZpbGw9IiM0NzU1NjkiPk5vIFBob3RvPC90ZXh0Pjwvc3ZnPg==';

function resolveStudentPhotoSrc(studentOrUrl = {}) {
    const rawUrl = typeof studentOrUrl === 'string'
        ? studentOrUrl
        : (studentOrUrl.photo_data_url || studentOrUrl.photo_base64 || studentOrUrl.photo_url || studentOrUrl.photo || studentOrUrl.Photo || '');
    const value = String(rawUrl || '').trim();
    if (!value) return STUDENT_PHOTO_PLACEHOLDER;
    if (/^(data:image|blob:|https?:\/\/)/i.test(value)) return value;
    if (value.startsWith('/')) return `${backendOrigin}${value}`;
    return `${backendOrigin}/${value.replace(/^\/+/, '')}`;
}

function setPhoto(studentOrUrl) {
    const photo = document.getElementById('pr-student-photo');
    if (!photo) return;
    photo.onerror = () => {
        photo.onerror = null;
        photo.src = STUDENT_PHOTO_PLACEHOLDER;
        photo.classList.add('photo-missing');
    };
    photo.classList.remove('photo-missing');
    photo.src = resolveStudentPhotoSrc(studentOrUrl);
}

function getStudentPhotoSrc(student = {}) {
    return resolveStudentPhotoSrc(student);
}

function syncPhotoVisibility() {
    const photoCard = document.querySelector('#pr-report .photo-card');
    if (photoCard) {
        photoCard.classList.toggle('hidden', els.includePhoto.value === 'no');
    }
}

async function loadInitialData() {
    try {
    const [filterData, currentAcademicYear] = await Promise.all([
        apiClient.get('/studentDetailedView/filters'),
        getCurrentAcademicYearCached(),
    ]);

    sectionsMap = filterData.sections || {};
    els.course.innerHTML = '<option value="">Select Course</option>';
    (filterData.courses || []).forEach((course) => {
        els.course.innerHTML += `<option value="${escapeHtml(course)}">${escapeHtml(course)}</option>`;
    });

    setCurrentAcademicYearField(els.academicYear, currentAcademicYear);
    if (els.currentYearNote) {
        els.currentYearNote.textContent = `Current Academic Year: ${currentAcademicYear || '---'}`;
    }
    if (els.currentYearChip) {
        els.currentYearChip.innerHTML = `<i class="ph ph-calendar-blank"></i> AY ${escapeHtml(currentAcademicYear || '---')}`;
    }
    if (els.todayChip) {
        els.todayChip.innerHTML = `<i class="ph ph-clock"></i> ${escapeHtml(getTodayLabel())}`;
    }
    return true;
    } catch (error) {
        showToast(error.message || 'Unable to load report filters. Refresh to retry.', 'error');
        els.empty.classList.remove('hidden');
        els.empty.innerHTML='<h2>Unable to load report options</h2><p>The school service is unavailable. Refresh this page to retry.</p>';
        return false;
    }
}

async function loadStudents() {
    const version = ++studentLoadVersion;
    const course = els.course.value;
    const section = els.section.value;
    els.student.innerHTML = '<option value="">Select Student</option>';
    els.student.disabled = true;

    if (!course || !section) {
        updateSelectionSnapshot();
        return;
    }

    try {
    const result = await apiClient.get(`/studentDetailedView/students?${new URLSearchParams({ course, section, academic_year: els.academicYear.value })}`);
    if (version !== studentLoadVersion || course !== els.course.value || section !== els.section.value) return;
    (result.data || []).forEach((student) => {
        els.student.innerHTML += `<option value="${escapeHtml(student.Stud_ID)}">${escapeHtml(student.Stud_Name)} (${escapeHtml(student.Stud_ID)})</option>`;
    });
    els.student.disabled = false;
    applyRememberedValue('progress-report-last-student', els.student);
    updateSelectionSnapshot();
    updateScopeNote();
    } catch (error) { if (version === studentLoadVersion) showToast(error.message || 'Unable to load students. Please select the section again.', 'error'); }
}

async function loadExams() {
    const version = ++examLoadVersion;
    const course = els.course.value;
    els.examList.innerHTML = '<p class="empty-hint">No exams loaded.</p>';
    if (!course) {
        updateSelectionSnapshot();
        return;
    }

    try {
    const result = await apiClient.get(`/progress-report/exams?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(els.academicYear.value || '')}`);
    if (version !== examLoadVersion || course !== els.course.value) return;
    const exams = result.exams || [];
    if (!exams.length) {
        els.examList.innerHTML = '<p class="empty-hint">No exams found for this course.</p>';
        updateSelectionSnapshot();
        return;
    }

    els.examList.innerHTML = exams.map((exam, index) => `
        <label class="exam-option">
            <input type="checkbox" value="${escapeHtml(exam)}" checked>
            <span>${escapeHtml(exam)}</span>
        </label>
    `).join('');
    updateSelectionSnapshot();
    } catch (error) { if (version === examLoadVersion) showToast(error.message || 'Unable to load exams. Please select the class again.', 'error'); }
}

function getSelectedExams() {
    return Array.from(els.examList.querySelectorAll('input[type="checkbox"]:checked')).map((input) => input.value);
}

function applySchoolProfile(profile) {
    lastProfile = profile;
    document.getElementById('pr-school-name').textContent = profile.school_name || profile.SchoolName || profile.name || 'Institute ERP';
    document.getElementById('pr-school-subline').textContent = profile.sub_line || '';
    document.getElementById('pr-school-address-1').textContent = profile.address_line1 || '';
    document.getElementById('pr-school-address-2').textContent = profile.address_line2 || '';
    document.getElementById('pr-school-address-3').textContent = profile.address_line3 || '';
    document.getElementById('pr-school-contact').textContent = profile.contact_info || '';

    const logo = document.getElementById('pr-school-logo');
    if (profile.logo_base64) {
        logo.src = `data:image/*;base64,${profile.logo_base64}`;
        logo.classList.remove('hidden');
    } else {
        logo.removeAttribute('src');
        logo.classList.add('hidden');
    }

    if (!els.signLeft.value) els.signLeft.value = profile.signature_left || 'Class Teacher';
    if (!els.signCenter.value) els.signCenter.value = profile.signature_center || 'Principal';
    if (!els.signRight.value) els.signRight.value = profile.signature_right || 'Parent / Guardian';
}

const fallbackAttendanceMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function attendanceMonthLabel(month, index) {
    return month?.label || month?.short_label || month?.month || month?.name || fallbackAttendanceMonths[index] || '';
}

function buildAttendanceHeaderHtml(months, firstLabel = 'Attendance') {
    return `
        <tr>
            <th>${escapeHtml(firstLabel)}</th>
            ${(months || []).map((month, index) => `<th>${escapeHtml(attendanceMonthLabel(month, index))}</th>`).join('')}
            <th>Total</th>
        </tr>
    `;
}

function renderAttendance(attendance) {
    const attendanceSection = document.getElementById('pr-attendance-table')?.closest('.report-section');
    if (attendanceSection) {
        attendanceSection.classList.toggle('hidden', els.includeAttendance.value === 'no');
    }
    const body = document.getElementById('pr-attendance-body');
    const months = attendance.months || [];
    const headRow = document.querySelector('#pr-attendance-table thead');
    if (headRow) headRow.innerHTML = buildAttendanceHeaderHtml(months);
    const workingRow = months.map((month) => `<td>${month.working_days}</td>`).join('');
    const presentRow = months.map((month) => `<td>${month.present_days}</td>`).join('');
    body.innerHTML = `
        <tr>
            <td>Working Days</td>
            ${workingRow}
            <td>${attendance.total_working_days}</td>
        </tr>
        <tr>
            <td>Present Days</td>
            ${presentRow}
            <td>${attendance.total_present_days}</td>
        </tr>
    `;
    document.getElementById('pr-attendance-summary').textContent = `${attendance.percentage}% ${attendanceTone(attendance.percentage)} | AY ${attendance.academic_year || els.academicYear.value}`;
}

function getScoreDisplay(subject) {
    const mode = els.displayMode?.value || 'both';
    const gradeText = subject.student_grade || '-';
    if (mode === 'grades') {
        return gradeText;
    }
    if (mode === 'both') {
        return `${subject.student_mark} (${gradeText})`;
    }
    return `${subject.student_mark}`;
}

function getClassAverageDisplay(subject) {
    const mode = els.displayMode?.value || 'both';
    const gradeText = subject.class_average_grade || '-';
    if (mode === 'grades') {
        return gradeText;
    }
    if (mode === 'both') {
        return `${subject.class_average_mark} (${gradeText})`;
    }
    return `${subject.class_average_mark}`;
}

function getDisplayColumnLabels() {
    const mode = els.displayMode?.value || 'both';
    if (mode === 'grades') {
        return { student: 'Student Grade', average: 'Class Avg Grade' };
    }
    if (mode === 'both') {
        return { student: 'Student Marks / Grade', average: 'Class Avg / Grade' };
    }
    return { student: 'Student Mark', average: 'Class Average' };
}

function getSubjectDelta(subject) {
    return Number(subject?.student_percentage || 0) - Number(subject?.class_average_percentage || 0);
}

function isFailSubject(subject) {
    return String(subject?.status || '').toLowerCase() === 'fail'
        || (Number(subject?.pass_mark || 0) > 0 && Number(subject?.student_mark || 0) < Number(subject?.pass_mark || 0));
}

function getSubjectRowClass(subject) {
    if (!subject) return '';
    if (isFailSubject(subject)) return 'subject-row-fail';
    if (getSubjectDelta(subject) > 10) return 'subject-row-strong';
    return '';
}

function getSubjectScoreClass(subject) {
    if (!subject) return '';
    if (isFailSubject(subject)) return 'score-cell-fail';
    if (getSubjectDelta(subject) > 10) return 'score-cell-strong';
    return '';
}

function getExamRowClass(examReport) {
    const subjects = examReport?.subjects || [];
    if (subjects.some(isFailSubject)) return 'subject-row-fail';
    const delta = Number(examReport?.student_percentage || 0) - Number(examReport?.class_average_percentage || 0);
    return delta > 10 ? 'subject-row-strong' : '';
}

function renderExamSections(examReports) {
    clearCharts();
    const host = document.getElementById('pr-exam-sections');
    const template = getTemplateConfig();
    const labels = getDisplayColumnLabels();
    if (template.id === 'with-charts') {
        renderWithChartsExamSections(examReports);
        return;
    }
    if (template.id === 'insight-grid') {
        renderExamMatrix(examReports);
        return;
    }
    host.innerHTML = examReports.map((report, index) => `
        <article class="exam-card">
            <div class="section-title-row">
                <h3>${escapeHtml(report.exam)}</h3>
                <strong>${escapeHtml(softenResultLabel(report.result))}</strong>
            </div>
            <div class="exam-summary">
                <div class="exam-kpi"><span>Student %</span><strong>${report.student_percentage}%</strong></div>
                <div class="exam-kpi"><span>Class Avg %</span><strong>${report.class_average_percentage}%</strong></div>
                <div class="exam-kpi"><span>Student Total</span><strong>${report.student_total} / ${report.total_max}</strong></div>
                <div class="exam-kpi"><span>Overall Grade</span><strong>${escapeHtml(report.student_grade || '-')}</strong></div>
            </div>
            <table class="report-table">
                <thead>
                    <tr>
                        <th class="subject-col-subject">Subject</th>
                        <th class="subject-col-max">Max</th>
                        <th class="subject-col-pass">Pass</th>
                        <th class="subject-col-score">${labels.student}</th>
                        <th class="subject-col-average">${labels.average}</th>
                        <th class="subject-col-status">Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${report.subjects.map((subject) => `
                        <tr class="${getSubjectRowClass(subject)}">
                            <td>${escapeHtml(subject.name)}</td>
                            <td>${subject.max_mark}</td>
                            <td>${subject.pass_mark}</td>
                            <td class="${getSubjectScoreClass(subject)}">${escapeHtml(getScoreDisplay(subject))}</td>
                            <td>${escapeHtml(getClassAverageDisplay(subject))}</td>
                            <td><span class="status-chip ${isFailSubject(subject) ? 'status-fail' : 'status-pass'}">${escapeHtml(softenResultLabel(subject.status))}</span></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
            <div class="chart-wrap">
                <canvas id="pr-exam-chart-${index}"></canvas>
            </div>
        </article>
    `).join('');

    examReports.forEach((report, index) => {
        const ctx = document.getElementById(`pr-exam-chart-${index}`)?.getContext('2d');
        if (!ctx) return;
        const chartType = getPrintChartType();
        charts.push(new Chart(ctx, {
            type: getPreviewChartType(chartType),
            data: {
                labels: report.chart.labels,
                datasets: getPreviewChartDatasets('Student Marks', report.chart.student_marks, report.chart.class_average_marks, template, chartType),
            },
            options: getPreviewChartOptions(chartType),
        }));
    });
}

function renderWithChartsExamSections(examReports) {
    const host = document.getElementById('pr-exam-sections');
    const template = getTemplateConfig();
    const exams = examReports || [];
    if (!exams.length) {
        host.innerHTML = '<article class="exam-card with-charts-empty">No exam data available for selected filters.</article>';
        return;
    }

    const bestExam = exams.reduce((best, exam) => (
        !best || Number(exam.student_percentage || 0) > Number(best.student_percentage || 0) ? exam : best
    ), null);
    const examAverage = weightedPercentage(exams);
    const classAverage = weightedPercentage(exams, 'class_average_total');
    const totalStudentMarks = exams.reduce((sum, exam) => sum + Number(exam.student_total || 0), 0);
    const totalMaxMarks = exams.reduce((sum, exam) => sum + Number(exam.total_max || 0), 0);

    host.innerHTML = `
        <section class="with-charts-dashboard">
            <article class="with-charts-panel with-charts-overview">
                <div class="section-title-row">
                    <h3>Exam Trend</h3>
                    <strong>${exams.length} selected exam${exams.length === 1 ? '' : 's'}</strong>
                </div>
                <div class="with-charts-kpis">
                    <div><span>Exam Average</span><strong>${examAverage.toFixed(1)}%</strong></div>
                    <div><span>Class Average</span><strong>${classAverage.toFixed(1)}%</strong></div>
                    <div><span>Total Marks</span><strong>${totalStudentMarks} / ${totalMaxMarks || '-'}</strong></div>
                    <div><span>Best Exam</span><strong>${escapeHtml(bestExam?.exam || '-')}</strong></div>
                </div>
                <div class="chart-wrap chart-wrap-large">
                    <canvas id="pr-with-charts-overview"></canvas>
                </div>
            </article>
            ${exams.map((report, index) => `
                <article class="exam-card with-charts-exam-card">
                    <div class="section-title-row">
                        <h3>${escapeHtml(report.exam || `Exam ${index + 1}`)}</h3>
                        <strong>${escapeHtml(report.student_grade || softenResultLabel(report.result))}</strong>
                    </div>
                    <div class="exam-summary">
                        <div class="exam-kpi"><span>Student %</span><strong>${escapeHtml(report.student_percentage ?? '-')}%</strong></div>
                        <div class="exam-kpi"><span>Class Avg %</span><strong>${escapeHtml(report.class_average_percentage ?? '-')}%</strong></div>
                        <div class="exam-kpi"><span>Total</span><strong>${escapeHtml(report.student_total ?? '-')} / ${escapeHtml(report.total_max ?? '-')}</strong></div>
                        <div class="exam-kpi"><span>Rank</span><strong>${escapeHtml(report.student_rank || '-')} / ${escapeHtml(report.class_strength || '-')}</strong></div>
                    </div>
                    <div class="chart-wrap">
                        <canvas id="pr-with-charts-exam-${index}"></canvas>
                    </div>
                </article>
            `).join('')}
        </section>
    `;

    const overviewCtx = document.getElementById('pr-with-charts-overview')?.getContext('2d');
    if (overviewCtx) {
        const chartType = getPrintChartType();
        const studentData = exams.map((exam) => Number(exam.student_percentage || 0));
        const averageData = exams.map((exam) => Number(exam.class_average_percentage || 0));
        charts.push(new Chart(overviewCtx, {
            type: getPreviewChartType(chartType === 'bar' ? 'line' : chartType),
            data: {
                labels: exams.map((exam) => exam.exam || 'Exam'),
                datasets: getPreviewChartDatasets('Student %', studentData, averageData, template, chartType === 'bar' ? 'line' : chartType),
            },
            options: getPreviewChartOptions(chartType === 'bar' ? 'line' : chartType),
        }));
    }

    exams.forEach((report, index) => {
        const ctx = document.getElementById(`pr-with-charts-exam-${index}`)?.getContext('2d');
        const labels = report.chart?.labels || (report.subjects || []).map((subject) => subject.name);
        const studentMarks = report.chart?.student_marks || (report.subjects || []).map((subject) => Number(subject.student_mark || 0));
        const classAverageMarks = report.chart?.class_average_marks || (report.subjects || []).map((subject) => Number(subject.class_average_mark || 0));
        if (!ctx) return;
        const chartType = getPrintChartType();
        charts.push(new Chart(ctx, {
            type: getPreviewChartType(chartType),
            data: {
                labels,
                datasets: getPreviewChartDatasets('Student Marks', studentMarks, classAverageMarks, template, chartType),
            },
            options: getPreviewChartOptions(chartType),
        }));
    });
}

function renderExamMatrix(examReports) {
    const host = document.getElementById('pr-exam-sections');
    const allSubjects = latestSubjectCatalog.length
        ? latestSubjectCatalog.map((subject) => ({
            index: subject.index,
            name: subject.name,
            max_mark: subject.max_mark,
            pass_mark: subject.pass_mark,
        }))
        : [...new Map(
            examReports.flatMap((report) => (report.subjects || []).map((subject) => [subject.index || subject.name, subject]))
        ).values()];

    host.innerHTML = `
        <article class="exam-card exam-matrix-card">
            <table class="report-table exam-matrix-table">
                <thead>
                    <tr>
                        <th>Subject</th>
                        ${examReports.map((report) => `<th>${escapeHtml(report.exam)}<br><span class="matrix-subtext">Marks | Avg | Grade</span></th>`).join('')}
                        <th>Best Exam</th>
                        <th>Learning Signal</th>
                    </tr>
                </thead>
                <tbody>
                    ${allSubjects.map((catalogSubject) => {
                        const subjectCells = examReports.map((report) => {
                            const subject = (report.subjects || []).find((item) => (item.index || item.name) === (catalogSubject.index || catalogSubject.name));
                            if (!subject) return '<td>-</td>';
                            return `
                                <td class="${getSubjectScoreClass(subject)}">
                                    <div class="matrix-cell">
                                        <strong>${escapeHtml(getScoreDisplay(subject))}<span class="matrix-subtext"> / ${subject.max_mark || catalogSubject.max_mark}</span></strong>
                                        <span class="matrix-avg">Class Avg: ${escapeHtml(getClassAverageDisplay(subject))}</span>
                                        <span class="matrix-avg">Grade: ${escapeHtml(subject.student_grade || '-')}</span>
                                    </div>
                                </td>
                            `;
                        }).join('');
                        const scored = examReports
                            .map((report) => {
                                const subject = (report.subjects || []).find((item) => (item.index || item.name) === (catalogSubject.index || catalogSubject.name));
                                return subject ? { exam: report.exam, score: Number(subject.student_mark || 0), status: subject.status } : null;
                            })
                            .filter(Boolean);
                        const best = scored.reduce((winner, item) => (!winner || item.score > winner.score ? item : winner), null);
                        const hasRisk = scored.some((item) => String(item.status || '').toLowerCase() === 'fail');
                        const subjectRowClass = hasRisk
                            ? 'subject-row-fail'
                            : (scored.some((item) => {
                                const exam = examReports.find((report) => report.exam === item.exam);
                                const subject = (exam?.subjects || []).find((entry) => (entry.index || entry.name) === (catalogSubject.index || catalogSubject.name));
                                return getSubjectDelta(subject) > 10;
                            }) ? 'subject-row-strong' : '');
                        return `
                        <tr class="${subjectRowClass}">
                            <td><strong>${escapeHtml(catalogSubject.name)}</strong><br><span class="matrix-subtext">Max ${catalogSubject.max_mark || '-'} | Pass ${catalogSubject.pass_mark || '-'}</span></td>
                            ${subjectCells}
                            <td><strong>${escapeHtml(best?.exam || '-')}</strong><br><span class="matrix-subtext">${best ? best.score : '-'}</span></td>
                            <td>
                                <div class="matrix-cell">
                                    <strong>${hasRisk ? 'Needs support' : 'On track'}</strong>
                                    <span class="matrix-avg">${hasRisk ? 'One or more exam scores below pass mark' : 'No failed subject in selected exams'}</span>
                                </div>
                            </td>
                        </tr>
                    `;}).join('')}
                </tbody>
            </table>
            <div class="exam-summary matrix-summary">
                ${examReports.map((report) => `
                    <div class="exam-kpi">
                        <span>${escapeHtml(report.exam)}</span>
                        <strong>${report.student_percentage}%</strong>
                        <span class="matrix-avg">${escapeHtml(report.student_grade || '-')}</span>
                    </div>
                `).join('')}
            </div>
        </article>
    `;
}

function syncRemarksAndSignatures() {
    document.getElementById('pr-remarks-preview').textContent = els.remarks.value.trim() || 'Growth highlights and next-step guidance will appear here.';
    document.getElementById('pr-sign-left-preview').textContent = els.signLeft.value.trim() || lastProfile?.signature_left || 'Class Teacher';
    document.getElementById('pr-sign-center-preview').textContent = els.signCenter.value.trim() || lastProfile?.signature_center || 'Principal';
    document.getElementById('pr-sign-right-preview').textContent = els.signRight.value.trim() || lastProfile?.signature_right || 'Parent / Guardian';
    syncPhotoVisibility();
}

function resetRenderSurface() {
    latestSingleReport = null;
    latestBatchReports = [];
    els.report.dataset.examReports = '[]';
    els.batchStack.innerHTML = '';
    els.batchStack.classList.add('hidden');
    els.report.classList.add('hidden');
    els.empty.classList.remove('hidden');
    setEmptyStateDefault();
    els.print.disabled = true;
    els.exportPdf.disabled = true;
    els.whatsapp.disabled = true;
    document.getElementById('pr-email').disabled = true;
    document.getElementById('pr-sms').disabled = true;
    document.getElementById('pr-summary-narrative').textContent = 'Generate a report to see the professional summary insight for this learner.';
}

function setActionAvailability(enabled) {
    els.print.disabled = !enabled;
    els.exportPdf.disabled = !enabled;
    els.whatsapp.disabled = !enabled;
    document.getElementById('pr-email').disabled = !enabled;
    document.getElementById('pr-sms').disabled = !enabled;
    document.dispatchEvent(new Event('progress-reports-updated'));
}

async function fetchProgressReport(studId, section, selection = {year:els.academicYear.value,course:els.course.value,exams:getSelectedExams()}) {
    return apiClient.post('/progress-report/generate', {
        academic_year: selection.year,
        course: selection.course,
        section,
        stud_id: studId,
        exams: selection.exams,
    });
}

function buildBatchExamMarkup(report, template) {
    const labels = getDisplayColumnLabels();
    if (template.id === 'with-charts') {
        return buildWithChartsStaticMarkup(report);
    }
    if (template.id === 'insight-grid') {
        const subjectNames = [...new Set((report.exam_reports || []).flatMap((examReport) => (examReport.subjects || []).map((subject) => subject.name)))];
        return `
            <table class="report-table exam-matrix-table">
                <thead>
                    <tr>
                        <th>Exam</th>
                        ${subjectNames.map((name) => `<th>${escapeHtml(name)}</th>`).join('')}
                        <th>Total</th>
                        <th>%</th>
                        <th>Learning Signal</th>
                    </tr>
                </thead>
                <tbody>
                    ${(report.exam_reports || []).map((examReport) => `
                        <tr class="${getExamRowClass(examReport)}">
                            <td><strong>${escapeHtml(examReport.exam)}</strong></td>
                            ${subjectNames.map((name) => {
                                const subject = (examReport.subjects || []).find((item) => item.name === name);
                                if (!subject) return '<td>-</td>';
                                return `
                                    <td class="${getSubjectScoreClass(subject)}">
                                        <div class="matrix-cell">
                                            <strong>${escapeHtml(getScoreDisplay(subject))}<span class="matrix-subtext"> / ${subject.max_mark}</span></strong>
                                            <span class="matrix-avg">Class Avg: ${escapeHtml(getClassAverageDisplay(subject))}</span>
                                            <span class="matrix-avg">${escapeHtml(softenResultLabel(subject.status))}</span>
                                        </div>
                                    </td>
                                `;
                            }).join('')}
                            <td><strong>${examReport.student_total}</strong><span class="matrix-subtext"> / ${examReport.total_max}</span></td>
                            <td>
                                <div class="matrix-cell">
                                    <strong>${examReport.student_percentage}%</strong>
                                    <span class="matrix-avg">Grade: ${escapeHtml(examReport.student_grade || '-')}</span>
                                </div>
                            </td>
                            <td>
                                <div class="matrix-cell">
                                    <strong>${examReport.class_average_percentage}% Avg</strong>
                                    <span class="matrix-avg">${escapeHtml(softenResultLabel(examReport.result))}</span>
                                    <span class="matrix-avg">${escapeHtml(examReport.student_percentage >= examReport.class_average_percentage ? 'Advancing Well' : 'Growing Well')}</span>
                                </div>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    return (report.exam_reports || []).map((examReport) => `
        <article class="exam-card">
            <div class="section-title-row">
                <h3>${escapeHtml(examReport.exam)}</h3>
                <strong>${escapeHtml(softenResultLabel(examReport.result))}</strong>
            </div>
            <div class="exam-summary">
                <div class="exam-kpi"><span>Student %</span><strong>${examReport.student_percentage}%</strong></div>
                <div class="exam-kpi"><span>Class Avg %</span><strong>${examReport.class_average_percentage}%</strong></div>
                <div class="exam-kpi"><span>Student Total</span><strong>${examReport.student_total} / ${examReport.total_max}</strong></div>
                <div class="exam-kpi"><span>Overall Grade</span><strong>${escapeHtml(examReport.student_grade || '-')}</strong></div>
            </div>
            <table class="report-table">
                <thead>
                    <tr>
                        <th class="subject-col-subject">Subject</th>
                        <th class="subject-col-max">Max</th>
                        <th class="subject-col-pass">Pass</th>
                        <th class="subject-col-score">${labels.student}</th>
                        <th class="subject-col-average">${labels.average}</th>
                        <th class="subject-col-status">Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${(examReport.subjects || []).map((subject) => `
                        <tr class="${getSubjectRowClass(subject)}">
                            <td>${escapeHtml(subject.name)}</td>
                            <td>${subject.max_mark}</td>
                            <td>${subject.pass_mark}</td>
                            <td class="${getSubjectScoreClass(subject)}">${escapeHtml(getScoreDisplay(subject))}</td>
                            <td>${escapeHtml(getClassAverageDisplay(subject))}</td>
                            <td><span class="status-chip ${isFailSubject(subject) ? 'status-fail' : 'status-pass'}">${escapeHtml(softenResultLabel(subject.status))}</span></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </article>
    `).join('');
}

function buildChartBarRow(label, studentValue, averageValue, maxValue = 100) {
    const denominator = Math.max(Number(maxValue) || 100, Number(studentValue) || 0, Number(averageValue) || 0, 1);
    const studentWidth = clampPercent((Number(studentValue || 0) / denominator) * 100);
    const averageWidth = clampPercent((Number(averageValue || 0) / denominator) * 100);
    const includeAverage = shouldPrintClassAverage();
    return `
        <div class="with-charts-bar-row">
            <strong>${escapeHtml(label || '-')}</strong>
            <div class="with-charts-bars">
                <span class="with-charts-bar with-charts-bar-student" style="width: ${studentWidth}%"></span>
                ${includeAverage ? `<span class="with-charts-bar with-charts-bar-average" style="width: ${averageWidth}%"></span>` : ''}
            </div>
            <small>${escapeHtml(studentValue ?? '-')}${includeAverage ? ` | Avg ${escapeHtml(averageValue ?? '-')}` : ''}</small>
        </div>
    `;
}

function buildWithChartsStaticMarkup(report) {
    const exams = report.exam_reports || [];
    if (!exams.length) {
        return '<article class="exam-card with-charts-empty">No exam data available for selected filters.</article>';
    }
    const avgScore = weightedPercentage(exams);
    const avgClass = weightedPercentage(exams, 'class_average_total');
    const totalMarks = exams.reduce((sum, exam) => sum + Number(exam.student_total || 0), 0);
    const totalMax = exams.reduce((sum, exam) => sum + Number(exam.total_max || 0), 0);
    const bestExam = exams.reduce((best, exam) => (
        !best || Number(exam.student_percentage || 0) > Number(best.student_percentage || 0) ? exam : best
    ), null);

    return `
        <section class="with-charts-static">
            <div class="with-charts-kpis">
                <div><span>Exam Average</span><strong>${avgScore.toFixed(1)}%</strong></div>
                ${shouldPrintClassAverage() ? `<div><span>Class Average</span><strong>${avgClass.toFixed(1)}%</strong></div>` : ''}
                <div><span>Total Marks</span><strong>${totalMarks} / ${totalMax || '-'}</strong></div>
                <div><span>Best Exam</span><strong>${escapeHtml(bestExam?.exam || '-')}</strong></div>
            </div>
            <article class="with-charts-panel">
                <div class="section-title-row">
                    <h3>Selected Exam Comparison</h3>
                    <strong>${shouldPrintClassAverage() ? 'Student | Class Avg' : 'Student'}</strong>
                </div>
                <div class="with-charts-bars-list">
                    ${exams.map((exam) => buildChartBarRow(exam.exam, exam.student_percentage, exam.class_average_percentage, 100)).join('')}
                </div>
            </article>
            <div class="with-charts-card-grid">
                ${exams.map((exam) => `
                    <article class="exam-card with-charts-exam-card">
                        <div class="section-title-row">
                            <h3>${escapeHtml(exam.exam || 'Exam')}</h3>
                            <strong>${escapeHtml(exam.student_grade || softenResultLabel(exam.result))}</strong>
                        </div>
                        <div class="exam-summary">
                            <div class="exam-kpi"><span>Student %</span><strong>${escapeHtml(exam.student_percentage ?? '-')}%</strong></div>
                            ${shouldPrintClassAverage() ? `<div class="exam-kpi"><span>Class Avg %</span><strong>${escapeHtml(exam.class_average_percentage ?? '-')}%</strong></div>` : ''}
                            <div class="exam-kpi"><span>Total</span><strong>${escapeHtml(exam.student_total ?? '-')} / ${escapeHtml(exam.total_max ?? '-')}</strong></div>
                            <div class="exam-kpi"><span>Rank</span><strong>${escapeHtml(exam.student_rank || '-')} / ${escapeHtml(exam.class_strength || '-')}</strong></div>
                        </div>
                        <div class="with-charts-bars-list compact">
                            ${(exam.subjects || []).map((subject) => buildChartBarRow(
                                subject.name,
                                subject.student_mark,
                                subject.class_average_mark,
                                subject.max_mark
                            )).join('')}
                        </div>
                    </article>
                `).join('')}
            </div>
        </section>
    `;
}

function buildBatchWithChartsSheet(report, index) {
    const school = report.school_profile || {};
    const student = report.student || {};
    return `
        <section class="report-sheet template-with-charts exam-only-report">
            <section class="school-header">
                <div class="school-header-logo">
                    ${school.logo_base64 ? `<img src="data:image/*;base64,${school.logo_base64}" alt="Institute logo">` : ''}
                </div>
                <div class="school-header-copy">
                    <h1>${escapeHtml(school.school_name || school.SchoolName || school.name || 'Institute ERP')}</h1>
                    <p class="subline">with charts | ${index + 1}. ${escapeHtml(student.name || '')} | ${escapeHtml(student.course || '')} ${escapeHtml(student.section || '')} | AY ${escapeHtml(student.academic_year || els.academicYear.value || '-')}</p>
                    <p>${escapeHtml(school.address_line1 || '')}</p>
                    <p>${escapeHtml(school.contact_info || '')}</p>
                </div>
            </section>
            <section class="report-section report-section-exams">
                <div class="section-title-row">
                    <h2>Exams Data With Charts</h2>
                    <strong>${escapeHtml(student.stud_id || student.admn_no || '')}</strong>
                </div>
                ${buildWithChartsStaticMarkup(report)}
            </section>
        </section>
    `;
}

function renderBatchReports(reports, scopeLabel) {
    const template = getTemplateConfig();
    const showPhoto = els.includePhoto.value !== 'no';
    els.report.classList.add('hidden');
    els.batchStack.className = `batch-stack template-${template.id}`;
    if (template.id === 'with-charts') {
        els.batchStack.innerHTML = reports.slice(0,1).map((report, index) => buildBatchWithChartsSheet(report, index)).join('');
        els.batchStack.classList.remove('hidden');
        els.empty.classList.add('hidden');
        setActionAvailability(true);
        return;
    }
    els.batchStack.innerHTML = reports.slice(0,1).map((report, index) => `
        <section class="report-sheet template-${template.id}">
            <section class="school-header">
                <div class="school-header-logo">
                    ${report.school_profile?.logo_base64 ? `<img src="data:image/*;base64,${report.school_profile.logo_base64}" alt="Institute logo">` : ''}
                </div>
                <div class="school-header-copy">
                    <h1>${escapeHtml(report.school_profile?.school_name || report.school_profile?.SchoolName || report.school_profile?.name || 'Institute ERP')}</h1>
                    <p class="subline">${escapeHtml(report.school_profile?.sub_line || '')}</p>
                    <p>${escapeHtml(report.school_profile?.address_line1 || '')}</p>
                    <p>${escapeHtml(report.school_profile?.address_line2 || '')}</p>
                    <p>${escapeHtml(report.school_profile?.address_line3 || '')}</p>
                    <p>${escapeHtml(report.school_profile?.contact_info || '')}</p>
                </div>
            </section>
            <section class="report-section">
                <div class="section-title-row">
                    <h2>${index + 1}. ${escapeHtml(report.student?.name || '')}</h2>
                    <div class="attendance-pill">${report.attendance?.percentage || 0}% ${attendanceTone(report.attendance?.percentage || 0)}</div>
                </div>
                <div class="profile-grid">
                    ${showPhoto ? `
                        <div class="photo-card">
                            <img src="${escapeHtml(getStudentPhotoSrc(report.student || {}))}" alt="Student photo" onerror="this.onerror=null;this.src='${STUDENT_PHOTO_PLACEHOLDER}'">
                        </div>
                    ` : ''}
                    <div class="info-card">
                        <div class="info-grid">
                            <div><span>Student ID</span><strong>${escapeHtml(report.student?.stud_id || '')}</strong></div>
                            <div><span>Admission No</span><strong>${escapeHtml(report.student?.admn_no || '')}</strong></div>
                            <div><span>Name</span><strong>${escapeHtml(report.student?.name || '')}</strong></div>
                            <div><span>Father Name</span><strong>${escapeHtml(report.student?.father_name || '')}</strong></div>
                            <div><span>Mother Name</span><strong>${escapeHtml(report.student?.mother_name || '')}</strong></div>
                            <div><span>Gender</span><strong>${escapeHtml(report.student?.gender || '')}</strong></div>
                            <div><span>Course</span><strong>${escapeHtml(report.student?.course || '')}</strong></div>
                            <div><span>Section</span><strong>${escapeHtml(report.student?.section || '')}</strong></div>
                            <div><span>Academic Year</span><strong>${escapeHtml(report.student?.academic_year || '')}</strong></div>
                            <div><span>DOB</span><strong>${escapeHtml(report.student?.dob || '')}</strong></div>
                            <div><span>Mobile</span><strong>${escapeHtml(report.student?.mobile || '')}</strong></div>
                        </div>
                    </div>
                </div>
                <div class="rank-strip">
                    ${(report.exam_reports || []).map((examReport) => `
                        <div>
                            <span>${escapeHtml(examReport.exam || 'Exam')}</span>
                            <strong>Rank ${escapeHtml(examReport.student_rank || '-')} / ${escapeHtml(examReport.class_strength || '-')}</strong>
                            <small>${escapeHtml(examReport.student_percentile ?? 0)} percentile</small>
                        </div>
                    `).join('')}
                </div>
                ${els.includeAttendance.value === 'no' ? '' : `
                    <section class="report-section">
                        <div class="section-title-row">
                            <h2>Attendance Overview</h2>
                            <div class="attendance-pill">${report.attendance?.percentage || 0}% ${attendanceTone(report.attendance?.percentage || 0)} | AY ${report.attendance?.academic_year || els.academicYear.value}</div>
                        </div>
                        <table class="report-table attendance-table">
                            <thead>
                                ${buildAttendanceHeaderHtml(report.attendance?.months || [])}
                            </thead>
                            <tbody>
                                <tr>
                                    <td>Working Days</td>
                                    ${(report.attendance?.months || []).map((month) => `<td>${month.working_days}</td>`).join('')}
                                    <td>${report.attendance?.total_working_days || 0}</td>
                                </tr>
                                <tr>
                                    <td>Present Days</td>
                                    ${(report.attendance?.months || []).map((month) => `<td>${month.present_days}</td>`).join('')}
                                    <td>${report.attendance?.total_present_days || 0}</td>
                                </tr>
                            </tbody>
                        </table>
                    </section>
                `}
                ${buildBatchExamMarkup(report, template)}
            </section>
            <section class="report-section">
                <div class="section-title-row">
                    <h2>Growth Notes</h2>
                </div>
                <div class="remarks-box">${escapeHtml(els.remarks.value.trim() || 'This report highlights current strengths, healthy momentum, and supportive next steps for continued growth.')}</div>
                <div class="signature-row">
                    <div class="signature-box"><span>${escapeHtml(els.signLeft.value.trim() || report.school_profile?.signature_left || 'Class Teacher')}</span></div>
                    <div class="signature-box"><span>${escapeHtml(els.signCenter.value.trim() || report.school_profile?.signature_center || 'Principal')}</span></div>
                    <div class="signature-box"><span>${escapeHtml(els.signRight.value.trim() || report.school_profile?.signature_right || 'Parent / Guardian')}</span></div>
                </div>
            </section>
        </section>
    `).join('');
    els.batchStack.classList.remove('hidden');
    els.empty.classList.add('hidden');
    setActionAvailability(true);
}

async function generateReport() {
    const exams = getSelectedExams();
    if (!els.academicYear.value || !els.course.value || !els.section.value || !els.student.value) {
        showToast('Select academic year, course, section, and student.', 'error');
        return;
    }
    if (!exams.length) {
        showToast('Select at least one exam.', 'error');
        return;
    }

    const version = ++generationVersion;
    resetRenderSurface();
    clearCharts();
    els.batchStack.innerHTML = '';
    els.batchStack.className = 'batch-stack hidden';
    els.report.classList.add('hidden');
    els.empty.classList.add('hidden');
    els.generate.disabled = true;
    try {
        const result = await fetchProgressReport(els.student.value, els.section.value);
        if (version !== generationVersion) return;
        latestSingleReport = result;
        latestSubjectCatalog = result.subject_catalog || [];

        applySchoolProfile(result.school_profile || {});
        const student = result.student || {};
        document.getElementById('pr-stud-id').textContent = student.stud_id || '';
        document.getElementById('pr-admn-no').textContent = student.admn_no || '';
        document.getElementById('pr-stud-name').textContent = student.name || '';
        document.getElementById('pr-father-name').textContent = student.father_name || '';
        document.getElementById('pr-mother-name').textContent = student.mother_name || '';
        document.getElementById('pr-gender').textContent = student.gender || '';
        document.getElementById('pr-course-label').textContent = student.course || '';
        document.getElementById('pr-section-label').textContent = student.section || '';
        document.getElementById('pr-ay-label').textContent = student.academic_year || '';
        document.getElementById('pr-dob').textContent = student.dob || '';
        document.getElementById('pr-mobile').textContent = student.mobile || '';
        setPhoto(student);

        renderAttendance(result.attendance || { months: [], total_working_days: 0, total_present_days: 0, percentage: 0 });
        els.report.dataset.examReports = JSON.stringify(result.exam_reports || []);
        applyTemplate(els.template.value || currentTemplate);
        renderExamSections(result.exam_reports || []);
        renderReportIntelligence(student, result.attendance || {}, result.exam_reports || []);
        syncRemarksAndSignatures();

        els.report.classList.remove('hidden');
        latestBatchReports = [];
        setActionAvailability(true);
        els.report.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
        if (version !== generationVersion) return;
        console.error(error);
        resetRenderSurface();
        showToast(error?.message || 'Unable to generate the progress report right now.', 'error');
    } finally {
        if (version === generationVersion) els.generate.disabled = false;
    }
}

async function generateBatch(scope, retry = false) {
    if (els.generate.disabled) return;
    const selection = retry && batchContext ? batchContext.selection : {year:els.academicYear.value, course:els.course.value, exams:getSelectedExams()};
    if (!selection.year || !selection.course || !selection.exams.length) { showToast('Select academic year, class and at least one exam.', 'error'); return; }
    const selectedSections = [...document.querySelectorAll('#pr-multi-sections input:checked')].map(input => input.value);
    const sections = scope === 'class' ? (sectionsMap[selection.course] || []) : selectedSections.length ? selectedSections : [els.section.value].filter(Boolean);
    if (!sections.length) { showToast('Select at least one section.', 'error'); return; }
    const version = ++generationVersion;
    els.generate.disabled = true;
    setActionAvailability(false);
    try {
        let entries = retry ? batchFailures.map(item => item.student) : [];
        if (!retry) {
            for (const section of sections) {
                const result = await apiClient.get(`/studentDetailedView/students?${new URLSearchParams({ course: selection.course, section, academic_year: selection.year })}`);
                if (version !== generationVersion) return;
                entries.push(...(result.data || []).map(student => ({studId:student.Stud_ID, name:student.Stud_Name, section})));
            }
            if (scope === 'selected') {
                const selected = new Set([...document.querySelectorAll('#pr-multi-students input:checked')].map(input => input.value));
                entries = entries.filter(student => selected.has(student.studId));
            }
            entries = [...new Map(entries.map(student => [student.studId,student])).values()];
            latestBatchReports = []; latestSingleReport = null;
            clearCharts(); els.report.classList.add('hidden');
            els.batchStack.innerHTML = ''; els.batchStack.classList.add('hidden');
        }
        if (!entries.length) { showToast('No selected students were found in this scope.', 'error'); return; }
        batchContext = {scope, selection}; batchFailures = [];
        for (let index = 0; index < entries.length; index++) {
            if (version !== generationVersion) return;
            const student = entries[index];
            setBatchProgress(index, entries.length, `Generating ${index + 1} of ${entries.length}`);
            try {
                const report = await fetchProgressReport(student.studId, student.section, selection);
                if (version !== generationVersion) return;
                latestSubjectCatalog = report.subject_catalog || latestSubjectCatalog;
                latestBatchReports.push(report);
            } catch (error) {
                if (version !== generationVersion) return;
                batchFailures.push({student, reason:error.message || 'Report request failed'});
            }
            document.getElementById('pr-batch-feedback').textContent = `${index + 1}/${entries.length} processed · ${latestBatchReports.length} successful · ${batchFailures.length} failed`;
            await new Promise(resolve => setTimeout(resolve, 0));
        }
        if (version !== generationVersion) return;
        if (latestBatchReports.length) renderBatchReports(latestBatchReports, scope === 'class' ? 'Class Reports' : scope === 'selected' ? 'Selected Student Reports' : 'Section Reports');
        else { resetRenderSurface(); showToast('No reports completed. Review the failures and retry.', 'error'); }
        document.getElementById('pr-batch-failures').textContent = batchFailures.map(item => `${item.student.name || item.student.studId}: ${item.reason}`).join('\n');
        document.getElementById('pr-retry-failed').hidden = !batchFailures.length;
    } catch (error) {
        if (version === generationVersion) { resetRenderSurface(); showToast(error.message || 'Unable to generate reports.', 'error'); }
    } finally {
        if (version === generationVersion) els.generate.disabled = false;
    }
}

function buildExportCover(title, subtitle) {
    return `
        <section style="padding:24px 0 20px;border-bottom:2px solid #dbeafe;margin-bottom:18px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
                <div>
                    <div style="font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#2563eb;font-weight:800;">${escapeHtml(school.school_name || school.SchoolName || school.name || 'Institute ERP')}</div>
                    <h1 style="margin:8px 0 6px;font-size:30px;line-height:1;color:#0f172a;">${escapeHtml(title)}</h1>
                    <p style="margin:0;color:#475569;font-size:14px;">${escapeHtml(subtitle)}</p>
                </div>
                <div style="text-align:right;color:#64748b;font-size:13px;">
                    <div>Academic Year: ${escapeHtml(els.academicYear.value || '-')}</div>
                    <div>Generated: ${new Date().toLocaleString()}</div>
                </div>
            </div>
        </section>
    `;
}

function buildSingleExportHtml() {
    const studentName = latestSingleReport?.student?.name || 'Student';
    const subtitle = `${latestSingleReport?.student?.course || ''} | ${latestSingleReport?.student?.section || ''} | Admission ${latestSingleReport?.student?.admn_no || ''}`;
    return `
        ${buildExportCover(`${studentName} Progress Report`, subtitle)}
        ${els.report.outerHTML}
    `;
}

function buildBatchExportHtml() {
    const title = els.section.value
        ? `${els.course.value} ${els.section.value} Progress Reports`
        : `${els.course.value} Progress Reports`;
    const subtitle = `${latestBatchReports.length} students included`;
    return `
        ${buildExportCover(title, subtitle)}
        ${els.batchStack.innerHTML}
    `;
}

function getReportListForOutput() {
    if (latestBatchReports.length) return latestBatchReports;
    return latestSingleReport ? [latestSingleReport] : [];
}

function getPrintableSubjects(report) {
    const examReports = report.exam_reports || [];
    const catalog = report.subject_catalog?.length ? report.subject_catalog : latestSubjectCatalog;
    if (catalog?.length) {
        return catalog.map((subject) => ({
            index: subject.index,
            name: subject.name,
            max_mark: subject.max_mark,
            pass_mark: subject.pass_mark,
        }));
    }
    return [...new Map(
        examReports.flatMap((exam) => (exam.subjects || []).map((subject) => [subject.index || subject.name, subject]))
    ).values()];
}

function getPrintableSubjectCell(subject) {
    if (!subject) return '<span class="prp-empty">-</span>';
    return `
        <strong>${escapeHtml(getScoreDisplay(subject))}</strong>
        ${shouldPrintClassAverage() ? `<small>Avg ${escapeHtml(getClassAverageDisplay(subject))}</small>` : ''}
        <small>${escapeHtml(softenResultLabel(subject.status))}</small>
    `;
}

function buildPrintableExamMatrix(report) {
    const exams = report.exam_reports || [];
    const subjects = getPrintableSubjects(report);
    const matrixSubline = shouldPrintClassAverage() ? 'Marks | Class Avg | Status' : 'Marks | Status';
    if (!exams.length) {
        return '<div class="prp-empty-box">No exam data available for selected filters.</div>';
    }

    return `
        <section class="prp-section prp-marks-section">
            <div class="prp-section-head">
                <h2>Exams and Marks</h2>
                <span>${exams.length} exam${exams.length === 1 ? '' : 's'} selected</span>
            </div>
            <table class="prp-table prp-marks-table">
                <thead>
                    <tr>
                        <th class="prp-subject-col">Subject</th>
                        ${exams.map((exam) => `<th>${escapeHtml(exam.exam)}<br><small>${matrixSubline}</small></th>`).join('')}
                    </tr>
                </thead>
                <tbody>
                    ${subjects.map((catalogSubject) => {
                        const rowSubjects = exams
                            .map((exam) => (exam.subjects || []).find((item) => (item.index || item.name) === (catalogSubject.index || catalogSubject.name)))
                            .filter(Boolean);
                        const rowClass = rowSubjects.some(isFailSubject)
                            ? 'subject-row-fail'
                            : (rowSubjects.some((subject) => getSubjectDelta(subject) > 10) ? 'subject-row-strong' : '');
                        return `
                        <tr class="${rowClass}">
                            <td class="prp-subject-cell">
                                <strong>${escapeHtml(catalogSubject.name)}</strong>
                                <small>Max ${escapeHtml(catalogSubject.max_mark || '-')} | Pass ${escapeHtml(catalogSubject.pass_mark || '-')}</small>
                            </td>
                            ${exams.map((exam) => {
                                const subject = (exam.subjects || []).find((item) => (item.index || item.name) === (catalogSubject.index || catalogSubject.name));
                                return `<td class="${getSubjectScoreClass(subject)}">${getPrintableSubjectCell(subject)}</td>`;
                            }).join('')}
                        </tr>
                    `;}).join('')}
                </tbody>
            </table>
            <div class="prp-exam-summary">
                ${exams.map((exam) => `
                    <div>
                        <span>${escapeHtml(exam.exam)}</span>
                        <strong>${escapeHtml(exam.student_percentage ?? '-')}%</strong>
                        <small>${escapeHtml(exam.student_total ?? '-')} / ${escapeHtml(exam.total_max ?? '-')} | ${escapeHtml(exam.student_grade || '-')}</small>
                    </div>
                `).join('')}
            </div>
        </section>
    `;
}

function getReportComputedStats(report) {
    const exams = report.exam_reports || [];
    const attendance = report.attendance || {};
    const avgScore = weightedPercentage(exams);
    const avgClass = weightedPercentage(exams, 'class_average_total');
    const totalMarks = exams.reduce((sum, exam) => sum + Number(exam.student_total || 0), 0);
    const totalMax = exams.reduce((sum, exam) => sum + Number(exam.total_max || 0), 0);
    const rankedExams = exams.filter((exam) => Number(exam.student_rank) > 0 && Number(exam.class_strength) > 0);
    const bestRank = rankedExams.reduce((best, exam) => (!best || Number(exam.student_rank) < Number(best.student_rank) ? exam : best), null);
    const failedSubjects = exams.flatMap((exam) => (exam.subjects || []).filter(isFailSubject).map((subject) => subject.name));
    const allSubjects = exams.flatMap((exam) => exam.subjects || []);
    const strongSubjects = [...new Set(allSubjects.filter((subject) => Number(subject.student_percentage || 0) >= 80).map((subject) => subject.name))];
    const supportSubjects = [...new Set(allSubjects.filter((subject) => Number(subject.student_percentage || 0) < 60 || isFailSubject(subject)).map((subject) => subject.name))];
    return {
        exams,
        attendance,
        avgScore,
        avgClass,
        totalMarks,
        totalMax,
        bestRank,
        failedSubjects,
        strongSubjects,
        supportSubjects,
        resultStatus: !exams.length ? 'No recorded results' : exams.some(exam => ['Incomplete','N/A'].includes(exam.result)) ? 'Incomplete' : failedSubjects.length || exams.some(exam => exam.result === 'Fail') ? 'Needs Improvement' : exams.every(exam => exam.result === 'Pass') ? 'Pass — selected exams' : 'Review required',
    };
}

function buildPrintableParentSummary(report) {
    if (!isChecked(els.printSummary, true)) return '';
    const student = report.student || {};
    const stats = getReportComputedStats(report);
    return `
        <section class="prp-section prp-parent-summary">
            <div class="prp-section-head">
                <h2>Parent Summary</h2>
                <span>${escapeHtml(stats.resultStatus)}</span>
            </div>
            <div class="prp-summary-grid">
                <div><span>Overall</span><strong>${stats.avgScore.toFixed(1)}%</strong><small>${stats.totalMarks} / ${stats.totalMax || '-'}</small></div>
                ${shouldPrintClassAverage() ? `<div><span>Class Avg</span><strong>${stats.avgClass.toFixed(1)}%</strong><small>${stats.avgScore >= stats.avgClass ? 'Above class trend' : 'Below class trend'}</small></div>` : ''}
                ${shouldPrintAttendanceBlock() ? `<div><span>Attendance</span><strong>${Number(stats.attendance.total_working_days)>0 ? escapeHtml(stats.attendance.percentage)+'%' : 'Not recorded'}</strong><small>Recorded working days only</small></div>` : ''}
                <div><span>Best Rank</span><strong>${stats.bestRank ? `${escapeHtml(stats.bestRank.student_rank)} / ${escapeHtml(stats.bestRank.class_strength)}` : '-'}</strong><small>${escapeHtml(stats.bestRank?.exam || 'Rank not available')}</small></div>
            </div>
            <div class="prp-summary-notes">
                <p><strong>Strengths:</strong> ${escapeHtml(stats.strongSubjects.slice(0, 5).join(', ') || `${student.name || 'Student'} is building steady academic habits.`)}</p>
                <p><strong>Support Areas:</strong> ${escapeHtml(stats.supportSubjects.slice(0, 5).join(', ') || 'No major risk area found in the selected exams.')}</p>
            </div>
        </section>
    `;
}

function buildPrintableTermComparison(report) {
    if (!isChecked(els.printTermComparison)) return '';
    const exams = report.exam_reports || [];
    if (exams.length < 2) return '';
    return `
        <section class="prp-section prp-term-comparison">
            <div class="prp-section-head">
                <h2>Term / Exam Comparison</h2>
                <span>Selected exam trend</span>
            </div>
            <div class="prp-comparison-grid">
                ${exams.map((exam, index) => {
                    const previous = exams[index - 1];
                    const delta = previous ? Number(exam.student_percentage || 0) - Number(previous.student_percentage || 0) : 0;
                    return `
                        <div class="prp-comparison-card">
                            <span>${escapeHtml(exam.exam || `Exam ${index + 1}`)}</span>
                            <strong>${escapeHtml(exam.student_percentage ?? '-')}%</strong>
                            <small>${index === 0 ? 'Base exam' : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% from previous`}</small>
                        </div>
                    `;
                }).join('')}
            </div>
        </section>
    `;
}

function getSubjectImprovementRows(report) {
    const exams = report.exam_reports || [];
    const subjects = getPrintableSubjects(report);
    return subjects.map((catalogSubject) => {
        const scored = exams.map((exam) => {
            const subject = (exam.subjects || []).find((item) => (item.index || item.name) === (catalogSubject.index || catalogSubject.name));
            return subject ? { exam: exam.exam, mark: Number(subject.student_mark || 0), percentage: Number(subject.student_percentage || 0), max: Number(subject.max_mark || catalogSubject.max_mark || 0) } : null;
        }).filter(Boolean);
        const first = scored[0];
        const latest = scored[scored.length - 1];
        return {
            name: catalogSubject.name,
            first,
            latest,
            delta: first && latest ? latest.percentage - first.percentage : 0,
        };
    });
}

function buildPrintableSubjectImprovement(report) {
    if (!isChecked(els.printSubjectImprovement)) return '';
    const rows = getSubjectImprovementRows(report).filter((row) => row.first && row.latest);
    if (!rows.length) return '';
    return `
        <section class="prp-section prp-subject-improvement">
            <div class="prp-section-head">
                <h2>Subject-wise Improvement</h2>
                <span>First selected exam to latest selected exam</span>
            </div>
            <table class="prp-table prp-compact-table">
                <thead><tr><th>Subject</th><th>First</th><th>Latest</th><th>Change</th></tr></thead>
                <tbody>
                    ${rows.map((row) => `
                        <tr class="${row.delta < 0 ? 'subject-row-fail' : (row.delta >= 10 ? 'subject-row-strong' : '')}">
                            <td class="prp-subject-cell"><strong>${escapeHtml(row.name)}</strong></td>
                            <td>${escapeHtml(row.first.mark)}<small>${escapeHtml(row.first.exam)}</small></td>
                            <td>${escapeHtml(row.latest.mark)}<small>${escapeHtml(row.latest.exam)}</small></td>
                            <td><strong>${row.delta >= 0 ? '+' : ''}${row.delta.toFixed(1)}%</strong></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </section>
    `;
}

function buildPrintableTopperComparison(report) {
    if (!isChecked(els.printTopper)) return '';
    const exams = report.exam_reports || [];
    if (!exams.length) return '';
    return `
        <section class="prp-section prp-topper-comparison">
            <div class="prp-section-head">
                <h2>Student vs Class Avg vs Topper</h2>
                <span>Highest score is shown only when supplied by the marks service</span>
            </div>
            <table class="prp-table prp-compact-table">
                <thead><tr><th>Exam</th><th>Student</th>${shouldPrintClassAverage() ? '<th>Class Avg</th>' : ''}<th>Topper / Highest</th></tr></thead>
                <tbody>
                    ${exams.map((exam) => {
                        const topperPercent = exam.highest_percentage ?? exam.topper_percentage ?? null;
                        return `
                            <tr>
                                <td class="prp-subject-cell"><strong>${escapeHtml(exam.exam || 'Exam')}</strong></td>
                                <td><strong>${escapeHtml(exam.student_percentage ?? '-')}%</strong></td>
                                ${shouldPrintClassAverage() ? `<td>${escapeHtml(exam.class_average_percentage ?? '-')}%</td>` : ''}
                                <td>${topperPercent == null ? 'Not available' : escapeHtml(Math.min(100, Number(topperPercent)).toFixed(1)) + '%'}</td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </section>
    `;
}

function getGradeBucket(percentage) {
    const value = Number(percentage || 0);
    if (value >= 90) return 'A+';
    if (value >= 80) return 'A';
    if (value >= 70) return 'B';
    if (value >= 60) return 'C';
    if (value >= 50) return 'D';
    return 'E';
}

function buildPrintableGradeDistribution(report) {
    if (!isChecked(els.printGradeDistribution)) return '';
    const buckets = {};
    (report.exam_reports || []).flatMap(exam => exam.subjects || []).forEach(subject => {
        const label = subject.status === 'Incomplete' ? 'Missing' : subject.status === 'Absent' ? 'Absent' : subject.status === 'Exempt' ? 'Exempt' : subject.student_grade || 'Not graded';
        buckets[label] = (buckets[label] || 0) + 1;
    });
    return `
        <section class="prp-section prp-grade-distribution">
            <div class="prp-section-head">
                <h2>Grade Distribution</h2>
                <span>Selected subjects</span>
            </div>
            <div class="prp-grade-grid">
                ${Object.entries(buckets).map(([grade, count]) => `<div><span>${escapeHtml(grade)}</span><strong>${count}</strong></div>`).join('')}
            </div>
        </section>
    `;
}

function buildPrintableResultStatus(report) {
    if (!isChecked(els.printResultStatus)) return '';
    const stats = getReportComputedStats(report);
    return `
        <section class="prp-section prp-result-status">
            <div class="prp-section-head">
                <h2>Promotion / Result Status</h2>
                <span>${escapeHtml(stats.resultStatus)}</span>
            </div>
            <div class="prp-status-box">
                <strong>${escapeHtml(stats.resultStatus)}</strong>
                <p>${escapeHtml(stats.failedSubjects.length ? `Support required in ${[...new Set(stats.failedSubjects)].slice(0, 6).join(', ')}.` : stats.resultStatus.startsWith('Pass') ? 'Selected examination records are passing. Promotion is a school decision.' : 'Complete or review the examination records before making a promotion decision.')}</p>
            </div>
        </section>
    `;
}

function buildPrintableSkills(report) {
    if (!isChecked(els.printSkills)) return '';
    const skills = [['discipline','Discipline'],['homework','Homework'],['participation','Participation'],['punctuality','Punctuality'],['classwork','Classwork'],['behaviour','Behaviour']].map(([key,label])=>[label,document.getElementById('pr-skill-'+key)?.value.trim() || report.skills?.[key] || 'Not recorded']);
    return `
        <section class="prp-section prp-skills-section">
            <div class="prp-section-head">
                <h2>Skills / Behaviour</h2>
                <span>Teacher-entered observations</span>
            </div>
            <div class="prp-skills-grid">
                ${skills.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}
            </div>
        </section>
    `;
}

function buildReferenceQr(seed) {
    const code = qrcode(0, 'M');
    qrcode.stringToBytes = value => Array.from(new TextEncoder().encode(value));
    code.addData(String(seed || 'progress-report'));
    code.make();
    return `<span class="prp-reference-qr">${code.createSvgTag({cellSize:2,margin:8,scalable:true})}</span>`;
}

function buildPrintableQr(report) {
    if (!isChecked(els.printQr)) return '';
    const student = report.student || {};
    const verifyText = `${student.stud_id || student.admn_no || ''}-${student.academic_year || els.academicYear.value || ''}-${(report.exam_reports || []).map((exam) => exam.exam).join('|')}`;
    return `
        <section class="prp-section prp-qr-section">
            <div class="prp-section-head">
                <h2>Report Verification</h2>
                <span>Student record reference · scan and match against school records</span>
            </div>
            <div class="prp-qr-box">
                ${buildReferenceQr(verifyText)}
                <p>Verify against student ID ${escapeHtml(student.stud_id || '-')} and academic year ${escapeHtml(student.academic_year || els.academicYear.value || '-')}.</p>
            </div>
        </section>
    `;
}

function getChartTypeLabel(type = getPrintChartType()) {
    const labels = {
        bar: 'Bar Chart',
        'horizontal-bar': 'Horizontal Bar Chart',
        line: 'Line Chart',
        radar: 'Radar Chart',
        doughnut: 'Doughnut Chart',
        progress: 'Progress Bars',
        heatmap: 'Heatmap Table',
        area: 'Area Trend',
        'comparison-bars': 'Student vs Avg Bars',
        'mini-cards': 'Mini Score Cards',
    };
    return labels[type] || labels.bar;
}

function normalizeChartRows(rows = [], fallbackMax = 100) {
    return rows.slice(0, getPrintLayout() === 'compact' ? 8 : 14).map((row) => {
        const max = Math.max(Number(row.max || fallbackMax || 100), Number(row.student || 0), Number(row.average || 0), 1);
        return {
            label: row.label || '-',
            student: Number(row.student || 0),
            average: Number(row.average || 0),
            max,
            studentPercent: clampPercent((Number(row.student || 0) / max) * 100),
            averagePercent: clampPercent((Number(row.average || 0) / max) * 100),
        };
    });
}

function buildChartSvg(rows, mode = 'line') {
    const normalized = normalizeChartRows(rows);
    if (!normalized.length) return '';
    const width = 240;
    const height = 82;
    const points = normalized.map((row, index) => {
        const x = normalized.length === 1 ? width / 2 : (index / (normalized.length - 1)) * width;
        const y = height - ((row.studentPercent / 100) * (height - 8)) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const averagePoints = normalized.map((row, index) => {
        const x = normalized.length === 1 ? width / 2 : (index / (normalized.length - 1)) * width;
        const y = height - ((row.averagePercent / 100) * (height - 8)) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

    if (mode === 'radar') {
        const cx = 120;
        const cy = 42;
        const radius = 36;
        const polygon = normalized.map((row, index) => {
            const angle = ((Math.PI * 2) / normalized.length) * index - Math.PI / 2;
            const r = (row.studentPercent / 100) * radius;
            return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
        }).join(' ');
        const averagePolygon = normalized.map((row, index) => {
            const angle = ((Math.PI * 2) / normalized.length) * index - Math.PI / 2;
            const r = (row.averagePercent / 100) * radius;
            return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
        }).join(' ');
        return `
            <svg class="print-chart-svg" viewBox="0 0 240 84" role="img" aria-label="Radar chart">
                <circle cx="${cx}" cy="${cy}" r="${radius}" class="print-chart-grid"></circle>
                <circle cx="${cx}" cy="${cy}" r="${radius * 0.62}" class="print-chart-grid"></circle>
                ${shouldPrintClassAverage() ? `<polygon points="${averagePolygon}" class="print-chart-average-poly"></polygon>` : ''}
                <polygon points="${polygon}" class="print-chart-student-poly"></polygon>
            </svg>
        `;
    }

    return `
        <svg class="print-chart-svg" viewBox="0 0 240 84" role="img" aria-label="Line chart">
            <line x1="0" y1="80" x2="240" y2="80" class="print-chart-axis"></line>
            ${shouldPrintClassAverage() ? `<polyline points="${averagePoints}" class="print-chart-average-line"></polyline>` : ''}
            <polyline points="${points}" class="print-chart-student-line"></polyline>
        </svg>
    `;
}

function buildDoughnutChartRows(rows) {
    return normalizeChartRows(rows).map((row) => `
        <div class="print-doughnut-row">
            <span class="print-doughnut" style="--value:${row.studentPercent}"></span>
            <strong>${escapeHtml(row.label)}</strong>
            <small>${escapeHtml(row.student)}${shouldPrintClassAverage() ? ` | Avg ${escapeHtml(row.average)}` : ''}</small>
        </div>
    `).join('');
}

function buildHeatmapChartRows(rows) {
    return `
        <table class="print-heatmap-table">
            <thead>
                <tr>
                    <th>Item</th>
                    <th>Student</th>
                    ${shouldPrintClassAverage() ? '<th>Class Avg</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${normalizeChartRows(rows).map((row) => `
                    <tr>
                        <td>${escapeHtml(row.label)}</td>
                        <td><span class="print-heat-cell" style="--value:${row.studentPercent}">${escapeHtml(row.student)}</span></td>
                        ${shouldPrintClassAverage() ? `<td><span class="print-heat-cell average" style="--value:${row.averagePercent}">${escapeHtml(row.average)}</span></td>` : ''}
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function buildVerticalBarChartRows(rows) {
    const normalized = normalizeChartRows(rows);
    const includeAverage = shouldPrintClassAverage();
    return `
        <div class="print-vertical-bars" style="--count:${Math.max(normalized.length, 1)}">
            ${normalized.map((row) => `
                <div class="print-vertical-bar-group">
                    <div class="print-vertical-bar-track">
                        <span class="print-vertical-bar student" style="height:${row.studentPercent}%"></span>
                        ${includeAverage ? `<span class="print-vertical-bar average" style="height:${row.averagePercent}%"></span>` : ''}
                    </div>
                    <strong>${escapeHtml(row.label)}</strong>
                    <small>${escapeHtml(row.student)}${includeAverage ? ` | Avg ${escapeHtml(row.average)}` : ''}</small>
                </div>
            `).join('')}
        </div>
    `;
}

function buildStaticPrintChart(title, rows, fallbackMax = 100) {
    const type = getPrintChartType();
    const normalized = normalizeChartRows(rows, fallbackMax);
    if (!normalized.length) return '<div class="prp-empty-box">No chart data available.</div>';
    let body = '';
    if (type === 'line' || type === 'area' || type === 'radar') {
        body = `${buildChartSvg(normalized, type)}
            <div class="print-chart-labels">${normalized.map((row) => `<span>${escapeHtml(row.label)}</span>`).join('')}</div>`;
    } else if (type === 'doughnut') {
        body = `<div class="print-doughnut-grid">${buildDoughnutChartRows(normalized)}</div>`;
    } else if (type === 'heatmap') {
        body = buildHeatmapChartRows(normalized);
    } else if (type === 'bar') {
        body = buildVerticalBarChartRows(normalized);
    } else if (type === 'mini-cards') {
        body = `<div class="prp-mini-card-grid">${normalized.map((row) => `
            <div><span>${escapeHtml(row.label)}</span><strong>${escapeHtml(row.student)}</strong>${shouldPrintClassAverage() ? `<small>Avg ${escapeHtml(row.average)}</small>` : ''}</div>
        `).join('')}</div>`;
    } else {
        body = `<div class="with-charts-bars-list ${type === 'horizontal-bar' || type === 'comparison-bars' ? 'horizontal' : ''}">
            ${normalized.map((row) => buildChartBarRow(row.label, row.student, row.average, row.max)).join('')}
        </div>`;
    }

    return `
        <article class="with-charts-panel print-chart-panel">
            ${title ? `<h3>${escapeHtml(title)}</h3>` : ''}
            ${body}
        </article>
    `;
}

function buildPrintableExamCharts(report) {
    const exams = report.exam_reports || [];
    if (!shouldPrintExamCharts() || !exams.length) return '';
    const placement = getPrintChartPlacement();
    const chartType = getPrintChartType();
    const trendRows = exams.map((exam) => ({
        label: exam.exam,
        student: exam.student_percentage,
        average: exam.class_average_percentage,
        max: 100,
    }));

    return `
        <section class="prp-section prp-print-charts-section prp-chart-placement-${escapeHtml(placement)} prp-chart-type-${escapeHtml(chartType)}">
            <div class="prp-section-head">
                <h2>Exams Charts</h2>
                <span>${escapeHtml(getChartTypeLabel(chartType))} | ${exams.length} selected exam${exams.length === 1 ? '' : 's'}</span>
            </div>
            ${buildStaticPrintChart('Exam Percentage Trend', trendRows, 100)}
            <div class="with-charts-card-grid">
                ${exams.map((exam) => `
                    <article class="with-charts-exam-card">
                        <h3>${escapeHtml(exam.exam || 'Exam')}</h3>
                        ${buildStaticPrintChart('', (exam.subjects || []).map((subject) => ({
                            label: subject.name,
                            student: subject.student_mark,
                            average: subject.class_average_mark,
                            max: subject.max_mark || 100,
                        })), Math.max(100, ...(exam.subjects || []).map((subject) => Number(subject.max_mark || 0))))}
                    </article>
                `).join('')}
            </div>
        </section>
    `;
}

function buildPrintableExamCards(report) {
    const exams = report.exam_reports || [];
    const labels = getDisplayColumnLabels();
    const includeAverage = shouldPrintClassAverage();
    if (!exams.length) {
        return '<div class="prp-empty-box">No exam data available for selected filters.</div>';
    }

    return `
        <section class="prp-section prp-marks-section prp-exam-cards-section">
            <div class="prp-section-head">
                <h2>Exams and Marks</h2>
                <span>${escapeHtml(getTemplateConfig().label)}</span>
            </div>
            ${exams.map((exam) => `
                <article class="prp-exam-card">
                    <div class="prp-exam-card-head">
                        <h3>${escapeHtml(exam.exam || 'Exam')}</h3>
                        <strong>${escapeHtml(softenResultLabel(exam.result))}</strong>
                    </div>
                    <div class="prp-card-summary">
                        <div><span>Student %</span><strong>${escapeHtml(exam.student_percentage ?? '-')}%</strong></div>
                        ${includeAverage ? `<div><span>Class Avg %</span><strong>${escapeHtml(exam.class_average_percentage ?? '-')}%</strong></div>` : ''}
                        <div><span>Total</span><strong>${escapeHtml(exam.student_total ?? '-')} / ${escapeHtml(exam.total_max ?? '-')}</strong></div>
                        <div><span>Grade</span><strong>${escapeHtml(exam.student_grade || '-')}</strong></div>
                    </div>
                    <table class="prp-table prp-marks-table prp-exam-card-table">
                        <thead>
                            <tr>
                                <th class="prp-subject-col">Subject</th>
                                <th>Max</th>
                                <th>Pass</th>
                                <th>${escapeHtml(labels.student)}</th>
                                ${includeAverage ? `<th>${escapeHtml(labels.average)}</th>` : ''}
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${(exam.subjects || []).map((subject) => `
                                <tr class="${getSubjectRowClass(subject)}">
                                    <td class="prp-subject-cell"><strong>${escapeHtml(subject.name)}</strong></td>
                                    <td>${escapeHtml(subject.max_mark ?? '-')}</td>
                                    <td>${escapeHtml(subject.pass_mark ?? '-')}</td>
                                    <td class="${getSubjectScoreClass(subject)}"><strong>${escapeHtml(getScoreDisplay(subject))}</strong></td>
                                    ${includeAverage ? `<td>${escapeHtml(getClassAverageDisplay(subject))}</td>` : ''}
                                    <td><span class="status-chip ${isFailSubject(subject) ? 'status-fail' : 'status-pass'}">${escapeHtml(softenResultLabel(subject.status))}</span></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </article>
            `).join('')}
        </section>
    `;
}

function buildPrintableWithChartsReportSheet(report, index = 0) {
    const student = report.student || {};
    const school = report.school_profile || {};
    const exams = report.exam_reports || [];
    const logoMarkup = school.logo_base64
        ? `<img src="data:image/*;base64,${school.logo_base64}" alt="Institute logo">`
        : '';
    return `
        <section class="report-sheet prp-sheet prp-template-with-charts" data-index="${index}">
            <header class="prp-header">
                <div class="prp-logo">${logoMarkup}</div>
                <div class="prp-school">
                    <h1>${escapeHtml(school.school_name || school.SchoolName || school.name || 'Institute ERP')}</h1>
                    <p>${escapeHtml(school.sub_line || '')}</p>
                    <p>${[school.address_line1, school.address_line2, school.address_line3].filter(Boolean).map(escapeHtml).join(' ')}</p>
                    <p>${escapeHtml(school.contact_info || '')}</p>
                </div>
                <div class="prp-title">
                    <strong>with charts</strong>
                    <span>Exams data only</span>
                </div>
            </header>

            <section class="prp-chart-identity">
                <div><span>Student</span><strong>${escapeHtml(student.name || '')}</strong></div>
                <div><span>Class / Section</span><strong>${escapeHtml(student.course || '')} / ${escapeHtml(student.section || '')}</strong></div>
                <div><span>Academic Year</span><strong>${escapeHtml(student.academic_year || els.academicYear.value || '-')}</strong></div>
                <div><span>Exams</span><strong>${exams.length}</strong></div>
            </section>

            ${buildPrintableParentSummary(report)}
            ${buildWithChartsStaticMarkup(report)}
            ${buildPrintableTermComparison(report)}
            ${buildPrintableSubjectImprovement(report)}
            ${buildPrintableTopperComparison(report)}
            ${buildPrintableGradeDistribution(report)}
            ${buildPrintableAttendance(report)}
            ${buildPrintableResultStatus(report)}
            ${buildPrintableSkills(report)}
            ${buildPrintableQr(report)}
        </section>
    `;
}

function buildPrintableAttendance(report) {
    if (!shouldPrintAttendanceBlock()) return '';
    const attendance = report.attendance || {};
    const months = attendance.months || [];
    if (!months.length || !Number(attendance.total_working_days)) return '<section class="prp-section prp-attendance-section"><h2>Attendance</h2><p>No recorded working days for this period.</p></section>';
    return `
        <section class="prp-section prp-attendance-section">
            <div class="prp-section-head">
                <h2>Attendance</h2>
                <span>${escapeHtml(attendance.percentage || 0)}% ${escapeHtml(attendanceTone(attendance.percentage || 0))}</span>
            </div>
            <table class="prp-table prp-attendance-table">
                <thead>
                    <tr>
                        <th>Type</th>
                        ${months.map((month, index) => `<th>${escapeHtml(attendanceMonthLabel(month, index))}</th>`).join('')}
                        <th>Total</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>Working</td>
                        ${months.map((month) => `<td>${escapeHtml(month.working_days ?? 0)}</td>`).join('')}
                        <td>${escapeHtml(attendance.total_working_days || 0)}</td>
                    </tr>
                    <tr>
                        <td>Present</td>
                        ${months.map((month) => `<td>${escapeHtml(month.present_days ?? 0)}</td>`).join('')}
                        <td>${escapeHtml(attendance.total_present_days || 0)}</td>
                    </tr>
                </tbody>
            </table>
        </section>
    `;
}

function buildPrintableReportSheet(report, index = 0) {
    const student = report.student || {};
    const school = report.school_profile || {};
    const template = getTemplateConfig();
    const exams = report.exam_reports || [];
    const attendance = report.attendance || {};
    if (template.id === 'with-charts') {
        return buildPrintableWithChartsReportSheet(report, index);
    }
    const avgScore = weightedPercentage(exams);
    const totalMarks = exams.reduce((sum, exam) => sum + Number(exam.student_total || 0), 0);
    const totalMax = exams.reduce((sum, exam) => sum + Number(exam.total_max || 0), 0);
    const grades = [...new Set(exams.map(exam=>exam.student_grade).filter(Boolean))];
    const grade = grades.length===1 ? grades[0] : grades.length ? 'See exam grades' : '-';
    const rankedExams = exams.filter((exam) => Number(exam.student_rank) > 0 && Number(exam.class_strength) > 0);
    const bestRank = rankedExams.reduce((best, exam) => (!best || Number(exam.student_rank) < Number(best.student_rank) ? exam : best), null);
    const logoMarkup = school.logo_base64
        ? `<img src="data:image/*;base64,${school.logo_base64}" alt="Institute logo">`
        : '';
    const showPhoto = els.includePhoto.value !== 'no';
    const remarks = els.remarks.value.trim() || buildNarrative(student, attendance, exams);
    const conciseRemarks = remarks.length > 220 ? `${remarks.slice(0, 217)}...` : remarks;
    const examMarkup = template.id === 'insight-grid'
        ? buildPrintableExamMatrix(report)
        : buildPrintableExamCards(report);
    return `
        <section class="report-sheet prp-sheet prp-template-${escapeHtml(template.id)}" data-index="${index}">
            <header class="prp-header">
                <div class="prp-logo">${logoMarkup}</div>
                <div class="prp-school">
                    <h1>${escapeHtml(school.school_name || school.SchoolName || school.name || 'Institute ERP')}</h1>
                    <p>${escapeHtml(school.sub_line || '')}</p>
                    <p>${[school.address_line1, school.address_line2, school.address_line3].filter(Boolean).map(escapeHtml).join(' ')}</p>
                    <p>${escapeHtml(school.contact_info || '')}</p>
                </div>
                <div class="prp-title">
                    <strong>Progress Report</strong>
                    <span>AY ${escapeHtml(student.academic_year || els.academicYear.value || '-')}</span>
                </div>
            </header>

            <section class="prp-profile">
                ${showPhoto ? `<div class="prp-photo"><img src="${escapeHtml(getStudentPhotoSrc(student))}" alt="Student photo" onerror="this.onerror=null;this.src='${STUDENT_PHOTO_PLACEHOLDER}'"></div>` : ''}
                <div class="prp-profile-grid">
                    <div><span>Student ID</span><strong>${escapeHtml(student.stud_id || '')}</strong></div>
                    <div><span>Admission No</span><strong>${escapeHtml(student.admn_no || '')}</strong></div>
                    <div><span>Name</span><strong>${escapeHtml(student.name || '')}</strong></div>
                    <div><span>Father</span><strong>${escapeHtml(student.father_name || '')}</strong></div>
                    <div><span>Mother</span><strong>${escapeHtml(student.mother_name || '')}</strong></div>
                    <div><span>Class / Section</span><strong>${escapeHtml(student.course || '')} / ${escapeHtml(student.section || '')}</strong></div>
                    <div><span>Gender</span><strong>${escapeHtml(student.gender || '')}</strong></div>
                    <div><span>DOB</span><strong>${escapeHtml(student.dob || '')}</strong></div>
                </div>
            </section>

            <section class="prp-kpis">
                <div><span>Total</span><strong>${totalMarks} / ${totalMax || '-'}</strong></div>
                <div><span>Average</span><strong>${Number.isFinite(avgScore) ? avgScore.toFixed(1) : '0.0'}%</strong></div>
                <div><span>Grade</span><strong>${escapeHtml(grade)}</strong></div>
                <div><span>Rank</span><strong>${bestRank ? `${escapeHtml(bestRank.student_rank)} / ${escapeHtml(bestRank.class_strength)}` : '-'}</strong></div>
                ${shouldPrintAttendanceBlock() ? `<div><span>Attendance</span><strong>${escapeHtml(attendance.percentage || 0)}%</strong></div>` : ''}
            </section>

            ${buildPrintableParentSummary(report)}
            ${examMarkup}
            ${buildPrintableTermComparison(report)}
            ${buildPrintableSubjectImprovement(report)}
            ${buildPrintableTopperComparison(report)}
            ${buildPrintableGradeDistribution(report)}
            ${buildPrintableExamCharts(report)}
            ${buildPrintableAttendance(report)}
            ${buildPrintableResultStatus(report)}
            ${buildPrintableSkills(report)}
            ${buildPrintableQr(report)}

            ${isChecked(els.printRemarks, true) ? `<section class="prp-section prp-remarks">
                <div class="prp-section-head"><h2>Remarks</h2></div>
                <p>${escapeHtml(conciseRemarks)}</p>
            </section>` : ''}

            ${isChecked(els.printSignatures, true) ? `<footer class="prp-signatures">
                <div><span>${escapeHtml(els.signLeft.value.trim() || school.signature_left || 'Class Teacher')}</span></div>
                <div><span>${escapeHtml(els.signCenter.value.trim() || school.signature_center || 'Principal')}</span></div>
                <div><span>${escapeHtml(els.signRight.value.trim() || school.signature_right || 'Parent / Guardian')}</span></div>
            </footer>` : ''}
        </section>
    `;
}

function getExportFilename() {
    const today = new Date().toISOString().slice(0, 10);
    if (latestSingleReport?.student?.name) {
        return `${latestSingleReport.student.name.replace(/[^\w.-]+/g, '_')}_Progress_Report_${today}.pdf`;
    }
    const scope = els.section.value ? `${els.course.value}_${els.section.value}` : (els.course.value || 'Progress_Report');
    return `${scope.replace(/[^\w.-]+/g, '_')}_Progress_Reports_${today}.pdf`;
}

function getLiveExportNode() {
    if (!els.batchStack.classList.contains('hidden') && latestBatchReports.length) {
        return els.batchStack;
    }
    if (!els.report.classList.contains('hidden')) {
        return els.report;
    }
    return null;
}

function buildReportOutputClone(reports = getReportListForOutput()) {
    if (!reports.length) return null;

    const wrapper = document.createElement('div');
    wrapper.dataset.tableTools = 'off';
    wrapper.className = `pdf-export-root pr-output-root pr-output-${getPdfOrientation()}`;
    wrapper.classList.toggle('pr-output-bw', isBlackWhitePrintEnabled());
    wrapper.classList.toggle('pr-output-with-charts', shouldPrintExamCharts());
    wrapper.classList.toggle('pr-output-no-class-avg', !shouldPrintClassAverage());
    wrapper.classList.add(`pr-output-length-${getPrintReportLength()}`);
    wrapper.classList.add(`pr-output-layout-${getPrintLayout()}`);
    wrapper.classList.add(`pr-output-chart-${getPrintChartType()}`);
    wrapper.classList.add(`pr-output-chart-placement-${getPrintChartPlacement()}`);
    if (reports.length === 1) {
        wrapper.classList.add('single-report');
    }
    wrapper.innerHTML = reports.map((report, index) => buildPrintableReportSheet(report, index)).join('');
    if (getPrintChartPlacement() === 'separate') {
        for (const sheet of [...wrapper.querySelectorAll('.report-sheet')]) {
            const chart = sheet.querySelector('.prp-chart-placement-separate');
            if (!chart) continue;
            const appendix = document.createElement('section');
            appendix.className = sheet.className + ' prp-separate-chart-sheet';
            appendix.dataset.index = sheet.dataset.index;
            const header = sheet.querySelector('.prp-header');
            if (header) appendix.append(header.cloneNode(true));
            chart.style.setProperty('break-before','auto','important');
            chart.style.setProperty('page-break-before','auto','important');
            appendix.append(chart);sheet.after(appendix);wrapper.classList.add('has-chart-pages');
        }
    }
    applyReportContent(wrapper);
    return wrapper;
}

function buildPrintStyles(reports = getReportListForOutput()) {
    const landscape = getPdfOrientation() === 'landscape';
    const singlePage = reports.length === 1;
    const forceOnePage = getPrintReportLength() === '1';
    const compactOutput = getPrintLayout() === 'compact' || forceOnePage;
    const maxExamCount = Math.max(1, ...reports.map((report) => (report.exam_reports || []).length));
    const pageWidth = landscape ? '297mm' : '210mm';
    const isExportRender = document.body.classList.contains('pr-exporting-pdf');
    const exportMargin = landscape ? 4 : 5;
    const sheetWidth = isExportRender
        ? `${(landscape ? 297 : 210) - (exportMargin * 2)}mm`
        : (landscape ? '287mm' : '198mm');
    const tableFont = compactOutput
        ? (landscape ? (maxExamCount > 4 ? '6.4pt' : '7pt') : '7.4pt')
        : (landscape ? (maxExamCount > 4 ? '7.2pt' : '8.2pt') : '8.8pt');
    const printCharts = shouldPrintExamCharts();
    const subjectWidth = landscape ? (maxExamCount > 4 ? '24mm' : '28mm') : '31mm';
    const pageMargin = isExportRender ? '0' : (compactOutput ? (landscape ? '4mm' : '5mm') : (landscape ? '5mm' : '6mm'));
    const sheetPadding = compactOutput ? '2.8mm' : '4mm';
    const sectionGap = compactOutput ? '1.45mm' : '2.5mm';
    const headerLogo = compactOutput ? '16mm' : '20mm';
    const studentPhoto = compactOutput ? '16mm' : '22mm';
    const blackWhiteStyles = isBlackWhitePrintEnabled() ? `
        .pr-output-bw{filter:grayscale(1);}
        .pr-output-bw,
        .pr-output-bw * {
            color: #000000 !important;
            -webkit-text-fill-color: #000000 !important;
            text-shadow: none !important;
            box-shadow: none !important;
        }
        .pr-output-bw .report-sheet,
        .pr-output-bw .prp-sheet,
        .pr-output-bw .prp-profile,
        .pr-output-bw .prp-kpis div,
        .pr-output-bw .prp-chart-identity div,
        .pr-output-bw .with-charts-kpis div,
        .pr-output-bw .with-charts-panel,
        .pr-output-bw .with-charts-exam-card,
        .pr-output-bw .prp-exam-card,
        .pr-output-bw .prp-card-summary div,
        .pr-output-bw .prp-exam-summary div,
        .pr-output-bw .prp-remarks,
        .pr-output-bw .school-header-logo,
        .pr-output-bw .photo-card,
        .pr-output-bw .info-card,
        .pr-output-bw .exam-card,
        .pr-output-bw .remarks-box,
        .pr-output-bw .intelligence-card,
        .pr-output-bw .report-narrative-strip,
        .pr-output-bw .exam-kpi {
            background: #ffffff !important;
            border-color: #000000 !important;
            box-shadow: none !important;
        }
        .pr-output-bw .prp-header,
        .pr-output-bw .school-header,
        .pr-output-bw .prp-exam-card-head,
        .pr-output-bw .prp-signatures div,
        .pr-output-bw .signature-box {
            border-color: #000000 !important;
        }
        .pr-output-bw .prp-table th,
        .pr-output-bw .prp-table td,
        .pr-output-bw .report-table th,
        .pr-output-bw .report-table td {
            background: #ffffff !important;
            border: 1px solid #000000 !important;
            color: #000000 !important;
            -webkit-text-fill-color: #000000 !important;
        }
        .pr-output-bw .status-chip,
        .pr-output-bw .attendance-pill {
            background: #ffffff !important;
            border: 1px solid #000000 !important;
            border-radius: 0 !important;
        }
        .pr-output-bw .with-charts-bars {
            background: #ffffff !important;
            border: 1px solid #000000 !important;
            border-radius: 0 !important;
        }
        .pr-output-bw .with-charts-bar {
            background: #000000 !important;
            border-radius: 0 !important;
        }
        .pr-output-bw .with-charts-bar-average {
            background: #ffffff !important;
            border: 1px solid #000000 !important;
        }
        .pr-output-bw .print-chart-axis,
        .pr-output-bw .print-chart-grid,
        .pr-output-bw .print-chart-student-line,
        .pr-output-bw .print-chart-average-line,
        .pr-output-bw .print-chart-student-poly,
        .pr-output-bw .print-chart-average-poly {
            stroke: #000000 !important;
            fill: none !important;
        }
        .pr-output-bw .print-doughnut,
        .pr-output-bw .print-heat-cell,
        .pr-output-bw .print-vertical-bar-track {
            background: #ffffff !important;
            border: 1px solid #000000 !important;
        }
        .pr-output-bw .print-vertical-bar {
            background: #000000 !important;
            border-radius: 0 !important;
        }
        .pr-output-bw .print-vertical-bar.average {
            background: #ffffff !important;
            border: 1px solid #000000 !important;
        }
        .pr-output-bw img {
            filter: grayscale(1) contrast(1.08) !important;
        }
    ` : '';
    return `
        @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: ${pageMargin}; }
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; background: #fff; color: #10203a; font-family: Arial, sans-serif; }
        body { width: ${pageWidth}; }
        .pdf-export-root { width: ${sheetWidth}; max-width: ${sheetWidth}; margin: 0 auto; background: #fff; }
        .report-sheet {
            width: ${sheetWidth} !important;
            max-width: ${sheetWidth} !important;
            margin: 0 auto !important;
            padding: ${sheetPadding} !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #fff !important;
            break-after: page;
            page-break-after: always;
            overflow: visible !important;
            min-height: 0 !important;
        }
        .single-report .report-sheet { max-height:none!important; overflow:visible!important; }
        .report-sheet:last-child { break-after: auto; page-break-after: auto; }
        .pdf-export-root.single-report .report-sheet { break-after: auto !important; page-break-after: auto !important; }
        .pdf-export-root.has-chart-pages .report-sheet{break-after:page!important;page-break-after:always!important;}
        .pdf-export-root.has-chart-pages .report-sheet:last-child{break-after:auto!important;page-break-after:auto!important;}
        .hidden,[hidden],.erp-table-tools,.erp-table-hint { display: none !important; }
        .prp-sheet { display: block !important; color: #0f172a !important; }
        .prp-header { display: grid !important; grid-template-columns: ${headerLogo} 1fr 32mm !important; gap: 2.2mm !important; align-items: center !important; padding-bottom: ${singlePage ? '1.5mm' : '2.5mm'} !important; border-bottom: 1.5pt solid #0f766e !important; }
        .prp-logo { width: ${headerLogo} !important; height: ${headerLogo} !important; border: 1px solid #cbd5e1 !important; border-radius: 3mm !important; display: flex !important; align-items: center !important; justify-content: center !important; overflow: hidden !important; background: #fff !important; }
        .prp-logo img { max-width: 100% !important; max-height: 100% !important; object-fit: contain !important; }
        .prp-school h1 { margin: 0 !important; font-size: ${compactOutput ? '14.5pt' : '17pt'} !important; line-height: 1.02 !important; color: #0f172a !important; }
        .prp-school p { margin: .45mm 0 0 !important; font-size: ${compactOutput ? '6.7pt' : '7.8pt'} !important; line-height: 1.05 !important; color: #475569 !important; }
        .prp-qr-box{grid-template-columns:30mm minmax(0,1fr)!important;gap:3mm!important;align-items:center!important;}
        .prp-reference-qr{display:inline-block;width:28mm;height:28mm;flex-shrink:0;}
        .prp-reference-qr svg{width:100%;height:100%;}
        .prp-title { min-width:0!important;overflow-wrap:anywhere!important; text-align: right !important; display: grid !important; gap: 1.2mm !important; }
        .prp-title strong { font-size: ${compactOutput ? '11pt' : '13pt'} !important; color: #0f766e !important; }
        .prp-title span { font-size: ${compactOutput ? '7pt' : '8pt'} !important; color: #475569 !important; }
        .prp-profile { display: grid !important; grid-template-columns: ${els.includePhoto?.value === 'no' ? '1fr' : `${studentPhoto} 1fr`} !important; gap: 2mm !important; margin-top: ${sectionGap} !important; padding: ${compactOutput ? '1.3mm' : '2mm'} !important; border: 1px solid #dbeafe !important; border-radius: 2.4mm !important; background: #f8fbff !important; }
        .prp-photo { width: ${studentPhoto} !important; min-height: ${compactOutput ? '20mm' : '27mm'} !important; display: flex !important; align-items: center !important; justify-content: center !important; }
        .prp-photo img { width: ${compactOutput ? '15mm' : '20mm'} !important; max-height: ${compactOutput ? '20mm' : '27mm'} !important; object-fit: cover !important; border-radius: 2mm !important; border: 1px solid #cbd5e1 !important; }
        .prp-profile-grid { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: ${compactOutput ? '.9mm 1.8mm' : '1.7mm 2.6mm'} !important; }
        .prp-profile-grid div, .prp-kpis div, .prp-exam-summary div { min-width: 0 !important; }
        .prp-profile-grid span, .prp-kpis span, .prp-exam-summary span { display: block !important; font-size: ${compactOutput ? '5.9pt' : '6.7pt'} !important; text-transform: uppercase !important; letter-spacing: .03em !important; color: #64748b !important; }
        .prp-profile-grid strong { display: block !important; font-size: ${compactOutput ? '7.4pt' : '8.6pt'} !important; color: #0f172a !important; overflow-wrap: anywhere !important; }
        .prp-kpis { display: grid !important; grid-template-columns: repeat(5, 1fr) !important; gap: 1.4mm !important; margin-top: ${sectionGap} !important; }
        .prp-kpis div { padding: ${compactOutput ? '1.15mm' : '2mm'} !important; border-radius: 2.3mm !important; border: 1px solid #bae6fd !important; background: #f0f9ff !important; }
        .prp-kpis strong { display: block !important; margin-top: .35mm !important; font-size: ${compactOutput ? '10pt' : '13pt'} !important; color: #0f172a !important; }
        .prp-summary-grid, .prp-comparison-grid, .prp-grade-grid, .prp-skills-grid, .prp-mini-card-grid { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 1.2mm !important; }
        .prp-grade-grid { grid-template-columns: repeat(6, 1fr) !important; }
        .prp-skills-grid { grid-template-columns: repeat(3, 1fr) !important; }
        .prp-summary-grid div, .prp-comparison-card, .prp-grade-grid div, .prp-skills-grid div, .prp-mini-card-grid div, .prp-status-box, .prp-qr-box { padding: ${compactOutput ? '1mm' : '1.6mm'} !important; border: 1px solid #dbeafe !important; border-radius: 2.2mm !important; background: #f8fbff !important; min-width: 0 !important; }
        .prp-summary-grid span, .prp-comparison-card span, .prp-grade-grid span, .prp-skills-grid span, .prp-mini-card-grid span { display: block !important; font-size: ${compactOutput ? '5.8pt' : '6.7pt'} !important; text-transform: uppercase !important; letter-spacing: .03em !important; color: #64748b !important; }
        .prp-summary-grid strong, .prp-comparison-card strong, .prp-grade-grid strong, .prp-skills-grid strong, .prp-mini-card-grid strong, .prp-status-box strong { display: block !important; margin-top: .4mm !important; font-size: ${compactOutput ? '8pt' : '9.8pt'} !important; color: #0f172a !important; overflow-wrap: anywhere !important; }
        .prp-summary-grid small, .prp-comparison-card small, .prp-mini-card-grid small { display: block !important; margin-top: .2mm !important; font-size: ${compactOutput ? '5.8pt' : '6.7pt'} !important; color: #475569 !important; }
        .prp-summary-notes { display: grid !important; grid-template-columns: repeat(2, 1fr) !important; gap: 1.4mm !important; margin-top: 1.4mm !important; }
        .prp-summary-notes p, .prp-status-box p, .prp-qr-box p { margin: 0 !important; font-size: ${compactOutput ? '6.8pt' : '7.8pt'} !important; line-height: 1.25 !important; color: #334155 !important; }
        .prp-compact-table { font-size: ${compactOutput ? '6.2pt' : '7.5pt'} !important; }
        .prp-qr-box { display: grid !important; grid-template-columns: 22mm 1fr !important; gap: 2mm !important; align-items: center !important; }
        .prp-qr-grid { display: grid !important; grid-template-columns: repeat(7, 1fr) !important; width: 20mm !important; height: 20mm !important; padding: 1mm !important; border: 1px solid #0f172a !important; background: #fff !important; gap: .35mm !important; }
        .prp-qr-grid i { display: block !important; background: #fff !important; border: .2mm solid #e2e8f0 !important; }
        .prp-qr-grid i.filled { background: #0f172a !important; border-color: #0f172a !important; }
        .prp-template-with-charts .prp-header { border-bottom-color: #2563eb !important; }
        .prp-template-with-charts .prp-title strong { color: #2563eb !important; }
        .prp-chart-identity { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 1.2mm !important; margin-top: ${sectionGap} !important; }
        .prp-chart-identity div, .with-charts-kpis div { min-width: 0 !important; padding: ${singlePage ? '1mm' : '1.6mm'} !important; border: 1px solid #bfdbfe !important; border-radius: 2.2mm !important; background: #eff6ff !important; }
        .prp-chart-identity span, .with-charts-kpis span, .with-charts-bar-row small { display: block !important; font-size: ${singlePage ? '5.8pt' : '6.7pt'} !important; text-transform: uppercase !important; letter-spacing: .03em !important; color: #64748b !important; }
        .prp-chart-identity strong, .with-charts-kpis strong { display: block !important; margin-top: .4mm !important; font-size: ${singlePage ? '8pt' : '9.5pt'} !important; color: #0f172a !important; overflow-wrap: anywhere !important; }
        .with-charts-static { display: grid !important; gap: ${singlePage ? '1.5mm' : '2.5mm'} !important; margin-top: ${sectionGap} !important; }
        .with-charts-kpis { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 1.2mm !important; margin: 0 !important; }
        .with-charts-panel, .with-charts-exam-card { padding: ${singlePage ? '1.2mm' : '2mm'} !important; border: 1px solid #bfdbfe !important; border-radius: 2.4mm !important; background: #fff !important; break-inside: avoid; page-break-inside: avoid; }
        .with-charts-panel h3, .with-charts-exam-card h3 { margin: 0 0 ${singlePage ? '.8mm' : '1.2mm'} !important; font-size: ${singlePage ? '7.6pt' : '9pt'} !important; color: #0f172a !important; }
        .with-charts-card-grid { display: grid !important; grid-template-columns: repeat(${landscape ? 2 : 1}, 1fr) !important; gap: ${singlePage ? '1.4mm' : '2.2mm'} !important; }
        .with-charts-bars-list { display: grid !important; gap: ${singlePage ? '.75mm' : '1mm'} !important; }
        .with-charts-bars-list.compact { gap: ${singlePage ? '.55mm' : '.75mm'} !important; }
        .with-charts-bar-row { display: grid !important; grid-template-columns: 28mm 1fr 26mm !important; gap: 1.5mm !important; align-items: center !important; }
        .with-charts-bar-row strong { font-size: ${singlePage ? '6.8pt' : '7.8pt'} !important; color: #0f172a !important; overflow-wrap: anywhere !important; }
        .with-charts-bars { position: relative !important; display: grid !important; gap: .45mm !important; background: #eef2ff !important; border-radius: 99px !important; padding: .45mm !important; }
        .with-charts-bar { display: block !important; height: ${singlePage ? '1.3mm' : '1.8mm'} !important; min-width: 1mm !important; border-radius: 99px !important; }
        .with-charts-bar-student { background: #2563eb !important; }
        .with-charts-bar-average { background: #7dd3fc !important; }
        .prp-chart-placement-separate { break-before: page !important; page-break-before: always !important; }
        .print-chart-panel { overflow: hidden !important; }
        .print-chart-svg { width: 100% !important; height: ${compactOutput ? '28mm' : '36mm'} !important; display: block !important; }
        .print-chart-axis, .print-chart-grid { fill: none !important; stroke: #cbd5e1 !important; stroke-width: 1 !important; }
        .print-chart-student-line { fill: none !important; stroke: #2563eb !important; stroke-width: 3 !important; }
        .print-chart-average-line { fill: none !important; stroke: #0ea5e9 !important; stroke-width: 2 !important; stroke-dasharray: 5 4 !important; }
        .print-chart-student-poly { fill: rgba(37, 99, 235, .18) !important; stroke: #2563eb !important; stroke-width: 2 !important; }
        .print-chart-average-poly { fill: rgba(14, 165, 233, .12) !important; stroke: #0ea5e9 !important; stroke-width: 1.6 !important; stroke-dasharray: 4 3 !important; }
        .print-chart-labels { display: grid !important; grid-template-columns: repeat(auto-fit, minmax(18mm, 1fr)) !important; gap: .7mm !important; margin-top: 1mm !important; font-size: ${compactOutput ? '5.5pt' : '6.4pt'} !important; color: #475569 !important; }
        .print-doughnut-grid { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 1.4mm !important; }
        .print-doughnut-row { display: grid !important; grid-template-columns: 10mm 1fr auto !important; gap: 1.2mm !important; align-items: center !important; font-size: ${compactOutput ? '6.4pt' : '7.4pt'} !important; }
        .print-doughnut { width: 9mm !important; height: 9mm !important; border-radius: 50% !important; background: conic-gradient(#2563eb calc(var(--value) * 1%), #e2e8f0 0) !important; border: 1px solid #94a3b8 !important; }
        .print-vertical-bars { display: grid !important; grid-template-columns: repeat(var(--count), minmax(10mm, 1fr)) !important; gap: 1.4mm !important; align-items: end !important; min-height: ${compactOutput ? '34mm' : '42mm'} !important; padding-top: 1mm !important; }
        .print-vertical-bar-group { display: grid !important; gap: .75mm !important; min-width: 0 !important; align-items: end !important; }
        .print-vertical-bar-track { height: ${compactOutput ? '22mm' : '30mm'} !important; display: flex !important; justify-content: center !important; align-items: end !important; gap: .7mm !important; border-bottom: 1px solid #94a3b8 !important; background: linear-gradient(180deg, #fff, #f8fafc) !important; }
        .print-vertical-bar { display: block !important; width: 3.2mm !important; min-height: 1mm !important; border-radius: 1mm 1mm 0 0 !important; }
        .print-vertical-bar.student { background: #2563eb !important; }
        .print-vertical-bar.average { background: #7dd3fc !important; }
        .print-vertical-bar-group strong { font-size: ${compactOutput ? '5.6pt' : '6.4pt'} !important; line-height: 1.05 !important; text-align: center !important; overflow-wrap: anywhere !important; }
        .print-vertical-bar-group small { font-size: ${compactOutput ? '5.2pt' : '6pt'} !important; line-height: 1.05 !important; text-align: center !important; color: #64748b !important; }
        .print-heatmap-table { width: 100% !important; border-collapse: collapse !important; font-size: ${compactOutput ? '6.4pt' : '7.4pt'} !important; }
        .print-heatmap-table th, .print-heatmap-table td { border: 1px solid #cbd5e1 !important; padding: .8mm !important; text-align: center !important; }
        .print-heatmap-table td:first-child, .print-heatmap-table th:first-child { text-align: left !important; }
        .print-heat-cell { display: block !important; padding: .8mm 1mm !important; background: rgba(37, 99, 235, calc(var(--value) / 170)) !important; border-radius: 1mm !important; font-weight: 800 !important; }
        .print-heat-cell.average { background: rgba(14, 165, 233, calc(var(--value) / 180)) !important; }
        .pr-output-chart-progress .with-charts-bars { height: ${compactOutput ? '3mm' : '4mm'} !important; align-content: center !important; }
        .pr-output-chart-progress .with-charts-bar { height: ${compactOutput ? '2.1mm' : '3mm'} !important; }
        .pr-output-chart-horizontal-bar .with-charts-bar-row { grid-template-columns: 34mm 1fr 24mm !important; }
        .pr-output-no-class-avg .with-charts-bar-row small::after { content: '' !important; }
        .prp-section { margin-top: ${sectionGap} !important; break-inside: ${singlePage ? 'auto' : 'avoid'}; page-break-inside: ${singlePage ? 'auto' : 'avoid'}; }
        .prp-section-head { display: flex !important; justify-content: space-between !important; align-items: center !important; gap: 2mm !important; margin-bottom: ${singlePage ? '.8mm' : '1.4mm'} !important; }
        .prp-section-head h2 { margin: 0 !important; font-size: ${singlePage ? '8.7pt' : '10.5pt'} !important; color: #0f172a !important; }
        .prp-section-head span { font-size: ${singlePage ? '6.8pt' : '8pt'} !important; color: #0f766e !important; font-weight: 700 !important; }
        .prp-table { width: 100% !important; border-collapse: collapse !important; table-layout: fixed !important; font-size: ${tableFont} !important; }
        .prp-table th, .prp-table td { border: 1px solid #cbd5e1 !important; padding: ${singlePage ? '.45mm .55mm' : '.9mm .75mm'} !important; text-align: center !important; vertical-align: middle !important; white-space: normal !important; overflow-wrap: anywhere !important; color: #0f172a !important; }
        .prp-table th { background: #ccfbf1 !important; color: #0f766e !important; font-size: ${singlePage ? '6pt' : '7.1pt'} !important; text-transform: uppercase !important; letter-spacing: .02em !important; }
        .prp-table th small, .prp-table td small { display: block !important; font-size: ${singlePage ? '5.7pt' : '6.7pt'} !important; line-height: 1.06 !important; color: #64748b !important; font-weight: 500 !important; text-transform: none !important; letter-spacing: 0 !important; }
        .prp-table td strong { display: block !important; font-size: ${singlePage ? '7pt' : '8.5pt'} !important; line-height: 1.08 !important; color: #0f172a !important; }
        .prp-table tr.subject-row-fail td { background: #fff1f2 !important; border-color: rgba(244, 63, 94, .45) !important; }
        .prp-table tr.subject-row-fail td:first-child { box-shadow: inset 2mm 0 0 #e11d48 !important; }
        .prp-table tr.subject-row-strong td { background: #ecfdf5 !important; border-color: rgba(16, 185, 129, .35) !important; }
        .prp-table tr.subject-row-strong td:first-child { box-shadow: inset 2mm 0 0 #10b981 !important; }
        .score-cell-fail { color: #be123c !important; font-weight: 900 !important; }
        .score-cell-strong { color: #047857 !important; font-weight: 900 !important; }
        .status-chip { display: inline-flex !important; min-width: 16mm !important; justify-content: center !important; padding: .5mm 1.2mm !important; border-radius: 99px !important; font-size: ${singlePage ? '5.7pt' : '6.6pt'} !important; font-weight: 900 !important; }
        .status-pass { color: #047857 !important; background: rgba(16, 185, 129, .14) !important; border: 1px solid rgba(16, 185, 129, .25) !important; }
        .status-fail { color: #be123c !important; background: rgba(244, 63, 94, .14) !important; border: 1px solid rgba(244, 63, 94, .28) !important; }
        .prp-subject-col { width: ${subjectWidth} !important; }
        .prp-subject-cell { text-align: left !important; background: #f8fafc !important; }
        .prp-exam-cards-section { display: grid !important; gap: ${singlePage ? '1.4mm' : '2.4mm'} !important; }
        .prp-exam-card { padding: ${singlePage ? '1.2mm' : '2mm'} !important; border: 1px solid #cbd5e1 !important; border-radius: 2.6mm !important; background: #ffffff !important; break-inside: avoid; page-break-inside: avoid; }
        .prp-exam-card-head { display: flex !important; justify-content: space-between !important; align-items: center !important; gap: 2mm !important; margin-bottom: ${singlePage ? '.9mm' : '1.5mm'} !important; padding-bottom: ${singlePage ? '.75mm' : '1mm'} !important; border-bottom: 1px solid #e2e8f0 !important; }
        .prp-exam-card-head h3 { margin: 0 !important; font-size: ${singlePage ? '8.3pt' : '10pt'} !important; color: #0f172a !important; }
        .prp-exam-card-head strong { font-size: ${singlePage ? '7.2pt' : '8.5pt'} !important; color: #0f766e !important; }
        .prp-card-summary { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 1.1mm !important; margin-bottom: ${singlePage ? '.9mm' : '1.6mm'} !important; }
        .prp-card-summary div { padding: ${singlePage ? '.8mm' : '1.2mm'} !important; border: 1px solid #dbeafe !important; border-radius: 2mm !important; background: #f8fbff !important; min-width: 0 !important; }
        .prp-card-summary span { display: block !important; font-size: ${singlePage ? '5.7pt' : '6.6pt'} !important; text-transform: uppercase !important; letter-spacing: .03em !important; color: #64748b !important; }
        .prp-card-summary strong { display: block !important; font-size: ${singlePage ? '8pt' : '9.5pt'} !important; color: #0f172a !important; }
        .prp-exam-card-table th, .prp-exam-card-table td { padding: ${singlePage ? '.38mm .5mm' : '.7mm .7mm'} !important; }
        .prp-exam-summary { display: grid !important; grid-template-columns: repeat(${landscape ? 4 : 3}, 1fr) !important; gap: 1.1mm !important; margin-top: ${singlePage ? '.9mm' : '1.8mm'} !important; }
        .prp-exam-summary div { padding: ${singlePage ? '.9mm' : '1.5mm'} !important; border: 1px solid #dbeafe !important; border-radius: 2mm !important; background: #f8fbff !important; }
        .prp-exam-summary strong { display: block !important; font-size: ${singlePage ? '8.2pt' : '10pt'} !important; color: #0f172a !important; }
        .prp-attendance-table { font-size: ${singlePage ? '6pt' : '7.2pt'} !important; }
        .prp-remarks { padding: ${singlePage ? '1.2mm' : '2mm'} !important; border: 1px solid #dbeafe !important; border-radius: 2.5mm !important; background: #ffffff !important; }
        .prp-remarks p { margin: 0 !important; font-size: ${singlePage ? '7pt' : '8.5pt'} !important; line-height: ${singlePage ? '1.18' : '1.35'} !important; color: #334155 !important; }
        .prp-signatures { display: grid !important; grid-template-columns: repeat(3, 1fr) !important; gap: 8mm !important; margin-top: ${singlePage ? '5.5mm' : '9mm'} !important; }
        .prp-signatures div { border-top: 1.4pt solid #94a3b8 !important; padding-top: 1.3mm !important; text-align: center !important; font-size: ${singlePage ? '7.5pt' : '8.5pt'} !important; font-weight: 700 !important; color: #0f172a !important; }
        .prp-empty-box { padding: 4mm !important; border: 1px dashed #cbd5e1 !important; border-radius: 3mm !important; text-align: center !important; color: #64748b !important; }
        .school-header { display: grid !important; grid-template-columns: 18mm 1fr !important; gap: 3mm !important; align-items: center !important; padding-bottom: 2.5mm !important; border-bottom: 1.5pt solid #dbeafe !important; }
        .school-header-logo { width: 18mm !important; height: 18mm !important; border-radius: 4mm !important; display: flex !important; align-items: center !important; justify-content: center !important; overflow: hidden !important; border: 1px solid #dbeafe !important; }
        .school-header-logo img { max-width: 100% !important; max-height: 100% !important; object-fit: contain !important; }
        .school-header-copy h1 { margin: 0 !important; font-size: 17pt !important; line-height: 1.05 !important; color: #0f172a !important; }
        .school-header-copy p { margin: 0.8mm 0 0 !important; font-size: 8pt !important; line-height: 1.15 !important; color: #475569 !important; }
        .subline { color: #1d4ed8 !important; font-weight: 700 !important; }
        .report-intelligence-grid { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 2mm !important; margin-top: 2.5mm !important; }
        .intelligence-card { padding: 2mm !important; border: 1px solid #dbeafe !important; border-radius: 3mm !important; background: #f8fbff !important; }
        .intelligence-card span, .exam-kpi span, .info-grid span, .matrix-subtext, .matrix-avg { color: #475569 !important; }
        .intelligence-card strong { font-size: 13pt !important; line-height: 1 !important; }
        .intelligence-card small { font-size: 7.5pt !important; line-height: 1.25 !important; }
        .report-narrative-strip { display: grid !important; grid-template-columns: auto 1fr !important; gap: 2.5mm !important; margin-top: 2.5mm !important; padding: 2mm !important; border: 1px solid #dbeafe !important; border-radius: 3mm !important; background: #f8fbff !important; }
        .narrative-icon { width: 9mm !important; height: 9mm !important; border-radius: 2mm !important; }
        .report-section { margin-top: 2.5mm !important; break-inside: avoid; page-break-inside: avoid; }
        .section-title-row { display: flex !important; justify-content: space-between !important; align-items: center !important; gap: 3mm !important; margin-bottom: 2mm !important; }
        .section-title-row h2 { margin: 0 !important; font-size: 11pt !important; color: #1e293b !important; }
        .profile-grid { display: grid !important; grid-template-columns: 26mm 1fr !important; gap: 3mm !important; }
        .photo-card, .info-card, .exam-card, .remarks-box { border: 1px solid #dbeafe !important; border-radius: 3mm !important; background: #fff !important; }
        .photo-card { padding: 1.5mm !important; }
        .photo-card img { max-width: 24mm !important; border-radius: 2mm !important; }
        .info-card { padding: 2mm !important; }
        .info-grid { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 1.6mm 2.5mm !important; }
        .info-grid span { display: block !important; font-size: 6.8pt !important; text-transform: uppercase !important; letter-spacing: .03em !important; }
        .info-grid strong { font-size: 8.5pt !important; color: #0f172a !important; }
        .attendance-pill { padding: 1.2mm 2.4mm !important; border-radius: 99px !important; background: #e0f2fe !important; color: #0369a1 !important; font-size: 8pt !important; font-weight: 700 !important; }
        .exam-sections { display: block !important; }
        .exam-card { padding: 2mm !important; overflow: visible !important; break-inside: avoid; page-break-inside: avoid; }
        .exam-summary, .matrix-summary { display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 2mm !important; margin-bottom: 2mm !important; }
        .exam-kpi { padding: 1.5mm !important; border-radius: 2.5mm !important; background: #eff6ff !important; }
        .exam-kpi strong { font-size: 10pt !important; color: #0f172a !important; }
        .report-table { width: 100% !important; border-collapse: collapse !important; table-layout: fixed !important; font-size: ${tableFont} !important; }
        .report-table th, .report-table td { border: 1px solid #cbd5e1 !important; padding: 1mm .8mm !important; text-align: center !important; vertical-align: top !important; white-space: normal !important; overflow-wrap: anywhere !important; color: #0f172a !important; }
        .report-table th { background: #cffafe !important; color: #0e7490 !important; font-size: 7.3pt !important; text-transform: uppercase !important; letter-spacing: .03em !important; }
        .report-table td:first-child, .report-table th:first-child { text-align: left !important; font-weight: 700 !important; }
        .matrix-cell { display: grid !important; gap: .5mm !important; min-width: 0 !important; }
        .matrix-subtext, .matrix-avg { display: block !important; font-size: 7pt !important; line-height: 1.15 !important; }
        .chart-wrap { height: 42mm !important; margin-top: 2mm !important; }
        .remarks-box { min-height: 18mm !important; padding: 2mm !important; font-size: 8.5pt !important; line-height: 1.35 !important; }
        .signature-row { display: grid !important; grid-template-columns: repeat(3, 1fr) !important; gap: 5mm !important; margin-top: 8mm !important; }
        .signature-box { padding-top: 9mm !important; border-top: 1.5pt solid #94a3b8 !important; text-align: center !important; font-weight: 700 !important; font-size: 8.5pt !important; }
        ${REPORT_TEMPLATES.map(template => {
            const accent = document.getElementById('pr-color')?.value !== '#2563eb' ? document.getElementById('pr-color').value : template.chartStudent;
            return `.prp-template-${template.id} .prp-header{border-bottom-color:${accent}!important;}
                .prp-template-${template.id} .prp-title strong{color:${accent}!important;}`;
        }).join('')}
        .prp-template-executive-brief .prp-header{border-bottom-width:3pt!important;}
        .prp-template-parent-journal{background:#fffafc!important;}
        .prp-template-future-lab{background:linear-gradient(135deg,#fff,#faf7ff)!important;}
        .prp-template-heritage-ledger{border:3px double #92400e!important;font-family:Georgia,serif!important;}
        .prp-template-heritage-ledger .prp-header{border-bottom-style:dashed!important;}
        .prp-template-portfolio-board .prp-header{background:#eff6ff!important;padding:3mm!important;}
        .prp-template-mentor-notebook{background-image:linear-gradient(to bottom,#0596690a 1px,transparent 1px)!important;background-size:100% 10mm!important;}
        .prp-template-studio-profile .prp-school{text-align:center!important;}
        .prp-template-scholar-certificate{border:2mm double #ca8a04!important;background:#fffdf5!important;}
        .prp-template-scholar-certificate .prp-school{font-family:Georgia,serif!important;text-align:center!important;}
        ${blackWhiteStyles}
        @media print {
            html, body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }
    `;
}

function getPdfOrientation() {
    return document.getElementById('pr-paper')?.value === 'landscape' ? 'landscape' : 'portrait';
}

function getPdfPageMetrics() {
    const landscape = getPdfOrientation() === 'landscape';
    const margin = landscape ? 4 : 5;
    return {
        orientation: landscape ? 'l' : 'p',
        width: landscape ? 297 : 210,
        height: landscape ? 210 : 297,
        margin,
        printableWidth: (landscape ? 297 : 210) - (margin * 2),
        printableHeight: (landscape ? 210 : 297) - (margin * 2),
    };
}

async function exportPdf({download = true, studentId = null} = {}) {
    syncRemarksAndSignatures();

    const html2canvasLib = window.html2canvas;
    const jsPDFCtor = window.jspdf?.jsPDF;
    if (typeof html2canvasLib !== 'function' || typeof jsPDFCtor !== 'function') {
        showToast('PDF export library is not available. Please refresh the page and try again.', 'error');
        return;
    }

    const outputReports = getReportListForOutput().filter(report => !studentId || String(report.student?.stud_id) === String(studentId));
    const exportNode = buildReportOutputClone(outputReports);
    if (!exportNode) {
        showToast('Generate the progress report before exporting PDF.', 'error');
        return;
    }

    const metrics = getPdfPageMetrics();
    const filename = getExportFilename();
    const compactOutput = getPrintReportLength() === '1';
    const monochrome = isBlackWhitePrintEnabled();
    const mount = document.createElement('iframe');
    mount.setAttribute('aria-hidden','true');
    mount.style.cssText = `position:fixed;left:0;top:0;width:${metrics.width}mm;height:${metrics.height}mm;border:0;opacity:0;pointer-events:none;z-index:-1`;
    document.body.classList.add('pr-exporting-pdf');
    mount.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>'+buildPrintStyles(outputReports)+'</style></head><body>'+exportNode.outerHTML+'</body></html>';
    const ready = new Promise(resolve => { mount.onload = resolve; });
    document.body.appendChild(mount);
    try {
        await ready;
        await mount.contentDocument.fonts.ready;
        await Promise.all([...mount.contentDocument.images].map(image => image.decode?.().catch(()=>{})));
        await new Promise(resolve => requestAnimationFrame(resolve));
        const orientation = metrics.orientation;
        const pdf = new jsPDFCtor({
            orientation,
            unit: 'mm',
            format: 'a4',
            compress: true,
        });
        const pageWidth = metrics.width;
        const pageHeight = metrics.height;
        const sheets = Array.from(mount.contentDocument.querySelectorAll('.report-sheet'));
        const driveReports = new Map();
        const reportSources = outputReports;
        let combinedPages = 0;

        for (let index = 0; index < sheets.length; index += 1) {
            const sheet = sheets[index];
            const canvas = await html2canvasLib(sheet, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                scrollX: 0,
                scrollY: 0,
                x: 0,
                y: 0,
                windowWidth: Math.ceil(metrics.printableWidth * 3.78),
                windowHeight: Math.ceil(metrics.printableHeight * 3.78),
            });
            if (monochrome) {
                const context = canvas.getContext('2d');
                const pixels = context.getImageData(0,0,canvas.width,canvas.height);
                for(let pixel=0;pixel<pixels.data.length;pixel+=4){const gray=Math.round(pixels.data[pixel]*.2126+pixels.data[pixel+1]*.7152+pixels.data[pixel+2]*.0722);pixels.data[pixel]=pixels.data[pixel+1]=pixels.data[pixel+2]=gray;}
                context.putImageData(pixels,0,0);
            }
            const reportIndex = Number(sheet.dataset.index || 0);
            const reportSource = reportSources[reportIndex];
            const studentId = reportSource?.student?.stud_id;
            if (studentId && !driveReports.has(studentId)) driveReports.set(studentId,{source:reportSource,pdf:new jsPDFCtor({orientation,unit:'mm',format:'a4',compress:true}),pages:0});
            const entry = driveReports.get(studentId);
            const compact = compactOutput;
            const pagePixels = Math.max(1, Math.floor(metrics.printableHeight / metrics.printableWidth * canvas.width));
            const scale = canvas.width / Math.max(1,sheet.getBoundingClientRect().width);
            const top = sheet.getBoundingClientRect().top;
            const boundaries = [...sheet.querySelectorAll('tr,.prp-section,.prp-signatures')].map(node=>Math.round((node.getBoundingClientRect().bottom-top)*scale));
            const blocks = [...sheet.querySelectorAll('.prp-exam-card,.prp-parent-summary,.prp-attendance-section,.prp-profile,.prp-qr-section,.prp-remarks,.prp-signatures')].map(node=>Math.round((node.getBoundingClientRect().bottom-top)*scale));
            let start = 0;
            while (start < canvas.height) {
                let end = compact ? canvas.height : Math.min(canvas.height,start+pagePixels);
                if (!compact && end < canvas.height) {
                    const remainingPages=Math.ceil((canvas.height-start)/pagePixels);
                    const ideal=start+(canvas.height-start)/remainingPages;
                    const wholeBlocks=blocks.filter(value=>value>start+pagePixels*.45&&value<=end&&canvas.height-value<=(remainingPages-1)*pagePixels);
                    const safe = boundaries.filter(value=>value>start+pagePixels*.5&&value<=end);
                    if(wholeBlocks.length)end=wholeBlocks.reduce((best,value)=>Math.abs(value-ideal)<Math.abs(best-ideal)?value:best);
                    else if (safe.length) end = Math.max(...safe);
                }
                const fragment = document.createElement('canvas');fragment.width=canvas.width;fragment.height=end-start;
                fragment.getContext('2d').drawImage(canvas,0,start,canvas.width,end-start,0,0,canvas.width,end-start);
                const image = fragment.toDataURL('image/jpeg',.95);
                let width = metrics.printableWidth, height = width*fragment.height/fragment.width;
                if(compact&&height>metrics.printableHeight){width*=metrics.printableHeight/height;height=metrics.printableHeight;}
                const x=(pageWidth-width)/2;
                if(combinedPages++) pdf.addPage('a4',orientation);
                pdf.addImage(image,'JPEG',x,metrics.margin,width,height);
                if(entry){if(entry.pages++)entry.pdf.addPage('a4',orientation);entry.pdf.addImage(image,'JPEG',x,metrics.margin,width,height);}
                start=end;
                await new Promise(resolve=>setTimeout(resolve,0));
            }

        }

        if (download) pdf.save(filename);
        if (download) for (const [studentId,entry] of driveReports) {
            const student=entry.source.student;
            const sourceRef='report:'+String((entry.source.exam_reports||[]).map(exam=>exam.exam||exam.exam_name||exam.name||'').join('|')).slice(0,160);
            void saveGeneratedPdf(entry.pdf.output('blob'),`Report_Card_${studentId}.pdf`,{category:'report_card',record_id:studentId,
                academic_year:student.academic_year||els.academicYear.value,course:student.course,section:student.section,source_ref:sourceRef});
        }

        if (download) showToast('PDF exported successfully.');
        return new Map([...driveReports].map(([id,entry]) => [String(id), entry.pdf.output('blob')]));
    } catch (error) {
        console.error(error);
        showToast(error?.message || 'Unable to export PDF right now.', 'error');
    } finally {
        document.body.classList.remove('pr-exporting-pdf');
        mount.remove();
    }
}

function printReportDocument() {
    syncRemarksAndSignatures();
    const exportNode = buildReportOutputClone();
    if (!exportNode) {
        showToast('Generate the progress report before printing.', 'error');
        return;
    }

    const printWindow = window.open('', '_blank', 'width=1200,height=900');
    if (!printWindow) {
        showToast('Please allow popups for this page to open the print-ready report.', 'error');
        return;
    }

    const title = latestSingleReport?.student?.name
        ? `${latestSingleReport.student.name} Progress Report`
        : 'Progress Reports';
    const styles = buildPrintStyles();

    printWindow.document.open();
    printWindow.document.write(`<!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>${escapeHtml(title)}</title>
            <style>${styles}</style>
        </head>
        <body>
            ${exportNode.outerHTML}
            <script>
                window.addEventListener('load', function () {
                    setTimeout(function () {
                        window.focus();
                        window.print();
                    }, 250);
                });
                window.addEventListener('afterprint', function () {
                    setTimeout(function () { window.close(); }, 250);
                });
            <\/script>
        </body>
        </html>`);
    printWindow.document.close();

    try {
        showToast('Opening print-ready progress report.');
    } catch (error) {
        console.error(error);
        showToast('Unable to open print dialog right now.', 'error');
    }
}



function refreshGeneratedReportForPrintOptions() {
    if (!els.report.classList.contains('hidden')) {
        renderExamSections(JSON.parse(els.report.dataset.examReports || '[]'));
        if (latestSingleReport) {
            renderReportIntelligence(latestSingleReport.student || {}, latestSingleReport.attendance || {}, latestSingleReport.exam_reports || []);
        }
        syncRemarksAndSignatures();
    } else if (!els.batchStack.classList.contains('hidden') && latestBatchReports.length) {
        renderBatchReports(latestBatchReports, latestBatchReports.length > 1 && els.section.value ? 'Whole Section Report' : 'Whole Class Report');
    }
}

function invalidateReportSelection() {
    generationVersion++;
    studentLoadVersion++;
    resetRenderSurface();
    els.generate.disabled = false;
    setActionAvailability(false);
    batchFailures = [];
    const feedback = document.getElementById('pr-batch-feedback');
    if (feedback) feedback.textContent = '';
    const retry = document.getElementById('pr-retry-failed');
    if (retry) retry.hidden = true;
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!await verifySessionAsync()) return;
    populateTemplateOptions();
    populateChartTypeChips();
    applyTemplate(currentTemplate);
    if (!await loadInitialData()) return;
    updateSelectionSnapshot();

    const entryContext = new URLSearchParams(location.search);
    const validEntryContext = !entryContext.get('academic_year') || entryContext.get('academic_year') === els.academicYear.value;
    applyRememberedValue('progress-report-last-course', els.course);
    if (validEntryContext && [...els.course.options].some(o=>o.value===entryContext.get('course'))) els.course.value=entryContext.get('course');
    if (els.course.value) {
        const sections = sectionsMap[els.course.value] || [];
        els.section.innerHTML = '<option value="">Select Section</option>' + sections.map((section) => `<option value="${escapeHtml(section)}">${escapeHtml(section)}</option>`).join('');
        els.section.disabled = sections.length === 0;
    }
    applyRememberedValue('progress-report-last-section', els.section);
    if (validEntryContext && [...els.section.options].some(o=>o.value===entryContext.get('section'))) els.section.value=entryContext.get('section');
    if (els.course.value) {
        await loadExams();
        const requestedExam=entryContext.get('exam');
        if(validEntryContext && [...els.examList.querySelectorAll('input')].some(input=>input.value===requestedExam)) els.examList.querySelectorAll('input').forEach(input=>input.checked=input.value===requestedExam);
        updateSelectionSnapshot();
    }
    if (els.course.value && els.section.value) {
        await loadStudents();
    }

    els.course.addEventListener('change', async () => {
        rememberFieldValue('progress-report-last-course', els.course);
        const sections = sectionsMap[els.course.value] || [];
        els.section.innerHTML = '<option value="">Select Section</option>' + sections.map((section) => `<option value="${escapeHtml(section)}">${escapeHtml(section)}</option>`).join('');
        els.section.disabled = sections.length === 0;
        els.student.innerHTML = '<option value="">Select Student</option>';
        els.student.disabled = true;
        localStorage.removeItem('progress-report-last-section');
        localStorage.removeItem('progress-report-last-student');
        await loadExams();
        updateSelectionSnapshot();
    });

    els.section.addEventListener('change', async () => {
        rememberFieldValue('progress-report-last-section', els.section);
        await loadStudents();
        updateSelectionSnapshot();
    });
    els.student.addEventListener('change', () => {
        rememberFieldValue('progress-report-last-student', els.student);
        updateSelectionSnapshot();
    });
    els.template.addEventListener('change', () => {
        applyTemplate(els.template.value);
        updateTemplateDesc();
        if (!els.report.classList.contains('hidden')) {
            renderExamSections(JSON.parse(els.report.dataset.examReports || '[]'));
            if (latestSingleReport) {
                renderReportIntelligence(latestSingleReport.student || {}, latestSingleReport.attendance || {}, latestSingleReport.exam_reports || []);
            }
            syncRemarksAndSignatures();
        } else if (!els.batchStack.classList.contains('hidden') && latestBatchReports.length) {
            renderBatchReports(latestBatchReports, latestBatchReports.length > 1 && els.section.value ? 'Whole Section Report' : 'Whole Class Report');
        }
    });
    els.displayMode.addEventListener('change', () => {
        if (!els.report.classList.contains('hidden')) {
            renderExamSections(JSON.parse(els.report.dataset.examReports || '[]'));
        } else if (!els.batchStack.classList.contains('hidden') && latestBatchReports.length) {
            renderBatchReports(latestBatchReports, latestBatchReports.length > 1 && els.section.value ? 'Whole Section Report' : 'Whole Class Report');
        }
    });
    els.generate.addEventListener('click', () => {
        const scopeInput = document.querySelector('input[name="pr-scope"]:checked');
        const scope = scopeInput?.value || 'student';
        if (els.generate.disabled) return;
        if (scope === 'student' && document.querySelectorAll('#pr-multi-students input:checked').length > 0) generateBatch('selected');
        else if (scope === 'section') generateBatch('section');
        else if (scope === 'class') generateBatch('class');
        else generateReport();
    });
    els.exportPdf.addEventListener('click', exportPdf);

    // Template card picker
    els.templateCards?.addEventListener('click', (event) => {
        const card = event.target.closest('.template-card');
        if (!card) return;
        const templateId = card.dataset.templateId;
        els.template.value = templateId;
        els.templateCards.querySelectorAll('.template-card').forEach((c) => {
            c.classList.toggle('active', c.dataset.templateId === templateId);
        });
        updateTemplateDesc();
        els.template.dispatchEvent(new Event('change'));
    });

    // Chart type chips
    els.chartTypeChips?.addEventListener('click', (event) => {
        const chip = event.target.closest('.chart-chip');
        if (!chip) return;
        const chartType = chip.dataset.chartType;
        els.printChartType.value = chartType;
        els.chartTypeChips.querySelectorAll('.chart-chip').forEach((c) => {
            c.classList.toggle('active', c.dataset.chartType === chartType);
        });
        els.printChartType.dispatchEvent(new Event('change'));
    });

    // Quick presets
    document.querySelectorAll('.preset-btn').forEach((btn) => {
        btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    // Optional sections tabs
    document.querySelectorAll('.addons-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetTab = btn.dataset.tab;
            document.querySelectorAll('.addons-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
            document.querySelectorAll('.addons-tab-panel').forEach((panel) => {
                panel.classList.toggle('hidden', panel.dataset.panel !== targetTab);
            });
        });
    });

    // Scope radio change → update student count badge
    document.querySelectorAll('input[name="pr-scope"]').forEach((radio) => {
        radio.addEventListener('change', updateScopeNote);
    });

    els.examsAll.addEventListener('click', () => {
        els.examList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
        updateSelectionSnapshot();
    });
    els.examsClear.addEventListener('click', () => {
        els.examList.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
        updateSelectionSnapshot();
    });
    els.examList.addEventListener('change', updateSelectionSnapshot);
    els.includeAttendance.addEventListener('change', () => {
        const attendanceSection = document.getElementById('pr-attendance-table')?.closest('.report-section');
        if (attendanceSection) {
            attendanceSection.classList.toggle('hidden', els.includeAttendance.value === 'no');
        }
        if (!els.batchStack.classList.contains('hidden') && latestBatchReports.length) {
            renderBatchReports(latestBatchReports, latestBatchReports.length > 1 && els.section.value ? 'Whole Section Report' : 'Whole Class Report');
        }
    });
    els.includePhoto.addEventListener('change', () => {
        syncPhotoVisibility();
        if (!els.batchStack.classList.contains('hidden') && latestBatchReports.length) {
            renderBatchReports(latestBatchReports, latestBatchReports.length > 1 && els.section.value ? 'Whole Section Report' : 'Whole Class Report');
        }
    });
    els.print.addEventListener('click', () => {
        printReportDocument();
    });
    [
        els.printLength,
        els.printLayout,
        els.printChartType,
        els.chartPlacement,
        els.printCharts,
        els.printClassAvg,
        els.printBw,
        els.printSummary,
        els.printAttendance,
        els.printRemarks,
        els.printSignatures,
        els.printTermComparison,
        els.printSubjectImprovement,
        els.printTopper,
        els.printGradeDistribution,
        els.printResultStatus,
        els.printSkills,
        els.printQr,
    ].filter(Boolean).forEach((element) => {
        element.addEventListener('change', refreshGeneratedReportForPrintOptions);
    });
    [els.remarks, els.signLeft, els.signCenter, els.signRight].forEach((element) => {
        element.addEventListener('input', syncRemarksAndSignatures);
    });
    els.remarksPreset?.addEventListener('change', () => {
        if (els.remarksPreset.value) {
            els.remarks.value = els.remarksPreset.value;
            syncRemarksAndSignatures();
            refreshGeneratedReportForPrintOptions();
        }
    });
});

els.academicYear.addEventListener('change', async () => {
    await Promise.all([loadExams(), loadStudents()]);
    updateSelectionSnapshot();
});

attachDocuments({filterYear:true,context:()=>({record_type:'student',record_id:latestSingleReport?.student?.stud_id||els.student?.value||'',academic_year:els.academicYear?.value||'',course:els.course?.value||'',section:els.section?.value||''}),categories:['report_card'],title:'Report card files · Drive'});

initReportSharing({
    getReports: getReportListForOutput,
    preparePdf: async studentId => {
        const files = await exportPdf({download:false, studentId});
        const blob = files?.get(String(studentId));
        if (!blob) throw new Error('Unable to prepare this student’s PDF. Please generate the report again.');
        return blob;
    },
});

for (const input of [els.academicYear, els.course, els.section, els.student]) input.addEventListener('change', invalidateReportSelection, true);
els.examList.addEventListener('change', invalidateReportSelection, true);
for (const button of [els.examsAll, els.examsClear]) button.addEventListener('click', invalidateReportSelection, true);
document.querySelectorAll('input[name="pr-scope"]').forEach(input => input.addEventListener('change', invalidateReportSelection, true));
const premiumWorkspace = initPremiumWorkspace({
    getReports:getReportListForOutput, getSections:() => sectionsMap[els.course.value] || [],
    invalidate:invalidateReportSelection, refresh:refreshGeneratedReportForPrintOptions,
    generate:() => els.generate.click(),
    pdf:options => exportPdf(options), print:printReportDocument,
    retry:() => generateBatch(batchContext?.scope || 'section', true),
    preview: report => { const reports = [report]; return {html:buildReportOutputClone(reports)?.outerHTML || '', css:buildPrintStyles(reports)}; },
});
