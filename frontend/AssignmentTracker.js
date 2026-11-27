import { attachDocuments } from './common/drive-documents.js';
import { API_BASE, apiClient, showToast } from './common/common.js';

const assignmentTracker = {
    state: {
        meta: null,
        classwise: [],
        studentwise: [],
        activeAssignmentId: null,
        attachments: [],
        tab: "homework",
        allAssignments: [],
    },

    async init() {
        this.setTodayDefaults();
        await this.loadMeta();
        await this.loadMeta("", true);
        await this.loadStudentsForCreateForm();
        await this.loadClasswise();
        await this.loadStudentwise();
        this.bindEvents();
        document.querySelectorAll("[data-tab]").forEach(b => b.disabled = false);
        this.setTab("homework");
    },

    setTodayDefaults() {
        const today = this.today();
        const assignmentDateEl = document.getElementById('assignment-date');
        if (assignmentDateEl && !assignmentDateEl.value) assignmentDateEl.value = today;
    },

    today() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    },

    setTab(tab) {
        this.state.tab = tab;
        document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
        document.getElementById('create-panel').hidden = tab === 'submissions';
        document.getElementById('classwise-panel').hidden = tab === 'submissions';
        document.getElementById('submissions-panel').hidden = tab !== 'submissions';
        document.getElementById('list-heading').textContent = tab === 'goals' ? 'Year Goals & Milestones' : tab === 'planner' ? 'Learning Planner' : 'Classwise Homework';
        if (tab === 'goals') document.getElementById('assignment-period').value = 'year_goal';
        else if (document.getElementById('assignment-period').value === 'year_goal') document.getElementById('assignment-period').value = 'daily';
        this.renderClasswise();
    },

    async safeAction(button, action) {
        if (button.disabled) return;
        button.disabled = true;
        try { await action(); }
        catch (error) { showToast(error.message || 'Unable to save homework.', 'error'); }
        finally { button.disabled = false; }
    },

    bindEvents() {
        document.getElementById('save-reminders').addEventListener('click', e => this.safeAction(e.currentTarget, async () => {
            const response = await apiClient.put('/assignment-tracker/reminder-settings', {
                enabled: document.getElementById('reminders-enabled').value === '1',
                send_time: document.getElementById('reminders-time').value,
                timezone_name: document.getElementById('reminders-timezone').value.trim(),
            });
            showToast(response.message); await this.loadMeta();
        }));
        document.getElementById('review-status').addEventListener('change', () => this.renderStudentwise());
        document.getElementById('review-search').addEventListener('input', () => this.renderStudentwise());
        document.getElementById('review-assignment').addEventListener('change', e => this.loadStudentwise(Number(e.target.value) || null).catch(error => showToast(error.message, 'error')));
        document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => this.setTab(b.dataset.tab)));
        document.getElementById('scope-course').addEventListener('change', () => {
            this.populateSelect(document.getElementById('scope-section'), this.state.meta.sections_by_course?.[document.getElementById('scope-course').value] || [], 'Select section');
        });
        document.getElementById('save-scope').addEventListener('click', e => this.safeAction(e.currentTarget, async () => {
            const payload = Object.fromEntries(['username','course','section','subject'].map(k => [k === 'subject' ? 'subject_name' : k, document.getElementById(`scope-${k}`).value.trim()]));
            if (Object.values(payload).some(v => !v)) throw new Error('Choose a faculty username, class, section and subject.');
            const result = await apiClient.post('/assignment-tracker/teacher-scopes', payload);
            showToast(result.message); await this.loadMeta();
        }));
        document.getElementById('assignment-course').addEventListener('change', async () => {
            await this.loadMeta(document.getElementById('assignment-course').value, false);
            await this.loadStudentsForCreateForm();
        });

        document.getElementById('assignment-section').addEventListener('change', async () => {
            await this.loadStudentsForCreateForm();
        });
        document.getElementById('assignment-attachments')?.addEventListener('change', async (event) => {
            await this.handleAttachmentSelect(event);
        });

        document.getElementById('filter-course').addEventListener('change', async () => {
            await this.loadMeta(document.getElementById('filter-course').value, true);
        });

        document.getElementById('refresh-all-btn').addEventListener('click', async () => {
            await this.loadMeta();
            await this.loadStudentsForCreateForm();
            await this.loadClasswise();
            await this.loadStudentwise(this.state.activeAssignmentId);
        });

        document.getElementById('apply-filters-btn').addEventListener('click', async () => {
            await this.loadClasswise();
        });

        document.getElementById('create-assignment-btn').addEventListener('click', e => this.safeAction(e.currentTarget, () => this.createAssignment()));
    },

    async loadMeta(course = '', forFilters = false) {
        const endpoint = course ? `/assignment-tracker/meta?course=${encodeURIComponent(course)}` : '/assignment-tracker/meta';
        const result = await apiClient.get(endpoint);
        this.state.meta = result;
        const reminders = result.reminders;
        document.getElementById('reminder-settings').hidden = result.role !== 'admin';
        if (reminders) {
            document.getElementById('reminders-enabled').value = reminders.enabled ? '1' : '0';
            document.getElementById('reminders-time').value = reminders.send_time;
            document.getElementById('reminders-timezone').value = reminders.timezone_name;
            document.getElementById('reminder-status').textContent = reminders.last_run_at
                ? `Last automatic check: ${reminders.last_run_at} UTC | ${reminders.last_created} reminder(s) created in that check.`
                : 'Waiting for the first automatic check.';
        }
        const subjects = [...new Set((result.scopes || []).filter(r => r.academic_year === result.academic_year).map(r => r.subject_name))];
        document.getElementById('homework-subjects').innerHTML = subjects.map(v => `<option value="${this.escapeAttr(v)}"></option>`).join('');
        const targets = document.getElementById('assignment-targets');
        const selected = [...targets.selectedOptions].map(o => o.value);
        targets.innerHTML = '';
        for (const c of result.courses || []) for (const section of result.sections_by_course?.[c] || []) {
            const option = document.createElement('option'); option.value = JSON.stringify({course:c, section}); option.textContent = `${c} - ${section}`;
            option.selected = selected.includes(option.value); targets.appendChild(option);
        }
        document.getElementById('teacher-permissions').hidden = result.role !== 'admin';
        this.populateSelect(document.getElementById('scope-course'), result.courses || [], 'Select class');
        this.populateSelect(document.getElementById('scope-section'), result.sections_by_course?.[document.getElementById('scope-course').value] || [], 'Select section');
        document.getElementById('scope-list').innerHTML = (result.scopes || []).map(r => `<p>${this.escapeHtml(r.username)} | ${this.escapeHtml(r.academic_year)} | ${this.escapeHtml(r.course)} / ${this.escapeHtml(r.section)} | ${this.escapeHtml(r.subject_name)} ${result.role === 'admin' ? `<button class="btn-secondary" data-remove-scope="${r.id}">Remove</button>` : ''}</p>`).join('') || '<p>No teacher permissions assigned yet.</p>';
        document.querySelectorAll('[data-remove-scope]').forEach(b => b.addEventListener('click', () => this.safeAction(b, async () => { await apiClient.delete(`/assignment-tracker/teacher-scopes/${b.dataset.removeScope}`); await this.loadMeta(); })));

        this.populateSelect(
            document.getElementById(forFilters ? 'filter-course' : 'assignment-course'),
            result.courses || [],
            forFilters ? 'All Courses' : 'Select Course'
        );
        this.populateSelect(
            document.getElementById(forFilters ? 'filter-section' : 'assignment-section'),
            result.sections || [],
            forFilters ? 'All Sections' : 'Select Section'
        );

        if (!forFilters) {
            this.populateSelect(document.getElementById('assignment-status'), result.assignment_statuses || [], 'Select status');
            document.getElementById('assignment-status').value = 'assigned';
        } else {
            this.populateSelect(document.getElementById('filter-status'), result.assignment_statuses || [], 'All Statuses');
        }
    },

    populateSelect(select, items, blankLabel) {
        const previous = select.value;
        select.innerHTML = `<option value="">${blankLabel}</option>`;
        items.forEach((item) => {
            const option = document.createElement('option');
            option.value = item;
            option.textContent = item;
            select.appendChild(option);
        });
        if (items.includes(previous)) {
            select.value = previous;
        }
    },

    async loadStudentsForCreateForm() {
        const course = document.getElementById('assignment-course').value;
        const section = document.getElementById('assignment-section').value;
        const select = document.getElementById('assignment-students');

        select.innerHTML = '';
        if (!course || !section) return;

        const result = await apiClient.get(`/assignment-tracker/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
        (result.students || []).forEach((student) => {
            const option = document.createElement('option');
            option.value = student.Stud_ID;
            option.textContent = `${student.Stud_Name} (${student.Stud_ID})`;
            select.appendChild(option);
        });
    },

    async createAssignment() {
        const payload = {
            assignment_date: document.getElementById('assignment-date').value || null,
            subject_name: document.getElementById('assignment-subject').value.trim(),
            title: document.getElementById('assignment-title').value.trim(),
            course: document.getElementById('assignment-course').value,
            section: document.getElementById('assignment-section').value,
            due_date: document.getElementById('assignment-due-date').value || null,
            work_type: document.getElementById('assignment-work-type').value || 'homework',
            homework_text: document.getElementById('assignment-homework').value.trim(),
            classwork_text: document.getElementById('assignment-classwork').value.trim(),
            description: document.getElementById('assignment-description').value.trim(),
            teaching_plan: document.getElementById("assignment-teaching-plan").value.trim(),
            student_notes: document.getElementById('assignment-student-notes').value.trim(),
            status: document.getElementById('assignment-status').value || 'assigned',
            student_ids: [...document.getElementById('assignment-students').selectedOptions].map((option) => option.value),
            attachments: this.state.attachments,
            targets: [...document.getElementById('assignment-targets').selectedOptions].map(o => JSON.parse(o.value)),
            period: document.getElementById('assignment-period').value,
            repeat: document.getElementById('assignment-repeat').value,
            repeat_until: document.getElementById('assignment-repeat-until').value || null,
            goal_id: Number(document.getElementById('assignment-goal').value) || null,
        };

        if (!payload.assignment_date || !payload.subject_name || !payload.course || !payload.section || !(payload.homework_text || payload.teaching_plan || payload.student_notes)) {
            showToast('Assignment date, subject, class and section are required. Add homework, a teaching plan, or a shared daily note.', 'error');
            return;
        }

        if (!payload.student_ids.length) delete payload.student_ids;
        if (!payload.title) delete payload.title;

        const result = await apiClient.post('/assignment-tracker', payload);
        showToast(`Published ${result.task_count || 1} class task(s) for ${result.student_count} student assignments.`);

        document.getElementById('assignment-subject').value = '';
        document.getElementById('assignment-title').value = '';
        document.getElementById('assignment-due-date').value = '';
        document.getElementById('assignment-homework').value = '';
        document.getElementById('assignment-classwork').value = '';
        document.getElementById('assignment-description').value = '';
        document.getElementById('assignment-student-notes').value = '';
        document.getElementById('assignment-teaching-plan').value = '';
        document.getElementById('assignment-attachments').value = '';
        document.getElementById('assignment-attachment-preview').innerHTML = '';
        this.state.attachments = [];
        document.getElementById('assignment-work-type').value = 'homework';
        document.getElementById('assignment-status').value = 'assigned';
        document.getElementById('assignment-repeat').value = 'none';
        document.getElementById('assignment-repeat-until').value = '';
        this.setTodayDefaults();
        [...document.getElementById('assignment-students').options].forEach((option) => { option.selected = false; });

        await this.loadClasswise();
        await this.loadStudentwise(result.assignment_id);
    },

    async loadClasswise() {
        const params = new URLSearchParams();
        const course = document.getElementById('filter-course').value;
        const section = document.getElementById('filter-section').value;
        const status = document.getElementById('filter-status').value;

        if (course) params.set('course', course);
        if (section) params.set('section', section);
        if (status) params.set('status', status);

        const endpoint = `/assignment-tracker/classwise${params.toString() ? `?${params.toString()}` : ''}`;
        const result = await apiClient.get(endpoint);
        this.state.classwise = result.assignments || [];
        if (!course && !section && !status) this.state.allAssignments = this.state.classwise;
        const reviewSelect = document.getElementById('review-assignment'); const selectedReview = reviewSelect.value;
        reviewSelect.innerHTML = '<option value="">All assignments</option>';
        this.state.allAssignments.forEach(a => { const o = document.createElement('option'); o.value = a.id; o.textContent = `${a.title} | ${a.course}/${a.section} | ${a.assignment_date}`; reviewSelect.appendChild(o); }); reviewSelect.value = selectedReview;
        const goals = this.state.allAssignments.filter(a => a.period === 'year_goal');
        const goalSelect = document.getElementById('assignment-goal'); const previous = goalSelect.value;
        goalSelect.innerHTML = '<option value="">No linked goal</option>';
        goals.forEach(g => { const o = document.createElement('option'); o.value = g.id; o.textContent = `${g.title} | ${g.course}/${g.section} | ${g.subject_name}`; goalSelect.appendChild(o); }); goalSelect.value = previous;
        const rows = this.state.classwise, today = this.today();
        document.getElementById('homework-summary').textContent = `${rows.filter(a => a.due_date === today).length} due today | ${rows.filter(a => a.due_date < today && !['completed','reviewed'].includes(a.status)).length} overdue | ${this.state.studentwise.filter(a => a.status === 'submitted').length} awaiting review`;
        this.renderClasswise();
    },

    renderClasswise() {
        const tbody = document.querySelector('#classwise-table tbody');
        const subject = document.getElementById('filter-subject').value.trim().toLowerCase();
        const period = document.getElementById('filter-period').value;
        const from = document.getElementById('filter-from').value, to = document.getElementById('filter-to').value;
        const due = document.getElementById('filter-overdue').value;
        const rows = this.state.classwise.filter(a => {
            if (this.state.tab === 'goals' && a.period !== 'year_goal') return false;
            if (this.state.tab === 'homework' && a.period === 'year_goal') return false;
            if (subject && !String(a.subject_name).toLowerCase().includes(subject)) return false;
            if (period && a.period !== period) return false;
            if (from && a.assignment_date < from || to && a.assignment_date > to) return false;
            if (due === 'overdue' && !(a.due_date < this.today() && !['completed','reviewed'].includes(a.status))) return false;
            if (due === 'today' && a.due_date !== this.today()) return false;
            return true;
        });
        if (this.state.tab === 'planner') rows.sort((a,b) => String(a.assignment_date).localeCompare(String(b.assignment_date)));
        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="8">No assignments found for the selected filters.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map((item) => `
            <tr>
                <td>
                    <strong>${this.escapeHtml(item.assignment_date || item.created_at?.slice?.(0, 10) || '-')}</strong>
                    <div class="muted">Due: ${this.escapeHtml(item.due_date || '-')}</div>
                </td>
                <td>
                    <strong>${this.escapeHtml(item.subject_name || '-')}</strong>
                    <div class="muted">${this.escapeHtml((item.period || 'daily').replace('_',' '))} | ${this.escapeHtml(item.work_type || 'homework')}</div>
                </td>
                <td>
                    <strong>${this.escapeHtml(item.title || '')}</strong>
                    <div>${this.escapeHtml(item.homework_text || '-')}</div>
                    ${item.goal_id ? `<div class="muted">Milestone for goal #${item.goal_id}</div>` : ''}
                    ${item.due_date < this.today() && !['completed','reviewed'].includes(item.status) ? '<div style="color:#b91c1c">Overdue</div>' : ''}
                    ${item.teaching_plan ? `<div class="muted">Teaching plan: ${this.escapeHtml(item.teaching_plan)}</div>` : ''}
                    ${item.classwork_text ? `<div class="muted">Classwork: ${this.escapeHtml(item.classwork_text)}</div>` : ''}
                    ${item.student_notes ? `<div class="muted">Parent Note: ${this.escapeHtml(item.student_notes)}</div>` : ''}
                    ${this.renderAttachments(item.attachments || [])}
                </td>
                <td>${this.escapeHtml(item.course || '')} - ${this.escapeHtml(item.section || '')}</td>
                <td><span class="status-badge status-${item.status}">${this.formatStatus(item.status)}</span></td>
                <td>
                    Total: ${item.total_students || 0}<br>
                    Completed: ${item.completed_count || 0}<br>
                    Processing: ${item.processing_count || 0}
                </td>
                <td>${this.escapeHtml(item.assigned_by || '')}<br><span class="muted">${this.escapeHtml(item.assigned_by_role || '')}</span></td>
                <td class="mini-actions">
                    <button class="btn-secondary" onclick="assignmentTracker.viewAssignment(${item.id})">View Students</button>
                    <button class="btn-danger" onclick="assignmentTracker.deleteAssignment(${item.id})">Delete</button>
                </td>
            </tr>
        `).join('');
    },

    async loadStudentwise(assignmentId = null) {
        this.state.activeAssignmentId = assignmentId || null;
        document.getElementById("review-assignment").value = assignmentId || "";
        const params = new URLSearchParams();
        if (assignmentId) params.set('assignment_id', String(assignmentId));
        const endpoint = `/assignment-tracker/studentwise${params.toString() ? `?${params.toString()}` : ''}`;
        const result = await apiClient.get(endpoint);
        this.state.studentwise = result.trackers || [];
        const summary = document.getElementById('homework-summary');
        summary.textContent = summary.textContent.replace(/\d+ awaiting review/, `${this.state.studentwise.filter(a => a.status === 'submitted').length} awaiting review`);
        this.renderStudentwise();
    },

    renderStudentwise() {
        const tbody = document.querySelector('#studentwise-table tbody');
        const status = document.getElementById('review-status').value;
        const search = document.getElementById('review-search').value.trim().toLowerCase();
        const rows = this.state.studentwise.filter(r => (!status || r.status === status) && (!search || `${r.student_name} ${r.stud_id} ${r.title} ${r.subject_name}`.toLowerCase().includes(search)));
        const visibleRows = rows.slice(0, 100);
        document.getElementById('review-count').textContent = rows.length > 100
            ? `Showing 100 of ${rows.length} matching student records. Select an assignment or search to narrow the list.`
            : `${rows.length} matching student record(s).`;
        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="6">No student tracker rows found. Create an assignment or choose "View Students".</td></tr>';
            return;
        }

        const statusOptions = (this.state.meta?.assignment_statuses || []).map(
            (status) => `<option value="${status}">${this.formatStatus(status)}</option>`
        ).join('');

        tbody.innerHTML = visibleRows.map((row) => `
            <tr>
                <td>${this.escapeHtml(row.student_name || '')}<br><span class="muted">${this.escapeHtml(row.stud_id || '')}</span></td>
                <td>
                    <strong>${this.escapeHtml(row.subject_name || '')}</strong><div>${this.escapeHtml(row.title || '')}</div>
                    <div class="muted">${this.escapeHtml(row.assignment_date || '-')} | ${this.escapeHtml(row.work_type || 'homework')}</div>
                    <div>${this.escapeHtml(row.homework_text || '-')}</div>
                    ${this.renderAttachments(row.attachments || [])}
                    <div class="muted">${row.parent_seen_at ? `Seen: ${this.escapeHtml(String(row.parent_seen_at))}` : 'Not yet seen'}</div>
                    ${row.parent_notes ? `<div>Parent reply: ${this.escapeHtml(row.parent_notes)}</div>` : ''}
                    ${row.submission_attachments?.length ? '<strong>Submitted files</strong>' + this.renderAttachments(row.submission_attachments) : '<div class="muted">No submitted files</div>'}
                    ${row.submission_history?.length ? `<details><summary>Submission history (${row.submission_history.length})</summary>${row.submission_history.map(h => `<p>${this.escapeHtml(String(h.submitted_at))} | ${this.escapeHtml(h.notes || '')}</p>${this.renderAttachments(h.attachments)}`).join('')}</details>` : ''}
                    ${row.period === 'year_goal' ? `<label for="progress-${row.id}">Goal progress (%)</label><input id="progress-${row.id}" type="number" min="0" max="100" value="${Number(row.goal_progress) || 0}">` : ''}
                </td>
                <td>${this.escapeHtml(row.course || '')} - ${this.escapeHtml(row.section || '')}</td>
                <td>
                    <select class="compact-select" id="status-${row.id}">
                        ${statusOptions}
                    </select>
                </td>
                <td>
                    <input class="compact-input" id="remarks-${row.id}" type="text" value="${this.escapeAttr(row.teacher_feedback || '')}" placeholder="Teacher feedback">
                    ${row.last_updated_by?.startsWith?.('parent:') ? `<div class="muted">Updated by ${this.escapeHtml(row.last_updated_by)}</div>` : ''}
                    ${row.completed_at ? `<div class="muted">Completed: ${this.escapeHtml(String(row.completed_at).slice(0, 19))}</div>` : ''}
                </td>
                <td>
                    <button class="btn-primary" data-save-tracker="${row.id}" onclick="assignmentTracker.updateStudentStatus(${row.id})">Save</button>
                </td>
            </tr>
        `).join('');

        visibleRows.forEach((row) => {
            const statusSelect = document.getElementById(`status-${row.id}`);
            if (statusSelect) statusSelect.value = row.status || 'assigned';
        });
    },

    async updateStudentStatus(trackerId) {
        const button = document.querySelector(`[data-save-tracker="${trackerId}"]`);
        return this.safeAction(button, () => this.saveStudentStatus(trackerId));
    },
    async saveStudentStatus(trackerId) {
        const status = document.getElementById(`status-${trackerId}`).value;
        const remarks = document.getElementById(`remarks-${trackerId}`).value.trim();
        const goal_progress = document.getElementById(`progress-${trackerId}`)?.value;
        const result = await apiClient.put(`/assignment-tracker/student-status/${trackerId}`, { status, remarks, ...(goal_progress !== undefined ? {goal_progress: Number(goal_progress)} : {}) });
        showToast(result.message || 'Status updated.');
        await this.loadClasswise();
        await this.loadStudentwise(this.state.activeAssignmentId);
    },

    async viewAssignment(assignmentId) {
        document.getElementById("review-status").value = "";
        await this.loadStudentwise(assignmentId);
        this.setTab("submissions");
    },

    async deleteAssignment(assignmentId) {
        if (!window.confirm('Delete this assignment and all of its student tracker rows?')) return;
        const result = await apiClient.delete(`/assignment-tracker/${assignmentId}`);
        showToast(result.message || 'Assignment deleted.');
        if (this.state.activeAssignmentId === assignmentId) this.state.activeAssignmentId = null;
        await this.loadClasswise();
        await this.loadStudentwise(this.state.activeAssignmentId);
    },

    formatStatus(status) {
        return ({processing:'In progress',submitted:'Submitted',reviewed:'Reviewed',needs_correction:'Needs correction'})[status] || String(status || '').replaceAll('_', ' ');
    },

    async handleAttachmentSelect(event) {
        const files = Array.from(event.target.files || []);
        const preview = document.getElementById('assignment-attachment-preview');
        this.state.attachments = [];
        if (files.length > 5) {
            showToast('Maximum 5 attachments allowed.', 'error');
            event.target.value = '';
            if (preview) preview.innerHTML = '';
            return;
        }
        for (const file of files) {
            if (file.size > 2_500_000) {
                showToast(`${file.name} is larger than 2.5 MB.`, 'error');
                continue;
            }
            const dataUrl = await this.fileToDataUrl(file);
            this.state.attachments.push({
                name: file.name,
                mime: file.type || 'application/octet-stream',
                size: file.size,
                data_url: dataUrl,
            });
        }
        if (preview) {
            preview.innerHTML = this.state.attachments.map((file) => `
                <span class="attachment-pill"><i class="ph ph-paperclip"></i>${this.escapeHtml(file.name)}</span>
            `).join('');
        }
    },

    fileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
    },

    renderAttachments(attachments) {
        if (!attachments || !attachments.length) return '';
        return `
            <div class="attachment-list">
                ${attachments.map((file) => `
                    <a class="attachment-pill" href="${this.escapeAttr(file.download_url ? new URL(file.download_url, new URL(API_BASE, window.location.href)).href : '#')}" download="${this.escapeAttr(file.name || 'attachment')}">
                        <i class="ph ph-paperclip"></i>${this.escapeHtml(file.name || 'Attachment')}
                    </a>
                `).join('')}
            </div>
        `;
    },

    escapeHtml(value) {
        return String(value || '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    },

    escapeAttr(value) {
        return this.escapeHtml(value);
    },
};

document.addEventListener('DOMContentLoaded', async () => {
    try { await assignmentTracker.init(); } catch (error) { showToast(error.message || 'Unable to load homework.', 'error'); }
});

window.assignmentTracker = assignmentTracker;

attachDocuments({context:()=>({record_type:'class',course:document.getElementById('assignment-course')?.value||'',section:document.getElementById('assignment-section')?.value||'',subject:document.getElementById('assignment-subject')?.value||''}),categories:['learning_material'],title:'Learning materials | Drive'});
