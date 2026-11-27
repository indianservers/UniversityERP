import { initWhatsAppInbox } from './whatsapp-inbox.js';
import { reportMetrics, reportMatches, validateMarkFilters, progressReportText } from './communication-reports.mjs';
import { normalizeMobile, reviewRecipients, selectedContacts, futureSchedule } from './communication-core.mjs';
import { parentRecipientContacts } from './communication-parents.mjs';
import { API_BASE, apiClient, showToast, getCurrentAcademicYearCached, getSchoolProfileCached } from './common/common.js';

const PLACEHOLDERS = [
    ['{{name}}', 'Student / parent name'],
    ['{{parent_name}}', 'Parent name'],
    ['{{course}}', 'Course'],
    ['{{section}}', 'Section'],
    ['{{academic_year}}', 'Academic year'],
    ['{{fee_due_amount}}', 'Outstanding fee'],
    ['{{receipt_no}}', 'Receipt number'],
    ['{{report_score}}', 'Report score'],
    ['{{attendance_percentage}}', 'Attendance'],
    ['{{exam_name}}', 'Exam name'],
    ['{{school_name}}', 'Institute name'],
    ['{{issue_date}}', 'Issue date'],
];

const CHANNELS = [
    { id: 'whatsapp', label: 'WhatsApp', hint: 'Rich media', accent: 'green' },
    { id: 'sms', label: 'SMS', hint: 'Fallback text', accent: 'blue' },
    { id: 'parent_app', label: 'Parent App', hint: 'In-app notice', accent: 'amber' },
    { id: 'email', label: 'Email', hint: 'HTML / PDF', accent: 'violet' },
    { id: 'all', label: 'All', hint: 'Bundle queue', accent: 'teal' },
];

const TEMPLATE_PREVIEW = {
    '{{name}}': 'Aarav Kumar',
    '{{parent_name}}': 'Lakshmi Kumar',
    '{{course}}': 'Class X',
    '{{section}}': 'A',
    '{{academic_year}}': '2025-2026',
    '{{fee_due_amount}}': '₹12,500',
    '{{receipt_no}}': '1024',
    '{{report_score}}': '86.4%',
    '{{attendance_percentage}}': '94%',
    '{{exam_name}}': 'Term II',
    '{{school_name}}': 'Institute ERP',
    '{{issue_date}}': new Date().toLocaleDateString('en-IN'),
};

const state = {
    mode: 'chat',
    category: 'greetings',
    review: null,
    currentYear: '',
    courses: [],
    sectionsMap: {},
    audience: 'students',
    classStudents: [],
    contacts: [],
    selectedIds: new Set(),
    activeContactId: '',
    templates: [],
    selectedChannels: new Set(['whatsapp']),
    attachments: [],
    report: {
        loading: false,
        data: null,
        examOptions: [],
    },
    fee: {
        loading: false,
        summary: null,
        receipt: null,
        receiptOptions: [],
    },
    loadingContacts: false,
    contactLoadId: 0,
    loadingReportExams: false,
    recipientCache: new Map(),
    schoolName: '',
};

const els = {};

document.addEventListener('DOMContentLoaded', async () => {
    cache();
    bind();
    renderPlaceholderBank();
    renderChannelButtons();
    try {
        await loadBootstrap();
        state.sessionUser = await apiClient.get('/auth/verify');
        installWorkspaceUtilities();
        state.inbox=initWhatsAppInbox({apiClient,apiBase:API_BASE,showToast,onStudent:async student=>{
            state.mode='chat';document.body.dataset.communicationMode='chat';
            document.querySelectorAll('[data-mode]').forEach(button=>button.classList.toggle('active',button.dataset.mode==='chat'));
            state.campaignPrepared=false;state.campaignEligible=null;
            els.course.value=student.course;populateSectionSelect(student.course);els.section.value=student.section;
            await loadContacts();
            const contact=state.contacts.find(row=>String(resolveRecipientStudentId(row))===String(student.stud_id));
            if(contact){state.selectedIds.clear();state.selectedIds.add(contact.id);setActiveContact(contact.id);}
        }});
        setAudience(state.audience);
        syncSharedStudentSelectors();
        renderAttachments();
        renderRecipientTray();
        renderThreadPreview();
        renderPayloadNotes();
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Failed to initialize communication workspace.', 'error');
    }
});

function cache() {
    els.refresh = document.getElementById('wa-refresh');
    els.course = document.getElementById('wa-course');
    els.section = document.getElementById('wa-section');
    els.search = document.getElementById('wa-search');
    els.loadContacts = document.getElementById('wa-load-contacts');
    els.selectAll = document.getElementById('wa-select-all');
    els.contacts = document.getElementById('wa-contacts');
    els.loadedCount = document.getElementById('wa-loaded-count');
    els.selectedCount = document.getElementById('wa-selected-count');
    els.classLabel = document.getElementById('wa-class-label');
    els.contactModePill = document.getElementById('wa-contact-mode-pill');
    els.currentYearPill = document.getElementById('wa-current-year-pill');
    els.threadAvatar = document.getElementById('wa-thread-avatar');
    els.threadTitle = document.getElementById('wa-thread-title');
    els.threadSubtitle = document.getElementById('wa-thread-subtitle');
    els.threadChannel = document.getElementById('wa-thread-channel');
    els.threadAudience = document.getElementById('wa-thread-audience');
    els.recipientTray = document.getElementById('wa-recipient-tray');
    els.threadPreview = document.getElementById('wa-thread-preview');
    els.channelChips = document.getElementById('wa-channel-chips');
    els.channelSelectors = document.getElementById('wa-channel-selectors');
    els.templateSelect = document.getElementById('wa-template-select');
    els.applyTemplate = document.getElementById('wa-apply-template');
    els.subject = document.getElementById('wa-subject');
    els.message = document.getElementById('wa-message');
    els.placeholderBank = document.getElementById('wa-placeholder-bank');
    els.fileInput = document.getElementById('wa-file-input');
    els.attachmentList = document.getElementById('wa-attachment-list');
    els.status = document.getElementById('wa-status');
    els.openQueue = document.getElementById('wa-open-queue');
    els.queueDrafts = document.getElementById('wa-send');
    els.reportStudent = document.getElementById('wa-report-student');
    els.reportExam = document.getElementById('wa-report-exam');
    els.loadReportExams = document.getElementById('wa-load-report-exams');
    els.buildReport = document.getElementById('wa-build-report');
    els.reportSummary = document.getElementById('wa-report-summary');
    els.feeStudent = document.getElementById('wa-fee-student');
    els.feeReceipt = document.getElementById('wa-fee-receipt');
    els.loadFeeSummary = document.getElementById('wa-load-fee-summary');
    els.buildReceipt = document.getElementById('wa-build-receipt');
    els.feeSummary = document.getElementById('wa-fee-summary');
    els.payloadNotes = document.getElementById('wa-payload-notes');
    els.toolTabs = document.getElementById('wa-tool-tabs');
    els.toolPanels = Array.from(document.querySelectorAll('[data-tool-panel]'));
    els.schoolName = document.getElementById('wa-school-name');
}

function bind() {
    enableListboxToggles();
    els.refresh?.addEventListener('click', loadBootstrap);
    els.course?.addEventListener('change', handleClassChange);
    els.section?.addEventListener('change', () => {
        state.campaignPrepared = false; state.campaignEligible = null;
        syncSharedStudentSelectors();
        if (state.audience === 'students' || state.audience === 'parents') {
            loadContacts();
        }
    });
    els.search?.addEventListener('input', renderContacts);
    els.selectAll?.addEventListener('click', toggleSelectAllContacts);
    els.applyTemplate?.addEventListener('click', applySelectedTemplate);
    els.message?.addEventListener('input', renderThreadPreview);
    els.subject?.addEventListener('input', renderThreadPreview);
    els.fileInput?.addEventListener('change', handleFilesAdded);
    els.openQueue?.addEventListener('click', () => window.location.href = 'MessageQueue.html');
    els.queueDrafts?.addEventListener('click', () => openRecipientReview().catch(error => showToast(error.message, 'error')));
    initCommunicationWorkspace();
    els.loadReportExams?.addEventListener('click', loadReportExams);
    els.buildReport?.addEventListener('click', buildReportPack);
    els.loadFeeSummary?.addEventListener('click', loadFeeSummary);
    els.buildReceipt?.addEventListener('click', buildReceiptPack);
    els.threadPreview?.addEventListener('dragover', handleThreadDragOver);
    els.threadPreview?.addEventListener('dragleave', handleThreadDragLeave);
    els.threadPreview?.addEventListener('drop', handleThreadDrop);
    els.toolTabs?.addEventListener('click', (event) => {
        const button = event.target?.closest?.('[data-tool-tab]');
        if (!button) return;
        setToolPanel(button.dataset.toolTab || 'report');
    });

    document.querySelectorAll('[data-audience]').forEach((button) => {
        button.addEventListener('click', () => setAudience(button.dataset.audience || 'students'));
    });
}

