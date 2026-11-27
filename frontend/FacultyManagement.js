import { installFacultyLifecycle } from './faculty-lifecycle.js';
import { mountAcademicWorkspace } from './faculty-academic.js';
import { apiClient, showToast } from './common/common.js';

const pageParams = new URLSearchParams(window.location.search);
const isNewFacultyPage = pageParams.get('mode') === 'new';
if (isNewFacultyPage) location.replace('FacultyRegistration.html');
const requestedFacultyId = (pageParams.get('faculty_id') || '').trim();
const sectionParam = (pageParams.get('section') || '').trim().toLowerCase();
const sectionTabs = {
    basic: 'tab-core',
    core: 'tab-core',
    contact: 'tab-contact',
    employment: 'tab-employment',
    subjects: 'tab-subjects',
    family: 'tab-family',
    health: 'tab-health',
    certificates: 'tab-certificates',
    education: 'tab-education',
    publications: 'tab-publications',
};
const sectionPageTab = sectionTabs[sectionParam] || '';
const isSectionPage = Boolean(sectionPageTab);

const fieldIds = [
    'faculty_id', 'first_name', 'last_name', 'designation', 'department', 'qualification', 'experience', 'gender',
    'dob', 'doj', 'address', 'landline', 'mobile_no', 'website', 'teaching_nonteaching', 'blood_group', 'employment_type',
    'remarks', 'email', 'marital_status', 'aadhaar_no', 'pan_no', 'emergency_contact_name', 'emergency_contact_no',
    'alternate_mobile', 'current_address', 'permanent_address', 'city', 'state', 'pincode', 'country', 'bank_name',
    'bank_account_no', 'ifsc_code', 'branch_name', 'uan_no', 'pf_no', 'esi_no', 'salary_grade', 'reporting_to',
    'subject_specialization', 'primary_subject', 'secondary_subject', 'shift_name', 'joining_source',
    'transport_required', 'hostel_incharge', 'biometric_enroll_id',
];

const requiredFields = ['faculty_id', 'first_name'];
const duplicateFields = ['mobile_no', 'email', 'aadhaar_no', 'pan_no', 'bank_account_no'];
const completionFields = [
    'faculty_id', 'first_name', 'designation', 'department', 'mobile_no', 'email',
    'primary_subject', 'doj', 'dob', 'gender', 'employment_type',
];

const familyFieldIds = ['spouse_name', 'father_name', 'mother_name', 'nominee_name', 'nominee_relation', 'nominee_mobile', 'dependents', 'insurance_no'];
const healthFieldIds = ['health_blood_group', 'medical_history', 'allergies', 'chronic_conditions', 'doctor_name', 'doctor_phone', 'last_checkup_date', 'emergency_medications', 'health_general_notes'];
const certificateFieldIds = ['cert_type', 'cert_academic_year', 'cert_issued_to', 'cert_purpose', 'cert_conduct', 'cert_remarks', 'cert_issued_on'];

const tabOrder = ['tab-core', 'tab-contact', 'tab-employment', 'tab-subjects', 'tab-family', 'tab-health', 'tab-certificates', 'tab-education', 'tab-publications'];
const tabLabels = {
    'tab-core': 'Basic tab',
    'tab-contact': 'Contact tab',
    'tab-employment': 'Employment tab',
    'tab-payroll': 'Payroll IDs tab',
    'tab-subjects': 'Subjects tab',
    'tab-family': 'Family tab',
    'tab-health': 'Health tab',
    'tab-certificates': 'Certificates tab',
    'tab-education': 'Education tab',
    'tab-publications': 'Publications tab',
};
const sectionPageTitles = {
    'tab-core': ['Faculty Basic Details', 'Core identity and employment master fields.'],
    'tab-contact': ['Faculty Contact Details', 'Phone, email, address, and emergency contact fields.'],
    'tab-employment': ['Faculty Employment Details', 'Designation, department, role type, and joining details.'],
    'tab-payroll': ['Faculty Payroll IDs', 'Bank, statutory, transport, hostel, and payroll identifiers.'],
    'tab-subjects': ['Faculty Subject Mapping', 'Primary subject, secondary subject, and specialization fields.'],
    'tab-family': ['Faculty Family & Nominee', 'Family, nominee, dependents, and insurance reference fields.'],
    'tab-health': ['Faculty Health Profile', 'Blood group, allergies, doctor contact, and medical notes.'],
    'tab-certificates': ['Faculty Certificates', 'Issue and review faculty service certificate records.'],
    'tab-education': ['Faculty Education', 'Qualification and academic background rows.'],
    'tab-publications': ['Faculty Publications', 'Published works and research profile rows.'],
};
const tabFields = {
    'tab-core': ['faculty_id', 'first_name', 'last_name', 'qualification', 'experience', 'dob', 'gender', 'marital_status', 'blood_group', 'active'],
    'tab-contact': ['mobile_no', 'alternate_mobile', 'landline', 'email', 'website', 'shift_name', 'address', 'current_address', 'permanent_address', 'city', 'state', 'pincode', 'country', 'emergency_contact_name', 'emergency_contact_no'],
    'tab-employment': ['designation', 'department', 'teaching_nonteaching', 'employment_type', 'salary_grade', 'reporting_to', 'joining_source', 'doj'],
    'tab-payroll': ['aadhaar_no', 'pan_no', 'biometric_enroll_id', 'bank_name', 'bank_account_no', 'ifsc_code', 'branch_name', 'uan_no', 'pf_no', 'esi_no', 'transport_required', 'hostel_incharge'],
    'tab-subjects': ['primary_subject', 'secondary_subject', 'subject_specialization'],
    'tab-family': familyFieldIds,
    'tab-health': healthFieldIds,
    'tab-certificates': certificateFieldIds,
    'tab-education': [],
    'tab-publications': ['remarks'],
};

const state = {
    faculty: [],
    selectedId: null,
    selectedIds: new Set(),
    isEditMode: false,
    activeTab: 'tab-core',
    currentProfile: {},
    hasUnsavedChanges: false,
    pendingConfirm: null,
    isEditorOpen: false,
    lastDeletedArchiveId: null,
    viewMode: 'table',
    importPreviewRows: [],
    sortKey: 'name',
    sortDir: 'asc',
    idConflictTimer: null,
    latestIdConflictRequest: 0,
};

const filterStorageKey = 'faculty_management_filters_v1';
const restoreStorageKey = 'faculty_management_last_archive_v1';
const advancedFilterIds = [
    'fm-id-filter',
    'fm-name-filter',
    'fm-contact-filter',
    'fm-qualification-filter',
    'fm-subject-filter',
    'fm-reporting-filter',
    'fm-doj-from-filter',
    'fm-doj-to-filter',
    'fm-completion-min-filter',
    'fm-id-doc-filter',
];

const sortFieldMap = {
    id: (row) => row.Facultyid,
    name: (row) => row.FullName,
    department: (row) => row.department,
    designation: (row) => row.Designation,
    type: (row) => row.Teaching_Nonteaching || row.Employment_Type,
    mobile: (row) => row.MobileNo,
    email: (row) => row.email,
    status: (row) => (row.Active ? 'Active' : 'Inactive'),
    completion: (row) => calculateRowCompletion(row),
    recent: (row) => row.UpdatedOn || row.Facultyid,
};

const exportColumns = [
    { key: 'faculty_id', label: 'Faculty ID', value: (row) => row.Facultyid },
    { key: 'name', label: 'Name', value: (row) => row.FullName },
    { key: 'department', label: 'Department', value: (row) => row.department },
    { key: 'designation', label: 'Designation', value: (row) => row.Designation },
    { key: 'type', label: 'Type', value: (row) => row.Teaching_Nonteaching },
    { key: 'employment', label: 'Employment', value: (row) => row.Employment_Type },
    { key: 'mobile', label: 'Mobile', value: (row) => row.MobileNo },
    { key: 'email', label: 'Email', value: (row) => row.email },
    { key: 'qualification', label: 'Qualification', value: (row) => row.Qualification },
    { key: 'primary_subject', label: 'Primary Subject', value: (row) => row.PrimarySubject },
    { key: 'secondary_subject', label: 'Secondary Subject', value: (row) => row.SecondarySubject },
    { key: 'salary_grade', label: 'Salary Grade', value: (row) => row.SalaryGrade },
    { key: 'bank_account_no', label: 'Bank Account', value: (row) => row.BankAccountNo },
    { key: 'bank_name', label: 'Bank Name', value: (row) => row.BankName },
    { key: 'ifsc_code', label: 'IFSC', value: (row) => row.IFSCCode },
    { key: 'aadhaar_no', label: 'Aadhaar', value: (row) => row.AadhaarNo },
    { key: 'pan_no', label: 'PAN', value: (row) => row.PanNo },
    { key: 'uan_no', label: 'UAN', value: (row) => row.UANNo },
    { key: 'pf_no', label: 'PF No', value: (row) => row.PFNo },
    { key: 'esi_no', label: 'ESI No', value: (row) => row.ESINo },
    { key: 'status', label: 'Status', value: (row) => (row.Active ? 'Active' : 'Inactive') },
    { key: 'completion', label: 'Completion', value: (row) => `${calculateRowCompletion(row)}%` },
];

const defaultExportColumnKeys = ['faculty_id', 'name', 'department', 'designation', 'type', 'employment', 'mobile', 'email', 'status', 'completion'];

function getEl(id) {
    return document.getElementById(id);
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function escapeAttr(value) {
    return escapeHtml(value).replaceAll('`', '&#96;');
}

function uniqueSorted(values) {
    return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b));
}

function fillSelect(id, values, emptyLabel) {
    const select = getEl(id);
    if (!select) return;
    const current = select.value;
    select.innerHTML = `<option value="">${emptyLabel}</option>${values.map((value) => `<option value="${escapeAttr(value)}">${escapeHtml(value)}</option>`).join('')}`;
    if (values.includes(current)) select.value = current;
}

function fillDatalist(id, values) {
    const list = getEl(id);
    if (list) list.innerHTML = values.map((value) => `<option value="${escapeAttr(value)}"></option>`).join('');
}

function debounce(callback, delay = 450) {
    window.clearTimeout(state.idConflictTimer);
    state.idConflictTimer = window.setTimeout(callback, delay);
}

function writeClipboard(value, label = 'Value') {
    const text = String(value || '').trim();
    if (!text) {
        showToast(`No ${label.toLowerCase()} to copy.`, 'error');
        return;
    }
    navigator.clipboard.writeText(text);
    showToast(`${label} copied.`);
}

function cleanPhone(value) {
    return String(value || '').replace(/[^\d+]/g, '');
}

function whatsappPhone(value) {
    const phone = cleanPhone(value).replace(/^\+/, '');
    return /^\d{10}$/.test(phone) ? `91${phone}` : phone;
}

function quickActionMarkup(fieldId, kind = 'copy') {
    const icon = kind === 'phone' ? 'ph-phone' : kind === 'whatsapp' ? 'ph-whatsapp-logo' : kind === 'email' ? 'ph-envelope-simple' : 'ph-copy';
    const label = kind === 'phone' ? 'Call' : kind === 'whatsapp' ? 'WhatsApp' : kind === 'email' ? 'Email' : 'Copy';
    return `<button class="faculty-icon-button fm-field-action" type="button" data-field-id="${fieldId}" data-action-kind="${kind}" title="${label}"><i class="ph ${icon}"></i></button>`;
}

function renderSkeletonRows(bodyId, columnCount, rowCount = 5) {
    const body = getEl(bodyId);
    if (!body) return;
    body.innerHTML = Array.from({ length: rowCount }).map(() => `
        <tr class="faculty-skeleton-row">
            ${Array.from({ length: columnCount }).map(() => '<td><span class="faculty-skeleton-line"></span></td>').join('')}
        </tr>
    `).join('');
}

