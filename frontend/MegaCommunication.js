import { attachDocuments } from './common/drive-documents.js';
import { apiClient, showToast, getSchoolProfileCached } from './common/common.js';
import { confirmSmsReview, mountLiveSmsStatus } from './common/sms-ui.js';

const COLLEGE_CAMPAIGNS = new Set(['college_daily_absence', 'college_subject_attendance', 'college_marks']);

const CAMPAIGN_TEMPLATES = {
    college_daily_absence: {
        title: 'Daily Absences',
        subject: 'Daily attendance alert',
        body: 'Dear Parent, here is the attendance update for %StudName% on %date%.\n%college_summary%\n- %school%',
    },
    college_subject_attendance: {
        title: 'Subject-wise Attendance',
        subject: 'Subject-wise attendance summary',
        body: 'Dear Parent, here is the attendance summary for %StudName% (%date%).\n%college_summary%\n- %school%',
    },
    college_marks: {
        title: 'Published Marks',
        subject: 'Published college exam results',
        body: 'Dear Parent, here are the published results for %StudName% in %EXAM%.\n%college_summary%\n- %school%',
    },
    absentees: {
        title: 'Absentees Alert',
        subject: 'Attendance Alert',
        body: 'Dear Parent, %StudName% was absent on %date%. Please contact the school if leave was already informed. - %school%',
    },
    fee_reminders: {
        title: 'Fee Reminder',
        subject: 'Fee Reminder',
        body: 'Dear Parent, %StudName% of %class% has a pending fee balance of %Amt% for AY %academic_year%. Pending fee types: %Fees%. - %school%',
    },
    exam_results: {
        title: 'Exam Result',
        subject: 'Exam Result Update',
        body: 'Dear Parent, %StudName% completed %EXAM%. Total Marks: %total%. Grade: %grade%. Regards, %school%',
    },
    greetings: {
        title: 'Greetings / Birthday',
        subject: 'Warm Greetings',
        body: 'Dear %StudName%, warm wishes from %school% on %date%.',
    },
};

const PLACEHOLDERS = [
    ['%StudName%', 'Student name'],
    ['%college_summary%', 'College attendance or marks'],
    ['%StudentID%', 'Student ID'],
    ['%date%', 'Selected date'],
    ['%class%', 'Class / section'],
    ['%Amt%', 'Pending fee balance'],
    ['%Fees%', 'Pending fee types'],
    ['%academic_year%', 'Academic year'],
    ['%EXAM%', 'Exam name'],
    ['%total%', 'Total marks'],
    ['%per%', 'Percentage'],
    ['%grade%', 'Grade'],
    ['%school%', 'Institute name'],
    ['{{name}}', 'Alias for student name'],
    ['{{issue_date}}', 'Alias for selected date'],
    ['{{fee_due_amount}}', 'Alias for pending fee amount'],
    ['{{exam_name}}', 'Alias for exam name'],
];

const state = {
    collegeMode: false,
    previewVersion: 0,
    currentYear: '',
    recipients: [],
    templates: [],
    exams: [],
    schoolName: '',
};

document.addEventListener('DOMContentLoaded', () => megaComm.init());

