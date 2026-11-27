import { apiClient, showToast } from './common/common.js';

const SAVED_FILTERS_KEY = 'erp_grievance_saved_filters';

const state = {
    editingId: null,
    tickets: [],
    archivedTickets: [],
    sectionsMap: {},
    staff: [],
};

const templates = {
    received: 'Dear Parent, we have received your concern and assigned it to the school team. We will update you after review.',
    progress: 'Dear Parent, action is in progress on your grievance. The assigned staff member will share the next update soon.',
    resolved: 'Dear Parent, your grievance has been reviewed and resolved. Please contact the school office if further support is needed.',
    meeting: 'Dear Parent, we request a short meeting to discuss this grievance and agree on the next action.',
};

document.addEventListener('DOMContentLoaded', () => grievanceManagement.init());

const grievanceManagement = {
    async init() {
        this.bindEvents();
        this.setFooterYear();
        this.renderSavedFilters();
        await this.refreshAll();
        const ticketId = Number(new URLSearchParams(location.search).get('ticket_id'));
        if (ticketId && state.tickets.some(t => Number(t.id) === ticketId)) this.editTicket(ticketId);

    },

    setFooterYear() {
        const el = document.getElementById('footer-year');
        if (el) el.textContent = new Date().getFullYear();
    },

    bindEvents() {
        document.querySelectorAll('[data-grievance-tab]').forEach((tab) => {
            tab.addEventListener('click', () => this.activateTab(tab.dataset.grievanceTab));
        });
        document.getElementById('grievance-add-ticket-btn')?.addEventListener('click', () => this.openQuickModal());
        document.getElementById('grievance-open-register-btn')?.addEventListener('click', () => this.activateTab('register'));
        document.getElementById('grievance-open-reports-btn')?.addEventListener('click', () => this.activateTab('reports'));
        document.getElementById('grievance-refresh-btn')?.addEventListener('click', () => this.loadTickets());
        document.getElementById('grievance-save-btn')?.addEventListener('click', () => this.saveTicket());
        document.getElementById('grievance-reset-btn')?.addEventListener('click', () => this.resetForm());
        document.getElementById('grievance-course')?.addEventListener('change', async () => {
            this.populateSections();
            await this.loadStudents();
        });
        document.getElementById('grievance-section')?.addEventListener('change', () => this.loadStudents());

        ['grievance-search', 'grievance-filter-student'].forEach((id) => {
            document.getElementById(id)?.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') this.loadTickets();
            });
        });
        [
            'grievance-filter-type',
            'grievance-filter-status',
            'grievance-filter-priority',
            'grievance-filter-category',
            'grievance-filter-department',
            'grievance-filter-date-from',
            'grievance-filter-date-to',
        ].forEach((id) => document.getElementById(id)?.addEventListener('change', () => this.loadTickets()));

        document.getElementById('grievance-clear-filters-btn')?.addEventListener('click', () => this.clearFilters());
        document.getElementById('grievance-export-btn')?.addEventListener('click', () => this.exportCSV());
        document.getElementById('grievance-export-pdf-btn')?.addEventListener('click', () => this.exportPDF());
        document.getElementById('grievance-save-filter-btn')?.addEventListener('click', () => this.saveCurrentFilter());
        document.getElementById('grievance-saved-filter')?.addEventListener('change', (event) => this.applySavedFilter(event.target.value));
        document.getElementById('grievance-apply-bulk-btn')?.addEventListener('click', () => this.applyBulkAction());
        document.getElementById('grievance-load-archived-btn')?.addEventListener('click', () => this.loadArchivedTickets());
        document.getElementById('grievance-print-report-btn')?.addEventListener('click', () => window.print());
        document.getElementById('grievance-drawer-close')?.addEventListener('click', () => this.closeDrawer());
        document.getElementById('grievance-quick-close')?.addEventListener('click', () => this.closeQuickModal());
        document.getElementById('grievance-quick-save')?.addEventListener('click', () => this.saveQuickTicket());

        document.getElementById('grievance-description')?.addEventListener('input', function () {
            const counter = document.getElementById('grievance-description-count');
            if (counter) counter.textContent = this.value.length;
        });
        document.getElementById('grievance-template-select')?.addEventListener('change', (event) => {
            this.renderTemplatePreview(event.target.value);
        });
    },

    activateTab(tabName = 'overview') {
        document.querySelectorAll('[data-grievance-tab]').forEach((tab) => {
            const active = tab.dataset.grievanceTab === tabName;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('.grievance-tab-panel').forEach((panel) => {
            panel.classList.toggle('is-active', panel.id === `grievance-tab-${tabName}`);
        });
        if (tabName === 'reports') this.renderReports();
        if (tabName === 'archived' && !state.archivedTickets.length) this.loadArchivedTickets();
    },

    async refreshAll() {
        await Promise.all([this.loadMeta(), this.loadFilters(), this.loadTickets()]);
    },

    async loadMeta() {
        const res = await apiClient.get('/wellbeing/grievances/meta');
        const counts = res.data?.counts || {};
        setText('grievance-total', counts.total ?? 0);
        setText('grievance-open', counts.open ?? 0);
        setText('grievance-inprogress', counts.in_progress ?? 0);
        setText('grievance-resolved', counts.resolved ?? 0);
        setText('grievance-closed', counts.closed ?? 0);
        setText('grievance-urgent', counts.urgent ?? 0);
    },

    async loadFilters() {
        const res = await apiClient.get('/wellbeing/grievances/filters');
        const data = res.data || {};
        state.sectionsMap = data.sections || {};
        state.staff = data.staff || [];
        fillSelect('grievance-course', data.courses || [], 'Select Class');
        fillSelect('grievance-assigned-to', state.staff, 'Unassigned');
        fillSelect('grievance-bulk-assigned-to', state.staff, 'Bulk assign to');
        this.populateSections();
    },

    populateSections() {
        const course = getValue('grievance-course');
        fillSelect('grievance-section', state.sectionsMap[course] || [], 'Select Section');
        const section = document.getElementById('grievance-section');
        if (section) section.disabled = !course;
    },

    async loadStudents() {
        const course = getValue('grievance-course');
        const section = getValue('grievance-section');
        const node = document.getElementById('grievance-student');
        if (!node) return;
        node.innerHTML = '<option value="">Optional Student Link</option>';
        node.disabled = true;
        if (!course || !section) return;
        const res = await apiClient.get(`/studentDetailedView/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
        const students = res.data || [];
        node.innerHTML += students.map((student) => `<option value="${escapeHtml(student.Stud_ID)}">${escapeHtml(student.Stud_Name)} (${escapeHtml(student.Stud_ID)})</option>`).join('');
        node.disabled = false;
    },

    buildTicketParams(extra = {}) {
        return new URLSearchParams({
            q: getValue('grievance-search'),
            student: getValue('grievance-filter-student'),
            complainant_type: getValue('grievance-filter-type'),
            status: getValue('grievance-filter-status'),
            priority: getValue('grievance-filter-priority'),
            category: getValue('grievance-filter-category'),
            department: getValue('grievance-filter-department'),
            date_from: getValue('grievance-filter-date-from'),
            date_to: getValue('grievance-filter-date-to'),
            ...extra,
        });
    },

    async loadTickets() {
        const res = await apiClient.get(`/wellbeing/grievances/tickets?${this.buildTicketParams().toString()}`);
        state.tickets = res.tickets || [];
        this.renderTickets();
        this.renderOverview();
        this.renderReports();
    },

    async loadArchivedTickets() {
        const res = await apiClient.get(`/wellbeing/grievances/tickets?${new URLSearchParams({ status: 'archived' }).toString()}`);
        state.archivedTickets = res.tickets || [];
        this.renderArchivedTickets();
    },

    renderTickets() {
        const body = document.getElementById('grievance-body');
        if (!body) return;
        const badge = document.getElementById('grievance-count-badge');
        if (badge) badge.textContent = state.tickets.length;
        const statusEl = document.getElementById('grievance-table-status');

        if (!state.tickets.length) {
            body.innerHTML = '<tr><td colspan="10" class="ops-empty">No grievance tickets found.</td></tr>';
            if (statusEl) statusEl.textContent = 'No grievance tickets found.';
            return;
        }
        if (statusEl) statusEl.textContent = `${state.tickets.length} ticket${state.tickets.length === 1 ? '' : 's'} loaded.`;

        body.innerHTML = state.tickets.map((ticket) => {
            const priorityClass = ticket.priority === 'critical' ? 'high' : ticket.priority === 'high' ? 'medium' : '';
            const statusClass = ticket.status === 'open' ? '' : ticket.status === 'in_progress' ? 'medium' : ticket.status === 'resolved' ? 'low' : '';
            return `
            <tr>
                <td><label class="sr-only" for="grievance-row-${Number(ticket.id)}">Select ticket ${Number(ticket.id)}</label><input id="grievance-row-${Number(ticket.id)}" type="checkbox" data-ticket-select value="${Number(ticket.id)}"> <span class="ops-subtle">#${Number(ticket.id)}</span></td>
                <td>${ticket.stud_id ? `<a href="StudentSupport.html?stud_id=${encodeURIComponent(ticket.stud_id)}&grievance_id=${Number(ticket.id)}">Meeting / feedback</a><br>` : ''}<strong>${escapeHtml(ticket.title || '')}</strong><br><span class="ops-subtle">${escapeHtml([ticket.course, ticket.section, ticket.department].filter(Boolean).join(' / ') || '')}</span></td>
                <td>${escapeHtml(ticket.complainant_name || '--')}<br><span class="ops-subtle">${escapeHtml(ticket.complainant_type || '')}</span></td>
                <td>${escapeHtml(ticket.category || '--')}<br><span class="ops-subtle">${escapeHtml(ticket.sub_category || '')}</span></td>
                <td><span class="ops-stage-pill ${priorityClass}">${escapeHtml(ticket.priority || '--')}</span></td>
                <td><span class="ops-stage-pill ${statusClass}">${escapeHtml(ticket.status || 'open')}</span></td>
                <td>${escapeHtml(ticket.assigned_to || 'Unassigned')}</td>
                <td>${escapeHtml(ticket.created_at || ticket.date_filed || '--')}</td>
                <td>${escapeHtml(ticket.updated_at || '--')}</td>
                <td class="ops-actions">
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.viewTicket(${Number(ticket.id)})"><i class="ph ph-eye"></i> View</button>
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.editTicket(${Number(ticket.id)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.closeTicket(${Number(ticket.id)})"><i class="ph ph-check-circle"></i> Close</button>
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.reopenTicket(${Number(ticket.id)})"><i class="ph ph-arrow-counter-clockwise"></i> Reopen</button>
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.archiveTicket(${Number(ticket.id)})"><i class="ph ph-archive"></i> Archive</button>
                    <button class="btn btn-danger" type="button" onclick="grievanceManagement.deleteTicket(${Number(ticket.id)})"><i class="ph ph-trash"></i></button>
                </td>
            </tr>
        `}).join('');
    },

    renderArchivedTickets() {
        const body = document.getElementById('grievance-archived-body');
        if (!body) return;
        if (!state.archivedTickets.length) {
            body.innerHTML = '<tr><td colspan="5" class="ops-empty">No archived grievances found.</td></tr>';
            return;
        }
        body.innerHTML = state.archivedTickets.map((ticket) => `
            <tr>
                <td>#${Number(ticket.id)}</td>
                <td>${ticket.stud_id ? `<a href="StudentSupport.html?stud_id=${encodeURIComponent(ticket.stud_id)}&grievance_id=${Number(ticket.id)}">Meeting / feedback</a><br>` : ''}<strong>${escapeHtml(ticket.title || '')}</strong><br><span class="ops-subtle">${escapeHtml(ticket.complainant_name || '')}</span></td>
                <td>${escapeHtml(ticket.category || '--')}</td>
                <td>${escapeHtml(ticket.archived_at || ticket.updated_at || '--')}</td>
                <td class="ops-actions">
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.restoreTicket(${Number(ticket.id)})"><i class="ph ph-arrow-u-up-left"></i> Restore</button>
                    <button class="btn btn-danger" type="button" onclick="grievanceManagement.deleteTicket(${Number(ticket.id)}, true)"><i class="ph ph-trash"></i></button>
                </td>
            </tr>
        `).join('');
    },

    renderOverview() {
        const today = new Date().toISOString().slice(0, 10);
        const active = state.tickets.filter((t) => !['resolved', 'closed', 'archived'].includes(String(t.status || 'open'))).length;
        const overdue = state.tickets.filter((t) => t.due_date && t.due_date < today && !['resolved', 'closed', 'archived'].includes(String(t.status || 'open'))).length;
        const escalated = state.tickets.filter((t) => t.escalation_level).length;
        const closed = state.tickets.filter((t) => ['resolved', 'closed'].includes(String(t.status || ''))).length;
        setText('grievance-active-kpi', active);
        setText('grievance-overdue-kpi', overdue);
        setText('grievance-escalated-kpi', escalated);
        setText('grievance-closure-rate-kpi', `${state.tickets.length ? Math.round((closed / state.tickets.length) * 100) : 0}%`);
        const recent = document.getElementById('grievance-recent-list');
        if (recent) {
            recent.innerHTML = state.tickets.slice(0, 6).map((ticket) => `
                <div class="grievance-list-item">
                    <div><strong>${escapeHtml(ticket.title || '')}</strong><br><span class="ops-subtle">${escapeHtml(ticket.status || 'open')} | ${escapeHtml(ticket.priority || 'medium')}</span></div>
                    <button class="btn btn-secondary" type="button" onclick="grievanceManagement.viewTicket(${Number(ticket.id)})">View</button>
                </div>
            `).join('') || '<div class="ops-empty">No recent grievances loaded.</div>';
        }
    },

    renderReports() {
        const grid = document.getElementById('grievance-report-grid');
        if (!grid) return;
        const blocks = [
            ['Status', countBy(state.tickets, 'status')],
            ['Priority', countBy(state.tickets, 'priority')],
            ['Category', countBy(state.tickets, 'category')],
            ['Department', countBy(state.tickets, 'department')],
            ['Assigned Staff', countBy(state.tickets, 'assigned_to')],
            ['Closure Reasons', countBy(state.tickets, 'closure_reason')],
        ];
        grid.innerHTML = blocks.map(([title, data]) => `
            <article class="grievance-mini-card">
                <span>${escapeHtml(title)}</span>
                <div class="grievance-list">
                    ${Object.entries(data).map(([label, count]) => `<div class="grievance-list-item"><strong>${escapeHtml(label || 'Unspecified')}</strong><span>${count}</span></div>`).join('') || '<div class="ops-empty">No data</div>'}
                </div>
            </article>
        `).join('');
    },

    viewTicket(id) {
        const ticket = this.findTicket(id);
        if (!ticket) return;
        setText('grievance-drawer-title', `Ticket #${ticket.id}`);
        setText('grievance-drawer-subtitle', ticket.title || 'Grievance details');
        const grid = document.getElementById('grievance-detail-grid');
        if (grid) {
            const rows = [
                ['Title', ticket.title],
                ['Complainant', `${ticket.complainant_name || '--'} (${ticket.complainant_type || '--'})`],
                ['Student', ticket.stud_id || '--'],
                ['Class', [ticket.course, ticket.section].filter(Boolean).join(' / ') || '--'],
                ['Category', [ticket.category, ticket.sub_category].filter(Boolean).join(' / ') || '--'],
                ['Department', ticket.department || '--'],
                ['Priority', ticket.priority || '--'],
                ['Status', ticket.status || '--'],
                ['Assigned To', ticket.assigned_to || 'Unassigned'],
                ['Due Date', ticket.due_date || '--'],
                ['Follow-up Date', ticket.follow_up_date || '--'],
                ['Escalation', ticket.escalation_level || '--'],
                ['Description', ticket.description || '--'],
                ['Resolution Notes', ticket.resolution_notes || '--'],
                ['Internal Notes', ticket.internal_notes || '--'],
            ];
            grid.innerHTML = rows.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><p>${escapeHtml(value)}</p></div>`).join('');
        }
        document.getElementById('grievance-view-drawer')?.classList.add('is-open');
    },

    closeDrawer() {
        document.getElementById('grievance-view-drawer')?.classList.remove('is-open');
    },

    editTicket(id) {
        const ticket = this.findTicket(id);
        if (!ticket) return;
        state.editingId = Number(id);
        setValue('grievance-course', ticket.course);
        this.populateSections();
        setValue('grievance-section', ticket.section);
        this.loadStudents().then(() => setValue('grievance-student', ticket.stud_id));
        setValue('grievance-parent-username', ticket.parent_username);
        setValue('grievance-complainant-name', ticket.complainant_name);
        setValue('grievance-complainant-type', ticket.complainant_type || 'student');
        setValue('grievance-category', ticket.category);
        setValue('grievance-sub-category', ticket.sub_category);
        setValue('grievance-department', ticket.department);
        setValue('grievance-priority', ticket.priority || 'medium');
        setValue('grievance-status', ticket.status || 'open');
        setValue('grievance-assigned-to', ticket.assigned_to);
        setValue('grievance-title', ticket.title);
        setValue('grievance-description', ticket.description);
        setValue('grievance-resolution-notes', ticket.resolution_notes);
        setValue('grievance-internal-notes', ticket.internal_notes);
        setValue('grievance-source-channel', ticket.source_channel || 'admin_console');
        setValue('grievance-date-filed', ticket.date_filed || '');
        setValue('grievance-due-date', ticket.due_date || '');
        setValue('grievance-follow-up-date', ticket.follow_up_date || '');
        setValue('grievance-escalation-level', ticket.escalation_level || '');
        setValue('grievance-closure-reason', ticket.closure_reason || '');
        const counter = document.getElementById('grievance-description-count');
        if (counter) counter.textContent = (ticket.description || '').length;
        setText('grievance-form-status', `Editing ticket #${ticket.id}`);
        this.activateTab('entry');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    buildPayload(overrides = {}) {
        return {
            stud_id: getValue('grievance-student'),
            parent_username: getValue('grievance-parent-username'),
            complainant_name: getValue('grievance-complainant-name'),
            complainant_type: getValue('grievance-complainant-type'),
            category: getValue('grievance-category'),
            sub_category: getValue('grievance-sub-category'),
            department: getValue('grievance-department'),
            priority: getValue('grievance-priority'),
            title: getValue('grievance-title'),
            description: getValue('grievance-description'),
            assigned_to: getValue('grievance-assigned-to'),
            status: getValue('grievance-status'),
            source_channel: getValue('grievance-source-channel') || 'admin_console',
            resolution_notes: getValue('grievance-resolution-notes'),
            internal_notes: getValue('grievance-internal-notes'),
            date_filed: getValue('grievance-date-filed'),
            due_date: getValue('grievance-due-date'),
            follow_up_date: getValue('grievance-follow-up-date'),
            escalation_level: getValue('grievance-escalation-level'),
            closure_reason: getValue('grievance-closure-reason'),
            ...overrides,
        };
    },

    async saveTicket() {
        const payload = this.buildPayload();
        if (!payload.title) {
            showToast('Ticket title is required', 'error');
            document.getElementById('grievance-title')?.focus();
            return;
        }
        if (state.editingId) {
            await apiClient.put(`/wellbeing/grievances/tickets/${state.editingId}`, payload);
            showToast('Ticket updated');
        } else {
            await apiClient.post('/wellbeing/grievances/tickets', payload);
            showToast('Ticket created');
        }
        this.resetForm();
        await this.refreshAll();
        this.activateTab('register');
    },

    openQuickModal() {
        document.getElementById('grievance-quick-modal')?.classList.add('is-open');
    },

    closeQuickModal() {
        document.getElementById('grievance-quick-modal')?.classList.remove('is-open');
    },

    async saveQuickTicket() {
        const title = getValue('grievance-quick-title-input');
        if (!title) {
            showToast('Quick ticket title is required', 'error');
            return;
        }
        await apiClient.post('/wellbeing/grievances/tickets', {
            title,
            category: getValue('grievance-quick-category'),
            priority: getValue('grievance-quick-priority') || 'medium',
            description: getValue('grievance-quick-description'),
            status: 'open',
            source_channel: 'admin_console',
        });
        ['grievance-quick-title-input', 'grievance-quick-description'].forEach((id) => setValue(id, ''));
        setValue('grievance-quick-category', '');
        setValue('grievance-quick-priority', 'medium');
        this.closeQuickModal();
        showToast('Quick ticket created');
        await this.refreshAll();
        this.activateTab('register');
    },

    async closeTicket(id) {
        const ticket = this.findTicket(id);
        const notes = prompt('Closure note', ticket?.resolution_notes || 'Resolved and communicated.');
        if (notes === null) return;
        await apiClient.put(`/wellbeing/grievances/tickets/${id}/status`, {
            status: 'closed',
            resolution_notes: notes,
            closure_reason: 'resolved',
        });
        showToast('Ticket closed');
        await this.refreshAll();
    },

    async reopenTicket(id) {
        await apiClient.put(`/wellbeing/grievances/tickets/${id}/status`, {
            status: 'open',
            resolution_notes: '',
            closure_reason: '',
        });
        showToast('Ticket reopened');
        await this.refreshAll();
    },

    async archiveTicket(id) {
        if (!confirm(`Archive ticket #${id}?`)) return;
        await apiClient.put(`/wellbeing/grievances/tickets/${id}/archive`, {});
        showToast('Ticket archived');
        await this.refreshAll();
    },

    async restoreTicket(id) {
        await apiClient.put(`/wellbeing/grievances/tickets/${id}/restore`, {});
        showToast('Ticket restored');
        await Promise.all([this.refreshAll(), this.loadArchivedTickets()]);
    },

    async deleteTicket(id, archived = false) {
        const ticket = this.findTicket(id) || state.archivedTickets.find((item) => Number(item.id) === Number(id));
        const label = ticket ? `"${ticket.title}"` : `#${id}`;
        if (!confirm(`Delete ticket ${label}? This action cannot be undone.`)) return;
        await apiClient.delete(`/wellbeing/grievances/tickets/${id}`);
        showToast('Ticket deleted');
        if (archived) await this.loadArchivedTickets();
        await this.refreshAll();
    },

    async applyBulkAction() {
        const ids = [...document.querySelectorAll('[data-ticket-select]:checked')].map((node) => Number(node.value)).filter(Boolean);
        if (!ids.length) {
            showToast('Select at least one ticket', 'error');
            return;
        }
        const status = getValue('grievance-bulk-status');
        const assignee = getValue('grievance-bulk-assigned-to');
        for (const id of ids) {
            const ticket = this.findTicket(id);
            if (!ticket) continue;
            if (status === 'archived') {
                await apiClient.put(`/wellbeing/grievances/tickets/${id}/archive`, {});
                continue;
            }
            if (assignee) {
                await apiClient.put(`/wellbeing/grievances/tickets/${id}`, {
                    ...normalizeTicketForSave(ticket),
                    assigned_to: assignee,
                    status: status || ticket.status || 'open',
                });
            } else if (status) {
                await apiClient.put(`/wellbeing/grievances/tickets/${id}/status`, { status });
            }
        }
        showToast(`Updated ${ids.length} ticket${ids.length === 1 ? '' : 's'}`);
        await this.refreshAll();
    },

    clearFilters() {
        [
            'grievance-search',
            'grievance-filter-student',
            'grievance-filter-date-from',
            'grievance-filter-date-to',
        ].forEach((id) => setValue(id, ''));
        [
            'grievance-filter-type',
            'grievance-filter-status',
            'grievance-filter-priority',
            'grievance-filter-category',
            'grievance-filter-department',
            'grievance-saved-filter',
        ].forEach((id) => setValue(id, ''));
        this.loadTickets();
    },

    saveCurrentFilter() {
        const name = prompt('Filter name');
        if (!name) return;
        const filters = getSavedFilters();
        filters[name] = {
            q: getValue('grievance-search'),
            student: getValue('grievance-filter-student'),
            complainant_type: getValue('grievance-filter-type'),
            status: getValue('grievance-filter-status'),
            priority: getValue('grievance-filter-priority'),
            category: getValue('grievance-filter-category'),
            department: getValue('grievance-filter-department'),
            date_from: getValue('grievance-filter-date-from'),
            date_to: getValue('grievance-filter-date-to'),
        };
        localStorage.setItem(SAVED_FILTERS_KEY, JSON.stringify(filters));
        this.renderSavedFilters();
        showToast('Filter saved');
    },

    renderSavedFilters() {
        const select = document.getElementById('grievance-saved-filter');
        if (!select) return;
        const filters = getSavedFilters();
        select.innerHTML = '<option value="">Saved Filter</option>' + Object.keys(filters).map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    },

    applySavedFilter(name) {
        const filters = getSavedFilters();
        const filter = filters[name];
        if (!filter) return;
        setValue('grievance-search', filter.q);
        setValue('grievance-filter-student', filter.student);
        setValue('grievance-filter-type', filter.complainant_type);
        setValue('grievance-filter-status', filter.status);
        setValue('grievance-filter-priority', filter.priority);
        setValue('grievance-filter-category', filter.category);
        setValue('grievance-filter-department', filter.department);
        setValue('grievance-filter-date-from', filter.date_from);
        setValue('grievance-filter-date-to', filter.date_to);
        this.loadTickets();
    },

    exportCSV() {
        if (!state.tickets.length) {
            showToast('No tickets to export', 'error');
            return;
        }
        const headers = ['ID', 'Title', 'Complainant', 'Type', 'Category', 'Sub Category', 'Department', 'Priority', 'Status', 'Assigned To', 'Class', 'Section', 'Student ID', 'Source', 'Due Date', 'Follow-up', 'Created', 'Updated'];
        const rows = state.tickets.map((t) => [
            t.id, t.title, t.complainant_name, t.complainant_type, t.category, t.sub_category, t.department,
            t.priority, t.status, t.assigned_to, t.course, t.section, t.stud_id, t.source_channel,
            t.due_date, t.follow_up_date, t.created_at, t.updated_at,
        ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`));
        downloadText(`grievances-${new Date().toISOString().slice(0, 10)}.csv`, [headers.join(','), ...rows.map((r) => r.join(','))].join('\n'), 'text/csv');
        showToast(`Exported ${state.tickets.length} ticket${state.tickets.length === 1 ? '' : 's'}`);
    },

    exportPDF() {
        const report = document.getElementById('grievance-tab-reports')?.innerHTML || '';
        const win = window.open('', '_blank');
        if (!win) return;
        win.document.write(`<html><head><title>Grievance Report</title><link rel="stylesheet" href="common/common.css"><link rel="stylesheet" href="CampusOperations.css"></head><body><main class="ops-shell"><h1>Grievance Report</h1>${report}</main></body></html>`);
        win.document.close();
        win.focus();
        win.print();
    },

    renderTemplatePreview(key) {
        setText('grievance-template-preview', templates[key] || 'Select a template to preview parent communication text.');
    },

    resetForm() {
        state.editingId = null;
        [
            'grievance-parent-username', 'grievance-complainant-name', 'grievance-title',
            'grievance-description', 'grievance-resolution-notes', 'grievance-internal-notes',
            'grievance-date-filed', 'grievance-due-date', 'grievance-follow-up-date', 'grievance-sub-category',
        ].forEach((id) => setValue(id, ''));
        setValue('grievance-course', '');
        this.populateSections();
        const studentNode = document.getElementById('grievance-student');
        if (studentNode) {
            studentNode.innerHTML = '<option value="">Optional Student Link</option>';
            studentNode.disabled = true;
        }
        setValue('grievance-complainant-type', 'student');
        setValue('grievance-category', '');
        setValue('grievance-department', '');
        setValue('grievance-priority', 'medium');
        setValue('grievance-status', 'open');
        setValue('grievance-assigned-to', '');
        setValue('grievance-source-channel', 'admin_console');
        setValue('grievance-escalation-level', '');
        setValue('grievance-closure-reason', '');
        setValue('grievance-template-select', '');
        this.renderTemplatePreview('');
        const counter = document.getElementById('grievance-description-count');
        if (counter) counter.textContent = '0';
        setText('grievance-form-status', 'New ticket');
    },

    findTicket(id) {
        return state.tickets.find((item) => Number(item.id) === Number(id));
    },
};

function getValue(id) {
    return document.getElementById(id)?.value?.trim() || '';
}

function setValue(id, value) {
    const node = document.getElementById(id);
    if (node) node.value = value || '';
}

function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = String(value ?? '');
}

function fillSelect(id, values, placeholder) {
    const node = document.getElementById(id);
    if (!node) return;
    node.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>${(values || []).map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`;
}

function countBy(rows, key) {
    return rows.reduce((acc, row) => {
        const label = row[key] || 'Unspecified';
        acc[label] = (acc[label] || 0) + 1;
        return acc;
    }, {});
}

function normalizeTicketForSave(ticket) {
    return {
        stud_id: ticket.stud_id || '',
        parent_username: ticket.parent_username || '',
        complainant_name: ticket.complainant_name || '',
        complainant_type: ticket.complainant_type || 'student',
        category: ticket.category || '',
        sub_category: ticket.sub_category || '',
        department: ticket.department || '',
        priority: ticket.priority || 'medium',
        title: ticket.title || 'Untitled grievance',
        description: ticket.description || '',
        assigned_to: ticket.assigned_to || '',
        status: ticket.status || 'open',
        source_channel: ticket.source_channel || 'admin_console',
        resolution_notes: ticket.resolution_notes || '',
        internal_notes: ticket.internal_notes || '',
        date_filed: ticket.date_filed || '',
        due_date: ticket.due_date || '',
        follow_up_date: ticket.follow_up_date || '',
        escalation_level: ticket.escalation_level || '',
        closure_reason: ticket.closure_reason || '',
    };
}

function getSavedFilters() {
    try {
        return JSON.parse(localStorage.getItem(SAVED_FILTERS_KEY) || '{}') || {};
    } catch {
        return {};
    }
}

function downloadText(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.grievanceManagement = grievanceManagement;
