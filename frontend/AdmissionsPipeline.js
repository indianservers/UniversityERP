import { attachDocuments } from './common/drive-documents.js';
import { apiClient, applyCurrentDateDefaults, showToast } from './common/common.js';

const STAGES = ['new', 'contacted', 'visit_scheduled', 'visit_done', 'application_started', 'closing'];
const STAGE_LABELS = {
    new: 'New',
    contacted: 'Contacted',
    visit_scheduled: 'Visit Scheduled',
    visit_done: 'Visit Done',
    application_started: 'Application Started',
    closing: 'Closing',
};
const STAGE_SCORE = {
    new: 8,
    contacted: 18,
    visit_scheduled: 36,
    visit_done: 52,
    application_started: 70,
    closing: 84,
};
const CLOSED_OUTCOMES = ['Not Interested'];

const state = {
    editingId: null,
    editingFollowupId: null,
    selectedLeadId: null,
    leads: [],
    visibleLeads: [],
    followupsByLead: new Map(),
    classes: [],
    academicYears: [],
    sourceOptions: [],
};

document.addEventListener('DOMContentLoaded', () => admissionsPipeline.init());

const admissionsPipeline = {
    async init() {
        applyCurrentDateDefaults('#followup-date');
        this.bindEvents();
        await Promise.all([this.loadLookups(), this.refreshAll()]);
    },

    bindEvents() {
        on('lead-save-btn', 'click', () => this.runAction('lead-save-btn', () => this.saveLead()));
        on('lead-reset-btn', 'click', () => this.resetLeadForm());
        on('lead-refresh-btn', 'click', () => this.loadLeads());
        on('lead-new-btn', 'click', () => this.openLeadForm());
        on('lead-form-close-btn', 'click', () => this.closeLeadForm());
        on('detail-close-btn', 'click', () => this.closeDetailDrawer());
        on('lead-phone', 'input', () => this.updateDuplicateWarning());
        on('lead-source-category', 'change', () => this.filterLeadSourceOptions());
        on('lead-source', 'change', () => this.syncSourceCategoryFromSource());

        on('followup-new-btn', 'click', () => this.openFollowupForm());
        on('followup-save-btn', 'click', () => this.runAction('followup-save-btn', () => this.saveFollowup()));
        on('followup-form-close-btn', 'click', () => this.closeFollowupForm());
        on('followup-detail-close-btn', 'click', () => this.closeFollowupDetailDrawer());
        on('followup-template', 'change', () => this.applyFollowupTemplate());
        on('followup-outcome', 'change', () => this.syncOutcomeRequirements());

        on('closing-lead-select', 'change', () => this.selectClosingLead());
        on('closing-won-btn', 'click', () => this.runAction('closing-won-btn', () => this.closeLead('won')));
        on('closing-lost-btn', 'click', () => this.runAction('closing-lost-btn', () => this.closeLead('lost')));
        on('closing-convert-btn', 'click', () => this.convertLeadToStudent());

        document.querySelectorAll('[data-tab-target]').forEach((tab) => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.tabTarget));
        });

        ['lead-filter-stage', 'lead-filter-status', 'lead-filter-bucket', 'lead-filter-archive'].forEach((id) => {
            on(id, 'change', () => this.loadLeads());
        });
        let searchTimer;
        on('lead-search', 'input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => this.loadLeads(), 250);
        });
        ['lead-search', 'lead-filter-class', 'lead-filter-source'].forEach((id) => {
            on(id, 'keydown', (event) => {
                if (event.key === 'Enter') this.loadLeads();
            });
            on(id, 'input', () => this.applyLocalFilters());
        });
        ['lead-filter-priority', 'lead-filter-assigned', 'lead-filter-source-category', 'lead-filter-type'].forEach((id) => {
            on(id, 'change', () => this.applyLocalFilters());
        });

        ['lead-form-modal', 'followup-form-modal', 'lead-detail-drawer', 'followup-detail-drawer'].forEach((id) => {
            document.getElementById(id)?.addEventListener('click', (event) => {
                if (event.target?.id === id) this.closeOverlay(id);
            });
        });
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            this.closeLeadForm();
            this.closeFollowupForm();
            this.closeDetailDrawer();
            this.closeFollowupDetailDrawer();
        });
    },

    async runAction(buttonId, action) {
        const button = document.getElementById(buttonId);
        if (button?.disabled) return;
        if (button) button.disabled = true;
        try {
            await action();
        } catch (error) {
            console.error('Admissions action failed', error);
        } finally {
            if (button) button.disabled = false;
        }
    },

    switchTab(tabName) {
        const target = tabName || 'board';
        document.querySelectorAll('[data-tab-target]').forEach((tab) => {
            tab.classList.toggle('active', tab.dataset.tabTarget === target);
        });
        document.querySelectorAll('[data-tab-panel]').forEach((panel) => {
            panel.classList.toggle('active', panel.dataset.tabPanel === target);
        });
    },

    async refreshAll() {
        await Promise.all([this.loadMeta(), this.loadLeads()]);
    },

    async loadLookups() {
        try {
            const [coursesRes, yearsRes, currentYearRes] = await Promise.all([
                apiClient.get('/admin/settings/courses'),
                apiClient.get('/admin/settings/academicyears'),
                apiClient.get('/admin/currentAcademicYear').catch(() => ({ data: {} })),
            ]);
            state.classes = (coursesRes.data || []).map((row) => row.Course).filter(Boolean);
            state.academicYears = (yearsRes.data || []).map((row) => row.AcademicYears).filter(Boolean);
            populateSelect('lead-class', state.classes, 'Select class');
            populateSelect('closing-class', state.classes, 'Select class');
            populateSelect('lead-year', state.academicYears, 'Select academic year');
            const currentYear = currentYearRes?.data?.AcademicYear || '';
            if (currentYear && state.academicYears.includes(currentYear)) setValue('lead-year', currentYear);
        } catch (error) {
            console.error('Unable to load admissions class/year lookups', error);
            populateSelect('lead-class', [], 'No classes found');
            populateSelect('closing-class', [], 'No classes found');
            populateSelect('lead-year', [], 'No academic years found');
        }
    },

    async loadMeta() {
        const res = await apiClient.get('/admissions-pipeline/meta');
        const counts = res.data?.counts || {};
        state.sourceOptions = res.data?.sources || [];
        text('lead-total', counts.total ?? 0);
        text('lead-open', counts.open ?? 0);
        text('lead-won', counts.won ?? 0);
        text('lead-lost', counts.lost ?? 0);
        text('lead-today', counts.due_today ?? 0);
        text('lead-overdue', counts.overdue ?? 0);
        this.populateSourceControls();
    },

    async loadLeads() {
        const params = new URLSearchParams({
            q: getValue('lead-search'),
            stage: getValue('lead-filter-stage'),
            status: getValue('lead-filter-status'),
            followup_bucket: getValue('lead-filter-bucket'),
            archive: getValue('lead-filter-archive') || 'active',
        });
        const requestId = this.leadsRequestId = (this.leadsRequestId || 0) + 1;
        const res = await apiClient.get(`/admissions-pipeline/leads?${params.toString()}`);
        if (requestId !== this.leadsRequestId) return;
        state.leads = res.leads || [];
        this.populateCounsellors();
        this.populateClosingLeadSelect();
        this.applyLocalFilters();
        this.updateDuplicateWarning();
    },

    applyLocalFilters() {
        const classFilter = getValue('lead-filter-class').toLowerCase();
        const sourceFilter = getValue('lead-filter-source').toLowerCase();
        const sourceCategoryFilter = getValue('lead-filter-source-category');
        const leadTypeFilter = getValue('lead-filter-type');
        const priorityFilter = getValue('lead-filter-priority');
        const assignedFilter = getValue('lead-filter-assigned');

        state.visibleLeads = state.leads.filter((lead) => {
            if (classFilter && !String(lead.class_interest || '').toLowerCase().includes(classFilter)) return false;
            if (sourceFilter && ![
                lead.source,
                lead.source_partner,
                lead.campaign_name,
                lead.area_location,
            ].some((value) => String(value || '').toLowerCase().includes(sourceFilter))) return false;
            if (sourceCategoryFilter && String(lead.source_category || '') !== sourceCategoryFilter) return false;
            if (leadTypeFilter && String(lead.lead_type || '') !== leadTypeFilter) return false;
            if (priorityFilter && String(lead.priority || '') !== priorityFilter) return false;
            if (assignedFilter && String(lead.assigned_to || '') !== assignedFilter) return false;
            return true;
        });

        this.renderLeads();
        this.renderKanban();
        this.renderFollowupPanels();
        this.renderAnalytics();
        this.renderClosingReport();
        this.renderQuickMetrics();
    },

    populateCounsellors() {
        const names = unique(state.leads.map((lead) => lead.assigned_to).filter(Boolean));
        const filter = document.getElementById('lead-filter-assigned');
        const assigned = document.getElementById('lead-assigned');
        const filterCurrent = filter?.value || '';
        const assignedCurrent = assigned?.value || '';
        if (filter) {
            filter.innerHTML = '<option value="">All Counsellors</option>' + names.map(optionHtml).join('');
            filter.value = names.includes(filterCurrent) ? filterCurrent : '';
        }
        if (assigned) {
            assigned.innerHTML = '<option value="">Select counsellor</option>' + names.map(optionHtml).join('') + '<option value="Admissions Office">Admissions Office</option>';
            setValue('lead-assigned', assignedCurrent);
        }
    },

    populateClosingLeadSelect() {
        const select = document.getElementById('closing-lead-select');
        if (!select) return;
        const current = select.value || String(state.selectedLeadId || '');
        const closable = state.leads.filter((lead) => !isArchived(lead));
        select.innerHTML = '<option value="">Select lead</option>' + closable.map((lead) => (
            `<option value="${Number(lead.id)}">${escapeHtml(lead.lead_code || `LEAD-${lead.id}`)} - ${escapeHtml(lead.student_name || '')}</option>`
        )).join('');
        if (current && closable.some((lead) => Number(lead.id) === Number(current))) select.value = current;
        this.selectClosingLead();
    },

    populateSourceControls() {
        const sourceSelect = document.getElementById('lead-source');
        const categorySelect = document.getElementById('lead-source-category');
        if (!sourceSelect || !categorySelect || !state.sourceOptions.length) return;

        const currentSource = sourceSelect.value;
        const currentCategory = categorySelect.value;
        const categories = unique(state.sourceOptions.map((item) => item.category).filter(Boolean));
        categorySelect.innerHTML = '<option value="">Select category</option>' + categories.map(optionHtml).join('');
        categorySelect.value = categories.includes(currentCategory) ? currentCategory : currentCategory;
        this.filterLeadSourceOptions(currentSource);
    },

    filterLeadSourceOptions(preferredSource = '') {
        const sourceSelect = document.getElementById('lead-source');
        if (!sourceSelect) return;
        const category = getValue('lead-source-category');
        const current = preferredSource || sourceSelect.value;
        const options = state.sourceOptions
            .filter((item) => !category || item.category === category)
            .map((item) => item.source_name)
            .filter(Boolean);
        const fallback = [
            'Walk-in', 'Phone Call', 'WhatsApp', 'Website', 'Google Ads', 'Facebook', 'Instagram',
            'Education Consultancy', 'Admission Agent', 'Faculty Referral', 'Staff Referral',
            'Existing Parent', 'Alumni Referral', 'School Event', 'Education Fair',
        ];
        const names = unique(options.length ? options : fallback);
        sourceSelect.innerHTML = '<option value="">Select source</option>' + names.map(optionHtml).join('');
        if (current && names.includes(current)) sourceSelect.value = current;
    },

    syncSourceCategoryFromSource() {
        const source = getValue('lead-source');
        const match = state.sourceOptions.find((item) => item.source_name === source);
        if (match?.category && !getValue('lead-source-category')) {
            setValue('lead-source-category', match.category);
            this.filterLeadSourceOptions(source);
        }
    },

    renderQuickMetrics() {
        const leads = state.visibleLeads.filter((lead) => !isArchived(lead));
        const hot = leads.filter((lead) => lead.priority === 'hot' || scoreLead(lead) >= 70).length;
        const won = leads.filter((lead) => lead.status === 'won').length;
        const avgScore = leads.length ? Math.round(leads.reduce((sum, lead) => sum + scoreLead(lead), 0) / leads.length) : 0;
        const counsellors = unique(leads.map((lead) => lead.assigned_to).filter(Boolean)).length;
        text('lead-hot-count', hot);
        text('lead-conversion-rate', leads.length ? `${Math.round((won / leads.length) * 100)}%` : '0%');
        text('lead-average-score', avgScore);
        text('lead-counsellor-count', counsellors);
        text('lead-partner-count', leads.filter((lead) => ['Partner', 'Referral'].includes(lead.source_category)).length);
        text('lead-faculty-count', leads.filter((lead) => /faculty/i.test(`${lead.source || ''} ${lead.source_partner || ''}`)).length);
    },

    renderLeads() {
        const body = document.getElementById('leads-body');
        if (!body) return;
        if (!state.visibleLeads.length) {
            body.innerHTML = '<tr><td colspan="7" class="ops-empty">No leads found.</td></tr>';
            return;
        }
        body.innerHTML = state.visibleLeads.map((lead) => {
            const score = scoreLead(lead);
            return `
                <tr>
                    <td>
                        <strong>${escapeHtml(lead.lead_code || `LEAD-${lead.id}`)}</strong><br>
                        ${escapeHtml(lead.student_name || '')}<br>
                        ${statusBadge(lead)}
                    </td>
                    <td>
                        ${escapeHtml(lead.primary_phone || '--')}<br>
                        <span class="ops-subtle">${escapeHtml(lead.email || '')}</span>
                    </td>
                    <td>
                        ${escapeHtml(lead.class_interest || '--')}<br>
                        <span class="ops-subtle">${escapeHtml([lead.source_category, lead.source].filter(Boolean).join(' / ') || '')}</span><br>
                        <span class="ops-subtle">${escapeHtml(lead.source_partner || lead.campaign_name || lead.area_location || '')}</span>
                    </td>
                    <td>
                        <span class="ops-stage-pill ${escapeAttr(lead.priority || 'warm')}">${stageLabel(lead.stage)}</span><br>
                        <span class="admission-priority ${escapeAttr(lead.priority || 'warm')}">${escapeHtml(lead.priority || 'warm')}</span>
                    </td>
                    <td><span class="admission-score ${score >= 70 ? 'hot' : (score < 35 ? 'cold' : '')}">${score}</span></td>
                    <td>${escapeHtml(lead.follow_up_date || '--')}<br><span class="ops-subtle">${escapeHtml(lead.next_action || '')}</span></td>
                    <td class="ops-actions admission-action-cell">
                        ${quickActions(lead)}
                        <button class="btn btn-secondary" onclick="admissionsPipeline.showLeadDetails(${Number(lead.id)})"><i class="ph ph-sidebar"></i> View</button>
                        <button class="btn btn-secondary" onclick="admissionsPipeline.editLead(${Number(lead.id)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                        <button class="btn btn-secondary" onclick="admissionsPipeline.selectLead(${Number(lead.id)})"><i class="ph ph-phone-call"></i> Follow-up</button>
                        ${isArchived(lead)
                            ? `<button class="btn btn-secondary" onclick="admissionsPipeline.restoreLead(${Number(lead.id)})"><i class="ph ph-arrow-counter-clockwise"></i> Restore</button>`
                            : `<button class="btn btn-secondary" onclick="admissionsPipeline.archiveLead(${Number(lead.id)})"><i class="ph ph-archive"></i> Archive</button>`}
                        <button class="btn btn-danger" onclick="admissionsPipeline.deleteLead(${Number(lead.id)})"><i class="ph ph-trash"></i> Delete</button>
                    </td>
                </tr>
            `;
        }).join('');
    },

    renderKanban() {
        const board = document.getElementById('lead-kanban');
        if (!board) return;
        const boardLeads = state.visibleLeads.filter((lead) => !isArchived(lead) && !['won', 'lost', 'closed'].includes(lead.status));
        board.innerHTML = STAGES.map((stage) => {
            const leads = boardLeads.filter((lead) => (lead.stage || 'new') === stage);
            return `
                <section class="admission-kanban-column" data-stage="${stage}">
                    <div class="admission-kanban-head"><span>${stageLabel(stage)}</span><span>${leads.length}</span></div>
                    ${leads.length ? leads.map((lead) => this.renderKanbanCard(lead)).join('') : '<div class="ops-empty">No leads</div>'}
                </section>
            `;
        }).join('');
        board.querySelectorAll('.admission-kanban-card').forEach((card) => {
            card.addEventListener('dragstart', (event) => event.dataTransfer.setData('text/plain', card.dataset.leadId));
            card.addEventListener('click', () => this.showLeadDetails(Number(card.dataset.leadId)));
        });
        board.querySelectorAll('.admission-kanban-column').forEach((column) => {
            column.addEventListener('dragover', (event) => {
                event.preventDefault();
                column.classList.add('drag-over');
            });
            column.addEventListener('dragleave', () => column.classList.remove('drag-over'));
            column.addEventListener('drop', async (event) => {
                event.preventDefault();
                column.classList.remove('drag-over');
                await this.moveLeadStage(Number(event.dataTransfer.getData('text/plain')), column.dataset.stage);
            });
        });
    },

    renderKanbanCard(lead) {
        const score = scoreLead(lead);
        return `
            <article class="admission-kanban-card" draggable="true" data-lead-id="${Number(lead.id)}">
                <div class="admission-card-title">
                    <span>${escapeHtml(lead.student_name || 'Unnamed Lead')}</span>
                    <span class="admission-score ${score >= 70 ? 'hot' : (score < 35 ? 'cold' : '')}">${score}</span>
                </div>
                <span class="ops-subtle">${escapeHtml(lead.parent_name || '')} ${lead.primary_phone ? `- ${escapeHtml(lead.primary_phone)}` : ''}</span>
                <span class="ops-subtle">${escapeHtml(lead.class_interest || '--')} - ${escapeHtml(lead.follow_up_date || 'No follow-up')}</span>
                <span class="ops-subtle">${escapeHtml([lead.source_category, lead.source_partner || lead.source].filter(Boolean).join(' - '))}</span>
                <span class="admission-priority ${escapeAttr(lead.priority || 'warm')}">${escapeHtml(lead.priority || 'warm')}</span>
            </article>
        `;
    },

    renderFollowupPanels() {
        const today = todayString();
        const openLeads = state.leads.filter((lead) => (lead.status || 'open') === 'open' && !isArchived(lead));
        this.renderMiniLeadList('followup-today-list', openLeads.filter((lead) => lead.follow_up_date === today), 'No follow-ups due today.');
        this.renderMiniLeadList('followup-overdue-list', openLeads.filter((lead) => lead.follow_up_date && lead.follow_up_date < today), 'No overdue follow-ups.');
        this.renderMiniLeadList('followup-calendar-list', openLeads.filter((lead) => lead.follow_up_date && lead.follow_up_date >= today).sort((a, b) => String(a.follow_up_date).localeCompare(String(b.follow_up_date))).slice(0, 8), 'No upcoming follow-ups.');
    },

    renderMiniLeadList(id, leads, emptyText) {
        const node = document.getElementById(id);
        if (!node) return;
        node.innerHTML = leads.length ? leads.slice(0, 8).map((lead) => `
            <button class="admission-mini-item" type="button" onclick="admissionsPipeline.selectLead(${Number(lead.id)})">
                <strong>${escapeHtml(lead.student_name || lead.lead_code || 'Lead')}</strong>
                <small>${escapeHtml(lead.follow_up_date || '--')} - ${escapeHtml(lead.next_action || lead.primary_phone || '')}</small>
            </button>
        `).join('') : `<div class="ops-empty">${emptyText}</div>`;
    },

    renderAnalytics() {
        const leads = state.visibleLeads;
        this.renderBars('stage-breakdown', countBy(leads, (lead) => stageLabel(lead.stage || 'new')));
        this.renderBars('source-analytics', countBy(leads, (lead) => lead.source || 'Unknown'));
        this.renderBars('source-category-analytics', sourceConversionRows(leads, (lead) => lead.source_category || 'Unmapped'));
        this.renderBars('partner-analytics', sourceConversionRows(leads.filter((lead) => lead.source_partner), (lead) => lead.source_partner || 'Unassigned'));
        this.renderBars('counsellor-workload', counsellorCompletionRows(leads, state.followupsByLead));
        this.renderProbabilitySummary(leads);
    },

    renderBars(id, rows) {
        const node = document.getElementById(id);
        if (!node) return;
        const normalized = Array.isArray(rows) ? rows : [];
        const max = Math.max(1, ...normalized.map((row) => row.total || row.percent || 0));
        node.innerHTML = normalized.length ? normalized.map((row) => `
            <div class="admission-bar-row">
                <span>${escapeHtml(row.label)}</span>
                <strong>${escapeHtml(row.display ?? row.total)}</strong>
                <div class="admission-bar-track"><div class="admission-bar-fill" style="width:${Math.max(6, Math.round(((row.percent ?? row.total) / max) * 100))}%"></div></div>
            </div>
        `).join('') : '<div class="ops-empty">No data yet.</div>';
    },

    renderProbabilitySummary(leads) {
        const node = document.getElementById('probability-summary');
        if (!node) return;
        const groups = [
            { label: 'High', count: leads.filter((lead) => scoreLead(lead) >= 70).length },
            { label: 'Medium', count: leads.filter((lead) => scoreLead(lead) >= 40 && scoreLead(lead) < 70).length },
            { label: 'Low', count: leads.filter((lead) => scoreLead(lead) < 40).length },
        ];
        node.innerHTML = groups.map((group) => `
            <div class="admission-probability-card"><span>${group.label} Probability</span><strong>${group.count}</strong></div>
        `).join('');
    },

    renderClosingReport() {
        const leads = state.leads.filter((lead) => !isArchived(lead));
        const won = leads.filter((lead) => lead.status === 'won').length;
        const lost = leads.filter((lead) => lead.status === 'lost').length;
        const rate = leads.length ? Math.round((won / leads.length) * 100) : 0;
        this.renderBars('closing-report', [
            { label: 'Won', total: won },
            { label: 'Lost', total: lost },
            { label: 'Conversion Rate', total: rate, display: `${rate}%` },
        ]);
        this.renderBars('closing-lost-reasons', countBy(leads.filter((lead) => lead.status === 'lost'), (lead) => lead.lost_reason || 'Not recorded'));
        this.renderBars('closing-source-report', countBy(leads.filter((lead) => ['won', 'lost'].includes(lead.status)), (lead) => `${lead.source || 'Unknown'} - ${lead.status}`));
    },

    openLeadForm() {
        this.resetLeadForm();
        text('lead-form-status', 'New lead - code generated after save');
        this.showLeadForm();
    },

    showLeadForm() {
        this.openOverlay('lead-form-modal');
        setTimeout(() => document.getElementById('lead-student-name')?.focus(), 50);
    },

    closeLeadForm() {
        this.closeOverlay('lead-form-modal');
    },

    editLead(id) {
        const lead = this.findLead(id);
        if (!lead) return;
        state.editingId = Number(id);
        setValue('lead-student-name', lead.student_name);
        setValue('lead-parent-name', lead.parent_name);
        setValue('lead-phone', lead.primary_phone);
        setValue('lead-alt-phone', lead.alternate_phone);
        setValue('lead-email', lead.email);
        setValue('lead-class', lead.class_interest);
        setValue('lead-year', lead.academic_year);
        setValue('lead-source-category', lead.source_category);
        this.filterLeadSourceOptions(lead.source);
        setValue('lead-source', lead.source);
        setValue('lead-source-partner', lead.source_partner);
        setValue('lead-campaign', lead.campaign_name);
        setValue('lead-type', lead.lead_type);
        setValue('lead-quality', lead.lead_quality);
        setValue('lead-fee-plan', lead.expected_fee_plan);
        setValue('lead-area', lead.area_location);
        setValue('lead-contact-time', lead.preferred_contact_time);
        setValue('lead-transport', lead.transport_required);
        setValue('lead-hostel', lead.hostel_required);
        setValue('lead-stage', lead.stage || 'new');
        setValue('lead-priority', normalizePriority(lead.priority));
        setValue('lead-status', lead.status || 'open');
        setValue('lead-assigned', lead.assigned_to);
        setValue('lead-followup-date', normalizeDate(lead.follow_up_date));
        setValue('lead-next-action', lead.next_action);
        setValue('lead-address', lead.address);
        setValue('lead-notes', lead.notes);
        text('lead-form-status', `Editing ${lead.lead_code || `LEAD-${lead.id}`}`);
        this.updateDuplicateWarning();
        this.showLeadForm();
    },

    async selectLead(id) {
        state.selectedLeadId = Number(id);
        const lead = this.findLead(id);
        text('followup-selected', lead ? (lead.lead_code || lead.student_name) : `Lead ${id}`);
        setValue('closing-lead-select', String(id));
        this.selectClosingLead();
        this.switchTab('followup');
        await this.loadFollowups(id);
    },

    async showLeadDetails(id) {
        const lead = this.findLead(id);
        if (!lead) return;
        text('detail-lead-title', lead.student_name || lead.lead_code || 'Lead Details');
        text('detail-lead-subtitle', `${lead.lead_code || `LEAD-${lead.id}`} - ${stageLabel(lead.stage)} - ${lead.primary_phone || 'No phone'}`);
        const score = scoreLead(lead);
        const body = document.getElementById('lead-detail-body');
        if (body) {
            body.innerHTML = `
                <div class="admission-quick-actions">${quickActions(lead)}</div>
                ${[
                    ['Status', statusLabel(lead)],
                    ['Parent', lead.parent_name],
                    ['Primary Phone', lead.primary_phone],
                    ['Alternate Phone', lead.alternate_phone],
                    ['Email', lead.email],
                    ['Class Interest', lead.class_interest],
                    ['Academic Year', lead.academic_year],
                    ['Source Category', lead.source_category],
                    ['Source', lead.source],
                    ['Partner / Faculty', lead.source_partner],
                    ['Campaign', lead.campaign_name],
                    ['Lead Type', lead.lead_type],
                    ['Lead Quality', lead.lead_quality],
                    ['Fee Plan Interest', lead.expected_fee_plan],
                    ['Area / Location', lead.area_location],
                    ['Preferred Contact', lead.preferred_contact_time],
                    ['Transport', lead.transport_required],
                    ['Hostel', lead.hostel_required],
                    ['Assigned To', lead.assigned_to],
                    ['Priority', lead.priority],
                    ['Next Follow-up', lead.follow_up_date],
                    ['Next Action', lead.next_action],
                    ['Lead Score', `${score}/100`],
                    ['Address', lead.address],
                    ['Notes', lead.notes],
                    ['Lost Reason', lead.lost_reason],
                    ['Admission Number', lead.admission_number],
                    ['Joining Date', lead.joining_date],
                    ['Application Fee', lead.application_fee_status],
                    ['Documents', parseChecklist(lead.document_checklist).join(', ')],
                    ['Archive Reason', lead.archive_reason],
                ].map(detailRow).join('')}
            `;
        }
        this.openOverlay('lead-detail-drawer');
        await this.loadFollowups(id, { detailOnly: true });
    },

    closeDetailDrawer() {
        this.closeOverlay('lead-detail-drawer');
    },

    async loadFollowups(id, options = {}) {
        const res = await apiClient.get(`/admissions-pipeline/leads/${id}/followups`);
        const rows = res.followups || [];
        state.followupsByLead.set(Number(id), rows);
        if (!options.detailOnly) this.renderFollowupTable(rows);
        this.renderTimeline(options.detailOnly ? 'lead-detail-timeline' : 'lead-contact-timeline', id, rows);
        if (options.detailOnly) this.renderTimeline('lead-detail-timeline', id, rows);
    },

    renderFollowupTable(rows) {
        const body = document.getElementById('followups-body');
        if (!body) return;
        body.innerHTML = rows.length ? rows.map((row) => `
            <tr>
                <td>${escapeHtml(row.follow_up_date || '--')}</td>
                <td>${escapeHtml(row.interaction_mode || '--')}</td>
                <td>${escapeHtml(row.outcome || '--')}</td>
                <td>${escapeHtml(stageLabel(row.next_stage) || '--')}</td>
                <td class="ops-actions">
                    <button class="btn btn-secondary" onclick="admissionsPipeline.showFollowupDetails(${Number(row.id)})"><i class="ph ph-sidebar"></i> View</button>
                    <button class="btn btn-secondary" onclick="admissionsPipeline.editFollowup(${Number(row.id)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                    <button class="btn btn-danger" onclick="admissionsPipeline.deleteFollowup(${Number(row.id)})"><i class="ph ph-trash"></i> Delete</button>
                </td>
            </tr>
        `).join('') : '<tr><td colspan="5" class="ops-empty">No follow-ups logged for this lead.</td></tr>';
    },

    renderTimeline(containerId, leadId, rows) {
        const node = document.getElementById(containerId);
        if (!node) return;
        const lead = this.findLead(leadId);
        const contactItems = [
            { date: lead?.created_at || '', title: 'Lead captured', detail: `${lead?.parent_name || 'Parent'} - ${lead?.primary_phone || 'No phone'} - ${lead?.source || 'Unknown source'}` },
            ...rows.map((row) => ({ date: row.created_at || row.follow_up_date || '', title: row.outcome || row.interaction_mode || 'Follow-up', detail: `${row.follow_up_date || '--'} - ${row.remarks || row.next_stage || row.next_follow_up_date || ''}` })),
        ];
        node.innerHTML = contactItems.map((item) => `
            <div class="admission-timeline-item">
                <span>${escapeHtml(formatDateTime(item.date))}</span>
                <strong>${escapeHtml(item.title)}</strong>
                <div class="ops-subtle">${escapeHtml(item.detail || '')}</div>
            </div>
        `).join('');
    },

    resetLeadForm() {
        state.editingId = null;
        [
            'lead-student-name', 'lead-parent-name', 'lead-phone', 'lead-alt-phone', 'lead-email',
            'lead-class', 'lead-year', 'lead-source-category', 'lead-source', 'lead-source-partner',
            'lead-campaign', 'lead-type', 'lead-quality', 'lead-fee-plan', 'lead-area', 'lead-contact-time',
            'lead-transport', 'lead-hostel', 'lead-assigned', 'lead-followup-date',
            'lead-next-action', 'lead-address', 'lead-notes',
        ].forEach((id) => setValue(id, ''));
        setValue('lead-stage', 'new');
        setValue('lead-priority', 'warm');
        setValue('lead-status', 'open');
        if (!getValue('lead-year') && state.academicYears.length) setValue('lead-year', state.academicYears[0]);
        this.filterLeadSourceOptions();
        text('lead-form-status', 'New lead');
        this.updateDuplicateWarning();
    },

    buildLeadPayload(leadOverride = null) {
        const lead = leadOverride || {};
        return {
            student_name: lead.student_name ?? getValue('lead-student-name'),
            parent_name: lead.parent_name ?? getValue('lead-parent-name'),
            primary_phone: lead.primary_phone ?? getValue('lead-phone'),
            alternate_phone: lead.alternate_phone ?? getValue('lead-alt-phone'),
            email: lead.email ?? getValue('lead-email'),
            class_interest: lead.class_interest ?? getValue('lead-class'),
            academic_year: lead.academic_year ?? getValue('lead-year'),
            source_category: lead.source_category ?? getValue('lead-source-category'),
            source: lead.source ?? getValue('lead-source'),
            source_partner: lead.source_partner ?? getValue('lead-source-partner'),
            campaign_name: lead.campaign_name ?? getValue('lead-campaign'),
            lead_type: lead.lead_type ?? getValue('lead-type'),
            lead_quality: lead.lead_quality ?? getValue('lead-quality'),
            expected_fee_plan: lead.expected_fee_plan ?? getValue('lead-fee-plan'),
            preferred_contact_time: lead.preferred_contact_time ?? getValue('lead-contact-time'),
            area_location: lead.area_location ?? getValue('lead-area'),
            transport_required: lead.transport_required ?? getValue('lead-transport'),
            hostel_required: lead.hostel_required ?? getValue('lead-hostel'),
            stage: lead.stage ?? getValue('lead-stage'),
            priority: normalizePriority(lead.priority ?? getValue('lead-priority')),
            status: lead.status ?? getValue('lead-status'),
            assigned_to: lead.assigned_to ?? getValue('lead-assigned'),
            follow_up_date: normalizeDate(lead.follow_up_date ?? getValue('lead-followup-date')),
            next_action: lead.next_action ?? getValue('lead-next-action'),
            address: lead.address ?? getValue('lead-address'),
            notes: lead.notes ?? getValue('lead-notes'),
        };
    },

    async saveLead() {
        const payload = this.buildLeadPayload();
        if (!payload.student_name) return showToast('Student name is required', 'error');

        if (state.editingId) {
            await apiClient.put(`/admissions-pipeline/leads/${state.editingId}`, payload);
            showToast('Lead updated successfully');
        } else {
            await apiClient.post('/admissions-pipeline/leads', payload);
            showToast('Lead created successfully');
        }
        this.resetLeadForm();
        this.closeLeadForm();
        await this.refreshAll();
    },

    async moveLeadStage(id, stage) {
        const lead = this.findLead(id);
        if (!lead || lead.stage === stage || isArchived(lead)) return;
        await apiClient.put(`/admissions-pipeline/leads/${id}`, this.buildLeadPayload({ ...lead, stage, status: lead.status || 'open' }));
        showToast(`Lead moved to ${stageLabel(stage)}`);
        await this.refreshAll();
    },

    openFollowupForm(followupId = null) {
        if (!state.selectedLeadId) return showToast('Select a lead first', 'error');
        state.editingFollowupId = followupId ? Number(followupId) : null;
        if (!followupId) {
            this.resetFollowupForm();
            text('followup-form-status', 'New follow-up');
        }
        this.openOverlay('followup-form-modal');
    },

    closeFollowupForm() {
        this.closeOverlay('followup-form-modal');
    },

    resetFollowupForm() {
        state.editingFollowupId = null;
        setValue('followup-date', todayString());
        setValue('followup-mode', 'Call');
        setValue('followup-outcome', '');
        setValue('followup-template', '');
        setValue('followup-next-stage', '');
        setValue('followup-next-date', '');
        setValue('followup-remarks', '');
        this.syncOutcomeRequirements();
    },

    editFollowup(followupId) {
        const row = this.findFollowup(followupId);
        if (!row) return;
        state.editingFollowupId = Number(followupId);
        setValue('followup-date', normalizeDate(row.follow_up_date));
        setValue('followup-mode', row.interaction_mode || 'Call');
        setValue('followup-outcome', row.outcome);
        setValue('followup-next-stage', row.next_stage);
        setValue('followup-next-date', normalizeDate(row.next_follow_up_date));
        setValue('followup-remarks', row.remarks);
        text('followup-form-status', `Editing follow-up #${row.id}`);
        this.syncOutcomeRequirements();
        this.openFollowupForm(followupId);
    },

    showFollowupDetails(followupId) {
        const row = this.findFollowup(followupId);
        if (!row) return;
        text('detail-followup-title', row.outcome || 'Follow-up Details');
        text('detail-followup-subtitle', `${row.follow_up_date || '--'} - ${row.interaction_mode || '--'}`);
        const body = document.getElementById('followup-detail-body');
        if (body) {
            body.innerHTML = [
                ['Date', row.follow_up_date],
                ['Mode', row.interaction_mode],
                ['Outcome', row.outcome],
                ['Next Stage', stageLabel(row.next_stage)],
                ['Next Follow-up', row.next_follow_up_date],
                ['Remarks', row.remarks],
                ['Created', formatDateTime(row.created_at)],
                ['Updated', formatDateTime(row.updated_at)],
            ].map(detailRow).join('');
        }
        this.openOverlay('followup-detail-drawer');
    },

    closeFollowupDetailDrawer() {
        this.closeOverlay('followup-detail-drawer');
    },

    applyFollowupTemplate() {
        const template = getValue('followup-template');
        if (template && !getValue('followup-remarks')) setValue('followup-remarks', template);
    },

    syncOutcomeRequirements() {
        const nextDate = document.getElementById('followup-next-date');
        if (!nextDate) return;
        const outcome = getValue('followup-outcome');
        nextDate.required = Boolean(outcome && !CLOSED_OUTCOMES.includes(outcome));
    },

    async saveFollowup() {
        if (!state.selectedLeadId) return showToast('Select a lead first', 'error');
        const payload = {
            follow_up_date: getValue('followup-date'),
            interaction_mode: getValue('followup-mode'),
            outcome: getValue('followup-outcome'),
            remarks: getValue('followup-remarks'),
            next_stage: getValue('followup-next-stage'),
            next_follow_up_date: getValue('followup-next-date'),
        };
        if (!payload.follow_up_date || !payload.outcome) return showToast('Follow-up date and outcome are required', 'error');
        if (payload.next_follow_up_date && payload.next_follow_up_date < payload.follow_up_date) return showToast('Next follow-up cannot be before the interaction date', 'error');
        if (payload.outcome && !CLOSED_OUTCOMES.includes(payload.outcome) && !payload.next_follow_up_date) {
            return showToast('Next follow-up date is required for this outcome', 'error');
        }
        if (state.editingFollowupId) {
            await apiClient.put(`/admissions-pipeline/followups/${state.editingFollowupId}`, payload);
            showToast('Follow-up updated');
        } else {
            await apiClient.post(`/admissions-pipeline/leads/${state.selectedLeadId}/followups`, payload);
            showToast('Follow-up saved');
        }
        this.closeFollowupForm();
        this.resetFollowupForm();
        await this.refreshAll();
        await this.loadFollowups(state.selectedLeadId);
    },

    async deleteFollowup(followupId) {
        if (!confirm('Delete this follow-up?')) return;
        await apiClient.delete(`/admissions-pipeline/followups/${followupId}`);
        showToast('Follow-up deleted');
        await this.refreshAll();
        if (state.selectedLeadId) await this.loadFollowups(state.selectedLeadId);
    },

    async archiveLead(id) {
        const reason = prompt('Archive reason (optional):');
        if (reason === null) return;
        await apiClient.post(`/admissions-pipeline/leads/${id}/archive`, { reason });
        showToast('Lead archived');
        await this.refreshAll();
    },

    async restoreLead(id) {
        await apiClient.post(`/admissions-pipeline/leads/${id}/restore`, {});
        showToast('Lead restored');
        await this.refreshAll();
    },

    async deleteLead(id) {
        if (!confirm('Delete this lead permanently? This cannot be undone.')) return;
        await apiClient.delete(`/admissions-pipeline/leads/${id}`);
        if (state.selectedLeadId === Number(id)) {
            state.selectedLeadId = null;
            text('followup-selected', 'No lead selected');
            this.renderFollowupTable([]);
        }
        showToast('Lead deleted');
        await this.refreshAll();
    },

    selectClosingLead() {
        const id = Number(getValue('closing-lead-select'));
        const lead = this.findLead(id);
        document.querySelectorAll('.admission-checklist input').forEach((input) => {
            input.checked = Boolean(lead && parseChecklist(lead.document_checklist).includes(input.value));
        });
        ['closing-class', 'closing-admission-no', 'closing-joining-date', 'closing-fee-status', 'closing-lost-reason'].forEach((field) => setValue(field, ''));
        if (!lead) return;
        setValue('closing-class', lead.class_interest);
        setValue('closing-admission-no', lead.admission_number);
        setValue('closing-joining-date', normalizeDate(lead.joining_date));
        setValue('closing-fee-status', lead.application_fee_status);
        setValue('closing-lost-reason', lead.lost_reason);
    },

    closingPayload(status) {
        return {
            close_status: status,
            lost_reason: getValue('closing-lost-reason'),
            admission_number: getValue('closing-admission-no'),
            class_interest: getValue('closing-class'),
            joining_date: getValue('closing-joining-date'),
            application_fee_status: getValue('closing-fee-status'),
            document_checklist: [...document.querySelectorAll('.admission-checklist input:checked')].map((item) => item.value),
            converted_student_id: '',
        };
    },

    async closeLead(status) {
        const leadId = Number(getValue('closing-lead-select'));
        if (!leadId) return showToast('Select a lead to close', 'error');
        const payload = this.closingPayload(status);
        if (status === 'won') {
            if (!payload.admission_number) return showToast('Admission number is required', 'error');
            if (payload.document_checklist.length < 3) return showToast('Select required documents before closing won', 'error');
        }
        if (status === 'lost' && !payload.lost_reason) return showToast('Lost reason is required', 'error');
        await apiClient.post(`/admissions-pipeline/leads/${leadId}/close`, payload);
        showToast(status === 'won' ? 'Lead closed as won' : 'Lead closed as lost');
        await this.refreshAll();
    },

    convertLeadToStudent() {
        const leadId = Number(getValue('closing-lead-select'));
        const lead = this.findLead(leadId);
        if (!lead) return showToast('Select a lead first', 'error');
        if (lead.status !== 'won') return showToast('Close the lead as won before converting', 'error');
        if (lead.converted_student_id) {
            window.location.href = `StudentDetailedView.html?stud_id=${encodeURIComponent(lead.converted_student_id)}`;
            return;
        }
        window.location.href = `addStudent.html?lead_id=${Number(lead.id)}`;
    },

    updateDuplicateWarning() {
        const warning = document.getElementById('duplicate-warning');
        if (!warning) return;
        const duplicates = this.duplicateLeads();
        if (!duplicates.length) {
            warning.classList.add('hidden');
            warning.textContent = '';
            return;
        }
        warning.classList.remove('hidden');
        warning.textContent = `Shared family phone — review existing enquiries: ${duplicates.map((lead) => lead.lead_code || lead.student_name).join(', ')}`;
    },

    hasDuplicatePhone() {
        return this.duplicateLeads().length > 0;
    },

    duplicateLeads() {
        const phone = normalizePhone(getValue('lead-phone'));
        if (!phone) return [];
        return state.leads.filter((lead) => {
            if (Number(lead.id) === Number(state.editingId)) return false;
            return normalizePhone(lead.primary_phone) === phone || normalizePhone(lead.alternate_phone) === phone;
        });
    },

    findLead(id) {
        return state.leads.find((item) => Number(item.id) === Number(id));
    },

    findFollowup(followupId) {
        for (const rows of state.followupsByLead.values()) {
            const row = rows.find((item) => Number(item.id) === Number(followupId));
            if (row) return row;
        }
        return null;
    },

    openOverlay(id) {
        const node = document.getElementById(id);
        node?.classList.remove('hidden');
        node?.setAttribute('aria-hidden', 'false');
    },

    closeOverlay(id) {
        const node = document.getElementById(id);
        node?.classList.add('hidden');
        node?.setAttribute('aria-hidden', 'true');
    },
};

