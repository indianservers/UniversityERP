import { apiClient, showToast } from './common/common.js';

document.addEventListener('DOMContentLoaded', () => {
    parentManager.init();
});

const parentManager = {
    init: async function() {
        this._assignSelected = new Set();
        this._selectedParents = new Set();
        this._studentCardMode = 'detailed';
        this._assignments = [];
        this._parentSort = { key: 'username', direction: 'asc' };
        this._expandedParents = new Set();
        this._parentSearch = '';
        this._parentSpecialFilter = '';
        this.setupTabs();
        this.setupMobileControls();
        this.setupCsvImportControls();
        this.setupParentListControls();
        this.setupCreateFormEnhancements();
        await this.fetchParents();
        await this.fetchStudents();
        await this.fetchAssignments();
        await this.loadOverview();
        this.renderStats();
    },

    fetchParents: async function() {
        try {
            const result = await apiClient.get('/parent/admin/parents');
            if (result.status === 'success') {
                this._parents = result.parents || [];
                this.renderParentSelect();
                this.renderParentPreview();

                this.renderParentsTable();
                this.renderParentsMobileList();
                this.renderStats();
            }
        } catch (e) {
            console.error('Failed to fetch parents', e);
        }
    },

    fetchStudents: async function() {
        try {
            const result = await apiClient.get('/parent/admin/students');
            if (result.status === 'success') {
                this._students = result.students || [];
                this.populateCreateStudentOptions();
                this.populateStudentFilters();
                this.bindAssignStudentFilters();
                this.renderClassCards();
                this.renderSectionControls();
                this.renderAssignStudentPicker();
                this.renderSelectedStudents();
            }
        } catch (e) {
            console.error('Failed to fetch students', e);
        }
    },

    fetchAssignments: async function() {
        try {
            const result = await apiClient.get('/parent/admin/assignments');
            if (result.status === 'success') {
                this._assignments = result.assignments || [];
                const table = document.getElementById('parents-table');
                const parentRows = {};
                result.assignments.forEach(a => {
                    if (!parentRows[a.parent_username]) parentRows[a.parent_username] = [];
                    parentRows[a.parent_username].push(`${a.stud_id || '-'}${a.Stud_Name ? ' (' + a.Stud_Name + ')' : ''}`);
                });
                // not used now, because parent listing already has assigned addresses; just do a refresh by calling fetchParents
                this.renderAssignStudentPicker();
                this.renderStats();
            }
        } catch (e) {
            console.error('Failed to fetch assignments', e);
        }
    },

    createParent: async function() {
        const stud_id = this.resolveCreateStudentId();

        if (!stud_id) {
            alert('Please enter a valid Student ID, student name, or parent mobile number.');
            return;
        }

        try {
            const reset_password_to_mobile = document.getElementById('parent-reset-to-mobile')?.checked !== false;
            const result = await apiClient.post('/parent/admin/parents/from-student-mobile', {
                stud_id,
                reset_password_to_mobile,
            });
            const feedback = document.getElementById('parent-create-feedback');
            if (result.status === 'success') {
                const syncedText = Number(result.synced_count || 0) > 1
                    ? ` Synced ${result.synced_count} students sharing this mobile number.`
                    : Number(result.synced_count || 0) === 1
                        ? ' Synced 1 student with this mobile number.'
                        : '';
                const createdText = result.created
                    ? `Parent login created. Username and first password: ${this.escapeHtml(result.mobile || result.username || '')}.${syncedText}`
                    : `Existing parent login synced: ${this.escapeHtml(result.username || '')}.${syncedText} ${result.password_reset_to_mobile ? 'Password reset to mobile number.' : 'Password was not reset.'}`;
                feedback.innerHTML = `${createdText} ${result.created ? '<button type="button" class="btn-outline-kendo" id="send-created-credentials">Send Credentials via SMS / Email</button>' : ''}`;
                feedback.querySelector('#send-created-credentials')?.addEventListener('click', () => this.sendLoginCredentials(result.username, result.initial_password || result.mobile));
                this.clearCreateForm();
                await this.fetchParents();
                await this.fetchAssignments();
                showToast(result.message || 'Parent login updated.', 'success');
            } else {
                feedback.innerText = result.detail || 'Create failed';
            }
        } catch (e) {
            console.error(e);
            document.getElementById('parent-create-feedback').innerText = e.message || 'Server error';
            showToast(e.message || 'Unable to create parent login.', 'error');
        }
    },

    sendLoginCredentials: async function(username, tempPassword) {
        if (!username || !tempPassword) {
            showToast('Credentials are not available for sending.', 'error');
            return;
        }
        try {
            const result = await apiClient.post('/parent/admin/parents/send-credentials', {
                parent_username: username,
                temp_password: tempPassword,
            });
            showToast(result.message || 'Login credentials queued.', 'success');
        } catch (error) {
            showToast(error.message || 'Unable to send login credentials.', 'error');
        }
    },

    assignStudentToParent: async function() {
        const parent = document.getElementById('assign-parent-select').value;
        const selectedStudents = [...(this._assignSelected || new Set())];
        const feedback = document.getElementById('assign-feedback');

        if (!parent || selectedStudents.length === 0) {
            feedback.innerText = 'Pick parent and at least one student first.';
            return;
        }

        try {
            const assignmentList = await apiClient.get('/parent/admin/assignments');
            const current = new Set((assignmentList.assignments || [])
                .filter(a => a.parent_username === parent)
                .map(a => String(a.stud_id)));
            const toAdd = selectedStudents.filter(studId => !current.has(String(studId)));
            const confirmed = await this.openAssignmentPreview(parent, selectedStudents.length, selectedStudents.length - toAdd.length);
            if (!confirmed) return;

            for (const studId of toAdd) {
                await apiClient.post('/parent/assign', { parent_username: parent, stud_id: studId });
            }

            const skipped = selectedStudents.length - toAdd.length;
            feedback.innerText = `${toAdd.length} assigned, ${skipped} already linked.`;
            showToast(`${toAdd.length} assigned, ${skipped} already linked.`, 'success');
            this._assignSelected.clear();
            this.renderAssignStudentPicker();
            this.renderSelectedStudents();
            await this.fetchParents();
        } catch (e) {
            console.error(e);
            feedback.innerText = 'Server error';
        }
    },

    deleteParentAssignment: async function(parentUsername) {
        try {
            // fetch assignments for this parent and delete each
            const assignmentList = await apiClient.get('/parent/admin/assignments');
            if (assignmentList.status === 'success') {
                const toDelete = assignmentList.assignments.filter(a => a.parent_username === parentUsername);
                const confirmed = await this.openTypedConfirmation({
                    title: 'Delete Student Links',
                    parentUsername,
                    assignedCount: toDelete.length,
                    message: 'This removes every linked student from this parent account. The parent account will remain active.',
                    confirmLabel: 'Delete Links',
                });
                if (!confirmed) return;
                for (let a of toDelete) {
                    await apiClient.delete(`/parent/admin/assignments/${a.id}`);
                }
                await this.fetchParents();
                return;
            }
        } catch (e) {
            console.error(e);
        }
    },

    openAssignmentPreview: function(parentUsername, selectedCount, alreadyLinkedCount) {
        const parent = (this._parents || []).find((row) => row.username === parentUsername);
        const parentName = parent ? this.getParentDisplayName(parent) : parentUsername;
        return new Promise((resolve) => {
            const modal = document.createElement('div');
            modal.className = 'modal-backdrop';
            modal.innerHTML = `
                <div class="modal-card">
                    <h4>Confirm Manual Exception Link</h4>
                    <p>This bypasses the normal mobile-number sync rule. Link ${selectedCount} student${selectedCount === 1 ? '' : 's'} to ${this.escapeHtml(parentName)} only when this parent account must access students with a different mobile number. ${alreadyLinkedCount} are already linked.</p>
                    <div class="modal-actions">
                        <button class="btn-outline-kendo" id="assign-preview-cancel">Cancel</button>
                        <button class="btn-kendo" id="assign-preview-confirm">Confirm Exception Link</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
            modal.querySelector('#assign-preview-cancel').onclick = () => { modal.remove(); resolve(false); };
            modal.querySelector('#assign-preview-confirm').onclick = () => { modal.remove(); resolve(true); };
        });
    },

    openSimpleConfirmation: function(title, message) {
        return new Promise((resolve) => {
            const modal = document.createElement('div');
            modal.className = 'modal-backdrop';
            modal.innerHTML = `
                <div class="modal-card">
                    <h4>${this.escapeHtml(title)}</h4>
                    <p>${this.escapeHtml(message)}</p>
                    <div class="modal-actions">
                        <button class="btn-outline-kendo" id="simple-cancel">Cancel</button>
                        <button class="btn-kendo" id="simple-confirm">Confirm</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
            modal.querySelector('#simple-cancel').onclick = () => { modal.remove(); resolve(false); };
            modal.querySelector('#simple-confirm').onclick = () => { modal.remove(); resolve(true); };
        });
    },

    setupTabs: function() {
        document.querySelectorAll('[data-parent-tab]').forEach((button) => {
            button.addEventListener('click', () => this.activateTab(button.dataset.parentTab));
        });
        this.activateTab('create');
    },

    activateTab: function(tabName) {
        document.querySelectorAll('[data-parent-tab]').forEach((button) => {
            button.classList.toggle('active', button.dataset.parentTab === tabName);
        });
        document.querySelectorAll('.parent-tab-group').forEach((group) => {
            group.classList.toggle('active', Boolean(group.querySelector(`[data-parent-tab="${tabName}"]`)));
        });
        document.querySelectorAll('[data-tab-panel]').forEach((panel) => {
            panel.classList.toggle('active', panel.dataset.tabPanel === tabName);
        });
        this._activeTab = tabName;
        if (tabName === 'unassign') this.renderUnassignTab();
        if (tabName === 'overview') this.loadOverview();
        if (tabName === 'requests') this.loadParentRequests();
        if (tabName === 'documents') this.loadParentDocuments();
        if (tabName === 'consents') this.loadParentConsents();
        if (tabName === 'profileChanges') this.loadParentProfileChanges();
        if (tabName === 'sessions') this.loadParentSessions();
        if (tabName === 'messages') this.loadSentMessages();
        if (tabName === 'audit') this.loadAuditLog();
        this.updateMobileActionBar();
    },

    setupMobileControls: function() {
        document.getElementById('mobile-selected-toggle')?.addEventListener('click', () => this.toggleMobileDrawer());
        document.getElementById('mobile-drawer-open')?.addEventListener('click', () => this.toggleMobileDrawer(true));
        document.getElementById('mobile-clear-all')?.addEventListener('click', () => this.clearAllSelectedStudents());
        document.getElementById('mobile-primary-action')?.addEventListener('click', () => {
            if (this._activeTab === 'create') this.createParent();
            else if (this._activeTab === 'assign') this.assignStudentToParent();
            else this.activateTab('create');
        });
    },

    setupCsvImportControls: function() {
        document.getElementById('download-parent-template')?.addEventListener('click', () => this.downloadParentCsvTemplate());
        document.getElementById('import-parent-csv')?.addEventListener('click', () => document.getElementById('parent-csv-input')?.click());
        document.getElementById('parent-csv-input')?.addEventListener('change', (event) => this.importParentCsv(event.target.files?.[0]));
    },

    setupParentListControls: function() {
        document.getElementById('parents-search')?.addEventListener('input', (event) => {
            this._parentSearch = event.target.value || '';
            this._parentSpecialFilter = '';
            this.renderParentsTable();
        });
        document.querySelectorAll('#parents-table th[data-sort-key]').forEach((th) => {
            th.addEventListener('click', () => this.sortParentsBy(th.dataset.sortKey));
        });
        document.getElementById('export-parent-csv')?.addEventListener('click', () => this.exportParentsCsv(this.getVisibleParents()));
        document.getElementById('select-all-parents')?.addEventListener('change', (event) => {
            const visible = this.getVisibleParents();
            if (event.target.checked) visible.forEach((parent) => this._selectedParents.add(parent.username));
            else visible.forEach((parent) => this._selectedParents.delete(parent.username));
            this.renderParentsTable();
        });
        document.getElementById('apply-bulk-parent-action')?.addEventListener('click', () => this.applyBulkParentAction());
        document.getElementById('send-bulk-parent-message')?.addEventListener('click', () => this.sendBulkParentMessage());
        document.getElementById('refresh-parent-sessions')?.addEventListener('click', () => this.loadParentSessions());
        document.getElementById('revoke-parent-access')?.addEventListener('click', () => this.revokeParentAccess());
        document.getElementById('stat-no-mobile-card')?.addEventListener('click', () => {
            this._parentSpecialFilter = 'no-mobile';
            document.getElementById('parents-search').value = '';
            this._parentSearch = '';
            this.activateTab('parents');
            this.renderParentsTable();
        });
    },

    setupCreateFormEnhancements: function() {
        document.getElementById('parent-student-id')?.addEventListener('input', () => this.updateCreateStudentPreview());
        document.getElementById('parent-student-id')?.addEventListener('blur', () => this.updateCreateStudentPreview());
    },

    normalizeMobile: function(value) {
        return String(value || '').replace(/\D+/g, '');
    },

    getStudentMobile: function(student) {
        return this.normalizeMobile(student?.MobileNumber || student?.Mobile || student?.MobileNo || student?.mobile_number || student?.mobile || '');
    },

    getStudentSearchText: function(student) {
        return [
            student?.Stud_ID,
            student?.Stud_Name,
            student?.AdmissionNo,
            student?.Admission_No,
            student?.PEN,
            student?.Course,
            student?.Section,
            this.getStudentMobile(student),
        ].map((value) => String(value || '').toLowerCase()).join(' ');
    },

    findCreateStudent: function(rawValue) {
        const raw = String(rawValue || '').trim();
        if (!raw) return null;
        const rawLower = raw.toLowerCase();
        const mobile = this.normalizeMobile(raw);
        const students = this._students || [];
        return students.find((student) => String(student.Stud_ID || '').trim().toLowerCase() === rawLower)
            || (mobile.length >= 6 ? students.find((student) => this.getStudentMobile(student) === mobile) : null)
            || students.find((student) => String(student.Stud_Name || '').trim().toLowerCase() === rawLower)
            || students.find((student) => this.getStudentSearchText(student).includes(rawLower));
    },

    getStudentsByMobile: function(mobile) {
        const normalized = this.normalizeMobile(mobile);
        if (!normalized) return [];
        return (this._students || []).filter((student) => this.getStudentMobile(student) === normalized);
    },

    populateCreateStudentOptions: function() {
        const list = document.getElementById('parent-student-options');
        if (!list) return;
        const studentOptions = (this._students || []).slice(0, 800).map((student) => {
            const id = String(student.Stud_ID || '').trim();
            const mobile = this.getStudentMobile(student);
            const label = `${student.Stud_Name || 'Student'} | ${student.Course || '-'} ${student.Section || '-'} | ${mobile || 'No mobile'}`;
            return `<option value="${this.escapeAttribute(id)}" label="${this.escapeAttribute(label)}"></option>`;
        });
        const mobileOptions = [...new Set((this._students || []).map((student) => this.getStudentMobile(student)).filter(Boolean))]
            .slice(0, 500)
            .map((mobile) => {
                const count = this.getStudentsByMobile(mobile).length;
                return `<option value="${this.escapeAttribute(mobile)}" label="${this.escapeAttribute(`Parent mobile | ${count} student${count === 1 ? '' : 's'}`)}"></option>`;
            });
        list.innerHTML = studentOptions.concat(mobileOptions).join('');
        this.updateCreateStudentPreview();
    },

    resolveCreateStudentId: function() {
        const raw = String(document.getElementById('parent-student-id')?.value || '').trim();
        if (!raw) return '';
        const student = this.findCreateStudent(raw);
        return String((student && student.Stud_ID) || '').trim();
    },

    updateCreateStudentPreview: function() {
        const preview = document.getElementById('parent-mobile-preview');
        const warning = document.getElementById('duplicate-mobile-warning');
        const matchPreview = document.getElementById('mobile-match-preview');
        if (!preview) return;
        const raw = String(document.getElementById('parent-student-id')?.value || '').trim();
        const student = this.findCreateStudent(raw);
        const studId = student?.Stud_ID || '';
        const mobile = this.getStudentMobile(student);
        const matchedStudents = this.getStudentsByMobile(mobile);
        preview.value = student
            ? `${mobile || 'No mobile'}${student.Stud_Name ? ' - ' + student.Stud_Name : ''}`
            : '';
        if (!warning) return;
        const existing = mobile ? (this._parents || []).find((parent) => String(parent.username || '') === mobile || this.normalizeMobile(parent.mobile1 || '') === mobile) : null;
        warning.classList.toggle('active', Boolean(raw));
        if (!raw) {
            warning.textContent = '';
        } else if (!student) {
            warning.textContent = 'No active student found for this Student ID, name, or mobile number.';
        } else if (!mobile) {
            warning.textContent = 'This student has no mobile number. Add student mobile before creating parent login.';
        } else if (existing) {
            warning.textContent = `Mobile login already exists for ${this.getParentDisplayName(existing)}. Sync will attach all students sharing ${mobile} to that parent account.`;
        } else {
            warning.textContent = `New parent login will use ${mobile} as username and first password.`;
        }
        this.renderMobileMatchPreview(matchPreview, mobile, matchedStudents);
    },

    renderMobileMatchPreview: function(container, mobile, students) {
        if (!container) return;
        const rows = students || [];
        container.classList.toggle('active', Boolean(mobile));
        if (!mobile) {
            container.innerHTML = '';
            return;
        }
        container.innerHTML = `
            <div class="mobile-match-head">
                <strong>Students that will be visible to this parent</strong>
                <span><i class="ph ph-device-mobile"></i> ${this.escapeHtml(mobile)} | ${rows.length} student${rows.length === 1 ? '' : 's'}</span>
            </div>
            <div class="mobile-match-list">
                ${rows.length ? rows.map((student) => `
                    <div class="mobile-match-student">
                        <span class="student-avatar">${this.escapeHtml(this.getStudentInitials(student))}</span>
                        <div>
                            <strong>${this.escapeHtml(student.Stud_Name || 'Unnamed Student')}</strong>
                            <span>ID ${this.escapeHtml(student.Stud_ID || '-')} | ${this.escapeHtml(student.Course || '-')} ${this.escapeHtml(student.Section || '')}</span>
                        </div>
                    </div>
                `).join('') : '<div class="student-picker-empty">No active students found for this mobile.</div>'}
            </div>
        `;
    },

    downloadParentCsvTemplate: function() {
        const rows = [
            ['stud_id'],
            ['STU001'],
        ];
        const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'parent_mobile_login_import_template.csv';
        link.click();
        URL.revokeObjectURL(link.href);
    },

    importParentCsv: async function(file) {
        const input = document.getElementById('parent-csv-input');
        const summary = document.getElementById('parent-import-summary');
        if (!file) return;
        try {
            const text = await file.text();
            const rows = this.parseCsv(text);
            if (rows.length < 2) throw new Error('CSV has no data rows.');
            const headers = rows[0].map((value) => String(value || '').trim().toLowerCase());
            const studIdIndex = headers.findIndex((key) => ['stud_id', 'student_id', 'studentid'].includes(key));
            if (studIdIndex < 0) throw new Error('Missing required column: stud_id');
            const studIds = [...new Set(rows.slice(1)
                .filter((row) => row.some((cell) => String(cell || '').trim()))
                .map((row) => String(row[studIdIndex] || '').trim())
                .filter(Boolean))];
            if (!studIds.length) throw new Error('No student IDs found.');
            const proceed = await this.openSimpleConfirmation('Import Parent Mobile Logins', `Create or map parent logins for ${studIds.length} student(s)?`);
            if (!proceed) return;
            let created = 0;
            let mapped = 0;
            const skipped = [];
            for (const stud_id of studIds) {
                try {
                    const result = await apiClient.post('/parent/admin/parents/from-student-mobile', { stud_id });
                    if (result.created) created += 1;
                    if (result.mapped) mapped += 1;
                } catch (error) {
                    skipped.push({ stud_id, reason: error.message || 'Failed' });
                }
            }
            summary.classList.add('active');
            summary.innerHTML = `
                Imported: ${created} new parent login(s), ${mapped} student link(s).
                ${skipped.length ? `<br>Skipped warnings: ${this.escapeHtml(skipped.slice(0, 5).map((item) => `${item.stud_id}: ${item.reason}`).join(' | '))}${skipped.length > 5 ? ' ...' : ''}` : ''}
            `;
            showToast('Parent mobile login import complete.', skipped.length ? 'info' : 'success');
            await this.fetchParents();
            await this.fetchAssignments();
        } catch (error) {
            summary.classList.add('active');
            summary.textContent = error.message || 'Unable to import CSV.';
            showToast(error.message || 'Unable to import CSV.', 'error');
        } finally {
            if (input) input.value = '';
        }
    },

    parseCsv: function(text) {
        const rows = [];
        let row = [];
        let cell = '';
        let inQuotes = false;
        for (let i = 0; i < text.length; i += 1) {
            const char = text[i];
            const next = text[i + 1];
            if (char === '"' && inQuotes && next === '"') {
                cell += '"';
                i += 1;
            } else if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                row.push(cell);
                cell = '';
            } else if ((char === '\n' || char === '\r') && !inQuotes) {
                if (char === '\r' && next === '\n') i += 1;
                row.push(cell);
                rows.push(row);
                row = [];
                cell = '';
            } else {
                cell += char;
            }
        }
        row.push(cell);
        rows.push(row);
        return rows.filter((items) => items.some((item) => String(item || '').trim()));
    },

    csvRowToParent: function(headers, row) {
        const get = (key) => String(row[headers.indexOf(key)] || '').trim();
        const studIds = get('stud_ids')
            .split(/[;|]/)
            .map((value) => value.trim())
            .filter(Boolean);
        return {
            username: get('username'),
            password: get('password'),
            first_name: get('first_name'),
            middle_name: get('middle_name'),
            last_name: get('last_name'),
            email: get('email'),
            mobile1: get('mobile1'),
            mobile2: get('mobile2'),
            address: get('address'),
            stud_ids: studIds,
            relationship_type: get('relationship_type') || 'Guardian',
        };
    },

    exportParentsCsv: function(parents) {
        const rows = [
            ['name', 'username', 'relationship', 'mobiles', 'email', 'address', 'assigned_student_count', 'last_login', 'status'],
            ...(parents || []).map((parent) => [
                this.getParentDisplayName(parent),
                parent.username || '',
                parent.relationship_type || 'Guardian',
                `${parent.mobile1 || ''}${parent.mobile2 ? ', ' + parent.mobile2 : ''}`,
                parent.email || '',
                parent.address || '',
                (parent.assigned_students || []).length,
                parent.last_login_at ? new Date(Number(parent.last_login_at) * 1000).toLocaleString() : 'Never',
                Number(parent.is_active ?? 1) === 1 ? 'Active' : 'Inactive',
            ]),
        ];
        const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'parents_export.csv';
        link.click();
        URL.revokeObjectURL(link.href);
    },

    applyBulkParentAction: async function() {
        const action = document.getElementById('bulk-parent-action')?.value || '';
        const selected = [...this._selectedParents];
        if (!action || !selected.length) {
            showToast('Select parents and a bulk action first.', 'error');
            return;
        }
        if (action === 'export') {
            this.exportParentsCsv((this._parents || []).filter((parent) => this._selectedParents.has(parent.username)));
            return;
        }
        if (action === 'reset') {
            await apiClient.post('/parent/admin/parents/bulk-reset-passwords', { parent_usernames: selected });
            showToast('Selected parent passwords reset.', 'success');
            return;
        }
        if (action === 'delete') {
            const confirmed = await this.openTypedConfirmation({
                title: 'Delete Selected Parents',
                parentUsername: 'DELETE',
                assignedCount: selected.length,
                message: `This deletes ${selected.length} selected parent account(s). Type DELETE to continue.`,
                confirmLabel: 'Delete Selected',
            });
            if (!confirmed) return;
            for (const username of selected) {
                await apiClient.delete(`/parent/admin/parents/${encodeURIComponent(username)}`);
            }
            this._selectedParents.clear();
            showToast('Selected parents deleted.', 'success');
            await this.fetchParents();
        }
    },

    generateParentUsername: function() {
        const first = document.getElementById('parent-first-name')?.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'parent';
        const last = document.getElementById('parent-last-name')?.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || '';
        const taken = new Set((this._parents || []).map((parent) => String(parent.username || '').toLowerCase()));
        const base = last ? `${first}.${last}` : first;
        let candidate = base;
        let index = new Date().getFullYear();
        while (taken.has(candidate.toLowerCase())) {
            candidate = `${first}${last ? last[0] : ''}${index}`;
            index += 1;
        }
        document.getElementById('parent-username').value = candidate;
    },

    renderPasswordStrength: function() {
        const value = document.getElementById('parent-password')?.value || '';
        let score = 0;
        if (value.length >= 6) score += 1;
        if (value.length >= 10) score += 1;
        if (/\d/.test(value)) score += 1;
        if (/[^A-Za-z0-9]/.test(value)) score += 1;
        const bar = document.getElementById('password-strength');
        if (bar) bar.className = `password-strength score-${Math.min(4, score)}`;
    },

    toggleCreatePassword: function() {
        const input = document.getElementById('parent-password');
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
    },

    checkDuplicateMobile: function() {
        const value = document.getElementById('parent-mobile1')?.value.trim() || '';
        const warning = document.getElementById('duplicate-mobile-warning');
        if (!warning) return;
        const match = value && (this._parents || []).find((parent) => String(parent.mobile1 || '').trim() === value);
        warning.classList.toggle('active', Boolean(match));
        warning.textContent = match ? `Mobile number already exists for ${this.getParentDisplayName(match)} (${match.username}).` : '';
    },

    updateMobileActionBar: function() {
        const primary = document.getElementById('mobile-primary-action');
        if (!primary) return;
        if (this._activeTab === 'create') primary.innerText = 'Sync Login';
        else if (this._activeTab === 'assign') primary.innerText = 'Confirm Exception';
        else primary.innerText = 'Mobile Login Sync';
    },

    toggleMobileDrawer: function(forceOpen = null) {
        const drawer = document.getElementById('mobile-selected-drawer');
        if (!drawer) return;
        drawer.classList.toggle('open', forceOpen === null ? !drawer.classList.contains('open') : Boolean(forceOpen));
    },

    renderStats: function() {
        const parents = this._parents || [];
        const linkedStudents = new Set();
        parents.forEach((parent) => (parent.assigned_students || []).forEach((id) => linkedStudents.add(String(id))));
        const unlinkedParents = parents.filter((parent) => !(parent.assigned_students || []).length).length;
        const now = Date.now() / 1000;
        const activeParents = parents.filter((parent) => Number(parent.last_login_at || 0) && now - Number(parent.last_login_at || 0) <= 30 * 86400).length;
        const noMobile = parents.filter((parent) => !String(parent.mobile1 || '').trim()).length;
        const avg = parents.length ? (linkedStudents.size / parents.length).toFixed(1) : '0';
        this.setText('stat-total-parents', parents.length);
        this.setText('stat-linked-students', linkedStudents.size);
        this.setText('stat-unlinked-parents', unlinkedParents);
        this.setText('stat-active-parents', activeParents);
        this.setText('stat-no-mobile', noMobile);
        this.setText('stats-ratio', `Avg ${avg} students per parent account`);
    },

    getVisibleParents: function() {
        const q = String(this._parentSearch || '').trim().toLowerCase();
        const parents = (this._parents || []).filter((parent) => {
            if (this._parentSpecialFilter === 'no-mobile' && String(parent.mobile1 || '').trim()) return false;
            const text = `${parent.username || ''} ${this.getParentDisplayName(parent)} ${parent.mobile1 || ''} ${parent.mobile2 || ''} ${parent.email || ''}`.toLowerCase();
            return !q || text.includes(q);
        });
        const key = this._parentSort.key;
        const dir = this._parentSort.direction === 'desc' ? -1 : 1;
        return parents.sort((a, b) => this.getParentSortValue(a, key).localeCompare(this.getParentSortValue(b, key), undefined, { numeric: true, sensitivity: 'base' }) * dir);
    },

    getParentSortValue: function(parent, key) {
        if (key === 'name') return this.getParentDisplayName(parent);
        if (key === 'mobile') return parent.mobile1 || parent.mobile2 || '';
        if (key === 'email') return parent.email || '';
        if (key === 'assigned_count') return String((parent.assigned_students || []).length).padStart(6, '0');
        if (key === 'last_login') return String(parent.last_login_at || 0).padStart(12, '0');
        return parent.username || '';
    },

    sortParentsBy: function(key) {
        this._parentSort = {
            key,
            direction: this._parentSort.key === key && this._parentSort.direction === 'asc' ? 'desc' : 'asc',
        };
        this.renderParentsTable();
    },

    renderParentsTable: function() {
        const tbody = document.querySelector('#parents-table tbody');
        if (!tbody) return;
        document.querySelectorAll('#parents-table th[data-sort-key]').forEach((th) => {
            th.classList.toggle('active', th.dataset.sortKey === this._parentSort.key);
            th.classList.toggle('asc', th.dataset.sortKey === this._parentSort.key && this._parentSort.direction === 'asc');
            th.classList.toggle('desc', th.dataset.sortKey === this._parentSort.key && this._parentSort.direction === 'desc');
        });
        const visible = this.getVisibleParents();
        tbody.innerHTML = visible.map((p) => this.renderParentRow(p)).join('');
        const selectAll = document.getElementById('select-all-parents');
        if (selectAll) selectAll.checked = visible.length > 0 && visible.every((p) => this._selectedParents.has(p.username));
    },

    renderParentRow: function(p) {
        const name = this.getParentDisplayName(p);
        const mobiles = `${p.mobile1 || ''}${p.mobile2 ? ', ' + p.mobile2 : ''}` || '-';
        const safeUsername = this.escapeAttribute(p.username || '');
        const checked = this._selectedParents.has(p.username) ? 'checked' : '';
        const expanded = this._expandedParents.has(p.username);
        const statusActive = Number(p.is_active ?? 1) === 1;
        return `<tr data-parent-username="${safeUsername}" onclick="parentManager.handleParentRowClick(event, '${safeUsername}')">
            <td><input type="checkbox" data-parent-check="${safeUsername}" ${checked} onclick="parentManager.toggleParentSelection(event, '${safeUsername}')"></td>
            <td>${this.escapeHtml(p.username || '-')}</td>
            <td data-edit-field="name" ondblclick="parentManager.startInlineEdit(event, '${safeUsername}', 'name')">${this.escapeHtml(name || '-')}</td>
            <td>${this.escapeHtml(p.relationship_type || 'Guardian')}</td>
            <td data-edit-field="mobile" ondblclick="parentManager.startInlineEdit(event, '${safeUsername}', 'mobile')">${this.escapeHtml(mobiles)}</td>
            <td data-edit-field="email" ondblclick="parentManager.startInlineEdit(event, '${safeUsername}', 'email')">${this.escapeHtml(p.email || '-')}</td>
            <td>${this.escapeHtml(p.address || '-')}</td>
            <td>${this.renderLastLoginPill(p)}</td>
            <td><button type="button" class="status-pill ${statusActive ? 'active' : 'inactive'}" onclick="parentManager.toggleParentStatus(event, '${safeUsername}')">${statusActive ? 'Active' : 'Inactive'}</button></td>
            <td>${this.renderAssignedStudentsCell(p, expanded)}</td>
            <td data-row-actions>
                <div class="row-action-wrap">
                    <button type="button" class="btn-outline-kendo row-menu-toggle" onclick="parentManager.toggleRowMenu(this)">Actions</button>
                    <div class="row-action-menu">
                        <button class="btn-outline-kendo" onclick="parentManager.openEditParent('${safeUsername}')">Edit</button>
                        <button class="btn-outline-kendo" onclick="parentManager.openManageStudents('${safeUsername}')">Manage</button>
                        <button class="btn-outline-kendo" onclick="parentManager.resetPassword('${safeUsername}')">Reset Password</button>
                        <button class="btn-danger-kendo" onclick="parentManager.deleteParent('${safeUsername}')">Delete</button>
                    </div>
                </div>
            </td>
        </tr>`;
    },

    renderParentSelect: function() {
        const parentSelect = document.getElementById('assign-parent-select');
        if (!parentSelect) return;
        const query = (document.getElementById('assign-parent-search')?.value || '').trim().toLowerCase();
        const parents = (this._parents || []).filter((parent) => {
            const text = `${parent.username || ''} ${parent.first_name || ''} ${parent.middle_name || ''} ${parent.last_name || ''} ${parent.mobile1 || ''} ${parent.mobile2 || ''}`.toLowerCase();
            return !query || text.includes(query);
        });
        const previous = parentSelect.value;
        parentSelect.innerHTML = '<option value="">Select Parent</option>' +
            parents.map((p) => {
                const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.username || '';
                const mobile = p.mobile1 ? ` - ${p.mobile1}` : '';
                return `<option value="${this.escapeAttribute(p.username)}">${this.escapeHtml(name)} (${this.escapeHtml(p.username || '')})${this.escapeHtml(mobile)}</option>`;
            }).join('');
        if ([...parentSelect.options].some((option) => option.value === previous)) parentSelect.value = previous;
    },

    renderParentPreview: function() {
        const preview = document.getElementById('assign-parent-preview');
        const username = document.getElementById('assign-parent-select')?.value || '';
        if (!preview) return;
        const parent = (this._parents || []).find((p) => p.username === username);
        if (!parent) {
            preview.classList.remove('active');
            preview.innerHTML = '';
            return;
        }
        const name = `${parent.first_name || ''} ${parent.middle_name || ''} ${parent.last_name || ''}`.trim() || parent.username;
        const mobiles = `${parent.mobile1 || '-'}${parent.mobile2 ? ', ' + parent.mobile2 : ''}`;
        preview.classList.add('active');
        preview.innerHTML = `<strong>${this.escapeHtml(name)}</strong>
            <span>Username: ${this.escapeHtml(parent.username || '-')}</span>
            <span>Mobile: ${this.escapeHtml(mobiles)}</span>
            <span>Students linked: ${(parent.assigned_students || []).length}</span>`;
    },

    renderLastLoginPill: function(parent) {
        const ts = Number(parent.last_login_at || 0);
        if (!ts) return '<span class="login-pill red">Never</span>';
        const days = Math.floor((Date.now() / 1000 - ts) / 86400);
        const tone = days < 7 ? 'green' : (days <= 30 ? 'amber' : 'red');
        return `<span class="login-pill ${tone}">${this.escapeHtml(new Date(ts * 1000).toLocaleDateString())}</span>`;
    },

    renderAssignedStudentsCell: function(parent, expanded) {
        const count = (parent.assigned_students || []).length;
        const rows = expanded ? `<div class="assigned-expanded">
            ${this.getLinkedStudentDetails(parent).map((student) => {
                const assignment = (this._assignments || []).find((row) => row.parent_username === parent.username && String(row.stud_id) === String(student.Stud_ID));
                return `<div class="assigned-expanded-row">
                    <span>${this.escapeHtml(student.Stud_Name || student.Stud_ID || '')}<br><small>${this.escapeHtml(student.Stud_ID || '')}</small></span>
                    ${assignment ? `<button type="button" class="btn-danger-kendo" onclick="parentManager.unlinkStudentInline(event, ${assignment.id})">Unlink</button>` : ''}
                </div>`;
            }).join('') || '<div class="assigned-expanded-row"><span>No linked students.</span></div>'}
        </div>` : '';
        return `<button type="button" class="student-count-chip" onclick="parentManager.toggleAssignedExpansion(event, '${this.escapeAttribute(parent.username || '')}')">${count} student${count === 1 ? '' : 's'}</button>${rows}`;
    },

    toggleAssignedExpansion: function(event, username) {
        event.stopPropagation();
        if (this._expandedParents.has(username)) this._expandedParents.delete(username);
        else this._expandedParents.add(username);
        this.renderParentsTable();
    },

    toggleParentSelection: function(event, username) {
        event.stopPropagation();
        if (event.target.checked) this._selectedParents.add(username);
        else this._selectedParents.delete(username);
    },

    unlinkStudentInline: async function(event, assignmentId) {
        event.stopPropagation();
        try {
            await apiClient.delete(`/parent/admin/assignments/${assignmentId}`);
            showToast('Student unlinked.', 'success');
            await this.fetchAssignments();
            await this.fetchParents();
        } catch (error) {
            showToast(error.message || 'Unable to unlink student.', 'error');
        }
    },

    toggleParentStatus: async function(event, username) {
        event.stopPropagation();
        const parent = (this._parents || []).find((p) => p.username === username);
        if (!parent) return;
        const next = Number(parent.is_active ?? 1) !== 1;
        try {
            await apiClient.put(`/parent/admin/parents/${encodeURIComponent(username)}/status`, { is_active: next });
            showToast(`Parent marked ${next ? 'active' : 'inactive'}.`, 'success');
            await this.fetchParents();
        } catch (error) {
            showToast(error.message || 'Unable to update status.', 'error');
        }
    },

    handleParentRowClick: function(event, parentUsername) {
        if (event.target.closest('[data-row-actions], button, a, input, select, textarea')) return;
        this.openQuickViewDrawer(parentUsername);
    },

    openQuickViewDrawer: async function(parentUsername) {
        const parent = (this._parents || []).find((p) => p.username === parentUsername);
        if (!parent) return;
        this.closeQuickViewDrawer();
        const name = this.getParentDisplayName(parent);
        const linkedStudents = this.getLinkedStudentDetails(parent);
        const lastLogin = parent.last_login_at ? new Date(Number(parent.last_login_at) * 1000).toLocaleString() : 'No login recorded';
        const drawer = document.createElement('aside');
        drawer.className = 'quick-view-drawer open';
        drawer.id = 'parentQuickViewDrawer';
        drawer.innerHTML = `
            <div class="quick-view-head">
                <div>
                    <span>Parent Quick View</span>
                    <h3>${this.escapeHtml(name)}</h3>
                    <p>${this.escapeHtml(parent.username || '')}</p>
                </div>
                <button type="button" class="icon-close" aria-label="Close quick view">&times;</button>
            </div>
            <div class="quick-view-body">
                <section>
                    <h4>Contact Details</h4>
                    <div class="quick-detail-grid">
                        <div><span>Mobile #1</span><b>${this.escapeHtml(parent.mobile1 || '-')}</b></div>
                        <div><span>Mobile #2</span><b>${this.escapeHtml(parent.mobile2 || '-')}</b></div>
                        <div><span>Email</span><b>${this.escapeHtml(parent.email || '-')}</b></div>
                        <div><span>Last Login</span><b>${this.escapeHtml(lastLogin)}</b></div>
                    </div>
                    <div class="quick-address"><span>Address</span><b>${this.escapeHtml(parent.address || '-')}</b></div>
                </section>
                <section>
                    <h4>Linked Students</h4>
                    <div class="quick-student-list">
                        ${linkedStudents.length ? linkedStudents.map((student) => `
                            <div class="quick-student-item">
                                <strong>${this.escapeHtml(student.Stud_Name || student.Stud_ID || '')}</strong>
                                <span>${this.escapeHtml(student.Stud_ID || '')} &middot; ${this.escapeHtml(student.Course || '')} ${this.escapeHtml(student.Section || '')}</span>
                            </div>
                        `).join('') : '<div class="quick-student-item"><span>No students linked.</span></div>'}
                    </div>
                </section>
                <div class="quick-action-grid">
                    <button type="button" class="btn-outline-kendo" data-quick-action="edit">Edit Profile</button>
                    <button type="button" class="btn-outline-kendo" data-quick-action="manage">Manage Students</button>
                    <button type="button" class="btn-outline-kendo" data-quick-action="reset">Reset Password</button>
                    <button type="button" class="btn-danger-kendo" data-quick-action="delete">Delete</button>
                </div>
            </div>
        `;
        document.body.appendChild(drawer);
        const backdrop = document.createElement('div');
        backdrop.className = 'quick-view-backdrop';
        backdrop.id = 'parentQuickViewBackdrop';
        document.body.appendChild(backdrop);
        drawer.querySelector('.icon-close').onclick = () => this.closeQuickViewDrawer();
        backdrop.onclick = () => this.closeQuickViewDrawer();
        drawer.querySelector('[data-quick-action="edit"]').onclick = () => this.openEditParent(parentUsername);
        drawer.querySelector('[data-quick-action="manage"]').onclick = () => this.openManageStudents(parentUsername);
        drawer.querySelector('[data-quick-action="reset"]').onclick = () => this.resetPassword(parentUsername);
        drawer.querySelector('[data-quick-action="delete"]').onclick = () => this.deleteParent(parentUsername);
    },

    closeQuickViewDrawer: function() {
        document.getElementById('parentQuickViewDrawer')?.remove();
        document.getElementById('parentQuickViewBackdrop')?.remove();
    },

    getParentDisplayName: function(parent) {
        return `${parent.first_name || ''} ${parent.middle_name || ''} ${parent.last_name || ''}`.trim() || parent.username || 'Parent';
    },

    getLinkedStudentDetails: function(parent) {
        const ids = new Set((parent.assigned_students || []).map((id) => String(id)));
        return (this._students || [])
            .filter((student) => ids.has(String(student.Stud_ID)))
            .concat([...(parent.assigned_students || [])]
                .filter((id) => !(this._students || []).some((student) => String(student.Stud_ID) === String(id)))
                .map((id) => ({ Stud_ID: id, Stud_Name: id, Course: '', Section: '' })));
    },

    clearCreateForm: function() {
        ['parent-student-id', 'parent-mobile-preview', 'parent-username', 'parent-password', 'parent-first-name', 'parent-middle-name', 'parent-last-name', 'parent-email', 'parent-mobile1', 'parent-mobile2', 'parent-address']
            .forEach((id) => {
                const node = document.getElementById(id);
                if (node) node.value = '';
            });
        const relationship = document.getElementById('parent-relationship');
        if (relationship) relationship.value = 'Guardian';
        this.renderPasswordStrength();
        this.updateCreateStudentPreview();
    },

    openManageStudents: async function(parentUsername) {
        const assignmentsRes = await apiClient.get('/parent/admin/assignments');
        let logRes = { logs: [] };
        try {
            logRes = await apiClient.get(`/parent/admin/parents/${encodeURIComponent(parentUsername)}/communication-log`);
        } catch (error) {
            console.error('Failed to load parent communication log', error);
        }
        const current = new Set(assignmentsRes.assignments.filter(a => a.parent_username === parentUsername).map(a => String(a.stud_id)));
        const selected = new Set(current);
        const communicationLog = logRes.logs || [];

        const modal = document.createElement('div');
        modal.className = 'modal-backdrop';
        modal.innerHTML = `
            <div class="modal-card modal-card--wide">
                <h4>Manage students for ${this.escapeHtml(parentUsername)}</h4>
                ${this.renderCommunicationLog(communicationLog)}
                <div class="form-row">
                    <div class="form-group"><label>Class</label><select id="modal-class-filter" class="add-input">${this.buildFilterOptionsHtml('Course', 'All Classes')}</select></div>
                    <div class="form-group"><label>Section</label><select id="modal-section-filter" class="add-input">${this.buildFilterOptionsHtml('Section', 'All Sections')}</select></div>
                    <div class="form-group"><label>Student Name / ID</label><input id="modal-student-search" class="add-input" type="search" placeholder="Search student name or ID"></div>
                </div>
                <div class="student-picker-toolbar">
                    <div>
                        <strong id="modal-visible-count">0 students</strong>
                        <span id="modal-selected-count">0 selected</span>
                    </div>
                    <div class="student-picker-actions">
                        <button type="button" class="btn-outline-kendo" id="modal-select-visible">Select visible</button>
                        <button type="button" class="btn-outline-kendo" id="modal-clear-visible">Clear visible</button>
                    </div>
                </div>
                <div class="student-picker-list" id="modal-student-list" aria-live="polite"></div>
                <h4>Access Permissions</h4>
                <div id="modal-assignment-permissions" class="student-picker-list"></div>
                <div class="modal-actions">
                    <button class="btn-outline-kendo" id="modal-cancel">Cancel</button>
                    <button class="btn-kendo" id="modal-save">Save</button>
                </div>
            </div>`;
        document.body.appendChild(modal);

        const list = modal.querySelector('#modal-student-list');
        const permissionWrap = modal.querySelector('#modal-assignment-permissions');
        this.renderAssignmentPermissions(permissionWrap, assignmentsRes.assignments.filter(a => a.parent_username === parentUsername));
        const renderModalPicker = () => {
            const classValue = modal.querySelector('#modal-class-filter').value;
            const filtered = this.getFilteredStudents({
                classValue,
                sectionValue: modal.querySelector('#modal-section-filter').value,
                query: modal.querySelector('#modal-student-search').value
            });
            this.renderStudentPickerList(list, filtered, selected, Boolean(classValue));
            modal.querySelector('#modal-visible-count').innerText = `${filtered.length} student${filtered.length === 1 ? '' : 's'}`;
            modal.querySelector('#modal-selected-count').innerText = `${selected.size} selected`;
        };

        ['#modal-class-filter', '#modal-section-filter', '#modal-student-search'].forEach((selector) => {
            modal.querySelector(selector).addEventListener('input', renderModalPicker);
            modal.querySelector(selector).addEventListener('change', renderModalPicker);
        });

        list.addEventListener('change', (event) => {
            if (!event.target.matches('input[type="checkbox"][data-student-id]')) return;
            const studentId = event.target.dataset.studentId;
            if (event.target.checked) selected.add(studentId);
            else selected.delete(studentId);
            modal.querySelector('#modal-selected-count').innerText = `${selected.size} selected`;
        });

        modal.querySelector('#modal-select-visible').onclick = () => {
            this.getFilteredStudents({
                classValue: modal.querySelector('#modal-class-filter').value,
                sectionValue: modal.querySelector('#modal-section-filter').value,
                query: modal.querySelector('#modal-student-search').value
            }).forEach(s => selected.add(String(s.Stud_ID)));
            renderModalPicker();
        };

        modal.querySelector('#modal-clear-visible').onclick = () => {
            this.getFilteredStudents({
                classValue: modal.querySelector('#modal-class-filter').value,
                sectionValue: modal.querySelector('#modal-section-filter').value,
                query: modal.querySelector('#modal-student-search').value
            }).forEach(s => selected.delete(String(s.Stud_ID)));
            renderModalPicker();
        };

        modal.querySelector('#modal-cancel').onclick = () => modal.remove();
        modal.querySelector('#modal-save').onclick = async () => {
            await this._saveStudentAssignments(parentUsername, current, selected, assignmentsRes.assignments);
            await this.saveAssignmentPermissions(permissionWrap);
            modal.remove();
            await this.fetchParents();
            await this.fetchAssignments();
        };

        renderModalPicker();
    },

    renderAssignmentPermissions: function(wrap, assignments) {
        if (!wrap) return;
        if (!assignments.length) {
            wrap.innerHTML = '<div class="student-picker-empty">No current linked students. Save student links first, then reopen to set permissions.</div>';
            return;
        }
        wrap.innerHTML = assignments.map((assignment) => `
            <label class="student-picker-item" data-assignment-permission-row="${assignment.id}">
                <span>
                    <b>${this.escapeHtml(assignment.Stud_Name || assignment.stud_id || '')}</b><br>
                    ${this.escapeHtml(assignment.stud_id || '')}
                </span>
                <span style="display:flex;gap:.65rem;flex-wrap:wrap;justify-content:flex-end;">
                    <select class="add-input" data-permission-field="relationship_type" style="width:130px;">
                        ${['Father','Mother','Guardian','Grandparent','Sponsor','Other'].map((value) => `<option value="${value}" ${String(assignment.relationship_type || 'Guardian') === value ? 'selected' : ''}>${value}</option>`).join('')}
                    </select>
                    <label><input type="checkbox" data-permission-field="is_primary" ${Number(assignment.is_primary || 0) ? 'checked' : ''}> Primary</label>
                    <label><input type="checkbox" data-permission-field="can_view_fees" ${Number(assignment.can_view_fees ?? 1) ? 'checked' : ''}> Fees</label>
                    <label><input type="checkbox" data-permission-field="can_view_exams" ${Number(assignment.can_view_exams ?? 1) ? 'checked' : ''}> Exams</label>
                    <label><input type="checkbox" data-permission-field="can_view_attendance" ${Number(assignment.can_view_attendance ?? 1) ? 'checked' : ''}> Attendance</label>
                </span>
            </label>
        `).join('');
    },

    saveAssignmentPermissions: async function(wrap) {
        if (!wrap) return;
        const rows = [...wrap.querySelectorAll('[data-assignment-permission-row]')];
        for (const row of rows) {
            const id = row.dataset.assignmentPermissionRow;
            const payload = {};
            row.querySelectorAll('[data-permission-field]').forEach((node) => {
                payload[node.dataset.permissionField] = node.type === 'checkbox' ? node.checked : node.value;
            });
            await apiClient.put(`/parent/admin/assignments/${id}/permissions`, payload);
        }
    },

    renderCommunicationLog: function(rows) {
        const body = rows.length
            ? rows.slice(0, 8).map((row) => `
                <div class="communication-log-item">
                    <strong>
                        <span>${this.escapeHtml(row.channel || row.source || 'Message')}</span>
                        <span>${this.escapeHtml(row.status || '-')}</span>
                    </strong>
                    <p>${this.escapeHtml(row.message || row.subject || '-')}</p>
                    <small>${this.escapeHtml(row.created_at || '')}${row.stud_id ? ` &middot; Student ${this.escapeHtml(row.stud_id)}` : ''}${row.read_at ? ` &middot; Read ${this.escapeHtml(row.read_at)}` : ''}</small>
                </div>
            `).join('')
            : '<div class="communication-log-item"><p>No parent communication has been logged yet.</p></div>';
        return `
            <section class="communication-log">
                <h5>Parent Communication Log</h5>
                <div class="communication-log-list">${body}</div>
            </section>
        `;
    },

    startInlineEdit: function(event, parentUsername, field) {
        event.preventDefault();
        event.stopPropagation();
        const cell = event.currentTarget;
        if (!cell || cell.querySelector('input')) return;
        const parent = (this._parents || []).find((p) => p.username === parentUsername);
        if (!parent) return;
        const originalText = cell.textContent.trim() === '-' ? '' : cell.textContent.trim();
        const input = document.createElement('input');
        input.className = 'inline-edit-input';
        input.value = originalText;
        cell.innerHTML = '';
        cell.appendChild(input);
        input.focus();
        input.select();
        let saved = false;
        const save = async () => {
            if (saved) return;
            saved = true;
            const nextValue = input.value.trim();
            try {
                const payload = this.buildInlineParentPayload(parent, field, nextValue);
                await apiClient.put(`/parent/admin/parents/${encodeURIComponent(parentUsername)}`, payload);
                showToast('Parent updated.', 'success');
                await this.fetchParents();
            } catch (error) {
                showToast(error.message || 'Unable to update parent.', 'error');
                cell.textContent = originalText || '-';
            }
        };
        input.addEventListener('keydown', (keyEvent) => {
            if (keyEvent.key === 'Enter') input.blur();
            if (keyEvent.key === 'Escape') {
                saved = true;
                cell.textContent = originalText || '-';
            }
        });
        input.addEventListener('blur', save);
    },

    buildInlineParentPayload: function(parent, field, value) {
        const payload = {
            first_name: parent.first_name || '',
            middle_name: parent.middle_name || '',
            last_name: parent.last_name || '',
            email: parent.email || '',
            mobile1: parent.mobile1 || '',
            mobile2: parent.mobile2 || '',
            address: parent.address || '',
            relationship_type: parent.relationship_type || 'Guardian',
        };
        if (field === 'name') {
            const parts = value.split(/\s+/).filter(Boolean);
            payload.first_name = parts.shift() || payload.first_name;
            payload.last_name = parts.length ? parts.pop() : payload.last_name;
            payload.middle_name = parts.join(' ');
        } else if (field === 'mobile') {
            const parts = value.split(',').map((part) => part.trim()).filter(Boolean);
            payload.mobile1 = parts[0] || '';
            payload.mobile2 = parts.slice(1).join(', ');
        } else if (field === 'email') {
            payload.email = value;
        }
        if (!payload.first_name || !payload.last_name || !payload.mobile1) {
            throw new Error('First name, last name, and mobile #1 are required.');
        }
        return payload;
    },

    openTypedConfirmation: function({ title, parentUsername, assignedCount, message, confirmLabel }) {
        return new Promise((resolve) => {
            const modal = document.createElement('div');
            modal.className = 'modal-backdrop';
            modal.innerHTML = `
                <div class="modal-card confirm-modal-card">
                    <h4>${this.escapeHtml(title || 'Confirm Action')}</h4>
                    <p>${this.escapeHtml(message || 'Please confirm this action.')}</p>
                    <div class="confirm-summary">
                        <span>Parent</span><b>${this.escapeHtml(parentUsername || '')}</b>
                        <span>Assigned students</span><b>${this.escapeHtml(String(assignedCount || 0))}</b>
                    </div>
                    <label class="confirm-typed-label">Type <b>${this.escapeHtml(parentUsername || '')}</b> to continue</label>
                    <input class="add-input" id="typed-confirm-input" autocomplete="off">
                    <div class="modal-actions">
                        <button class="btn-outline-kendo" id="confirm-cancel">Cancel</button>
                        <button class="btn-danger-kendo" id="confirm-delete" disabled>${this.escapeHtml(confirmLabel || 'Confirm')}</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            const input = modal.querySelector('#typed-confirm-input');
            const confirm = modal.querySelector('#confirm-delete');
            const close = (value) => {
                modal.remove();
                resolve(value);
            };
            input.addEventListener('input', () => {
                confirm.disabled = input.value.trim() !== String(parentUsername || '').trim();
            });
            modal.querySelector('#confirm-cancel').onclick = () => close(false);
            confirm.onclick = () => close(true);
            input.focus();
        });
    },

    openEditParent: function(parentUsername) {
        const parent = (this._parents || []).find((p) => p.username === parentUsername);
        if (!parent) {
            showToast('Parent account not found in the current list.', 'error');
            return;
        }
        const modal = document.createElement('div');
        modal.className = 'modal-backdrop';
        modal.innerHTML = `
            <div class="modal-card">
                <h4>Edit parent: ${this.escapeHtml(parentUsername)}</h4>
                <div class="form-row">
                    <div class="form-group"><label>First Name</label><input id="edit-parent-first-name" class="add-input" type="text" value="${this.escapeAttribute(parent.first_name || '')}"></div>
                    <div class="form-group"><label>Middle Name</label><input id="edit-parent-middle-name" class="add-input" type="text" value="${this.escapeAttribute(parent.middle_name || '')}"></div>
                    <div class="form-group"><label>Last Name</label><input id="edit-parent-last-name" class="add-input" type="text" value="${this.escapeAttribute(parent.last_name || '')}"></div>
                    <div class="form-group"><label>Email</label><input id="edit-parent-email" class="add-input" type="email" value="${this.escapeAttribute(parent.email || '')}"></div>
                    <div class="form-group"><label>Mobile #1</label><input id="edit-parent-mobile1" class="add-input" type="text" value="${this.escapeAttribute(parent.mobile1 || '')}"></div>
                    <div class="form-group"><label>Mobile #2</label><input id="edit-parent-mobile2" class="add-input" type="text" value="${this.escapeAttribute(parent.mobile2 || '')}"></div>
                    <div class="form-group"><label>Relationship</label><select id="edit-parent-relationship" class="add-input">${['Father', 'Mother', 'Guardian', 'Grandparent', 'Other'].map((item) => `<option ${String(parent.relationship_type || 'Guardian') === item ? 'selected' : ''}>${item}</option>`).join('')}</select></div>
                    <div class="form-group" style="flex:1 1 100%;"><label>Address</label><input id="edit-parent-address" class="add-input" type="text" value="${this.escapeAttribute(parent.address || '')}"></div>
                </div>
                <div class="modal-actions">
                    <button class="btn-outline-kendo" id="modal-cancel">Cancel</button>
                    <button class="btn-kendo" id="modal-save">Save</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.querySelector('#modal-cancel').onclick = () => modal.remove();
        modal.querySelector('#modal-save').onclick = async () => {
            const payload = {
                first_name: document.getElementById('edit-parent-first-name').value.trim(),
                middle_name: document.getElementById('edit-parent-middle-name').value.trim(),
                last_name: document.getElementById('edit-parent-last-name').value.trim(),
                email: document.getElementById('edit-parent-email').value.trim(),
                mobile1: document.getElementById('edit-parent-mobile1').value.trim(),
                mobile2: document.getElementById('edit-parent-mobile2').value.trim(),
                address: document.getElementById('edit-parent-address').value.trim(),
                relationship_type: document.getElementById('edit-parent-relationship').value,
            };
            if (!payload.first_name || !payload.last_name || !payload.mobile1) {
                showToast('First name, last name, and mobile #1 are required.', 'error');
                return;
            }
            try {
                await apiClient.put(`/parent/admin/parents/${encodeURIComponent(parentUsername)}`, payload);
                showToast('Parent profile updated.', 'success');
                modal.remove();
                await this.fetchParents();
            } catch (error) {
                showToast(error.message || 'Failed to update parent.', 'error');
            }
        };
    },

    deleteParent: async function(parentUsername) {
        const parent = (this._parents || []).find((p) => p.username === parentUsername);
        const assignedCount = parent?.assigned_students?.length || 0;
        const confirmDelete = await this.openTypedConfirmation({
            title: 'Delete Parent Account',
            parentUsername,
            assignedCount,
            message: 'This deletes the parent account, contact profile, sessions, and student mappings. This cannot be undone.',
            confirmLabel: 'Delete Parent',
        });
        if (!confirmDelete) return;
        try {
            await apiClient.delete(`/parent/admin/parents/${encodeURIComponent(parentUsername)}`);
            showToast('Parent account deleted.', 'success');
            this.closeQuickViewDrawer();
            await this.fetchParents();
        } catch (error) {
            showToast(error.message || 'Failed to delete parent.', 'error');
        }
    },

    _saveStudentAssignments: async function(parentUsername, currentSet, newSet, assignments) {
        const toRemove = [...currentSet].filter(x => !newSet.has(x));
        const toAdd = [...newSet].filter(x => !currentSet.has(x));

        for (const studId of toRemove) {
            const row = assignments.find(a => a.parent_username === parentUsername && String(a.stud_id) === String(studId));
            if (row) await apiClient.delete(`/parent/admin/assignments/${row.id}`);
        }
        for (const studId of toAdd) {
            await apiClient.post('/parent/assign', { parent_username: parentUsername, stud_id: studId });
        }
    },

    populateStudentFilters: function() {
        const classFilter = document.getElementById('assign-class-filter');
        const sectionFilter = document.getElementById('assign-section-filter');
        if (classFilter) classFilter.innerHTML = this.buildFilterOptionsHtml('Course', 'All Classes');
        if (sectionFilter) {
            sectionFilter.innerHTML = '<option value="">Select Class First</option>';
            sectionFilter.disabled = true;
        }
    },

    buildFilterOptionsHtml: function(field, label) {
        const values = [...new Set((this._students || [])
            .map(s => String(s[field] || '').trim())
            .filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        return `<option value="">${this.escapeHtml(label)}</option>` +
            values.map(value => `<option value="${this.escapeAttribute(value)}">${this.escapeHtml(value)}</option>`).join('');
    },

    renderClassCards: function() {
        const wrap = document.getElementById('assign-class-cards');
        if (!wrap) return;
        const selectedClass = document.getElementById('assign-class-filter')?.value || '';
        const classes = [...new Set((this._students || []).map(s => String(s.Course || '').trim()).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        wrap.innerHTML = classes.map((course) => {
            const count = (this._students || []).filter(s => String(s.Course || '') === course).length;
            const active = course === selectedClass ? ' active' : '';
            return `<button type="button" class="class-card${active}" data-class-value="${this.escapeAttribute(course)}">
                <strong>${this.escapeHtml(course)}</strong>
                <span>${count} student${count === 1 ? '' : 's'}</span>
                <small><span class="btn-outline-kendo assign-class-btn" data-assign-class="${this.escapeAttribute(course)}">Assign entire class</span></small>
            </button>`;
        }).join('');
        wrap.querySelectorAll('[data-class-value]').forEach((button) => {
            button.addEventListener('click', (event) => {
                if (event.target.closest('[data-assign-class]')) return;
                const classFilter = document.getElementById('assign-class-filter');
                if (classFilter) classFilter.value = button.dataset.classValue || '';
                const sectionFilter = document.getElementById('assign-section-filter');
                if (sectionFilter) sectionFilter.value = '';
                this.renderClassCards();
                this.renderSectionControls();
                this.renderFilterChips();
                this.renderLoadingSkeleton();
                window.setTimeout(() => this.renderAssignStudentPicker(), 140);
            });
        });
        wrap.querySelectorAll('[data-assign-class]').forEach((button) => {
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                const course = button.dataset.assignClass || '';
                (this._students || []).filter((student) => String(student.Course || '') === course).forEach((student) => this._assignSelected.add(String(student.Stud_ID)));
                document.getElementById('assign-class-filter').value = course;
                this.renderClassCards();
                this.renderSectionControls();
                this.renderAssignStudentPicker();
                this.renderSelectedStudents();
            });
        });
    },

    renderSectionControls: function() {
        const classValue = document.getElementById('assign-class-filter')?.value || '';
        const sectionFilter = document.getElementById('assign-section-filter');
        const chipWrap = document.getElementById('assign-section-chips');
        if (!sectionFilter || !chipWrap) return;

        if (!classValue) {
            sectionFilter.disabled = true;
            sectionFilter.innerHTML = '<option value="">Select Class First</option>';
            chipWrap.innerHTML = '<button type="button" class="section-chip" disabled>Select a class to see sections</button>';
            return;
        }

        const sectionCounts = new Map();
        (this._students || [])
            .filter(s => String(s.Course || '') === classValue)
            .forEach((student) => {
                const section = String(student.Section || '-').trim() || '-';
                sectionCounts.set(section, (sectionCounts.get(section) || 0) + 1);
            });
        const sections = [...sectionCounts.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        const selectedSection = sectionFilter.value;
        sectionFilter.disabled = false;
        sectionFilter.innerHTML = '<option value="">All Sections</option>' +
            sections.map(section => `<option value="${this.escapeAttribute(section)}">${this.escapeHtml(section)} (${sectionCounts.get(section)})</option>`).join('');
        if (sections.includes(selectedSection)) sectionFilter.value = selectedSection;
        chipWrap.innerHTML = `<button type="button" class="section-chip${!sectionFilter.value ? ' active' : ''}" data-section-value="">All</button>` +
            sections.map(section => `<button type="button" class="section-chip${sectionFilter.value === section ? ' active' : ''}" data-section-value="${this.escapeAttribute(section)}">${this.escapeHtml(section)} (${sectionCounts.get(section)})</button>`).join('');
        chipWrap.querySelectorAll('[data-section-value]').forEach((button) => {
            button.addEventListener('click', () => {
                sectionFilter.value = button.dataset.sectionValue || '';
                this.renderSectionControls();
                this.renderFilterChips();
                this.renderAssignStudentPicker();
            });
        });
    },

    renderFilterChips: function() {
        const wrap = document.getElementById('assign-filter-chips');
        if (!wrap) return;
        const filters = [
            { key: 'class', label: document.getElementById('assign-class-filter')?.value || '' },
            { key: 'section', label: document.getElementById('assign-section-filter')?.value || '' },
            { key: 'search', label: document.getElementById('assign-student-search')?.value || '' },
        ].filter(item => item.label);
        wrap.innerHTML = filters.map(item => `<span class="filter-chip">${this.escapeHtml(item.label)} <button type="button" data-clear-filter="${item.key}">x</button></span>`).join('');
        wrap.querySelectorAll('[data-clear-filter]').forEach((button) => {
            button.addEventListener('click', () => {
                const key = button.dataset.clearFilter;
                if (key === 'class') {
                    document.getElementById('assign-class-filter').value = '';
                    document.getElementById('assign-section-filter').value = '';
                    this.renderClassCards();
                } else if (key === 'section') {
                    document.getElementById('assign-section-filter').value = '';
                } else if (key === 'search') {
                    document.getElementById('assign-student-search').value = '';
                }
                this.renderSectionControls();
                this.renderFilterChips();
                this.renderAssignStudentPicker();
            });
        });
    },

    renderLoadingSkeleton: function() {
        const list = document.getElementById('assign-student-picker');
        if (!list) return;
        list.innerHTML = `<div class="skeleton-grid">
            <div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>
        </div>`;
    },

    bindAssignStudentFilters: function() {
        if (this._assignFiltersBound) return;
        this._assignFiltersBound = true;

        document.getElementById('assign-parent-search')?.addEventListener('input', () => this.renderParentSelect());
        document.getElementById('assign-parent-select')?.addEventListener('change', () => {
            this.renderParentPreview();
            this.renderAssignStudentPicker();
        });

        ['assign-class-filter', 'assign-section-filter', 'assign-student-search'].forEach((id) => {
            const node = document.getElementById(id);
            if (!node) return;
            node.addEventListener('input', () => {
                this.renderSectionControls();
                this.renderFilterChips();
                this.renderAssignStudentPicker();
            });
            node.addEventListener('change', () => {
                this.renderSectionControls();
                this.renderFilterChips();
                this.renderAssignStudentPicker();
            });
        });

        document.getElementById('assign-select-visible')?.addEventListener('click', () => {
            this.getAssignFilteredStudents().forEach(s => this._assignSelected.add(String(s.Stud_ID)));
            this.renderAssignStudentPicker();
            this.renderSelectedStudents();
        });

        document.getElementById('assign-clear-visible')?.addEventListener('click', () => {
            this.getAssignFilteredStudents().forEach(s => this._assignSelected.delete(String(s.Stud_ID)));
            this.renderAssignStudentPicker();
            this.renderSelectedStudents();
        });

        document.getElementById('assign-clear-all')?.addEventListener('click', () => this.clearAllSelectedStudents());

        document.querySelectorAll('[data-card-mode]').forEach((button) => {
            button.addEventListener('click', () => {
                this._studentCardMode = button.dataset.cardMode || 'detailed';
                document.querySelectorAll('[data-card-mode]').forEach((btn) => btn.classList.toggle('active', btn === button));
                this.renderAssignStudentPicker();
            });
        });

        document.getElementById('assign-student-picker')?.addEventListener('change', (event) => {
            if (!event.target.matches('input[type="checkbox"][data-student-id]')) return;
            const studentId = event.target.dataset.studentId;
            if (event.target.checked) this._assignSelected.add(studentId);
            else this._assignSelected.delete(studentId);
            this.updateAssignPickerCounts(this.getAssignFilteredStudents().length);
            this.renderSelectedStudents();
        });
    },

    getAssignFilteredStudents: function() {
        return this.getFilteredStudents({
            classValue: document.getElementById('assign-class-filter')?.value || '',
            sectionValue: document.getElementById('assign-section-filter')?.value || '',
            query: document.getElementById('assign-student-search')?.value || ''
        });
    },

    getFilteredStudents: function({ classValue = '', sectionValue = '', query = '' } = {}) {
        if (!classValue) return [];
        const q = String(query || '').trim().toLowerCase();
        return (this._students || []).filter((student) => {
            const id = String(student.Stud_ID || '');
            const name = String(student.Stud_Name || '');
            const course = String(student.Course || '');
            const section = String(student.Section || '');
            if (classValue && course !== classValue) return false;
            if (sectionValue && section !== sectionValue) return false;
            if (q && !`${id} ${name}`.toLowerCase().includes(q)) return false;
            return true;
        });
    },

    renderAssignStudentPicker: function() {
        const list = document.getElementById('assign-student-picker');
        if (!list) return;
        const filtered = this.getAssignFilteredStudents();
        const hasClass = Boolean(document.getElementById('assign-class-filter')?.value || '');
        list.classList.toggle('compact', this._studentCardMode === 'compact');
        this.renderStudentPickerList(list, filtered, this._assignSelected || new Set(), hasClass);
        this.updateAssignPickerCounts(filtered.length);
        this.renderFilterChips();
    },

    updateAssignPickerCounts: function(visibleCount) {
        const visibleNode = document.getElementById('assign-visible-count');
        const selectedNode = document.getElementById('assign-selected-count');
        if (visibleNode) visibleNode.innerText = `${visibleCount} student${visibleCount === 1 ? '' : 's'}`;
        if (selectedNode) selectedNode.innerText = `${(this._assignSelected || new Set()).size} selected`;
        this.setText('mobile-selected-count', (this._assignSelected || new Set()).size);
        this.setText('mobile-action-count', (this._assignSelected || new Set()).size);
    },

    renderStudentPickerList: function(list, students, selectedSet, hasClassSelected = true) {
        if (!hasClassSelected) {
            list.innerHTML = '<div class="student-picker-empty"><strong>Select a class to begin.</strong><br>Students will load only after class selection.</div>';
            return;
        }
        if (!students.length) {
            list.innerHTML = '<div class="student-picker-empty">No students match these filters.</div>';
            return;
        }

        const parent = document.getElementById('assign-parent-select')?.value || '';
        list.innerHTML = students.map((student) => {
            const id = String(student.Stud_ID || '');
            const checked = selectedSet.has(id) ? 'checked' : '';
            const classSection = `${student.Course || '-'} / ${student.Section || '-'}`;
            const assignments = (this._assignments || []).filter(a => String(a.stud_id) === id);
            const currentParentAssigned = assignments.some(a => a.parent_username === parent);
            const otherParents = assignments.filter(a => a.parent_username !== parent).map(a => a.parent_username);
            const isAssigned = currentParentAssigned || otherParents.length > 0;
            const initials = this.getStudentInitials(student);
            const admission = this.getStudentAdmission(student);
            const roll = this.getStudentRoll(student);
            return `<label class="student-picker-item${isAssigned ? ' already-assigned' : ''}">
                <input type="checkbox" data-student-id="${this.escapeAttribute(id)}" value="${this.escapeAttribute(id)}" ${checked}>
                <span class="student-row">
                    <span class="student-avatar">${this.escapeHtml(initials)}</span>
                    <span>
                        <strong>${this.escapeHtml(student.Stud_Name || 'Unnamed Student')}</strong>
                        <span>ID ${this.escapeHtml(id || '-')}</span>
                        <span class="student-meta">
                            <em>${this.escapeHtml(classSection)}</em>
                            <em>Adm ${this.escapeHtml(admission)}</em>
                            <em>Roll ${this.escapeHtml(roll)}</em>
                            ${currentParentAssigned ? '<em class="already-badge">Already assigned</em>' : ''}
                            ${otherParents.length ? `<em class="already-badge">Other parent: ${this.escapeHtml(otherParents.join(', '))}</em>` : ''}
                        </span>
                    </span>
                </span>
            </label>`;
        }).join('');
    },

    renderSelectedStudents: function() {
        const selected = [...(this._assignSelected || new Set())];
        const html = selected.length ? selected.map((id) => {
            const student = (this._students || []).find(s => String(s.Stud_ID) === String(id)) || {};
            return `<div class="selected-item">
                <span><strong>${this.escapeHtml(student.Stud_Name || `Student ${id}`)}</strong><span>ID ${this.escapeHtml(id)} | ${this.escapeHtml(student.Course || '-')} / ${this.escapeHtml(student.Section || '-')}</span></span>
                <button type="button" data-remove-selected="${this.escapeAttribute(id)}">x</button>
            </div>`;
        }).join('') : '<div class="student-picker-empty">No students selected.</div>';

        ['selected-students-list', 'mobile-selected-list'].forEach((id) => {
            const node = document.getElementById(id);
            if (node) node.innerHTML = html;
        });
        document.querySelectorAll('[data-remove-selected]').forEach((button) => {
            button.addEventListener('click', () => {
                this._assignSelected.delete(button.dataset.removeSelected);
                this.renderAssignStudentPicker();
                this.renderSelectedStudents();
            });
        });
        const showWarning = selected.length >= 25;
        document.getElementById('selected-warning')?.classList.toggle('active', showWarning);
        document.getElementById('mobile-selected-warning')?.classList.toggle('active', showWarning);
        this.updateAssignPickerCounts(this.getAssignFilteredStudents().length);
    },

    clearAllSelectedStudents: function() {
        this._assignSelected.clear();
        this.renderAssignStudentPicker();
        this.renderSelectedStudents();
    },

    renderUnassignTab: function() {
        const classFilter = document.getElementById('unassign-class-filter');
        const search = document.getElementById('unassign-search');
        const list = document.getElementById('unassign-list');
        if (!classFilter || !list) return;
        if (!classFilter.dataset.ready) {
            classFilter.innerHTML = this.buildFilterOptionsHtml('Course', 'All Classes');
            classFilter.dataset.ready = '1';
            classFilter.addEventListener('change', () => this.renderUnassignTab());
            search?.addEventListener('input', () => this.renderUnassignTab());
        }
        const q = String(search?.value || '').trim().toLowerCase();
        const course = classFilter.value || '';
        const rows = (this._assignments || []).map((assignment) => {
            const student = (this._students || []).find((s) => String(s.Stud_ID) === String(assignment.stud_id)) || {};
            return { assignment, student };
        }).filter(({ assignment, student }) => {
            if (course && String(student.Course || '') !== course) return false;
            const text = `${assignment.parent_username || ''} ${assignment.stud_id || ''} ${student.Stud_Name || ''}`.toLowerCase();
            return !q || text.includes(q);
        });
        list.innerHTML = rows.length ? rows.map(({ assignment, student }) => `
            <div class="assigned-expanded-row">
                <span><b>${this.escapeHtml(student.Stud_Name || assignment.stud_id || '')}</b><br>${this.escapeHtml(assignment.stud_id || '')} | ${this.escapeHtml(student.Course || '-')} / ${this.escapeHtml(student.Section || '-')} | Parent: ${this.escapeHtml(assignment.parent_username || '')}</span>
                <button type="button" class="btn-danger-kendo" onclick="parentManager.unlinkStudentInline(event, ${assignment.id})">Revoke</button>
            </div>
        `).join('') : '<div class="student-picker-empty">No linked students match this filter.</div>';
    },

    loadSentMessages: async function() {
        const body = document.getElementById('sent-messages-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="6">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/admin/communication-log');
            body.innerHTML = (res.logs || []).map((row) => `
                <tr><td>${this.escapeHtml(String(row.created_at || ''))}</td><td>${this.escapeHtml(row.subject || '-')}</td><td>${this.escapeHtml(row.channel || '-')}</td><td>${this.escapeHtml(row.parent_username || '-')}</td><td>${this.escapeHtml(row.stud_id || '-')}</td><td>${this.escapeHtml(row.status || '-')}</td></tr>
            `).join('') || '<tr><td colspan="6">No messages logged.</td></tr>';
        } catch (error) {
            body.innerHTML = '<tr><td colspan="6">Unable to load messages.</td></tr>';
        }
    },

    loadAuditLog: async function() {
        const body = document.getElementById('audit-log-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="5">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/admin/audit-log');
            body.innerHTML = (res.logs || []).map((row) => `
                <tr><td>${this.escapeHtml(String(row.created_at || ''))}</td><td>${this.escapeHtml(row.actor_username || '-')}</td><td>${this.escapeHtml(row.action || '-')}</td><td>${this.escapeHtml(row.parent_username || '-')}</td><td>${this.escapeHtml(row.details || '-')}</td></tr>
            `).join('') || '<tr><td colspan="5">No audit records yet.</td></tr>';
        } catch (error) {
            body.innerHTML = '<tr><td colspan="5">Unable to load audit log.</td></tr>';
        }
    },

    loadOverview: async function() {
        try {
            const res = await apiClient.get('/parent/admin/overview');
            const counts = res.counts || {};
            this.setText('parent-overview-total', counts.total_parents || 0);
            this.setText('parent-overview-linked', counts.linked_students || 0);
            this.setText('parent-overview-requests', counts.open_requests || 0);
            this.setText('parent-overview-docs', counts.pending_documents || 0);
            this.setText('parent-overview-consents', counts.pending_consents || 0);
            const breakdown = document.getElementById('parent-overview-breakdown');
            if (breakdown) {
                breakdown.innerHTML = (res.request_breakdown || []).map((row) => `
                    <button type="button" class="class-card" onclick="parentManager.activateTab('requests')">
                        <strong>${this.escapeHtml(row.request_type || 'Request')}</strong>
                        <span>${Number(row.total || 0)} request(s)</span>
                    </button>
                `).join('') || '<div class="student-picker-empty">No parent requests yet.</div>';
            }
        } catch (error) {
            console.error('Failed to load parent overview', error);
        }
    },

    loadParentRequests: async function() {
        const body = document.getElementById('parent-requests-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/admin/requests');
            body.innerHTML = (res.requests || []).map((row) => `
                <tr>
                    <td>${this.escapeHtml(String(row.created_at || '').slice(0, 10))}</td>
                    <td>${this.escapeHtml(row.parent_username || '-')}</td>
                    <td>${this.escapeHtml(row.Stud_Name || row.stud_id || '-')}</td>
                    <td>${this.escapeHtml(row.request_type || '-')}</td>
                    <td>${this.escapeHtml(row.subject || '-')}</td>
                    <td><span class="status-pill active">${this.escapeHtml(row.status || '-')}</span></td>
                    <td>
                        <button class="btn-outline-kendo" onclick="parentManager.updateParentRequest(${row.id}, 'in_review')">Review</button>
                        <button class="btn-outline-kendo" onclick="parentManager.updateParentRequest(${row.id}, 'completed')">Complete</button>
                        <button class="btn-danger-kendo" onclick="parentManager.updateParentRequest(${row.id}, 'rejected')">Reject</button>
                    </td>
                </tr>
            `).join('') || '<tr><td colspan="7">No parent requests.</td></tr>';
        } catch {
            body.innerHTML = '<tr><td colspan="7">Unable to load requests.</td></tr>';
        }
    },

    updateParentRequest: async function(id, status) {
        const admin_note = prompt('Admin note', '') || '';
        await apiClient.put(`/parent/admin/requests/${id}`, { status, admin_note });
        showToast('Parent request updated.', 'success');
        await this.loadParentRequests();
        await this.loadOverview();
    },

    loadParentDocuments: async function() {
        const body = document.getElementById('parent-documents-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/admin/documents');
            body.innerHTML = (res.documents || []).map((row) => `
                <tr>
                    <td>${this.escapeHtml(String(row.created_at || '').slice(0, 10))}</td>
                    <td>${this.escapeHtml(row.parent_username || '-')}</td>
                    <td>${this.escapeHtml(row.Stud_Name || row.stud_id || '-')}</td>
                    <td>${this.escapeHtml(row.document_type || '-')}</td>
                    <td>${row.file_url ? `<a href="${this.escapeAttribute(row.file_url)}" target="_blank" rel="noopener">${this.escapeHtml(row.document_name || '-')}</a>` : this.escapeHtml(row.document_name || '-')}</td>
                    <td><span class="status-pill active">${this.escapeHtml(row.verification_status || '-')}</span></td>
                    <td>
                        <button class="btn-outline-kendo" onclick="parentManager.updateParentDocument(${row.id}, 'verified')">Verify</button>
                        <button class="btn-danger-kendo" onclick="parentManager.updateParentDocument(${row.id}, 'rejected')">Reject</button>
                    </td>
                </tr>
            `).join('') || '<tr><td colspan="7">No documents submitted.</td></tr>';
        } catch {
            body.innerHTML = '<tr><td colspan="7">Unable to load documents.</td></tr>';
        }
    },

    updateParentDocument: async function(id, verification_status) {
        const admin_note = prompt('Verification note', '') || '';
        await apiClient.put(`/parent/admin/documents/${id}`, { verification_status, admin_note });
        showToast('Document status updated.', 'success');
        await this.loadParentDocuments();
        await this.loadOverview();
    },

    loadParentConsents: async function() {
        const body = document.getElementById('parent-consents-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="6">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/admin/consents');
            body.innerHTML = (res.consents || []).map((row) => `
                <tr>
                    <td>${this.escapeHtml(String(row.updated_at || row.created_at || '').slice(0, 10))}</td>
                    <td>${this.escapeHtml(row.parent_username || '-')}</td>
                    <td>${this.escapeHtml(row.Stud_Name || row.stud_id || '-')}</td>
                    <td>${this.escapeHtml(row.consent_type || '-')}</td>
                    <td><span class="status-pill active">${this.escapeHtml(row.consent_status || '-')}</span></td>
                    <td>${this.escapeHtml(String(row.signed_at || '-'))}</td>
                </tr>
            `).join('') || '<tr><td colspan="6">No consent records.</td></tr>';
        } catch {
            body.innerHTML = '<tr><td colspan="6">Unable to load consents.</td></tr>';
        }
    },

    loadParentProfileChanges: async function() {
        const body = document.getElementById('parent-profile-change-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="6">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/admin/profile-change-requests?status=');
            body.innerHTML = (res.requests || []).map((row) => {
                const payload = row.requested_payload || {};
                const requested = [
                    payload.first_name || '',
                    payload.middle_name || '',
                    payload.last_name || '',
                    payload.mobile1 ? `Mobile: ${payload.mobile1}` : '',
                    payload.email ? `Email: ${payload.email}` : '',
                    payload.address ? `Address: ${payload.address}` : '',
                ].filter(Boolean).map((value) => this.escapeHtml(value)).join('<br>');
                const pending = String(row.status || '').toLowerCase() === 'pending';
                return `
                    <tr>
                        <td>${this.escapeHtml(String(row.created_at || '').slice(0, 10))}</td>
                        <td>${this.escapeHtml(row.parent_username || '-')}</td>
                        <td>${requested || '-'}</td>
                        <td>${this.escapeHtml(row.reason || '-')}</td>
                        <td><span class="status-pill active">${this.escapeHtml(row.status || '-')}</span></td>
                        <td>
                            ${pending ? `<button class="btn-outline-kendo" onclick="parentManager.updateProfileChange(${row.id}, 'approved')">Approve</button>
                            <button class="btn-danger-kendo" onclick="parentManager.updateProfileChange(${row.id}, 'rejected')">Reject</button>` : '-'}
                        </td>
                    </tr>
                `;
            }).join('') || '<tr><td colspan="6">No profile change requests.</td></tr>';
        } catch {
            body.innerHTML = '<tr><td colspan="6">Unable to load profile change requests.</td></tr>';
        }
    },

    updateProfileChange: async function(id, status) {
        const admin_note = await this.requestProfileReviewNote();
        if (admin_note === null) return;
        await apiClient.put(`/parent/admin/profile-change-requests/${id}`, { status, admin_note });
        showToast(`Profile change ${status}.`, 'success');
        await this.loadParentProfileChanges();
        await this.fetchParents();
    },

    requestProfileReviewNote: function() {
        return new Promise(resolve => {
            const dialog = document.createElement('dialog');
            dialog.setAttribute('aria-label', 'Review parent profile change');
            dialog.innerHTML = '<form method="dialog"><h3>Review parent profile change</h3><label>Admin note<textarea name="note" maxlength="1000"></textarea></label><div><button value="cancel">Cancel</button><button value="review">Confirm Review</button></div></form>';
            dialog.addEventListener('close', () => {
                const note = dialog.returnValue === 'review' ? dialog.querySelector('textarea').value.trim() : null;
                dialog.remove();
                resolve(note);
            }, { once: true });
            document.body.appendChild(dialog);
            dialog.showModal();
        });
    },

    loadParentSessions: async function() {
        const body = document.getElementById('parent-sessions-body');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="5">Loading...</td></tr>';
        try {
            const parentUsername = document.getElementById('session-parent-username')?.value?.trim() || '';
            const suffix = parentUsername ? `?parent_username=${encodeURIComponent(parentUsername)}` : '';
            const res = await apiClient.get(`/parent/admin/sessions${suffix}`);
            const summary = document.getElementById('parent-session-summary');
            if (summary) {
                const activeCount = (res.active_sessions || []).length;
                const deviceCount = (res.remembered_devices || []).length;
                summary.textContent = parentUsername
                    ? `${activeCount} active session(s), ${deviceCount} remembered device(s) for ${parentUsername}.`
                    : 'Enter a parent username and refresh to inspect active sessions and remembered devices.';
            }
            body.innerHTML = (res.sessions || []).map((row) => {
                const ts = Number(row.login_at || 0);
                const dateText = ts ? new Date(ts * 1000).toLocaleString() : '-';
                return `
                    <tr>
                        <td>${this.escapeHtml(dateText)}</td>
                        <td>${this.escapeHtml(row.parent_username || '-')}</td>
                        <td>${this.escapeHtml(row.method || '-')}</td>
                        <td>${this.escapeHtml(row.ip_address || '-')}</td>
                        <td>${this.escapeHtml(String(row.user_agent || '-').slice(0, 90))}</td>
                    </tr>
                `;
            }).join('') || '<tr><td colspan="5">No parent login activity.</td></tr>';
        } catch {
            body.innerHTML = '<tr><td colspan="5">Unable to load sessions.</td></tr>';
        }
    },

    revokeParentAccess: async function() {
        const parentUsername = document.getElementById('session-parent-username')?.value?.trim() || '';
        if (!parentUsername) {
            showToast('Enter a parent username first.', 'error');
            return;
        }
        const confirmed = await this.openSimpleConfirmation('Revoke Access', `Revoke all sessions and remembered devices for ${parentUsername}?`);
        if (!confirmed) return;
        const res = await apiClient.delete(`/parent/admin/parents/${encodeURIComponent(parentUsername)}/sessions?revoke_devices=true`);
        showToast(res.message || 'Parent access revoked.', 'success');
        await this.loadParentSessions();
    },

    sendBulkParentMessage: async function() {
        const selected = [...(this._selectedParents || new Set())];
        const subject = document.getElementById('bulk-message-subject')?.value?.trim() || 'Parent communication';
        const message = document.getElementById('bulk-message-text')?.value?.trim() || '';
        const channel = document.getElementById('bulk-message-channel')?.value || 'portal';
        if (!message) {
            showToast('Enter a message first.', 'error');
            return;
        }
        const targetText = selected.length ? `${selected.length} selected parent(s)` : 'all linked parents';
        const confirmed = await this.openSimpleConfirmation('Send Message', `Send this message to ${targetText}?`);
        if (!confirmed) return;
        const res = await apiClient.post('/parent/admin/bulk-message', {
            parent_usernames: selected,
            subject,
            message,
            channel,
        });
        showToast(res.message || 'Message sent.', 'success');
        document.getElementById('bulk-message-text').value = '';
        await this.loadSentMessages();
    },

    getStudentInitials: function(student) {
        const name = String(student.Stud_Name || '').trim();
        if (!name) return 'ST';
        return name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    },

    getStudentAdmission: function(student) {
        return student.Admission_No || student.AdmissionNo || student.admission_no || student.Adm_No || student.AdmNo || '-';
    },

    getStudentRoll: function(student) {
        return student.Roll_No || student.RollNo || student.roll_no || student.Roll || student.roll || '-';
    },

    resetPassword: async function(parentUsername) {
        const pwd = prompt(`Enter new password for ${parentUsername}`);
        if (!pwd) return;
        if (pwd.length < 6) {
            showToast('Password must be at least 6 characters.', 'error');
            return;
        }
        try {
            await apiClient.post('/parent/admin/password', { parent_username: parentUsername, new_password: pwd });
            showToast('Password updated.', 'success');
        } catch (e) {
            showToast('Failed to update password.', 'error');
        }
    },

    renderParentsMobileList: function() {
        const wrap = document.getElementById('parents-mobile-list');
        if (!wrap) return;
        const parents = this._parents || [];
        wrap.innerHTML = parents.map((parent) => {
            const name = `${parent.first_name || ''} ${parent.middle_name || ''} ${parent.last_name || ''}`.trim() || parent.username || '-';
            const mobiles = `${parent.mobile1 || '-'}${parent.mobile2 ? ', ' + parent.mobile2 : ''}`;
            const assigned = (parent.assigned_students || []).map(sid => `<span class="badge-kendo">${this.escapeHtml(sid)}</span>`).join(' ') || '-';
            const safeUsername = this.escapeAttribute(parent.username || '');
            return `<article class="parent-mobile-card">
                <h3>${this.escapeHtml(name)}</h3>
                <p>Username: ${this.escapeHtml(parent.username || '-')}</p>
                <p>Mobile: ${this.escapeHtml(mobiles)}</p>
                <p>Email: ${this.escapeHtml(parent.email || '-')}</p>
                <p>Students: ${assigned}</p>
                <div class="row-action-wrap">
                    <button type="button" class="btn-outline-kendo row-menu-toggle" onclick="parentManager.toggleRowMenu(this)">Actions</button>
                    <div class="row-action-menu">
                        <button class="btn-outline-kendo" onclick="parentManager.openEditParent('${safeUsername}')">Edit</button>
                        <button class="btn-outline-kendo" onclick="parentManager.openManageStudents('${safeUsername}')">Manage</button>
                        <button class="btn-outline-kendo" onclick="parentManager.resetPassword('${safeUsername}')">Reset Password</button>
                        <button class="btn-danger-kendo" onclick="parentManager.deleteParent('${safeUsername}')">Delete</button>
                    </div>
                </div>
            </article>`;
        }).join('');
    },

    toggleRowMenu: function(button) {
        const wrap = button.closest('.row-action-wrap');
        if (!wrap) return;
        document.querySelectorAll('.row-action-wrap.open').forEach((node) => {
            if (node !== wrap) node.classList.remove('open');
        });
        wrap.classList.toggle('open');
    },

    setText: function(id, value) {
        const node = document.getElementById(id);
        if (node) node.innerText = String(value);
    },

    escapeHtml: function(text) {
        const div = document.createElement('div');
        div.textContent = text ?? '';
        return div.innerHTML;
    },

    escapeAttribute: function(text) {
        return String(text ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;');
    }
};

window.parentManager = parentManager;