function rowActionButtons(row) {
    const facultyId = escapeAttr(row.Facultyid || '');
    const mobileNo = escapeAttr(row.MobileNo || '');
    const email = escapeAttr(row.email || '');
    const nextActive = row.Active ? 'false' : 'true';
    return `
        <div class="faculty-row-actions">
            <button class="faculty-icon-button" type="button" data-row-action="edit" data-faculty-id="${facultyId}" title="Edit"><i class="ph ph-pencil-simple"></i></button>
            <button class="faculty-icon-button" type="button" data-row-action="copy-id" data-faculty-id="${facultyId}" title="Copy ID"><i class="ph ph-copy"></i></button>
            <button class="faculty-icon-button" type="button" data-row-action="call" data-value="${mobileNo}" title="Call" ${mobileNo ? '' : 'disabled'}><i class="ph ph-phone"></i></button>
            <button class="faculty-icon-button" type="button" data-row-action="whatsapp" data-value="${mobileNo}" title="WhatsApp" ${mobileNo ? '' : 'disabled'}><i class="ph ph-whatsapp-logo"></i></button>
            <button class="faculty-icon-button" type="button" data-row-action="email" data-value="${email}" title="Email" ${email ? '' : 'disabled'}><i class="ph ph-envelope-simple"></i></button>
            <a class="faculty-icon-button" href="FacultyProfile360.html?faculty_id=${encodeURIComponent(row.Facultyid || '')}" title="360 Profile"><i class="ph ph-user-focus"></i></a>
            <a class="faculty-icon-button" href="FacultyDocumentVault.html?faculty_id=${encodeURIComponent(row.Facultyid || '')}" title="Documents"><i class="ph ph-folder-lock"></i></a>
            <a class="faculty-icon-button" href="FacultyAttendance.html?faculty_id=${encodeURIComponent(row.Facultyid || '')}" title="Attendance"><i class="ph ph-calendar-check"></i></a>

            <button class="faculty-icon-button" type="button" data-row-action="active" data-faculty-id="${facultyId}" data-active="${nextActive}" title="${row.Active ? 'Mark Inactive' : 'Reactivate'}"><i class="ph ${row.Active ? 'ph-user-minus' : 'ph-user-check'}"></i></button>
            <button class="faculty-icon-button danger" type="button" data-row-action="delete" data-faculty-id="${facultyId}" title="Delete Faculty"><i class="ph ph-trash"></i></button>
        </div>
    `;
}

function createEducationRow(item = {}) {
    const row = document.createElement('div');
    row.className = 'faculty-education-row';
    row.innerHTML = `
        <input class="faculty-input edu-qualify_exam" type="text" placeholder="Qualification / Exam" value="${escapeAttr(item.qualify_exam || '')}">
        <input class="faculty-input edu-year_of_passing" type="text" placeholder="Year" value="${escapeAttr(item.year_of_passing || '')}">
        <input class="faculty-input edu-board_institute" type="text" placeholder="Board / Institute" value="${escapeAttr(item.board_institute || '')}">
        <input class="faculty-input edu-class_division" type="text" placeholder="Division" value="${escapeAttr(item.class_division || '')}">
        <input class="faculty-input edu-percentage" type="text" placeholder="%" value="${escapeAttr(item.percentage || '')}">
        <button type="button" class="faculty-button warning edu-remove-btn"><i class="ph ph-x"></i></button>
    `;
    row.querySelector('.edu-remove-btn').addEventListener('click', () => {
        row.remove();
        markDirty();
        updateCompletionUi();
    });
    row.querySelectorAll('input').forEach((input) => input.addEventListener('input', () => {
        markDirty();
        updateCompletionUi();
    }));
    return row;
}

function createPublicationRow(item = {}) {
    const row = document.createElement('div');
    row.className = 'faculty-publication-row';
    row.innerHTML = `
        <input class="faculty-input pub-publication_type" type="text" placeholder="Type" value="${escapeAttr(item.publication_type || '')}">
        <input class="faculty-input pub-title" type="text" placeholder="Title" value="${escapeAttr(item.title || '')}">
        <input class="faculty-input pub-publisher_or_journal" type="text" placeholder="Publisher / Journal" value="${escapeAttr(item.publisher_or_journal || '')}">
        <input class="faculty-input pub-publication_year" type="text" placeholder="Year" value="${escapeAttr(item.publication_year || '')}">
        <input class="faculty-input pub-isbn_issn" type="text" placeholder="ISBN / ISSN" value="${escapeAttr(item.isbn_issn || '')}">
        <input class="faculty-input pub-indexed_in" type="text" placeholder="Indexed In" value="${escapeAttr(item.indexed_in || '')}">
        <input class="faculty-input pub-remarks" type="text" placeholder="Remarks" value="${escapeAttr(item.remarks || '')}">
        <button type="button" class="faculty-button warning pub-remove-btn"><i class="ph ph-x"></i></button>
    `;
    row.querySelector('.pub-remove-btn').addEventListener('click', () => {
        row.remove();
        markDirty();
        updateCompletionUi();
    });
    row.querySelectorAll('input').forEach((input) => input.addEventListener('input', markDirty));
    return row;
}

function readField(id) {
    return (getEl(id)?.value || '').trim();
}

function setFieldValue(id, value) {
    const el = getEl(id);
    if (el) el.value = value == null ? '' : value;
}

function collectMappedFields(map) {
    return Object.fromEntries(Object.entries(map).map(([payloadKey, fieldId]) => [payloadKey, readField(fieldId) || null]));
}

function isValidLoosePhone(value) {
    if (!value) return true;
    const digits = String(value).replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
}

function isFutureDate(value) {
    if (!value) return false;
    const candidate = new Date(value);
    if (Number.isNaN(candidate.getTime())) return false;
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    return candidate > today;
}

function saveFilterState() {
    const payload = {
        search: getEl('fm-search')?.value || '',
        status: getEl('fm-status-filter')?.value || 'all',
        department: getEl('fm-department-filter')?.value || '',
        type: getEl('fm-type-filter')?.value || '',
        employment: getEl('fm-employment-filter')?.value || '',
        missing: getEl('fm-missing-filter')?.value || '',
        advanced: Object.fromEntries(advancedFilterIds.map((id) => [id, getEl(id)?.value || ''])),
        viewMode: state.viewMode,
        sortKey: state.sortKey,
        sortDir: state.sortDir,
    };
    try {
        localStorage.setItem(filterStorageKey, JSON.stringify(payload));
    } catch {
        // Remembered filters are optional.
    }
}

function applyFilterState() {
    try {
        const payload = JSON.parse(localStorage.getItem(filterStorageKey) || '{}');
        const map = {
            'fm-search': payload.search,
            'fm-status-filter': payload.status || 'all',
            'fm-department-filter': payload.department,
            'fm-type-filter': payload.type,
            'fm-employment-filter': payload.employment,
            'fm-missing-filter': payload.missing,
            'fm-sort-filter': payload.sortKey,
        };
        Object.entries(map).forEach(([id, value]) => {
            const el = getEl(id);
            if (el && value != null) el.value = value;
        });
        if (payload.sortKey) state.sortKey = payload.sortKey;
        if (payload.sortDir) state.sortDir = payload.sortDir;
        if (payload.viewMode) state.viewMode = payload.viewMode;
        Object.entries(payload.advanced || {}).forEach(([id, value]) => {
            const el = getEl(id);
            if (el) el.value = value || '';
        });
    } catch {
        // Ignore broken local storage values.
    }
}

function setLastDeletedArchive(archiveId, facultyId = '') {
    state.lastDeletedArchiveId = archiveId || null;
    const button = getEl('fm-restore-last-btn');
    if (button) button.hidden = !state.lastDeletedArchiveId;
    try {
        if (archiveId) localStorage.setItem(restoreStorageKey, JSON.stringify({ archiveId, facultyId }));
        else localStorage.removeItem(restoreStorageKey);
    } catch {
        // Restore convenience is optional.
    }
}

function loadLastDeletedArchive() {
    try {
        const payload = JSON.parse(localStorage.getItem(restoreStorageKey) || '{}');
        if (payload.archiveId) setLastDeletedArchive(payload.archiveId, payload.facultyId || '');
    } catch {
        setLastDeletedArchive(null);
    }
}

function collectPayload() {
    const payload = {};
    fieldIds.forEach((id) => {
        const el = getEl(id);
        payload[id] = el ? (el.value || null) : null;
    });
    payload.faculty_id = readField('faculty_id');
    payload.first_name = readField('first_name');
    payload.active = getEl('active').value === 'true';
    payload.books_published = null;
    payload.national_journals = null;
    payload.international_journals = null;
    payload.seminars_conference = null;
    payload.education_background = Array.from(document.querySelectorAll('.faculty-education-row')).map((row) => ({
        qualify_exam: row.querySelector('.edu-qualify_exam').value.trim(),
        year_of_passing: row.querySelector('.edu-year_of_passing').value.trim() || null,
        board_institute: row.querySelector('.edu-board_institute').value.trim() || null,
        class_division: row.querySelector('.edu-class_division').value.trim() || null,
        percentage: row.querySelector('.edu-percentage').value.trim() || null,
    })).filter((item) => item.qualify_exam);
    payload.publications = Array.from(document.querySelectorAll('.faculty-publication-row')).map((row) => ({
        publication_type: row.querySelector('.pub-publication_type').value.trim(),
        title: row.querySelector('.pub-title').value.trim(),
        publisher_or_journal: row.querySelector('.pub-publisher_or_journal').value.trim() || null,
        publication_year: row.querySelector('.pub-publication_year').value.trim() || null,
        isbn_issn: row.querySelector('.pub-isbn_issn').value.trim() || null,
        indexed_in: row.querySelector('.pub-indexed_in').value.trim() || null,
        remarks: row.querySelector('.pub-remarks').value.trim() || null,
    })).filter((item) => item.publication_type && item.title);
    return payload;
}

