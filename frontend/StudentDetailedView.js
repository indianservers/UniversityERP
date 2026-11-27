import { setupStudentWorkspace } from './student-workspace.mjs';
import { profileAvailability } from './student-360-domain.mjs';
import {createHealthNotes} from './common/student-health-notes.js?v=3';
import { attachDocuments } from './common/drive-documents.js';
import { apiClient, API_BASE, applyRememberedValue, getSchoolProfileCached, initStudentGlobalSearch, rememberFieldValue, showToast } from './common/common.js';

document.addEventListener('DOMContentLoaded', () => {
    setupStudentWorkspace();
    const collegeAcademicsLink = document.getElementById('college-academics-link');
    const canOpenCollegeAcademics = Promise.all([getSchoolProfileCached(), apiClient.get('/auth/verify')])
        .then(([profile, auth]) => auth.role === 'admin' && Boolean(profile.institution_profile && profile.institution_profile !== 'school'))
        .catch(() => false);
    document.addEventListener('workspace:open',e=>loadStudentProfile(e.detail));
    const selCourse = document.getElementById('sel-course');
    const selSection = document.getElementById('sel-section');
    const selStudent = document.getElementById('sel-student');
    const searchResultsPanel = document.getElementById('search-results-panel');
    const searchResultsMeta = document.getElementById('search-results-meta');
    const searchResultsTbody = document.getElementById('search-results-tbody');
    const searchResultsToggle = document.getElementById('search-results-toggle');
    const loader = document.getElementById('loader');
    const loaderText = document.getElementById('loader-text');
    const loaderProgressBar = document.getElementById('loader-progress-bar');
    const loaderProgressLabel = document.getElementById('loader-progress-label');

    const tabLinks = document.querySelectorAll('.tab-link');
    const tabContents = document.querySelectorAll('.tab-content');
    const subTabLinks = document.querySelectorAll('.sub-tab-link');
    const subTabContents = document.querySelectorAll('.sub-tab-content');

    let sectionsMap = {};
    let lastSearchQuery = '';
    let lastSearchResults = [];
    let loaderInterval = null;
    let currentStudentProfile = null;
    let currentStudentId = '';
    let currentIntelligence = null;
    let currentHealthData = null;
    const studentHealthNotes=createHealthNotes(document.getElementById('student-health-notes-host'));
    if(new URLSearchParams(location.search).get('tab')==='health')document.querySelector('[data-tab="tab-health"]')?.click();
    let currentParentEngagement = null;
    let currentMessageLanguage = 'en';
    let currentSectionStudents = [];
    let sectionLoadGeneration = 0;
    let attendanceVisualChart = null;
    const attendanceMonthOrder = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let currentAcademicYear = '';
    const studentDocuments = attachDocuments({host:'#tab-documents',context:()=>({record_type:'student',record_id:currentStudentId,academic_year:currentAcademicYear}),title:'Student documents · Drive'});

    const PHOTO_BASE = `${API_BASE}/studentDetailedView/photo`;

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildSearchAttempts(query) {
        const q = String(query || '').trim();
        const lower = q.toLowerCase();
        const attempts = [];
        const push = (filters) => {
            const signature = JSON.stringify(filters);
            if (!attempts.some((item) => JSON.stringify(item) === signature)) {
                attempts.push(filters);
            }
        };

        if (/^\d+$/.test(q) || lower.startsWith('st')) {
            push({ Stud_ID: q });
        }
        if (lower.startsWith('adm')) {
            push({ AdmnNo: q });
        }
        if (/^\d{10,}$/.test(q)) {
            push({ Phone: q });
        }
        if (/^\d{12}$/.test(q)) {
            push({ Student_Aadhar_Number: q });
        }

        if (q.length >= 3) {
            push({ Stud_Name: q });
            push({ Father_Name: q });
            push({ Mother_Name: q });
        }

        if (!attempts.length) {
            push({ Stud_ID: q });
            push({ AdmnNo: q });
            push({ Stud_Name: q });
        }
        return attempts;
    }

    function profileEndpoint(studId) {
        const yearParam = currentAcademicYear ? `?academic_year=${encodeURIComponent(currentAcademicYear)}` : '';
        return `/studentDetailedView/profile/${encodeURIComponent(studId)}${yearParam}`;
    }

    const sdMarksEngine = {
        charts: {},
        allExams: [],
        selectedReports: [],
        meta: null,

        destroyCharts() {
            Object.values(this.charts).forEach((chart) => chart?.destroy?.());
            this.charts = {};
        },

        async loadAllExams(course, section, studId) {
            this.meta = { course, section, studId };
            this.selectedReports = [];
            this.allExams = [];
            const generation = this.generation = (this.generation || 0) + 1;
            const checklist = document.getElementById('sd-exam-checklist');
            checklist.innerHTML = '<div class="empty-cell">Loading exams...</div>';
            document.getElementById('marks-dashboard').classList.add('hidden');
            this.destroyCharts();

            try {
                const yearParam = currentAcademicYear ? `&academic_year=${encodeURIComponent(currentAcademicYear)}` : '';
                const data = await apiClient.get(`/marks/student-all-exams?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&stud_id=${encodeURIComponent(studId)}${yearParam}`);
                if (generation !== this.generation || String(studId) !== String(currentStudentId)) return;
                if (data.status === 'success' && data.data && data.data.length > 0) {
                    this.allExams = data.data;
                    checklist.innerHTML = data.data.map((exam, index) => `
                        <label class="sd-exam-option">
                            <input type="checkbox" value="${escapeHtml(exam.exam)}" ${index < 4 ? 'checked' : ''}>
                            <span>
                                <strong>${escapeHtml(exam.exam)}</strong>
                                <small>${exam.total} / ${exam.total_max} | ${exam.percentage}%${exam.grade ? ` | ${escapeHtml(exam.grade)}` : ''}</small>
                            </span>
                        </label>
                    `).join('');
                    checklist.querySelectorAll('input[type="checkbox"]').forEach((input) => {
                        input.addEventListener('change', () => this.renderQuickTrend());
                    });
                    this.renderQuickTrend();
                    await this.analyzeSelectedExams();
                } else {
                    this.allExams = [];
                    checklist.innerHTML = '<div class="empty-cell">No exams found for this student.</div>';
                    if (currentStudentProfile) renderStudentIntelligence(currentStudentProfile, []);
                }
            } catch (error) {
                if (generation !== this.generation) return;
                console.error(error);
                checklist.innerHTML = '<div class="empty-cell">Unable to load exams right now.</div>';
                if (currentStudentProfile) renderStudentIntelligence(currentStudentProfile, []);
            }
        },

        getSelectedExams() {
            return Array.from(document.querySelectorAll('#sd-exam-checklist input[type="checkbox"]:checked'))
                .map((input) => input.value);
        },

        setAllSelected(checked) {
            document.querySelectorAll('#sd-exam-checklist input[type="checkbox"]').forEach((input) => {
                input.checked = checked;
            });
            this.renderQuickTrend();
        },

        renderQuickTrend() {
            const selected = new Set(this.getSelectedExams());
            const trendData = this.allExams.filter((item) => selected.has(item.exam));
            if (trendData.length) {
                document.getElementById('marks-dashboard').classList.remove('hidden');
                this.renderLineChart(trendData);
            }
        },

        async analyzeSelectedExams() {
            const exams = this.getSelectedExams();
            if (!this.meta?.course || !this.meta?.section || !this.meta?.studId) return;
            if (!exams.length) {
                document.getElementById('marks-dashboard').classList.add('hidden');
                return;
            }

            const generation = this.generation;
            document.getElementById('sd-exams-analyze').disabled = true;
            try {
                const report = await apiClient.post('/progress-report/generate', {
                    academic_year: currentAcademicYear || '',
                    course: this.meta.course,
                    section: this.meta.section,
                    stud_id: this.meta.studId,
                    exams,
                });
                if (generation !== this.generation) return;
                this.selectedReports = report.exam_reports || [];
                document.getElementById('marks-dashboard').classList.remove('hidden');
                this.renderDashboard(this.selectedReports);
            } catch (error) {
                console.error(error);
                if (generation !== this.generation) return;
                await this.renderFallbackDashboard(exams);
            } finally {
                if (generation === this.generation) document.getElementById('sd-exams-analyze').disabled = false;
            }
        },

        async renderFallbackDashboard(exams) {
            const generation = this.generation;
            const reports = [];
            for (const exam of exams) {
                const data = await apiClient.get(`/marks/student-analysis?course=${encodeURIComponent(this.meta.course)}&section=${encodeURIComponent(this.meta.section)}&stud_id=${encodeURIComponent(this.meta.studId)}&exam=${encodeURIComponent(exam)}${currentAcademicYear ? `&academic_year=${encodeURIComponent(currentAcademicYear)}` : ''}`);
                if (generation !== this.generation) return;
                if (data.status !== 'success') continue;
                reports.push({
                    exam,
                    student_total: data.total,
                    total_max: data.total_max,
                    student_percentage: data.percentage,
                    class_average_percentage: 0,
                    student_grade: data.grade,
                    result: data.result,
                    subjects: (data.papers || []).map((paper) => ({
                        index: paper.index,
                        name: paper.name,
                        max_mark: paper.max,
                        pass_mark: paper.pass,
                        student_mark: paper.mark,
                        class_average_mark: 0,
                        student_grade: paper.grade,
                        status: paper.status,
                    })),
                    chart: {
                        labels: (data.papers || []).map((paper) => paper.name),
                        student_marks: (data.papers || []).map((paper) => paper.mark),
                        class_average_marks: (data.papers || []).map(() => 0),
                    },
                });
            }
            this.selectedReports = reports;
            document.getElementById('marks-dashboard').classList.remove('hidden');
            this.renderDashboard(reports);
        },

        average(values) {
            const numeric = values.map(Number).filter((value) => Number.isFinite(value));
            if (!numeric.length) return 0;
            return numeric.reduce((sum, value) => sum + value, 0) / numeric.length;
        },

        renderDashboard(reports) {
            this.destroyCharts();
            if (!reports.length) {
                document.getElementById('marks-dashboard').classList.add('hidden');
                if (currentStudentProfile) renderStudentIntelligence(currentStudentProfile, []);
                return;
            }
            this.renderKpis(reports);
            this.renderLineChart(reports.map((report) => ({
                exam: report.exam,
                percentage: report.student_percentage,
                grade: report.student_grade,
            })));
            this.renderComparisonChart(reports);
            this.renderSubjectChart(reports);
            this.renderExamCards(reports);
            this.renderMatrix(reports);
            if (currentStudentProfile) renderStudentIntelligence(currentStudentProfile, reports);
        },

        renderKpis(reports) {
            const overall = this.average(reports.map((report) => report.student_percentage));
            const classAvg = this.average(reports.map((report) => report.class_average_percentage));
            const total = reports.reduce((sum, report) => sum + Number(report.student_total || 0), 0);
            const totalMax = reports.reduce((sum, report) => sum + Number(report.total_max || 0), 0);
            const best = [...reports].sort((a, b) => Number(b.student_percentage || 0) - Number(a.student_percentage || 0))[0];
            const gap = overall - classAvg;
            document.getElementById('sd-marks-kpis').innerHTML = `
                <div class="marks-kpi"><span>Selected Exams</span><strong>${reports.length}</strong><small>${escapeHtml(reports.map((report) => report.exam).join(', '))}</small></div>
                <div class="marks-kpi"><span>Overall Average</span><strong>${overall.toFixed(1)}%</strong><small>${total} / ${totalMax} total marks</small></div>
                <div class="marks-kpi"><span>Class Gap</span><strong>${gap >= 0 ? '+' : ''}${gap.toFixed(1)}%</strong><small>Against selected exam averages</small></div>
                <div class="marks-kpi"><span>Best Exam</span><strong>${escapeHtml(best?.exam || '-')}</strong><small>${Number(best?.student_percentage || 0).toFixed(1)}%</small></div>
            `;
            document.getElementById('sd-marks-trend-note').textContent = gap >= 0 ? 'Ahead of class average trend' : 'Needs focused support';
        },

        renderComparisonChart(reports) {
            const ctx = document.getElementById('sd-marks-comparison-chart')?.getContext('2d');
            if (!ctx) return;
            this.charts.comparison = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: reports.map((report) => report.exam),
                    datasets: [
                        { label: 'Student %', data: reports.map((report) => report.student_percentage), backgroundColor: '#2563eb', borderRadius: 8 },
                        { label: 'Class Avg %', data: reports.map((report) => report.class_average_percentage), backgroundColor: 'rgba(20, 184, 166, 0.32)', borderRadius: 8 },
                    ],
                },
                options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } },
            });
        },

        renderSubjectChart(reports) {
            const subjects = new Map();
            reports.forEach((report) => {
                (report.subjects || []).forEach((subject) => {
                    const key = subject.name || `Paper ${subject.index}`;
                    const item = subjects.get(key) || { name: key, student: [], classAvg: [] };
                    item.student.push(Number(subject.student_mark || 0));
                    item.classAvg.push(Number(subject.class_average_mark || 0));
                    subjects.set(key, item);
                });
            });
            const rows = Array.from(subjects.values());
            const ctx = document.getElementById('sd-marks-subject-chart')?.getContext('2d');
            if (!ctx) return;
            this.charts.subjects = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: rows.map((row) => row.name),
                    datasets: [
                        { label: 'Student Avg Mark', data: rows.map((row) => Number(this.average(row.student).toFixed(1))), backgroundColor: '#7c3aed', borderRadius: 8 },
                        { label: 'Class Avg Mark', data: rows.map((row) => Number(this.average(row.classAvg).toFixed(1))), backgroundColor: 'rgba(124, 58, 237, 0.22)', borderRadius: 8 },
                    ],
                },
                options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
            });
        },

        renderExamCards(reports) {
            document.getElementById('sd-exam-report-list').innerHTML = reports.map((report, index) => `
                <article class="sd-exam-card">
                    <div class="sd-exam-card-head">
                        <div>
                            <h4>${escapeHtml(report.exam)}</h4>
                            <p>${report.student_total} / ${report.total_max} | ${report.student_percentage}% | Grade ${escapeHtml(report.student_grade || '-')} | Rank ${report.student_rank || '-'} / ${report.class_strength || '-'} | Percentile ${Number(report.student_percentile || 0).toFixed(1)}%</p>
                        </div>
                        <span class="${Number(report.student_percentage || 0) >= Number(report.class_average_percentage || 0) ? 'good' : 'watch'}">${Number(report.student_percentage || 0) >= Number(report.class_average_percentage || 0) ? 'Ahead' : 'Support'}</span>
                    </div>
                    <div class="table-responsive">
                        <table class="neo-table">
                            <thead><tr><th>Subject</th><th>Max</th><th>Pass</th><th>Student</th><th>Class Avg</th><th>Status</th></tr></thead>
                            <tbody>
                                ${(report.subjects || []).map((subject) => `
                                    <tr>
                                        <td><strong>${escapeHtml(subject.name)}</strong></td>
                                        <td>${subject.max_mark}</td>
                                        <td>${subject.pass_mark}</td>
                                        <td>${subject.student_mark}${subject.student_grade ? ` (${escapeHtml(subject.student_grade)})` : ''}</td>
                                        <td>${subject.class_average_mark ?? '-'}</td>
                                        <td>${escapeHtml(subject.status || '-')}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    <div class="marks-mini-chart"><canvas id="sd-exam-mini-chart-${index}"></canvas></div>
                </article>
            `).join('');

            reports.forEach((report, index) => {
                const ctx = document.getElementById(`sd-exam-mini-chart-${index}`)?.getContext('2d');
                if (!ctx) return;
                this.charts[`mini${index}`] = new Chart(ctx, {
                    type: 'bar',
                    data: {
                        labels: report.chart?.labels || (report.subjects || []).map((subject) => subject.name),
                        datasets: [
                            { label: 'Student', data: report.chart?.student_marks || (report.subjects || []).map((subject) => subject.student_mark), backgroundColor: '#2563eb', borderRadius: 6 },
                            { label: 'Class Avg', data: report.chart?.class_average_marks || (report.subjects || []).map((subject) => subject.class_average_mark), backgroundColor: 'rgba(37, 99, 235, 0.2)', borderRadius: 6 },
                        ],
                    },
                    options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
                });
            });
        },

        renderMatrix(reports) {
            const subjects = [...new Map(reports.flatMap((report) => (report.subjects || []).map((subject) => [subject.index || subject.name, subject]))).values()];
            const table = document.getElementById('sd-marks-matrix');
            table.querySelector('thead').innerHTML = `
                <tr>
                    <th>Exam</th>
                    ${subjects.map((subject) => `<th>${escapeHtml(subject.name)}</th>`).join('')}
                    <th>Total</th>
                    <th>%</th>
                    <th>Rank</th>
                    <th>Class Avg</th>
                </tr>
            `;
            table.querySelector('tbody').innerHTML = reports.map((report) => `
                <tr>
                    <td><strong>${escapeHtml(report.exam)}</strong></td>
                    ${subjects.map((subject) => {
                        const match = (report.subjects || []).find((item) => (item.index || item.name) === (subject.index || subject.name));
                        return `<td>${match ? `${match.student_mark}<span class="matrix-avg">Avg ${match.class_average_mark ?? '-'}</span>` : '-'}</td>`;
                    }).join('')}
                    <td><strong>${report.student_total}</strong> / ${report.total_max}</td>
                    <td><strong>${report.student_percentage}%</strong></td>
                    <td>${report.student_rank || '-'} / ${report.class_strength || '-' }<span class="matrix-avg">${Number(report.student_percentile || 0).toFixed(1)} percentile</span></td>
                    <td>${report.class_average_percentage ?? '-'}</td>
                </tr>
            `).join('');
        },

        renderLineChart(trendData) {
            const ctx = document.getElementById('sd-marks-line-chart').getContext('2d');
            this.charts.line?.destroy?.();
            this.charts.line = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: trendData.map(d => d.exam),
                    datasets: [{
                        label: 'Performance (%)',
                        data: trendData.map(d => d.percentage),
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.1)',
                        fill: true,
                        tension: 0.4,
                        borderWidth: 3,
                        pointRadius: 5
                    }]
                },
                options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } }
            });
        }
    };

    async function initFilters() {
        try {
            await initStudentGlobalSearch('#student-global-search-host', {
                showActions: false,
                onSearch: (query) => {
                    searchStudentsInPage(query).catch((error) => {
                        console.error('Student search failed:', error);
                    });
                },
            });
            const [filterData, yearData] = await Promise.all([
                apiClient.get('/studentDetailedView/filters'),
                apiClient.get('/admin/currentAcademicYear').catch(() => ({ status: 'error', data: {} })),
            ]);
            currentAcademicYear = yearData?.data?.AcademicYear || '';
            setText('page-academic-year', currentAcademicYear || '---', '---');
            setText('snap-academic-year', `Academic Year: ${currentAcademicYear || '---'}`, 'Academic Year: ---');

            if (filterData.status === 'success') {
                sectionsMap = filterData.sections;
                filterData.courses.forEach(c => {
                    const opt = document.createElement('option');
                    opt.value = c;
                    opt.textContent = c;
                    selCourse.appendChild(opt);
                });
                rememberFieldValue('student_module_course', selCourse);
                rememberFieldValue('student_module_section', selSection);
                const deepLink = new URLSearchParams(location.search);
                if (!deepLink.has('stud_id') && !deepLink.has('course')) {
                    applyRememberedValue('student_module_course', selCourse, { triggerChange: true });
                }
            }
        } catch (error) {
            console.error('Filter init failed:', error);
        }
    }

    function setLoaderState(progress, message) {
        if (loaderProgressBar) loaderProgressBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
        if (loaderProgressLabel) loaderProgressLabel.textContent = `${Math.round(progress)}%`;
        if (loaderText) loaderText.textContent = message || 'Aggregating Data...';
    }

    function startLoader(message) {
        if (loaderInterval) window.clearInterval(loaderInterval);
        loader.classList.remove('hidden');
        let progress = 12;
        setLoaderState(progress, message);
        loaderInterval = window.setInterval(() => {
            progress = Math.min(progress + Math.random() * 10, 88);
            setLoaderState(progress, message);
        }, 220);
    }

    function updateLoader(message, progress) {
        setLoaderState(typeof progress === 'number' ? progress : Number(loaderProgressLabel?.textContent?.replace('%', '') || 0), message);
    }

    function stopLoader(message) {
        if (loaderInterval) {
            window.clearInterval(loaderInterval);
            loaderInterval = null;
        }
        setLoaderState(100, message || 'Profile ready');
        window.setTimeout(() => {
            loader.classList.add('hidden');
        }, 180);
    }

    function toggleSearchResults(forceCollapse = null) {
        const shouldCollapse = forceCollapse === null
            ? !searchResultsPanel.classList.contains('is-collapsed')
            : forceCollapse;
        searchResultsPanel.classList.toggle('is-collapsed', shouldCollapse);
        searchResultsToggle.setAttribute('aria-expanded', shouldCollapse ? 'false' : 'true');
        searchResultsToggle.innerHTML = shouldCollapse
            ? '<i class="ph ph-caret-down"></i> Expand'
            : '<i class="ph ph-caret-up"></i> Collapse';
    }

    function syncSelectorsFromStudent(student) {
        const course = student.Course || '';
        const section = student.Section || '';
        const studId = student.Stud_ID || '';

        if (course) {
            selCourse.value = course;
            selSection.innerHTML = '<option value="">Select Section...</option>';
            (sectionsMap[course] || []).forEach((value) => {
                const opt = document.createElement('option');
                opt.value = value;
                opt.textContent = value;
                selSection.appendChild(opt);
            });
            selSection.disabled = false;
        }

        if (section) {
            selSection.value = section;
        }

        selStudent.innerHTML = '<option value="">Select Student...</option>';
        const opt = document.createElement('option');
        opt.value = studId;
        opt.textContent = `${student.Stud_Name || 'Student'} (${studId})`;
        selStudent.appendChild(opt);
        selStudent.value = studId;
        selStudent.disabled = false;
    }

    function setSectionStudents(rows = []) {
        currentSectionStudents = Array.isArray(rows) ? rows : [];
        updateStudentNavigationButtons();
    }

    function populateStudentSelect(rows = [], selectedId = '') {
        selStudent.innerHTML = '<option value="">Select Student...</option>';
        rows.forEach((student) => {
            const opt = document.createElement('option');
            opt.value = student.Stud_ID;
            opt.textContent = `${student.Stud_Name} (${student.Stud_ID})`;
            selStudent.appendChild(opt);
        });
        selStudent.disabled = !rows.length;
        if (selectedId) {
            selStudent.value = selectedId;
        }
        setSectionStudents(rows);
    }

    async function ensureCurrentSectionStudents() {
        const course = selCourse.value || currentStudentProfile?.personal?.Course || '';
        const section = selSection.value || currentStudentProfile?.personal?.Section || '';
        if (!course || !section) return [];
        const hasCurrentStudent = currentSectionStudents.some((student) => String(student.Stud_ID) === String(currentStudentId));
        if (currentSectionStudents.length && hasCurrentStudent) return currentSectionStudents;

        const data = await apiClient.get(`/studentDetailedView/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
        if (data.status === 'success') {
            populateStudentSelect(data.data || [], currentStudentId);
            return currentSectionStudents;
        }
        return [];
    }

    function getCurrentStudentIndex() {
        return currentSectionStudents.findIndex((student) => String(student.Stud_ID) === String(currentStudentId));
    }

    function updateStudentNavigationButtons() {
        const prevBtn = document.getElementById('btn-prev-student');
        const nextBtn = document.getElementById('btn-next-student');
        const index = getCurrentStudentIndex();
        const hasList = currentSectionStudents.length > 0 && index >= 0;
        if (prevBtn) prevBtn.disabled = !hasList || index <= 0;
        if (nextBtn) nextBtn.disabled = !hasList || index >= currentSectionStudents.length - 1;
    }

    async function navigateStudent(direction) {
        const rows = await ensureCurrentSectionStudents();
        if (!rows.length) {
            showToast('Select a class and section first to use previous/next navigation.', 'warning');
            return;
        }
        const index = getCurrentStudentIndex();
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= rows.length) return;
        const target = rows[nextIndex];
        if (!target?.Stud_ID) return;
        selStudent.value = target.Stud_ID;
        await loadStudentProfile(target.Stud_ID);
    }

    function buildStudentRowFromProfile(studId, profile = {}) {
        const personal = profile.personal || {};
        return {
            Stud_ID: personal.Stud_ID || studId,
            AdmnNo: personal.AdmnNo || '',
            Stud_Name: personal.Stud_Name || '',
            Father_Name: personal.Father_Name || '',
            Mother_Name: personal.Mother_Name || '',
            Course: personal.Course || '',
            Section: personal.Section || '',
            MobileNumber: personal.MobileNumber || personal.Mobile || '',
        };
    }

    function renderSearchResults(rows = [], query = '') {
        document.dispatchEvent(new CustomEvent('students:results',{detail:{rows,query,open:loadStudentProfile}}));
        lastSearchResults = rows;
        lastSearchQuery = query;
        searchResultsPanel.classList.remove('hidden');

        if (!rows.length) {
            searchResultsMeta.textContent = query
                ? `No students found for "${query}". Try student ID, mobile, admission number, or a broader name search.`
                : 'Search students from the top bar and select any row to open the full profile below.';
            searchResultsTbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No matching students found.</td></tr>';
            return;
        }

        searchResultsPanel.classList.remove('is-collapsed');
        toggleSearchResults(false);
        searchResultsMeta.textContent = `${rows.length} matching student${rows.length === 1 ? '' : 's'} found${query ? ` for "${query}"` : ''}. Select any row to auto-load the full profile below.`;
        searchResultsTbody.innerHTML = rows.map((student) => `
            <tr class="${String(student.Stud_ID) === String(selStudent.value || '') ? 'is-selected' : ''}">
                <td>
                    <div class="result-student">
                        <strong>${escapeHtml(student.Stud_Name || '')}</strong>
                        <span class="result-subline">ID: ${escapeHtml(student.Stud_ID || '')}</span>
                    </div>
                </td>
                <td>${escapeHtml(student.AdmnNo || '--')}</td>
                <td>${escapeHtml(student.Course || '--')}</td>
                <td>${escapeHtml(student.Section || '--')}</td>
                <td>${escapeHtml(student.MobileNumber || student.Mobile || '--')}</td>
                <td>${escapeHtml(student.Father_Name || student.Mother_Name || '--')}</td>
                <td><button type="button" class="btn btn-primary result-open-btn" data-stud-id="${escapeHtml(student.Stud_ID || '')}"><i class="ph ph-eye"></i> Open</button></td>
            </tr>
        `).join('');

        searchResultsTbody.querySelectorAll('.result-open-btn').forEach((button) => {
            button.addEventListener('click', async () => {
                const student = lastSearchResults.find((row) => String(row.Stud_ID) === String(button.dataset.studId));
                if (!student) return;
                syncSelectorsFromStudent(student);
                await loadStudentProfile(student.Stud_ID);
            });
        });
    }

    async function openExactStudentIdIfAvailable(trimmed) {
        if (!/^\d+$/.test(trimmed)) return false;

        try {
            updateLoader('Checking exact student ID...', 64);
            const data = await apiClient.get(profileEndpoint(trimmed));
            if (data.status !== 'success') return false;

            const student = buildStudentRowFromProfile(trimmed, data.data);
            syncSelectorsFromStudent(student);
            renderSearchResults([student], trimmed);
            updateLoader('Opening student profile...', 88);
            populateDashboard(trimmed, data.data);
            document.getElementById('profile-snapshot').classList.remove('hidden');
            document.getElementById('main-dashboard').classList.remove('hidden');
            return true;
        } catch (error) {
            console.error('Exact student lookup failed:', error);
            return false;
        }
    }

    async function searchStudentsInPage(query) {
        const trimmed = String(query || '').trim();
        if (!trimmed) return;

        startLoader('Searching matching students...');
        try {
            let response = null;
            for (const filters of buildSearchAttempts(trimmed)) {
                const data = await apiClient.post('/search/students', filters);
                if (data.status === 'success' && Array.isArray(data.data) && data.data.length) {
                    response = data;
                    break;
                }
            }
            if (!response) {
                response = { data: [] };
            }
            updateLoader('Building student result grid...', 72);
            const rows = response.data || [];
            renderSearchResults(rows, trimmed);
            const exactIdMatch = /^\d+$/.test(trimmed)
                ? rows.find((student) => String(student.Stud_ID) === trimmed)
                : null;
            const autoOpenStudent = exactIdMatch || (rows.length === 1 ? rows[0] : null);
            if (autoOpenStudent) {
                syncSelectorsFromStudent(autoOpenStudent);
                updateLoader('Opening student profile...', 88);
                await loadStudentProfile(autoOpenStudent.Stud_ID, { suppressLoader: true });
            } else if (!rows.length) {
                const openedExactId = await openExactStudentIdIfAvailable(trimmed);
                if (!openedExactId) {
                    renderSearchResults([], trimmed);
                }
            }
        } catch (error) {
            console.error('Search failed:', error);
            const openedExactId = await openExactStudentIdIfAvailable(trimmed);
            if (!openedExactId) {
                renderSearchResults([], trimmed);
            }
        } finally {
            stopLoader('Search ready');
        }
    }

    async function loadStudentProfile(studId, options = {}) {
        if (!studId) return;
        currentStudentId = studId;
        document.getElementById('profile-snapshot').classList.add('hidden');
        document.getElementById('main-dashboard').classList.add('hidden');
        document.dispatchEvent(new CustomEvent('student:loading'));
        if (!options.suppressLoader) {
            startLoader('Loading comprehensive student profile...');
        }
        try {
            updateLoader('Collecting attendance, marks, finance, and profile details...', 36);
            const data = options.profile ? {status:'success',data:options.profile} : await apiClient.get(profileEndpoint(studId));
            updateLoader('Rendering detailed profile dashboard...', 84);
            if (data.status === 'success') {
                if (String(studId) !== String(currentStudentId)) return;
                syncSelectorsFromStudent({...data.data.personal,Stud_ID:studId});
                populateDashboard(studId, data.data);
                canOpenCollegeAcademics.then(allowed => {
                    if (String(studId) !== String(currentStudentId)) return;
                    collegeAcademicsLink.href = `CollegeAcademics.html?student_id=${encodeURIComponent(studId)}`;
                    collegeAcademicsLink.hidden = !allowed;
                });
                studentDocuments.refresh();
                try {
                    await loadHealthRecords(studId);
                } catch (healthError) {
                    console.error('Health records load failed:', healthError);
                    if(String(studId)===String(currentStudentId))renderHealthRecords({});
                }
                if (String(studId) !== String(currentStudentId)) return;
                document.getElementById('profile-snapshot').classList.remove('hidden');
                document.getElementById('main-dashboard').classList.remove('hidden');
                if (lastSearchResults.length) {
                    renderSearchResults(lastSearchResults, lastSearchQuery);
                }
            } else {
                alert(`Server returned an error: ${data.message || 'Unknown error'}`);
            }
        } catch (error) {
            console.error('Load failed:', error);
            if(String(studId)===String(currentStudentId))document.dispatchEvent(new CustomEvent('student:error',{detail:{id:studId,retry:()=>loadStudentProfile(studId)}}));
        } finally {
            if (!options.suppressLoader) {
                stopLoader('Profile ready');
            }
        }
    }

    selCourse.addEventListener('change', () => {
        sectionLoadGeneration += 1;
        const course = selCourse.value;
        selSection.innerHTML = '<option value="">Select Section...</option>';
        selStudent.innerHTML = '<option value="">Select Student...</option>';
        selSection.disabled = true;
        selStudent.disabled = true;
        setSectionStudents([]);

        if (course && sectionsMap[course]) {
            sectionsMap[course].forEach(s => {
                const opt = document.createElement('option');
                opt.value = s;
                opt.textContent = s;
                selSection.appendChild(opt);
            });
            selSection.disabled = false;
            applyRememberedValue('student_module_section', selSection, { triggerChange: true });
        }
    });

    selSection.addEventListener('change', async () => {
        const generation = ++sectionLoadGeneration;
        const course = selCourse.value;
        const section = selSection.value;
        selStudent.innerHTML = '<option value="">Select Student...</option>';
        selStudent.disabled = true;

        if (course && section) {
            try {
                const data = await apiClient.get(`/studentDetailedView/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
                if (data.status === 'success') {
                    if (generation !== sectionLoadGeneration || course !== selCourse.value || section !== selSection.value) return;
                    populateStudentSelect(data.data || [], currentStudentId);
                }
            } catch (error) {
                console.error('Students load failed', error);
            }
        }
    });

    selStudent.addEventListener('change', () => {
        if (selStudent.value) {
            loadStudentProfile(selStudent.value).catch((error) => {
                console.error('Auto load failed:', error);
            });
        }
    });

    searchResultsToggle?.addEventListener('click', () => toggleSearchResults());
    document.getElementById('btn-prev-student')?.addEventListener('click', () => {
        navigateStudent(-1).catch((error) => console.error('Previous student navigation failed:', error));
    });
    document.getElementById('btn-next-student')?.addEventListener('click', () => {
        navigateStudent(1).catch((error) => console.error('Next student navigation failed:', error));
    });
    document.getElementById('sd-exams-all')?.addEventListener('click', () => sdMarksEngine.setAllSelected(true));
    document.getElementById('sd-exams-clear')?.addEventListener('click', () => sdMarksEngine.setAllSelected(false));
    document.getElementById('sd-exams-analyze')?.addEventListener('click', () => {
        sdMarksEngine.analyzeSelectedExams().catch((error) => {
            console.error('Exam analysis failed:', error);
        });
    });
    document.querySelectorAll('.message-language-tab').forEach((button) => {
        button.addEventListener('click', () => {
            currentMessageLanguage = button.dataset.messageLang || 'en';
            document.querySelectorAll('.message-language-tab').forEach((item) => item.classList.remove('active'));
            button.classList.add('active');
            renderParentMessage();
        });
    });
    document.getElementById('btn-parent-message-whatsapp')?.addEventListener('click', () => {
        const message = document.getElementById('ai-parent-message')?.value?.trim() || '';
        if (!message) {
            showToast('Parent message is not ready yet.', 'warning');
            return;
        }
        window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
    });
    document.getElementById('btn-export-student-profile')?.addEventListener('click', () => {
        exportStudentProfilePdf().catch((error) => {
            console.error('PDF export failed:', error);
            showToast('Unable to export PDF right now.', 'error');
        });
    });
    document.getElementById('btn-save-health-profile')?.addEventListener('click', () => {
        saveHealthProfile().catch((error) => {
            console.error('Health profile save failed:', error);
            showToast('Unable to save health profile right now.', 'error');
        });
    });
    document.getElementById('btn-add-vaccination')?.addEventListener('click', () => {
        addVaccinationRecord().catch((error) => {
            console.error('Vaccination save failed:', error);
            showToast('Unable to add vaccination right now.', 'error');
        });
    });
    document.getElementById('btn-add-sickroom-visit')?.addEventListener('click', () => {
        addSickroomVisit().catch((error) => {
            console.error('Sick room save failed:', error);
            showToast('Unable to record sick room visit right now.', 'error');
        });
    });

    tabLinks.forEach(link => {
        link.addEventListener('click', () => {
            tabLinks.forEach(l => l.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));
            link.classList.add('active');
            document.getElementById(link.getAttribute('data-tab')).classList.add('active');
        });
    });

    subTabLinks.forEach(link => {
        link.addEventListener('click', () => {
            subTabLinks.forEach(l => l.classList.remove('active'));
            subTabContents.forEach(c => c.classList.remove('active'));
            link.classList.add('active');
            document.getElementById(link.getAttribute('data-subtab')).classList.add('active');
        });
    });

    function setText(id, value, fallback = '---') {
        const node = document.getElementById(id);
        if (node) node.textContent = value || fallback;
    }

    function formatCurrency(value) {
        return `Rs. ${(Number(value) || 0).toFixed(2)}`;
    }

    function attendanceTone(percentage) {
        const score = Number(percentage || 0);
        if (score >= 95) return 'Excellent Engagement';
        if (score >= 85) return 'Strong Engagement';
        if (score >= 70) return 'Steady Engagement';
        return 'Building Consistency';
    }

    function isFilledProfileValue(value) {
        if (value === undefined || value === null) return false;
        if (typeof value === 'number') return Number.isFinite(value);
        const text = String(value).trim();
        return Boolean(text) && !['---', 'n/a', 'na', 'null', 'undefined'].includes(text.toLowerCase());
    }

    function computeProfileCompleteness(personal = {}) {
        const fields = [
            ['Student Name', personal.Stud_Name],
            ['Admission Number', personal.AdmnNo],
            ['PEN', personal.PEN],
            ['APAAR Number', personal.APAAR_Number],
            ['Student Aadhar', personal.Student_Aadhar_Number],
            ['Gender', personal.Sex],
            ['Date of Birth', personal.DOB],
            ['Blood Group', personal.BloodGroup],
            ['Medium', personal.Medium],
            ['Nationality', personal.Nationality],
            ['Religion', personal.Religion],
            ['Category', personal.Category],
            ['Mother Tongue', personal.Mother_Tongue],
            ['Seat Type', personal.Seattype || personal.Seat_Type],
            ['Father Name', personal.Father_Name],
            ['Father Aadhar', personal.Father_Aadhar_Number],
            ['Father Qualification', personal.Father_Qualification],
            ['Father Occupation', personal.Father_Occupation],
            ['Mother Name', personal.Mother_Name],
            ['Mother Aadhar', personal.Mother_Aadhar_Number],
            ['Mother Qualification', personal.Mother_Qualification],
            ['Mother Occupation', personal.Mother_Occupation],
            ['Annual Income', personal.Annual_Income],
            ['Mobile Number', personal.MobileNumber],
            ['Email', personal.EmailId],
            ['Residential Address', [personal.Res_Door_no, personal.Res_Street, personal.Res_Village, personal.Res_Mandal, personal.Res_Dist, personal.Res_Pin].filter(Boolean).join(', ')],
            ['Emergency Contact', personal.EmegencyName],
            ['Emergency Number', personal.EmegencyNameNumber],
            ['Date of Joining', personal.Doj || personal.DOJ],
            ['Batch', personal.Batch],
            ['First Language', personal.First_Language],
            ['Second Language', personal.Second_Language],
            ['Identification Mark 1', personal.Identification_Marks_1],
            ['Identification Mark 2', personal.Identification_Marks_2],
            ['Remarks', personal.Remarks],
        ];
        const missing = fields.filter(([, value]) => !isFilledProfileValue(value)).map(([label]) => label);
        const completed = fields.length - missing.length;
        return {
            percent: Math.round((completed / fields.length) * 100),
            missing,
            total: fields.length,
            completed,
        };
    }

    function renderProfileCompleteness(personal = {}) {
        const score = computeProfileCompleteness(personal);
        setText('profile-completeness-label', `Profile: ${score.percent}% complete`, 'Profile: 0% complete');
        setText('profile-completeness-missing', `${score.missing.length} field${score.missing.length === 1 ? '' : 's'} missing`, 'Review required');
        const bar = document.getElementById('profile-completeness-bar');
        if (bar) {
            bar.style.width = `${score.percent}%`;
            bar.style.background = score.percent >= 85
                ? 'linear-gradient(90deg, #16a34a, #22c55e)'
                : score.percent >= 65
                    ? 'linear-gradient(90deg, #f59e0b, #facc15)'
                    : 'linear-gradient(90deg, #ef4444, #f97316)';
        }
        const card = document.getElementById('profile-completeness-card');
        if (card) {
            card.title = score.missing.length ? `Missing: ${score.missing.slice(0, 10).join(', ')}${score.missing.length > 10 ? '...' : ''}` : 'All tracked profile fields are complete.';
        }
    }

    function normalizeAttendanceMonths(attendance = {}) {
        const sourceMonths = Array.isArray(attendance.months) ? attendance.months : [];
        const monthMap = new Map();
        sourceMonths.forEach((month, index) => {
            const candidates = [
                month.month_short,
                month.label,
                month.month,
                attendanceMonthOrder[index],
            ].filter(Boolean);

            candidates.forEach((candidate) => {
                const normalized = String(candidate).trim().toLowerCase();
                const shortKey = normalized.slice(0, 3);
                if (shortKey) {
                    monthMap.set(shortKey, month);
                }
                if (normalized) {
                    monthMap.set(normalized, month);
                }
            });
        });

        return attendanceMonthOrder.map((shortName, index) => {
            const lookupKeys = [
                shortName.toLowerCase(),
                shortName,
                [
                    'January', 'February', 'March', 'April', 'May', 'June',
                    'July', 'August', 'September', 'October', 'November', 'December',
                ][index].toLowerCase(),
            ];

            let month = {};
            for (const key of lookupKeys) {
                if (monthMap.has(String(key).toLowerCase())) {
                    month = monthMap.get(String(key).toLowerCase()) || {};
                    break;
                }
            }
            return {
                month: month.month || [
                    'January', 'February', 'March', 'April', 'May', 'June',
                    'July', 'August', 'September', 'October', 'November', 'December',
                ][index],
                month_short: month.month_short || shortName,
                working_days: Number(month.working_days || 0),
                present_days: Number(month.present_days || 0),
                absent_days: Number(month.absent_days || 0),
                percentage: Number(month.percentage || 0),
            };
        });
    }

    function renderAttendanceVisualChart(months = []) {
        const ctx = document.getElementById('attendance-visual-chart')?.getContext('2d');
        if (!ctx) return;
        if (attendanceVisualChart) {
            attendanceVisualChart.destroy();
            attendanceVisualChart = null;
        }

        const activeMonths = months.filter((month) => Number(month.working_days || 0) > 0);
        if (!activeMonths.length) {
            return;
        }

        const labels = activeMonths.map((month) => month.month_short || month.month);
        const percentages = activeMonths.map((month) => {
            const working = Number(month.working_days || 0);
            const present = Number(month.present_days || 0);
            return working > 0 ? Number(((present / working) * 100).toFixed(1)) : Number(month.percentage || 0);
        });
        const belowThreshold = percentages.map((percentage) => percentage < 75);

        attendanceVisualChart = new Chart(ctx, {
            data: {
                labels,
                datasets: [
                    {
                        type: 'bar',
                        label: 'Present Days',
                        data: activeMonths.map((month) => Number(month.present_days || 0)),
                        backgroundColor: belowThreshold.map((isLow) => isLow ? 'rgba(239, 68, 68, 0.82)' : 'rgba(34, 197, 94, 0.82)'),
                        borderRadius: 9,
                        yAxisID: 'days',
                    },
                    {
                        type: 'bar',
                        label: 'Absent Days',
                        data: activeMonths.map((month) => Number(month.absent_days || 0)),
                        backgroundColor: belowThreshold.map((isLow) => isLow ? 'rgba(127, 29, 29, 0.72)' : 'rgba(248, 113, 113, 0.48)'),
                        borderRadius: 9,
                        yAxisID: 'days',
                    },
                    {
                        type: 'line',
                        label: '75% Threshold',
                        data: activeMonths.map((month) => Number(month.working_days || 0) * 0.75),
                        borderColor: '#dc2626',
                        borderDash: [8, 6],
                        borderWidth: 2,
                        pointRadius: 0,
                        tension: 0,
                        yAxisID: 'days',
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { labels: { color: '#64748b', font: { weight: '700' } } },
                    tooltip: {
                        callbacks: {
                            afterBody: (items) => {
                                const index = items?.[0]?.dataIndex ?? 0;
                                return `Attendance: ${percentages[index]}%`;
                            },
                        },
                    },
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: {
                            color: (context) => belowThreshold[context.index] ? '#dc2626' : '#64748b',
                            font: (context) => ({ weight: belowThreshold[context.index] ? '900' : '700' }),
                        },
                    },
                    days: {
                        beginAtZero: true,
                        title: { display: true, text: 'Days', color: '#64748b', font: { weight: '800' } },
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(148, 163, 184, 0.18)' },
                    },
                },
            },
        });
    }

    function groupFeePending(structures = [], transactions = [], concessions = []) {
        const pendingMap = new Map();

        structures.forEach((item) => {
            const feeType = item.Type || item.FeeType || item.Details || item.Fee_Name || 'General Fee';
            const current = pendingMap.get(feeType) || { feeType, expected: 0, paid: 0, pending: 0 };
            current.expected += Number(item.Amount || item.Total || item.Fee_Amount || 0);
            pendingMap.set(feeType, current);
        });

        transactions.forEach((item) => {
            const feeType = item.Type || item.Details || item.FeeType || item.Fee_Name || 'General Fee';
            const current = pendingMap.get(feeType) || { feeType, expected: 0, paid: 0, pending: 0 };
            current.paid += Number(item.Amount_Paid || item.Amount || 0);
            pendingMap.set(feeType, current);
        });

        concessions.forEach(item => {
            const current = pendingMap.get(item.Feetype);
            if (current) current.concession = (current.concession || 0) + Number(item.Amount || 0);
        });
        return Array.from(pendingMap.values())
            .map((item) => ({
                ...item,
                expected: Number(item.expected || 0),
                paid: Number(item.paid || 0),
                pending: Math.max(0, Number(item.expected || 0) - Number(item.paid || 0) - Number(item.concession || 0)),
            }))
            .sort((a, b) => a.feeType.localeCompare(b.feeType));
    }

    function toNumber(value) {
        if (value === undefined || value === null || value === '') return 0;
        const parsed = Number(String(value).replace(/[^\d.-]/g, ''));
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function getStudentDocFlags(personal = {}) {
        return {
            studentAadhar: Boolean(personal.Student_Aadhar_Number),
            pen: Boolean(personal.PEN),
            apaar: Boolean(personal.APAAR_Number),
        };
    }

    function getLatestMonthTrend(months = []) {
        const active = months.filter((month) => Number(month.working_days || 0) > 0);
        if (active.length < 2) return { dropped: false, delta: 0 };
        const latest = active[active.length - 1];
        const previous = active[active.length - 2];
        const latestPct = Number(latest.percentage || 0);
        const previousPct = Number(previous.percentage || 0);
        return {
            dropped: latestPct + 5 < previousPct,
            delta: Number((latestPct - previousPct).toFixed(1)),
            latestLabel: latest.month_short || latest.label || latest.month || 'Latest',
            previousLabel: previous.month_short || previous.label || previous.month || 'Previous',
        };
    }

    function getMarksTrend(reports = [], allExams = []) {
        const source = reports.length
            ? reports.map((report) => ({ exam: report.exam, percentage: Number(report.student_percentage || 0) }))
            : allExams
                .filter((report) => Number(report.total_max || 0) > 0)
                .map((report) => ({ exam: report.exam, percentage: Number(report.percentage || 0) }));
        if (source.length < 2) return { improved: false, delta: 0, latest: source[source.length - 1] || null };
        const latest = source[source.length - 1];
        const previous = source[source.length - 2];
        const delta = Number((latest.percentage - previous.percentage).toFixed(1));
        return {
            improved: delta >= 5,
            dropped: delta <= -5,
            delta,
            latest,
            previous,
        };
    }

    function buildSmartAlerts(profile = {}, reports = [], allExams = []) {
        const personal = profile.personal || {};
        const attendance = profile.attendance || {};
        const summary = profile.fees_summary || {};
        const docs = getStudentDocFlags(personal);
        const attendanceTrend = getLatestMonthTrend(normalizeAttendanceMonths(attendance));
        const marksTrend = getMarksTrend(reports, allExams);
        const alerts = [];

        if (attendanceTrend.dropped) {
            alerts.push({ tone: 'warning', label: `Attendance dropped ${Math.abs(attendanceTrend.delta)}% from ${attendanceTrend.previousLabel} to ${attendanceTrend.latestLabel}` });
        }
        if (marksTrend.improved) {
            alerts.push({ tone: 'success', label: `Marks improved by ${marksTrend.delta}% in the latest exam trend` });
        }
        if (profileAvailability(profile, reports, allExams).feesKnown && Math.max(0, Number(summary.balance || 0)) > 0) {
            alerts.push({ tone: 'danger', label: `Fee pending: ${formatCurrency(Math.max(0, Number(summary.balance || 0)))}` });
        }
        if (!docs.studentAadhar || !docs.pen || !docs.apaar) {
            const missing = [
                !docs.studentAadhar ? 'Aadhar' : '',
                !docs.pen ? 'PEN' : '',
                !docs.apaar ? 'APAAR' : '',
            ].filter(Boolean).join(', ');
            alerts.push({ tone: 'info', label: `Missing documents: ${missing}` });
        }
        if (!alerts.length) {
            alerts.push({ tone: 'success', label: 'No active smart alerts for this student profile' });
        }
        return alerts;
    }

    function buildRiskModel(profile = {}, reports = [], allExams = []) {
        const attendance = profile.attendance || {};
        const summary = profile.fees_summary || {};
        const complaints = profile.complaints || [];
        const personal = profile.personal || {};
        const availability = profileAvailability(profile, reports, allExams);
        const effectiveAttendance = Number(attendance.percentage || 0);
        const validAllExamRows = allExams.filter((report) => Number(report.total_max || 0) > 0);
        const examAverage = reports.length
            ? reports.reduce((sum, report) => sum + Number(report.student_percentage || 0), 0) / reports.length
            : (validAllExamRows.length ? validAllExamRows.reduce((sum, report) => sum + Number(report.percentage || 0), 0) / validAllExamRows.length : 0);
        const feeBalance = Math.max(0, Number(summary.balance || 0));
        const docs = getStudentDocFlags(personal);
        let score = 0;
        if (availability.attendanceKnown && effectiveAttendance < 75) score += 28;
        else if (availability.attendanceKnown && effectiveAttendance < 85) score += 14;
        if (availability.marksKnown && examAverage < 40) score += 28;
        else if (availability.marksKnown && examAverage < 60) score += 14;
        if (availability.feesKnown && feeBalance > 0) score += 18;
        if (!docs.studentAadhar || !docs.pen || !docs.apaar) score += 14;
        if ((complaints || []).length > 0) score += Math.min(12, complaints.length * 4);
        score = Math.min(100, Math.round(score));
        return {
            score,
            ...availability,
            attendance: Number(effectiveAttendance.toFixed(1)),
            examAverage: Number(examAverage.toFixed(1)),
            feeBalance,
            complaints: complaints.length,
            docsMissing: [!docs.studentAadhar, !docs.pen, !docs.apaar].filter(Boolean).length,
        };
    }

    function buildStudentSummary(profile = {}, reports = [], risk = null) {
        const personal = profile.personal || {};
        const alerts = buildSmartAlerts(profile, reports, sdMarksEngine.allExams);
        const strongestExam = [...reports].sort((a, b) => Number(b.student_percentage || 0) - Number(a.student_percentage || 0))[0];
        const weakestExam = [...reports].sort((a, b) => Number(a.student_percentage || 0) - Number(b.student_percentage || 0))[0];
        const summary = [
            `${personal.Stud_Name || 'This student'} is currently in ${personal.Course || '-'} ${personal.Section || ''}`.trim(),
            strongestExam ? `Strengths are showing in ${strongestExam.exam} at ${strongestExam.student_percentage}%.` : 'Exam strengths will appear after marks analysis.',
            weakestExam && reports.length > 1 ? `Weakest exam trend is ${weakestExam.exam} at ${weakestExam.student_percentage}%.` : 'Weak subject pressure is still being assessed.',
            risk ? `Attendance risk is ${!risk.attendanceKnown ? 'not assessed (no attendance data)' : risk.attendance < 75 ? 'high' : risk.attendance < 85 ? 'watch' : 'stable'}, fee risk is ${!risk.feesKnown ? 'not assessed (fee data unavailable)' : risk.feeBalance > 0 ? 'active' : 'clear'}, and current risk score is ${risk.score}/100.` : '',
            `Next actions: ${alerts.slice(0, 2).map((item) => item.label.toLowerCase()).join(' Then ')}.`,
        ].filter(Boolean);
        return summary.join(' ');
    }

    function buildParentMessages(profile = {}, reports = [], risk = null) {
        const personal = profile.personal || {};
        const engagement = profile.parent_engagement || {};
        const name = personal.Stud_Name || 'Student';
        const cls = [personal.Course, personal.Section].filter(Boolean).join(' - ') || 'class';
        const attendance = risk?.attendanceKnown ? Number(profile.attendance?.percentage || 0).toFixed(1) : '—';
        const examAvg = risk?.marksKnown ? risk.examAverage.toFixed(1) : '—';
        const attendanceText = risk?.attendanceKnown ? `${attendance}% attendance` : 'no recorded attendance for this academic year';
        const examText = risk?.marksKnown ? `an exam average of ${examAvg}%` : 'no recorded exam average';
        const feeText = !risk?.feesKnown ? 'Fee data is unavailable; confirm with the fee counter.' : risk.feeBalance > 0 ? `Pending fee is ${formatCurrency(risk.feeBalance)}.` : 'Fee status is clear.';
        const openGrievances = (engagement.grievances || []).filter((item) => !['resolved', 'closed'].includes(String(item.status || '').toLowerCase())).length;
        const followUpText = profile.data_status?.parent_engagement === 'unavailable' ? 'Parent/support follow-up data could not be loaded.' : openGrievances ? `There ${openGrievances === 1 ? 'is' : 'are'} ${openGrievances} open parent/support follow-up${openGrievances === 1 ? '' : 's'} in the record.` : 'No open parent grievance is marked right now.';
        return {
            en: `Dear Parent, ${name} from ${cls} currently has ${attendanceText} and ${examText}. ${feeText} ${followUpText} We recommend focused support on regular attendance, revision, and weekly progress review.`,
            te: `ప్రియమైన తల్లిదండ్రులకు, ${name} (${cls}) ప్రస్తుతం ${attendance}% హాజరు మరియు ${examAvg}% పరీక్ష సగటు కలిగి ఉన్నారు. ${!risk?.feesKnown ? 'ఫీజు వివరాలు అందుబాటులో లేవు.' : risk.feeBalance > 0 ? `బకాయి ఫీజు ${formatCurrency(risk.feeBalance)} ఉంది.` : 'ఫీజు స్థితి సక్రమంగా ఉంది.'} క్రమమైన హాజరు, పునర్విమర్శ, వారానికి ఒకసారి పురోగతి సమీక్షపై దృష్టి పెట్టండి.`,
            hi: `प्रिय अभिभावक, ${name} (${cls}) की वर्तमान उपस्थिति ${attendance}% है और परीक्षा औसत ${examAvg}% है। ${!risk?.feesKnown ? 'शुल्क विवरण उपलब्ध नहीं हैं।' : risk.feeBalance > 0 ? `लंबित शुल्क ${formatCurrency(risk.feeBalance)} है।` : 'शुल्क स्थिति ठीक है।'} नियमित उपस्थिति, पुनरावृत्ति और साप्ताहिक प्रगति समीक्षा पर ध्यान देना उचित रहेगा।`,
        };
    }

    function buildMeetingBrief(profile = {}, reports = [], risk = null) {
        const personal = profile.personal || {};
        const engagement = profile.parent_engagement || {};
        const timeline = buildParentTimeline(engagement);
        const supportNotes = buildParentSupportNotes(profile, currentHealthData || {});
        const best = [...reports].sort((a, b) => Number(b.student_percentage || 0) - Number(a.student_percentage || 0))[0];
        const weak = [...reports].sort((a, b) => Number(a.student_percentage || 0) - Number(b.student_percentage || 0))[0];
        const alerts = buildSmartAlerts(profile, reports, sdMarksEngine.allExams);
        const pendingSupportActions = (engagement.support_records || []).filter(r => !r.archived_at).flatMap(r => r.actions || []).filter(a => !['completed', 'cancelled'].includes(a.status));
        const latestNote = supportNotes[0] ? `${supportNotes[0].type}: ${supportNotes[0].title}` : 'No parent note / homesick follow-up recorded';
        return `
            <div class="brief-line"><strong>Student:</strong> ${escapeHtml(personal.Stud_Name || '---')} | ${escapeHtml([personal.Course, personal.Section].filter(Boolean).join(' - ') || '---')}</div>
            <div class="brief-line"><strong>Primary Strength:</strong> ${escapeHtml(best ? `${best.exam} at ${best.student_percentage}%` : 'Awaiting exam analysis')}</div>
            <div class="brief-line"><strong>Primary Concern:</strong> ${escapeHtml(weak ? `${weak.exam} at ${weak.student_percentage}%` : 'Review attendance and pending records')}</div>
            <div class="brief-line"><strong>Attendance:</strong> ${risk?.attendanceKnown ? Number(profile.attendance?.percentage || 0).toFixed(1) + '%' : 'No attendance data'}</div>
            <div class="brief-line"><strong>Fee Position:</strong> ${risk?.feesKnown ? formatCurrency(Math.max(0, Number(profile.fees_summary?.balance || 0))) : 'Fee data unavailable'}</div>
            <div class="brief-line"><strong>Parent Connect:</strong> ${escapeHtml((engagement.contacts || []).length)} mapped contact(s), ${escapeHtml(timeline.length)} recent message(s), latest ${escapeHtml(timeline[0]?.date || 'not available')}</div>
            <div class="brief-line"><strong>Meeting / Homesick Note:</strong> ${escapeHtml(latestNote)}</div>
            <div class="brief-line"><strong>Agreed Follow-ups:</strong> ${escapeHtml(pendingSupportActions.length ? pendingSupportActions.map(a => `${a.text} (${a.owner}, due ${a.due_date})`).join(' | ') : 'No pending meeting actions')}</div>
            <div class="brief-line"><strong>Staff Action:</strong> ${escapeHtml(alerts.slice(0, 3).map((item) => item.label).join(' | '))}</div>
        `;
    }

    function renderStudentIntelligence(profile = {}, reports = []) {
        currentStudentProfile = profile;
        const risk = buildRiskModel(profile, reports, sdMarksEngine.allExams);
        currentIntelligence = {
            risk,
            alerts: buildSmartAlerts(profile, reports, sdMarksEngine.allExams),
            summary: buildStudentSummary(profile, reports, risk),
            messages: buildParentMessages(profile, reports, risk),
            meetingBrief: buildMeetingBrief(profile, reports, risk),
        };

        setText('intel-risk-score', String(risk.score), '0');
        setText('intel-risk-note', !risk.attendanceKnown || !risk.marksKnown || !risk.feesKnown ? 'Assessment is incomplete; some attendance, marks or fee data is unavailable.' : risk.score >= 60 ? 'High support needed across attendance, marks, dues, or records.' : risk.score >= 30 ? 'Moderate monitoring suggested for this student.' : 'Overall profile is stable right now.');
        setText('intel-attendance-score', risk.attendanceKnown ? `${risk.attendance}%` : '—', '—');
        setText('intel-attendance-note', !risk.attendanceKnown ? 'No attendance data available for this academic year.' : risk.attendance < 75 ? 'Attendance dropped into the intervention zone.' : risk.attendance < 85 ? 'Attendance needs closer follow-up.' : 'Attendance is steady.');
        setText('intel-marks-score', reports.length ? `${risk.examAverage}%` : '---', '---');
        setText('intel-marks-note', reports.length ? `Exam comparison is based on ${reports.length} selected exam${reports.length === 1 ? '' : 's'}.` : 'Exam analytics will appear after marks analysis.');
        setText('intel-fee-score', risk.feesKnown ? formatCurrency(risk.feeBalance) : '—', '—');
        setText('intel-fee-note', !risk.feesKnown ? (risk.feesLoaded ? 'No fee records available for this academic year.' : 'Fee data could not be loaded. Retry the profile.') : risk.feeBalance > 0 ? 'Outstanding fee needs follow-up.' : 'No active fee balance.');

        document.getElementById('student-smart-alerts').innerHTML = currentIntelligence.alerts
            .map((item) => `<span class="cw-risk-badge ${item.tone}">${escapeHtml(item.label)}</span>`)
            .join('');
        document.getElementById('ai-student-summary').textContent = currentIntelligence.summary;
        document.getElementById('parent-meeting-brief').innerHTML = currentIntelligence.meetingBrief;
        renderParentConnect(profile, currentHealthData || {});
        renderParentMessage();
        document.dispatchEvent(new CustomEvent('student:insights',{detail:{profile,reports,risk}}));
    }

    function renderParentMessage() {
        if (!currentIntelligence?.messages) return;
        const message = currentIntelligence.messages[currentMessageLanguage] || currentIntelligence.messages.en || '';
        const output = document.getElementById('ai-parent-message');
        if (output) output.value = message;
    }

    function getParentFallbackContacts(profile = {}) {
        const personal = profile.personal || {};
        const contacts = [];
        if (personal.Father_Name || personal.MobileNumber || personal.EmailId) {
            contacts.push({
                parent_username: '',
                first_name: personal.Father_Name || 'Father / Guardian',
                email: personal.EmailId || '',
                mobile1: personal.MobileNumber || '',
                mobile2: personal.Res_Phone_Number || '',
                address: [personal.Res_Door_no, personal.Res_Street, personal.Res_Village, personal.Res_Mandal, personal.Res_Dist, personal.Res_Pin].filter(Boolean).join(', '),
            });
        }
        if (personal.Mother_Name && personal.Mother_Name !== personal.Father_Name) {
            contacts.push({
                parent_username: '',
                first_name: personal.Mother_Name,
                email: '',
                mobile1: personal.MobileNumber || '',
                mobile2: '',
                address: [personal.Res_Door_no, personal.Res_Street, personal.Res_Village, personal.Res_Mandal, personal.Res_Dist, personal.Res_Pin].filter(Boolean).join(', '),
            });
        }
        return contacts;
    }

    function parentContactName(contact = {}) {
        return [contact.first_name, contact.middle_name, contact.last_name].filter(Boolean).join(' ').trim()
            || contact.parent_username
            || 'Parent / Guardian';
    }

    function getTimelineDate(item = {}) {
        return item.sent_at || item.updated_at || item.created_at || item.resolved_at || '';
    }

    function trimMessage(value, limit = 180) {
        const text = String(value || '').replace(/\s+/g, ' ').trim();
        return text.length > limit ? `${text.slice(0, limit - 1)}...` : text;
    }

    function communicationTone(status = '') {
        const normalized = String(status || '').toLowerCase();
        if (['sent', 'delivered', 'read', 'success', 'resolved'].includes(normalized)) return 'good';
        if (['failed', 'error', 'critical', 'high'].includes(normalized)) return 'danger';
        if (['queued', 'waiting', 'draft', 'open', 'in_progress', 'pending'].includes(normalized)) return 'warn';
        return '';
    }

    function buildParentTimeline(engagement = {}) {
        const notices = [
            ...(engagement.parent_notifications || []).map((item) => ({
                type: 'Parent App',
                title: item.recipient_type === 'by_student' ? 'Student parent notice' : `Notice: ${item.recipient_type || 'Parent'}`,
                body: item.message,
                date: getTimelineDate(item),
                status: 'active',
            })),
            ...(engagement.school_notifications || []).map((item) => ({
                type: 'Portal',
                title: item.target_type === 'student' ? 'Student portal notice' : `Portal notice: ${item.target_type || 'all'}`,
                body: item.message,
                date: getTimelineDate(item),
                status: 'active',
            })),
            ...(engagement.queue_messages || []).map((item) => ({
                type: item.channel || 'Queue',
                title: item.subject || item.campaign_type || 'MegaCommunication message',
                body: item.rendered_message || item.info_note || item.error_message,
                date: getTimelineDate(item),
                status: item.status || 'queued',
            })),
        ];
        return notices.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }

    function buildParentSupportNotes(profile = {}, healthData = {}) {
        const engagement = profile.parent_engagement || {};
        const complaints = profile.complaints || [];
        return [
            ...(engagement.support_records || []).map((item) => ({
                type: `${item.kind === 'meeting' ? 'Parent Meeting' : 'Individual Feedback'}${item.archived_at ? ' (Archived)' : ''}`,
                title: item.title,
                body: [item.strengths, item.concerns, item.parent_feedback, item.student_feedback,
                    item.parent_summary, item.internal_notes ? `Staff notes: ${item.internal_notes}` : '',
                    item.agenda ? `Agenda: ${item.agenda}` : '',
                    item.start_time ? `Time: ${item.start_time.slice(0,5)} (${item.duration_minutes || 15} minutes)` : '',
                    item.location ? `Location: ${item.location}` : '',
                    item.parent_response ? `Parent response: ${item.parent_response}` : '',
                    item.attendance ? `Parent attendance: ${item.attendance}` : '',
                    item.acknowledged_on ? `Acknowledged by ${item.acknowledged_by} on ${item.acknowledged_on} (staff-recorded)` : '',
                    item.parent_rating ? `Parent satisfaction: ${item.parent_rating}/5` : '',
                    ...(item.contacts || []).map(c => `Contact ${c.occurred_at}: ${c.channel}, ${c.result} — ${c.notes}`),
                    ...(item.portal_responses || []).map(r => `${r.audience} ${r.username}: ${r.feedback || ''}${r.parent_rating ? ` | Rating ${r.parent_rating}/5` : ''}${r.parent_response ? ` | ${r.parent_response}` : ''}${r.acknowledged_at ? ` | Acknowledged notes revision ${r.acknowledged_revision} on ${r.acknowledged_at}` : ''}`),
                    `Teacher: ${item.teacher}`, item.next_review ? `Review: ${item.next_review}` : '',
                    ...(item.actions || []).map(a => `${a.text} — ${a.owner}, due ${a.due_date}: ${a.status}${a.outcome ? ` (${a.outcome})` : ''}`)
                ].filter(Boolean).join(' | '),
                date: item.meeting_date,
                status: item.status,
            })),
            ...(engagement.grievances || []).map((item) => ({
                type: item.complainant_type === 'parent' ? 'Parent Grievance' : 'Grievance',
                title: item.title || item.category || 'Support ticket',
                body: [item.description, item.resolution_notes ? `Resolution: ${item.resolution_notes}` : '', item.assigned_to ? `Owner: ${item.assigned_to}` : '', item.due_date ? `Due: ${item.due_date}` : '', item.follow_up_date ? `Follow-up: ${item.follow_up_date}` : ''].filter(Boolean).join(' | '),
                date: getTimelineDate(item),
                status: item.status || item.priority || 'open',
            })),
            ...(complaints || []).map((item) => ({
                type: 'Discipline',
                title: item.Complaint || item.Details || 'Complaint note',
                body: item.Action || item.Taken_Action || item.Reported_By || '',
                date: item.Date || item.On_Date || '',
                status: 'note',
            })),
            ...((healthData.sickroom_visits || []).map((item) => ({
                type: 'Homesick / Sick Room',
                title: item.reason || 'Health follow-up',
                body: [item.action_taken, item.notes, item.staff_name ? `Staff: ${item.staff_name}` : ''].filter(Boolean).join(' | '),
                date: item.visit_date || item.created_at || '',
                status: item.temperature ? `Temp ${item.temperature}` : 'health',
            }))),
        ].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }

    function renderTimelineList(targetId, rows = [], emptyText = 'No records found.') {
        const target = document.getElementById(targetId);
        if (!target) return;
        if (!rows.length) {
            target.innerHTML = `<div class="empty-cell">${escapeHtml(emptyText)}</div>`;
            return;
        }
        target.innerHTML = rows.map((item) => {
            const tone = communicationTone(item.status || item.type);
            return `
                <div class="parent-history-item">
                    <div class="parent-history-meta">
                        <span class="parent-history-chip ${tone}">${escapeHtml(item.type || 'Note')}</span>
                        <span class="parent-history-chip">${escapeHtml(item.date || 'No date')}</span>
                        ${item.status ? `<span class="parent-history-chip ${tone}">${escapeHtml(item.status)}</span>` : ''}
                    </div>
                    <strong>${escapeHtml(item.title || 'Parent note')}</strong>
                    <p>${escapeHtml(item.body || '')}</p>
                </div>
            `;
        }).join('');
    }

    function renderParentConnect(profile = currentStudentProfile, healthData = currentHealthData || {}) {
        const supportLink = document.getElementById('student-support-link');
        if (supportLink) supportLink.href = `StudentSupport.html?stud_id=${encodeURIComponent(currentStudentId)}`;
        const engagement = profile?.parent_engagement || {};
        currentParentEngagement = engagement;
        const contacts = (engagement.contacts && engagement.contacts.length)
            ? engagement.contacts
            : getParentFallbackContacts(profile || {});
        const contactTarget = document.getElementById('parent-contact-list');
        if (contactTarget) {
            contactTarget.innerHTML = contacts.length
                ? contacts.map((contact) => `
                    <div class="parent-contact-card">
                        <strong>${escapeHtml(parentContactName(contact))}</strong>
                        <span>${escapeHtml(contact.parent_username ? `Portal: ${contact.parent_username}` : 'Student profile contact')}</span>
                        <span>${escapeHtml([contact.mobile1, contact.mobile2].filter(Boolean).join(' / ') || 'No mobile saved')}</span>
                        <span>${escapeHtml(contact.email || 'No email saved')}</span>
                    </div>
                `).join('')
                : '<div class="empty-cell">No parent contact mapped or saved in profile.</div>';
        }

        const timeline = buildParentTimeline(engagement);
        const supportNotes = buildParentSupportNotes(profile || {}, healthData || {});
        renderTimelineList('parent-message-history', timeline, 'No parent messages or notices found yet.');
        renderTimelineList('parent-support-notes', supportNotes, 'No meeting notes, homesick/sick-room notes, grievances, or discipline follow-ups found.');

        const summary = document.getElementById('parent-connect-summary');
        if (summary) {
            const lastContact = timeline[0]?.date || supportNotes[0]?.date || 'No date';
            summary.textContent = `${contacts.length} contact${contacts.length === 1 ? '' : 's'} | ${timeline.length} message${timeline.length === 1 ? '' : 's'} | ${supportNotes.length} note${supportNotes.length === 1 ? '' : 's'} | Last: ${lastContact}`;
        }
    }

    function splitHealthTags(value) {
        return String(value || '')
            .split(/[,;\n]+/)
            .map((item) => item.trim())
            .filter(Boolean);
    }

    function setFieldValue(id, value) {
        const node = document.getElementById(id);
        if (node) node.value = value || '';
    }

    function renderHealthRecords(data = {}) {
        currentHealthData = data;
        const profile = data.profile || {};
        const vaccinations = data.vaccinations || [];
        const visits = data.sickroom_visits || [];
        const allergyItems = splitHealthTags(profile.allergies);
        const alertCount = allergyItems.length + (splitHealthTags(profile.chronic_conditions).length ? 1 : 0);

        setText('health-alert-count', String(alertCount), '0');
        setText('health-alert-note', alertCount ? `${allergyItems.length} allergy record(s) and chronic care notes need visibility.` : 'No active health alert recorded.');
        setText('health-vaccine-count', String(vaccinations.length), '0');
        setText('health-vaccine-note', vaccinations.length ? `${vaccinations.filter((item) => String(item.status || '').toLowerCase() === 'due').length} due / follow-up item(s).` : 'No vaccination records added yet.');
        setText('health-sickroom-count', String(visits.length), '0');
        setText('health-sickroom-note', visits.length ? `Latest visit on ${visits[0]?.visit_date || '--'}.` : 'No visits recorded.');
        setText('health-last-checkup', profile.last_checkup_date || '---', '---');
        setText('health-blood-group', `Blood Group: ${profile.blood_group || currentStudentProfile?.personal?.BloodGroup || '---'}`, 'Blood Group: ---');

        setFieldValue('health-blood-group-input', profile.blood_group || currentStudentProfile?.personal?.BloodGroup || '');
        setFieldValue('health-last-checkup-input', profile.last_checkup_date || '');
        setFieldValue('health-doctor-name', profile.doctor_name || '');
        setFieldValue('health-emergency-medications', profile.emergency_medications || '');
        setFieldValue('health-allergies', profile.allergies || '');
        setFieldValue('health-chronic-conditions', profile.chronic_conditions || '');
        setFieldValue('health-medical-history', profile.medical_history || '');
        setFieldValue('health-vaccination-notes', profile.vaccination_notes || '');
        setFieldValue('health-general-notes', profile.general_notes || '');

        const vaccineBody = document.querySelector('#health-vaccination-table tbody');
        if (vaccineBody) {
            vaccineBody.innerHTML = vaccinations.length
                ? vaccinations.map((item) => `
                    <tr>
                        <td><strong>${escapeHtml(item.vaccine_name || '')}</strong><span class="matrix-avg">${escapeHtml(item.notes || '')}</span></td>
                        <td>${escapeHtml(item.dose_label || '--')}</td>
                        <td>${escapeHtml(item.date_administered || '--')}</td>
                        <td>${escapeHtml(item.next_due_date || '--')}</td>
                        <td>${escapeHtml(item.status || '--')}</td>
                        <td><button type="button" class="btn btn-secondary health-delete-btn" data-kind="vaccination" data-id="${Number(item.id)}"><i class="ph ph-trash"></i> Remove</button></td>
                    </tr>
                `).join('')
                : '<tr><td colspan="6" class="empty-cell">No vaccination records found.</td></tr>';
        }

        const sickroomBody = document.querySelector('#health-sickroom-table tbody');
        if (sickroomBody) {
            sickroomBody.innerHTML = visits.length
                ? visits.map((item) => `
                    <tr>
                        <td><strong>${escapeHtml(item.visit_date || '--')}</strong><span class="matrix-avg">${escapeHtml(item.temperature || '')}</span></td>
                        <td>${escapeHtml([item.in_time, item.out_time].filter(Boolean).join(' - ') || '--')}</td>
                        <td>${escapeHtml(item.reason || '--')}<span class="matrix-avg">${escapeHtml(item.notes || '')}</span></td>
                        <td>${escapeHtml(item.action_taken || '--')}</td>
                        <td>${escapeHtml(item.staff_name || '--')}</td>
                        <td><button type="button" class="btn btn-secondary health-delete-btn" data-kind="visit" data-id="${Number(item.id)}"><i class="ph ph-trash"></i> Remove</button></td>
                    </tr>
                `).join('')
                : '<tr><td colspan="6" class="empty-cell">No sick room visits found.</td></tr>';
        }

        document.querySelectorAll('.health-delete-btn').forEach((button) => {
            button.addEventListener('click', () => {
                const { kind, id } = button.dataset;
                if (kind === 'vaccination') {
                    deleteHealthRecord('vaccination', id).catch((error) => {
                        console.error(error);
                        showToast('Unable to delete vaccination record.', 'error');
                    });
                } else {
                    deleteHealthRecord('visit', id).catch((error) => {
                        console.error(error);
                        showToast('Unable to delete sick room visit.', 'error');
                    });
                }
            });
        });

        if (currentStudentProfile) {
            renderParentConnect(currentStudentProfile, currentHealthData || {});
            if (currentIntelligence) {
                currentIntelligence.meetingBrief = buildMeetingBrief(currentStudentProfile, sdMarksEngine.selectedReports || [], currentIntelligence.risk);
                document.getElementById('parent-meeting-brief').innerHTML = currentIntelligence.meetingBrief;
            }
        }
    }

    async function loadHealthRecords(studId) {
        if (!studId) return;
        const response = await apiClient.get(`/wellbeing/health/${encodeURIComponent(studId)}`);
        if(studId!==currentStudentId)return;
        renderHealthRecords(response.data || {});
        document.querySelectorAll('#tab-health input,#tab-health select,#tab-health textarea,#tab-health button').forEach(node=>node.disabled=false);
        await studentHealthNotes.load(studId,response.data||{});
    }

    async function saveHealthProfile() {
        if (!currentStudentId) {
            showToast('Load a student profile first.', 'warning');
            return;
        }
        await apiClient.post('/wellbeing/health/profile', {
            stud_id: currentStudentId,
            blood_group: document.getElementById('health-blood-group-input')?.value || '',
            medical_history: document.getElementById('health-medical-history')?.value || '',
            allergies: document.getElementById('health-allergies')?.value || '',
            chronic_conditions: document.getElementById('health-chronic-conditions')?.value || '',
            doctor_name: document.getElementById('health-doctor-name')?.value || '',
            last_checkup_date: document.getElementById('health-last-checkup-input')?.value || '',
            emergency_medications: document.getElementById('health-emergency-medications')?.value || '',
            vaccination_notes: document.getElementById('health-vaccination-notes')?.value || '',
            general_notes: document.getElementById('health-general-notes')?.value || '',
        });
        showToast('Health profile saved');
        await loadHealthRecords(currentStudentId);
    }

    async function addVaccinationRecord() {
        if (!currentStudentId) {
            showToast('Load a student profile first.', 'warning');
            return;
        }
        const vaccineName = document.getElementById('health-vaccine-name')?.value?.trim() || '';
        if (!vaccineName) {
            showToast('Enter vaccine name.', 'warning');
            return;
        }
        await apiClient.post('/wellbeing/health/vaccinations', {
            stud_id: currentStudentId,
            vaccine_name: vaccineName,
            dose_label: document.getElementById('health-vaccine-dose')?.value || '',
            date_administered: document.getElementById('health-vaccine-date')?.value || '',
            next_due_date: document.getElementById('health-vaccine-next-due')?.value || '',
            status: document.getElementById('health-vaccine-status')?.value || 'completed',
            notes: document.getElementById('health-vaccine-notes-entry')?.value || '',
        });
        ['health-vaccine-name', 'health-vaccine-dose', 'health-vaccine-date', 'health-vaccine-next-due', 'health-vaccine-notes-entry'].forEach((id) => setFieldValue(id, ''));
        setFieldValue('health-vaccine-status', 'completed');
        showToast('Vaccination record added');
        await loadHealthRecords(currentStudentId);
    }

    async function addSickroomVisit() {
        if (!currentStudentId) {
            showToast('Load a student profile first.', 'warning');
            return;
        }
        const visitDate = document.getElementById('health-visit-date')?.value || '';
        const reason = document.getElementById('health-visit-reason')?.value?.trim() || '';
        if (!visitDate || !reason) {
            showToast('Visit date and reason are required.', 'warning');
            return;
        }
        await apiClient.post('/wellbeing/health/sickroom', {
            stud_id: currentStudentId,
            visit_date: visitDate,
            in_time: document.getElementById('health-visit-in-time')?.value || '',
            out_time: document.getElementById('health-visit-out-time')?.value || '',
            reason,
            temperature: document.getElementById('health-visit-temperature')?.value || '',
            action_taken: document.getElementById('health-visit-action')?.value || '',
            staff_name: document.getElementById('health-visit-staff')?.value || '',
            notes: document.getElementById('health-visit-notes')?.value || '',
        });
        ['health-visit-date', 'health-visit-in-time', 'health-visit-out-time', 'health-visit-reason', 'health-visit-temperature', 'health-visit-action', 'health-visit-staff', 'health-visit-notes'].forEach((id) => setFieldValue(id, ''));
        showToast('Sick room visit recorded');
        await loadHealthRecords(currentStudentId);
    }

    async function deleteHealthRecord(kind, recordId) {
        if (!recordId) return;
        if (!confirm('Delete this health record?')) return;
        const route = kind === 'vaccination'
            ? `/wellbeing/health/vaccinations/${encodeURIComponent(recordId)}`
            : `/wellbeing/health/sickroom/${encodeURIComponent(recordId)}`;
        await apiClient.delete(route);
        showToast('Health record deleted');
        await loadHealthRecords(currentStudentId);
    }

    function dataSvgPlaceholder(label = 'Student Photo') {
        const safeLabel = encodeURIComponent(label);
        return `data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Crect width='160' height='160' rx='24' fill='%23eff6ff'/%3E%3Ccircle cx='80' cy='62' r='30' fill='%2393c5fd'/%3E%3Cpath d='M32 140c8-30 31-46 48-46s40 16 48 46' fill='%2360a5fa'/%3E%3Ctext x='80' y='152' text-anchor='middle' font-family='Arial' font-size='11' fill='%23334155'%3E${safeLabel}%3C/text%3E%3C/svg%3E`;
    }

    function replaceCanvasWithImages(scope) {
        scope.querySelectorAll('canvas').forEach((canvas) => {
            const replacement = document.createElement('div');
            replacement.className = 'sd-pdf-chart-fallback';
            try {
                const image = document.createElement('img');
                const original = canvas.id ? document.getElementById(canvas.id) : null;
                image.src = (original?.tagName==='CANVAS' ? original : canvas).toDataURL('image/png');
                image.alt = canvas.getAttribute('aria-label') || 'Chart';
                image.style.maxWidth = '100%';
                image.style.height = 'auto';
                canvas.replaceWith(image);
            } catch {
                replacement.textContent = 'Chart snapshot unavailable for PDF export.';
                replacement.style.padding = '12px';
                replacement.style.border = '1px solid #e2e8f0';
                replacement.style.borderRadius = '8px';
                replacement.style.color = '#475569';
                canvas.replaceWith(replacement);
            }
        });
    }

    function replaceFormControlsForPdf(scope) {
        scope.querySelectorAll('textarea').forEach((textarea) => {
            const block = document.createElement('div');
            block.textContent = textarea.value || textarea.textContent || '';
            block.style.whiteSpace = 'pre-wrap';
            block.style.border = '1px solid #e2e8f0';
            block.style.borderRadius = '8px';
            block.style.padding = '10px';
            block.style.background = '#ffffff';
            textarea.replaceWith(block);
        });
        scope.querySelectorAll('select').forEach((select) => {
            const span = document.createElement('span');
            span.textContent = select.selectedOptions?.[0]?.textContent || select.value || '';
            select.replaceWith(span);
        });
        scope.querySelectorAll('input').forEach((input) => {
            const span = document.createElement('span');
            span.textContent = input.type === 'checkbox' ? (input.checked ? 'Yes' : 'No') : (input.value || '');
            input.replaceWith(span);
        });
        scope.querySelectorAll('button, .profile-hero-actions, .mobile-profile-actions, .message-language-tabs').forEach((node) => node.remove());
    }

    function sanitizePdfStyles(scope) {
        scope.style.width = '794px';
        scope.style.maxWidth = '794px';
        scope.style.padding = '18px';
        scope.style.background = '#ffffff';
        scope.style.color = '#0f172a';
        scope.style.fontFamily = 'Inter, Arial, sans-serif';
        scope.querySelectorAll('*').forEach((node) => {
            node.style.color = '#0f172a';
            node.style.textShadow = 'none';
            node.style.boxShadow = 'none';
            node.style.filter = 'none';
            node.style.backdropFilter = 'none';
            node.style.webkitBackdropFilter = 'none';
            node.style.borderColor = '#e2e8f0';
        });
        scope.querySelectorAll('.glass-panel, .info-box, .student-intel-card, .marks-kpi, .sd-exam-card, .parent-connect-card, .cw-risk-badge').forEach((node) => {
            node.style.background = '#ffffff';
            node.style.border = '1px solid #e2e8f0';
            node.style.borderRadius = '10px';
        });
        scope.querySelectorAll('.hidden').forEach((node) => node.classList.remove('hidden'));
        scope.querySelectorAll('.tab-content, .sub-tab-content').forEach((node) => {
            node.classList.add('active');
            node.style.display = 'block';
        });
        scope.querySelectorAll('img').forEach((img) => {
            if (!String(img.src || '').startsWith('data:')) {
                img.src = dataSvgPlaceholder();
            }
            img.crossOrigin = 'anonymous';
        });
    }

    function buildPdfExportNode() {
        const exportRoot = document.createElement('div');
        exportRoot.className = 'sd-pdf-export-root';
        exportRoot.dataset.tableTools='off';
        exportRoot.dataset.gridHeaders='off';
        const snapshot = document.getElementById('profile-snapshot');
        const dashboard = document.getElementById('main-dashboard');
        if (snapshot && !snapshot.classList.contains('hidden')) {
            exportRoot.appendChild(snapshot.cloneNode(true));
        }
        exportRoot.appendChild(dashboard.cloneNode(true));
        replaceCanvasWithImages(exportRoot);
        replaceFormControlsForPdf(exportRoot);
        sanitizePdfStyles(exportRoot);
        exportRoot.querySelectorAll('button,.neo-tabs,.sub-tabs,.photo-overlay').forEach(node=>node.remove());
        exportRoot.style.position = 'fixed';
        exportRoot.style.left = '-10000px';
        exportRoot.style.top = '0';
        exportRoot.style.zIndex = '0';
        document.body.appendChild(exportRoot);
        return exportRoot;
    }

    async function exportStudentProfilePdf() {
        const root = document.getElementById('main-dashboard');
        if (!root || root.classList.contains('hidden')) {
            showToast('Load a student profile before exporting PDF.', 'warning');
            return;
        }
        const exporter = window.html2pdf;
        if (typeof exporter !== 'function') {
            showToast('PDF export library is not available right now.', 'error');
            return;
        }
        const filename = `${(currentStudentProfile?.personal?.Stud_Name || 'student_profile').replace(/[^\w.-]+/g, '_')}_Detailed_Profile.pdf`;
        const button = document.getElementById('btn-export-student-profile');
        const originalText = button?.innerHTML || '';
        const exportNode = buildPdfExportNode();
        if (button) {
            button.disabled = true;
            button.innerHTML = '<i class="ph ph-spinner-gap"></i> Preparing PDF...';
        }
        try {
            await exporter().set({
                margin: [8, 8, 8, 8],
                filename,
                image: { type: 'jpeg', quality: 0.96 },
                html2canvas: {
                    scale: 1.5,
                    useCORS: false,
                    allowTaint: true,
                    backgroundColor: '#ffffff',
                    logging: false,
                    scrollX: 0,
                    scrollY: 0,
                },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
                pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
            }).from(exportNode).save();
            showToast('PDF exported successfully.');
        } finally {
            exportNode.remove();
            if (button) {
                button.disabled = false;
                button.innerHTML = originalText;
            }
        }
    }

    function populateDashboard(studId, data) {
        queueMicrotask(()=>document.dispatchEvent(new CustomEvent('student:profile',{detail:{id:studId,data}})));
        studentHealthNotes.clear();
        currentStudentId = studId;
        currentStudentProfile = data;
        renderHealthRecords({});
        document.querySelectorAll('#tab-health input,#tab-health select,#tab-health textarea,#tab-health button').forEach(node=>node.disabled=true);
        const photoUrl = `${PHOTO_BASE}/${encodeURIComponent(studId)}?ts=${new Date().getTime()}`;
        const photo = document.getElementById('stud-photo');
        photo.src = photoUrl;
        photo.onerror = function onPhotoError() {
            this.src = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjY2JkNWUxIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PGNpcmNsZSBjeD0iMTIiIGN5PSI4IiByPSI1Ij48L2NpcmNsZT48cGF0aCBkPSJNMjAgMjFhOCA4IDAgMCAwLTE2IDAiPjwvcGF0aD48L3N2Zz4=';
        };

        const p = data.personal || {};
        setText('snap-name', p.Stud_Name || 'Unknown Student');
        setText('snap-roll', `ID: ${studId} | Admn: ${p.AdmnNo || 'N/A'}`, 'ID: ---');
        setText('snap-course', `${p.Course || ''} - ${p.Section || ''}`.trim(), '---');
        setText('snap-mobile', p.MobileNumber || 'N/A');
        setText('snap-doj', p.Doj || p.DOJ || 'N/A');
        setText('mobile-profile-id', `ID ${studId || '---'}`, 'ID ---');
        setText('mobile-profile-admission', `Adm ${p.AdmnNo || '---'}`, 'Adm ---');
        setText('mobile-profile-category', p.Category || p.Seattype || p.Seat_Type || 'Category ---', 'Category ---');
        const mobileNumber = p.MobileNumber || p.Mobile || p.Res_Phone_Number || '';
        const email = p.EmailId || '';
        const callLink = document.getElementById('mobile-action-call');
        const messageLink = document.getElementById('mobile-action-message');
        const emailLink = document.getElementById('mobile-action-email');
        if (callLink) callLink.href = mobileNumber ? `tel:${mobileNumber}` : '#';
        if (messageLink) messageLink.href = mobileNumber ? `sms:${mobileNumber}` : '#';
        if (emailLink) emailLink.href = email ? `mailto:${email}` : '#';
        renderProfileCompleteness(p);
        updateStudentNavigationButtons();

        setText('info-name-full', [p.Stud_Name, p.SecondName, p.SurName].filter(Boolean).join(' ') || p.Stud_Name);
        setText('info-admn', p.AdmnNo);
        setText('info-pen', p.PEN);
        setText('info-apaar', p.APAAR_Number);
        setText('info-student-aadhar', p.Student_Aadhar_Number);
        setText('info-gender', p.Sex);
        setText('info-dob', p.DOB);
        setText('info-blood', p.BloodGroup);
        for (const kind of ['life', 'health']) {
            const policy = data.insurance?.[kind];
            const details = policy && [policy.company, policy.policy_number && `Policy ${policy.policy_number}`,
                policy.member_id && `Member ID ${policy.member_id}`, policy.valid_until && `Valid until ${policy.valid_until}`];
            setText(`info-insurance-${kind}`, details?.filter(Boolean).join(' · '), 'No policy recorded');
        }
        setText('info-medium', p.Medium);
        setText('info-nat-rel', `${p.Nationality || ''} / ${p.Religion || ''}`.replace(/^ \/ | \/ $/g, ''));
        setText('info-category', `${p.Category || ''} - ${p.SubCategory || ''}`.replace(/^ - | - $/g, ''));
        setText('info-mt', p.Mother_Tongue);
        setText('info-seat', p.Seattype || p.Seat_Type);
        setText('info-hostler', Number(p.Hostler) ? 'Yes' : 'No');
        setText('info-private', Number(p.Pvt) ? 'Yes' : 'No');

        setText('info-father-name', p.Father_Name);
        setText('info-father-aadhar', p.Father_Aadhar_Number);
        setText('info-father-qualification', p.Father_Qualification);
        setText('info-father-occupation', p.Father_Occupation);
        setText('info-mother-name', p.Mother_Name);
        setText('info-mother-aadhar', p.Mother_Aadhar_Number);
        setText('info-mother-qualification', p.Mother_Qualification);
        setText('info-mother-occupation', p.Mother_Occupation);
        setText('info-annual-income', p.Annual_Income ? `Rs. ${p.Annual_Income}` : '');
        setText('info-mobile', p.MobileNumber);
        setText('info-res-phone', p.Res_Phone_Number);
        setText('info-office-phone', p.OfficePhone_Number);
        setText('info-email', p.EmailId);

        setText('info-address', [p.Res_Door_no, p.Res_Street, p.Res_Village, p.Res_Mandal, p.Res_Dist, p.Res_Pin].filter(Boolean).join(', '));
        setText('info-office-address', [p.Office_Door_no, p.Office_Street, p.Office_City, p.Office_Dist].filter(Boolean).join(', '));
        setText('info-emergency-name', p.EmegencyName);
        setText('info-emergency-number', p.EmegencyNameNumber);
        setText('info-emergency-physician', p.EmegencyPhysician);
        setText('info-emergency-physician-number', p.EmegencyPhysicianNum);

        setText('info-doj', p.Doj || p.DOJ);
        setText('info-dol', p.Date_Of_Leaving);
        setText('info-batch', p.Batch);
        setText('info-attended-exam', p.Attended_Exam);
        setText('info-rank', p.Secured_Rank);
        setText('info-prev-institute', p.Prev_Institute_Name);
        setText('info-prev-class', p.Prev_Institute_classStudied);
        setText('info-first-language', p.First_Language);
        setText('info-second-language', p.Second_Language);
        setText('info-idmark1', p.Identification_Marks_1);
        setText('info-idmark2', p.Identification_Marks_2);
        setText('info-pen-apaar', [p.PEN, p.APAAR_Number].filter(Boolean).join(' / '));
        setText('info-rating', p.Rating !== undefined && p.Rating !== null ? String(p.Rating) : '');
        setText('info-remarks', p.Remarks);

        const att = data.attendance || { percentage: 0, total_days: 0, absent_days: 0, present_days: 0 };
        const normalizedMonths = normalizeAttendanceMonths(att);
        const derivedWorkingDays = normalizedMonths.reduce((sum, month) => sum + Number(month.working_days || 0), 0);
        const derivedPresentDays = normalizedMonths.reduce((sum, month) => sum + Number(month.present_days || 0), 0);
        const derivedAbsentDays = normalizedMonths.reduce((sum, month) => sum + Number(month.absent_days || 0), 0);
        const effectiveTotalDays = Number.isFinite(derivedWorkingDays) ? Number(derivedWorkingDays.toFixed(2)) : 0;
        const effectivePresentDays = Number.isFinite(derivedPresentDays) ? Number(derivedPresentDays.toFixed(2)) : 0;
        const effectiveAbsentDays = Number.isFinite(derivedAbsentDays) ? Number(derivedAbsentDays.toFixed(2)) : 0;
        const effectivePercentage = effectiveTotalDays > 0
            ? Number(((effectivePresentDays / effectiveTotalDays) * 100).toFixed(2))
            : Number(att.percentage || 0);
        const resolvedAcademicYear = att.academic_year || currentAcademicYear || '---';
        setText('page-academic-year', resolvedAcademicYear, '---');
        setText('snap-academic-year', `Academic Year: ${resolvedAcademicYear}`, 'Academic Year: ---');
        renderAttendanceVisualChart(normalizedMonths);

        setText('att-total', String(effectiveTotalDays), '0');
        setText('att-absent', String(effectiveAbsentDays), '0');
        setText('att-present', String(effectivePresentDays), '0');
        setText('att-absent-dates', String(att.absent_date_count ?? (att.absent_dates?.length || 0)), '0');
        setText('att-academic-year', `Academic Year: ${resolvedAcademicYear}`, 'Academic Year: ---');
        setText('att-summary-pill', effectiveTotalDays > 0 ? `${effectivePercentage}% ${attendanceTone(effectivePercentage)} | AY ${resolvedAcademicYear}` : `No attendance data | AY ${resolvedAcademicYear}`, 'No attendance data');
        setText('att-summary-year', resolvedAcademicYear, '---');
        setText('att-summary-working', String(effectiveTotalDays), '0');
        setText('att-summary-present', String(effectivePresentDays), '0');
        setText('att-summary-absent', String(effectiveAbsentDays), '0');
        setText('att-summary-entries', String(att.absent_date_count ?? (att.absent_dates?.length || 0)), '0');
        setText('att-summary-periods', String(att.periods_missed_total ?? 0), '0');
        setText('att-summary-percentage', effectiveTotalDays > 0 ? `${effectivePercentage}%` : '—', '—');

        const monthBody = document.querySelector('#attendance-month-table tbody');
        monthBody.innerHTML = '';
        const hasAttendanceMatrix = Array.isArray(att.months) && att.months.length > 0;
        if (hasAttendanceMatrix || normalizedMonths.some((month) => month.working_days || month.present_days || month.absent_days) || effectiveTotalDays > 0) {
            const workingRow = normalizedMonths.map((month) => month.working_days);
            const presentRow = normalizedMonths.map((month) => month.present_days);
            const absentRow = normalizedMonths.map((month) => month.absent_days);

            monthBody.innerHTML = `
                <tr>
                    <td><strong>Working Days</strong></td>
                    ${workingRow.map((value) => `<td>${value}</td>`).join('')}
                    <td><strong>${effectiveTotalDays}</strong></td>
                </tr>
                <tr>
                    <td><strong>Present Days</strong></td>
                    ${presentRow.map((value) => `<td>${value}</td>`).join('')}
                    <td><strong>${effectivePresentDays}</strong></td>
                </tr>
                <tr>
                    <td><strong>Absent Days</strong></td>
                    ${absentRow.map((value) => `<td>${value}</td>`).join('')}
                    <td><strong>${effectiveAbsentDays}</strong></td>
                </tr>
            `;
        } else {
            monthBody.innerHTML = '<tr><td colspan="14" style="text-align:center; color:#94a3b8">No monthly attendance statistics found.</td></tr>';
        }

        const monthGroups = document.getElementById('attendance-month-groups');
        monthGroups.innerHTML = '';
        const absentDatesBody = document.getElementById('attendance-absent-dates-body');
        absentDatesBody.innerHTML = '';
        if (att.absent_dates && att.absent_dates.length > 0) {
            att.absent_dates.forEach((entry) => {
                const periodList = entry.periods && entry.periods.length ? entry.periods.join(', ') : 'Full day / unspecified periods';
                const periodCount = Number(entry.period_count || (entry.periods ? entry.periods.length : 0));
                const isPartial = periodCount > 0;
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td><strong>${entry.date || ''}</strong></td>
                    <td>${entry.month_group || ''}</td>
                    <td class="absence-period-list">${periodList}</td>
                    <td><span class="absence-status-badge ${isPartial ? 'partial' : ''}">${isPartial ? 'Period Marked' : 'Absent'}</span></td>
                `;
                absentDatesBody.appendChild(row);
            });
        } else {
            absentDatesBody.innerHTML = '<tr><td colspan="4" class="empty-cell">No absent dates found for this student.</td></tr>';
        }

        if (att.monthly_groups && att.monthly_groups.length > 0) {
            att.monthly_groups.forEach((group) => {
                const monthCard = document.createElement('div');
                monthCard.className = 'attendance-month-card';
                monthCard.innerHTML = `
                    <div class="attendance-month-head">
                        <h4>${group.month}</h4>
                        <div class="attendance-month-stats">
                            <span>${group.absent_dates} absent dates</span>
                            <span>${group.periods_missed} periods missed</span>
                        </div>
                    </div>
                    <div class="absence-row-list">
                        ${(group.dates || []).map((entry) => `
                            <div class="absence-item">
                                <div class="absence-date">${entry.date}</div>
                                <div class="absence-periods">${entry.periods && entry.periods.length ? entry.periods.join(', ') : 'Full day / unspecified periods'}</div>
                            </div>
                        `).join('')}
                    </div>
                `;
                monthGroups.appendChild(monthCard);
            });
        } else {
            monthGroups.innerHTML = '<div class="empty-preview" style="height:auto;"><i class="ph ph-smiley"></i><p>No absence records found for this student in the available attendance history.</p></div>';
        }

        const acadBody = document.querySelector('#academic-table tbody');
        acadBody.innerHTML = '';
        if (data.data_status?.academic !== 'unavailable' && data.academic && data.academic.length > 0) {
            data.academic.forEach(ac => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><b>${escapeHtml(ac.Qualify_Exam ?? '')}</b></td>
                    <td>${escapeHtml(ac.Year_Of_Passing ?? '')}</td>
                    <td>${escapeHtml(ac.Board_Institute ?? '')}</td>
                    <td>${escapeHtml(ac.Class_Division ?? '')}</td>
                    <td><b>${escapeHtml(ac.Percentage ?? '')}%</b></td>
                `;
                acadBody.appendChild(tr);
            });
        } else {
            acadBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#94a3b8">${data.data_status?.academic === 'unavailable' ? 'Academic records could not be loaded.' : 'No previous academic records found.'}</td></tr>`;
        }

        const course = p.Course || document.getElementById('sel-course').value;
        const section = p.Section || document.getElementById('sel-section').value;
        sdMarksEngine.loadAllExams(course, section, studId);

        const fin = data.fees_summary || {};
        const feeState = profileAvailability(data);
        setText('fin-expected', feeState.feesKnown ? formatCurrency(fin.total_expected) : '—', '—');
        setText('fin-paid', feeState.feesKnown ? formatCurrency(fin.total_paid) : '—', '—');
        setText('fin-balance', feeState.feesKnown ? formatCurrency(Math.max(0, fin.balance || 0)) : '—', '—');
        setText('fin-concession', fin.total_concession > 0 ? `* Includes ${formatCurrency(fin.total_concession)} concession` : '', '');

        const pendingFeeBody = document.querySelector('#pending-fee-table tbody');
        pendingFeeBody.innerHTML = '';
        const pendingFeeRows = groupFeePending(data.fee_structures || [], data.fee_transactions || [], data.fee_concessions || []);
        if (feeState.feesLoaded && pendingFeeRows.length > 0) {
            pendingFeeRows.forEach((item) => {
                const tr = document.createElement('tr');
                const pendingClass = item.pending > 0 ? 'color:#dc2626; font-weight:700;' : 'color:#16a34a; font-weight:700;';
                tr.innerHTML = `
                    <td><b>${escapeHtml(item.feeType)}</b></td>
                    <td>${formatCurrency(item.expected)}</td>
                    <td>${formatCurrency(item.paid)}</td>
                    <td style="${pendingClass}">${formatCurrency(item.pending)}</td>
                `;
                pendingFeeBody.appendChild(tr);
            });
        } else {
            pendingFeeBody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8">${feeState.feesLoaded ? 'No fee records for this academic year.' : 'Fee data could not be loaded. Retry the profile.'}</td></tr>`;
        }

        const transBody = document.querySelector('#transactions-table tbody');
        transBody.innerHTML = '';
        if (data.fee_transactions && data.fee_transactions.length > 0) {
            data.fee_transactions.forEach(t => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${escapeHtml(t.On_Date || '')}</td>
                    <td><b>${escapeHtml(t.Fee_Reciept_No || '')}</b></td>
                    <td>${escapeHtml(t.Type || t.Details || 'Fee')}</td>
                    <td>${escapeHtml(t.PaidBy || '')}</td>
                    <td style="color:#16a34a; font-weight:bold;">${formatCurrency(t.Amount_Paid)}</td>
                `;
                transBody.appendChild(tr);
            });
        } else {
            transBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#94a3b8">${feeState.feesLoaded ? 'No transactions for this academic year.' : 'Transaction history could not be loaded.'}</td></tr>`;
        }

        const discBody = document.querySelector('#complaints-table tbody');
        discBody.innerHTML = '';
        if (data.data_status?.complaints !== 'unavailable' && data.complaints && data.complaints.length > 0) {
            data.complaints.forEach(c => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${escapeHtml(c.Date || c.On_Date || '')}</td>
                    <td>${escapeHtml(c.Complaint || c.Details || '')}</td>
                    <td>${escapeHtml(c.Action || c.Taken_Action || '')}</td>
                    <td>${escapeHtml(c.Reported_By || c.ComplaintFrom || '')}</td>
                `;
                discBody.appendChild(tr);
            });
        } else {
            discBody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8">${data.data_status?.complaints === 'unavailable' ? 'Discipline records could not be loaded.' : 'No discipline records found.'}</td></tr>`;
        }

        renderStudentIntelligence(data, sdMarksEngine.selectedReports || []);
    }

    (async () => {
        await initFilters();

        const params = new URLSearchParams(window.location.search);
        if(params.get('tab')==='health')document.querySelector('[data-tab="tab-health"]')?.click();
        const pCourse = params.get('course');
        const pSection = params.get('section');
        const pStudId = params.get('stud_id') || params.get('id');

        if (pCourse && pSection && pStudId) {
            selCourse.value = pCourse;
            selCourse.dispatchEvent(new Event('change'));
            selSection.value = pSection;
            selSection.disabled = false;
            try {
                const data = await apiClient.get(`/studentDetailedView/students?course=${encodeURIComponent(pCourse)}&section=${encodeURIComponent(pSection)}`);
                if (data.status === 'success') {
                    populateStudentSelect(data.data || [], pStudId);
                    await loadStudentProfile(pStudId);
                }
            } catch (error) {
                console.error(error);
            }
        } else if (pStudId) {
            try {
                const data = await apiClient.get(profileEndpoint(pStudId));
                if (data.status === 'success') {
                    const personal = data.data?.personal || {};
                    const course = personal.Course || '';
                    const section = personal.Section || '';

                    if (course) {
                        selCourse.value = course;
                        const sectionOptions = sectionsMap[course] || [];
                        selSection.innerHTML = '<option value="">Select Section...</option>';
                        sectionOptions.forEach((s) => {
                            const opt = document.createElement('option');
                            opt.value = s;
                            opt.textContent = s;
                            selSection.appendChild(opt);
                        });
                        selSection.disabled = false;
                    }

                    if (section) {
                        selSection.value = section;
                    }

                    if (course && section) {
                        try {
                            const list = await apiClient.get(`/studentDetailedView/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
                            if (list.status === 'success') {
                                populateStudentSelect(list.data || [], pStudId);
                            }
                        } catch (listError) {
                            console.error('Unable to load section list for navigation:', listError);
                        }
                    }
                    if (!currentSectionStudents.length) {
                        populateStudentSelect([buildStudentRowFromProfile(pStudId, data.data)], pStudId);
                    }
                    await loadStudentProfile(pStudId,{profile:data.data});
                }
            } catch (error) {
                console.error(error);
            }
        }
    })();
});