function scoreLead(lead) {
    if ((lead.status || '') === 'won') return 100;
    if ((lead.status || '') === 'lost') return 5;
    if (isArchived(lead)) return 0;
    let score = STAGE_SCORE[lead.stage || 'new'] || 12;
    if (lead.priority === 'hot') score += 16;
    if (lead.priority === 'warm') score += 8;
    if (lead.priority === 'cold') score -= 4;
    if (lead.primary_phone) score += 6;
    if (lead.email) score += 4;
    if (lead.follow_up_date) score += 8;
    if (lead.next_action) score += 6;
    if (lead.source_category === 'Partner' || /consult|agent/i.test(`${lead.source || ''} ${lead.source_partner || ''}`)) score += 7;
    if (/faculty|staff|parent|alumni/i.test(`${lead.source || ''} ${lead.source_partner || ''}`)) score += 6;
    if (lead.lead_quality === 'High Intent') score += 12;
    if (lead.lead_quality === 'Qualified') score += 7;
    if (lead.lead_quality === 'Low Fit') score -= 8;
    if (lead.transport_required === 'Required' || lead.hostel_required === 'Required') score += 3;
    score += Math.min(12, Number(lead.followup_count || 0) * 4);
    if (lead.follow_up_date && lead.follow_up_date < todayString() && (lead.status || 'open') === 'open') score -= 10;
    return Math.max(0, Math.min(100, score));
}