function facultyFullName(profile = collectPayload()) {
    return [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim() || profile.FullName || profile.faculty_id || 'New Faculty';
}

function calculateCompletion(profile = collectPayload()) {
    const filled = completionFields.filter((field) => String(profile[field] || '').trim()).length;
    return Math.round((filled / completionFields.length) * 100);
}

function missingFields(profile = collectPayload()) {
    return completionFields.filter((field) => !String(profile[field] || '').trim());
}

function calculateRowCompletion(row) {
    const mapped = {
        faculty_id: row.Facultyid,
        first_name: row.Faculty_Name || row.FullName,
        designation: row.Designation,
        department: row.department,
        mobile_no: row.MobileNo,
        email: row.email,
        employment_type: row.Employment_Type,
        primary_subject: row.PrimarySubject,
    };
    const available = Object.values(mapped).filter(Boolean).length;
    return Math.round((available / Object.keys(mapped).length) * 100);
}

function hasMissingData(row) {
    return !row.MobileNo || !row.email || !row.department || !row.Designation || !row.Employment_Type;
}

function updateSummary(profile = collectPayload()) {
    const name = facultyFullName(profile);
    const id = profile.faculty_id || state.selectedId || 'FM';
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'FM';
    getEl('fm-summary-name').textContent = name;
    getEl('fm-summary-meta').textContent = `${id} | ${profile.department || '-'} | ${profile.designation || '-'} | ${profile.employment_type || '-'}`;
    const avatar = getEl('fm-avatar');
    if (!avatar.dataset.customPhoto) avatar.textContent = initials;
    getEl('fm-view-360-link').href = profile.faculty_id ? `FacultyProfile360.html?faculty_id=${encodeURIComponent(profile.faculty_id)}` : 'FacultyProfile360.html';
    getEl('fm-doc-link').href = profile.faculty_id ? `FacultyDocumentVault.html?faculty_id=${encodeURIComponent(profile.faculty_id)}` : 'FacultyDocumentVault.html';
    updateCompletionUi(profile);
}

function updateCompletionUi(profile = collectPayload()) {
    const percent = calculateCompletion(profile);
    getEl('fm-completion-percent').textContent = `${percent}%`;
    getEl('fm-completion-bar').style.width = `${percent}%`;
    getEl('fm-missing-chips').innerHTML = missingFields(profile).slice(0, 8).map((field) => `<span class="faculty-mini-chip warning">${field.replaceAll('_', ' ')}</span>`).join('') || '<span class="faculty-mini-chip good">Complete enough for daily work</span>';
    Object.entries(tabFields).forEach(([tab, fields]) => {
        const el = getEl(`tab-progress-${tab.replace('tab-', '')}`);
        if (!el) return;
        const sideEl = getEl(`side-progress-${tab.replace('tab-', '')}`);
        if (tab === 'tab-certificates' && state.currentProfile?.certificates?.length) {
            const text = `${state.currentProfile.certificates.length} Rows`;
            el.textContent = text;
            if (sideEl) sideEl.textContent = text;
            return;
        }
        if (!fields.length) {
            const text = tab === 'tab-education' && document.querySelectorAll('.faculty-education-row .edu-qualify_exam').length ? 'Rows' : '0%';
            el.textContent = text;
            if (sideEl) sideEl.textContent = text;
            return;
        }
        const filled = fields.filter((field) => String(getEl(field)?.value || '').trim()).length;
        const text = `${Math.round((filled / fields.length) * 100)}%`;
        el.textContent = text;
        if (sideEl) sideEl.textContent = text;
    });
    updateSubjectChips();
    updateDateDerivedFields();
}

function updateDateDerivedFields() {
    getEl('fm-age-display').value = yearsSince(readField('dob'));
    getEl('fm-service-display').value = yearsSince(readField('doj'));
}

function yearsSince(value) {
    if (!value) return '';
    const start = new Date(value);
    if (Number.isNaN(start.getTime())) return '';
    const now = new Date();
    let years = now.getFullYear() - start.getFullYear();
    const beforeAnniversary = now.getMonth() < start.getMonth() || (now.getMonth() === start.getMonth() && now.getDate() < start.getDate());
    if (beforeAnniversary) years -= 1;
    return years >= 0 ? `${years} year${years === 1 ? '' : 's'}` : '';
}

function todayIso() {
    return new Date().toISOString().slice(0, 10);
}

function prepareCertificateDefaults(profile = state.currentProfile || collectPayload()) {
    if (!readField('cert_issued_to')) setFieldValue('cert_issued_to', facultyFullName(profile));
    if (!readField('cert_issued_on')) setFieldValue('cert_issued_on', todayIso());
}

function updateSubjectChips() {
    const values = ['primary_subject', 'secondary_subject', 'subject_specialization']
        .flatMap((field) => String(getEl(field)?.value || '').split(/[;,|/]/))
        .map((item) => item.trim())
        .filter(Boolean);
    const unique = uniqueSorted(values);
    getEl('fm-subject-chip-row').innerHTML = unique.length ? unique.map((subject) => `<span class="faculty-mini-chip">${escapeHtml(subject)}</span>`).join('') : '<span class="faculty-mini-chip muted">No subject tags</span>';
}

function renderCertificates(certificates = []) {
    const wrap = getEl('fm-certificate-rows');
    if (!wrap) return;
    wrap.innerHTML = certificates.length ? certificates.map((item) => `
        <article class="faculty-record-card">
            <div>
                <strong>${escapeHtml(item.certificate_type || 'Certificate')}</strong>
                <span>${escapeHtml(item.issued_on || item.created_on || 'Not dated')}</span>
            </div>
            <p>${escapeHtml([item.academic_year, item.issued_to, item.conduct].filter(Boolean).join(' | ') || 'No issue metadata')}</p>
            <small>${escapeHtml(item.purpose || item.remarks || 'No purpose recorded')}</small>
            <div class="faculty-record-actions">
                <button class="faculty-button secondary" type="button" data-cert-action="preview" data-cert-id="${escapeAttr(item.id || '')}"><i class="ph ph-eye"></i> Preview</button>
                <button class="faculty-button secondary" type="button" data-cert-action="pdf" data-cert-id="${escapeAttr(item.id || '')}"><i class="ph ph-file-pdf"></i> PDF</button>
            </div>
        </article>
    `).join('') : '<div class="faculty-empty compact">No certificates issued yet.</div>';
}

function renderTimeline(events = []) {
    const wrap = getEl('fm-timeline-rows');
    if (!wrap) return;
    wrap.innerHTML = events.length ? events.map((item) => `
        <article class="faculty-timeline-card">
            <span class="faculty-mini-chip">${escapeHtml(item.type || 'Update')}</span>
            <strong>${escapeHtml(item.title || 'Timeline update')}</strong>
            <p>${escapeHtml(item.detail || 'No notes')}</p>
            <small>${escapeHtml(item.on_date || 'Not dated')}</small>
        </article>
    `).join('') : '<div class="faculty-empty compact">No memos, complaints, or certificates yet.</div>';
}

function setDirty(value = true) {
    state.hasUnsavedChanges = value;
    getEl('fm-unsaved-status').textContent = value ? 'Unsaved changes' : 'No unsaved changes';
    getEl('fm-unsaved-status').className = value ? 'dirty' : '';
}

function markDirty() {
    setDirty(true);
    updateSummary();
    validateForm(false);
}

function openEditorSubpage() {
    const editor = getEl('fm-editor-subpage');
    if (!editor) return;
    editor.hidden = false;
    state.isEditorOpen = true;
    document.body.classList.add('faculty-editor-open');
    window.setTimeout(() => getEl('faculty_id')?.focus(), 30);
}

function closeEditorSubpage() {
    const editor = getEl('fm-editor-subpage');
    if (!editor) return;
    editor.hidden = true;
    state.isEditorOpen = false;
    document.body.classList.remove('faculty-editor-open');
}

function requestCloseEditor() {
    if (state.hasUnsavedChanges && !window.confirm('Close without saving this faculty record?')) return;
    if (isNewFacultyPage) {
        window.location.href = 'FacultyManagement.html';
        return;
    }
    closeEditorSubpage();
}

function updateSelectedStatus(profile) {
    const pill = getEl('fm-selected-status');
    const inactiveBtn = getEl('fm-inactive-btn');
    const editorDeleteBtn = getEl('fm-editor-delete-btn');
    const isActive = profile ? Boolean(profile.active) : true;
    pill.textContent = profile ? (isActive ? 'Active Record' : 'Inactive Record') : 'New Record';
    pill.className = `faculty-pill ${isActive ? 'active' : 'cancelled'}`;
    if (editorDeleteBtn) editorDeleteBtn.hidden = !profile;
    inactiveBtn.innerHTML = isActive
        ? '<i class="ph ph-user-minus"></i> Mark Inactive'
        : '<i class="ph ph-user-check"></i> Reactivate';
}

function resetForm() {
    state.selectedId = null;
    state.isEditMode = false;
    state.currentProfile = {};
    fieldIds.forEach((id) => {
        const el = getEl(id);
        if (el) el.value = '';
    });
    [...familyFieldIds, ...healthFieldIds, ...certificateFieldIds].forEach((id) => setFieldValue(id, ''));
    prepareCertificateDefaults({ faculty_id: '', first_name: '', active: true });
    getEl('active').value = 'true';
    getEl('fm-education-rows').innerHTML = '';
    getEl('fm-education-rows').appendChild(createEducationRow());
    getEl('fm-publication-rows').innerHTML = '';
    getEl('fm-publication-rows').appendChild(createPublicationRow());
    getEl('faculty_id').readOnly = false;
    getEl('fm-form-title').textContent = 'Add Faculty';
    getEl('fm-form-subtitle').textContent = 'Create a new faculty master record.';
    getEl('fm-audit-updated').textContent = 'Not available';
    getEl('fm-audit-user').textContent = 'Not available';
    getEl('fm-avatar').innerHTML = 'FM';
    getEl('fm-avatar').dataset.customPhoto = '';
    updateSelectedStatus(null);
    updateDuplicateWarning([]);
    renderCertificates([]);
    renderTimeline([]);
    setActiveTab(sectionPageTab || 'tab-core');
    setDirty(false);
    updateSummary({ faculty_id: '', first_name: '', active: true });
    renderList();
    syncSectionNavLinks();
}

function populateForm(profile) {
    state.currentProfile = profile || {};
    getEl('fm-avatar').dataset.customPhoto = '';
    fieldIds.forEach((id) => {
        const el = getEl(id);
        if (el) el.value = profile[id] == null ? '' : profile[id];
    });
    const family = profile.family_nominee || {};
    familyFieldIds.forEach((id) => setFieldValue(id, family[id]));
    const health = profile.health_profile || {};
    setFieldValue('health_blood_group', health.blood_group || profile.blood_group || '');
    setFieldValue('medical_history', health.medical_history);
    setFieldValue('allergies', health.allergies);
    setFieldValue('chronic_conditions', health.chronic_conditions);
    setFieldValue('doctor_name', health.doctor_name);
    setFieldValue('doctor_phone', health.doctor_phone);
    setFieldValue('last_checkup_date', health.last_checkup_date);
    setFieldValue('emergency_medications', health.emergency_medications);
    setFieldValue('health_general_notes', health.general_notes);
    certificateFieldIds.forEach((id) => setFieldValue(id, ''));
    prepareCertificateDefaults(profile);
    renderCertificates(profile.certificates || []);
    renderTimeline(profile.timeline || []);
    getEl('active').value = profile.active ? 'true' : 'false';
    getEl('faculty_id').readOnly = true;
    const wrap = getEl('fm-education-rows');
    wrap.innerHTML = '';
    (profile.education_background || [{}]).forEach((item) => wrap.appendChild(createEducationRow(item)));
    const publicationWrap = getEl('fm-publication-rows');
    publicationWrap.innerHTML = '';
    (profile.publications || [{}]).forEach((item) => publicationWrap.appendChild(createPublicationRow(item)));
    getEl('fm-form-title').textContent = `Edit Faculty: ${profile.faculty_id || ''}`;
    getEl('fm-form-subtitle').textContent = [profile.first_name, profile.last_name, profile.designation, profile.department].filter(Boolean).join(' | ') || 'Edit faculty master record.';
    getEl('fm-audit-updated').textContent = profile.updated_at || profile.UpdatedOn || 'Not available';
    getEl('fm-audit-user').textContent = profile.updated_by || profile.UpdatedBy || 'Not available';
    updateSelectedStatus(profile);
    updateSummary(profile);
    updateRecordNavigationUi();
    syncSectionNavLinks();
    setDirty(false);
    validateForm(false);
}

function updateKpis() {
    const activeRows = state.faculty.filter((row) => row.Active);
    const inactiveRows = state.faculty.filter((row) => !row.Active);
    getEl('fm-kpi-total').textContent = state.faculty.length;
    getEl('fm-kpi-active').textContent = activeRows.length;
    getEl('fm-kpi-inactive').textContent = inactiveRows.length;
    getEl('fm-kpi-departments').textContent = uniqueSorted(state.faculty.map((row) => row.department)).length;
}

function updateFilterOptions() {
    const departments = uniqueSorted(state.faculty.map((row) => row.department));
    const designations = uniqueSorted(state.faculty.map((row) => row.Designation));
    fillSelect('fm-department-filter', departments, 'All Departments');
    fillSelect('fm-type-filter', uniqueSorted(state.faculty.map((row) => row.Teaching_Nonteaching || row.Employment_Type)), 'All Types');
    fillSelect('fm-employment-filter', uniqueSorted(state.faculty.map((row) => row.Employment_Type)), 'All Employment');
    fillDatalist('department-options', departments);
    fillDatalist('designation-options', designations);
    fillDatalist('faculty-name-options', uniqueSorted(state.faculty.map((row) => row.FullName)));
    const chips = getEl('fm-department-chips');
    if (chips) {
        const activeDepartment = getEl('fm-department-filter')?.value || '';
        chips.innerHTML = [
            `<button type="button" class="faculty-mini-chip ${activeDepartment ? 'muted' : 'good'}" data-department-chip="">All Departments</button>`,
            ...departments.map((department) => `<button type="button" class="faculty-mini-chip ${activeDepartment === department ? 'good' : ''}" data-department-chip="${escapeAttr(department)}">${escapeHtml(department)}</button>`),
        ].join('');
        chips.querySelectorAll('[data-department-chip]').forEach((chip) => {
            chip.addEventListener('click', () => {
                getEl('fm-department-filter').value = chip.dataset.departmentChip || '';
                renderList();
            });
        });
    }
}

function filteredRows() {
    const query = readField('fm-search').toLowerCase();
    const statusFilter = getEl('fm-status-filter').value;
    const departmentFilter = getEl('fm-department-filter').value;
    const typeFilter = getEl('fm-type-filter').value;
    const employmentFilter = getEl('fm-employment-filter').value;
    const missingFilter = getEl('fm-missing-filter').value;
    const idFilter = readField('fm-id-filter').toLowerCase();
    const nameFilter = readField('fm-name-filter').toLowerCase();
    const contactFilter = readField('fm-contact-filter').toLowerCase();
    const qualificationFilter = readField('fm-qualification-filter').toLowerCase();
    const subjectFilter = readField('fm-subject-filter').toLowerCase();
    const reportingFilter = readField('fm-reporting-filter').toLowerCase();
    const dojFrom = readField('fm-doj-from-filter');
    const dojTo = readField('fm-doj-to-filter');
    const completionMin = Number(readField('fm-completion-min-filter') || 0);
    const idDocFilter = readField('fm-id-doc-filter').toLowerCase();
    const rows = state.faculty.filter((row) => {
        const completion = calculateRowCompletion(row);
        const rowDoj = String(row.doj || '').slice(0, 10);
        const hay = `${row.Facultyid} ${row.FullName} ${row.department} ${row.Designation} ${row.PrimarySubject || ''} ${row.SecondarySubject || ''} ${row.SubjectSpecialization || ''} ${(row.Skills || []).join(' ')} ${row.MobileNo || ''} ${row.email || ''} ${row.Qualification || ''} ${row.ReportingTo || ''} ${row.AadhaarNo || ''} ${row.PanNo || ''} ${row.BankAccountNo || ''} ${row.BiometricEnrollID || ''}`.toLowerCase();
        const statusMatch = statusFilter === 'all' || (statusFilter === 'active' ? row.Active : !row.Active);
        const departmentMatch = !departmentFilter || row.department === departmentFilter;
        const typeMatch = !typeFilter || row.Teaching_Nonteaching === typeFilter || row.Employment_Type === typeFilter;
        const employmentMatch = !employmentFilter || row.Employment_Type === employmentFilter;
        const missingMatch = !missingFilter
            || (missingFilter === 'missing' ? hasMissingData(row) : !row[missingFieldToRowKey(missingFilter)]);
        const advancedMatch = (!idFilter || String(row.Facultyid || '').toLowerCase().includes(idFilter))
            && (!nameFilter || String(row.FullName || '').toLowerCase().includes(nameFilter))
            && (!contactFilter || `${row.MobileNo || ''} ${row.email || ''}`.toLowerCase().includes(contactFilter))
            && (!qualificationFilter || String(row.Qualification || '').toLowerCase().includes(qualificationFilter))
            && (!subjectFilter || `${row.PrimarySubject || ''} ${row.SecondarySubject || ''} ${row.SubjectSpecialization || ''}`.toLowerCase().includes(subjectFilter))
            && (!reportingFilter || String(row.ReportingTo || '').toLowerCase().includes(reportingFilter))
            && (!idDocFilter || `${row.AadhaarNo || ''} ${row.PanNo || ''} ${row.BankAccountNo || ''} ${row.BiometricEnrollID || ''}`.toLowerCase().includes(idDocFilter))
            && (!dojFrom || (rowDoj && rowDoj >= dojFrom))
            && (!dojTo || (rowDoj && rowDoj <= dojTo))
            && (!completionMin || completion >= completionMin);
        return (!query || hay.includes(query)) && statusMatch && departmentMatch && typeMatch && employmentMatch && missingMatch && advancedMatch;
    });
    const sort = state.sortKey || getEl('fm-sort-filter').value;
    const dir = state.sortDir === 'desc' ? -1 : 1;
    rows.sort((a, b) => {
        if (sort === 'completion') return (calculateRowCompletion(a) - calculateRowCompletion(b)) * dir;
        const getter = sortFieldMap[sort] || sortFieldMap.name;
        return String(getter(a) || '').localeCompare(String(getter(b) || '')) * dir;
    });
    return rows;
}

function visibleRowIds() {
    return filteredRows().map((row) => row.Facultyid).filter(Boolean);
}

function missingFieldToRowKey(field) {
    return {
        mobile_no: 'MobileNo',
        email: 'email',
        bank_account_no: 'BankAccountNo',
        aadhaar_no: 'AadhaarNo',
        pan_no: 'PanNo',
    }[field] || field;
}

function renderList() {
    saveFilterState();
    const rows = filteredRows();
    renderDirectList(rows);
    syncSortHeaders();
    getEl('fm-list-body').innerHTML = rows.length ? rows.map((row) => {
        const completion = calculateRowCompletion(row);
        return `
            <tr data-faculty-id="${escapeAttr(row.Facultyid)}" class="${state.selectedId === row.Facultyid ? 'selected' : ''}" style="cursor:pointer;" title="${escapeAttr(row.MobileNo || row.email || '')}">
                <td class="faculty-select-col"><input class="fm-row-select" type="checkbox" data-faculty-id="${escapeAttr(row.Facultyid)}" ${state.selectedIds.has(row.Facultyid) ? 'checked' : ''} aria-label="Select ${escapeAttr(row.FullName || row.Facultyid || 'faculty')}"></td>
                <td>${escapeHtml(row.Facultyid || '-')}</td>
                <td><strong>${escapeHtml(row.FullName || '-')}</strong><br><small>${escapeHtml(row.PrimarySubject || row.Designation || '-')}</small></td>
                <td><span class="faculty-mini-chip">${escapeHtml(row.department || '-')}</span></td>
                <td>${escapeHtml(row.Teaching_Nonteaching || row.Employment_Type || '-')}</td>
                <td><div class="faculty-mini-progress"><span style="width:${completion}%"></span></div><small>${completion}%</small></td>
                <td><span class="faculty-pill ${row.Active ? 'active' : 'cancelled'}">${row.Active ? 'Active' : 'Inactive'}</span>${hasMissingData(row) ? '<br><small class="missing-note">Missing data</small>' : ''}</td>
                <td>${rowActionButtons(row)}</td>
            </tr>
        `;
    }).join('') : `<tr><td colspan="8" class="faculty-empty">No faculty records match the current filters.</td></tr>`;
    bindRenderedRowControls('fm-list-body');
    updateRecordNavigationUi();
    academic?.render();
}

function bindRenderedRowControls(bodyId) {
    document.querySelectorAll(`#${bodyId} tr[data-faculty-id]`).forEach((row) => {
        row.addEventListener('click', () => maybeLoadProfile(row.dataset.facultyId));
    });
    document.querySelectorAll(`#${bodyId} .fm-row-select`).forEach((checkbox) => {
        checkbox.addEventListener('click', (event) => {
            event.stopPropagation();
            if (checkbox.checked) state.selectedIds.add(checkbox.dataset.facultyId);
            else state.selectedIds.delete(checkbox.dataset.facultyId);
            updateBulkSelectionUi();
        });
    });
    document.querySelectorAll(`#${bodyId} [data-row-action]`).forEach((button) => {
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            handleRowAction(button);
        });
    });
    document.querySelectorAll(`#${bodyId} .faculty-row-actions a`).forEach((link) => {
        link.addEventListener('click', (event) => event.stopPropagation());
    });
}