const megaComm = {
    async init() {
        try {
            this.cache();
            mountLiveSmsStatus(document.getElementById('mega-live-phone'));
            this.bind();
            this.renderPlaceholderBank();
            await this.loadSchoolProfile();
            await this.loadMeta();
            this.applyCampaignDefaults(false);
        } catch (error) {
            console.error('Mega communication init failed', error);
            showToast(error.message || 'Failed to initialize communication page', 'error');
        }
    },

    cache() {
        this.els = {
            refresh: document.getElementById('mega-refresh-btn'),
            campaignType: document.getElementById('mega-campaign-type'),
            tabs: Array.from(document.querySelectorAll('.mega-tab')),
            panels: Array.from(document.querySelectorAll('[data-campaign-panel]')),
            tabYears: Array.from(document.querySelectorAll('.js-tab-year')),
            audience: document.getElementById('mega-audience'),
            channel: document.getElementById('mega-channel'),
            course: document.getElementById('mega-course'),
            section: document.getElementById('mega-section'),
            onDate: document.getElementById('mega-on-date'),
            academicYear: document.getElementById('mega-academic-year'),
            academicYearDisplay: document.getElementById('mega-academic-year-display'),
            examName: document.getElementById('mega-exam-name'),
            greetingKind: document.getElementById('mega-greeting-kind'),
            subject: document.getElementById('mega-message-subject'),
            body: document.getElementById('mega-message-body'),
            loadPreview: document.getElementById('mega-load-preview-btn'),
            selectAll: document.getElementById('mega-select-all-btn'),
            clearSelection: document.getElementById('mega-clear-selection-btn'),
            queueBtn: document.getElementById('mega-queue-btn'),
            masterCheckbox: document.getElementById('mega-master-checkbox'),
            selectionNote: document.getElementById('mega-selection-note'),
            recipientBody: document.getElementById('mega-recipient-body'),
            sendStatus: document.getElementById('mega-send-status'),
            currentYear: document.getElementById('mega-current-year'),
            studentCount: document.getElementById('mega-student-count'),
            parentCount: document.getElementById('mega-parent-count'),
            templateCount: document.getElementById('mega-template-count'),
            notificationCount: document.getElementById('mega-notification-count'),
            smsState: document.getElementById('mega-sms-state'),
            waState: document.getElementById('mega-wa-state'),
            receiptSummary: document.getElementById('mega-receipt-summary'),
            channelGrid: document.getElementById('mega-channel-grid'),
            placeholderGrid: document.getElementById('mega-placeholder-grid'),
            templateSelect: document.getElementById('mega-template-select'),
            applyTemplateBtn: document.getElementById('mega-apply-template-btn'),
        };
    },

    async loadSchoolProfile() {
        const profile = await getSchoolProfileCached().catch(() => ({}));
        state.schoolName = profile?.school_name || profile?.SchoolName || profile?.name || state.schoolName;
    },

    bind() {
        this.els.refresh?.addEventListener('click', () => this.loadMeta());
        document.getElementById('mega-retry-data')?.addEventListener('click', () => this.loadMeta());
        this.els.tabs.forEach((tab) => {
            tab.id = `mega-tab-${tab.dataset.campaign}`;
            tab.setAttribute('aria-controls', `mega-panel-${tab.dataset.campaign}`);
            tab.addEventListener('click', () => this.activateTab(tab.dataset.campaign || 'absentees'));
            tab.addEventListener('keydown', (event) => {
                const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
                if (!keys.includes(event.key)) return;
                event.preventDefault();
                const tabs = this.els.tabs.filter(item => !item.hidden), index = tabs.indexOf(tab);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                tabs[next].focus();
                this.activateTab(tabs[next].dataset.campaign || 'absentees');
            });
        });
        this.els.loadPreview?.addEventListener('click', () => this.loadRecipients());
        this.els.selectAll?.addEventListener('click', () => this.setAllRows(true));
        this.els.clearSelection?.addEventListener('click', () => this.setAllRows(false));
        this.els.masterCheckbox?.addEventListener('change', (event) => this.setAllRows(event.target.checked));
        this.els.queueBtn?.addEventListener('click', () => this.addSelectedToQueue());
        this.els.course?.addEventListener('change', () => this.handleFilterChange());
        this.els.section?.addEventListener('change', () => this.handleFilterChange());
        this.els.audience?.addEventListener('change', () => this.renderRecipientRows());
        for (const field of [this.els.channel, this.els.onDate, document.getElementById('mega-college-exam'), document.getElementById('mega-college-from'), document.getElementById('mega-college-student')]) {
            field.addEventListener('change', () => this.invalidateCollegePreview());
        }
        this.els.applyTemplateBtn?.addEventListener('click', () => this.applySelectedTemplate());
    },

    invalidateCollegePreview() {
        if (!COLLEGE_CAMPAIGNS.has(this.els.campaignType.value)) return;
        state.previewVersion += 1;
        state.recipients = [];
        this.renderRecipientRows();
    },

    async handleFilterChange() {
        this.invalidateCollegePreview();
        if (this.els.campaignType.value === 'exam_results') {
            await this.loadExamOptions();
        }
    },

    showDataWarning() {
        const notice = document.getElementById('mega-data-warning');
        if (notice) notice.hidden = false;
    },

    async loadMeta() {
        const notice = document.getElementById('mega-data-warning');
        if (notice) notice.hidden = true;
        const read = endpoint => apiClient.get(endpoint, { onError: () => this.showDataWarning() });
        try {
            const [meta, smsRes, waRes, templateRes, parentsRes, studentsRes, historyRes, receiptRes] = await Promise.all([
                read('/mega-communication/meta'),
                read('/sms-bridge/live-status').catch(() => ({ devices: [] })),
                read('/admin/integrations/whatsapp').catch(() => ({ data: {} })),
                read('/admin/templates/messages').catch(() => ({ data: [] })),
                read('/admin/notifications/parent/parents-list').catch((error) => ({ parents: [], _loadError: error })),
                read('/parent/admin/students').catch((error) => ({ students: [], _loadError: error })),
                read('/admin/notifications/parent?limit=12').catch(() => ({ notifications: [] })),
                read('/mega-communication/queue/receipts/summary').catch(() => ({ rows: [], recent_failures: [] })),
            ]);

            state.collegeMode = meta.college_mode === true;
            document.getElementById('mega-tabs').classList.toggle('college-campaigns', state.collegeMode);
            this.els.tabs.forEach(tab => {
                if (COLLEGE_CAMPAIGNS.has(tab.dataset.campaign)) tab.hidden = !state.collegeMode;
                if (['absentees', 'exam_results'].includes(tab.dataset.campaign)) tab.hidden = state.collegeMode;
            });
            if (state.collegeMode && ['absentees', 'exam_results'].includes(this.els.campaignType.value)) {
                this.activateTab('college_daily_absence');
            }
            state.currentYear = meta.current_academic_year || '';
            state.templates = templateRes.data || [];

            this.els.currentYear.textContent = state.currentYear || '---';
            this.els.academicYear.value = state.currentYear || '';
            if (this.els.academicYearDisplay) {
                this.els.academicYearDisplay.textContent = state.currentYear || '---';
            }
            this.els.tabYears.forEach((node) => { node.textContent = state.currentYear || '---'; });
            this.els.onDate.value = this.els.onDate.value || new Date().toISOString().slice(0, 10);
            this.els.course.innerHTML = '<option value="">All Classes</option>' + (meta.courses || []).map((course) => `<option value="${escapeHtml(course)}">${escapeHtml(course)}</option>`).join('');

            this.els.studentCount.textContent = studentsRes._loadError ? '—' : formatNumber((studentsRes.students || []).length);
            this.els.parentCount.textContent = parentsRes._loadError ? '—' : formatNumber((parentsRes.parents || []).length);
            this.els.templateCount.textContent = formatNumber(state.templates.length);
            this.els.notificationCount.textContent = formatNumber((historyRes.notifications || []).length);
            this.els.smsState.textContent = smsRes.devices?.length ? 'Yes' : 'No';
            this.els.waState.textContent = waRes.data?.provider_name ? 'Yes' : 'No';
            this.renderReceiptSummary(receiptRes);

            this.renderTemplateShortcuts();
            this.renderPlaceholderBank();
            this.renderChannelStatus(smsRes.devices || [], waRes.data || {});
            this.activateTab(this.els.campaignType.value || 'absentees', false);
            const requested = new URLSearchParams(location.search);
            if (requested.get('campaign') === 'exam_results') {
                this.activateTab(state.collegeMode ? 'college_marks' : 'exam_results');
                this.els.channel.value = 'sms';
                const course = requested.get('course');
                if (meta.courses?.includes(course)) this.els.course.value = course;
                this.els.section.value = requested.get('section') || '';
                if (requested.get('year')) {
                    this.els.academicYear.value = requested.get('year');
                    this.els.academicYearDisplay.textContent = requested.get('year');
                }
            } else if (state.collegeMode && requested.get('campaign') === 'college_subject_attendance') {
                this.activateTab('college_subject_attendance');
                this.els.onDate.value = requested.get('through') || this.els.onDate.value;
                document.getElementById('mega-college-from').value = requested.get('from') || '';
                document.getElementById('mega-college-student').value = requested.get('student') || '';
                if (requested.get('year')) {
                    this.els.academicYear.value = requested.get('year');
                    this.els.academicYearDisplay.textContent = requested.get('year');
                }
            }
            await this.loadExamOptions();
        } catch (error) {
            console.error('Mega communication meta load failed', error);
            this.showDataWarning();
        }
    },

    activateTab(campaignType, overwrite = true) {
        const fallback = state.collegeMode ? 'college_daily_absence' : 'absentees';
        if (!this.els.tabs.some(tab => tab.dataset.campaign === campaignType && !tab.hidden)) campaignType = fallback;
        state.previewVersion += 1;
        const college = COLLEGE_CAMPAIGNS.has(campaignType);
        document.getElementById('mega-college-student-field').hidden = !college;
        this.els.audience.disabled = college;
        if (college) this.els.audience.value = 'parent';
        this.els.onDate.closest('.field').hidden = campaignType === 'college_marks';
        this.els.campaignType.value = campaignType;
        this.els.tabs.forEach((tab) => {
            const isActive = tab.dataset.campaign === campaignType;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
            tab.tabIndex = isActive ? 0 : -1;
        });
        this.els.panels.forEach((panel) => {
            panel.classList.toggle('active', panel.dataset.campaignPanel === campaignType);
            panel.id = `mega-panel-${panel.dataset.campaignPanel}`;
            panel.setAttribute('role', 'tabpanel');
            panel.setAttribute('aria-labelledby', `mega-tab-${panel.dataset.campaignPanel}`);
        });
        this.applyCampaignDefaults(overwrite);
        state.recipients = [];
        this.renderRecipientRows();
        if (this.els.sendStatus) {
            this.els.sendStatus.textContent = 'Queue operations now live in the dedicated Message Queue page.';
        }
        if (campaignType === 'exam_results') {
            this.loadExamOptions();
        }
    },

    applyCampaignDefaults(overwrite = true) {
        const type = this.els.campaignType.value;
        const template = CAMPAIGN_TEMPLATES[type];

        document.querySelectorAll('.conditional').forEach((node) => {
            node.style.display = node.dataset.campaign === type ? '' : 'none';
        });

        if (!template) return;
        if (overwrite || !this.els.subject.value.trim()) {
            this.els.subject.value = template.subject;
        }
        if (overwrite || !this.els.body.value.trim()) {
            this.els.body.value = template.body;
        }
    },

    renderChannelStatus(sms, wa) {
        const cards = state.collegeMode ? [
            { title: 'SMS', value: sms.length ? 'Live Android phone connected' : 'Phone offline', note: 'Track SMS delivery in the bridge.' },
            { title: 'WhatsApp', value: wa.provider_name || 'WhatsApp Business', note: 'Uses approved college templates when configured in WhatsApp Setup.' },
            { title: 'Email', value: 'SMTP', note: 'Requires enabled email delivery and configured SMTP credentials.' },
        ] : [
            { title: 'SMS', value: sms.length ? 'Live Android phone connected' : 'Phone offline', cls: sms.length ? 'ok' : 'warn', note: sms.length ? sms.map((phone) => phone.device_name).join(', ') : 'Connect from Live SMS Bridge in the Android app' },
            { title: 'WhatsApp', value: wa.provider_name || 'Not configured', cls: wa.provider_name ? 'ok' : 'warn', note: wa.sender_phone ? `Sender ${wa.sender_phone}` : 'Configure WhatsApp business setup' },
            { title: 'Email', value: 'Future-ready', cls: 'soon', note: 'Page supports campaigns, SMTP adapter can be added next' },
        ];
        this.els.channelGrid.innerHTML = cards.map((item) => `
            <article class="channel-pill">
                <span>${escapeHtml(item.title)}</span>
                <strong>${escapeHtml(item.value)}</strong>
                ${item.cls ? `<div class="pill-badge ${item.cls}">${item.cls === 'ok' ? 'Ready' : item.cls === 'warn' ? 'Setup Needed' : 'Planned'}</div>` : ''}
                <p>${escapeHtml(item.note)}</p>
            </article>
        `).join('');
    },

    renderReceiptSummary(summary = {}) {
        if (!this.els.receiptSummary) return;
        const rows = Array.isArray(summary.rows) ? summary.rows : [];
        const failures = Array.isArray(summary.recent_failures) ? summary.recent_failures : [];
        if (!rows.length) {
            this.els.receiptSummary.innerHTML = '<p class="empty-state">No delivery receipts recorded yet.</p>';
            return;
        }
        this.els.receiptSummary.innerHTML = rows.map(row => `
            <article class="channel-pill"><span>${escapeHtml(row.channel || 'Unknown')}</span>
            <strong>${formatNumber(row.accepted || 0)} accepted · ${formatNumber(row.failed || 0)} failed</strong>
            <p>${formatNumber(row.pending || 0)} pending${failures.length ? ` · ${formatNumber(failures.length)} recent failure(s)` : ''}</p></article>
        `).join('');
    },

    renderPlaceholderBank() {
        if (!this.els?.placeholderGrid) return;
        this.els.placeholderGrid.innerHTML = PLACEHOLDERS.filter(([token]) => state.collegeMode || token !== '%college_summary%').map(([token, note]) => `
            <article class="placeholder-card">
                <h4>${escapeHtml(token)}</h4>
                <small>${escapeHtml(note)}</small>
                <button class="btn btn-secondary" aria-label="Insert ${escapeHtml(note)} placeholder" data-token="${escapeHtml(token)}"><i class="ph ph-plus"></i> Insert</button>
            </article>
        `).join('');

        this.els.placeholderGrid.querySelectorAll('[data-token]').forEach((button) => {
            button.addEventListener('click', () => this.insertAtCursor(button.dataset.token || ''));
        });
    },

    renderTemplateShortcuts() {
        if (!this.els.templateSelect) return;
        const legacyShortcuts = Object.entries(CAMPAIGN_TEMPLATES).map(([key, template]) => ({
            key,
            title: template.title,
            subject: template.subject,
            body: template.body,
            source: 'Legacy Flow',
        }));

        const dbShortcuts = state.templates.slice(0, 4).map((template) => ({
            key: this.deriveCampaignType(template),
            title: template.template_name || 'Saved Template',
            subject: template.subject_line || '',
            body: template.body_text || '',
            source: 'Saved Template',
        }));

        const cards = [...legacyShortcuts, ...dbShortcuts];
        state.templateShortcuts = cards;
        this.els.templateSelect.innerHTML = [
            '<option value="">Select Quick Template</option>',
            ...cards.map((item, index) => `<option value="${index}">${escapeHtml(item.title)} - ${escapeHtml(item.source)}</option>`),
        ].join('');
    },

    applySelectedTemplate() {
        const index = Number(this.els.templateSelect?.value);
        const card = state.templateShortcuts?.[index];
        if (!card) {
            showToast('Select a quick template first', 'error');
            return;
        }
        this.activateTab(card.key || this.els.campaignType.value, false);
        if (card.subject) this.els.subject.value = card.subject;
        if (card.body) this.els.body.value = card.body;
    },

    deriveCampaignType(template) {
        const haystack = `${template.template_name || ''} ${template.notes || ''} ${template.subject_line || ''}`.toLowerCase();
        if (haystack.includes('absent')) return 'absentees';
        if (haystack.includes('fee')) return 'fee_reminders';
        if (haystack.includes('exam') || haystack.includes('result') || haystack.includes('marks')) return 'exam_results';
        if (haystack.includes('birthday') || haystack.includes('greeting')) return 'greetings';
        return this.els?.campaignType?.value || 'greetings';
    },

    insertAtCursor(token) {
        const textarea = this.els.body;
        const start = textarea.selectionStart ?? textarea.value.length;
        const end = textarea.selectionEnd ?? textarea.value.length;
        textarea.value = `${textarea.value.slice(0, start)}${token}${textarea.value.slice(end)}`;
        textarea.focus();
        textarea.selectionStart = textarea.selectionEnd = start + token.length;
    },

    async loadExamOptions() {
        if (!this.els.examName) return;
        const currentValue = this.els.examName.value;
        const course = this.els.course.value.trim();
        if (this.els.campaignType.value !== 'exam_results' || !course) {
            state.exams = [];
            this.els.examName.innerHTML = '<option value="">Select Exam</option>';
            return;
        }

        try {
            const params = new URLSearchParams({
                course,
                academic_year: this.els.academicYear.value || state.currentYear,
                section: this.els.section.value.trim(),
            });
            const result = await apiClient.get(`/mega-communication/exams?${params.toString()}`);
            state.exams = result.exams || [];
            const options = ['<option value="">Select Exam</option>', ...state.exams.map((exam) => `<option value="${escapeHtml(exam)}">${escapeHtml(exam)}</option>`)];
            this.els.examName.innerHTML = options.join('');
            if (state.exams.includes(currentValue)) {
                this.els.examName.value = currentValue;
            }
        } catch (error) {
            console.error('Exam option load failed', error);
            state.exams = [];
            this.els.examName.innerHTML = '<option value="">Select Exam</option>';
        }
    },

    async loadRecipients() {
        try {
            const type = this.els.campaignType.value;
            const course = this.els.course.value.trim();
            const params = new URLSearchParams({
                course,
                section: this.els.section.value.trim(),
                audience: this.els.audience.value,
                academic_year: this.els.academicYear.value || state.currentYear,
            });

            if (COLLEGE_CAMPAIGNS.has(type)) {
                this.invalidateCollegePreview();
                params.set('campaign', type);
                params.set('channel', this.els.channel.value);
                params.set('student_id', document.getElementById('mega-college-student').value.trim());
                const from = document.getElementById('mega-college-from').value;
                if (type === 'college_subject_attendance' && from) params.set('from_date', from);
                if (type === 'college_marks') {
                    params.set('exam', document.getElementById('mega-college-exam').value.trim());
                }
            }

            if (['absentees', 'college_daily_absence', 'college_subject_attendance'].includes(type)) {
                if (!this.els.onDate.value) {
                    showToast('Select a date first', 'error');
                    return;
                }
                params.set('on_date', this.els.onDate.value);
            }

            if (type === 'fee_reminders') {
                params.set('academic_year', this.els.academicYear.value || state.currentYear);
            }

            if (type === 'exam_results') {
                if (!course) {
                    showToast('Select a class for exam results', 'error');
                    return;
                }
                if (!this.els.examName.value.trim()) {
                    showToast('Select an exam first', 'error');
                    return;
                }
                params.set('course', course);
                params.set('exam', this.els.examName.value.trim());
            }

            if (type === 'greetings') {
                params.set('kind', this.els.greetingKind.value);
                params.set('on_date', this.els.onDate.value);
            }

            const endpointMap = {
                absentees: '/mega-communication/preview/absentees',
                fee_reminders: '/mega-communication/preview/fee-reminders',
                exam_results: '/mega-communication/preview/exam-results',
                greetings: '/mega-communication/preview/greetings',
            };

            const version = ++state.previewVersion;
            this.els.selectionNote.textContent = 'Loading recipients from database...';
            const endpoint = COLLEGE_CAMPAIGNS.has(type) ? '/mega-communication/preview/college' : endpointMap[type];
            const result = await apiClient.get(`${endpoint}?${params.toString()}`);
            if (version !== state.previewVersion) return;
            state.recipients = (result.rows || []).map((row) => this.prepareRecipientRow(row));
            this.renderRecipientRows();
        } catch (error) {
            console.error('Recipient preview failed', error);
            showToast(error.message || 'Failed to load recipient preview', 'error');
            this.els.selectionNote.textContent = error.message || 'Failed to load recipients.';
        }
    },

    prepareRecipientRow(row) {
        const college = COLLEGE_CAMPAIGNS.has(this.els.campaignType.value);
        const parentContacts = row.parent_contacts || [];
        return {
            ...row,
            _checked: !college,
            _mobile: row.MobileNumber || '',
            _parentContacts: parentContacts.map((contact, index) => ({
                ...contact,
                id: `${row.Stud_ID || 'stud'}-${index}`,
                selected: contact.selected !== false,
                mobile_number: contact.mobile_number || '',
            })),
        };
    },

    renderRecipientRows() {
        if (!this.els.recipientBody) return;
        if (!state.recipients.length) {
            this.els.recipientBody.innerHTML = '<tr><td colspan="7" class="empty-state">No recipients found for the selected campaign.</td></tr>';
            if (this.els.masterCheckbox) this.els.masterCheckbox.checked = false;
            this.updateSelectionNote();
            return;
        }

        this.els.recipientBody.innerHTML = state.recipients.map((row, index) => `
            <tr>
                <td><input type="checkbox" class="mega-row-check" data-index="${index}" ${row._checked ? 'checked' : ''}></td>
                <td>${escapeHtml(row.Stud_ID)}</td>
                <td>${escapeHtml(row.Stud_Name || '')}</td>
                <td>${escapeHtml(row.Course || '')}</td>
                <td>${escapeHtml(row.Section || '')}</td>
                <td>${this.renderRecipientCell(row, index)}</td>
                <td class="recipient-note">${escapeHtml(this.describeRow(row))}</td>
            </tr>
        `).join('');

        this.bindRecipientEvents();
        this.syncMasterCheckbox();
        this.updateSelectionNote();
    },

    renderRecipientCell(row, rowIndex) {
        if (this.els.audience.value === 'parent') {
            if (!row._parentContacts.length) return 'No linked parent destination for this channel';
            return `
                <div class="recipient-stack">
                    ${row._parentContacts.map((contact, contactIndex) => `
                        <div class="contact-pill">
                            <div class="contact-head">
                                <input type="checkbox" class="mega-parent-check" data-row-index="${rowIndex}" data-contact-index="${contactIndex}" ${contact.selected ? 'checked' : ''}>
                                <div class="contact-copy">
                                    <span class="contact-label">${escapeHtml(contact.label || 'Parent')}</span>
                                    <span class="contact-name">${escapeHtml(contact.recipient_name || '')}</span>
                                </div>
                            </div>
                            ${COLLEGE_CAMPAIGNS.has(this.els.campaignType.value) ? `
                                <span>${escapeHtml(({email: contact.email, portal: contact.parent_username})[this.els.channel.value] || contact.mobile_number)}</span>
                            ` : `
                            <div class="contact-input-wrap">
                                <span class="contact-input-label">Mobile</span>
                                <input type="text" class="add-input compact-input mega-contact-mobile" data-row-index="${rowIndex}" data-contact-index="${contactIndex}" value="${escapeHtml(contact.mobile_number || '')}" placeholder="Mobile number">
                            </div>
                            `}
                        </div>
                    `).join('')}
                </div>
            `;
        }

        return `
            <div class="recipient-stack">
                <input type="text" class="add-input compact-input mega-student-mobile" data-row-index="${rowIndex}" value="${escapeHtml(row._mobile || '')}" placeholder="Mobile number">
            </div>
        `;
    },

    bindRecipientEvents() {
        this.els.recipientBody.querySelectorAll('.mega-row-check').forEach((node) => {
            node.addEventListener('change', (event) => {
                const index = Number(event.target.dataset.index);
                if (!Number.isNaN(index) && state.recipients[index]) {
                    state.recipients[index]._checked = event.target.checked;
                }
                this.syncMasterCheckbox();
                this.updateSelectionNote();
            });
        });

        this.els.recipientBody.querySelectorAll('.mega-student-mobile').forEach((node) => {
            node.addEventListener('input', (event) => {
                const rowIndex = Number(event.target.dataset.rowIndex);
                if (!Number.isNaN(rowIndex) && state.recipients[rowIndex]) {
                    state.recipients[rowIndex]._mobile = event.target.value;
                }
            });
        });

        this.els.recipientBody.querySelectorAll('.mega-parent-check').forEach((node) => {
            node.addEventListener('change', (event) => {
                const rowIndex = Number(event.target.dataset.rowIndex);
                const contactIndex = Number(event.target.dataset.contactIndex);
                const contact = state.recipients[rowIndex]?._parentContacts?.[contactIndex];
                if (contact) {
                    contact.selected = event.target.checked;
                    if (COLLEGE_CAMPAIGNS.has(this.els.campaignType.value) && contact.selected) {
                        state.recipients[rowIndex]._checked = true;
                        this.els.recipientBody.querySelector(`.mega-row-check[data-index="${rowIndex}"]`).checked = true;
                        this.syncMasterCheckbox();
                    }
                }
                this.updateSelectionNote();
            });
        });

        this.els.recipientBody.querySelectorAll('.mega-contact-mobile').forEach((node) => {
            node.addEventListener('click', (event) => event.stopPropagation());
            node.addEventListener('focus', (event) => event.target.select());
            node.addEventListener('input', (event) => {
                const rowIndex = Number(event.target.dataset.rowIndex);
                const contactIndex = Number(event.target.dataset.contactIndex);
                const contact = state.recipients[rowIndex]?._parentContacts?.[contactIndex];
                if (contact) {
                    contact.mobile_number = event.target.value;
                }
            });
        });
    },

    describeRow(row) {
        const type = this.els.campaignType.value;
        if (COLLEGE_CAMPAIGNS.has(type)) return row.college_summary;
        if (type === 'absentees') return `Absent on ${row.On_Date || this.els.onDate.value}`;
        if (type === 'fee_reminders') return `Balance: Rs ${formatNumber(row.balance || 0)} | Fee: ${row.fee_heads || 'Pending fees'}`;
        if (type === 'exam_results') return `Exam: ${row.Exam || this.els.examName.value} | Total: ${formatNumber(row.total_marks || 0)}`;
        if (type === 'greetings') return row.DOB ? `DOB: ${row.DOB}` : 'Greeting audience';
        return '';
    },

    setAllRows(checked) {
        state.recipients = state.recipients.map((row) => ({ ...row, _checked: checked }));
        this.els.recipientBody.querySelectorAll('.mega-row-check').forEach((node) => {
            node.checked = checked;
        });
        this.syncMasterCheckbox();
        this.updateSelectionNote();
    },

    syncMasterCheckbox() {
        const selected = this.getSelectedRows().length;
        if (this.els.masterCheckbox) {
            this.els.masterCheckbox.checked = !!state.recipients.length && selected === state.recipients.length;
        }
    },

    getSelectedRows() {
        return state.recipients.filter((row) => row._checked);
    },

    buildQueueRecipients() {
        const selectedRows = this.getSelectedRows();
        const recipients = [];
        const college = COLLEGE_CAMPAIGNS.has(this.els.campaignType.value);

        selectedRows.forEach((row) => {
            if (this.els.audience.value === 'parent') {
                (row._parentContacts || []).forEach((contact) => {
                    if (!contact.selected || (!college && !String(contact.mobile_number || '').trim())) return;
                    recipients.push({
                        stud_id: row.Stud_ID,
                        stud_name: row.Stud_Name || '',
                        course: row.Course || '',
                        section: row.Section || '',
                        exam_name: row.Exam || this.els.examName.value || '',
                        recipient_name: contact.recipient_name || contact.label || 'Parent',
                        recipient_role: contact.recipient_role || 'parent',
                        parent_username: contact.parent_username || '',
                        mobile_number: String(contact.mobile_number || '').trim(),
                        email: contact.email || '',
                        info_note: this.describeRow(row),
                        message: this.renderMessage(this.els.body.value, row),
                    });
                });
                return;
            }

            recipients.push({
                stud_id: row.Stud_ID,
                stud_name: row.Stud_Name || '',
                course: row.Course || '',
                section: row.Section || '',
                exam_name: row.Exam || this.els.examName.value || '',
                recipient_name: row.Stud_Name || 'Student',
                recipient_role: 'student',
                parent_username: '',
                mobile_number: String(row._mobile || '').trim(),
                email: '',
                info_note: this.describeRow(row),
                message: this.renderMessage(this.els.body.value, row),
            });
        });

        return recipients.filter((item) => item.mobile_number || item.parent_username || item.recipient_role === 'student');
    },

    updateSelectionNote() {
        const count = this.getSelectedRows().length;
        const expandedTargets = this.buildQueueRecipients().length;
        const campaign = CAMPAIGN_TEMPLATES[this.els.campaignType.value]?.title || 'Campaign';
        if (this.els.selectionNote) {
            this.els.selectionNote.textContent = count
                ? `${count} row(s) selected, ${expandedTargets} message target(s) ready for ${campaign}.`
                : 'No recipients selected.';
        }
    },

    async addSelectedToQueue() {
        if (!this.els.body.value.trim()) {
            showToast('Message body is required', 'error');
            return;
        }
        const requested = this.buildQueueRecipients();
        const sms = this.els.channel.value === 'sms';
        const recipients = sms ? requested.filter(({ mobile_number }) => /^\+?[\d().\s-]+$/.test(mobile_number) && /^\d{10,15}$/.test(mobile_number.replace(/\D/g, ''))) : requested;
        if (!recipients.length) {
            showToast('Select at least one valid recipient target', 'error');
            return;
        }

        const payload = {
            academic_year: this.els.academicYear.value || state.currentYear,
            campaign_type: this.els.campaignType.value,
            audience: this.els.audience.value,
            channel: this.els.channel.value,
            subject: this.els.subject.value.trim(),
            message: this.els.body.value.trim(),
            status: 'waiting',
            recipients,
            ...(COLLEGE_CAMPAIGNS.has(this.els.campaignType.value) && {
                source_type: 'college_academics',
                source_ref: this.els.campaignType.value === 'college_marks'
                    ? document.getElementById('mega-college-exam').value.trim()
                    : this.collegeAttendanceReference(),
            }),
        };

        try {
            this.els.queueBtn.disabled = true;
            if (sms) {
                const withoutContacts = this.getSelectedRows().filter((row) => !requested.some((entry) => entry.stud_id === row.Stud_ID)).length;
                if (!await confirmSmsReview(recipients, { skipped: requested.length - recipients.length + withoutContacts, action: 'Add to Queue' })) return;
            }
            this.els.sendStatus.textContent = 'Adding selected messages to queue...';
            const result = await apiClient.post('/mega-communication/queue', payload);
            this.els.sendStatus.textContent = `${result.message || 'Queue updated.'} Use Message Queue to send, retry, or resend.`;
            showToast(result.message || 'Messages added to queue', 'success');
        } catch (error) {
            console.error('Queue add failed', error);
            this.els.sendStatus.textContent = error.message || 'Failed to add to queue';
            showToast(error.message || 'Failed to add messages to queue', 'error');
        } finally {
            this.els.queueBtn.disabled = false;
        }
    },

    collegeAttendanceReference() {
        const from = document.getElementById('mega-college-from').value;
        return [this.els.campaignType.value === 'college_subject_attendance' ? from : '',
            this.els.onDate.value].filter(Boolean).join('/');
    },

    renderMessage(template, row) {
        const dateValue = this.els.onDate.value || new Date().toISOString().slice(0, 10);
        const classLabel = [row.Course, row.Section].filter(Boolean).join('-');
        const replacements = {
            '%StudName%': row.Stud_Name || 'Student',
            '%StudentID%': row.Stud_ID || '',
            '%date%': this.els.campaignType.value === 'college_subject_attendance'
                ? this.collegeAttendanceReference().replace('/', ' to ') : row.On_Date || dateValue,
            '%class%': classLabel,
            '%Amt%': `Rs ${formatNumber(row.balance || 0)}`,
            '%Fees%': row.fee_heads || 'Pending fees',
            '%academic_year%': this.els.academicYear.value || state.currentYear || '',
            '%EXAM%': row.Exam || this.els.examName.value || '',
            '%total%': formatNumber(row.total_marks || 0),
            '%per%': row.Percentage || row.percentage || '',
            '%grade%': row.Grade || row.grade || '',
            '%school%': state.schoolName || 'Institute ERP',
            '{{name}}': row.Stud_Name || 'Student',
            '{{issue_date}}': row.On_Date || dateValue,
            '{{course}}': row.Course || '',
            '{{section}}': row.Section || '',
            '{{academic_year}}': this.els.academicYear.value || state.currentYear || '',
            '{{fee_due_amount}}': `Rs ${formatNumber(row.balance || 0)}`,
            '{{exam_name}}': row.Exam || this.els.examName.value || '',
            '{{marks_total}}': formatNumber(row.total_marks || 0),
            '{{grade}}': row.Grade || row.grade || '',
            '{{school_name}}': state.schoolName || 'Institute ERP',
            '%college_summary%': row.college_summary || '',
        };

        return Object.entries(replacements).reduce((message, [token, value]) => message.replaceAll(token, () => String(value ?? '')), template);
    },
};

function formatNumber(value) {
    const numeric = Number(value || 0);
    return Number.isFinite(numeric) ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(numeric) : '0';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

attachDocuments({context:()=>({record_type:'school',academic_year:document.getElementById('mega-academic-year')?.value||''}),categories:['circular'],title:'Circulars · Drive'});