function getValue(id) {
    return document.getElementById(id)?.value?.trim() || '';
}

function setValue(id, value) {
    const node = document.getElementById(id);
    if (!node) return;
    const safeValue = value || '';
    if (node.tagName === 'SELECT' && safeValue && !Array.from(node.options).some((option) => option.value === safeValue)) {
        node.appendChild(new Option(safeValue, safeValue));
    }
    node.value = safeValue;
}

function text(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = String(value ?? '');
}

function on(id, eventName, handler) {
    document.getElementById(id)?.addEventListener(eventName, handler);
}

function populateSelect(id, values, placeholder) {
    const select = document.getElementById(id);
    if (!select) return;
    const current = select.value;
    const uniqueValues = unique(values);
    select.innerHTML = [`<option value="">${escapeHtml(placeholder)}</option>`, ...uniqueValues.map(optionHtml)].join('');
    if (current && uniqueValues.includes(current)) select.value = current;
}

function optionHtml(value) {
    return `<option value="${escapeAttr(value)}">${escapeHtml(value)}</option>`;
}

function normalizeDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : '';
}

function todayString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function stageLabel(value) {
    if (!value) return '';
    return STAGE_LABELS[value] || String(value).replace(/_/g, ' ');
}

function unique(values) {
    return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function countBy(items, getLabel) {
    const map = new Map();
    items.forEach((item) => {
        const label = String(getLabel(item) || 'Unknown');
        map.set(label, (map.get(label) || 0) + 1);
    });
    return [...map.entries()].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

function sourceConversionRows(leads, getLabel) {
    const grouped = new Map();
    leads.forEach((lead) => {
        const label = String(getLabel(lead) || 'Unknown');
        const row = grouped.get(label) || { label, total: 0, won: 0 };
        row.total += 1;
        if (lead.status === 'won') row.won += 1;
        grouped.set(label, row);
    });
    return [...grouped.values()].map((row) => {
        const percent = row.total ? Math.round((row.won / row.total) * 100) : 0;
        return { label: row.label, total: row.total, percent, display: `${row.total} leads / ${percent}% won` };
    }).sort((a, b) => b.total - a.total || b.percent - a.percent || a.label.localeCompare(b.label));
}

function counsellorCompletionRows(leads) {
    const grouped = new Map();
    leads.forEach((lead) => {
        const name = lead.assigned_to || 'Unassigned';
        const row = grouped.get(name) || { label: name, total: 0, done: 0 };
        row.total += 1;
        if (Number(lead.followup_count || 0) > 0 || ['won', 'lost', 'closed'].includes(lead.status)) row.done += 1;
        grouped.set(name, row);
    });
    return [...grouped.values()].map((row) => {
        const percent = row.total ? Math.round((row.done / row.total) * 100) : 0;
        return { label: row.label, total: percent, percent, display: `${percent}% (${row.done}/${row.total})` };
    }).sort((a, b) => b.percent - a.percent || a.label.localeCompare(b.label));
}

function normalizePhone(value) {
    return String(value || '').replace(/\D/g, '').slice(-10);
}

function normalizePriority(value) {
    const raw = String(value || '').toLowerCase();
    if (raw === 'high') return 'hot';
    if (raw === 'medium') return 'warm';
    if (raw === 'low') return 'cold';
    return raw || 'warm';
}

function isArchived(lead) {
    return Number(lead.archived || 0) === 1 || lead.status === 'archived';
}

function statusLabel(lead) {
    return isArchived(lead) ? 'Archived' : (lead.status || 'open');
}

function statusBadge(lead) {
    const label = statusLabel(lead);
    return `<span class="admission-status-badge ${escapeAttr(String(label).toLowerCase())}">${escapeHtml(label)}</span>`;
}

function quickActions(lead) {
    const phone = normalizePhone(lead.primary_phone || lead.alternate_phone);
    const email = lead.email || '';
    const sms = phone ? `sms:${phone}` : '#';
    return `
        <a class="admission-icon-action" title="Call" href="${phone ? `tel:${phone}` : '#'}"><i class="ph ph-phone"></i></a>
        <a class="admission-icon-action" title="WhatsApp" target="_blank" rel="noopener" href="${phone ? `https://wa.me/91${phone}` : '#'}"><i class="ph ph-whatsapp-logo"></i></a>
        <a class="admission-icon-action" title="SMS" href="${sms}"><i class="ph ph-chat-text"></i></a>
        <a class="admission-icon-action" title="Email" href="${email ? `mailto:${escapeAttr(email)}` : '#'}"><i class="ph ph-envelope"></i></a>
    `;
}

function detailRow([label, value]) {
    return `<div class="admission-detail-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '--')}</strong></div>`;
}

function parseChecklist(value) {
    if (Array.isArray(value)) return value;
    try {
        const parsed = JSON.parse(value || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function formatDateTime(value) {
    const raw = String(value || '').trim();
    if (!raw) return '--';
    return raw.replace('T', ' ').slice(0, 19);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
}

window.admissionsPipeline = admissionsPipeline;

attachDocuments({context:()=>({record_type:'admission',record_id:String(state.selectedLeadId||'')}),categories:['admission'],title:'Selected admission lead forms · Drive'});