function bindResultActionControls(containerId) {
    const container = getEl(containerId);
    if (!container) return;
    container.querySelectorAll('[data-faculty-id]').forEach((node) => {
        node.addEventListener('click', (event) => {
            if (event.target.closest('a, button, input')) return;
            maybeLoadProfile(node.dataset.facultyId);
        });
    });
    container.querySelectorAll('[data-row-action]').forEach((button) => {
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            handleRowAction(button);
        });
    });
}

function handleRowAction(button) {
    const action = button.dataset.rowAction;
    const facultyId = button.dataset.facultyId || '';
    const value = button.dataset.value || '';
    if (action === 'edit') {
        maybeLoadProfile(facultyId);
        return;
    }
    if (action === 'copy-id') {
        writeClipboard(facultyId, 'Faculty ID');
        return;
    }
    if (action === 'call') {
        window.location.href = `tel:${cleanPhone(value)}`;
        return;
    }
    if (action === 'whatsapp') {
        window.open(`https://wa.me/${whatsappPhone(value)}`, '_blank', 'noopener');
        return;
    }
    if (action === 'email') {
        window.location.href = `mailto:${value}`;
        return;
    }
    if (action === 'active') {
        changeRowActiveStatus(facultyId, button.dataset.active === 'true').catch((error) => showToast(error.message || 'Status update failed.', 'error'));
        return;
    }
    if (action === 'delete') {
        deleteProfile(facultyId);
    }
}

function renderCardResults(rows) {
    const target = getEl('fm-card-view');
    if (!target) return;
    target.innerHTML = rows.length ? rows.map((row) => {
        const completion = calculateRowCompletion(row);
        return `
            <article class="faculty-result-card" data-faculty-id="${escapeAttr(row.Facultyid || '')}">
                <div class="faculty-result-card-head">
                    <div class="faculty-avatar small">${escapeHtml((row.FullName || row.Facultyid || 'FM').split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase())}</div>
                    <div>
                        <strong>${escapeHtml(row.FullName || '-')}</strong>
                        <span>${escapeHtml(row.Facultyid || '-')} | ${escapeHtml(row.Designation || row.Teaching_Nonteaching || '-')}</span>
                    </div>
                    <span class="faculty-pill ${row.Active ? 'active' : 'cancelled'}">${row.Active ? 'Active' : 'Inactive'}</span>
                </div>
                <div class="faculty-result-card-meta">
                    <span><i class="ph ph-buildings"></i>${escapeHtml(row.department || '-')}</span>
                    <span><i class="ph ph-book-open"></i>${escapeHtml(row.PrimarySubject || row.SubjectSpecialization || '-')}</span>
                    <span><i class="ph ph-phone"></i>${escapeHtml(row.MobileNo || '-')}</span>
                    <span><i class="ph ph-envelope"></i>${escapeHtml(row.email || '-')}</span>
                </div>
                <div class="faculty-mini-progress"><span style="width:${completion}%"></span></div>
                <div class="faculty-result-card-foot">
                    <small>${completion}% complete${hasMissingData(row) ? ' | Missing data' : ''}</small>
                    ${rowActionButtons(row)}
                </div>
            </article>
        `;
    }).join('') : '<div class="faculty-empty">No faculty records match the current filters.</div>';
    bindResultActionControls('fm-card-view');
}

function renderSummaryResults(rows) {
    const target = getEl('fm-summary-view');
    if (!target) return;
    const departments = uniqueSorted(rows.map((row) => row.department));
    const teaching = rows.filter((row) => row.Teaching_Nonteaching === 'Teaching').length;
    const nonTeaching = rows.filter((row) => row.Teaching_Nonteaching && row.Teaching_Nonteaching !== 'Teaching').length;
    const missing = rows.filter(hasMissingData).length;
    target.innerHTML = `
        <div class="faculty-summary-grid">
            <article><span>Visible Faculty</span><strong>${rows.length}</strong><small>${state.faculty.length} total records</small></article>
            <article><span>Active</span><strong>${rows.filter((row) => row.Active).length}</strong><small>${rows.filter((row) => !row.Active).length} inactive</small></article>
            <article><span>Teaching</span><strong>${teaching}</strong><small>${nonTeaching} non-teaching/other</small></article>
            <article><span>Missing Data</span><strong>${missing}</strong><small>${rows.length ? Math.round((missing / rows.length) * 100) : 0}% of visible</small></article>
        </div>
        <div class="faculty-summary-band">
            <strong>Departments</strong>
            <div class="faculty-chip-row">${departments.length ? departments.map((department) => `<span class="faculty-mini-chip">${escapeHtml(department)}</span>`).join('') : '<span class="faculty-mini-chip muted">No departments</span>'}</div>
        </div>
        <div class="faculty-summary-list">
            ${rows.slice(0, 12).map((row) => `
                <button type="button" class="faculty-summary-row" data-row-action="edit" data-faculty-id="${escapeAttr(row.Facultyid || '')}">
                    <span>${escapeHtml(row.FullName || row.Facultyid || '-')}</span>
                    <small>${escapeHtml([row.department, row.Designation, row.MobileNo].filter(Boolean).join(' | ') || '-')}</small>
                    <strong>${calculateRowCompletion(row)}%</strong>
                </button>
            `).join('') || '<div class="faculty-empty">No records to summarize.</div>'}
        </div>
    `;
    bindResultActionControls('fm-summary-view');
}

function renderDirectList(rows = filteredRows()) {
    const count = getEl('fm-direct-list-count');
    const body = getEl('fm-direct-list-body');
    if (!body) return;
    if (count) {
        count.textContent = rows.length === state.faculty.length
            ? `${rows.length} faculty record${rows.length === 1 ? '' : 's'}`
            : `Showing ${rows.length} of ${state.faculty.length} faculty record${state.faculty.length === 1 ? '' : 's'}`;
    }
    body.innerHTML = rows.length ? rows.map((row) => `
        <tr data-faculty-id="${escapeAttr(row.Facultyid)}" class="${state.selectedId === row.Facultyid ? 'selected' : ''}" style="cursor:pointer;">
            <td class="faculty-select-col"><input class="fm-row-select" type="checkbox" data-faculty-id="${escapeAttr(row.Facultyid)}" ${state.selectedIds.has(row.Facultyid) ? 'checked' : ''} aria-label="Select ${escapeAttr(row.FullName || row.Facultyid || 'faculty')}"></td>
            <td>${escapeHtml(row.Facultyid || '-')}</td>
            <td><strong>${escapeHtml(row.FullName || '-')}</strong><br><small>${escapeHtml(row.PrimarySubject || '-')}</small></td>
            <td><span class="faculty-mini-chip">${escapeHtml(row.department || '-')}</span></td>
            <td>${escapeHtml(row.Designation || '-')}</td>
            <td>${escapeHtml(row.Teaching_Nonteaching || row.Employment_Type || '-')}</td>
            <td>${escapeHtml(row.MobileNo || '-')}</td>
            <td>${escapeHtml(row.email || '-')}</td>
            <td><span class="faculty-pill ${row.Active ? 'active' : 'cancelled'}">${row.Active ? 'Active' : 'Inactive'}</span></td>
            <td>${rowActionButtons(row)}</td>
        </tr>
    `).join('') : `<tr><td colspan="10" class="faculty-empty">No faculty records match the current filters.</td></tr>`;
    bindRenderedRowControls('fm-direct-list-body');
    renderCardResults(rows);
    renderSummaryResults(rows);
    syncResultViewMode();
    updateBulkSelectionUi();
}

function syncResultViewMode() {
    const table = getEl('fm-table-view');
    const cards = getEl('fm-card-view');
    const summary = getEl('fm-summary-view');
    if (table) table.hidden = state.viewMode !== 'table';
    if (cards) cards.hidden = state.viewMode !== 'cards';
    if (summary) summary.hidden = state.viewMode !== 'summary';
    document.querySelectorAll('[data-fm-view]').forEach((button) => {
        button.classList.toggle('active', button.dataset.fmView === state.viewMode);
    });
}