function enableListboxToggles() {
    // Delegate so newly rendered fee, exam and subject lists behave identically.
    document.addEventListener('mousedown', event => {
        const option = event.target.closest?.('select[multiple] option');
        const select = option?.closest('select');
        if (!select || select.disabled || option.disabled || option.parentElement.disabled
            || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        select.focus();
        option.selected = !option.selected;
        select.dispatchEvent(new Event('input', {bubbles: true}));
        select.dispatchEvent(new Event('change', {bubbles: true}));
    });
}

async function loadBootstrap() {
    setStatus('Loading institute data...');
    const [filtersRes, yearData, metaRes, templatesRes, schoolProfile] = await Promise.all([
        apiClient.get('/studentDetailedView/filters'),
        apiClient.get('/admin/currentAcademicYear').catch(() => ({ data: {} })),
        apiClient.get('/mega-communication/meta').catch(() => ({ current_academic_year: '', channels: [] })),
        apiClient.get('/admin/templates/messages').catch(() => ({ data: [] })),
        getSchoolProfileCached().catch(() => ({})),
    ]);

    state.courses = filtersRes.courses || [];
    state.sectionsMap = filtersRes.sections || {};
    state.currentYear = yearData?.data?.AcademicYear || metaRes.current_academic_year || await getCurrentAcademicYearCached().catch(() => '') || '';
    state.templates = templatesRes.data || [];
    state.schoolName = schoolProfile?.school_name || schoolProfile?.SchoolName || schoolProfile?.name || state.schoolName;

    renderMeta();
    setToolPanel('report');
    populateCourseSelect();
    populateTemplateSelect();
    populateStudentSelectors();
    populateReceiptSelect([]);
    populateExamSelect([]);
    if (els.course.value) {
        await loadContacts();
    }
    if (!els.course.value) setStatus('Choose a class to load contacts.');
}

function renderMeta() {
    if (els.currentYearPill) {
        els.currentYearPill.textContent = `AY ${state.currentYear || '---'}`;
    }
    if (els.schoolName) {
        els.schoolName.textContent = state.schoolName || 'Institute ERP';
    }
    TEMPLATE_PREVIEW['{{school_name}}'] = state.schoolName || 'Institute ERP';
}

function populateCourseSelect() {
    const parents = state.audience === 'parents';
    const options = [`<option value="">${parents ? 'All Classes' : 'Select Course'}</option>`]
        .concat(state.courses.map((course) => `<option value="${escapeHtml(course)}">${escapeHtml(course)}</option>`));
    els.course.innerHTML = options.join('');
    const firstCourse = state.courses[0] || '';
    if (firstCourse && !parents) {
        els.course.value = firstCourse;
        populateSectionSelect(firstCourse);
    } else populateSectionSelect('');
}

function populateSectionSelect(course) {
    const parents = state.audience === 'parents';
    const sections = course ? state.sectionsMap?.[course] || []
        : parents ? [...new Set(Object.values(state.sectionsMap).flat())].sort() : [];
    els.section.innerHTML = [`<option value="">${parents ? 'All Sections' : 'Select Section'}</option>`]
        .concat(sections.map((section) => `<option value="${escapeHtml(section)}">${escapeHtml(section)}</option>`))
        .join('');
    els.section.disabled = (!course && !parents) || !sections.length;
    if (sections.length && !parents) {
        els.section.value = sections[0];
    }
    syncSharedStudentSelectors();
}

function populateTemplateSelect() {
    const bank = state.templates.slice(0, 8).map((template) => ({
        id: `db-${template.id}`,
        label: `${template.template_name || 'Saved Template'} (${template.channel_type || 'multichannel'})`,
        subject: template.subject_line || '',
        body: template.body_text || '',
        notes: template.notes || '',
    }));
    const legacy = [
        {
            id: 'legacy-fee',
            label: 'Fee Reminder Starter',
            subject: 'Fee Reminder',
            body: 'Dear {{name}}, your fee balance for {{academic_year}} is {{fee_due_amount}}.',
        },
        {
            id: 'legacy-report',
            label: 'Progress Report Starter',
            subject: 'Progress Report',
            body: 'Dear {{parent_name}}, please find {{name}}\'s progress report for {{academic_year}}.',
        },
        {
            id: 'legacy-receipt',
            label: 'Fee Receipt Starter',
            subject: 'Fee Receipt',
            body: 'Dear {{name}}, your receipt {{receipt_no}} has been generated successfully.',
        },
    ];
    state.templates = [...state.templates];
    const rendered = ['<option value="">Select Template</option>']
        .concat([...legacy, ...bank].map((template, index) => `<option value="${index}" data-subject="${escapeHtml(template.subject || '')}" data-body="${escapeHtml(template.body || '')}">${escapeHtml(template.label)}</option>`));
    els.templateSelect.innerHTML = rendered.join('');
}

function populateStudentSelectors() {
    els.reportStudent.innerHTML = '<option value="">Select Student</option>';
    els.feeStudent.innerHTML = '<option value="">Select Student</option>';
}

function populateReceiptSelect(items = []) {
    const unique = [];
    const seen = new Set();
    items.forEach((item) => {
        const receiptNo = String(item || '').trim();
        if (!receiptNo || seen.has(receiptNo)) return;
        seen.add(receiptNo);
        unique.push(receiptNo);
    });
    els.feeReceipt.innerHTML = unique.length
        ? unique.map((receiptNo) => `<option value="${escapeHtml(receiptNo)}">${escapeHtml(receiptNo)}</option>`).join('')
        : '<option value="">No receipts loaded</option>';
}

function populateExamSelect(exams = []) {
    if (!exams.length) {
        els.reportExam.innerHTML = '<option value="">No exams found for this class</option>';
        return;
    }
    els.reportExam.innerHTML = exams.map((exam) => `<option value="${escapeHtml(exam)}" selected>${escapeHtml(exam)}</option>`).join('');
}

function setAudience(audience) {
    const changed = state.audience !== audience;
    state.audience = ['students','parents','faculty'].includes(audience) ? audience : 'students';
    document.body.dataset.audience = state.audience;
    if (changed) document.querySelectorAll('.wa-faculty-filters select').forEach(select => select.value = '');
    document.querySelectorAll('[data-category]').forEach(button => button.disabled = state.audience === 'faculty' && !['greetings','monthly'].includes(button.dataset.category));
    if (changed) {
        state.campaignEligible = null; state.campaignPrepared = false;
        state.attachments = []; renderAttachments();
        state.selectedChannels = new Set(['whatsapp']); renderChannelButtons();
        els.message.value = ''; selectCampaign('greetings');
    }
    if (changed) {
        state.activeContactId = ''; state.selectedIds.clear();
        populateCourseSelect();
        const filters = document.querySelector('.wa-class-filters');
        if (filters) filters.open = state.audience === 'parents';
        loadContacts();
    }
    document.querySelectorAll('[data-audience]').forEach((button) => {
        const active = button.dataset.audience === state.audience;
        button.classList.toggle('active', active);
    });
    if (els.contactModePill) {
        els.contactModePill.textContent = state.audience === 'faculty' ? 'Faculty' : state.audience === 'parents' ? 'Parents' : 'Students';
    }
    syncSharedStudentSelectors();
    renderContacts();
}

async function handleClassChange() {
    populateSectionSelect(els.course.value);
    syncSharedStudentSelectors();
    state.recipientCache.clear();
    state.attachments = []; state.report.data = null; state.fee.receipt = null;
    renderAttachments();
    state.campaignPrepared = false;
    state.campaignEligible = null;
    if (els.course.value) {
        state.report.examOptions = [];
        populateExamSelect([]);
        await loadContacts();
        if (['exams','report'].includes(state.category)) await loadCampaignExamOptions();
        if (state.category === 'fees') await loadFeeHeadOptions();
    } else { await loadContacts(); }
}

async function loadContacts() {
    const loadId = ++state.contactLoadId;
    const audience = state.audience;
    if (state.audience === 'faculty') {
        state.loadingContacts = true; state.contacts = []; state.classStudents = [];
        state.selectedIds.clear(); state.recipientCache.clear(); renderContacts();
        try {
            const result = await apiClient.get('/mega-communication/contacts/faculty');
            if (loadId !== state.contactLoadId || state.audience !== 'faculty') return;
            state.contacts = (result.contacts || []).map(row => ({...row,id:'faculty-'+row.faculty_id,kind:'faculty',label:row.name || row.faculty_id,name:row.name || row.faculty_id,mobile:row.mobile || '',selected:false,tags:[row.department,row.designation].filter(Boolean)}));
            for (const [field, label] of [['department','All departments'],['designation','All designations']]) {
                document.getElementById('wa-faculty-'+field).innerHTML = `<option value="">${label}</option>` + [...new Set(state.contacts.map(row => row[field]).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).map(value=>`<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
            }
            els.classLabel.textContent = 'All faculty';
            setStatus(`${state.contacts.length} faculty contact(s) ready for messaging.`);
        } catch (error) {if (loadId === state.contactLoadId) {setStatus(error.message);showToast(error.message,'error');}}
        finally {if (loadId === state.contactLoadId) {state.loadingContacts=false;renderContacts();renderRecipientTray();renderThreadPreview();renderPayloadNotes();}}
        return;
    }
    const course = els.course.value.trim();
    const section = els.section.value.trim();
    if (!course && audience !== 'parents') {
        state.classStudents = [];
        state.contacts = [];
        state.selectedIds.clear();
        state.recipientCache.clear();
        state.loadingContacts = false;
        renderContacts();
        renderRecipientTray();
        renderThreadPreview();
        renderPayloadNotes();
        showToast('Pick a course to load the class contact list.', 'warning');
        return;
    }

    state.loadingContacts = true;
    state.contacts = []; state.classStudents = [];
    state.selectedIds.clear(); state.activeContactId = '';
    state.recipientCache.clear();
    renderContacts();
    renderRecipientTray();
    renderThreadPreview();
    setStatus(audience === 'parents' ? 'Loading parent contacts...' : 'Loading class contacts...');
    try {
        const filters = {};
        if (course) filters.Course = course;
        if (section) filters.Section = section;

        const studentRes = await apiClient.post('/search/students', filters);
        if (loadId !== state.contactLoadId || state.audience !== audience) return;
        state.activeContactId = '';
        const students = (studentRes.data || []).map((row) => ({
            id: `stud-${row.Stud_ID}`,
            kind: 'student',
            stud_id: row.Stud_ID || '',
            admission_no: row.AdmnNo || '',
            name: row.Stud_Name || row.Stud_ID || '',
            course: row.Course || course,
            section: row.Section || section,
            mobile: row.MobileNumber || '',
            email: row.EmailId || '',
            parent_name: row.Father_Name || row.Mother_Name || '',
            label: row.Stud_Name || row.Stud_ID || '',
            tags: [row.Course, row.Section].filter(Boolean),
            selected: false,
        }));

        const contacts = audience === 'parents'
            ? await buildParentContacts(students)
            : students.map((row) => ({ ...row, selected: false }));
        if (loadId !== state.contactLoadId || state.audience !== audience) return;
        state.classStudents = students;
        state.contacts = contacts;

        state.selectedIds.clear();
        state.contacts.forEach((contact) => {
            if (contact.selected !== false) {
                state.selectedIds.add(contact.id);
            }
        });
        els.classLabel.textContent = [course || (audience === 'parents' ? 'All Classes' : ''), section].filter(Boolean).join(' / ') || 'All';
        syncSharedStudentSelectors();
        renderContacts();
        renderRecipientTray();
        renderThreadPreview();
        renderPayloadNotes();
        setStatus(`${state.contacts.length} contact(s) ready for messaging.`);
    } catch (error) {
        if (loadId !== state.contactLoadId) return;
        console.error(error);
        setStatus(error.message || 'Failed to load contacts.');
        showToast(error.message || 'Unable to load class contacts', 'error');
    } finally {
        if (loadId === state.contactLoadId) {
            state.loadingContacts = false;
            renderContacts();
        }
    }
}

async function buildParentContacts(classStudents = []) {
    const result = await apiClient.get('/parent/admin/parents');
    return parentRecipientContacts(result.parents || [], classStudents);
}

function renderContacts() {
    if (state.loadingContacts) {
        els.loadedCount.textContent = '...';
        els.selectedCount.textContent = String(state.selectedIds.size);
        els.contacts.classList.add('loading');
        els.contacts.innerHTML = `
            <div class="contact-loading">
                <div class="contact-spinner"></div>
                <div>Loading contacts</div>
            </div>
        `;
        return;
    }

    els.contacts.classList.remove('loading');
    const needle = (els.search.value || '').trim().toLowerCase();
    const rows = state.contacts.filter((contact) => {
        if (state.campaignPrepared && state.campaignEligible && !state.campaignEligible.has(String(resolveRecipientStudentId(contact)))) return false;
        if (!contactMatchesSearch(contact)) return false;
        if (!needle) return true;
        const haystack = [
            contact.name,
            contact.label,
            contact.mobile,
            contact.email,
            contact.admission_no,
            contact.course,
            contact.section,
            ...(contact.tags || []),
        ].join(' ').toLowerCase();
        return haystack.includes(needle);
    });

    els.loadedCount.textContent = state.audience === 'faculty' || state.campaignPrepared && state.campaignEligible ? `${rows.length} / ${state.contacts.length}` : String(state.contacts.length);
    const allVisibleSelected = rows.length > 0 && rows.every(row=>state.selectedIds.has(row.id));
    els.selectAll.innerHTML = `<i class="ph ph-check-square"></i> ${allVisibleSelected ? 'Clear selection' : 'Select All'}${state.audience === 'faculty' ? ` (${rows.length})` : ''}`;
    els.selectAll.disabled = !rows.length;
    els.selectedCount.textContent = String(state.selectedIds.size);

    if (!rows.length) {
        els.contacts.innerHTML = '<div class="contact-card"><div class="contact-copy"><h4>No matching contacts</h4><p>Adjust the class, search or campaign filters and load again.</p></div></div>';
        return;
    }

    els.contacts.innerHTML = rows.map((contact) => {
        const active = state.mode === 'chat' ? state.activeContactId === contact.id : state.selectedIds.has(contact.id);
        const initials = getInitials(contact.name || contact.label || 'WA');
        return `
            <div class="contact-card ${active ? 'active' : ''}" data-contact-id="${escapeHtml(contact.id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(contact.name)}" draggable="true">
                <div class="contact-top">
                    <input type="checkbox" aria-label="Select ${escapeHtml(contact.name)}" class="contact-check" data-contact-id="${escapeHtml(contact.id)}" ${active ? 'checked' : ''}>
                    <div class="contact-avatar">${escapeHtml(initials)}</div>
                    <div class="contact-copy">
                        <h4>${escapeHtml(contact.label || contact.name || 'Contact')}</h4>
                        <p>${escapeHtml(contact.kind === 'parent' ? `${contact.course || 'Class not recorded'} / ${contact.section ? 'Section ' + contact.section : 'Section not recorded'}` : contact.stud_id || contact.mobile || '')}</p>
                    </div>
                </div>
                <div class="contact-meta">
                    ${contact.mobile ? `<div>${escapeHtml(contact.mobile)} ${state.contacts.filter(c => c.mobile && c.mobile === contact.mobile).length > 1 ? '<span class="wa-warning">Shared number</span>' : ''}</div>` : '<span class="wa-warning">Missing mobile</span>'}
                    <div>${escapeHtml(contact.kind === 'faculty' ? [contact.department,contact.designation].filter(Boolean).join(' · ') || 'Faculty' : contact.kind === 'parent' ? 'Guardian · ' + (contact.assigned_students || []).join(', ') : 'Guardian: ' + (contact.parent_name || 'Not recorded'))}</div>
                    ${contact.kind === 'parent' ? `<div class="wa-parent-student">Student: ${escapeHtml(contact.student_name || contact.stud_id)} · ${escapeHtml(contact.course || 'Class not recorded')} / ${escapeHtml(contact.section ? 'Section ' + contact.section : 'Section not recorded')}</div>` : ''}
                    ${contact.email ? `<div><strong>Email:</strong> ${escapeHtml(contact.email)}</div>` : ''}
                </div>
                <div class="contact-tags">
                    ${(contact.tags || []).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}
                </div>
            </div>
        `;
    }).join('');

    els.contacts.querySelectorAll('.contact-card[data-contact-id]').forEach((node) => {
        node.addEventListener('click', (event) => {
            const id = node.dataset.contactId || '';
            if (event.target?.matches?.('input[type="checkbox"]')) {
                return;
            }
            if (state.mode === 'chat') { state.selectedIds.clear(); state.selectedIds.add(id); setActiveContact(id); }
            else toggleContact(id, !state.selectedIds.has(id));
        });

        node.addEventListener('keydown', event => {if(event.key === 'Enter' || event.key === ' ') {event.preventDefault();node.click();}});
        node.addEventListener('dragstart', (event) => {
            const id = node.dataset.contactId || '';
            if (!id) return;
            event.dataTransfer?.setData('text/plain', id);
            event.dataTransfer?.setData('application/x-wa-contact-id', id);
            event.dataTransfer?.setDragImage?.(node, 24, 24);
            node.classList.add('dragging');
        });

        node.addEventListener('dragend', () => {
            node.classList.remove('dragging');
        });
    });

    els.contacts.querySelectorAll('.contact-check').forEach((checkbox) => {
        checkbox.addEventListener('change', (event) => {
            toggleContact(event.target.dataset.contactId || '', event.target.checked);
        });
    });

    const firstSelected = state.contacts.find((contact) => state.selectedIds.has(contact.id));
    if (firstSelected && !state.activeContactId) {
        state.activeContactId = firstSelected.id;
    }
    renderThreadPreview();
    renderRecipientTray();
    renderPayloadNotes();
    syncSharedStudentSelectors();
}

function renderRecipientTray() {
    if (!els.recipientTray) return;
    const selected = state.contacts.filter((contact) => state.selectedIds.has(contact.id));
    if (!selected.length) {
        els.recipientTray.classList.add('empty');
        els.recipientTray.innerHTML = 'Drag contacts here or tick the boxes to build a personalized queue.';
        return;
    }

    els.recipientTray.classList.remove('empty');
    els.recipientTray.innerHTML = selected.map((contact) => {
        const active = contact.id === state.activeContactId;
        const studentId = resolveRecipientStudentId(contact);
        const label = contact.kind === 'parent'
            ? (contact.label || contact.name || 'Parent')
            : (studentId || contact.name || 'Student');
        const pdfTags = [
            'Fee PDF',
            state.report.examOptions.length ? 'Report PDF' : 'Report ready',
            contact.kind === 'parent' ? 'Parent' : 'Student',
        ];
        return `
            <button type="button" class="recipient-pill ${active ? 'active' : ''}" data-recipient-id="${escapeHtml(contact.id)}" draggable="true">
                <span>${escapeHtml(contact.name || contact.label || 'Contact')}</span>
                <small>${escapeHtml(label)}${contact.course ? ` • ${escapeHtml(contact.course)}${contact.section ? ` / ${escapeHtml(contact.section)}` : ''}` : ''}</small>
                <div class="recipient-pdf">
                    ${pdfTags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}
                </div>
            </button>
        `;
    }).join('');

    els.recipientTray.querySelectorAll('[data-recipient-id]').forEach((pill) => {
        pill.addEventListener('click', () => setActiveContact(pill.dataset.recipientId || ''));
        pill.addEventListener('dragstart', (event) => {
            const id = pill.dataset.recipientId || '';
            if (!id) return;
            event.dataTransfer?.setData('text/plain', id);
            event.dataTransfer?.setData('application/x-wa-contact-id', id);
            pill.classList.add('dragging');
        });
        pill.addEventListener('dragend', () => pill.classList.remove('dragging'));
    });
}

function setActiveContact(contactId) {
    if (!contactId || !state.contacts.some((contact) => contact.id === contactId)) return;
    state.activeContactId = contactId;
    const contact = state.contacts.find((item) => item.id === contactId) || null;
    syncContactPanels(contact);
    renderRecipientTray();
    renderContacts();
    renderThreadPreview();
    renderPayloadNotes();
    renderDeliveryHistory();
    state.inbox?.showStudent(contact);
}

function syncContactPanels(contact) {
    const studentId = resolveRecipientStudentId(contact);
    if (studentId && els.reportStudent && els.reportStudent.value !== studentId) {
        els.reportStudent.value = studentId;
    }
    if (studentId && els.feeStudent && els.feeStudent.value !== studentId) {
        els.feeStudent.value = studentId;
        // Fee data is loaded explicitly by its workflow or receipt tools.
    }
}

function handleThreadDragOver(event) {
    event.preventDefault();
    els.threadPreview?.classList.add('drag-over');
}

function handleThreadDragLeave() {
    els.threadPreview?.classList.remove('drag-over');
}

function handleThreadDrop(event) {
    event.preventDefault();
    els.threadPreview?.classList.remove('drag-over');
    const contactId = event.dataTransfer?.getData('application/x-wa-contact-id')
        || event.dataTransfer?.getData('text/plain')
        || '';
    if (contactId) {
        setActiveContact(contactId);
        showToast('Active contact updated.', 'success', 1200);
    }
}

function toggleContact(contactId, checked) {
    if (!contactId) return;
    if (checked) {
        state.selectedIds.add(contactId);
        state.activeContactId = contactId;
    } else {
        state.selectedIds.delete(contactId);
        if (state.activeContactId === contactId) {
            state.activeContactId = Array.from(state.selectedIds)[0] || '';
        }
    }
    els.selectedCount.textContent = String(state.selectedIds.size);
    renderContacts();
    renderRecipientTray();
}

function toggleSelectAllContacts() {
    if (state.mode === 'chat' && state.audience === 'faculty') document.querySelector('[data-mode="broadcast"]').click();
    const rows = state.contacts.filter((contact) => contactMatchesSearch(contact));
    if (!rows.length) return;
    const shouldSelect = rows.some((row) => !state.selectedIds.has(row.id));
    rows.forEach((row) => {
        if (shouldSelect) state.selectedIds.add(row.id);
        else state.selectedIds.delete(row.id);
    });
    renderContacts();
    renderRecipientTray();
}

function contactMatchesSearch(contact) {
    if (state.audience === 'faculty') {
        if (['department','designation'].some(field => {const value=document.getElementById('wa-faculty-'+field)?.value;return value && contact[field] !== value;})) return false;
    }
    if (state.campaignPrepared && state.campaignEligible && !state.campaignEligible.has(String(resolveRecipientStudentId(contact)))) return false;
    const needle = (els.search.value || '').trim().toLowerCase();
    if (!needle) return true;
    const haystack = [
        contact.name,
        contact.label,
        contact.mobile,
        contact.email,
        contact.admission_no,
        contact.course,
        contact.section,
        ...(contact.tags || []),
    ].join(' ').toLowerCase();
    return haystack.includes(needle);
}

function renderChannelButtons() {
    els.channelChips.innerHTML = CHANNELS.map((channel) => `
        <button type="button" class="channel-chip ${state.selectedChannels.has(channel.id) ? 'active' : ''} ${channel.id === 'all' && state.selectedChannels.size > 1 ? 'all-active' : ''}" data-channel-id="${channel.id}">
            <strong>${escapeHtml(channel.label)}</strong>
            <small>${escapeHtml(channel.hint)}</small>
        </button>
    `).join('');

    els.channelSelectors.innerHTML = CHANNELS.filter((channel) => channel.id !== 'all').map((channel) => `
        <button type="button" class="channel-chip ${state.selectedChannels.has(channel.id) ? 'active' : ''}" data-toggle-channel="${channel.id}">
            ${escapeHtml(channel.label)}
        </button>
    `).join('') + `
        <button type="button" class="channel-chip ${state.selectedChannels.size === CHANNELS.length - 1 ? 'all-active' : ''}" data-toggle-channel="all">
            All Channels
        </button>
    `;

    els.channelChips.querySelectorAll('[data-channel-id]').forEach((button) => {
        button.addEventListener('click', () => toggleChannel(button.dataset.channelId || ''));
    });
    els.channelSelectors.querySelectorAll('[data-toggle-channel]').forEach((button) => {
        button.addEventListener('click', () => toggleChannel(button.dataset.toggleChannel || ''));
    });
}

function toggleChannel(channelId) {
    if (state.audience === 'faculty' && channelId !== 'whatsapp') {showToast('Faculty delivery supports WhatsApp.','warning');return;}
    if (channelId === 'all') {
        const allIds = CHANNELS.filter((channel) => channel.id !== 'all').map((channel) => channel.id);
        const currentlyAll = allIds.every((id) => state.selectedChannels.has(id));
        state.selectedChannels = new Set(currentlyAll ? ['whatsapp'] : allIds);
    } else if (state.selectedChannels.has(channelId)) {
        state.selectedChannels.delete(channelId);
        if (!state.selectedChannels.size) state.selectedChannels.add('whatsapp');
    } else {
        state.selectedChannels.add(channelId);
    }
    renderChannelButtons();
    renderThreadPreview();
    renderPayloadNotes();
}

function applySelectedTemplate() {
    const option = els.templateSelect.selectedOptions?.[0];
    if (!option || !option.value) {
        showToast('Pick a template first.', 'warning');
        return;
    }
    const subject = option.dataset.subject || '';
    const body = option.dataset.body || '';
    if (subject) els.subject.value = subject;
    if (body) els.message.value = body;
    renderThreadPreview();
}

function renderPlaceholderBank() {
    els.placeholderBank.innerHTML = PLACEHOLDERS.map(([token, note]) => `
        <button type="button" class="placeholder-chip" data-token="${escapeHtml(token)}">
            ${escapeHtml(token)}
            <small>${escapeHtml(note)}</small>
        </button>
    `).join('');
    els.placeholderBank.querySelectorAll('[data-token]').forEach((button) => {
        button.addEventListener('click', () => insertAtCursor(els.message, button.dataset.token || ''));
    });
}

function insertAtCursor(textarea, token) {
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.value = `${textarea.value.slice(0, start)}${token}${textarea.value.slice(end)}`;
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + token.length;
    renderThreadPreview();
}

function syncSharedStudentSelectors() {
    const source = state.classStudents;
    const previousReport = els.reportStudent.value, previousFee = els.feeStudent.value;
    const options = ['<option value="">Select Student</option>'].concat(
        source.map((student) => `<option value="${escapeHtml(student.stud_id)}">${escapeHtml(student.name)} (${escapeHtml(student.stud_id)})</option>`)
    );
    els.reportStudent.innerHTML = options.join('');
    els.feeStudent.innerHTML = options.join('');
    if (source.length) {
        els.reportStudent.value = source.some(row => row.stud_id === previousReport) ? previousReport : source[0].stud_id;
        els.feeStudent.value = source.some(row => row.stud_id === previousFee) ? previousFee : source[0].stud_id;
    }
}

function getActiveContact() {
    return state.contacts.find((contact) => contact.id === state.activeContactId)
        || state.contacts.find((contact) => state.selectedIds.has(contact.id))
        || null;
}

function renderTemplateTokens(text, contact = getActiveContact(), extraTokens = {}) {
    let output = String(text || '');
    const replacements = {
        ...Object.fromEntries(Object.keys(TEMPLATE_PREVIEW).map(key => [key, '[Value not loaded]'])),
        '{{name}}': contact?.student_name || contact?.name || '[Student name missing]',
        '{{parent_name}}': contact?.kind === 'parent' ? contact.name : contact?.parent_name || '[Guardian name missing]',
        '{{course}}': contact?.course || TEMPLATE_PREVIEW['{{course}}'],
        '{{section}}': contact?.section || TEMPLATE_PREVIEW['{{section}}'],
        '{{school_name}}': state.schoolName || TEMPLATE_PREVIEW['{{school_name}}'],
        '{{academic_year}}': state.currentYear || TEMPLATE_PREVIEW['{{academic_year}}'],
        ...loadedFeeTokens(contact),
        ...extraTokens,
    };
    Object.entries(replacements).forEach(([token, value]) => {
        output = output.split(token).join(String(value || ''));
    });
    return output;
}

function loadedFeeTokens(contact) {
    if (state.category !== 'fees') return {};
    const studentId = resolveRecipientStudentId(contact);
    const fee = state.campaignPrepared ? state.feePreview?.get(String(studentId)) : null;
    return {
        '{{fee_due_amount}}': fee && Number.isFinite(Number(fee.balance))
            ? formatMoney(Number(fee.balance)) : '[Fee data unavailable — load fee balances]',
        '{{fee_heads}}': selectedFeeHeads().join(', ') || 'All due fee heads',
    };
}

function renderPersonalizedDraft(contact, text, fallbackContact = getActiveContact()) {
    return renderTemplateTokens(text, contact || fallbackContact);
}

function getSelectedChannels() {
    const list = Array.from(state.selectedChannels);
    const allSelected = CHANNELS.filter((channel) => channel.id !== 'all').every((channel) => state.selectedChannels.has(channel.id));
    const deliveryChannels = allSelected ? CHANNELS.filter((channel) => channel.id !== 'all').map((channel) => channel.id) : list.filter((channel) => channel !== 'all');
    const primary = deliveryChannels[0] || 'whatsapp';
    const previewLabel = allSelected ? 'All channels' : CHANNELS.find((channel) => channel.id === primary)?.label || 'WhatsApp';
    return {
        primary,
        primaryLabel: previewLabel,
        deliveryChannels,
    };
}

function handleFilesAdded(event) {
    const files = Array.from(event.target.files || []);
    files.forEach((file) => {
        if (!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {showToast('Choose a PDF, PNG, JPEG or WebP file up to 5 MB.','error');return;}
        const reader = new FileReader();
        reader.onload = () => {
            const attachment = {
                id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                kind: file.type.startsWith('image/') ? 'image' : 'pdf',
                title: file.name,
                mime_type: file.type || 'application/octet-stream',
                size: file.size,
                data_url: String(reader.result || ''),
            };
            state.attachments.push(attachment);
            renderAttachments();
            renderThreadPreview();
            renderPayloadNotes();
        };
        reader.readAsDataURL(file);
    });
    event.target.value = '';
}

function renderAttachments() {
    if (!state.attachments.length) {
        els.attachmentList.innerHTML = '<div class="attachment-item"><div><h4>No attachments yet</h4><p>Upload PDFs or images, or create report / receipt attachments below.</p></div></div>';
        return;
    }

    els.attachmentList.innerHTML = state.attachments.map((item) => `
        <div class="attachment-item">
            <div>
                <h4>${escapeHtml(item.title)}</h4>
                <p>${escapeHtml(item.kind)} • ${formatBytes(item.size || 0)}</p>
            </div>
            <div class="attachment-actions">
                <button type="button" class="btn btn-secondary" data-copy-attachment="${escapeHtml(item.id)}"><i class="ph ph-copy"></i></button>
                <button type="button" class="btn btn-secondary" data-remove-attachment="${escapeHtml(item.id)}"><i class="ph ph-trash"></i></button>
            </div>
        </div>
    `).join('');

    els.attachmentList.querySelectorAll('[data-copy-attachment]').forEach((button) => {
        button.addEventListener('click', async () => {
            const attachment = state.attachments.find((item) => item.id === button.dataset.copyAttachment);
            if (!attachment) return;
            try {
                await navigator.clipboard.writeText(JSON.stringify(attachment, null, 2));
                showToast('Attachment JSON copied.', 'success', 1400);
            } catch {
                showToast('Clipboard copy is not available in this browser.', 'warning');
            }
        });
    });

    els.attachmentList.querySelectorAll('[data-remove-attachment]').forEach((button) => {
        button.addEventListener('click', () => {
            state.attachments = state.attachments.filter((item) => item.id !== button.dataset.removeAttachment);
            renderAttachments();
            renderThreadPreview();
            renderPayloadNotes();
        });
    });
}

async function loadReportExams() {
    const course = els.course.value.trim();
    if (!course) {
        state.report.examOptions = [];
        populateExamSelect([]);
        return;
    }

    state.loadingReportExams = true;
    setStatus('Loading report exams...');
    try {
        const result = await apiClient.get(`/progress-report/exams?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(state.currentYear || '')}`);
        state.report.examOptions = result.exams || [];
        populateExamSelect(state.report.examOptions);
        setStatus(`Loaded ${state.report.examOptions.length} exam(s) for report pack.`);
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Unable to load report exams.', 'error');
    } finally {
        state.loadingReportExams = false;
    }
}

async function buildReportPack() {
    const course = els.course.value.trim();
    const section = els.section.value.trim();
    const studentId = els.reportStudent.value.trim();
    const exams = getSelectedReportExams();
    if (!course || !section || !studentId) {
        showToast('Choose course, section, and student first.', 'warning');
        return;
    }
    if (!exams.length) {
        showToast('Select at least one exam.', 'warning');
        return;
    }

    state.report.loading = true;
    setStatus('Building progress report preview...');
    try {
        const result = await apiClient.post('/progress-report/generate', {
            course,
            section,
            stud_id: studentId,
            academic_year: state.currentYear || '',
            exams,
        });
        state.report.data = result;
        const student = result.student || {};
        const reportSummary = [
            `Student: ${student.name || student.stud_id || studentId}`,
            `Score: ${result.exam_reports?.length ? avg(result.exam_reports.map((item) => item.student_percentage)).toFixed(1) : '0.0'}%`,
            `Attendance: ${result.attendance?.percentage || 0}%`,
            `Exams: ${result.exam_reports?.length || 0}`,
        ];
        state.attachments.push({
            id: `report-${Date.now()}`,
            kind: 'progress-report',
            title: `${student.name || studentId} Progress Report`,
            mime_type: 'application/json',
            size: JSON.stringify(result).length,
            data: result,
            source_type: 'progress_report',
        });
        renderAttachments();
        renderThreadPreview();
        renderPayloadNotes();
        els.reportSummary.innerHTML = reportSummary.map((line) => `<div class="summary-row"><span>${escapeHtml(line.split(': ')[0])}</span><strong>${escapeHtml(line.split(': ').slice(1).join(': ') || '')}</strong></div>`).join('');
        showToast('Progress report pack added to attachments.', 'success');
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Unable to build report pack.', 'error');
    } finally {
        state.report.loading = false;
    }
}

async function loadFeeSummary() {
    const studentId = els.feeStudent.value.trim();
    if (!studentId) {
        showToast('Choose a student first.', 'warning');
        return;
    }

    state.fee.loading = true;
    setStatus('Loading fee summary...');
    try {
        const result = await apiClient.get(`/feepayment/summary?stud_id=${encodeURIComponent(studentId)}&academic_year=${encodeURIComponent(state.currentYear || '')}`);
        state.fee.summary = result;
        const student = result.student || {};
        const history = result.transaction_history || [];
        const receipts = history.map((row) => row.Fee_Reciept_No || row.fee_receipt_no || row.receipt_no || '').filter(Boolean);
        state.fee.receiptOptions = receipts;
        populateReceiptSelect(receipts);
        const balanceTotal = getFeeBalanceTotal(result.fee_data || []);
        els.feeSummary.innerHTML = [
            `<div class="summary-row"><span>Student</span><strong>${escapeHtml(student.name || student.stud_id || studentId)}</strong></div>`,
            `<div class="summary-row"><span>Balance</span><strong>${escapeHtml(formatMoney(balanceTotal))}</strong></div>`,
            `<div class="summary-row"><span>Receipts</span><strong>${escapeHtml(String(receipts.length))}</strong></div>`,
        ].join('');
        setStatus('Fee summary loaded. Select a receipt number to build the attachment.');
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Unable to load fee summary.', 'error');
    } finally {
        state.fee.loading = false;
    }
}

async function buildReceiptPack() {
    const receiptStudentId = els.feeStudent.value;
    const receiptNo = els.feeReceipt.value.trim();
    if (!receiptNo) {
        showToast('Load fee summary first and pick a receipt number.', 'warning');
        return;
    }
    try {
        const result = await apiClient.get(`/feepayment/receipt/${encodeURIComponent(receiptNo)}${state.currentYear ? `?academic_year=${encodeURIComponent(state.currentYear)}` : ''}`);
        const receipt = result.receipt || result;
        state.fee.receipt = receipt;
        state.fee.receiptStudentId = receiptStudentId;
        state.attachments.push({
            id: `receipt-${Date.now()}`,
            kind: 'fee-receipt',
            title: `Receipt ${receipt.receipt?.receipt_no || receipt.receiptNo || receiptNo}`,
            mime_type: 'application/json',
            size: JSON.stringify(receipt).length,
            data: receipt,
            source_type: 'fee_receipt',
        });
        els.feeSummary.innerHTML = [
            `<div class="summary-row"><span>Receipt</span><strong>${escapeHtml(String(receipt.receipt?.receipt_no || receipt.receiptNo || receiptNo))}</strong></div>`,
            `<div class="summary-row"><span>Student</span><strong>${escapeHtml(receipt.student?.name || receipt.student?.stud_id || '')}</strong></div>`,
            `<div class="summary-row"><span>Total</span><strong>${escapeHtml(formatMoney(receipt.payment?.total_collected || receipt.payment?.totalCollected || 0))}</strong></div>`,
        ].join('');
        renderAttachments();
        renderThreadPreview();
        renderPayloadNotes();
        showToast('Fee receipt pack added to attachments.', 'success');
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Unable to build receipt pack.', 'error');
    }
}

async function buildRecipientPayload(contact) {
    const studentId = resolveRecipientStudentId(contact);
    const tokens = await buildRecipientTokens(contact);
    return {
        stud_id: studentId,
        stud_name: contact.student_name || contact.name || contact.label || '',
        course: contact.course || '',
        section: contact.section || '',
        exam_name: document.getElementById('wa-campaign-exam')?.value || getSelectedReportExams().join(', '),
        recipient_name: contact.kind === 'parent' ? contact.name : contact.name,
        recipient_role: contact.kind || 'student',
        faculty_id: contact.faculty_id || '',
        parent_username: contact.parent_username || '',
        mobile_number: contact.mobile || '',
        email: contact.email || '',
        subject: renderTemplateTokens(els.subject.value || '', contact, tokens),
        message: renderTemplateTokens(els.message.value || '', contact, tokens),
        info_note: buildInfoNote(contact, tokens),
    };
}

function buildQueueContext() {
    const activeContact = getActiveContact();

    return {
        campaign_type: state.category,
        audience: state.audience === 'faculty' ? 'faculty' : state.audience === 'parents' ? 'parent' : 'student',
        channel: getSelectedChannels().primary,
        delivery_channels: getSelectedChannels().deliveryChannels,
        subject: els.subject.value.trim(),
        message: els.message.value || '',
        status: 'waiting',
        academic_year: ['exams','report'].includes(state.category) ? reportAcademicYear() : state.currentYear,
        workspace_mode: 'wa_web_style',
        source_type: state.report.data ? 'progress_report' : state.fee.receipt ? 'fee_receipt' : 'chat',
        source_ref: activeContact?.id || '',
        attachment_json: '',
    };
}

async function queueDraftRecipients() {
    if (!state.review?.recipients.length || state.submitting) return;
    state.submitting = true;
    document.getElementById('wa-confirm-queue').disabled = true;
    els.queueDrafts.disabled = true;
    try {
        const result = await apiClient.post('/mega-communication/queue', state.review);
        document.getElementById('wa-review-dialog').close();
        state.review = null;
        setStatus(`${result.created_count} messages queued — not sent. Process them in Delivery history.`);
        showToast('Messages queued. Nothing has been sent.', 'success');
        await refreshDeliveryHistory();
    } catch (error) { showToast(error.message || 'Queue preparation failed.', 'error'); }
    finally { state.submitting = false; els.queueDrafts.disabled = false; const confirm = document.getElementById('wa-confirm-queue'); if (confirm) confirm.disabled = false; }
}

async function buildRecipientDraft(contact) {
    const payload = await buildRecipientPayload(contact);
    const format=getReportFormat();
    const result={...payload,attachment_json:await buildRecipientAttachmentJson(contact)};
    if(state.category === 'report' && format === 'both') {result.full_report_message=payload.message;result.message=`Progress report for ${contact.student_name || contact.name} · ${reportAcademicYear()}. Please see the attached PDF.`;result.delivery_part='pdf';}
    return result;
}

async function buildRecipientAttachmentJson(contact) {
    const studentId = resolveRecipientStudentId(contact);
    const attachments = [];
    for (const item of state.attachments) {
        // Student records must never become shared broadcast attachments.
        if (item.source_type === 'progress_report' || item.source_type === 'fee_receipt') continue;
        attachments.push(item);
    }
    if (state.category === 'report' && getReportFormat() !== 'text') {
        const exams = getSelectedReportExams();
        if (!exams.length) throw new Error('Select exams in Student tools first.');
        const report = state.campaignReports?.get(String(studentId)) || await apiClient.post('/progress-report/generate', {course:contact.course,section:contact.section,stud_id:studentId,academic_year:reportAcademicYear(),exams});
        if (!report.exam_reports?.length) throw new Error(`No report data for ${contact.name}.`);
        const {jsPDF} = await import('jspdf');
        const pdf = new jsPDF();
        let y = 20;
        const line = (value) => {for (const text of pdf.splitTextToSize(String(value),175)) {if (y > 275) {pdf.addPage();y=20;}pdf.text(text,18,y);y+=7;}};
        pdf.setFontSize(17);line(state.schoolName + ' - Progress Report');pdf.setFontSize(11);
        for (const reportLine of progressReportText(report,{schoolName:'',includeAttendance:document.getElementById('wa-report-attendance')?.checked ?? true}).split('\n')) line(reportLine);
        attachments.push({kind:'progress-report',title:`${studentId}-progress-report.pdf`,mime_type:'application/pdf',data_url:pdf.output('datauristring'),student_id:studentId,data:report});
    }
    if (state.fee.receipt && state.category === 'fees' && state.fee.receiptStudentId === studentId) {
        attachments.push({kind:'fee-receipt',title:`${studentId} receipt`,mime_type:'application/json',data:state.fee.receipt,student_id:studentId});
    }
    return attachments.length ? JSON.stringify({student_id:studentId,attachments}) : '';
}

async function buildRecipientTokens(contact) {
    const studentId = resolveRecipientStudentId(contact);
    const cached = studentId ? state.recipientCache.get(studentId) : null;
    const academicYear = ['exams','report'].includes(state.category) ? reportAcademicYear() : state.currentYear;

    const tokens = {
        '{{on_date}}': document.getElementById('wa-campaign-date')?.value || '[Date missing]',
        '{{month}}': document.getElementById('wa-campaign-month')?.value || '[Month missing]',
        '{{monthly_attendance}}': monthlyAttendanceText(contact),
        '{{exam_name}}': document.getElementById('wa-campaign-exam')?.value || getSelectedReportExams().join(', ') || '[Exam missing]',
        '{{exam_details}}': document.getElementById('wa-exam-details')?.value || '[Exam instructions missing]',
        '{{monthly_notes}}': document.getElementById('wa-monthly-notes')?.value || '',
        '{{academic_year}}': academicYear,
        '{{fee_due_amount}}': '[Fee data unavailable]',
        '{{attendance_percentage}}': '[Attendance data unavailable]',
        '{{report_score}}': '[Report data unavailable]',
        '{{fee_heads}}': selectedFeeHeads().join(', ') || 'All due fee heads',
        '{{progress_report_text}}': '[Report data unavailable]',
        '{{receipt_no}}': state.fee.receipt ? els.feeReceipt.value : '[Receipt not selected]',
    };

    let fee = cached?.fee || null;
    let report = ['exams','report'].includes(state.category) ? state.campaignReports?.get(String(studentId)) || null : cached?.report || null;

    if (studentId && !fee && /fee_due_amount/.test(els.message.value)) {
        try {
            fee = await apiClient.get(`/feepayment/summary?stud_id=${encodeURIComponent(studentId)}&academic_year=${encodeURIComponent(academicYear)}`);
            state.recipientCache.set(studentId, {
                ...(state.recipientCache.get(studentId) || {}),
                fee,
                feeBalance: getFeeBalanceTotal(fee.fee_data || []),
            });
        } catch (error) {
            console.error(error);
        }
    }

    if (studentId && !report && /report_score|attendance_percentage|progress_report_text/.test(els.message.value)) {
        const course = contact.course || els.course.value.trim();
        const section = contact.section || els.section.value.trim();
        const exams = getSelectedReportExams();
        if (course && section && exams.length) {
            try {
                report = await apiClient.post('/progress-report/generate', {
                    course,
                    section,
                    stud_id: studentId,
                    academic_year: academicYear,
                    exams,
                });
                state.recipientCache.set(studentId, {
                    ...(state.recipientCache.get(studentId) || {}),
                    report,
                });
            } catch (error) {
                console.error(error);
            }
        }
    }

    if (fee?.fee_data) {
        tokens['{{fee_due_amount}}'] = formatMoney(getFeeBalanceTotal(fee.fee_data || []));
    }
    if (state.category === 'fees') {
        Object.assign(tokens, loadedFeeTokens(contact));
    }
    if (report) tokens['{{progress_report_text}}']=progressReportText(report,{schoolName:state.schoolName,includeAttendance:document.getElementById('wa-report-attendance')?.checked ?? true});
    if (report?.attendance?.percentage != null) {
        tokens['{{attendance_percentage}}'] = `${report.attendance.percentage}%`;
    }
    if (Array.isArray(report?.exam_reports) && report.exam_reports.length) {
        const averageScore = avg(report.exam_reports.map((item) => item.student_percentage));
        tokens['{{report_score}}'] = `${averageScore.toFixed(1)}%`;
        tokens['{{exam_name}}'] = report.exam_reports.map(exam => exam.exam).filter(Boolean).join(', ');
    }

    return tokens;
}

function getSelectedReportExams() {
    const campaignSelect=document.getElementById('wa-campaign-exams');
    if(campaignSelect) return Array.from(campaignSelect.selectedOptions).map(option=>option.value).filter(Boolean);
    const selected = Array.from(els.reportExam?.selectedOptions || []).map((option) => option.value).filter(Boolean);
    if (selected.length) return selected;
    return Array.from(els.reportExam?.options || []).map((option) => option.value).filter(Boolean);
}

function getFeeBalanceTotal(feeData = []) {
    return feeData.reduce((total, row) => total + Number(row?.Balance || 0), 0);
}

function resolveRecipientStudentId(contact) {
    if (!contact) return '';
    if (contact.kind === 'parent') {
        return contact.stud_id || contact.assigned_students?.find(Boolean) || '';
    }
    return contact.stud_id || '';
}

function buildInfoNote(contact) {
    const studentId = resolveRecipientStudentId(contact);
    const cacheEntry = studentId ? (state.recipientCache.get(studentId) || {}) : {};
    if (cacheEntry.report) {
        const percentage = cacheEntry.report?.student?.student_percentage || cacheEntry.report?.student_percentage || '';
        return `Progress report ready for ${contact.name || contact.label || ''} ${percentage ? `(${percentage}%)` : ''}`.trim();
    }
    if (cacheEntry.fee) {
        const receiptNo = cacheEntry.fee?.receipt?.receipt_no || cacheEntry.fee?.receiptNo || '';
        return `Fee receipt ${receiptNo || 'ready'} attached`.trim();
    }
    return 'Chat-style message';
}

function renderThreadPreview() {
    if (els.threadAudience) els.threadAudience.textContent = state.audience === 'faculty' ? 'Faculty' : state.audience === 'parents' ? 'Parents' : 'Students';
    const contact = getActiveContact();
    if (els.threadTitle) els.threadTitle.textContent = contact?.name || contact?.label || "Select a chat";
    if (els.threadAvatar) els.threadAvatar.textContent = getInitials(contact?.name || "WA");
    if (els.threadSubtitle) els.threadSubtitle.textContent = contact ? [contact.mobile, contact.course, contact.section].filter(Boolean).join(" · ") : "Choose a student from the list";
    const previewChannels = getSelectedChannels();
    const subject = renderTemplateTokens(els.subject.value || '', contact);
    const message = renderTemplateTokens(els.message.value || '', contact);
    if (!contact) {
        els.threadPreview.innerHTML = `
            <div class="bubble incoming">
                <strong>System</strong>
                Select a contact, choose one or more channels, and write the message. Every selected row will be personalized before it is queued.
            </div>
        `;
        return;
    }

    const contactTop = [
        `<strong>${escapeHtml(contact.name || contact.label || 'Contact')}</strong>`,
        contact.mobile ? `Mobile ${escapeHtml(contact.mobile)}` : '',
        contact.email ? `Email ${escapeHtml(contact.email)}` : '',
        contact.course ? `${escapeHtml(contact.course)}${contact.section ? ` / ${escapeHtml(contact.section)}` : ''}` : '',
    ].filter(Boolean).join(' • ');

    const attachments = state.attachments.slice(-2);
    const previousMessages = (state.history || []).filter(row => contact.kind === 'faculty' ? row.audience === 'faculty' && row.source_ref === contact.id : row.audience !== 'faculty' && row.stud_id === resolveRecipientStudentId(contact) && (contact.kind !== 'parent' || row.parent_username === contact.parent_username)).slice(0,12).reverse();
    els.threadPreview.innerHTML = `
        ${previousMessages.map(row => `<div class="bubble outgoing wa-history-bubble"><strong>${escapeHtml(row.status === 'sent' ? 'Accepted by sender' : row.status)} · ${escapeHtml(String(row.created_at || ''))}</strong>${escapeHtml(row.rendered_message)}${row.error_message ? `<small class="wa-warning">${escapeHtml(row.error_message)}</small>` : ''}</div>`).join('')}
        <div class="wa-status-preview">Draft preview · not sent</div>
        <div class="bubble incoming">
            ${contactTop}
            <div style="margin-top:6px;">${escapeHtml(subject || 'No subject yet')}</div>
        </div>
        <div class="bubble outgoing">
            <strong>${escapeHtml(previewChannels.primaryLabel)}</strong>
            ${escapeHtml(message || 'Write your message here.')}
        </div>
        ${attachments.length ? `
            <div class="bubble incoming">
                <strong>Media / Docs</strong>
                ${attachments.map((item) => `<div>${escapeHtml(item.title)} • ${escapeHtml(item.kind)}</div>`).join('')}
            </div>
        ` : ''}
    `;
}

function setStatus(message) {
    if (els.status) {
        els.status.textContent = message;
    }
}

function renderPayloadNotes() {
    const channels = getSelectedChannels();
    const activeContact = getActiveContact();
    els.payloadNotes.innerHTML = [
        `<div class="summary-row"><span>Audience</span><strong>${escapeHtml(state.audience)}</strong></div>`,
        `<div class="summary-row"><span>Mode</span><strong>Queue only</strong></div>`,
        `<div class="summary-row"><span>Primary Channel</span><strong>${escapeHtml(channels.primaryLabel)}</strong></div>`,
        `<div class="summary-row"><span>Delivery</span><strong>${escapeHtml(channels.deliveryChannels.join(', ') || 'whatsapp')}</strong></div>`,
        `<div class="summary-row"><span>Selected Contacts</span><strong>${escapeHtml(String(state.selectedIds.size))}</strong></div>`,
        `<div class="summary-row"><span>Active Contact</span><strong>${escapeHtml(activeContact?.name || activeContact?.label || 'None')}</strong></div>`,
    ].join('');
}

function setToolPanel(panelName) {
    const target = String(panelName || 'report');
    if (els.toolTabs) {
        els.toolTabs.querySelectorAll('[data-tool-tab]').forEach((button) => {
            const active = button.dataset.toolTab === target;
            button.classList.toggle('active', active);
        });
    }
    (els.toolPanels || []).forEach((panel) => {
        panel.classList.toggle('active', panel.dataset.toolPanel === target);
    });
}

function formatMoney(value) {
    const amount = Number(value || 0);
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}

function formatBytes(bytes) {
    const size = Number(bytes || 0);
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function avg(values) {
    const list = values.map((value) => Number(value || 0)).filter((value) => !Number.isNaN(value));
    if (!list.length) return 0;
    return list.reduce((sum, value) => sum + value, 0) / list.length;
}

function getInitials(value = 'WA') {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'WA';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

function escapeHtml(value = '') {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function initCommunicationWorkspace() {
    document.querySelectorAll('.wa-faculty-filters select').forEach(select=>select.addEventListener('change',()=>{
        // A changed faculty audience must not leave hidden recipients selected.
        state.selectedIds.clear();state.activeContactId='';
        renderContacts();renderRecipientTray();renderThreadPreview();
        setStatus('Faculty filters updated. Select recipients from the matching list.');
    }));
    // Move existing controls without replacing nodes or their event handlers.
    const composer = document.querySelector('.wa-compose-card');
    composer.prepend(document.getElementById('wa-campaign-controls'));
    const preview = document.createElement('section');
    preview.className = 'studio-preview';
    preview.setAttribute('aria-label', 'WhatsApp message preview');
    preview.innerHTML = '<div class="studio-preview-head"><i class="ph ph-whatsapp-logo"></i><h3>WhatsApp Preview</h3><span>Personalized draft</span></div><p class="studio-preview-note">Preview only. Review recipients before adding messages to the queue.</p>';
    preview.insertBefore(els.threadPreview, preview.lastElementChild);
    document.querySelector('.wa-thread-card').append(preview);
    els.message.closest('.field').insertAdjacentHTML('beforebegin', '<div class="studio-editor-label"><i class="ph ph-note-pencil"></i> Message <span>Personalize with tokens below</span></div>');
    document.querySelector('.wa-extras').open = false;
    const filterSection = els.course.closest('.sidebar-block');
    const searchField = els.search.closest('.field');
    const filters = document.createElement('details'); filters.className = 'wa-class-filters';
    filters.innerHTML = '<summary>Class &amp; section filters</summary><div class="wa-class-filter-fields"></div>';
    const filterFields = filters.querySelector('div');
    filterFields.append(els.course.closest('.field'), els.section.closest('.field'));
    filterSection.querySelector('h3')?.remove();
    filterSection.prepend(searchField, filters);
    document.body.dataset.communicationMode = state.mode;
    document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
        state.mode = button.dataset.mode;
        state.selectedIds.clear();
        document.body.dataset.communicationMode = state.mode;
        document.querySelectorAll('[data-mode]').forEach(item => item.classList.toggle('active', item === button));
        renderContacts();
        setStatus(state.mode === 'chat' ? 'Choose a student to compose a private message.' : 'Select recipients for your broadcast.');
    }));
    document.querySelector('.wa-categories').innerHTML = Object.entries(CAMPAIGNS).map(([key,item]) => `<button type="button" data-category="${key}" class="${key === state.category ? 'active' : ''}">${escapeHtml(item.label)}</button>`).join('');
    document.querySelectorAll('[data-category]').forEach(button => button.addEventListener('click', () => selectCampaign(button.dataset.category)));
    selectCampaign(state.category);
}
async function openRecipientReview() {
    const contacts = selectedContacts(state.contacts, state.selectedIds, state.mode, state.activeContactId);
    if (!contacts.length) throw new Error('Choose a chat or select broadcast recipients first.');
    if (!els.message.value.trim()) throw new Error('Write a message first.');
    els.queueDrafts.disabled = true;
    setStatus('Checking personalized messages…');
    try {
        if (state.audience !== 'faculty' && (state.category !== 'greetings' || document.getElementById('wa-greeting-kind')?.value === 'birthday') && !state.campaignPrepared) throw new Error('Load campaign data before reviewing recipients.');
        const rows = [];
        for (const contact of contacts) {
            if (state.campaignEligible && !state.campaignEligible.has(String(resolveRecipientStudentId(contact)))) {rows.push({recipient_name:contact.label,mobile_number:'',message:'Excluded: not in this campaign'}); continue;}
            const draft=await buildRecipientDraft(contact);
            if(state.category === 'report' && getReportFormat() === 'both') rows.push({...draft,attachment_json:'',message:draft.full_report_message,delivery_part:'text',info_note:'Text progress report'});
            rows.push(draft);
        }
        for (const row of rows) {
            if(!row.attachment_json && row.message.length > 4096) throw new Error('The text report exceeds WhatsApp’s 4096-character limit. Select fewer exams or PDF only.');
            const files = JSON.parse(row.attachment_json || '{}').attachments || [];
            if (files.length > 1) throw new Error('Attach one PDF or image per message. Remove extra files before reviewing.');
            if (files.length && row.message.length > 1024) throw new Error('Shorten the attachment caption to 1024 characters.');
        }
        const review = reviewRecipients(rows, {deduplicate: document.getElementById('wa-deduplicate')?.checked || false});
        state.review = {...buildQueueContext(), scheduled_at: futureSchedule(document.getElementById('wa-schedule')?.value), recipients: review.recipients};
        const dialog = document.getElementById('wa-review-dialog');
        dialog.innerHTML = `<div class="wa-dialog-head"><div><h2 id="wa-review-title">Review recipients</h2><p>${review.recipients.length} ready · ${review.excluded.length} excluded · ${review.shared} shared number(s)</p>${state.review.scheduled_at ? '<p>Planned: ' + escapeHtml(new Date(state.review.scheduled_at).toLocaleString()) + ' · queue processing required after this time</p>' : ''}</div><button type="button" id="wa-close-review" aria-label="Close review">✕</button></div><p class="wa-review-notice">Queued messages are not sent until processed. Review every destination and student document.</p><div class="wa-review-rows">${review.recipients.map(row => `<article><strong>${escapeHtml(row.recipient_name || row.stud_name)}</strong><span>+${escapeHtml(row.mobile_number)} · ${escapeHtml(row.stud_id)}</span><p>${escapeHtml(row.message)}</p><small>${escapeHtml(attachmentSummary(row.attachment_json))}</small>${row.attachment_json ? '<button type="button" data-preview-attachment="' + review.recipients.indexOf(row) + '">Preview attachments</button>' : ''}</article>`).join('')}${review.excluded.map(row => `<article class="wa-excluded"><strong>${escapeHtml(row.recipient_name || row.stud_name)}</strong><p>${escapeHtml(row.reason)}</p></article>`).join('')}</div><div class="wa-dialog-actions"><button type="button" id="wa-review-back">Back to edit</button><button type="button" id="wa-confirm-queue" ${review.recipients.length ? '' : 'disabled'}>Confirm ${review.recipients.length} queued messages</button></div>`;
        dialog.querySelector('#wa-close-review').onclick = dialog.querySelector('#wa-review-back').onclick = () => dialog.close();
        dialog.querySelector('#wa-confirm-queue').onclick = queueDraftRecipients;
        dialog.querySelectorAll('[data-preview-attachment]').forEach(button => button.onclick = () => previewRecipientAttachments(review.recipients[Number(button.dataset.previewAttachment)]));
        dialog.showModal();
        setStatus(`${review.recipients.length} message(s) reviewed. Nothing queued until you confirm.`);
    } finally { els.queueDrafts.disabled = false; }
}
function attachmentSummary(value) {
    try { const metadata = JSON.parse(value || '{}'); return (metadata.documents || metadata.attachments || []).map(item => item.title).join(' · ') || 'Text only'; }
    catch { return 'Attachment needs attention'; }
}

const CAMPAIGNS = {
 greetings: {label:'Greetings', body:'Hello {{name}}, warm wishes from {{school_name}}!'},
 fees: {label:'Fee reminder', body:'Dear {{parent_name}}, the outstanding fee for {{name}} ({{academic_year}}) is {{fee_due_amount}}. Please contact the school office for assistance.'},
 absent: {label:'Absent today', body:'Dear {{parent_name}}, {{name}} was recorded absent on {{on_date}}. Please contact {{school_name}} if you need to update us.'},
 attendance: {label:'Monthly attendance', body:'Dear {{parent_name}}, attendance for {{name}} in {{month}}: {{monthly_attendance}}.'},
 exams: {label:'Exam notice', body:'Dear {{parent_name}}, {{exam_name}} for {{course}} / {{section}}: {{exam_details}}. Best wishes to {{name}}.'},
 report: {label:'Progress report', body:'Dear {{parent_name}}, {{name}}’s progress report for {{exam_name}} is ready. Overall score: {{report_score}}.'},
 monthly: {label:'Monthly update', body:'Dear {{parent_name}}, {{name}}’s update for {{month}}. Attendance: {{monthly_attendance}}. Outstanding fee: {{fee_due_amount}}. {{monthly_notes}}'},
};
function selectCampaign(category) {
    state.category = category;
    state.campaignRows = null;
    state.campaignEligible = null;
    state.campaignFilterNote = '';
    state.campaignReports = new Map();
    state.campaignPrepared = false;
    state.monthlyAttendance = new Map();
    document.querySelectorAll('[data-category]').forEach(button => button.classList.toggle('active', button.dataset.category === category));
    const today = new Date();
    const localDate = new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0,10);
    const controls = document.getElementById('wa-campaign-controls');
    controls.innerHTML = `<div class="wa-workflow-head"><strong>${escapeHtml(CAMPAIGNS[category].label)}</strong><span id="wa-campaign-note">Choose options, then preview your recipients.</span></div><div class="wa-workflow-fields">
    ${['greetings','absent'].includes(category) ? `<label>Date<input id="wa-campaign-date" type="date" value="${localDate}"></label>` : ''}
    ${category === 'greetings' ? '<label>Occasion<select id="wa-greeting-kind"><option value="welcome">Welcome</option><option value="birthday">Birthday</option><option value="festival">Festival</option><option value="achievement">Achievement</option></select></label>' : ''}
    ${category === 'fees' ? '<label>Fee heads (none = all)<select id="wa-fee-heads" multiple size="3" aria-label="Fee heads"></select></label><label>Minimum due ₹<input id="wa-minimum-balance" type="number" min="0" value="1"></label><label>Maximum due ₹<input id="wa-maximum-balance" type="number" min="0" placeholder="No maximum"></label><label>Due date (message only)<input id="wa-due-date" type="date"></label><button type="button" id="wa-fee-heads-refresh">Refresh fee heads</button>' : ''}
    ${['attendance','monthly'].includes(category) ? `<label>Month<input id="wa-campaign-month" type="month" value="${localDate.slice(0,7)}"></label>` : ''}
    ${['exams','report'].includes(category) ? examFilterMarkup() : ''}
    ${category === 'exams' ? '<label class="wa-wide">Timetable / instructions<textarea id="wa-exam-details" placeholder="Dates, timings, venue and instructions"></textarea></label>' : ''}
    ${category === 'monthly' ? '<label class="wa-wide">Upcoming events / published results<textarea id="wa-monthly-notes" placeholder="Add reviewed school updates (optional)"></textarea></label>' : ''}
    <button type="button" id="wa-build-campaign">Load ${category === 'absent' ? 'recorded absentees' : category === 'fees' ? 'fee balances' : 'campaign data'}</button><button type="button" id="wa-apply-campaign">Use message</button></div>`;
    document.getElementById('wa-apply-campaign').onclick = () => {
        els.message.value = CAMPAIGNS[category].body;
        if (category === 'greetings') {
            const kind = document.getElementById('wa-greeting-kind').value;
            const messages = {birthday:'Happy birthday, {{name}}! Wishing you a wonderful year ahead. With warm wishes, {{school_name}}.',festival:'Dear {{name}}, wishing you and your family a happy festival season. Warm regards, {{school_name}}.',achievement:'Congratulations, {{name}}! We are proud of your achievement. Best wishes, {{school_name}}.',welcome:CAMPAIGNS.greetings.body};
            els.message.value = messages[kind];
        }
        if (category === 'report' && getReportFormat() !== 'pdf') els.message.value = 'Dear {{parent_name}},\n{{progress_report_text}}';
        if (category === 'fees') els.message.value += '\nFee heads: {{fee_heads}}';
        if (category === 'fees' && document.getElementById('wa-due-date')?.value) els.message.value += '\nRequested payment date: ' + document.getElementById('wa-due-date').value;
        renderThreadPreview();
    };
    document.getElementById('wa-build-campaign').onclick = () => loadCampaignData().catch(error => {setStatus(error.message);showToast(error.message,'error');});
    controls.querySelectorAll('input,select,textarea').forEach(input => {
        const invalidate = () => {
            if (!['wa-report-format','wa-report-attendance'].includes(input.id)) {
                state.campaignPrepared = false;
                renderThreadPreview();
            }
        };
        input.addEventListener('change', invalidate);
        input.addEventListener('input', invalidate);
    });
    if (category === 'fees') {
        document.getElementById('wa-fee-heads-refresh').onclick = () => loadFeeHeadOptions().catch(error=>showToast(error.message,'error'));
        loadFeeHeadOptions().catch(error=>showToast(error.message,'error'));
    }
    if (['exams','report'].includes(category)) {
        document.getElementById('wa-load-report-filters').onclick = () => loadCampaignExamOptions().catch(error=>showToast(error.message,'error'));
        document.getElementById('wa-campaign-exams').onchange = () => { state.campaignPrepared=false;state.campaignReports=new Map();loadSubjectOptions().catch(error=>showToast(error.message,'error'));};
        document.getElementById('wa-report-year').onchange=()=>{state.campaignPrepared=false;loadCampaignExamOptions().catch(error=>showToast(error.message,'error'));};
        document.getElementById('wa-report-format')?.addEventListener('change',()=>document.getElementById('wa-apply-campaign').click());
        loadCampaignExamOptions().catch(error=>showToast(error.message,'error'));
    }
    if (!els.message.value.trim()) els.message.value = CAMPAIGNS[category].body;
    renderThreadPreview();
}
async function loadCampaignData() {
    if (state.audience === 'faculty') {
        state.campaignPrepared = true; state.campaignEligible = null;
        document.getElementById('wa-campaign-note').textContent = `${state.contacts.length} faculty contacts loaded. Select recipients and personalize your message.`;
        renderThreadPreview(); return;
    }
    if (!els.course.value) throw new Error('Choose a class first.');
    const params = new URLSearchParams({course:els.course.value,section:els.section.value,academic_year:state.currentYear,audience:'student'});
    const category = state.category;
    const note = document.getElementById('wa-campaign-note');
    state.campaignPrepared=false;
    renderThreadPreview();
    note.textContent = 'Loading school records…';
    let rows = null;
    if (category === 'fees') {
        selectedFeeHeads().forEach(head => params.append('fee_heads',head));
        const result = await apiClient.get('/mega-communication/preview/fee-reminders?' + params);
        const minimum = Number(document.getElementById('wa-minimum-balance').value || 0);
        const maxValue = document.getElementById('wa-maximum-balance').value;
        const maximum = maxValue === '' ? Infinity : Number(maxValue);
        if (!Number.isFinite(minimum) || minimum < 0 || maximum < minimum) throw new Error('Enter a valid fee due range.');
        rows = result.rows.filter(row => Number(row.balance) > 0 && Number(row.balance) >= minimum && Number(row.balance) <= maximum);
        state.feePreview = new Map(rows.map(row => [String(row.Stud_ID),row]));
    } else if (category === 'absent') {
        params.set('on_date',document.getElementById('wa-campaign-date').value);
        rows = (await apiClient.get('/mega-communication/preview/absentees?' + params)).rows;
    } else if (category === 'greetings') {
        params.set('kind',document.getElementById('wa-greeting-kind').value);
        params.set('on_date',document.getElementById('wa-campaign-date').value);
        rows = (await apiClient.get('/mega-communication/preview/greetings?' + params)).rows;
    } else if (category === 'attendance' || category === 'monthly') {
        const value = document.getElementById('wa-campaign-month').value;
        if (!value) throw new Error('Choose a month.');
        const [year,month] = value.split('-'); params.set('month',Number(month));params.set('year',year);
        const result = await apiClient.get('/student-attendance/analysis/summary?' + params);
        const recorded = result.attendance_mode === 'month_wise' ? (result.student_rows || []).filter(row => Number(row.working_days) > 0) : (result.summary || []).some(row => Number(row.working_days) > 0) ? (result.student_rows || []) : [];
        state.monthlyAttendance = new Map(recorded.map(row => [String(row.Stud_Id),row]));
        rows = recorded.map(row => ({Stud_ID:row.Stud_Id}));
        note.textContent = `Attendance source: ${result.attendance_mode}. Up to 150 student summaries returned; missing records are excluded.`;
    } else if (category === 'report' || category === 'exams') {
        if (category === 'exams' && !document.getElementById('wa-exam-details').value.trim()) throw new Error('Enter the timetable and instructions before preparing an exam notice.');
        const exams = getSelectedReportExams();
        if (!exams.length) throw new Error('Select at least one exam.');
        const filters = readMarkFilters();validateMarkFilters(filters);
        state.campaignReports = new Map();
        const failures=[];rows=[];
        for(let offset=0;offset<state.classStudents.length;offset+=4) {
            const chunk=state.classStudents.slice(offset,offset+4);
            await Promise.all(chunk.map(async student=>{
                try {
                    const report=await apiClient.post('/progress-report/generate',{course:student.course,section:student.section,stud_id:student.stud_id,academic_year:reportAcademicYear(),exams});
                    state.campaignReports.set(String(student.stud_id),report);
                    if(reportMatches(report,filters)) rows.push({Stud_ID:student.stud_id});
                }catch(error){failures.push(student.stud_id);}
            }));
            note.textContent=`Checked ${Math.min(offset+4,state.classStudents.length)} / ${state.classStudents.length} students…`;
        }
        state.campaignFilterNote=`${rows.length} students match the exam/marks filters${failures.length ? '; '+failures.length+' unavailable reports excluded' : ''}.`;
    }

    state.campaignPrepared = true;
    if (rows) {
        const eligible = new Set(rows.map(row => String(row.Stud_ID)));
        state.campaignEligible = eligible;
        state.selectedIds.clear();
        state.contacts.forEach(contact => {if (eligible.has(String(resolveRecipientStudentId(contact)))) state.selectedIds.add(contact.id);});
        if (state.mode === 'chat') state.selectedIds.clear();
        state.campaignRows = rows;
        if (state.mode === 'chat' && !eligible.has(String(resolveRecipientStudentId(getActiveContact())))) state.activeContactId = '';
        renderContacts();
        if (category !== 'attendance' && category !== 'monthly') note.textContent = state.campaignFilterNote || `${rows.length} eligible student record(s). ${category === 'fees' ? 'Amounts cover ' + (selectedFeeHeads().join(', ') || 'all due fee heads') + ' only.' : 'Review recipient selection before queuing.'}`;
    } else note.textContent = 'Options ready. Review personalized messages before queuing.';
    state.campaignPrepared = true;
    document.getElementById('wa-apply-campaign').click();
    setStatus('Campaign data loaded. Review recipients before preparing messages.');
}
function monthlyAttendanceText(contact) {
    const row = state.monthlyAttendance?.get(String(resolveRecipientStudentId(contact)));
    if (!row) return '[Attendance data unavailable]';
    if (row.working_days != null) {
        const working = Number(row.working_days), present = Number(row.present_days);
        return working > 0 ? `${present}/${working} days present, ${row.absent_days} days absent (${(100*present/working).toFixed(1)}%)` : '[Attendance data unavailable]';
    }
    return `${row.affected_days || 0} day(s) with absence, ${row.absent_period_marks || 0} absent period mark(s). Period-based records; a full-day percentage is not available`;
}
async function refreshDeliveryHistory() {
    try {
        const result = await apiClient.get('/mega-communication/queue?limit=200');
        state.history = result.rows || [];
        renderDeliveryHistory();
        renderThreadPreview();
    } catch (error) { document.getElementById('wa-delivery-list').textContent = error.message || 'Unable to load history.'; }
}
function renderDeliveryHistory() {
    const target = document.getElementById('wa-delivery-list');
    if (!target) return;
    const contact = getActiveContact();
    const rows = (state.history || []).filter(row => state.mode === 'broadcast' || !contact || row.stud_id === resolveRecipientStudentId(contact) || (contact.parent_username && row.parent_username === contact.parent_username));
    target.innerHTML = `<p class="wa-history-note">Latest 200 queue records. “Accepted” means the sender recorded acceptance; delivery/read receipts are not connected.</p>` + (rows.map(row => `<article class="wa-history-item"><div><strong>${escapeHtml(row.recipient_name || row.stud_name)}</strong><span class="wa-state wa-state-${escapeHtml(row.status)}">${escapeHtml(row.status === 'sent' ? 'Accepted' : row.status)}</span></div><small>${escapeHtml(String(row.created_at || ''))} · +${escapeHtml(row.mobile_number)}${row.scheduled_at ? ' · Planned ' + escapeHtml(String(row.scheduled_at)) + ' UTC' : ''}</small><p>${escapeHtml(row.rendered_message)}</p>${row.error_message ? `<p class="wa-warning">${escapeHtml(row.error_message)}</p>` : ''}${['waiting','queued','failed','draft'].includes(row.status) ? `<button type="button" data-process-row="${row.id}">${row.status === 'failed' ? 'Retry this message' : 'Process message'}</button>` : ''}</article>`).join('') || '<p>No communication recorded for this student yet.</p>');
    target.querySelectorAll('[data-process-row]').forEach(button => button.onclick = async () => {
        button.disabled = true;
        try { const result = await apiClient.post('/mega-communication/queue/process',{queue_ids:[Number(button.dataset.processRow)]});showToast(`${result.sent_count} accepted, ${result.failed_count} failed.`,result.failed_count ? 'error' : 'success');await refreshDeliveryHistory(); }
        catch(error) {showToast(error.message,'error');button.disabled=false;}
    });
}

function draftStorageKey() {
    return 'wa-drafts:' + location.host + ':' + (document.getElementById('wa-school-name')?.textContent || 'school') + ':' + (state.sessionUser?.username || 'session') + ':' + (state.sessionUser?.school_id || '');
}
function installWorkspaceUtilities() {
    const panel = document.createElement('details'); panel.className = 'wa-utilities';
    panel.innerHTML = `<summary>Drafts, delivery &amp; templates</summary><div class="wa-utility-grid"><label>Template language<select id="wa-template-language"><option value="all">All languages</option><option value="en">English</option><option value="te">Telugu</option></select></label><label>Search templates<input id="wa-template-search" placeholder="Birthday, fees, attendance…"></label><label><input type="checkbox" id="wa-deduplicate"> One message per shared mobile (may omit sibling updates)</label><label>Plan queue processing after<input type="datetime-local" id="wa-schedule"><small>Saved in the queue. Staff must process it after this time.</small></label></div><div class="wa-utility-actions"><button type="button" id="wa-save-draft">Save draft locally</button><select id="wa-draft-list" aria-label="Saved drafts"><option value="">Saved drafts</option></select><button type="button" id="wa-load-draft">Restore draft</button><button type="button" id="wa-refresh-delivery">Refresh history</button></div><p id="wa-connection-status">Checking WhatsApp configuration…</p><details class="wa-delivery"><summary>Delivery history</summary><div id="wa-delivery-list"></div></details><details><summary>Send a test to +919618222220</summary><p>Uses a generic test message only. No student information is included.</p><button type="button" id="wa-live-test">Send connection test</button><span id="wa-test-result" role="status"></span></details>`;
    document.querySelector('.wa-compose-card').append(panel);
    const updateDrafts = () => {
        let drafts; try {drafts=JSON.parse(localStorage.getItem(draftStorageKey()) || '[]');} catch {drafts=[];}
        document.getElementById('wa-draft-list').innerHTML = '<option value="">Saved drafts</option>' + drafts.map((draft,index) => `<option value="${index}">${escapeHtml(draft.title)} · ${escapeHtml(new Date(draft.saved).toLocaleString())}</option>`).join('');
        return drafts;
    };
    document.getElementById('wa-save-draft').onclick = () => {
        try {
            const drafts = updateDrafts();
            drafts.unshift({title:els.subject.value || CAMPAIGNS[state.category].label,category:state.category,message:els.message.value,subject:els.subject.value,saved:new Date().toISOString()});
            localStorage.setItem(draftStorageKey(),JSON.stringify(drafts.slice(0,20))); updateDrafts();showToast('Draft saved on this browser. Not queued or sent.','success');
        } catch {showToast('Browser storage is unavailable or full. Draft was not saved.','error');}
    };
    document.getElementById('wa-load-draft').onclick = () => {
        const value=document.getElementById('wa-draft-list').value;if(value==='') return;
        const draft=updateDrafts()[Number(value)];if(!draft)return;
        selectCampaign(draft.category);els.message.value=draft.message;els.subject.value=draft.subject;state.selectedIds.clear();state.attachments=[];renderAttachments();renderContacts();renderThreadPreview();showToast('Draft restored. Choose recipients and reload campaign data.','success');
    };
    document.getElementById('wa-refresh-delivery').onclick = refreshDeliveryHistory;
    document.getElementById('wa-live-test').onclick = sendConnectionTest;
    const originalOptions = Array.from(els.templateSelect.options).map(option => ({value:option.value,text:option.text,subject:option.dataset.subject || '',body:option.dataset.body || ''}));
    const extra = Object.entries(CAMPAIGNS).map(([key,item])=>({value:'campaign-'+key,text:item.label+' · English',body:item.body,subject:'',language:'en'}));
    extra.push({value:'telugu-greeting',text:'Welcome · Telugu',body:'ప్రియమైన {{name}}, {{school_name}} కు స్వాగతం!',subject:'',language:'te'});
    const filterTemplates = () => {
        const query=document.getElementById('wa-template-search').value.toLowerCase(),language=document.getElementById('wa-template-language').value;
        els.templateSelect.innerHTML = '<option value="">Select a template</option>' + [...originalOptions.filter(row=>row.value),...extra].filter(row=>(!query || (row.text+' '+row.body).toLowerCase().includes(query)) && (language==='all' || (row.language || 'en')===language)).map(row=>`<option value="${escapeHtml(row.value)}" data-subject="${escapeHtml(row.subject)}" data-body="${escapeHtml(row.body)}">${escapeHtml(row.text)}</option>`).join('');
    };
    document.getElementById('wa-template-search').oninput=filterTemplates;document.getElementById('wa-template-language').onchange=filterTemplates;filterTemplates();
    apiClient.get('/admin/integrations/whatsapp').then(result => {
        state.whatsappReady=Boolean(result.data?.api_base_url && result.data?.sender_phone && result.data?.access_token_configured);
        document.getElementById('wa-connection-status').innerHTML = state.whatsappReady ? 'WhatsApp configured · text and PDF sending available. Delivery depends on the provider.' : 'WhatsApp not connected · drafts and queues are available. <a href="WhatsAppApiSetup.html">Configure WhatsApp</a>';
    }).catch(()=>{document.getElementById('wa-connection-status').textContent='Unable to verify WhatsApp configuration.';});
    setTimeout(() => { updateDrafts(); refreshDeliveryHistory(); },0);
    els.message.addEventListener('keydown', event => {if ((event.ctrlKey || event.metaKey) && event.key==='Enter') {event.preventDefault();els.queueDrafts.click();}});
}
async function previewRecipientAttachments(row) {
    const attachments=JSON.parse(row.attachment_json || '{}').attachments || [];
    const dialog=document.createElement('dialog');dialog.className='wa-document-dialog';
    dialog.innerHTML=`<h2>Attachments for ${escapeHtml(row.recipient_name || row.stud_name)}</h2><p>${row.recipient_role === 'faculty' ? 'Verify this attachment is appropriate for the selected faculty recipient.' : `Verify this document belongs to ${escapeHtml(row.stud_id)}.`}</p><div class="wa-document-content"></div><button type="button">Close preview</button>`;
    for(const item of attachments) {
        const block=document.createElement('section');const title=document.createElement('h3');title.textContent=item.title;block.append(title);
        if (item.kind === 'progress-report' && item.data) {
            const report=item.data;const content=document.createElement('div');content.className='wa-report-preview';
            content.innerHTML=`<p><strong>${escapeHtml(report.student?.name || row.stud_name)}</strong> · ${escapeHtml(row.stud_id)} · ${escapeHtml(row.course)} / ${escapeHtml(row.section)}</p>${(report.exam_reports || []).map(exam => `<section><h3>${escapeHtml(exam.exam)} · ${escapeHtml(String(exam.student_percentage))}%</h3><p>Result: ${escapeHtml(exam.result || 'Not available')}</p><table><thead><tr><th scope="col">Subject</th><th scope="col">Marks</th><th scope="col">Maximum</th><th scope="col">Status</th></tr></thead><tbody>${(exam.subjects || []).map(subject=>`<tr><td>${escapeHtml(subject.name)}</td><td>${escapeHtml(String(subject.student_mark))}</td><td>${escapeHtml(String(subject.max_mark))}</td><td>${escapeHtml(subject.status || '')}</td></tr>`).join('')}</tbody></table></section>`).join('')}`;block.append(content);
            const download=document.createElement('a');download.textContent='Download this student’s PDF';download.download=item.title;download.href=item.data_url;block.append(download);
        } else if(item.data_url && /^data:(application\/pdf|image\/(png|jpeg|webp));/.test(item.data_url)) {
            if(item.mime_type?.startsWith('image/')){const image=document.createElement('img');image.src=item.data_url;image.alt=item.title;block.append(image);}
            else {const frame=document.createElement('iframe');frame.src=item.data_url;frame.title=item.title;block.append(frame);}
        }else {const pre=document.createElement('pre');pre.textContent=JSON.stringify(item.data || item,null,2);block.append(pre);}
        dialog.querySelector('.wa-document-content').append(block);
    }
    dialog.querySelector('button').onclick=()=>{dialog.close();dialog.remove();};document.body.append(dialog);dialog.showModal();
}
async function sendConnectionTest() {
    const button=document.getElementById('wa-live-test'),result=document.getElementById('wa-test-result');button.disabled=true;
    try {
        if (!state.whatsappReady) throw new Error('Test not sent: configure the WhatsApp API URL, phone number ID and token first.');
        const response=await apiClient.post('/mega-communication/test-whatsapp',{});
        result.textContent=response.message;
    }catch(error){result.textContent=error.message || 'Test failed. No delivery confirmed.';}
    finally{button.disabled=false;}
}

function selectedFeeHeads() {
    return Array.from(document.getElementById('wa-fee-heads')?.selectedOptions || []).map(option=>option.value);
}
async function loadFeeHeadOptions() {
    if (!els.course.value) return;
    const selected=new Set(selectedFeeHeads());
    const result=await apiClient.get('/mega-communication/fee-heads?'+new URLSearchParams({course:els.course.value,academic_year:state.currentYear}));
    const select=document.getElementById('wa-fee-heads');if(!select)return;
    select.innerHTML=result.heads.map(head=>`<option value="${escapeHtml(head)}" ${selected.has(head)?'selected':''}>${escapeHtml(head)}</option>`).join('');
}
function reportAcademicYear() {return document.getElementById('wa-report-year')?.value.trim() || state.currentYear;}
function getReportFormat() {return document.getElementById('wa-report-format')?.value || 'pdf';}
function examFilterMarkup() {
    return `<label>Academic year<input id="wa-report-year" value="${escapeHtml(state.currentYear)}"></label><label>Exams<select id="wa-campaign-exams" multiple size="3" aria-label="Exams to include"></select></label><button type="button" id="wa-load-report-filters">Load exams &amp; subjects</button><label>Subjects to filter (none = all)<select id="wa-campaign-subjects" multiple size="3" aria-label="Subjects to filter"></select></label><label>Minimum %<input type="number" min="0" max="100" step="0.01" id="wa-min-percent" placeholder="Any"></label><label>Maximum %<input type="number" min="0" max="100" step="0.01" id="wa-max-percent" placeholder="Any"></label><label>Minimum marks<input type="number" min="0" step="0.01" id="wa-min-marks" placeholder="Any"></label><label>Maximum marks<input type="number" min="0" step="0.01" id="wa-max-marks" placeholder="Any"></label><label>Result / subject status<select id="wa-result-filter"><option value="">Any result</option><option>Pass</option><option>Fail</option><option>Absent</option><option>Incomplete</option><option>Exempt</option></select></label>${state.category === 'report' ? '<label>Report delivery<select id="wa-report-format"><option value="pdf">PDF only</option><option value="text">Text only</option><option value="both">Text + PDF (two messages)</option></select></label><label class="wa-checkbox-label"><input type="checkbox" id="wa-report-attendance" checked> Include academic-year attendance</label>' : ''}<p class="wa-filter-help">Percentages, grades, ranks and class averages come from Progress Report. Subject filters choose recipients; the report includes the full selected exams. Numeric filters exclude absent/incomplete marks.</p>`;
}
function readMarkFilters() {
    return {subjects:Array.from(document.getElementById('wa-campaign-subjects')?.selectedOptions || []).map(option=>option.value),result:document.getElementById('wa-result-filter')?.value || '',minPercent:document.getElementById('wa-min-percent')?.value ?? '',maxPercent:document.getElementById('wa-max-percent')?.value ?? '',minMarks:document.getElementById('wa-min-marks')?.value ?? '',maxMarks:document.getElementById('wa-max-marks')?.value ?? ''};
}
async function loadCampaignExamOptions() {
    if (!els.course.value) return;
    state.campaignPrepared=false;state.campaignReports=new Map();
    const select=document.getElementById('wa-campaign-exams');if(!select)return;
    const previous=new Set(Array.from(select.selectedOptions).map(option=>option.value));
    const result=await apiClient.get('/progress-report/exams?'+new URLSearchParams({course:els.course.value,academic_year:reportAcademicYear()}));
    select.innerHTML=(result.exams || []).map(exam=>`<option value="${escapeHtml(exam)}" ${!previous.size || previous.has(exam)?'selected':''}>${escapeHtml(exam)}</option>`).join('');
    await loadSubjectOptions();
}
async function loadSubjectOptions() {
    const select=document.getElementById('wa-campaign-subjects');if(!select)return;
    const selected=new Set(Array.from(select.selectedOptions).map(option=>option.value));
    const exams=getSelectedReportExams();
    if(!exams.length){select.innerHTML='';return;}
    const params=new URLSearchParams({course:els.course.value,academic_year:reportAcademicYear()});exams.forEach(exam=>params.append('exams',exam));
    const result=await apiClient.get('/mega-communication/report-subjects?'+params);
    const names=result.subjects || [];
    select.innerHTML=names.map(name=>`<option value="${escapeHtml(name)}" ${selected.has(name)?'selected':''}>${escapeHtml(name)}</option>`).join('');
}
