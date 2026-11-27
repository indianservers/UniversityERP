import { apiClient, showToast } from './common/common.js';

const lessonPlanApp = {
    state: {
        meta: null,
        plans: [],
        summary: null,
        editingId: null,
        refreshHandle: null,
        myFacultyId: '',
    },

    initElements() {
        this.form = document.getElementById('lessonPlanForm');
        this.board = document.getElementById('lessonBoard');
        this.plannerLoader = document.getElementById('plannerLoader');
        this.boardLoader = document.getElementById('boardLoader');
        this.boardMetaNote = document.getElementById('boardMetaNote');
        this.heroAcademicYear = document.getElementById('heroAcademicYear');
        this.heroUser = document.getElementById('heroUser');

        this.planFaculty = document.getElementById('planFaculty');
        this.planDate = document.getElementById('planDate');
        this.planCourse = document.getElementById('planCourse');
        this.planSection = document.getElementById('planSection');
        this.planSubject = document.getElementById('planSubject');
        this.planPeriod = document.getElementById('planPeriod');
        this.planStartTime = document.getElementById('planStartTime');
        this.planEndTime = document.getElementById('planEndTime');
        this.planStatus = document.getElementById('planStatus');
        this.planMode = document.getElementById('planMode');
        this.planMethod = document.getElementById('planMethod');
        this.planAssessment = document.getElementById('planAssessment');
        this.planTopic = document.getElementById('planTopic');
        this.planChapter = document.getElementById('planChapter');
        this.planObjective = document.getElementById('planObjective');
        this.planActivity = document.getElementById('planActivity');
        this.planAids = document.getElementById('planAids');
        this.planNextAction = document.getElementById('planNextAction');
        this.planHomework = document.getElementById('planHomework');
        this.planRemarks = document.getElementById('planRemarks');

        this.filterFaculty = document.getElementById('filterFaculty');
        this.filterStatus = document.getElementById('filterStatus');
        this.filterCourse = document.getElementById('filterCourse');
        this.filterSection = document.getElementById('filterSection');
        this.filterDateFrom = document.getElementById('filterDateFrom');
        this.filterDateTo = document.getElementById('filterDateTo');
    },

    async init() {
        this.initElements();
        this.bindEvents();
        await this.loadMeta();
        await this.loadPlans();
        this.startAutoRefresh();
    },

    bindEvents() {
        this.form.addEventListener('submit', async (event) => {
            event.preventDefault();
            await this.savePlan();
        });

        document.getElementById('resetPlanBtn').addEventListener('click', () => this.resetForm());
        document.getElementById('applyFiltersBtn').addEventListener('click', async () => this.loadPlans());
        document.getElementById('clearFiltersBtn').addEventListener('click', async () => {
            this.clearFilters();
            await this.loadPlans();
        });
        document.getElementById('refreshBoardBtn').addEventListener('click', async () => this.loadPlans());
        document.getElementById('quickTodayBtn').addEventListener('click', async () => {
            const today = this.state.meta?.today || this.today();
            this.filterDateFrom.value = today;
            this.filterDateTo.value = today;
            await this.loadPlans();
        });
        document.getElementById('quickMyDeskBtn').addEventListener('click', async () => {
            if (!this.state.myFacultyId) {
                showToast('No matching faculty profile was found for this login.', 'error');
                return;
            }
            this.filterFaculty.value = this.state.myFacultyId;
            await this.loadPlans();
        });
        document.getElementById('quickOverdueBtn').addEventListener('click', async () => {
            this.filterDateTo.value = this.today();
            this.filterStatus.value = '';
            await this.loadPlans();
        });

        this.planFaculty.addEventListener('change', () => {
            this.refreshPlanSubjects();
            this.refreshPlanSections();
        });
        this.planCourse.addEventListener('change', () => this.refreshPlanSections());
        this.filterFaculty.addEventListener('change', () => this.refreshFilterSections());
        this.filterCourse.addEventListener('change', () => this.refreshFilterSections());
    },

    today() {
        return new Date().toISOString().split('T')[0];
    },

    showLoader(target, visible) {
        if (!target) return;
        target.classList.toggle('is-visible', Boolean(visible));
    },

    async loadMeta() {
        const meta = await apiClient.get('/lesson-plan/meta');
        this.state.meta = meta;
        this.state.myFacultyId = this.findLoggedInFacultyId(meta);

        this.heroAcademicYear.textContent = meta.academic_year || '-';
        this.heroUser.textContent = [meta.user?.username, meta.user?.role].filter(Boolean).join(' / ') || '-';

        this.populateFacultySelect(this.planFaculty, meta.faculty || [], 'Select Faculty');
        this.populateFacultySelect(this.filterFaculty, meta.faculty || [], 'All Faculty');
        this.populateSelect(this.planCourse, meta.courses || [], 'Select Class');
        this.populateSelect(this.filterCourse, meta.courses || [], 'All Classes');
        this.populateStatusSelect(this.planStatus, meta.plan_statuses || [], 'Select Plan Status');
        this.populateStatusSelect(this.filterStatus, meta.execution_statuses || [], 'All Statuses');
        this.populateSelect(this.planMode, meta.delivery_modes || [], 'Select Delivery Mode');
        this.populateSelect(this.planMethod, meta.teaching_methods || [], 'Select Teaching Method');

        this.planDate.value = meta.today || this.today();
        this.planStatus.value = 'planned';
        this.planMode.value = 'Offline';

        if (this.state.myFacultyId) {
            this.planFaculty.value = this.state.myFacultyId;
            this.filterFaculty.value = this.state.myFacultyId;
        }

        this.refreshPlanSubjects();
        this.refreshPlanSections();
        this.refreshFilterSections();
    },

    findLoggedInFacultyId(meta) {
        const username = String(meta?.user?.username || '').trim().toLowerCase();
        if (!username) return '';
        const facultyRows = meta?.faculty || [];
        const directMatch = facultyRows.find((row) => String(row.faculty_id || '').trim().toLowerCase() === username);
        if (directMatch) return directMatch.faculty_id;
        const emailMatch = facultyRows.find((row) => String(row.email || '').trim().toLowerCase() === username);
        return emailMatch?.faculty_id || '';
    },

    populateSelect(select, items, blankLabel, formatter = null) {
        const previous = select.value;
        select.innerHTML = `<option value="">${blankLabel}</option>`;
        items.forEach((item) => {
            const option = document.createElement('option');
            option.value = typeof item === 'string' ? item : item.value;
            option.textContent = formatter ? formatter(item) : (typeof item === 'string' ? item : item.label);
            select.appendChild(option);
        });
        if ([...select.options].some((option) => option.value === previous)) {
            select.value = previous;
        }
    },

    populateStatusSelect(select, items, blankLabel) {
        this.populateSelect(select, items, blankLabel, (item) => this.formatStatus(item.value || item));
    },

    populateFacultySelect(select, facultyRows, blankLabel) {
        const previous = select.value;
        select.innerHTML = `<option value="">${blankLabel}</option>`;
        facultyRows.forEach((faculty) => {
            const option = document.createElement('option');
            option.value = faculty.faculty_id;
            option.textContent = `${faculty.faculty_name}${faculty.designation ? ` - ${faculty.designation}` : ''}`;
            select.appendChild(option);
        });
        if ([...select.options].some((option) => option.value === previous)) {
            select.value = previous;
        }
    },

    getAllowedSections(course, facultyId) {
        const sectionsByCourse = this.state.meta?.sections_by_course || {};
        const baseSections = [...(sectionsByCourse[course] || [])];
        if (!facultyId) return baseSections;

        const assignments = this.state.meta?.assignments_by_faculty?.[facultyId] || [];
        const facultySections = assignments
            .filter((item) => item.course === course)
            .map((item) => item.section)
            .filter(Boolean);

        if (!facultySections.length) return baseSections;
        return baseSections.filter((section) => facultySections.includes(section));
    },

    refreshPlanSections() {
        const course = this.planCourse.value;
        const facultyId = this.planFaculty.value;
        const sections = course ? this.getAllowedSections(course, facultyId) : [];
        this.populateSelect(this.planSection, sections, 'Select Section');
    },

    refreshFilterSections() {
        const course = this.filterCourse.value;
        const facultyId = this.filterFaculty.value;
        const sections = course ? this.getAllowedSections(course, facultyId) : [];
        this.populateSelect(this.filterSection, sections, 'All Sections');
    },

    refreshPlanSubjects() {
        const facultyId = this.planFaculty.value;
        const subjects = facultyId ? (this.state.meta?.subjects_by_faculty?.[facultyId] || []) : [];
        const previous = this.planSubject.value;
        this.planSubject.innerHTML = '<option value="">Select Subject</option>';
        subjects.forEach((subject) => {
            const option = document.createElement('option');
            option.value = subject;
            option.textContent = subject;
            this.planSubject.appendChild(option);
        });
        const custom = document.createElement('option');
        custom.value = '__manual__';
        custom.textContent = 'Type Manually';
        this.planSubject.appendChild(custom);
        if ([...this.planSubject.options].some((option) => option.value === previous)) {
            this.planSubject.value = previous;
        }
    },

    getPlanPayload() {
        let subjectValue = this.planSubject.value;
        if (subjectValue === '__manual__') {
            subjectValue = window.prompt('Enter subject name', '')?.trim() || '';
        }
        return {
            faculty_id: this.planFaculty.value,
            lesson_date: this.planDate.value,
            course: this.planCourse.value,
            section: this.planSection.value,
            subject_name: subjectValue,
            topic: this.planTopic.value.trim(),
            chapter_name: this.planChapter.value.trim() || null,
            period_no: this.planPeriod.value ? Number(this.planPeriod.value) : null,
            planned_start_time: this.planStartTime.value || null,
            planned_end_time: this.planEndTime.value || null,
            plan_status: this.planStatus.value || 'planned',
            teaching_method: this.planMethod.value || null,
            delivery_mode: this.planMode.value || null,
            learning_objective: this.planObjective.value.trim() || null,
            planned_activity: this.planActivity.value.trim() || null,
            teaching_aids: this.planAids.value.trim() || null,
            assessment_mode: this.planAssessment.value.trim() || null,
            homework: this.planHomework.value.trim() || null,
            remarks: this.planRemarks.value.trim() || null,
            next_action: this.planNextAction.value.trim() || null,
        };
    },

    validatePayload(payload) {
        if (!payload.faculty_id || !payload.lesson_date || !payload.course || !payload.section || !payload.subject_name || !payload.topic) {
            showToast('Faculty, date, class, section, subject, and topic are required.', 'error');
            return false;
        }
        return true;
    },

    async savePlan() {
        const payload = this.getPlanPayload();
        if (!this.validatePayload(payload)) return;

        this.showLoader(this.plannerLoader, true);
        try {
            if (this.state.editingId) {
                await apiClient.put(`/lesson-plan/plans/${this.state.editingId}`, payload);
                showToast('Lesson plan updated.');
            } else {
                await apiClient.post('/lesson-plan/plans', payload);
                showToast('Lesson plan created.');
            }
            this.resetForm();
            await this.loadPlans();
        } finally {
            this.showLoader(this.plannerLoader, false);
        }
    },

    resetForm() {
        this.state.editingId = null;
        document.getElementById('plannerTitle').textContent = 'Create Lesson Plan';
        document.getElementById('savePlanBtn').textContent = 'Save Lesson Plan';
        this.form.reset();
        this.planDate.value = this.state.meta?.today || this.today();
        this.planStatus.value = 'planned';
        this.planMode.value = 'Offline';
        if (this.state.myFacultyId) this.planFaculty.value = this.state.myFacultyId;
        this.refreshPlanSubjects();
        this.refreshPlanSections();
    },

    clearFilters() {
        this.filterFaculty.value = this.state.myFacultyId || '';
        this.filterStatus.value = '';
        this.filterCourse.value = '';
        this.filterSection.value = '';
        this.filterDateFrom.value = '';
        this.filterDateTo.value = '';
        this.refreshFilterSections();
        this.boardMetaNote.textContent = 'Live lesson board reset to default filters.';
    },

    async loadPlans(silent = false) {
        if (!silent) this.showLoader(this.boardLoader, true);
        try {
            const params = new URLSearchParams();
            if (this.filterFaculty.value) params.set('faculty_id', this.filterFaculty.value);
            if (this.filterCourse.value) params.set('course', this.filterCourse.value);
            if (this.filterSection.value) params.set('section', this.filterSection.value);
            if (this.filterDateFrom.value) params.set('date_from', this.filterDateFrom.value);
            if (this.filterDateTo.value) params.set('date_to', this.filterDateTo.value);
            if (this.filterStatus.value) params.set('execution_status', this.filterStatus.value);

            const endpoint = `/lesson-plan/plans${params.toString() ? `?${params.toString()}` : ''}`;
            const result = await apiClient.get(endpoint);
            this.state.plans = result.plans || [];
            this.state.summary = result.summary || {};
            this.renderSummary(result.summary || {});
            this.renderBoard();
            const loadedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            this.boardMetaNote.textContent = `Showing ${this.state.plans.length} lesson plan(s). Last synced at ${loadedAt}.`;
        } finally {
            if (!silent) this.showLoader(this.boardLoader, false);
        }
    },

    renderSummary(summary) {
        document.getElementById('kpiTotal').textContent = summary.total || 0;
        document.getElementById('kpiToday').textContent = summary.today || 0;
        document.getElementById('kpiPending').textContent = summary.pending || 0;
        document.getElementById('kpiLive').textContent = summary.in_progress || 0;
        document.getElementById('kpiDone').textContent = summary.completed || 0;
        document.getElementById('kpiOverdue').textContent = summary.overdue || 0;
    },

    renderBoard() {
        if (!this.state.plans.length) {
            this.board.innerHTML = `
                <div class="empty">
                    <h3>No lesson plans found</h3>
                    <p>Create the first lesson plan or widen your class, faculty, or date filters.</p>
                </div>
            `;
            return;
        }

        this.board.innerHTML = this.state.plans.map((plan) => {
            const lastLog = plan.logs?.[0];
            return `
                <article class="lesson-card">
                    <div class="lesson-top">
                        <div>
                            <h3 class="lesson-title">${this.escapeHtml(plan.topic || '-')}</h3>
                            <div class="lesson-sub">${this.escapeHtml(plan.faculty_name || '-')} | ${this.escapeHtml(plan.subject_name || '-')} | ${this.escapeHtml(plan.course || '-')} - ${this.escapeHtml(plan.section || '-')}</div>
                        </div>
                        <div class="lesson-actions">
                            <span class="badge badge-plan">${this.formatStatus(plan.plan_status)}</span>
                            <span class="badge badge-${this.escapeHtml(plan.execution_status || 'pending')}">${this.formatStatus(plan.execution_status)}</span>
                            <button class="btn-ghost" type="button" onclick="window.lessonPlanApp.editPlan(${plan.id})">Edit</button>
                            <button class="btn-muted" type="button" onclick="window.lessonPlanApp.runExecutionAction(${plan.id}, 'note')">Add Note</button>
                            <button class="btn-danger" type="button" onclick="window.lessonPlanApp.deletePlan(${plan.id})">Delete</button>
                        </div>
                    </div>

                    <div class="lesson-meta">
                        <span><i class="ph ph-calendar"></i> ${this.escapeHtml(plan.lesson_date || '-')}</span>
                        <span><i class="ph ph-clock"></i> Period ${this.escapeHtml(plan.period_no || '-')}</span>
                        <span><i class="ph ph-timer"></i> ${this.escapeHtml(plan.planned_start_time || '-')} to ${this.escapeHtml(plan.planned_end_time || '-')}</span>
                        <span><i class="ph ph-chart-pie-slice"></i> Coverage ${Number(plan.coverage_percent || 0).toFixed(0)}%</span>
                        <span><i class="ph ph-monitor-play"></i> ${this.escapeHtml(plan.delivery_mode || '-')}</span>
                        <span><i class="ph ph-chalkboard-simple"></i> ${this.escapeHtml(plan.teaching_method || '-')}</span>
                    </div>

                    <div class="lesson-columns">
                        <div class="lesson-box">
                            <h3>Plan Details</h3>
                            <p><strong>Chapter:</strong> ${this.escapeHtml(plan.chapter_name || '-')}</p>
                            <p><strong>Objective:</strong> ${this.escapeHtml(plan.learning_objective || '-')}</p>
                            <p><strong>Activity:</strong> ${this.escapeHtml(plan.planned_activity || '-')}</p>
                            <p><strong>Teaching Aids:</strong> ${this.escapeHtml(plan.teaching_aids || '-')}</p>
                            <p><strong>Assessment:</strong> ${this.escapeHtml(plan.assessment_mode || '-')}</p>
                        </div>
                        <div class="lesson-box">
                            <h3>Execution & Follow-up</h3>
                            <p><strong>Homework:</strong> ${this.escapeHtml(plan.homework || '-')}</p>
                            <p><strong>Remarks:</strong> ${this.escapeHtml(plan.remarks || '-')}</p>
                            <p><strong>Next Action:</strong> ${this.escapeHtml(plan.next_action || '-')}</p>
                            <p><strong>Last Note:</strong> ${this.escapeHtml(plan.last_execution_note || '-')}</p>
                            <p><strong>Live Window:</strong> ${this.escapeHtml(plan.actual_start_time || '-')} to ${this.escapeHtml(plan.actual_end_time || '-')}</p>
                        </div>
                    </div>

                    <div class="toolbar">
                        <button class="btn" type="button" onclick="window.lessonPlanApp.runExecutionAction(${plan.id}, 'start')">Start Lesson</button>
                        <button class="btn-ghost" type="button" onclick="window.lessonPlanApp.runExecutionAction(${plan.id}, 'partial')">Mark Partial</button>
                        <button class="btn-muted" type="button" onclick="window.lessonPlanApp.runExecutionAction(${plan.id}, 'complete')">Mark Completed</button>
                        <button class="btn-danger" type="button" onclick="window.lessonPlanApp.runExecutionAction(${plan.id}, 'skip')">Skip / Cancel</button>
                    </div>

                    <div class="timeline">
                        ${(plan.logs || []).slice(0, 3).map((log) => `
                            <div class="timeline-item">
                                <strong>${this.formatStatus(log.execution_status)}</strong>
                                <span>${this.escapeHtml(log.logged_at || '-')} | Coverage ${Number(log.coverage_percent || 0).toFixed(0)}%</span>
                                <div>${this.escapeHtml(log.progress_note || log.remarks_snapshot || 'No note added')}</div>
                            </div>
                        `).join('') || `
                            <div class="timeline-item">
                                <strong>${this.formatStatus(plan.execution_status)}</strong>
                                <span>${this.escapeHtml(plan.updated_at || plan.created_at || '-')}</span>
                                <div>${this.escapeHtml(lastLog?.progress_note || 'No execution updates yet. Start the lesson to begin the live trace.')}</div>
                            </div>
                        `}
                    </div>
                </article>
            `;
        }).join('');
    },

    editPlan(planId) {
        const plan = this.state.plans.find((item) => item.id === planId);
        if (!plan) return;
        this.state.editingId = planId;
        document.getElementById('plannerTitle').textContent = 'Edit Lesson Plan';
        document.getElementById('savePlanBtn').textContent = 'Update Lesson Plan';

        this.planFaculty.value = plan.faculty_id || '';
        this.refreshPlanSubjects();
        this.planDate.value = plan.lesson_date || this.today();
        this.planCourse.value = plan.course || '';
        this.refreshPlanSections();
        this.planSection.value = plan.section || '';
        if ([...this.planSubject.options].some((option) => option.value === (plan.subject_name || ''))) {
            this.planSubject.value = plan.subject_name || '';
        } else {
            const option = document.createElement('option');
            option.value = plan.subject_name || '';
            option.textContent = plan.subject_name || '';
            this.planSubject.insertBefore(option, this.planSubject.lastElementChild);
            this.planSubject.value = plan.subject_name || '';
        }
        this.planPeriod.value = plan.period_no || '';
        this.planStartTime.value = plan.planned_start_time || '';
        this.planEndTime.value = plan.planned_end_time || '';
        this.planStatus.value = plan.plan_status || 'planned';
        this.planMode.value = plan.delivery_mode || 'Offline';
        this.planMethod.value = plan.teaching_method || '';
        this.planAssessment.value = plan.assessment_mode || '';
        this.planTopic.value = plan.topic || '';
        this.planChapter.value = plan.chapter_name || '';
        this.planObjective.value = plan.learning_objective || '';
        this.planActivity.value = plan.planned_activity || '';
        this.planAids.value = plan.teaching_aids || '';
        this.planNextAction.value = plan.next_action || '';
        this.planHomework.value = plan.homework || '';
        this.planRemarks.value = plan.remarks || '';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    async runExecutionAction(planId, action) {
        const plan = this.state.plans.find((item) => item.id === planId);
        if (!plan) return;

        let payload = null;
        if (action === 'start') {
            payload = {
                execution_status: 'in_progress',
                progress_note: 'Lesson started live from the execution board.',
                coverage_percent: Number(plan.coverage_percent || 0),
            };
        } else if (action === 'complete') {
            const note = window.prompt('Completion note', plan.last_execution_note || 'Lesson completed.');
            if (note === null) return;
            payload = {
                execution_status: 'completed',
                progress_note: note.trim() || 'Lesson completed.',
                coverage_percent: 100,
            };
        } else if (action === 'partial') {
            const coverage = window.prompt('Coverage percent', String(Math.max(10, Number(plan.coverage_percent || 60))));
            if (coverage === null) return;
            const note = window.prompt('Partial completion note', plan.last_execution_note || 'Partially completed and will continue next class.');
            if (note === null) return;
            payload = {
                execution_status: 'partially_completed',
                progress_note: note.trim() || 'Partially completed.',
                coverage_percent: Number(coverage) || Number(plan.coverage_percent || 0),
                next_action: window.prompt('Next action', plan.next_action || 'Continue next class') || plan.next_action || null,
            };
        } else if (action === 'skip') {
            const note = window.prompt('Reason for skip/cancel', plan.last_execution_note || 'Lesson skipped due to school activity.');
            if (note === null) return;
            payload = {
                execution_status: 'skipped',
                progress_note: note.trim() || 'Lesson skipped.',
                coverage_percent: Number(plan.coverage_percent || 0),
            };
        } else if (action === 'note') {
            const note = window.prompt('Execution note', plan.last_execution_note || '');
            if (note === null || !note.trim()) return;
            payload = {
                execution_status: plan.execution_status || 'pending',
                progress_note: note.trim(),
                coverage_percent: Number(plan.coverage_percent || 0),
            };
        }

        if (!payload) return;
        await apiClient.post(`/lesson-plan/plans/${planId}/execution`, payload);
        showToast('Lesson execution updated.');
        await this.loadPlans();
    },

    async deletePlan(planId) {
        if (!window.confirm('Delete this lesson plan and its execution trace?')) return;
        await apiClient.delete(`/lesson-plan/plans/${planId}`);
        showToast('Lesson plan deleted.');
        if (this.state.editingId === planId) this.resetForm();
        await this.loadPlans();
    },

    startAutoRefresh() {
        if (this.state.refreshHandle) {
            window.clearInterval(this.state.refreshHandle);
        }
        this.state.refreshHandle = window.setInterval(() => {
            this.loadPlans(true).catch(() => {});
        }, 45000);
    },

    formatStatus(value) {
        return String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
    },

    escapeHtml(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    },
};

document.addEventListener('DOMContentLoaded', async () => {
    await lessonPlanApp.init();
});

window.lessonPlanApp = lessonPlanApp;