function syncSortHeaders() {
    document.querySelectorAll('.faculty-sort-head').forEach((button) => {
        const active = button.dataset.sortKey === state.sortKey;
        button.classList.toggle('active', active);
        button.dataset.sortDir = active ? state.sortDir : '';
        const baseText = button.textContent.replace(/\s+[▲▼]$/, '');
        button.textContent = active ? `${baseText} ${state.sortDir === 'asc' ? '▲' : '▼'}` : baseText;
    });
}

function updateBulkSelectionUi() {
    const visibleIds = filteredRows().map((row) => row.Facultyid).filter(Boolean);
    const selectedVisibleCount = visibleIds.filter((id) => state.selectedIds.has(id)).length;
    ['fm-select-all-direct', 'fm-select-all-registry'].forEach((id) => {
        const checkbox = getEl(id);
        if (!checkbox) return;
        checkbox.checked = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
        checkbox.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleIds.length;
    });
    const bulkCount = getEl('fm-bulk-count');
    if (bulkCount) {
        const total = state.selectedIds.size || visibleIds.length;
        bulkCount.textContent = state.selectedIds.size
            ? `Selected records: ${state.selectedIds.size}`
            : `Visible records: ${total}`;
    }
}

function setAllVisibleSelected(checked) {
    filteredRows().forEach((row) => {
        if (!row.Facultyid) return;
        if (checked) state.selectedIds.add(row.Facultyid);
        else state.selectedIds.delete(row.Facultyid);
    });
    renderList();
}

async function maybeLoadProfile(facultyId) {
    if (state.hasUnsavedChanges && !window.confirm('You have unsaved changes. Continue without saving?')) return;
    await loadProfile(facultyId);
}

async function loadList() {
    renderSkeletonRows('fm-direct-list-body', 10);
    renderSkeletonRows('fm-list-body', 8);
    const result = await apiClient.get('/faculty-hrm/manage/list');
    state.faculty = result.faculty || [];
    const validIds = new Set(state.faculty.map((row) => row.Facultyid));
    state.selectedIds = new Set([...state.selectedIds].filter((id) => validIds.has(id)));
    updateKpis();
    updateFilterOptions();
    applyFilterState();
    renderList();
}

async function loadProfile(facultyId, edit = true) {
    const result = await apiClient.get(`/faculty-hrm/manage/${encodeURIComponent(facultyId)}`);
    state.selectedId = facultyId;
    state.isEditMode = true;
    populateForm(result.profile || {});
    if (edit) { location.href = `FacultyRegistration.html?faculty_id=${encodeURIComponent(facultyId)}`; return; }
    renderList();
}

function validateForm(showSummary = true) {
    document.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
    const payload = collectPayload();
    const errors = [];
    requiredFields.forEach((field) => {
        if (!payload[field]) errors.push({ field, message: `${field.replaceAll('_', ' ')} is required.` });
    });
    const facultyId = String(payload.faculty_id || '').trim().toLowerCase();
    if (facultyId && !state.isEditMode) {
        const duplicateId = state.faculty.find((row) => String(row.Facultyid || '').trim().toLowerCase() === facultyId);
        if (duplicateId) errors.push({ field: 'faculty_id', message: `Faculty ID already exists for ${duplicateId.FullName || duplicateId.Facultyid}.` });
    }
    const fullName = facultyFullName(payload).trim().toLowerCase();
    if (payload.first_name && fullName && fullName !== facultyId) {
        const duplicateName = state.faculty.find((row) => {
            const rowId = String(row.Facultyid || '').trim();
            const rowName = String(row.FullName || row.Faculty_Name || '').trim().toLowerCase();
            return rowId !== String(payload.faculty_id || '').trim() && rowName && rowName === fullName;
        });
        if (duplicateName) errors.push({ field: 'first_name', message: `Name already exists for Faculty ID ${duplicateName.Facultyid}.` });
    }
    duplicateFields.forEach((field) => {
        const value = String(payload[field] || '').trim().toLowerCase();
        if (!value) return;
        const duplicate = state.faculty.find((row) => String(row.Facultyid) !== String(payload.faculty_id) && String(row[missingFieldToRowKey(field)] || '').trim().toLowerCase() === value);
        if (duplicate) errors.push({ field, message: `Already used by ${duplicate.FullName || duplicate.Facultyid}.` });
    });
    errors.forEach((error) => {
        const el = document.querySelector(`[data-error-for="${error.field}"]`);
        if (el) el.textContent = error.message;
    });
    const summary = getEl('fm-validation-summary');
    if (showSummary && errors.length) {
        summary.hidden = false;
        summary.innerHTML = `<strong>Fix before saving</strong>${errors.map((error) => `<div>${escapeHtml(error.message)}</div>`).join('')}`;
    } else {
        summary.hidden = true;
        summary.innerHTML = '';
    }
    updateDuplicateWarning(errors);
    updateTabErrorBadges(errors);
    return errors;
}

function showValidationErrors(errors) {
    document.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
    errors.forEach((error) => {
        const el = document.querySelector(`[data-error-for="${error.field}"]`);
        if (el) el.textContent = error.message;
    });
    const summary = getEl('fm-validation-summary');
    summary.hidden = !errors.length;
    summary.innerHTML = errors.length
        ? `<strong>Fix before saving</strong>${errors.map((error) => `<div>${escapeHtml(error.message)}</div>`).join('')}`
        : '';
    updateDuplicateWarning(errors);
    updateTabErrorBadges(errors);
}

function updateDuplicateWarning(errors = []) {
    const warning = getEl('fm-duplicate-warning');
    if (!warning) return;
    const duplicate = errors.find((error) => /duplicate|already|student id|assigned|exists|used/i.test(error.message || ''));
    warning.hidden = !duplicate;
    if (!duplicate) return;
    const title = getEl('fm-duplicate-warning-title');
    const text = getEl('fm-duplicate-warning-text');
    if (title) title.textContent = duplicate.field === 'faculty_id' ? 'Faculty ID conflict found' : 'Duplicate faculty data found';
    if (text) text.textContent = duplicate.message;
}

async function validateFacultyIdAgainstStudents() {
    if (state.isEditMode) return [];
    const facultyId = readField('faculty_id');
    if (!facultyId) return [];
    const result = await apiClient.get(`/faculty-hrm/manage/id-conflict?faculty_id=${encodeURIComponent(facultyId)}`);
    if (!result.student_conflict) return [];
    return [{ field: 'faculty_id', message: result.message || 'Faculty ID is already used as a Student ID.' }];
}

function updateTabErrorBadges(errors = []) {
    const errorCounts = Object.fromEntries(tabOrder.map((tab) => [tab, 0]));
    errors.forEach((error) => {
        const tab = Object.entries(tabFields).find(([, fields]) => fields.includes(error.field))?.[0] || 'tab-core';
        errorCounts[tab] += 1;
    });
    tabOrder.forEach((tab) => {
        const count = errorCounts[tab] || 0;
        document.querySelectorAll(`[data-target="${tab}"]`).forEach((button) => {
            button.classList.toggle('has-errors', count > 0);
            button.dataset.errorCount = count ? String(count) : '';
        });
    });
}

async function runFacultyIdConflictCheck() {
    if (state.isEditMode) return;
    const field = getEl('faculty_id');
    const facultyId = readField('faculty_id');
    if (!field || !facultyId) return;
    const requestId = ++state.latestIdConflictRequest;
    try {
        const errors = await validateFacultyIdAgainstStudents();
        if (requestId !== state.latestIdConflictRequest) return;
        const currentErrors = validateForm(false).filter((error) => error.field !== 'faculty_id');
        if (errors.length) {
            showValidationErrors([...currentErrors, ...errors]);
        }
    } catch {
        if (requestId === state.latestIdConflictRequest) {
            showToast('Unable to verify Faculty ID right now.', 'error');
        }
    }
}

async function saveProfile(moveNextAfterSave = false) {
    if (!state.isEditorOpen) openEditorSubpage();
    const errors = validateForm(true);
    if (errors.length) return;
    const idErrors = await validateFacultyIdAgainstStudents();
    if (idErrors.length) {
        showValidationErrors(idErrors);
        showToast(idErrors[0].message, 'error');
        return;
    }
    const payload = collectPayload();
    const familyPayload = Object.fromEntries(familyFieldIds.map(id => [id, readField(id)]));
    const healthPayload = Object.fromEntries(healthFieldIds.map(id => [id === 'health_blood_group' ? 'blood_group' : id === 'health_general_notes' ? 'general_notes' : id, readField(id)]));
    if (!isValidLoosePhone(familyPayload.nominee_mobile) || !isValidLoosePhone(healthPayload.doctor_phone)) {
        showToast('Enter valid nominee and doctor phone numbers.', 'error');
        return;
    }
    if (isFutureDate(healthPayload.last_checkup_date)) {
        showToast('Last checkup date cannot be in the future.', 'error');
        return;
    }
    const shouldClearAfterCreate = !state.isEditMode && isNewFacultyPage;
    if (state.isEditMode) {
        await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(payload.faculty_id)}`, payload);
        showToast('Faculty master record updated.');
    } else {
        await apiClient.post('/faculty-hrm/manage', payload);
        showToast('Faculty master record created.');
        state.isEditMode = true;
        state.selectedId = payload.faculty_id;
        getEl('faculty_id').readOnly = true;
    }
    await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(payload.faculty_id)}/family`, familyPayload);
    await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(payload.faculty_id)}/health`, healthPayload);
    setDirty(false);
    await loadList();
    if (shouldClearAfterCreate) {
        resetForm();
        openEditorSubpage();
        return;
    }
    if (payload.faculty_id) await loadProfile(payload.faculty_id);
    if (moveNextAfterSave) moveTab(1);
}

function requireSavedFaculty() {
    const facultyId = state.selectedId || readField('faculty_id');
    if (!state.isEditMode || !facultyId) {
        showToast('Save the faculty profile first.', 'error');
        return '';
    }
    return facultyId;
}

async function saveFamilyNominee() {
    const facultyId = requireSavedFaculty();
    if (!facultyId) return;
    const payload = collectMappedFields({
        spouse_name: 'spouse_name',
        father_name: 'father_name',
        mother_name: 'mother_name',
        nominee_name: 'nominee_name',
        nominee_relation: 'nominee_relation',
        nominee_mobile: 'nominee_mobile',
        dependents: 'dependents',
        insurance_no: 'insurance_no',
    });
    if (!isValidLoosePhone(payload.nominee_mobile)) {
        showToast('Enter a valid nominee mobile number.', 'error');
        return;
    }
    await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(facultyId)}/family`, payload);
    showToast('Family and nominee details saved.');
    await loadProfile(facultyId);
}

async function saveHealthProfile() {
    const facultyId = requireSavedFaculty();
    if (!facultyId) return;
    const payload = collectMappedFields({
        blood_group: 'health_blood_group',
        medical_history: 'medical_history',
        allergies: 'allergies',
        chronic_conditions: 'chronic_conditions',
        doctor_name: 'doctor_name',
        doctor_phone: 'doctor_phone',
        last_checkup_date: 'last_checkup_date',
        emergency_medications: 'emergency_medications',
        general_notes: 'health_general_notes',
    });
    if (!isValidLoosePhone(payload.doctor_phone)) {
        showToast('Enter a valid doctor phone number.', 'error');
        return;
    }
    if (isFutureDate(payload.last_checkup_date)) {
        showToast('Last checkup date cannot be in the future.', 'error');
        return;
    }
    await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(facultyId)}/health`, payload);
    showToast('Health profile saved.');
    await loadProfile(facultyId);
}

async function issueCertificate() {
    const facultyId = requireSavedFaculty();
    if (!facultyId) return;
    const payload = collectMappedFields({
        certificate_type: 'cert_type',
        academic_year: 'cert_academic_year',
        issued_to: 'cert_issued_to',
        purpose: 'cert_purpose',
        conduct: 'cert_conduct',
        remarks: 'cert_remarks',
        issued_on: 'cert_issued_on',
    });
    if (!payload.certificate_type) {
        showToast('Choose certificate type before issuing.', 'error');
        return;
    }
    if (isFutureDate(payload.issued_on)) {
        showToast('Certificate issue date cannot be in the future.', 'error');
        return;
    }
    await apiClient.post(`/faculty-hrm/manage/${encodeURIComponent(facultyId)}/certificate`, payload);
    showToast('Certificate issued.');
    certificateFieldIds.forEach((id) => setFieldValue(id, ''));
    await loadProfile(facultyId);
    setActiveTab('tab-certificates');
}

function openConfirm({ title, text, showReason = false, onConfirm }) {
    state.pendingConfirm = onConfirm;
    getEl('fm-confirm-title').textContent = title;
    getEl('fm-confirm-text').textContent = text;
    getEl('fm-inactive-reason-wrap').hidden = !showReason;
    getEl('fm-confirm-modal').hidden = false;
}

async function setSelectedActive(active) {
    if (!state.selectedId) {
        showToast('Select a faculty record first.', 'error');
        return;
    }
    openConfirm({
        title: active ? 'Reactivate Faculty' : 'Mark Faculty Inactive',
        text: `Confirm ${active ? 'reactivation' : 'inactive status'} for ${state.selectedId}?`,
        showReason: !active,
        onConfirm: async () => {
            const facultyId = state.selectedId;
            await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(facultyId)}/status`, {
                active,
                reason: readField('fm-inactive-reason') || (active ? 'Reactivated from faculty management' : 'Marked inactive from faculty management'),
                expected_revision: state.currentProfile._revision,
            });
            showToast(active ? 'Faculty record reactivated.' : 'Faculty record marked inactive.');
            await loadList();
            await loadProfile(facultyId, false);
        },
    });
}

