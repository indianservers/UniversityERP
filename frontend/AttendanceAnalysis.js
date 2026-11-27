import {studentTotals} from './attendance-analysis-domain.mjs';
import { getCurrentAcademicYearCached, setCurrentAcademicYearField, apiClient, initThemeSwitcher, showToast } from './common/common.js';

export const attendanceAnalysis = {
    state: {
        sectionsMap: {},
        attendanceMode: 'period_wise',
        academicYear: '',
        academicYears: [],
        startMonth: 6,
        academicStartYear: new Date().getFullYear(),
        analysisMode: 'period_wise',
        months: [],
        expandedRows: {},
        currentStudentRows: [],
        rawStudentRows: [],
        rawDailyRows: [],
        rawSummaryRows: [],
        filters: {
            summary: '',
            daily: '',
            student: '',
            studentBand: '',
            studentClass: '',
            studentSection: '',
            detail: '',
        },
        sorts: {
            summary: { key: 'Course', dir: 'asc' },
            daily: { key: 'On_Date', dir: 'asc' },
            student: { key: 'Stud_Name', dir: 'asc' },
            detail: { key: 'date', dir: 'asc' },
        },
    },

    async init() {
        await this.loadMeta();
        this.bindEvents();
        await this.loadAnalysis();
    },

    bindEvents() {
        document.getElementById('analysis-course').addEventListener('change', () => this.populateSections());
        document.getElementById('analysis-academic-year').addEventListener('change', () => {
            this.state.academicYear = document.getElementById('analysis-academic-year').value;
            this.updateAcademicStartYearLabel();
        });
        document.getElementById('analysis-start-month').addEventListener('change', () => {
            this.state.startMonth = Number(document.getElementById('analysis-start-month').value || 6);
            this.updateAcademicStartYearLabel();
        });
        document.querySelectorAll('[data-analysis-mode]').forEach((button) => {
            button.addEventListener('click', () => {
                this.state.analysisMode = button.dataset.analysisMode === 'month_wise' ? 'month_wise' : 'period_wise';
                this.state.expandedRows = {};
                document.querySelectorAll('[data-analysis-mode]').forEach((tab) => tab.classList.toggle('active', tab === button));
                this.loadAnalysis();
            });
        });

        document.getElementById('export-main-grid-btn').addEventListener('click', () => this.exportMainGrid());
        document.getElementById('export-detail-grid-btn').addEventListener('click', () => this.exportDetailGrid());
        document.getElementById('summary-grid-filter')?.addEventListener('input', (event) => {
            this.state.filters.summary = event.target.value;
            this.renderSummary(this.state.rawSummaryRows);
        });
        document.getElementById('summary-grid-sort')?.addEventListener('change', (event) => {
            const [key, dir] = String(event.target.value || 'Course:asc').split(':');
            this.state.sorts.summary = { key, dir: dir === 'desc' ? 'desc' : 'asc' };
            this.renderSummary(this.state.rawSummaryRows);
        });
        document.getElementById('daily-grid-filter')?.addEventListener('input', (event) => {
            this.state.filters.daily = event.target.value;
            this.renderDaily(this.state.rawDailyRows);
        });
        document.getElementById('student-grid-filter')?.addEventListener('input', (event) => {
            this.state.filters.student = event.target.value;
            this.studentPage = 0;
            this.renderStudents(this.state.rawStudentRows);
        });
        document.getElementById('student-band-filter')?.addEventListener('change', (event) => {
            this.state.filters.studentBand = event.target.value;
            this.renderStudents(this.state.rawStudentRows);
        });
        for (const [id, key] of [['student-class-filter','studentClass'], ['student-section-filter','studentSection']]) {
            document.getElementById(id)?.addEventListener('change', event => {
                this.state.filters[key] = event.target.value;
                if (key === 'studentClass') this.state.filters.studentSection = '';
                this.studentPage = 0;
                this.renderStudents(this.state.rawStudentRows);
            });
        }
        document.getElementById('student-clear-filters')?.addEventListener('click', () => {
            for (const key of ['studentClass','studentSection','student','studentBand','detail']) this.state.filters[key] = '';
            for (const id of ['student-grid-filter','student-band-filter','detail-grid-filter']) document.getElementById(id).value = '';
            this.studentMetricFilter = null;
            this.studentPage = 0;
            this.renderStudents(this.state.rawStudentRows);
        });
        document.getElementById('student-grid-density')?.addEventListener('change', event => {
            document.getElementById('student-table').classList.toggle('aa-comfortable', event.target.value === 'comfortable');
        });
        document.getElementById('detail-grid-filter')?.addEventListener('input', (event) => {
            this.state.filters.detail = event.target.value;
            this.renderStudents(this.state.rawStudentRows);
        });
    },

    async loadMeta() {
        const result = await apiClient.get('/student-attendance/meta');
        this.state.sectionsMap = result.sections || {};
        this.state.academicYear = await getCurrentAcademicYearCached();
        this.state.academicYears = result.academic_years || [];

        const courseSelect = document.getElementById('analysis-course');
        courseSelect.innerHTML = '<option value="">All Classes</option>';
        (result.courses || []).forEach((course) => {
            const option = document.createElement('option');
            option.value = course;
            option.textContent = course;
            courseSelect.appendChild(option);
        });

        const academicYearSelect = document.getElementById('analysis-academic-year');
        setCurrentAcademicYearField(academicYearSelect, this.state.academicYear);
        document.getElementById('analysis-start-month').value = String(this.state.startMonth || 6);
        this.updateAcademicStartYearLabel();
        this.populateSections();
    },

    parseAcademicYearStartYear(academicYear) {
        const match = String(academicYear || '').match(/\b(20\d{2}|19\d{2})\b/);
        return match ? Number(match[1]) : new Date().getFullYear();
    },

    updateAcademicStartYearLabel() {
        const academicYear = document.getElementById('analysis-academic-year').value || this.state.academicYear;
        this.state.academicStartYear = this.parseAcademicYearStartYear(academicYear);
        const field = document.getElementById('analysis-start-year-label');
        if (field) field.value = String(this.state.academicStartYear || '');
    },

    populateSections() {
        const course = document.getElementById('analysis-course').value;
        const sectionSelect = document.getElementById('analysis-section');
        sectionSelect.innerHTML = '<option value="">All Sections</option>';
        (this.state.sectionsMap[course] || []).forEach((section) => {
            const option = document.createElement('option');
            option.value = section;
            option.textContent = section;
            sectionSelect.appendChild(option);
        });
    },

    async loadAnalysis() {
        const params = new URLSearchParams();
        const course = document.getElementById('analysis-course').value;
        const section = document.getElementById('analysis-section').value;
        const academicYear = document.getElementById('analysis-academic-year').value;
        const startMonth = document.getElementById('analysis-start-month').value || '6';

        if (!academicYear) {
            showToast('Academic year is required for attendance analysis.', 'error');
            return;
        }
        if (course) params.set('course', course);
        if (section) params.set('section', section);
        params.set('academic_year', academicYear);
        params.set('start_month', startMonth);
        params.set('analysis_mode', this.state.analysisMode);

        const endpoint = `/student-attendance/analysis/summary${params.toString() ? `?${params.toString()}` : ''}`;
        const requestId = this.requestId = (this.requestId || 0) + 1;
        const result = await apiClient.get(endpoint);
        if (requestId !== this.requestId) return;
        this.result = result;
        this.state.attendanceMode = result.attendance_mode || this.state.analysisMode;
        this.state.analysisMode = this.state.attendanceMode;
        this.state.academicYear = result.academic_year || academicYear;
        this.state.months = result.months || [];
        this.updateAcademicStartYearLabel();
        this.state.rawSummaryRows = result.summary || [];
        this.state.rawDailyRows = result.daily_rows || [];
        this.state.rawStudentRows = result.student_rows || [];
        this.renderSummary(this.state.rawSummaryRows);
        this.renderDaily(this.state.rawDailyRows);
        this.renderOverallStats(result.student_rows || [], result.summary || []);
        this.renderStudents(this.state.rawStudentRows);
        this.onLoaded?.(result);
    },

    calculateStudentStats(row) {
        return studentTotals(row, this.state.attendanceMode);
    },

    renderOverallStats(rows, summaryRows = []) {
        const wrap = document.getElementById('overall-stats');
        if (!wrap) return;
        const classCount = summaryRows.length;
        const studentCount = (rows || []).length;
        const workingValues = (rows || []).map((row) => this.calculateStudentStats(row).daysWorking).filter((value) => value > 0);
        const maxWorkingDays = workingValues.length ? Math.max(...workingValues) : 0;
        const marks = (rows || []).reduce((sum, row) => sum + this.calculateStudentStats(row).marks, 0);
        wrap.innerHTML = `
            <div class="stat-card"><span>Sections</span><strong>${this.formatNumber(classCount)}</strong></div>
            <div class="stat-card"><span>Students Listed</span><strong>${this.formatNumber(studentCount)}</strong></div>
            <div class="stat-card"><span>Working Days</span><strong>${this.formatNumber(maxWorkingDays)}</strong></div>
            ${this.state.attendanceMode === 'period_wise' ? `<div class="stat-card"><span>Absent Period Marks</span><strong>${this.formatNumber(marks)}</strong></div>` : ''}
        `;
    },

    renderSummary(rows) {
        const wrap = document.getElementById('summary-grid');
        const viewRows = this.sortRows(
            this.filterRows(rows, this.state.filters.summary, (row) => [
                row.Course,
                row.Section,
                row.working_days,
                row.total_hours,
                row.total_absent_marks,
            ]),
            this.state.sorts.summary,
            (row, key) => this.getSummarySortValue(row, key)
        );
        if (!viewRows.length) {
            wrap.innerHTML = '<div class="empty" style="grid-column:1 / -1;">No classwise attendance summary found for the selected filters.</div>';
            return;
        }

        wrap.innerHTML = viewRows.map((row) => `
            <div class="summary-card">
                <h3>${this.escapeHtml(row.Course || '')} - ${this.escapeHtml(row.Section || '')}</h3>
                <p><strong>Working Days:</strong> ${row.working_days || 0}</p>
                ${this.state.attendanceMode === 'month_wise'
                    ? '<p><strong>Source:</strong> Monthly attendance table</p>'
                    : `<p><strong>Total Working Hours:</strong> ${row.total_hours || 0}</p><p><strong>Total Absent Marks:</strong> ${row.total_absent_marks || 0}</p>`}
            </div>
        `).join('');
    },

    renderDaily(rows) {
        const head = document.querySelector('#daily-table thead');
        const tbody = document.querySelector('#daily-table tbody');
        const viewRows = this.sortRows(
            this.filterRows(rows, this.state.filters.daily, (row) => [
                row.On_Date,
                row.Course,
                row.Section,
                row.Hours,
                row.absent_students,
                row.absent_period_marks,
            ]),
            this.state.sorts.daily,
            (row, key) => this.getDailySortValue(row, key)
        );
        this.state.currentDailyRows = this.state.attendanceMode === 'month_wise' ? [] : viewRows;
        head.innerHTML = this.state.attendanceMode === 'month_wise'
            ? '<tr><th colspan="10">Daily register not used for Monthly attendance</th></tr>'
            : `<tr>
                ${this.renderSortTh('daily', 'On_Date', 'Date')}
                ${this.renderSortTh('daily', 'Course', 'Class')}
                ${this.renderSortTh('daily', 'Section', 'Section')}
                ${this.renderSortTh('daily', 'students', 'Students')}
                ${this.renderSortTh('daily', 'Hours', 'Working Sessions')}
                ${this.renderSortTh('daily', 'eligible_periods', 'Eligible Periods')}
                ${this.renderSortTh('daily', 'present_period_marks', 'Present Period Marks')}
                ${this.renderSortTh('daily', 'absent_students', 'Absent Students')}
                ${this.renderSortTh('daily', 'absent_period_marks', 'Absent Period Marks')}
                ${this.renderSortTh('daily', 'attendance_percent', 'Attendance %')}
            </tr>`;
        head.querySelectorAll('.sort-btn').forEach((button) => {
            button.addEventListener('click', () => {
                this.toggleSort('daily', button.dataset.sortKey);
                this.renderDaily(this.state.rawDailyRows);
            });
        });
        if (!viewRows.length) {
            const message = this.state.attendanceMode === 'month_wise'
                ? 'Daily register is hidden because Attendance Entry Type is Monthly.'
                : 'No daily attendance rows found.';
            tbody.innerHTML = `<tr><td colspan="10" class="empty">${message}</td></tr>`;
            return;
        }

        const dailyPageRows = this.gridDailyPage ? this.gridDailyPage(viewRows) : viewRows;
        tbody.innerHTML = dailyPageRows.map((row) => `
            <tr>
                <td>${this.escapeHtml(row.On_Date || '')}</td>
                <td>${this.escapeHtml(row.Course || '')}</td>
                <td>${this.escapeHtml(row.Section || '')}</td>
                <td>${row.students || 0}</td>
                <td>${row.Hours || 0}</td>
                <td>${Number(row.students || 0)*Number(row.Hours || 0)}</td>
                <td>${row.present_period_marks ?? Math.max(0,Number(row.students || 0)*Number(row.Hours || 0)-Number(row.absent_period_marks || 0))}</td>
                <td>${row.absent_students || 0}</td>
                <td>${row.absent_period_marks || 0}</td>
                <td>${row.students && row.Hours ? this.formatNumber((Number(row.students)*Number(row.Hours)-Number(row.absent_period_marks || 0))/(Number(row.students)*Number(row.Hours))*100)+'%' : '—'}</td>
            </tr>
        `).join('');
    },

    populateStudentFilters(rows) {
        const populate = (id, values, key, label) => {
            const select = document.getElementById(id);
            if (!select) return;
            const options = [...new Set(values.filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b), undefined, {numeric:true}));
            if (!options.includes(this.state.filters[key])) this.state.filters[key] = '';
            select.innerHTML = `<option value="">${label}</option>` + options.map(value=>`<option value="${this.escapeHtml(value)}">${this.escapeHtml(value)}</option>`).join('');
            select.value = this.state.filters[key];
        };
        populate('student-class-filter', (rows || []).map(row=>row.Course), 'studentClass', 'All classes');
        populate('student-section-filter', (rows || []).filter(row=>!this.state.filters.studentClass || row.Course === this.state.filters.studentClass).map(row=>row.Section), 'studentSection', 'All sections');
    },

    renderStudents(rows) {
        const head = document.querySelector('#student-table thead');
        const tbody = document.querySelector('#student-table tbody');
        const months = this.state.months || [];
        this.populateStudentFilters(rows);
        const viewRows = this.sortRows(
            this.filterRows(rows, this.state.filters.student, (row) => {
                const stats = this.calculateStudentStats(row);
                return [
                    row.Stud_Id,
                    row.Stud_Name,
                    row.Course,
                    row.Section,
                    stats.present,
                    stats.working,
                    stats.absent,
                    stats.percent,
                    this.sumMonthValue(row.months || {}, 'absent'),
                    row.absent_period_marks,
                ];
            }).filter(row => (!this.state.filters.studentClass || row.Course === this.state.filters.studentClass) && (!this.state.filters.studentSection || row.Section === this.state.filters.studentSection)).filter(row => !this.studentMetricFilter || this.studentMetricFilter(row)).filter((row) => {
                const band = this.getAttendanceBand(this.calculateStudentStats(row).percent, this.calculateStudentStats(row).working);
                return !this.state.filters.studentBand || band === this.state.filters.studentBand;
            }),
            this.state.sorts.student,
            (row, key) => this.getStudentSortValue(row, key)
        );
        this.state.currentStudentRows = viewRows || [];
        const feedback = document.getElementById('student-grid-feedback');
        if (feedback) feedback.innerHTML = `<strong>${viewRows.length.toLocaleString()} students</strong><span>of ${(rows || []).length.toLocaleString()} in the current analysis</span><span class="aa-filter-scope">${this.escapeHtml(this.state.filters.studentClass || 'All classes')} · ${this.escapeHtml(this.state.filters.studentSection || 'All sections')}</span>`;
        head.innerHTML = `
            <tr>
                <th></th>
                ${this.renderSortTh('student', 'Stud_Id', 'Student ID')}
                ${this.renderSortTh('student', 'Stud_Name', 'Name')}
                ${this.renderSortTh('student', 'Course', 'Class')}
                ${this.renderSortTh('student', 'Section', 'Section')}
                ${this.renderSortTh('student', 'present', 'Present')}
                ${this.renderSortTh('student', 'working', 'Working')}
                ${this.renderSortTh('student', 'absent', 'Absent')}
                ${this.renderSortTh('student', 'percent', '%')}
                ${months.map((month) => this.renderSortTh('student', `month:${month.key}`, month.label || month.key || month.column)).join('')}
                ${this.renderSortTh('student', 'total_absent', 'Total Absent')}
            </tr>
        `;
        head.querySelectorAll('.sort-btn').forEach((button) => {
            button.addEventListener('click', () => {
                this.toggleSort('student', button.dataset.sortKey);
                this.renderStudents(this.state.rawStudentRows);
            });
        });
        if (!viewRows.length) {
            const message = this.state.attendanceMode === 'month_wise'
                ? 'No monthly student attendance rows found.'
                : 'No students match these filters. Try another class or section, or reset the grid filters.';
            document.getElementById('student-year-pager')?.remove();
            tbody.innerHTML = `<tr><td colspan="${10 + months.length}" class="empty">${message}</td></tr>`;
            return;
        }

        const pageSize = this.gridPageSize || 50;
        this.studentPage = Math.min(this.studentPage || 0, Math.max(0, Math.ceil(viewRows.length / pageSize) - 1));
        const pageRows = viewRows.slice(this.studentPage * pageSize, (this.studentPage + 1) * pageSize);
        tbody.innerHTML = pageRows.map((row) => this.renderStudentRow(row, months)).join('');
        let pager = document.getElementById('student-year-pager');
        if (!pager) { pager = document.createElement('div'); pager.id = 'student-year-pager'; pager.className = 'aa-pager'; document.getElementById('student-table').closest('.table-wrap').after(pager); }
        pager.innerHTML = `<button id="student-year-prev" ${this.studentPage ? '' : 'disabled'}>← Previous</button><span>${this.studentPage * pageSize + 1}–${Math.min(viewRows.length, (this.studentPage + 1) * pageSize)} of ${viewRows.length}</span><button id="student-year-next" ${(this.studentPage + 1) * pageSize >= viewRows.length ? 'disabled' : ''}>Next →</button>`;
        document.getElementById('student-year-prev').onclick = () => { this.studentPage--; this.renderStudents(this.state.rawStudentRows); };
        document.getElementById('student-year-next').onclick = () => { this.studentPage++; this.renderStudents(this.state.rawStudentRows); };
        this.onStudentsRendered?.();
        tbody.querySelectorAll('.expand-btn').forEach((button) => {
            button.addEventListener('click', () => {
                const key = button.dataset.rowKey;
                this.state.expandedRows[key] = !this.state.expandedRows[key];
                this.renderStudents(this.state.rawStudentRows);
            });
        });
        tbody.querySelectorAll('.detail-sort-btn').forEach((button) => {
            button.addEventListener('click', () => {
                this.toggleSort('detail', button.dataset.sortKey);
                this.renderStudents(this.state.rawStudentRows);
            });
        });
    },

    renderStudentRow(row, months) {
        const rowKey = `${row.Stud_Id || ''}-${row.Course || ''}-${row.Section || ''}`;
        const details = row.absence_details || [];
        const expanded = !!this.state.expandedRows[rowKey];
        const stats = this.calculateStudentStats(row);
        const band = this.getAttendanceBand(stats.percent, stats.working);
        const totalAbsent = stats.absent;
        const mainRow = `
            <tr class="${this.escapeHtml(`attendance-${band}`)}">
                <td><button class="expand-btn" type="button" aria-label="${expanded ? 'Collapse' : 'Expand'} absence history for ${this.escapeHtml(row.Stud_Name || row.Stud_Id)}" aria-expanded="${expanded}" data-row-key="${this.escapeHtml(rowKey)}" ${details.length ? '' : 'disabled'}>${expanded ? '−' : '+'}</button></td>
                <td title="${this.escapeHtml(row.Stud_Id || '')}">${this.escapeHtml(row.Stud_Id || '')}</td>
                <td title="${this.escapeHtml(row.Stud_Name || '')}">${this.escapeHtml(row.Stud_Name || '')}</td>
                <td>${this.escapeHtml(row.Course || '')}</td>
                <td>${this.escapeHtml(row.Section || '')}</td>
                <td>${this.formatNumber(stats.present)}</td>
                <td>${this.formatNumber(stats.working)}</td>
                <td>${this.formatNumber(stats.absent)}</td>
                <td><span class="percent-pill ${this.escapeHtml(band)}">${stats.working ? `${this.formatNumber(stats.percent)}%` : '—'}</span></td>
                ${months.map((month) => this.renderMonthCell((row.months || {})[month.key], this.state.attendanceMode)).join('')}
                <td>${this.escapeHtml(totalAbsent)}</td>
            </tr>
        `;
        if (!expanded) return mainRow;
        return `${mainRow}
            <tr class="detail-row">
                <td colspan="${10 + months.length}">
                    <div class="detail-box">
                        ${this.renderAbsenceDetails(details)}
                    </div>
                </td>
            </tr>
        `;
    },

    renderMonthCell(value = {}, mode) {
        const stats=studentTotals({months:{cell:value}},mode);
        const {present,working,absent}=stats;
        if (mode==='month_wise' && value.recorded === false) return '<td class="month-cell" tabindex="0" role="button" title="Attendance not marked"><strong aria-label="Not marked">—</strong></td>';
        if (!working) return '<td class="month-cell" tabindex="0" role="button" title="No eligible working record"><strong aria-label="No eligible working record">—</strong></td>';
        const bottom = mode === 'month_wise'
            ? `Absent ${absent}`
            : `Absent ${absent}`;
        return `
            <td class="month-cell" tabindex="0" role="button" title="${mode === 'period_wise' ? `Period marks: ${present} present / ${working} configured; ${absent} absent. Day equivalents: ${value.present || 0} present / ${value.working || 0} working.` : 'View saved monthly details'}">
                <strong>${present} / ${working}</strong>
                <span>${this.escapeHtml(bottom)}</span>
            </td>
        `;
    },

    renderAbsenceDetails(details) {
        const viewDetails = this.sortRows(
            this.filterRows(details, this.state.filters.detail, (item) => [
                item.date,
                item.label,
                this.formatAbsentDates(item),
                item.absent_days,
                item.absent_period_marks,
                item.source,
            ]),
            this.state.sorts.detail,
            (item, key) => this.getDetailSortValue(item, key)
        );
        if (!viewDetails.length) return '<div class="empty">No absence details for this student.</div>';
        return `
            <table class="detail-table">
                <thead>
                    <tr>
                        ${this.renderSortTh('detail', 'date', 'Date / Month', 'detail-sort-btn')}
                        ${this.renderSortTh('detail', 'absent_dates', 'Absent Dates', 'detail-sort-btn')}
                        ${this.renderSortTh('detail', 'absent_days', 'Absent Days', 'detail-sort-btn')}
                        ${this.renderSortTh('detail', 'absent_period_marks', 'Absent Period Marks', 'detail-sort-btn')}
                        ${this.renderSortTh('detail', 'source', 'Source', 'detail-sort-btn')}
                    </tr>
                </thead>
                <tbody>
                    ${viewDetails.map((item) => `
                        <tr>
                            <td>${this.escapeHtml(item.date || item.label || '')}</td>
                            <td>${this.escapeHtml(this.formatAbsentDates(item))}</td>
                            <td>${this.escapeHtml(item.absent_days || 0)}</td>
                            <td>${this.escapeHtml(item.absent_period_marks || '-')}</td>
                            <td>${this.escapeHtml(item.source || '')}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    },

    formatAbsentDates(item) {
        const dates = (item.absent_dates || []).filter(Boolean);
        if (dates.length) return dates.join(', ');
        if (item.source === 'Monthly entry') return 'Not stored in monthly entry';
        return item.date || item.label || '-';
    },

    sumMonthValue(months, field) {
        return Object.values(months || {}).reduce((sum, item) => sum + Number(item?.[field] || 0), 0);
    },

    getAttendanceBand(percent, working) {
        if (!working) return 'none';
        if (percent >= 90) return 'high';
        if (percent >= 75) return 'medium';
        return 'low';
    },

    renderSortTh(grid, key, label, buttonClass = 'sort-btn') {
        const sort = this.state.sorts[grid] || {};
        const activeClass = sort.key === key ? sort.dir : '';
        return `<th><button class="${buttonClass} sort-btn ${this.escapeHtml(activeClass)}" type="button" data-sort-key="${this.escapeHtml(key)}">${this.escapeHtml(label)}</button></th>`;
    },

    toggleSort(grid, key) {
        const current = this.state.sorts[grid] || {};
        this.state.sorts[grid] = {
            key,
            dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc',
        };
    },

    filterRows(rows, query, fieldsFactory) {
        const normalized = String(query || '').trim().toLowerCase();
        if (!normalized) return [...(rows || [])];
        return (rows || []).filter((row) => fieldsFactory(row)
            .some((value) => String(value ?? '').toLowerCase().includes(normalized)));
    },

    sortRows(rows, sort, valueFactory) {
        const key = sort?.key;
        if (!key) return [...(rows || [])];
        const dir = sort?.dir === 'desc' ? -1 : 1;
        return [...(rows || [])].sort((a, b) => this.compareValues(valueFactory(a, key), valueFactory(b, key)) * dir);
    },

    compareValues(a, b) {
        const aNumber = Number(a);
        const bNumber = Number(b);
        if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && String(a ?? '').trim() !== '' && String(b ?? '').trim() !== '') {
            return aNumber - bNumber;
        }
        return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
    },

    getSummarySortValue(row, key) {
        if (key === 'working_days' || key === 'total_hours' || key === 'total_absent_marks') return Number(row[key] || 0);
        if (key === 'Course') return `${row.Course || ''} ${row.Section || ''}`;
        return row[key] || '';
    },

    getDailySortValue(row, key) {
        if(key==='eligible_periods')return Number(row.students||0)*Number(row.Hours||0);
        if (['Hours', 'students', 'present_period_marks', 'attendance_percent', 'absent_students', 'absent_period_marks'].includes(key)) return Number(row[key] || 0);
        return row[key] || '';
    },

    getStudentSortValue(row, key) {
        const stats = this.calculateStudentStats(row);
        if (key === 'present') return stats.present;
        if (key === 'working') return stats.working;
        if (key === 'absent') return stats.absent;
        if (key === 'percent') return stats.percent;
        if (key === 'total_absent') {
            return this.state.attendanceMode === 'month_wise'
                ? this.sumMonthValue(row.months || {}, 'absent')
                : stats.marks;
        }
        if (key.startsWith('month:')) {
            const monthKey = key.slice(6);
            const month = (row.months || {})[monthKey] || {};
            return this.calculateStudentStats({months:{cell:month}}).percent ?? -1;
        }
        return row[key] || '';
    },

    getDetailSortValue(item, key) {
        if (key === 'absent_dates') return this.formatAbsentDates(item);
        if (key === 'absent_days' || key === 'absent_period_marks') return Number(item[key] || 0);
        if (key === 'date') return item.date || item.label || '';
        return item[key] || '';
    },

    getExportContextName() {
        const academicYear = document.getElementById('analysis-academic-year')?.value || this.state.academicYear || 'academic-year';
        const mode = this.state.attendanceMode === 'month_wise' ? 'monthly' : 'period-wise';
        return `${mode}_${academicYear}`.replaceAll(/[^\w-]+/g, '_');
    },

    exportMainGrid() {
        const XLSX = window.XLSX;
        if (!XLSX) {
            showToast('Excel export library not loaded.', 'error');
            return;
        }
        const rows = this.state.currentStudentRows || [];
        if (!rows.length) {
            showToast('No student grid rows available to export.', 'warning');
            return;
        }
        const months = this.state.months || [];
        const exportRows = rows.map((row) => {
            const item = {
                'Student ID': row.Stud_Id || '',
                Name: row.Stud_Name || '',
                Class: row.Course || '',
                Section: row.Section || '',
            };
            months.forEach((month) => {
                const value = (row.months || {})[month.key] || {};
                const label = month.label || month.key || month.column;
                const monthlyStats=this.calculateStudentStats({months:{cell:value}});
                item[`${label} Present`] = value.recorded === false && this.state.attendanceMode==='month_wise' ? 'Not marked' : monthlyStats.present;
                item[`${label} Working`] = monthlyStats.working;
            item[`${label} Absent`] = value.recorded === false && this.state.attendanceMode==='month_wise' ? 'Unknown' : monthlyStats.absent;
                if (this.state.attendanceMode !== 'month_wise') {
                    item[`${label} Absent Period Marks`] = monthlyStats.marks;
                    item[`${label} Working Days`] = monthlyStats.daysWorking;
                    item[`${label} Present Day Equivalents`] = monthlyStats.daysPresent;
                    item[`${label} Absent Day Equivalents`] = monthlyStats.daysAbsent;
                }
            });
            const stats = this.calculateStudentStats(row);
            item['Total Present'] = this.formatNumber(stats.present);
            item['Total Working'] = this.formatNumber(stats.working);
            item[this.state.attendanceMode==='period_wise'?'Total Absent Period Marks':'Total Absent Days'] = this.formatNumber(stats.absent);
            item['Count Units'] = this.state.attendanceMode==='period_wise'?'student-periods':'student-days';
            item['Attendance %'] = stats.percent==null ? 'No eligible attendance' : this.formatNumber(stats.percent);
            item['Total Absent'] = this.state.attendanceMode === 'month_wise'
                ? this.sumMonthValue(row.months || {}, 'absent')
                : stats.marks;
            return item;
        });
        this.writeWorkbook(exportRows, `attendance_main_grid_${this.getExportContextName()}.xlsx`, 'Main Grid');
    },

    exportDetailGrid() {
        const XLSX = window.XLSX;
        if (!XLSX) {
            showToast('Excel export library not loaded.', 'error');
            return;
        }
        const rows = [];
        (this.state.currentStudentRows || []).forEach((student) => {
            this.filterRows(student.absence_details || [], this.state.filters.detail, item => [item.date, item.label, this.formatAbsentDates(item), item.absent_days, item.absent_period_marks, item.source]).forEach((detail) => {
                rows.push({
                    'Student ID': student.Stud_Id || '',
                    Name: student.Stud_Name || '',
                    Class: student.Course || '',
                    Section: student.Section || '',
                    'Date / Month': detail.date || detail.label || '',
                    'Absent Dates': this.formatAbsentDates(detail),
                    'Absent Days': Number(detail.absent_days || 0),
                    'Absent Period Marks': detail.absent_period_marks || '',
                    Source: detail.source || '',
                });
            });
        });
        if (!rows.length) {
            showToast('No expanded absence details available to export.', 'warning');
            return;
        }
        this.writeWorkbook(rows, `attendance_subgrid_${this.getExportContextName()}.xlsx`, 'Subgrid');
    },

    writeWorkbook(rows, filename, sheetName) {
        const worksheet = window.XLSX.utils.json_to_sheet(rows);
        const workbook = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
        window.XLSX.writeFile(workbook, filename);
        showToast(`${sheetName} exported successfully.`, 'success');
    },

    formatNumber(value) {
        const number = Number(value || 0);
        if (!Number.isFinite(number)) return '0';
        return String(Math.round(number * 100) / 100);
    },

    escapeHtml(value) {
        return String(value)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    },
};

document.addEventListener('DOMContentLoaded', async () => {
    try { await attendanceAnalysis.init(); } catch (error) {
        const status = document.getElementById('aa-status');
        if (status) status.textContent = `Attendance could not be loaded: ${error.message}`;
    }
    
    // Theme Toggle
    initThemeSwitcher();
    const themeFabToggle = document.getElementById('themeFabToggle');
    const themeFabPanel = document.getElementById('themeFabPanel');
    if (themeFabToggle && themeFabPanel) {
        themeFabToggle.addEventListener('click', () => {
            themeFabPanel.classList.toggle('hidden');
        });
        document.addEventListener('click', (event) => {
            if (!themeFabPanel.contains(event.target) && !themeFabToggle.contains(event.target)) {
                themeFabPanel.classList.add('hidden');
            }
        });
    }
});
