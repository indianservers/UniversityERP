import { enhanceAttendance } from './student-attendance-workspace.mjs';
import { bindAttendanceNumber } from './common/attendance-number.mjs';
import { getCurrentAcademicYearCached, setCurrentAcademicYearField, apiClient, showToast, initThemeSwitcher, prefetchApiCache } from './common/common.js';

const attendanceApp = {
    state: {
        sectionsMap: {},
        defaultHours: 8,
        hours: 8,
        students: [],
        studentPeriodsMap: {},
        isWorkingDay: true,
        mode: 'school',
        selectedPeriods: [],
        subjectNameMap: {},
        schoolAbsentTotal: 0,
        classBreakdown: [],
        sectionBreakdown: [],
        summaryView: 'class',
        attendanceMode: 'period_wise',
        activeTab: 'period',
        activePeriodSubTab: 'entry',
        academicYear: '',
        academicYears: [],
        monthlyStartMonth: 6,
        monthlyMonths: [],
        monthlyStudents: [],
        monthlyWorkingDays: {},
        calendarYear: new Date().getFullYear(),
        calendarMonth: new Date().getMonth() + 1,
        calendarDays: [],
        calendarSummary: {},
        calendarDayStudents: [],
        calendarDaySummary: {},
        calendarSelectedDate: '',
        calendarSearch: '',
        calendarLoadedScopeKey: '',
    },

    async init() {
        await this.loadMeta();
        this.bindEvents();
        document.querySelectorAll(".attendance-tab").forEach((tab) => { tab.disabled = false; });
        ['att-course', 'att-section', 'att-date', 'att-hours', 'load-attendance-btn', 'save-attendance-btn'].forEach(id => {
            document.getElementById(id).disabled = false;
        });
    },

    bindEvents() {
        document.getElementById('att-course').addEventListener('change', () => {
            this.populateSections('att');
            this.clearStudents();
            this.refreshCalendarIfVisible();
        });
        document.getElementById('att-section').addEventListener('change', async () => {
            this.clearStudents();
            this.prefetchSelectedDay();
            this.refreshCalendarIfVisible();
        });
        document.getElementById('att-date').addEventListener('change', () => {
            this.clearStudents();
            this.prefetchSelectedDay();
            this.syncCalendarMonthFromDate();
            this.renderAttendanceCalendar();
        });
        document.getElementById('att-hours').addEventListener('change', () => {
            this.state.hours = Number(document.getElementById('att-hours').value || this.state.defaultHours);
            this.ensureSelectedPeriods();
            this.renderStudents();
        });
        document.getElementById('load-attendance-btn').addEventListener('click', () => this.loadDay());
        document.getElementById('save-attendance-btn').addEventListener('click', () => this.saveAttendance());
        document.getElementById('save-default-periods-btn')?.addEventListener('click', () => this.saveInstituteDefault());
        document.getElementById('student-search').addEventListener('input', () => this.renderStudents());
        document.getElementById('student-sort').addEventListener('change', () => this.renderStudents());
        document.getElementById('student-filter').addEventListener('change', () => this.renderStudents());
        document.getElementById('export-absentees-btn').addEventListener('click', () => this.exportAbsenteesToExcel());
        document.getElementById('summary-view-class').addEventListener('click', () => this.setSummaryView('class'));
        document.getElementById('summary-view-section').addEventListener('click', () => this.setSummaryView('section'));
        document.getElementById('summary-view-institute').addEventListener('click', () => this.setSummaryView('institute'));
        document.querySelectorAll('.attendance-tab').forEach((button) => {
            button.addEventListener('click', () => this.setActiveTab(button.dataset.tab));
        });
        document.querySelectorAll('.period-subtab').forEach((button) => {
            button.addEventListener('click', () => this.setPeriodSubTab(button.dataset.periodSubtab));
        });
        document.getElementById('calendar-prev-month')?.addEventListener('click', () => this.changeCalendarMonth(-1));
        document.getElementById('calendar-next-month')?.addEventListener('click', () => this.changeCalendarMonth(1));
        document.getElementById('calendar-today')?.addEventListener('click', () => this.goToCurrentCalendarMonth());
        document.getElementById('calendar-refresh')?.addEventListener('click', () => this.loadCalendarDashboard(true));
        document.getElementById('calendar-student-search')?.addEventListener('input', (event) => {
            this.state.calendarSearch = event.target.value || '';
            this.renderCalendarStudents();
        });
        document.getElementById('monthly-course')?.addEventListener('change', () => {
            this.populateSections('monthly');
            this.clearMonthlyGrid();
        });
        document.getElementById('monthly-section')?.addEventListener('change', () => this.clearMonthlyGrid());
        document.getElementById('monthly-academic-year')?.addEventListener('change', () => this.clearMonthlyGrid());
        document.getElementById('monthly-start-month')?.addEventListener('change', () => {
            this.state.monthlyStartMonth = Number(document.getElementById('monthly-start-month').value || 6);
            this.clearMonthlyGrid();
        });
        document.getElementById('load-monthly-attendance-btn')?.addEventListener('click', () => this.loadMonthlyAttendance());
        document.getElementById('save-monthly-attendance-btn')?.addEventListener('click', () => this.saveMonthlyAttendance());
        document.getElementById('copy-working-days-btn')?.addEventListener('click', () => this.copyWorkingDaysToEmptyStudents());
    },

    async loadMeta() {
        const result = await apiClient.get('/student-attendance/meta');
        this.state.sectionsMap = result.sections || {};
        this.state.defaultHours = result.default_hours || 8;
        this.state.hours = this.state.defaultHours;
        this.state.attendanceMode = result.attendance_mode === 'month_wise' ? 'month_wise' : 'period_wise';
        this.state.academicYear = await getCurrentAcademicYearCached();
        this.state.academicYears = result.academic_years || [];
        this.state.monthlyMonths = result.academic_months || [];
        const yearNote = document.getElementById('attendance-current-year-note');
        if (yearNote) {
            yearNote.textContent = `Current Academic Year: ${this.state.academicYear || '---'}`;
        }

        const courseSelect = document.getElementById('att-course');
        courseSelect.innerHTML = '<option value="">Select Class</option>';
        const monthlyCourseSelect = document.getElementById('monthly-course');
        if (monthlyCourseSelect) {
            monthlyCourseSelect.innerHTML = '<option value="">Select Class</option>';
        }
        (result.courses || []).forEach((course) => {
            const option = document.createElement('option');
            option.value = course;
            option.textContent = course;
            courseSelect.appendChild(option);
            if (monthlyCourseSelect) {
                const monthlyOption = option.cloneNode(true);
                monthlyCourseSelect.appendChild(monthlyOption);
            }
        });

        const hoursSelect = document.getElementById('att-hours');
        hoursSelect.innerHTML = '';
        for (let hour = 1; hour <= 12; hour += 1) {
            const option = document.createElement('option');
            option.value = String(hour);
            option.textContent = `${hour} Period${hour === 1 ? '' : 's'}`;
            hoursSelect.appendChild(option);
        }
        hoursSelect.value = String(this.state.defaultHours);

        const today = new Date();
        document.getElementById('att-date').value = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
        this.syncCalendarMonthFromDate();
        this.populateAcademicYearOptions();
        const startMonth = document.getElementById('monthly-start-month');
        if (startMonth) {
            startMonth.value = String(this.state.monthlyStartMonth || 6);
        }
        this.populateSections('att');
        this.populateSections('monthly');
        await this.loadInstituteDefault();
        this.setActiveTab(this.state.attendanceMode === 'month_wise' ? 'month' : 'period');
        this.updateStatusPills();
    },

    populateSections(scope = 'att') {
        const isMonthly = scope === 'monthly';
        const course = document.getElementById(isMonthly ? 'monthly-course' : 'att-course')?.value || '';
        const sectionSelect = document.getElementById(isMonthly ? 'monthly-section' : 'att-section');
        if (!sectionSelect) return;
        sectionSelect.innerHTML = '<option value="">All Sections</option>';
        (this.state.sectionsMap[course] || []).forEach((section) => {
            const option = document.createElement('option');
            option.value = section;
            option.textContent = section;
            sectionSelect.appendChild(option);
        });
    },

    populateAcademicYearOptions() {
        const select = document.getElementById('monthly-academic-year');
        if (!select) return;
        setCurrentAcademicYearField(select, this.state.academicYear);
    },

    setActiveTab(tab) {
        const nextTab = tab === 'month' ? 'month' : 'period';
        this.state.activeTab = nextTab;
        document.querySelectorAll('.attendance-tab').forEach((button) => {
            button.classList.toggle('active', button.dataset.tab === nextTab);
        });
        document.querySelectorAll('[data-period-section]').forEach((panel) => {
            panel.classList.toggle('hidden', nextTab !== 'period');
        });
        const monthlyPanel = document.getElementById('month-wise-panel');
        if (monthlyPanel) monthlyPanel.classList.toggle('hidden', nextTab !== 'month');
        this.updatePeriodSubTabVisibility();
        if (nextTab === 'period' && this.state.activePeriodSubTab === 'calendar') {
            this.loadCalendarDashboard();
        }
    },

    setPeriodSubTab(tab) {
        this.state.activePeriodSubTab = tab === 'calendar' ? 'calendar' : 'entry';
        document.querySelectorAll('.period-subtab').forEach((button) => {
            button.classList.toggle('active', button.dataset.periodSubtab === this.state.activePeriodSubTab);
        });
        this.updatePeriodSubTabVisibility();
        if (this.state.activePeriodSubTab === 'calendar') {
            this.syncCalendarMonthFromDate();
            this.loadCalendarDashboard();
        }
    },

    updatePeriodSubTabVisibility() {
        const showPeriod = this.state.activeTab === 'period';
        const showEntry = showPeriod && this.state.activePeriodSubTab === 'entry';
        const showCalendar = showPeriod && this.state.activePeriodSubTab === 'calendar';
        document.querySelectorAll('[data-period-entry-section]').forEach((panel) => {
            panel.classList.toggle('hidden', !showEntry);
        });
        document.querySelectorAll('[data-period-calendar-section]').forEach((panel) => {
            panel.classList.toggle('hidden', !showCalendar);
        });
    },

    clearStudents() {
        this.state.students = [];
        this.state.studentPeriodsMap = {};
        this.state.isWorkingDay = true;
        this.state.subjectNameMap = {};
        this.state.schoolAbsentTotal = 0;
        this.state.classBreakdown = [];
        this.state.sectionBreakdown = [];
        this.renderStudents();
        this.updateStatusPills();
        this.updateAbsenteeSummary();
    },

    clearMonthlyGrid() {
        this.state.monthlyStudents = [];
        this.state.monthlyWorkingDays = {};
        const grid = document.getElementById('monthly-grid');
        const empty = document.getElementById('monthly-empty');
        const status = document.getElementById('monthly-status');
        if (grid) grid.style.display = 'none';
        if (empty) {
            empty.style.display = 'block';
            empty.textContent = 'Choose class and section, then load monthly attendance. Section is optional.';
        }
        if (status) status.textContent = 'Choose class and load monthly attendance.';
        const head = document.getElementById('monthly-grid-head');
        const body = document.getElementById('monthly-grid-body');
        if (head) head.innerHTML = '';
        if (body) body.innerHTML = '';
    },

    getPeriodScope() {
        return {
            course: document.getElementById('att-course')?.value || '',
            section: document.getElementById('att-section')?.value || '',
            academicYear: this.state.academicYear || '',
        };
    },

    getPeriodScopeKey() {
        const scope = this.getPeriodScope();
        return `${scope.course}||${scope.section}||${scope.academicYear}||${this.state.calendarYear}-${this.state.calendarMonth}`;
    },

    syncCalendarMonthFromDate() {
        const value = document.getElementById('att-date')?.value || '';
        const parts = value.split('-').map((part) => Number(part));
        if (parts.length === 3 && parts.every((part) => Number.isFinite(part))) {
            this.state.calendarYear = parts[0];
            this.state.calendarMonth = Math.max(1, Math.min(parts[1], 12));
        }
    },

    refreshCalendarIfVisible() {
        if (this.state.activeTab === 'period' && this.state.activePeriodSubTab === 'calendar') {
            this.loadCalendarDashboard(true);
        }
    },

    async loadCalendarDashboard(force = false) {
        const key = this.getPeriodScopeKey();
        if (!force && this.state.calendarLoadedScopeKey === key && this.state.calendarDays.length) {
            this.renderAttendanceCalendar();
            this.renderCalendarStudents();
            return;
        }

        const scope = this.getPeriodScope();
        const params = new URLSearchParams({
            year: String(this.state.calendarYear),
            month: String(this.state.calendarMonth),
            course: scope.course,
            section: scope.section,
            academic_year: scope.academicYear,
        });
        const calendarResult = await apiClient.get(`/student-attendance/calendar?${params.toString()}`);
        this.state.calendarDays = calendarResult.days || [];
        this.state.calendarSummary = calendarResult.summary || {};
        this.state.calendarLoadedScopeKey = key;
        this.renderAttendanceCalendar(calendarResult);
        const selectedDate = document.getElementById('att-date')?.value || '';
        const selectedInMonth = selectedDate.startsWith(`${this.state.calendarYear}-${String(this.state.calendarMonth).padStart(2, '0')}`);
        if (selectedInMonth) {
            await this.loadCalendarDayStudents(selectedDate);
        } else {
            this.state.calendarDayStudents = [];
            this.state.calendarDaySummary = {};
            this.state.calendarSelectedDate = '';
            this.renderCalendarStudents();
        }
    },

    changeCalendarMonth(offset) {
        const base = new Date(this.state.calendarYear, this.state.calendarMonth - 1 + offset, 1);
        this.state.calendarYear = base.getFullYear();
        this.state.calendarMonth = base.getMonth() + 1;
        this.state.calendarLoadedScopeKey = '';
        this.loadCalendarDashboard(true);
    },

    goToCurrentCalendarMonth() {
        const today = new Date();
        this.state.calendarYear = today.getFullYear();
        this.state.calendarMonth = today.getMonth() + 1;
        this.state.calendarLoadedScopeKey = '';
        this.loadCalendarDashboard(true);
    },

    renderAttendanceCalendar(result = null) {
        const grid = document.getElementById('attendance-calendar-grid');
        if (!grid) return;
        const scope = result?.scope || this.getPeriodScope();
        const summary = result?.summary || this.state.calendarSummary || {};
        const monthLabel = result?.month_label || new Date(this.state.calendarYear, this.state.calendarMonth - 1, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' });
        const selectedDate = document.getElementById('att-date')?.value || '';
        const days = this.state.calendarDays || [];

        document.getElementById('attendance-calendar-title').textContent = monthLabel;
        document.getElementById('attendance-calendar-scope').textContent = scope.label || this.getScopeLabel();
        document.getElementById('calendar-working-count').textContent = String(summary.working_days || 0);
        document.getElementById('calendar-nonworking-count').textContent = String(summary.non_working_days || 0);
        document.getElementById('calendar-selected-date').textContent = selectedDate || '--';

        const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        grid.innerHTML = weekdayLabels.map((label) => `<div class="calendar-weekday">${label}</div>`).join('');
        const firstWeekday = new Date(this.state.calendarYear, this.state.calendarMonth - 1, 1).getDay();
        const mondayOffset = (firstWeekday + 6) % 7;
        for (let index = 0; index < mondayOffset; index += 1) {
            const empty = document.createElement('div');
            empty.className = 'calendar-day empty';
            grid.appendChild(empty);
        }

        days.forEach((day) => {
            const node = document.createElement('button');
            node.type = 'button';
            node.className = `calendar-day ${day.is_working_day ? 'working' : 'nonworking'}${day.date === selectedDate ? ' selected' : ''}`;
            const statusLabel = day.is_working_day ? 'Working' : 'Non-working';
            const sectionMeta = day.section_count ? `${day.section_count} section${day.section_count === 1 ? '' : 's'}` : 'No attendance';
            const absentMeta = day.absent_students ? `${day.absent_students} absent` : 'No absentees';
            node.innerHTML = `
                <div class="calendar-date-row">
                    <span class="calendar-date-number">${this.escapeHtml(day.day)}</span>
                    <span class="calendar-day-status">${statusLabel}</span>
                </div>
                <div class="calendar-day-meta">${this.escapeHtml(sectionMeta)}</div>
                <div class="calendar-day-meta">${this.escapeHtml(absentMeta)}</div>
            `;
            node.addEventListener('click', () => {
                document.getElementById('att-date').value = day.date;
                this.clearStudents();
                this.renderAttendanceCalendar();
                this.loadCalendarDayStudents(day.date);
            });
            grid.appendChild(node);
        });
    },

    async loadCalendarDayStudents(onDate) {
        if (!onDate) {
            this.state.calendarDayStudents = [];
            this.state.calendarDaySummary = {};
            this.state.calendarSelectedDate = '';
            this.renderCalendarStudents();
            return;
        }
        const scope = this.getPeriodScope();
        const params = new URLSearchParams({
            on_date: onDate,
            course: scope.course,
            section: scope.section,
            academic_year: scope.academicYear,
            limit: '3000',
        });
        const result = await apiClient.get(`/student-attendance/day-students?${params.toString()}`);
        this.state.calendarDayStudents = result.students || [];
        this.state.calendarDaySummary = result.summary || {};
        this.state.calendarSelectedDate = result.on_date || onDate;
        this.renderCalendarStudents(result);
    },

    getScopeLabel() {
        const scope = this.getPeriodScope();
        if (scope.course && scope.section) return `${scope.course} - ${scope.section}`;
        if (scope.course) return scope.course;
        return 'Whole Institute';
    },

    getFilteredCalendarStudents() {
        const search = String(this.state.calendarSearch || '').trim().toLowerCase();
        if (!search) return this.state.calendarDayStudents || [];
        return (this.state.calendarDayStudents || []).filter((student) => [
            student.Stud_ID,
            student.Stud_Name,
            student.Course,
            student.Section,
            student.AdmnNo,
            student.MobileNumber,
        ].map((value) => String(value || '').toLowerCase()).join(' ').includes(search));
    },

    renderCalendarStudents(result = null) {
        const list = document.getElementById('calendar-student-list');
        if (!list) return;
        const scope = result?.scope || { label: this.getScopeLabel() };
        const summary = result?.summary || this.state.calendarDaySummary || {};
        const total = Number(summary.students ?? this.state.calendarDayStudents.length ?? 0);
        const visibleStudents = this.getFilteredCalendarStudents();
        const selectedDate = result?.on_date || this.state.calendarSelectedDate || document.getElementById('att-date')?.value || '';

        document.getElementById('calendar-student-scope').textContent = selectedDate
            ? `${selectedDate} | ${scope.label || this.getScopeLabel()} | Showing ${visibleStudents.length} of ${total}`
            : 'Choose a date in the calendar to view students for that day.';
        document.getElementById('calendar-student-count').textContent = `Students: ${total}`;
        document.getElementById('calendar-working-student-count').textContent = `Working: ${summary.working_students || 0}`;
        document.getElementById('calendar-absent-student-count').textContent = `Absent: ${summary.absent_students || 0}`;

        if (!selectedDate) {
            list.innerHTML = '<div class="calendar-empty">Select a calendar day to show its student attendance table.</div>';
            return;
        }
        if (!visibleStudents.length) {
            list.innerHTML = '<div class="calendar-empty">No students found for this selected day or search.</div>';
            return;
        }

        const statusLabels = {
            present: 'Present',
            absent: 'Absent',
            partial: 'Partial',
            non_working: 'Non-working',
        };
        list.innerHTML = `
            <table class="day-student-table">
                <thead>
                    <tr>
                        <th>Student</th>
                        <th>Class</th>
                        <th>Status</th>
                        <th>Periods</th>
                    </tr>
                </thead>
                <tbody>
                    ${visibleStudents.map((student) => {
                        const status = student.status || 'non_working';
                        const periods = (student.absent_periods || []).length ? student.absent_periods.join(', ') : '-';
                        return `
                            <tr>
                                <td class="student-check-name">
                                    <strong>${this.escapeHtml(student.Stud_Name || '')}</strong>
                                    <span>${this.escapeHtml(student.Stud_ID || '')}${student.AdmnNo ? ` | Adm: ${this.escapeHtml(student.AdmnNo)}` : ''}</span>
                                </td>
                                <td><span class="student-check-class">${this.escapeHtml(student.Course || '-')}${student.Section ? ` - ${this.escapeHtml(student.Section)}` : ''}</span></td>
                                <td><span class="day-status-pill ${this.escapeHtml(status)}">${this.escapeHtml(statusLabels[status] || status)}</span></td>
                                <td>${this.escapeHtml(periods)}</td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        `;
    },

    async loadMonthlyAttendance() {
        const course = document.getElementById('monthly-course').value;
        const section = document.getElementById('monthly-section').value;
        const academicYear = document.getElementById('monthly-academic-year').value || this.state.academicYear;
        const startMonth = Number(document.getElementById('monthly-start-month').value || this.state.monthlyStartMonth || 6);
        if (!course || !academicYear) {
            showToast('Select class and academic year first. Section is optional.', 'error');
            return;
        }

        const result = await apiClient.get(`/student-attendance/monthly?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&academic_year=${encodeURIComponent(academicYear)}&start_month=${encodeURIComponent(startMonth)}`);
        if (course !== document.getElementById('monthly-course').value || section !== document.getElementById('monthly-section').value || academicYear !== document.getElementById('monthly-academic-year').value || startMonth !== Number(document.getElementById('monthly-start-month').value)) return;
        this.state.monthlyStartMonth = startMonth;
        this.state.monthlyMonths = result.months || this.getFallbackAcademicMonths(academicYear, startMonth);
        this.state.monthlyWorkingDays = result.working_days || {};
        this.state.monthlyStudents = result.students || [];
        document.getElementById('monthly-academic-year').value = result.academic_year || academicYear;
        this.renderMonthlyGrid();
    },

    getFallbackAcademicMonths(academicYear, startMonth = 6) {
        const startYear = Number(String(academicYear || '').split('-')[0]) || new Date().getFullYear();
        const monthNames = [
            '', 'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December',
        ];
        const shortNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const firstMonth = Math.max(1, Math.min(Number(startMonth || 6), 12));
        return Array.from({ length: 12 }, (_, offset) => {
            const monthNumber = ((firstMonth - 1 + offset) % 12) + 1;
            const year = offset === 0 || monthNumber >= firstMonth ? startYear : startYear + 1;
            return {
                column: monthNames[monthNumber],
                label: `${shortNames[monthNumber]} ${year}`,
                year,
                max_days: new Date(year, monthNumber, 0).getDate(),
            };
        });
    },

    getMonthlyMaxDays(month) {
        if (Number(month.max_days)) return Number(month.max_days);
        const monthNames = [
            '', 'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December',
        ];
        const monthNumber = monthNames.indexOf(month.column);
        const year = Number(month.year) || new Date().getFullYear();
        return monthNumber > 0 ? new Date(year, monthNumber, 0).getDate() : 31;
    },

    normalizeMonthlyValue(value, maxDays) {
        const parsed = Number(value || 0);
        if (!Number.isFinite(parsed)) return 0;
        const rounded = Math.round(parsed * 2) / 2;
        return Math.max(0, Math.min(Number(maxDays || 31), rounded));
    },

    getWorkingDayLimitForMonth(month) {
        const workingInput = document.querySelector(`.month-input.working[data-month="${CSS.escape(month || '')}"]`);
        if (!workingInput) return null;
        return this.normalizeMonthlyValue(workingInput.value, Number(workingInput.dataset.maxDays || workingInput.max || 31));
    },

    normalizeMonthlyInput(input) {
        const maxDays = Number(input.dataset.maxDays || input.max || 31);
        const workingLimit = input.classList.contains('student-month-input')
            ? this.getWorkingDayLimitForMonth(input.dataset.month)
            : null;
        const effectiveMax = workingLimit === null ? maxDays : Math.min(maxDays, workingLimit);
        const normalized = this.normalizeMonthlyValue(input.value, effectiveMax);
        input.value = String(normalized);
        input.max = String(effectiveMax);
        return normalized;
    },

    normalizeAllMonthlyInputs() {
        document.querySelectorAll('.month-input').forEach((input) => this.normalizeMonthlyInput(input));
    },

    renderMonthlyGrid() {
        const grid = document.getElementById('monthly-grid');
        const empty = document.getElementById('monthly-empty');
        const head = document.getElementById('monthly-grid-head');
        const body = document.getElementById('monthly-grid-body');
        const status = document.getElementById('monthly-status');
        const months = this.state.monthlyMonths || [];
        head.innerHTML = '';
        body.innerHTML = '';

        if (!this.state.monthlyStudents.length) {
            grid.style.display = 'none';
            empty.style.display = 'block';
            empty.textContent = 'No students found for the selected class and section.';
            if (status) status.textContent = 'Students: 0';
            return;
        }

        empty.style.display = 'none';
        grid.style.display = 'block';
        head.innerHTML = `
            <tr>
                <th>Stud ID</th>
                <th>Student Name</th>
                <th>Section</th>
                <th>Admission No</th>
                ${months.map((month) => `<th class="month-col">${this.escapeHtml(month.label || month.column)}</th>`).join('')}
            </tr>
        `;

        const workingRow = document.createElement('tr');
        workingRow.className = 'student-row selected';
        workingRow.innerHTML = `
            <td><strong>Working</strong></td>
            <td><strong>Working Days</strong></td>
            <td>-</td>
            <td>-</td>
            ${months.map((month) => `
                <td class="month-col">
                    <input class="month-input working" type="number" min="0" max="${this.getMonthlyMaxDays(month)}" step="0.5" data-month="${this.escapeHtml(month.column)}" data-max-days="${this.getMonthlyMaxDays(month)}" value="${this.escapeHtml(this.normalizeMonthlyValue(this.state.monthlyWorkingDays[month.column] ?? 0, this.getMonthlyMaxDays(month)))}" aria-label="Working days ${this.escapeHtml(month.label || month.column)}">
                </td>
            `).join('')}
        `;
        body.appendChild(workingRow);

        this.state.monthlyStudents.forEach((student) => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${this.escapeHtml(student.Stud_ID || '')}</td>
                <td class="student-name-cell">
                    <strong>${this.escapeHtml(student.Stud_Name || '')}</strong>
                    <span>${this.escapeHtml(student.MobileNumber || '')}</span>
                </td>
                <td>${this.escapeHtml(student.Section || '-')}</td>
                <td>${this.escapeHtml(student.AdmnNo || '-')}</td>
                ${months.map((month) => `
                    <td class="month-col">
                        <input class="month-input student-month-input" type="number" min="0" max="${this.getMonthlyMaxDays(month)}" step="0.5" data-stud-id="${this.escapeHtml(student.Stud_ID || '')}" data-month="${this.escapeHtml(month.column)}" data-max-days="${this.getMonthlyMaxDays(month)}" value="${this.escapeHtml(Number((student.months || {})[month.column] ?? 0))}" aria-label="${this.escapeHtml(student.Stud_Name || 'Student')} present days ${this.escapeHtml(month.label || month.column)}">
                    </td>
                `).join('')}
            `;
            body.appendChild(row);
        });

        body.querySelectorAll('.month-input').forEach(input=>{input.dataset.savedValue=input.value;bindAttendanceNumber(input);});

        if (status) {
            const section = document.getElementById('monthly-section').value || 'All Sections';
            status.textContent = `Students: ${this.state.monthlyStudents.length} | Section: ${section} | Months: ${months[0]?.label || ''} to ${months[months.length - 1]?.label || ''}`;
        }
    },

    copyWorkingDaysToEmptyStudents() {
        const workingValues = this.collectMonthlyWorkingDays();
        document.querySelectorAll('.student-month-input').forEach((input) => {
            const maxDays = Number(input.dataset.maxDays || input.max || 31);
            input.value = String(this.normalizeMonthlyValue(workingValues[input.dataset.month] ?? 0, maxDays));
        });
        showToast('Working days copied to all student month cells.', 'success');
    },

    enforceStudentMonthlyLimits(month) {
        if (!month) return;
        const workingLimit = this.getWorkingDayLimitForMonth(month);
        if (workingLimit === null) return;
        document.querySelectorAll(`.student-month-input[data-month="${CSS.escape(month)}"]`).forEach((input) => {
            const normalized = this.normalizeMonthlyValue(input.value, workingLimit);
            input.max = String(workingLimit);
            if (Number(input.value || 0) > workingLimit) {
                input.value = String(normalized);
            }
        });
    },

    collectMonthlyWorkingDays() {
        const values = {};
        document.querySelectorAll('.month-input.working').forEach((input) => {
            values[input.dataset.month] = this.normalizeMonthlyInput(input);
        });
        return values;
    },

    validateStudentMonthlyLimits(workingValues) {
        let invalid = null;
        document.querySelectorAll('.student-month-input').forEach((input) => {
            if (invalid) return;
            const month = input.dataset.month;
            const workingDays = Number(workingValues[month] || 0);
            const presentDays = this.normalizeMonthlyInput(input);
            if (presentDays > workingDays) {
                const row = input.closest('tr');
                const name = row?.querySelector('.student-name-cell strong')?.textContent?.trim() || input.dataset.studId || 'Student';
                invalid = { name, month, presentDays, workingDays };
            }
        });
        if (invalid) {
            showToast(`${invalid.name}: ${invalid.month} present days (${invalid.presentDays}) cannot exceed working days (${invalid.workingDays}).`, 'error');
            return false;
        }
        return true;
    },

    async saveMonthlyAttendance() {
        const course = document.getElementById('monthly-course').value;
        const section = document.getElementById('monthly-section').value;
        const academicYear = document.getElementById('monthly-academic-year').value || this.state.academicYear;
        if (!course || !academicYear) {
            showToast('Select class and academic year first. Section is optional.', 'error');
            return;
        }
        if (!this.state.monthlyStudents.length) {
            showToast('Load monthly attendance before saving.', 'error');
            return;
        }

        this.normalizeAllMonthlyInputs();
        const workingDays = this.collectMonthlyWorkingDays();
        if (!this.validateStudentMonthlyLimits(workingDays)) {
            return;
        }
        const studentMonths = {};
        document.querySelectorAll('.student-month-input').forEach((input) => {
            const studId = input.dataset.studId;
            const month = input.dataset.month;
            if (!studentMonths[studId]) studentMonths[studId] = {};
            studentMonths[studId][month] = this.normalizeMonthlyInput(input);
        });

        const result = await apiClient.post('/student-attendance/monthly/save', {
            course,
            section,
            academic_year: academicYear,
            start_month: Number(document.getElementById('monthly-start-month').value || this.state.monthlyStartMonth || 6),
            working_days: workingDays,
            student_months: studentMonths,
        });
        if (result.queued) return result;
        showToast(result.message || 'Monthly attendance saved.', 'success');
        await this.loadMonthlyAttendance();
        return result;
    },

    async loadInstituteDefault() {
        try {
            const result = await apiClient.get('/student-attendance/defaults');
            const preset = result.default || {};
            const hours = Number(preset.hours || this.state.defaultHours || 8);
            this.state.hours = Math.max(1, Math.min(hours, 12));
            document.getElementById('att-hours').value = String(this.state.hours);
            this.state.mode = preset.mode || 'school';
            this.setDefaultSelectedPeriods();
            this.renderStudents();
        } catch (error) {
            console.warn('Institute attendance default preset not loaded', error);
            this.setDefaultSelectedPeriods();
            this.renderStudents();
        }
    },

    prefetchSelectedDay() {
        const course = document.getElementById('att-course').value;
        const section = document.getElementById('att-section').value;
        const onDate = document.getElementById('att-date').value;
        if (!course || !onDate) return;
        const yearParam = this.state.academicYear ? `&academic_year=${encodeURIComponent(this.state.academicYear)}` : '';
        prefetchApiCache(`/student-attendance/day?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&on_date=${encodeURIComponent(onDate)}${yearParam}`);
        prefetchApiCache(`/student-attendance/day-overview?on_date=${encodeURIComponent(onDate)}${yearParam}`);
    },

    async saveInstituteDefault() {
        await apiClient.post('/student-attendance/defaults', {
            hours: Number(document.getElementById('att-hours').value || this.state.defaultHours || 8),
            mode: 'school',
        });
        showToast('Institute default working periods saved.', 'success');
    },

    setSummaryView(view) {
        this.state.summaryView = view;
        document.querySelectorAll('.summary-toggle').forEach((node) => node.classList.remove('active'));
        const active = document.getElementById(`summary-view-${view}`);
        if (active) active.classList.add('active');
        this.updateAbsenteeSummary();
    },

    getAvailablePeriods() {
        const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
        return roman.slice(0, Math.max(1, Math.min(this.state.hours || this.state.defaultHours, roman.length)));
    },

    getSchoolGroups() {
        const periods = this.getAvailablePeriods();
        const midpoint = Math.ceil(periods.length / 2);
        return [
            { id: 'morning', label: `Morning (${periods.slice(0, midpoint).join(', ')})`, periods: periods.slice(0, midpoint) },
            { id: 'afternoon', label: `Afternoon (${periods.slice(midpoint).join(', ') || periods.slice(-1).join(', ')})`, periods: periods.slice(midpoint).length ? periods.slice(midpoint) : periods.slice(-1) },
        ];
    },

    setDefaultSelectedPeriods() {
        this.state.selectedPeriods = [];
    },

    ensureSelectedPeriods() {
        const available = new Set(this.getAvailablePeriods());
        this.state.selectedPeriods = this.state.selectedPeriods.filter((period) => available.has(period));

        Object.keys(this.state.studentPeriodsMap).forEach((studId) => {
            this.state.studentPeriodsMap[studId] = this.state.studentPeriodsMap[studId].filter((period) => available.has(period));
            if (!this.state.studentPeriodsMap[studId].length) {
                delete this.state.studentPeriodsMap[studId];
            }
        });
    },

    toggleStudentPeriod(studId, period, checked) {
        const key = String(studId);
        const current = new Set(this.state.studentPeriodsMap[key] || []);
        if (checked) {
            current.add(period);
        } else {
            current.delete(period);
        }
        const ordered = this.getAvailablePeriods().filter((period) => current.has(period));
        if (ordered.length) {
            this.state.studentPeriodsMap[key] = ordered;
        } else {
            delete this.state.studentPeriodsMap[key];
        }
        this.renderStudents();
        this.updateStatusPills();
    },

    toggleVisiblePeriod(period, checked) {
        this.getPagedStudents().forEach((student) => {
            this.setStudentPeriodValue(student.Stud_ID, period, checked);
        });
        this.renderStudents();
        this.updateStatusPills();
    },

    setStudentPeriodValue(studId, period, checked) {
        const key = String(studId);
        const current = new Set(this.state.studentPeriodsMap[key] || []);
        if (checked) {
            current.add(period);
        } else {
            current.delete(period);
        }
        const ordered = this.getAvailablePeriods().filter((item) => current.has(item));
        if (ordered.length) {
            this.state.studentPeriodsMap[key] = ordered;
        } else {
            delete this.state.studentPeriodsMap[key];
        }
    },

    samePeriods(left, right) {
        return left.length === right.length && left.every((period) => right.includes(period));
    },

    getPeriodLabel(period) {
        const custom = this.state.subjectNameMap[period];
        return custom && custom !== period ? `${period} - ${custom}` : `Period ${period}`;
    },

    async loadDay() {
        const course = document.getElementById('att-course').value;
        const section = document.getElementById('att-section').value;
        const onDate = document.getElementById('att-date').value;
        if (!course || !onDate) {
            showToast('Select date and class first. Section is optional.', 'error');
            return;
        }

        const yearParam = this.state.academicYear ? `&academic_year=${encodeURIComponent(this.state.academicYear)}` : '';
        const result = await apiClient.get(`/student-attendance/day?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&on_date=${encodeURIComponent(onDate)}${yearParam}`);
        if (course !== document.getElementById('att-course').value || section !== document.getElementById('att-section').value || onDate !== document.getElementById('att-date').value) return;
        this.state.students = result.students || [];
        this.state.studentPeriodsMap = {};
        this.state.students.forEach((student) => {
            if ((student.absent_periods || []).length) {
                this.state.studentPeriodsMap[student.Stud_ID] = [...student.absent_periods];
            }
        });
        this.state.isWorkingDay = Boolean(result.is_working_day);
        this.state.hours = Number(result.hours || this.state.defaultHours);
        this.state.mode = result.mode || this.state.mode || 'school';
        this.state.subjectNameMap = result.subject_name_map || {};
        document.getElementById('att-hours').value = String(this.state.hours);
        this.ensureSelectedPeriods();
        this.renderStudents();
        this.updateStatusPills();
        await this.loadDayOverview();
    },

    async loadDayOverview() {
        const onDate = document.getElementById('att-date').value;
        if (!onDate) {
            this.state.schoolAbsentTotal = 0;
            this.state.classBreakdown = [];
            this.state.sectionBreakdown = [];
            this.updateAbsenteeSummary();
            return;
        }
        try {
            const yearParam = this.state.academicYear ? `&academic_year=${encodeURIComponent(this.state.academicYear)}` : '';
            const result = await apiClient.get(`/student-attendance/day-overview?on_date=${encodeURIComponent(onDate)}${yearParam}`);
            this.state.schoolAbsentTotal = Number(result.total_school_absents || 0);
            this.state.classBreakdown = result.class_rows || [];
            this.state.sectionBreakdown = result.section_rows || [];
        } catch (error) {
            console.error('Failed to load day overview', error);
            this.state.schoolAbsentTotal = 0;
            this.state.classBreakdown = [];
            this.state.sectionBreakdown = [];
        }
        this.updateAbsenteeSummary();
    },

    renderStudents() {
        const gridWrap = document.getElementById('student-grid');
        const head = document.getElementById('student-grid-head');
        const body = document.getElementById('student-grid-body');
        const empty = document.getElementById('student-empty');
        const periods = this.getAvailablePeriods();
        head.innerHTML = '';
        body.innerHTML = '';

        if (!this.state.students.length) {
            gridWrap.style.display = 'none';
            empty.style.display = 'block';
            empty.textContent = 'Choose a date and class, then load the day to mark absentees. Section is optional.';
            this.renderAbsenteesGrid();
            return;
        }

        const visibleStudents = this.getPagedStudents();
        if (!visibleStudents.length) {
            gridWrap.style.display = 'none';
            empty.style.display = 'block';
            empty.textContent = 'No students match the current search or filter.';
            this.renderAbsenteesGrid();
            return;
        }

        empty.style.display = 'none';
        gridWrap.style.display = 'block';
        this.renderStudentGridHeader(head, periods, visibleStudents);
        const totalPeriods = periods.length;
        visibleStudents.forEach((student) => {
            const absentPeriods = this.state.studentPeriodsMap[student.Stud_ID] || [];
            const absentSet = new Set(absentPeriods);
            const isFullyAbsent = totalPeriods > 0 && absentPeriods.length === totalPeriods;
            const isPartial = absentPeriods.length > 0 && absentPeriods.length < totalPeriods;
            const row = document.createElement('tr');
            row.className = `student-row${absentPeriods.length ? ' selected' : ''}`;
            row.innerHTML = `
                <td class="student-name-cell">
                    <strong>${this.escapeHtml(student.Stud_Name || '')}</strong>
                    <span>${this.escapeHtml(student.Stud_ID || '')}</span>
                </td>
                <td>${this.escapeHtml(student.Section || '-')}</td>
                <td>${this.escapeHtml(student.AdmnNo || '-')}</td>
                <td>${this.escapeHtml(student.MobileNumber || '-')}</td>
                <td><span class="student-status ${isFullyAbsent ? 'absent' : isPartial ? 'partial' : ''}">${isFullyAbsent ? 'Absent' : isPartial ? 'Partial' : 'Present'}</span></td>
                ${periods.map((period) => `
                    <td class="period-col">
                        <input class="student-period-check" type="checkbox" data-stud-id="${this.escapeHtml(student.Stud_ID || '')}" data-period="${this.escapeHtml(period)}" ${absentSet.has(period) ? 'checked' : ''} aria-label="${this.escapeHtml(student.Stud_Name || 'Student')} absent ${this.escapeHtml(this.getPeriodLabel(period))}">
                    </td>
                `).join('')}
                <td>${absentPeriods.length
                    ? absentPeriods.map((period) => `<span class="period-badge">${this.escapeHtml(this.getPeriodLabel(period))}</span>`).join(' ')
                    : '<span class="period-badge" style="background:#f8fafc;color:#64748b;border-color:#e2e8f0;">Present</span>'}</td>
            `;
            row.querySelectorAll('.student-period-check').forEach((checkbox) => {
                checkbox.addEventListener('change', (event) => {
                    this.toggleStudentPeriod(event.target.dataset.studId, event.target.dataset.period, event.target.checked);
                });
            });
            body.appendChild(row);
        });

        this.renderAbsenteesGrid();
    },

    renderStudentGridHeader(head, periods, visibleStudents) {
        const row = document.createElement('tr');
        row.innerHTML = `
            <th>Student</th>
            <th>Section</th>
            <th>Admission No</th>
            <th>Mobile</th>
            <th>Status</th>
            ${periods.map((period) => {
                const checkedCount = visibleStudents.filter((student) => (this.state.studentPeriodsMap[student.Stud_ID] || []).includes(period)).length;
                const allChecked = visibleStudents.length > 0 && checkedCount === visibleStudents.length;
                return `
                    <th class="period-col">
                        <div>${this.escapeHtml(this.getPeriodLabel(period))}</div>
                        <input class="student-select-all" type="checkbox" data-period="${this.escapeHtml(period)}" ${allChecked ? 'checked' : ''} aria-label="Mark all visible students absent for ${this.escapeHtml(this.getPeriodLabel(period))}">
                    </th>
                `;
            }).join('')}
            <th>Absent Periods</th>
        `;
        head.appendChild(row);
        row.querySelectorAll('.student-select-all').forEach((checkbox) => {
            const period = checkbox.dataset.period;
            const checkedCount = visibleStudents.filter((student) => (this.state.studentPeriodsMap[student.Stud_ID] || []).includes(period)).length;
            checkbox.indeterminate = checkedCount > 0 && checkedCount < visibleStudents.length;
            checkbox.addEventListener('change', (event) => {
                this.toggleVisiblePeriod(event.target.dataset.period, event.target.checked);
            });
        });
    },

    renderAbsenteesGrid() {
        const body = document.getElementById('absentees-table-body');
        const empty = document.getElementById('absentees-empty');
        body.innerHTML = '';

        if (!this.state.students.length) {
            empty.style.display = 'block';
            empty.textContent = 'Load a class day first to view absent students here.';
            this.updateAbsenteeSummary();
            return;
        }

        const absentees = this.getVisibleStudents().filter((student) => {
            const absentPeriods = this.state.studentPeriodsMap[student.Stud_ID] || [];
            return absentPeriods.length > 0;
        });

        const searchTerm = document.getElementById('student-search').value.trim().toLowerCase();
        const sortBy = document.getElementById('student-sort').value;
        const filteredAbsentees = absentees.filter((student) => {
            if (!searchTerm) return true;
            const haystack = [
                student.Stud_Name,
                student.Stud_ID,
                student.Section,
                student.AdmnNo,
                student.MobileNumber,
            ]
                .map((value) => String(value || '').toLowerCase())
                .join(' ');
            return haystack.includes(searchTerm);
        }).sort((left, right) => {
            const leftValue = this.getSortValue(left, sortBy);
            const rightValue = this.getSortValue(right, sortBy);
            return leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
        });

        if (!filteredAbsentees.length) {
            empty.style.display = 'block';
            empty.textContent = 'No absentees are marked yet for the current selection.';
            this.updateAbsenteeSummary();
            return;
        }

        empty.style.display = 'none';
        const totalPeriods = this.getAvailablePeriods().length;
        this.updateAbsenteeSummary();
        filteredAbsentees.forEach((student) => {
            const absentPeriods = this.state.studentPeriodsMap[student.Stud_ID] || [];
            const isFullyAbsent = totalPeriods > 0 && absentPeriods.length === totalPeriods;
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${this.escapeHtml(student.Stud_ID || '')}</td>
                <td>${this.escapeHtml(student.Stud_Name || '')}</td>
                <td>${this.escapeHtml(student.Section || '-')}</td>
                <td>${this.escapeHtml(student.AdmnNo || '-')}</td>
                <td>${this.escapeHtml(student.MobileNumber || '-')}</td>
                <td><span class="absent-status-badge">${isFullyAbsent ? 'Full Day' : 'Partial'}</span></td>
                <td>${absentPeriods.map((period) => this.escapeHtml(this.getPeriodLabel(period))).join(', ')}</td>
            `;
            body.appendChild(row);
        });
    },

    updateAbsenteeSummary() {
        const currentCourse = document.getElementById('att-course').value;
        const currentSection = document.getElementById('att-section').value;
        const dbClassTotal = this.state.classBreakdown
            .filter((row) => !currentCourse || row.Course === currentCourse)
            .reduce((sum, row) => sum + Number(row.absent_students || 0), 0);
        const dbSectionTotal = this.state.sectionBreakdown
            .filter((row) => (!currentCourse || row.Course === currentCourse) && (!currentSection || row.Section === currentSection))
            .reduce((sum, row) => sum + Number(row.absent_students || 0), 0);

        document.getElementById('class-absents-total').textContent = String(dbSectionTotal);
        document.getElementById('school-absents-total').textContent = String(Math.max(0, Number(this.state.schoolAbsentTotal || 0)));

        const breakdownWrap = document.getElementById('section-breakdown');
        breakdownWrap.innerHTML = '';
        const summaryRows = this.getSummaryBreakdownRows({
            classRows: this.state.classBreakdown || [],
            sectionRows: this.state.sectionBreakdown || [],
            schoolTotal: Math.max(0, Number(this.state.schoolAbsentTotal || 0)),
            currentCourse,
            currentSection,
        });
        if (!summaryRows.length) {
            breakdownWrap.innerHTML = '<span class="section-chip">No absentee totals found for this date.</span>';
            return;
        }
        summaryRows.forEach((row) => {
            const chip = document.createElement('span');
            chip.className = 'section-chip';
            chip.textContent = `${row.label}: ${row.value}`;
            breakdownWrap.appendChild(chip);
        });
    },

    getSummaryBreakdownRows({ classRows, sectionRows, schoolTotal, currentCourse, currentSection }) {
        const view = this.state.summaryView || 'class';
        if (view === 'institute') {
            return [{ label: 'Whole Institute', value: schoolTotal }];
        }

        if (view === 'class') {
            const filteredClassRows = (classRows || []).filter((row) => !currentCourse || row.Course === currentCourse);
            return filteredClassRows
                .map((row) => ({ label: row.Course || 'Unknown Class', value: Number(row.absent_students || 0) }))
                .sort((left, right) => String(left.label).localeCompare(String(right.label), undefined, { numeric: true, sensitivity: 'base' }));
        }

        return (sectionRows || [])
            .filter((row) => (!currentCourse || row.Course === currentCourse) && (!currentSection || row.Section === currentSection || !currentSection))
            .sort((left, right) => `${left.Course}-${left.Section}`.localeCompare(`${right.Course}-${right.Section}`, undefined, { numeric: true, sensitivity: 'base' }))
            .map((row) => ({ label: `${row.Course} - ${row.Section}`, value: Number(row.absent_students || 0) }));
    },

    getCurrentAbsentRows() {
        const totalPeriods = this.getAvailablePeriods().length;
        return this.getVisibleStudents()
            .filter((student) => (this.state.studentPeriodsMap[student.Stud_ID] || []).length > 0)
            .map((student) => {
                const absentPeriods = this.state.studentPeriodsMap[student.Stud_ID] || [];
                const isFullyAbsent = totalPeriods > 0 && absentPeriods.length === totalPeriods;
                return {
                    'Student ID': student.Stud_ID || '',
                    'Student Name': student.Stud_Name || '',
                    'Section': student.Section || '',
                    'Admission No': student.AdmnNo || '',
                    'Mobile': student.MobileNumber || '',
                    'Status': isFullyAbsent ? 'Full Day' : 'Partial',
                    'Absent Periods': absentPeriods.map((period) => this.getPeriodLabel(period)).join(', '),
                };
            });
    },

    exportAbsenteesToExcel() {
        const XLSX = window.XLSX;
        if (!XLSX) {
            showToast('Excel export library not loaded.', 'error');
            return;
        }

        const rows = this.getCurrentAbsentRows();
        if (!rows.length) {
            showToast('No absent students available to export.', 'warning');
            return;
        }

        const worksheet = XLSX.utils.json_to_sheet(rows);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Absentees');
        const dateValue = document.getElementById('att-date').value || 'attendance';
        XLSX.writeFile(workbook, `absentees_${dateValue}.xlsx`);
        showToast('Absentees Excel exported successfully.');
    },

    getVisibleStudents() {
        const searchTerm = document.getElementById('student-search').value.trim().toLowerCase();
        const sortBy = document.getElementById('student-sort').value;
        const filterMode = document.getElementById('student-filter').value;

        const filtered = this.state.students.filter((student) => {
            const absentPeriods = this.state.studentPeriodsMap[student.Stud_ID] || [];
            if (filterMode === 'absent' && !absentPeriods.length) return false;
            if (filterMode === 'present' && absentPeriods.length) return false;

            if (!searchTerm) return true;
            const haystack = [
                student.Stud_Name,
                student.Stud_ID,
                student.Section,
                student.AdmnNo,
                student.MobileNumber,
            ]
                .map((value) => String(value || '').toLowerCase())
                .join(' ');
            return haystack.includes(searchTerm);
        });

        const sorted = [...filtered].sort((left, right) => {
            const leftValue = this.getSortValue(left, sortBy);
            const rightValue = this.getSortValue(right, sortBy);
            return leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
        });

        return sorted;
    },

    getSortValue(student, sortBy) {
        if (sortBy === 'admnno') return String(student.AdmnNo || '');
        if (sortBy === 'studentid') return String(student.Stud_ID || '');
        if (sortBy === 'mobile') return String(student.MobileNumber || '');
        return String(student.Stud_Name || '');
    },

    updateStatusPills() {
        const statusPill = document.getElementById('day-status-pill');
        statusPill.className = 'pill';
        if (this.state.isWorkingDay === true) {
            statusPill.textContent = `Working day (${this.getAvailablePeriods().length} period${this.getAvailablePeriods().length === 1 ? '' : 's'})`;
            statusPill.classList.add('working');
        } else if (this.state.isWorkingDay === false) {
            statusPill.textContent = 'Non-working day selected';
            statusPill.classList.add('nonworking');
        } else {
            statusPill.textContent = 'Day status not loaded';
        }

        const affectedStudents = Object.keys(this.state.studentPeriodsMap).length;
        const totalAbsentMarks = Object.values(this.state.studentPeriodsMap).reduce((sum, periods) => sum + periods.length, 0);
        document.getElementById('absent-count-pill').textContent = `Absent students: ${affectedStudents} | Period absences: ${totalAbsentMarks}`;
        document.getElementById('student-count-pill').textContent = `Students: ${this.state.students.length}`;
    },

    async saveAttendance() {
        const course = document.getElementById('att-course').value;
        const section = document.getElementById('att-section').value;
        const onDate = document.getElementById('att-date').value;
        const hours = Number(document.getElementById('att-hours').value || this.state.defaultHours);
        if (!course || !onDate) {
            showToast('Select date and class first. Section is optional.', 'error');
            return;
        }
        if (!this.state.students.length) {
            showToast('Load students for the selected date, class, and section first.', 'error');
            return;
        }
        const payload = {
            course,
            section,
            academic_year: this.state.academicYear || '',
            on_date: onDate,
            is_working_day: true,
            student_periods: this.state.studentPeriodsMap,
            hours,
        };
        const result = await apiClient.post('/student-attendance/save', payload);
        if (result.queued) {
            this.updateStatusPills();
            return result;
        }
        showToast(result.message || 'Attendance saved.');
        await this.loadDay();
        return result;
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

enhanceAttendance(attendanceApp);

document.addEventListener('DOMContentLoaded', async () => {
    await attendanceApp.init();
});