async function changeRowActiveStatus(facultyId, active) {
    if (!facultyId) {
        showToast('Select a faculty record first.', 'error');
        return;
    }
    if (state.hasUnsavedChanges && !window.confirm('You have unsaved changes. Continue without saving?')) return;
    await loadProfile(facultyId, false);
    getEl('active').value = active ? 'true' : 'false';
    setSelectedActive(active);
}

async function deleteProfile(facultyId = '') {
    const targetId = String(facultyId || state.selectedId || '').trim();
    if (!targetId) {
        showToast('Select a faculty record first.', 'error');
        return;
    }
    openConfirm({
        title: 'Delete Faculty',
        text: `Delete faculty ${targetId} from all live records? Attendance, payroll, leave, documents, appraisals, timetable references, and other linked records will be cleared. A recovery snapshot will remain in the delete archive.`,
        onConfirm: async () => {
            const deletedId = targetId;
            const deletingSelectedProfile = state.selectedId === deletedId;
            const result = await apiClient.delete(`/faculty-hrm/manage/${encodeURIComponent(deletedId)}`);
            setLastDeletedArchive(result.archive_id, deletedId);
            showToast(result.message || 'Faculty record moved to archive.');
            await loadList();
            if (deletingSelectedProfile) resetForm();
            if (isNewFacultyPage) {
                window.location.href = 'FacultyManagement.html';
                return;
            }
            if (deletingSelectedProfile) closeEditorSubpage();
        },
    });
}

async function restoreLastDeletedFaculty() {
    if (!state.lastDeletedArchiveId) {
        showToast('No recently archived faculty record to restore.', 'error');
        return;
    }
    const archiveId = state.lastDeletedArchiveId;
    const result = await apiClient.post(`/faculty-hrm/manage/restore/${encodeURIComponent(archiveId)}`, {});
    showToast(result.message || 'Faculty record restored.');
    setLastDeletedArchive(null);
    await loadList();
    if (result.faculty_id) await loadProfile(result.faculty_id);
}

function setActiveTab(target) {
    if (isSectionPage && target !== sectionPageTab) target = sectionPageTab;
    state.activeTab = target;
    document.querySelectorAll('.faculty-tab-link').forEach((button) => button.classList.toggle('active', button.dataset.target === target));
    document.querySelectorAll('.faculty-sidebar-tab').forEach((button) => button.classList.toggle('active', button.dataset.target === target));
    document.querySelectorAll('.faculty-tab-content').forEach((section) => section.classList.toggle('active', section.id === target));
    const index = tabOrder.indexOf(target);
    getEl('fm-tab-status').textContent = tabLabels[target] || '';
    getEl('fm-prev-tab-btn').disabled = isSectionPage || index <= 0;
    getEl('fm-next-tab-btn').disabled = isSectionPage || index >= tabOrder.length - 1;
    if (target === 'tab-certificates') prepareCertificateDefaults();
}

function applySectionPageMode() {
    if (!isSectionPage) return;
    const [title, subtitle] = sectionPageTitles[sectionPageTab] || ['Faculty Details', 'Focused faculty management section.'];
    document.body.classList.add('faculty-section-page');
    document.title = `${title} - Faculty Management`;
    const brandTitle = document.querySelector('.faculty-brand h1');
    const brandSubtitle = document.querySelector('.faculty-brand p');
    if (brandTitle) brandTitle.textContent = title;
    if (brandSubtitle) brandSubtitle.textContent = subtitle;
    document.querySelectorAll('.faculty-tab-link, .faculty-sidebar-tab').forEach((button) => {
        button.hidden = button.dataset.target !== sectionPageTab;
    });
    setActiveTab(sectionPageTab);
}

function syncSectionNavLinks() {
    const facultyId = state.selectedId || readField('faculty_id') || requestedFacultyId;
    document.querySelectorAll('.faculty-section-nav a[href*="section="]').forEach((link) => {
        const url = new URL(link.getAttribute('href'), window.location.href);
        if (facultyId) url.searchParams.set('faculty_id', facultyId);
        else url.searchParams.delete('faculty_id');
        link.href = `${url.pathname.split('/').pop()}${url.search}`;
        link.classList.toggle('active', url.searchParams.get('section') === sectionParam);
    });
    document.querySelectorAll('.faculty-section-nav a[href="FacultyManagement.html"]').forEach((link) => {
        link.classList.toggle('active', !isSectionPage);
    });
}

function moveTab(delta) {
    const index = tabOrder.indexOf(state.activeTab);
    const next = tabOrder[Math.min(tabOrder.length - 1, Math.max(0, index + delta))];
    setActiveTab(next);
}

function updateRecordNavigationUi() {
    const ids = visibleRowIds();
    const index = state.selectedId ? ids.indexOf(state.selectedId) : -1;
    const prevBtn = getEl('fm-prev-record-btn');
    const nextBtn = getEl('fm-next-record-btn');
    if (prevBtn) prevBtn.disabled = index <= 0;
    if (nextBtn) nextBtn.disabled = index < 0 || index >= ids.length - 1;
}

async function moveRecord(delta) {
    const ids = visibleRowIds();
    if (!ids.length) {
        showToast('No visible faculty records to navigate.', 'error');
        return;
    }
    const currentIndex = state.selectedId ? ids.indexOf(state.selectedId) : -1;
    const nextIndex = currentIndex < 0 ? 0 : Math.min(ids.length - 1, Math.max(0, currentIndex + delta));
    if (nextIndex === currentIndex) return;
    await maybeLoadProfile(ids[nextIndex]);
}

function copyFacultyId() {
    const id = readField('faculty_id') || state.selectedId;
    if (!id) {
        showToast('No faculty ID to copy.', 'error');
        return;
    }
    navigator.clipboard.writeText(id);
    showToast('Faculty ID copied.');
}

function generateFacultyId() {
    const numbers = state.faculty.map((row) => Number(String(row.Facultyid || '').replace(/\D/g, ''))).filter(Number.isFinite);
    const next = (Math.max(0, ...numbers) + 1).toString().padStart(4, '0');
    getEl('faculty_id').value = `FAC${next}`;
    markDirty();
}

function exportVisibleRows() {
    openExportModal();
}

function selectedExportRows() {
    const rows = filteredRows();
    if (!state.selectedIds.size) return rows;
    const selected = rows.filter((row) => state.selectedIds.has(row.Facultyid));
    return selected.length ? selected : rows;
}

function selectedExportColumns() {
    const checked = [...document.querySelectorAll('#fm-export-columns input[type="checkbox"]:checked')].map((input) => input.value);
    const keys = checked.length ? checked : defaultExportColumnKeys;
    return exportColumns.filter((column) => keys.includes(column.key));
}

function buildExportRows(rows, columns) {
    return rows.map((row) => Object.fromEntries(columns.map((column) => [column.label, column.value(row) ?? ''])));
}

function renderExportColumns() {
    const target = getEl('fm-export-columns');
    if (!target) return;
    target.innerHTML = exportColumns.map((column) => `
        <label>
            <input type="checkbox" value="${escapeAttr(column.key)}" ${defaultExportColumnKeys.includes(column.key) ? 'checked' : ''}>
            <span>${escapeHtml(column.label)}</span>
        </label>
    `).join('');
}

function openExportModal() {
    const rows = selectedExportRows();
    if (!rows.length) {
        showToast('No visible faculty rows to export.', 'error');
        return;
    }
    renderExportColumns();
    const meta = getEl('fm-export-meta');
    if (meta) {
        meta.textContent = state.selectedIds.size
            ? `Selected visible records: ${rows.length}`
            : `Visible records: ${rows.length}`;
    }
    getEl('fm-export-modal').hidden = false;
}

function exportFacultyExcel() {
    const rows = selectedExportRows();
    const columns = selectedExportColumns();
    if (!rows.length || !columns.length) {
        showToast('Select at least one row and column to export.', 'error');
        return;
    }
    const exportRows = buildExportRows(rows, columns);
    if (window.XLSX) {
        const sheet = window.XLSX.utils.json_to_sheet(exportRows);
        const workbook = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(workbook, sheet, 'Faculty');
        window.XLSX.writeFile(workbook, 'faculty-management.xlsx');
    } else {
        const csv = [Object.keys(exportRows[0]).join(','), ...exportRows.map((row) => Object.values(row).map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))].join('\n');
        downloadText(csv, 'faculty-management.csv', 'text/csv');
    }
    getEl('fm-export-modal').hidden = true;
}

async function exportFacultyPdf() {
    const rows = selectedExportRows();
    const columns = selectedExportColumns();
    if (!rows.length || !columns.length) {
        showToast('Select at least one row and column to export.', 'error');
        return;
    }
    const tableRows = rows.map((row) => `
        <tr>${columns.map((column) => `<td>${escapeHtml(column.value(row) ?? '-')}</td>`).join('')}</tr>
    `).join('');
    const exportNode = document.createElement('div');
    exportNode.className = 'faculty-print-preview';
    exportNode.innerHTML = `
        <div class="faculty-print-preview-head">
            <div>
                <h4>Faculty List</h4>
                <p>${rows.length} record${rows.length === 1 ? '' : 's'} | ${new Date().toLocaleString()}</p>
            </div>
        </div>
        <table class="faculty-preview-table">
            <thead><tr>${columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('')}</tr></thead>
            <tbody>${tableRows}</tbody>
        </table>
    `;
    if (!window.html2pdf) {
        getEl('fm-print-preview-body').innerHTML = exportNode.innerHTML;
        getEl('fm-print-preview-modal').hidden = false;
        getEl('fm-export-modal').hidden = true;
        return;
    }
    await window.html2pdf().set({
        margin: 0.35,
        filename: 'faculty-management.pdf',
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'in', format: 'a4', orientation: columns.length > 7 ? 'landscape' : 'portrait' },
    }).from(exportNode).save();
    getEl('fm-export-modal').hidden = true;
}

function downloadImportTemplate() {
    const columns = [
        'faculty_id', 'first_name', 'last_name', 'designation', 'department', 'qualification', 'experience', 'gender',
        'dob', 'doj', 'mobile_no', 'email', 'teaching_nonteaching', 'employment_type', 'primary_subject',
    ];
    const sample = ['FAC0001', 'First', 'Last', 'Teacher', 'Academics', 'M.Sc', '5 years', 'Female', '1990-01-01', '2024-06-01', '9999999999', 'faculty@example.com', 'Teaching', 'Permanent', 'Mathematics'];
    const csv = `${columns.join(',')}\n${sample.map((value) => `"${value}"`).join(',')}\n`;
    downloadText(csv, 'faculty-import-template.csv', 'text/csv');
}

function downloadText(text, filename, type) {
    const blob = new Blob([text], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
}

function profilePreviewRows(payload) {
    const labels = {
        faculty_id: 'Faculty ID',
        first_name: 'First Name',
        last_name: 'Last Name',
        department: 'Department',
        designation: 'Designation',
        mobile_no: 'Mobile',
        email: 'Email',
        employment_type: 'Employment',
        teaching_nonteaching: 'Type',
        primary_subject: 'Primary Subject',
        doj: 'Date Of Joining',
        active: 'Status',
    };
    return Object.entries(labels).map(([field, label]) => `
        <tr><th>${escapeHtml(label)}</th><td>${escapeHtml(field === 'active' ? (payload.active ? 'Active' : 'Inactive') : (payload[field] || '-'))}</td></tr>
    `).join('');
}

function miniTableRows(items, columns, emptyText) {
    if (!items?.length) return `<tr><td colspan="${columns.length}">${escapeHtml(emptyText)}</td></tr>`;
    return items.map((item) => `
        <tr>${columns.map(([field]) => `<td>${escapeHtml(item[field] || '-')}</td>`).join('')}</tr>
    `).join('');
}

function profileMiniRows(items) {
    return items.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value || '-')}</td></tr>`).join('');
}

function findCertificate(certId) {
    return (state.currentProfile?.certificates || []).find((item) => String(item.id) === String(certId));
}

function buildCertificateHtml(certificate) {
    const payload = collectPayload();
    const name = facultyFullName(payload);
    const issuedOn = certificate.issued_on || certificate.created_on || new Date().toISOString().slice(0, 10);
    const serviceText = payload.doj
        ? `serving with this institution from ${payload.doj}`
        : 'serving with this institution';
    return `
        <div class="faculty-certificate-preview">
            <div class="faculty-certificate-border">
                <div class="faculty-certificate-head">
                    <span class="faculty-mini-chip">${escapeHtml(certificate.academic_year || 'Staff Record')}</span>
                    <h2>${escapeHtml(certificate.certificate_type || 'Service Certificate')}</h2>
                    <p>Issued on ${escapeHtml(issuedOn)}</p>
                </div>
                <p class="faculty-certificate-body">
                    This is to certify that <strong>${escapeHtml(name)}</strong>, Faculty ID
                    <strong>${escapeHtml(payload.faculty_id || '-')}</strong>, is ${escapeHtml(serviceText)} as
                    <strong>${escapeHtml(payload.designation || 'Faculty')}</strong>
                    ${payload.department ? `in the <strong>${escapeHtml(payload.department)}</strong> department` : ''}.
                </p>
                <table class="faculty-table faculty-preview-table">
                    <tbody>${profileMiniRows([
                        ['Issued To', certificate.issued_to],
                        ['Purpose', certificate.purpose],
                        ['Conduct', certificate.conduct],
                        ['Employment Type', payload.employment_type],
                        ['Primary Subject', payload.primary_subject],
                        ['Remarks', certificate.remarks],
                    ])}</tbody>
                </table>
                <div class="faculty-certificate-sign">
                    <span>Prepared By</span>
                    <span>Principal / Authorized Signatory</span>
                </div>
            </div>
        </div>
    `;
}

function buildProfilePreviewHtml() {
    const payload = collectPayload();
    const profile = state.currentProfile || {};
    const family = profile.family_nominee || {};
    const health = profile.health_profile || {};
    return `
        <div class="faculty-print-preview-head">
            <div class="faculty-avatar">${escapeHtml((facultyFullName(payload).split(/\s+/).map((part) => part[0]).join('').slice(0, 2) || 'FM').toUpperCase())}</div>
            <div><h4>${escapeHtml(facultyFullName(payload))}</h4><p>${escapeHtml(payload.faculty_id || 'New Faculty')}</p></div>
        </div>
        <h4>Core Profile</h4>
        <table class="faculty-table faculty-preview-table"><tbody>${profilePreviewRows(payload)}</tbody></table>
        <h4>Family & Nominee</h4>
        <table class="faculty-table faculty-preview-table"><tbody>${profileMiniRows([
            ['Spouse', family.spouse_name],
            ['Father', family.father_name],
            ['Mother', family.mother_name],
            ['Nominee', [family.nominee_name, family.nominee_relation].filter(Boolean).join(' | ')],
            ['Nominee Mobile', family.nominee_mobile],
            ['Dependents', family.dependents],
            ['Insurance No', family.insurance_no],
        ])}</tbody></table>
        <h4>Health</h4>
        <table class="faculty-table faculty-preview-table"><tbody>${profileMiniRows([
            ['Blood Group', health.blood_group || payload.blood_group],
            ['Allergies', health.allergies],
            ['Chronic Conditions', health.chronic_conditions],
            ['Doctor', [health.doctor_name, health.doctor_phone].filter(Boolean).join(' | ')],
            ['Last Checkup', health.last_checkup_date],
            ['Medical History', health.medical_history],
            ['Emergency Medications', health.emergency_medications],
        ])}</tbody></table>
        <h4>Education</h4>
        <table class="faculty-table faculty-preview-table">
            <thead><tr><th>Qualification</th><th>Year</th><th>Institute</th><th>Division</th><th>%</th></tr></thead>
            <tbody>${miniTableRows(payload.education_background, [['qualify_exam'], ['year_of_passing'], ['board_institute'], ['class_division'], ['percentage']], 'No education rows recorded.')}</tbody>
        </table>
        <h4>Publications</h4>
        <table class="faculty-table faculty-preview-table">
            <thead><tr><th>Type</th><th>Title</th><th>Publisher</th><th>Year</th></tr></thead>
            <tbody>${miniTableRows(payload.publications, [['publication_type'], ['title'], ['publisher_or_journal'], ['publication_year']], 'No publications recorded.')}</tbody>
        </table>
        <h4>Certificates</h4>
        <table class="faculty-table faculty-preview-table">
            <thead><tr><th>Type</th><th>Issued On</th><th>Year</th><th>Purpose</th></tr></thead>
            <tbody>${miniTableRows(profile.certificates || [], [['certificate_type'], ['issued_on'], ['academic_year'], ['purpose']], 'No certificates issued.')}</tbody>
        </table>
        <h4>Timeline</h4>
        <table class="faculty-table faculty-preview-table">
            <thead><tr><th>Type</th><th>Date</th><th>Title</th><th>Detail</th></tr></thead>
            <tbody>${miniTableRows(profile.timeline || [], [['type'], ['on_date'], ['title'], ['detail']], 'No timeline entries.')}</tbody>
        </table>
    `;
}

function openPrintPreview() {
    getEl('fm-print-preview-body').innerHTML = buildProfilePreviewHtml();
    getEl('fm-print-preview-modal').hidden = false;
}

function printProfile() {
    openPrintPreview();
}

async function exportProfilePdf() {
    if (!readField('faculty_id')) {
        showToast('Open or save a faculty profile before exporting.', 'error');
        return;
    }
    openPrintPreview();
    const body = getEl('fm-print-preview-body');
    if (!window.html2pdf) {
        showToast('PDF library unavailable. Opening print dialog instead.', 'error');
        window.print();
        return;
    }
    const filename = `${readField('faculty_id') || 'faculty'}-profile.pdf`;
    await window.html2pdf().set({
        margin: 0.4,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' },
    }).from(body).save();
    showToast('Profile PDF downloaded.');
}

async function handleCertificateAction(button) {
    const certificate = findCertificate(button.dataset.certId);
    if (!certificate) {
        showToast('Certificate record was not found. Refresh and try again.', 'error');
        return;
    }
    const html = buildCertificateHtml(certificate);
    getEl('fm-print-preview-body').innerHTML = html;
    getEl('fm-print-preview-modal').hidden = false;
    if (button.dataset.certAction !== 'pdf') return;
    if (!window.html2pdf) {
        showToast('PDF library unavailable. Opening print dialog instead.', 'error');
        window.print();
        return;
    }
    const filename = `${readField('faculty_id') || 'faculty'}-${certificate.certificate_type || 'certificate'}.pdf`
        .replace(/[^\w.-]+/g, '-')
        .toLowerCase();
    await window.html2pdf().set({
        margin: 0.35,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' },
    }).from(getEl('fm-print-preview-body')).save();
    showToast('Certificate PDF downloaded.');
}

async function handleImportFile(file) {
    if (!file) return;
    let rows = [];
    if (/\.(xlsx|xls)$/i.test(file.name) && window.XLSX) {
        const buffer = await file.arrayBuffer();
        const workbook = window.XLSX.read(buffer, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rows = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });
    } else {
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter(Boolean);
        const headers = (lines.shift() || '').split(',').map((item) => item.replace(/^"|"$/g, '').trim());
        rows = lines.map((line) => {
            const values = line.split(',').map((item) => item.replace(/^"|"$/g, '').trim());
            return Object.fromEntries(headers.map((header, index) => [header, values[index] || '']));
        });
    }
    if (!rows.length) {
        showToast('Import file has no data rows.', 'error');
        return;
    }
    const preview = await apiClient.post('/faculty-hrm/manage/import/preview', { rows });
    state.importPreviewRows = preview.rows || [];
    renderImportPreview(preview);
    getEl('fm-import-preview-modal').hidden = false;
}

function renderImportPreview(preview = {}) {
    const rows = preview.rows || state.importPreviewRows || [];
    const body = getEl('fm-import-preview-body');
    const meta = getEl('fm-import-preview-meta');
    if (meta) {
        meta.textContent = `${preview.ready_count || rows.filter((row) => row.status === 'ready').length} ready, ${preview.error_count || rows.filter((row) => row.status !== 'ready').length} need fixes.`;
    }
    if (!body) return;
    body.innerHTML = rows.length ? rows.map((row) => {
        const payload = row.payload || {};
        const errors = row.errors || [];
        return `
            <tr class="${errors.length ? 'import-error' : 'import-ready'}">
                <td>${Number(row.row_number || 0)}</td>
                <td>${escapeHtml(payload.faculty_id || '-')}</td>
                <td><strong>${escapeHtml([payload.first_name, payload.last_name].filter(Boolean).join(' ') || '-')}</strong></td>
                <td>${escapeHtml(payload.department || '-')}</td>
                <td><span class="faculty-pill ${errors.length ? 'cancelled' : 'active'}">${errors.length ? 'Fix' : 'Ready'}</span></td>
                <td>${errors.length ? errors.map((error) => `<div class="missing-note">${escapeHtml(error)}</div>`).join('') : 'Ready to import'}</td>
            </tr>
        `;
    }).join('') : '<tr><td colspan="6" class="faculty-empty">No import rows found.</td></tr>';
    const saveBtn = getEl('fm-import-preview-save-btn');
    if (saveBtn) saveBtn.disabled = !rows.some((row) => row.status === 'ready');
}

async function saveImportPreviewRows() {
    const rows = (state.importPreviewRows || []).filter((row) => row.status === 'ready').map((row) => ({
        ...row.payload,
        education_background: row.payload.education_background || [],
        publications: row.payload.publications || [],
    }));
    if (!rows.length) {
        showToast('No clean import rows to save.', 'error');
        return;
    }
    const result = await apiClient.post('/faculty-hrm/manage/import/save', { rows });
    showToast(result.message || `Imported ${rows.length} faculty record(s).`);
    state.importPreviewRows = [];
    getEl('fm-import-preview-modal').hidden = true;
    getEl('fm-import-input').value = '';
    await loadList();
}

function openBulkModal() {
    updateBulkSelectionUi();
    getEl('fm-bulk-modal').hidden = false;
}

async function applyBulkUpdate() {
    const selected = state.selectedIds.size ? state.selectedIds : null;
    const rows = selected ? state.faculty.filter((row) => selected.has(row.Facultyid)) : filteredRows();
    const department = readField('fm-bulk-department');
    const designation = readField('fm-bulk-designation');
    const status = getEl('fm-bulk-status').value;
    if (!department && !designation && !status) {
        showToast('Choose at least one bulk value.', 'error');
        return;
    }
    for (const row of rows) {
        const profileResult = await apiClient.get(`/faculty-hrm/manage/${encodeURIComponent(row.Facultyid)}`);
        const payload = profileResult.profile || {};
        if (department) payload.department = department;
        if (designation) payload.designation = designation;
        if (status) payload.active = status === 'true';
        await apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(payload.faculty_id)}`, payload);
    }
    getEl('fm-bulk-modal').hidden = true;
    showToast(`Bulk updated ${rows.length} record(s).`);
    state.selectedIds.clear();
    await loadList();
}

function installFieldQuickActions() {
    const actions = {
        mobile_no: ['copy', 'phone', 'whatsapp'],
        alternate_mobile: ['copy', 'phone', 'whatsapp'],
        emergency_contact_no: ['copy', 'phone', 'whatsapp'],
        email: ['copy', 'email'],
        aadhaar_no: ['copy'],
        pan_no: ['copy'],
        bank_account_no: ['copy'],
    };
    Object.entries(actions).forEach(([fieldId, kinds]) => {
        const input = getEl(fieldId);
        if (!input || input.parentElement.classList.contains('faculty-input-action-wrap')) return;
        const wrap = document.createElement('div');
        wrap.className = 'faculty-input-action-wrap';
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
        const actionWrap = document.createElement('div');
        actionWrap.className = 'faculty-input-actions';
        actionWrap.innerHTML = kinds.map((kind) => quickActionMarkup(fieldId, kind)).join('');
        wrap.appendChild(actionWrap);
    });
}

function handleFieldAction(button) {
    const fieldId = button.dataset.fieldId;
    const kind = button.dataset.actionKind;
    const value = readField(fieldId);
    if (!value) {
        showToast('No value available.', 'error');
        return;
    }
    if (kind === 'phone') {
        window.location.href = `tel:${cleanPhone(value)}`;
        return;
    }
    if (kind === 'whatsapp') {
        window.open(`https://wa.me/${whatsappPhone(value)}`, '_blank', 'noopener');
        return;
    }
    if (kind === 'email') {
        window.location.href = `mailto:${value}`;
        return;
    }
    writeClipboard(value, fieldId.replaceAll('_', ' '));
}

function toggleCollapsible(sectionId, buttonId) {
    const section = getEl(sectionId);
    const button = getEl(buttonId);
    if (!section || !button) return;
    const expand = section.hidden;
    section.hidden = !expand;
    button.innerHTML = expand
        ? '<i class="ph ph-caret-up"></i> Collapse'
        : '<i class="ph ph-caret-down"></i> Expand';
}

function bindEvents() {
    getEl('faculty-master-form').addEventListener('submit', (event) => event.preventDefault());
    ['fm-search', 'fm-status-filter', 'fm-department-filter', 'fm-type-filter', 'fm-employment-filter', 'fm-missing-filter'].forEach((id) => getEl(id).addEventListener('input', renderList));
    advancedFilterIds.forEach((id) => getEl(id)?.addEventListener('input', renderList));
    getEl('fm-advanced-clear-btn').addEventListener('click', () => {
        advancedFilterIds.forEach((id) => { const el = getEl(id); if (el) el.value = ''; });
        renderList();
    });
    document.querySelectorAll('[data-fm-view]').forEach((button) => {
        button.addEventListener('click', () => {
            state.viewMode = button.dataset.fmView || 'table';
            syncResultViewMode();
            saveFilterState();
        });
    });
    getEl('fm-sort-filter').addEventListener('input', () => {
        state.sortKey = getEl('fm-sort-filter').value;
        state.sortDir = state.sortKey === 'completion' || state.sortKey === 'recent' ? 'desc' : 'asc';
        renderList();
    });
    document.querySelectorAll('.faculty-sort-head').forEach((button) => {
        button.addEventListener('click', () => {
            if (state.sortKey === button.dataset.sortKey) {
                state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.sortKey = button.dataset.sortKey;
                state.sortDir = ['completion', 'recent', 'status'].includes(state.sortKey) ? 'desc' : 'asc';
            }
            if (['name', 'department', 'recent', 'completion'].includes(state.sortKey)) getEl('fm-sort-filter').value = state.sortKey;
            renderList();
        });
    });
    getEl('fm-select-all-direct').addEventListener('change', (event) => setAllVisibleSelected(event.target.checked));
    getEl('fm-select-all-registry').addEventListener('change', (event) => setAllVisibleSelected(event.target.checked));
    getEl('fm-show-active-btn').addEventListener('click', () => { getEl('fm-status-filter').value = 'active'; renderList(); });
    getEl('fm-show-inactive-btn').addEventListener('click', () => { getEl('fm-status-filter').value = 'inactive'; renderList(); });
    getEl('fm-teaching-btn').addEventListener('click', () => { getEl('fm-type-filter').value = 'Teaching'; renderList(); });
    getEl('fm-nonteaching-btn').addEventListener('click', () => { getEl('fm-type-filter').value = 'Non-Teaching'; renderList(); });
    getEl('fm-clear-filters-btn').addEventListener('click', () => {
        ['fm-search', 'fm-department-filter', 'fm-type-filter', 'fm-employment-filter', 'fm-missing-filter'].forEach((id) => { getEl(id).value = ''; });
        getEl('fm-status-filter').value = 'all';
        renderList();
    });
    getEl('fm-refresh-btn').addEventListener('click', () => loadList().catch((error) => showToast(error.message || 'Refresh failed.', 'error')));
    getEl('fm-direct-refresh-btn').addEventListener('click', () => loadList().catch((error) => showToast(error.message || 'Refresh failed.', 'error')));
    getEl('fm-new-btn').addEventListener('click', () => {
        if (isNewFacultyPage) {
            if (!state.hasUnsavedChanges || window.confirm('Clear unsaved changes and create a new faculty record?')) {
                resetForm();
                openEditorSubpage();
            }
            return;
        }
        window.location.href = 'FacultyRegistration.html';
    });
    getEl('fm-editor-close-btn').addEventListener('click', requestCloseEditor);
    getEl('fm-save-btn').addEventListener('click', () => saveProfile(false));
    getEl('fm-sticky-save-btn').addEventListener('click', () => saveProfile(false));
    getEl('fm-save-next-btn').addEventListener('click', () => saveProfile(true));
    getEl('fm-sticky-close-btn').addEventListener('click', requestCloseEditor);
    getEl('fm-inactive-btn').addEventListener('click', () => setSelectedActive(getEl('active').value !== 'true'));
    getEl('fm-delete-btn').addEventListener('click', () => deleteProfile());
    getEl('fm-editor-delete-btn').addEventListener('click', () => deleteProfile());
    getEl('fm-add-edu-btn').addEventListener('click', () => { getEl('fm-education-rows').appendChild(createEducationRow()); markDirty(); });
    getEl('fm-add-publication-btn').addEventListener('click', () => { getEl('fm-publication-rows').appendChild(createPublicationRow()); markDirty(); });
    getEl('fm-toggle-education-btn').addEventListener('click', () => toggleCollapsible('fm-education-collapsible', 'fm-toggle-education-btn'));
    getEl('fm-toggle-publications-btn').addEventListener('click', () => toggleCollapsible('fm-publications-collapsible', 'fm-toggle-publications-btn'));
    getEl('fm-prev-tab-btn').addEventListener('click', () => moveTab(-1));
    getEl('fm-next-tab-btn').addEventListener('click', () => moveTab(1));
    document.querySelectorAll('.faculty-tab-link').forEach((button) => button.addEventListener('click', () => setActiveTab(button.dataset.target)));
    document.querySelectorAll('.faculty-sidebar-tab').forEach((button) => button.addEventListener('click', () => setActiveTab(button.dataset.target)));
    fieldIds.forEach((id) => getEl(id)?.addEventListener('input', () => {
        markDirty();
        if (id === 'faculty_id') debounce(runFacultyIdConflictCheck);
    }));
    installFieldQuickActions();
    document.querySelectorAll('.fm-field-action').forEach((button) => button.addEventListener('click', () => handleFieldAction(button)));
    getEl('fm-photo-btn').addEventListener('click', () => getEl('fm-photo-input').click());
    getEl('fm-photo-input').addEventListener('change', (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            getEl('fm-avatar').dataset.customPhoto = 'true';
            getEl('fm-avatar').innerHTML = `<img src="${reader.result}" alt="">`;
        };
        reader.readAsDataURL(file);
    });
    getEl('fm-copy-id-btn').addEventListener('click', copyFacultyId);
    getEl('fm-generate-id-btn').addEventListener('click', generateFacultyId);
    getEl('fm-prev-record-btn').addEventListener('click', () => moveRecord(-1).catch((error) => showToast(error.message || 'Could not load previous faculty.', 'error')));
    getEl('fm-next-record-btn').addEventListener('click', () => moveRecord(1).catch((error) => showToast(error.message || 'Could not load next faculty.', 'error')));
    getEl('fm-restore-last-btn').addEventListener('click', () => restoreLastDeletedFaculty().catch((error) => showToast(error.message || 'Restore failed.', 'error')));
    getEl('fm-template-btn').addEventListener('click', downloadImportTemplate);
    getEl('fm-export-btn').addEventListener('click', exportVisibleRows);
    getEl('fm-export-cancel-btn').addEventListener('click', () => { getEl('fm-export-modal').hidden = true; });
    getEl('fm-export-excel-btn').addEventListener('click', exportFacultyExcel);
    getEl('fm-export-pdf-btn').addEventListener('click', () => exportFacultyPdf().catch((error) => showToast(error.message || 'PDF export failed.', 'error')));
    getEl('fm-print-btn').addEventListener('click', printProfile);
    getEl('fm-pdf-btn').addEventListener('click', () => exportProfilePdf().catch((error) => showToast(error.message || 'PDF export failed.', 'error')));
    getEl('fm-print-preview-cancel-btn').addEventListener('click', () => { getEl('fm-print-preview-modal').hidden = true; });
    getEl('fm-print-preview-pdf-btn').addEventListener('click', () => exportProfilePdf().catch((error) => showToast(error.message || 'PDF export failed.', 'error')));
    getEl('fm-print-preview-confirm-btn').addEventListener('click', () => {
        getEl('fm-print-preview-modal').hidden = true;
        window.print();
    });
    getEl('fm-import-btn').addEventListener('click', () => getEl('fm-import-input').click());
    getEl('fm-import-input').addEventListener('change', (event) => handleImportFile(event.target.files?.[0]));
    getEl('fm-import-preview-cancel-btn').addEventListener('click', () => {
        getEl('fm-import-preview-modal').hidden = true;
        getEl('fm-import-input').value = '';
    });
    getEl('fm-import-preview-save-btn').addEventListener('click', () => saveImportPreviewRows().catch((error) => showToast(error.message || 'Import save failed.', 'error')));
    getEl('fm-bulk-btn').addEventListener('click', openBulkModal);
    getEl('fm-bulk-cancel-btn').addEventListener('click', () => { getEl('fm-bulk-modal').hidden = true; });
    getEl('fm-bulk-apply-btn').addEventListener('click', () => applyBulkUpdate().catch((error) => showToast(error.message || 'Bulk update failed.', 'error')));
    getEl('fm-save-family-btn').addEventListener('click', () => saveFamilyNominee().catch((error) => showToast(error.message || 'Family save failed.', 'error')));
    getEl('fm-save-health-btn').addEventListener('click', () => saveHealthProfile().catch((error) => showToast(error.message || 'Health save failed.', 'error')));
    getEl('fm-issue-cert-btn').addEventListener('click', () => issueCertificate().catch((error) => showToast(error.message || 'Certificate issue failed.', 'error')));
    getEl('fm-certificate-rows').addEventListener('click', (event) => {
        const button = event.target.closest('[data-cert-action]');
        if (button) handleCertificateAction(button).catch((error) => showToast(error.message || 'Certificate action failed.', 'error'));
    });
    [...familyFieldIds, ...healthFieldIds, ...certificateFieldIds].forEach((id) => getEl(id)?.addEventListener('input', updateCompletionUi));
    getEl('fm-confirm-cancel-btn').addEventListener('click', () => { getEl('fm-confirm-modal').hidden = true; });
    getEl('fm-confirm-ok-btn').addEventListener('click', async () => {
        const action = state.pendingConfirm;
        getEl('fm-confirm-modal').hidden = true;
        state.pendingConfirm = null;
        if (action) await action();
    });
    window.addEventListener('beforeunload', (event) => {
        if (!state.hasUnsavedChanges) return;
        event.preventDefault();
        event.returnValue = '';
    });
    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey && event.key.toLowerCase() === 's') {
            event.preventDefault();
            saveProfile(false);
        }
        if (event.key === 'Escape' && state.isEditorOpen) requestCloseEditor();
    });
}

async function init() {
    if (isSectionPage && ['basic','core','contact','employment','subjects','certificates','education','publications'].includes(sectionParam)) {
        const step = { education: 1, subjects: 2, certificates: 3, publications: 4 }[sectionParam] || 0;
        location.replace(requestedFacultyId ? `FacultyRegistration.html?faculty_id=${encodeURIComponent(requestedFacultyId)}&step=${step}` : `FacultyProfile360.html?step=${step}`);
        return;
    }
    if (isSectionPage) {
        document.body.classList.add('faculty-section-page');
    }
    if (isNewFacultyPage) {
        document.title = 'Add Faculty - Faculty Management';
        document.body.classList.add('faculty-add-page');
        getEl('fm-editor-close-btn').innerHTML = '<i class="ph ph-arrow-left"></i>';
        getEl('fm-editor-close-btn').title = 'Back to Faculty Management';
        getEl('fm-sticky-close-btn').innerHTML = '<i class="ph ph-arrow-left"></i> Back to Faculty Management';
    }
    bindEvents();
    academic = mountAcademicWorkspace({
        state,
        rows: filteredRows,
        select: async (id) => {
            if (state.hasUnsavedChanges && !window.confirm('Discard unsaved changes?')) return;
            await loadProfile(id, false);
        },
        edit: (tab) => {
            if (!state.selectedId) return;
            const step = { 'tab-core': 0, 'tab-contact': 0, 'tab-employment': 0, 'tab-subjects': 2, 'tab-certificates': 3, 'tab-education': 1, 'tab-publications': 4, 'tab-experience': 5, 'tab-emergency': 6 }[tab] || 0;
            location.href = `FacultyRegistration.html?faculty_id=${encodeURIComponent(state.selectedId)}&step=${step}`;
        },
        action: (id) => getEl(id)?.click(),
        completion: calculateCompletion,
        filter: (id, value) => { getEl(id).value = value; renderList(); },
    });
    installFacultyLifecycle({state, refresh: async (id) => {
        if (!id) resetForm();
        await loadList();
        if (id) await loadProfile(id, false);
        academic.render();
    }});
    loadLastDeletedArchive();
    resetForm();
    applySectionPageMode();
    await loadList();
    if (requestedFacultyId) {
        await loadProfile(requestedFacultyId, false);
        applySectionPageMode();
    } else if (isNewFacultyPage || isSectionPage) {
        openEditorSubpage();
    } else {
        closeEditorSubpage();
    }
    syncSectionNavLinks();
    if (!isNewFacultyPage && !isSectionPage && !requestedFacultyId && state.faculty.length) await loadProfile(state.faculty[0].Facultyid, false);
    academic.render();
}

let academic;
init().catch((error) => showToast(error.message || 'Failed to load faculty management page.', 'error'));
