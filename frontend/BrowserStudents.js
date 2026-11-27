import { API_BASE, apiClient, getSchoolProfileCached, showToast } from './common/common.js';

const PHOTO_FALLBACK = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI5NiIgaGVpZ2h0PSI5NiIgdmlld0JveD0iMCAwIDk2IDk2IiBmaWxsPSJub25lIj48cmVjdCB3aWR0aD0iOTYiIGhlaWdodD0iOTYiIHJ4PSI0OCIgc3RvcD0iIzEyOGM3ZSIgZmlsbD0iIzEyOGM3ZSIvPjxjaXJjbGUgY3g9IjQ4IiBjeT0iMzYiIHI9IjE2IiBmaWxsPSIjZGNmOGM2Ii8+PHBhdGggZD0iTTIwIDc2YzMuOC0xNy4yIDE1LjItMjYgMjgtMjZzMjQuMiA4LjggMjggMjYiIGZpbGw9IiNkY2Y4YzYiLz48L3N2Zz4=';

const state = {
    courses: [],
    sectionsMap: {},
    openCourses: new Set(),
    selectedCourse: '',
    selectedSection: '',
    students: [],
    selectedStudentId: '',
    expandedStudentIds: new Set(),
    profileCache: new Map(),
    academicYear: '',
    loadingStudents: false,
};

const els = {};

document.addEventListener('DOMContentLoaded', () => {
    cacheElements();
    bindEvents();
    init().catch(handleError);
});

function cacheElements() {
    els.shell = document.querySelector('.bs-shell');
    els.schoolName = document.getElementById('bs-school-name');
    els.refresh = document.getElementById('bs-refresh');
    els.mobileBack = document.getElementById('bs-mobile-back');
    els.classSearch = document.getElementById('bs-class-search');
    els.studentSearch = document.getElementById('bs-student-search');
    els.classList = document.getElementById('bs-class-list');
    els.studentList = document.getElementById('bs-student-list');
    els.profile = document.getElementById('bs-profile-panel');
    els.rosterKicker = document.getElementById('bs-roster-kicker');
    els.rosterTitle = document.getElementById('bs-roster-title');
    els.rosterCount = document.getElementById('bs-roster-count');
}

function bindEvents() {
    els.refresh?.addEventListener('click', () => init(true).catch(handleError));
    els.mobileBack?.addEventListener('click', resetToClasses);
    els.classSearch?.addEventListener('input', renderClasses);
    els.studentSearch?.addEventListener('input', renderStudents);
}

async function init(force = false) {
    renderClassMessage('Loading classes...');
    if (force) {
        state.students = [];
        state.selectedStudentId = '';
        state.profileCache.clear();
    }

    const [filters, profile, academicYearPayload] = await Promise.all([
        apiClient.get('/classwise/filters'),
        getSchoolProfileCached().catch(() => ({})),
        apiClient.get('/admin/currentAcademicYear').catch(() => ({ data: {} })),
    ]);

    state.courses = unique(filters.courses || []);
    state.sectionsMap = normalizeSections(filters.sections || {});
    state.academicYear = academicYearPayload?.data?.AcademicYear || academicYearPayload?.AcademicYear || '';
    const schoolName = profile.school_name || profile.SchoolName || profile.name || 'Institute ERP';
    if (els.schoolName) els.schoolName.textContent = schoolName;

    renderClasses();
    renderRosterHeader();
    renderStudents();
    if (!state.selectedStudentId) renderEmptyProfile();
    updateMobileView();
}

function normalizeSections(sections = {}) {
    return Object.fromEntries(Object.entries(sections).map(([course, list]) => [course, unique(Array.isArray(list) ? list : [])]));
}

function unique(values = []) {
    return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))];
}

function filterText(value) {
    return String(value || '').toLowerCase();
}

function getClassQuery() {
    return filterText(els.classSearch?.value);
}

function getStudentQuery() {
    return filterText(els.studentSearch?.value);
}

function renderClassMessage(message) {
    if (!els.classList) return;
    els.classList.innerHTML = `<div class="bs-loading"><i class="ph ph-circle-notch"></i><p>${escapeHtml(message)}</p></div>`;
}

function renderClasses() {
    if (!els.classList) return;
    const query = getClassQuery();
    const rows = state.courses.filter((course) => {
        const sections = state.sectionsMap[course] || [];
        return filterText(course).includes(query) || sections.some((section) => filterText(section).includes(query));
    });

    if (!rows.length) {
        els.classList.innerHTML = '<div class="bs-empty"><i class="ph ph-books"></i><h3>No classes found</h3><p>Try another class or section search.</p></div>';
        return;
    }

    els.classList.innerHTML = rows.map((course) => {
        const sections = state.sectionsMap[course] || [];
        const isOpen = state.openCourses.has(course) || query;
        const isActive = state.selectedCourse === course && !state.selectedSection;
        return `
            <article class="bs-class-card ${isOpen ? 'is-open' : ''} ${isActive ? 'is-active' : ''}" data-course="${escapeHtml(course)}">
                <div class="bs-class-main">
                    <button class="bs-class-select" type="button" data-select-class="${escapeHtml(course)}">
                        <span>
                            <span class="bs-class-name">${escapeHtml(course)}</span>
                            <span class="bs-class-meta">${sections.length || 0} section(s)</span>
                        </span>
                    </button>
                    <span class="bs-class-tools">
                        <span class="bs-count">${sections.length || 0}</span>
                        <button class="bs-expand" type="button" data-toggle-course="${escapeHtml(course)}" aria-label="Expand ${escapeHtml(course)}">
                            <i class="ph ph-caret-${isOpen ? 'up' : 'down'}"></i>
                        </button>
                    </span>
                </div>
                <div class="bs-sections">
                    ${sections.length ? sections.map((section) => `
                        <button type="button" class="bs-section-btn ${state.selectedCourse === course && state.selectedSection === section ? 'is-active' : ''}" data-select-section="${escapeHtml(course)}" data-section="${escapeHtml(section)}">
                            <span>${escapeHtml(section)}</span>
                            <i class="ph ph-arrow-right"></i>
                        </button>
                    `).join('') : '<div class="bs-class-meta">No sections configured.</div>'}
                </div>
            </article>
        `;
    }).join('');

    els.classList.querySelectorAll('[data-toggle-course]').forEach((button) => {
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            const course = button.dataset.toggleCourse || '';
            if (state.openCourses.has(course)) state.openCourses.delete(course);
            else state.openCourses.add(course);
            renderClasses();
        });
    });

    els.classList.querySelectorAll('[data-select-class]').forEach((button) => {
        button.addEventListener('click', () => selectScope(button.dataset.selectClass || '', ''));
    });

    els.classList.querySelectorAll('[data-select-section]').forEach((button) => {
        button.addEventListener('click', () => selectScope(button.dataset.selectSection || '', button.dataset.section || ''));
    });
}

async function selectScope(course, section) {
    if (!course) return;
    state.selectedCourse = course;
    state.selectedSection = section;
    state.selectedStudentId = '';
    state.students = [];
    state.expandedStudentIds.clear();
    if (els.studentSearch) els.studentSearch.value = '';
    state.openCourses.add(course);
    updateMobileView();
    renderClasses();
    renderRosterHeader();
    renderLoadingStudents();
    await loadStudents();
}

function renderRosterHeader() {
    const scope = [state.selectedCourse, state.selectedSection].filter(Boolean).join(' - ');
    if (els.rosterKicker) els.rosterKicker.textContent = state.selectedSection ? 'Section Selected' : state.selectedCourse ? 'Class Selected' : 'Select Class';
    if (els.rosterTitle) els.rosterTitle.textContent = scope || 'Students';
    if (els.rosterCount) els.rosterCount.textContent = String(state.students.length || 0);
}

function renderLoadingStudents() {
    if (!els.studentList) return;
    els.studentList.innerHTML = '<div class="bs-loading"><i class="ph ph-circle-notch"></i><p>Loading students...</p></div>';
}

async function loadStudents() {
    if (!state.selectedCourse) return;
    state.loadingStudents = true;
    try {
        const params = new URLSearchParams({ course: state.selectedCourse });
        if (state.selectedSection) params.set('section', state.selectedSection);
        const payload = await apiClient.get(`/classwise/students?${params.toString()}`);
        state.students = payload.data || payload.students || [];
        state.loadingStudents = false;
        renderRosterHeader();
        renderStudents();
        renderEmptyProfile();
    } catch (error) {
        state.students = [];
        state.loadingStudents = false;
        renderRosterHeader();
        if (els.studentList) {
            els.studentList.innerHTML = `<div class="bs-empty"><i class="ph ph-warning-circle"></i><h3>Unable to load students</h3><p>${escapeHtml(error.message || 'Try again.')}</p></div>`;
        }
    }
    updateMobileView();
}

function renderStudents() {
    if (!els.studentList) return;
    if (!state.selectedCourse) {
        els.studentList.innerHTML = '<div class="bs-empty"><i class="ph ph-student"></i><h3>Select a class or section</h3><p>Tap a class to list all students, or expand it and choose a section.</p><button type="button" class="b3-button" data-b3-focus="bs-class-search">Find a class or section</button></div>';
        return;
    }
    if (state.loadingStudents) {
        renderLoadingStudents();
        return;
    }

    const query = getStudentQuery();
    const rows = state.students.filter((student) => {
        const haystack = [
            getStudentId(student),
            student.Stud_Name,
            student.Father_Name,
            student.Mother_Name,
            student.MobileNumber,
            student.Mobile,
            student.AdmnNo,
            student.Section,
        ].map(filterText).join(' ');
        return haystack.includes(query);
    });

    if (!rows.length) {
        els.studentList.innerHTML = '<div class="bs-empty"><i class="ph ph-user-circle-minus"></i><h3>No students found</h3><p>Try another search or choose a different section.</p></div>';
        return;
    }

    els.studentList.innerHTML = rows.map((student, index) => {
        const id = getStudentId(student);
        const name = student.Stud_Name || 'Unnamed Student';
        const phone = getPhone(student);
        const tel = sanitizePhone(phone);
        const isSelected = String(state.selectedStudentId) === String(id);
        const isExpanded = state.expandedStudentIds.has(String(id));
        const genderClass = getGenderClass(student);
        const rowTone = index % 2 === 0 ? 'is-row-even' : 'is-row-odd';
        return `
            <article class="bs-student-card ${rowTone} ${genderClass} ${isSelected ? 'is-active' : ''} ${isExpanded ? 'is-expanded' : ''}">
                <div class="bs-student-row">
                    <button class="bs-student-main" type="button" data-student-id="${escapeHtml(id)}" aria-expanded="${isExpanded ? 'true' : 'false'}">
                        <span class="bs-avatar">${avatarImage(id, name)}</span>
                        <span>
                            <span class="bs-student-name">${escapeHtml(name)}</span>
                            <span class="bs-student-meta">ID ${escapeHtml(id)}${student.Section ? ` | Section ${escapeHtml(student.Section)}` : ''}</span>
                            <span class="bs-student-phone">${phone ? escapeHtml(phone) : 'No mobile number'}</span>
                        </span>
                        <span class="bs-student-id">${escapeHtml(id)}</span>
                        <span class="bs-student-chevron"><i class="ph ph-caret-${isExpanded ? 'up' : 'down'}"></i></span>
                    </button>
                    <a class="bs-student-call ${tel ? '' : 'is-disabled'}" href="${tel ? `tel:${escapeHtml(tel)}` : '#'}" aria-label="${tel ? `Call ${escapeHtml(name)}` : 'No phone number'}">
                        <i class="ph ph-phone-call"></i>
                    </a>
                </div>
                ${isExpanded ? renderStudentInlineDetails(student) : ''}
            </article>
        `;
    }).join('');

    els.studentList.querySelectorAll('[data-student-id]').forEach((button) => {
        button.addEventListener('click', () => selectStudent(button.dataset.studentId || ''));
    });
}

async function selectStudent(studId) {
    const student = state.students.find((row) => String(getStudentId(row)) === String(studId));
    if (!student) return;
    const key = String(studId);
    if (state.expandedStudentIds.has(key)) {
        state.expandedStudentIds.delete(key);
    } else {
        state.expandedStudentIds.add(key);
    }
    state.selectedStudentId = studId;
    updateMobileView();
    renderStudents();
    if (isMobileViewport()) return;
    renderProfile(student, null, true);

    try {
        const profile = await getProfile(studId);
        renderProfile(student, profile, false);
    } catch (error) {
        showToast(error.message || 'Could not load full student details.', 'warning');
        renderProfile(student, null, false);
    }
}

async function getProfile(studId) {
    if (state.profileCache.has(String(studId))) return state.profileCache.get(String(studId));
    const yearParam = state.academicYear ? `?academic_year=${encodeURIComponent(state.academicYear)}` : '';
    const payload = await apiClient.get(`/studentDetailedView/profile/${encodeURIComponent(studId)}${yearParam}`);
    state.profileCache.set(String(studId), payload);
    return payload;
}

function renderEmptyProfile() {
    if (!els.profile) return;
    state.selectedStudentId = '';
    updateMobileView();
    els.profile.innerHTML = '<div class="bs-empty bs-profile-empty"><i class="ph ph-address-book-tabs"></i><h3>Student record</h3><p>Tap a student to view ID, name, phone call action, and family details.</p></div>';
}

function resetToClasses() {
    state.selectedCourse = '';
    state.selectedSection = '';
    state.selectedStudentId = '';
    state.students = [];
    state.expandedStudentIds.clear();
    state.loadingStudents = false;
    if (els.studentSearch) els.studentSearch.value = '';
    updateMobileView();
    renderClasses();
    renderRosterHeader();
    renderStudents();
    renderEmptyProfile();
}

function updateMobileView() {
    if (!els.shell) return;
    els.shell.classList.toggle('is-scope-selected', Boolean(state.selectedCourse));
    els.shell.classList.toggle('is-student-selected', Boolean(state.selectedStudentId));
}

function renderProfile(student, profile, loading = false) {
    if (!els.profile) return;
    const personal = profile?.personal || {};
    const merged = { ...student, ...personal };
    const id = getStudentId(merged);
    const name = merged.Stud_Name || student.Stud_Name || 'Unnamed Student';
    const phone = getPhone(merged);
    const tel = sanitizePhone(phone);
    const details = [
        ['Student ID', id],
        ['Name', name],
        ['Class', merged.Course || state.selectedCourse],
        ['Section', merged.Section || state.selectedSection || 'All'],
        ['Mobile', phone || 'Not provided'],
        ['Admission No', merged.AdmnNo],
    ];
    const more = [
        ['Father Name', merged.Father_Name],
        ['Mother Name', merged.Mother_Name],
        ['Gender', merged.Sex || merged.Gender],
        ['Date of Birth', formatValue(merged.DOB || merged.DateOfBirth)],
        ['Category', merged.Category],
        ['Blood Group', merged.Blood_Group],
        ['PEN', merged.PEN],
        ['APAAR', merged.APAAR_Number],
        ['Aadhaar', merged.Student_Aadhar_Number],
        ['Address', merged.Address || buildAddress(merged)],
    ];

    els.profile.innerHTML = `
        <div class="bs-profile-card">
            <article class="bs-profile-hero">
                <div class="bs-profile-top">
                    <span class="bs-avatar">${avatarImage(id, name)}</span>
                    <div class="bs-profile-title">
                        <h2>${escapeHtml(name)}</h2>
                        <p>ID ${escapeHtml(id)}${loading ? ' | Loading details...' : ''}</p>
                    </div>
                </div>
                <div class="bs-actions">
                    <a class="bs-call ${tel ? '' : 'is-disabled'}" href="${tel ? `tel:${escapeHtml(tel)}` : '#'}">
                        <i class="ph ph-phone-call"></i><span>${tel ? 'Call Student' : 'No Phone'}</span>
                    </a>
                    <a class="bs-profile-link" href="StudentDetailedView.html?stud_id=${encodeURIComponent(id)}">
                        <i class="ph ph-identification-card"></i><span>Full Profile</span>
                    </a>
                </div>
                <div class="bs-detail-grid">
                    ${details.map(([label, value]) => detailCell(label, value)).join('')}
                </div>
                <details class="bs-more" ${loading ? '' : 'open'}>
                    <summary>More Details</summary>
                    <div class="bs-detail-grid">
                        ${more.map(([label, value]) => detailCell(label, value)).join('')}
                    </div>
                </details>
            </article>
        </div>
    `;
}

function renderStudentInlineDetails(student = {}) {
    const id = getStudentId(student);
    const phone = getPhone(student);
    const tel = sanitizePhone(phone);
    const rows = [
        ['Father', student.Father_Name],
        ['Mother', student.Mother_Name],
        ['Admission No', student.AdmnNo],
        ['Mobile', phone || 'Not provided'],
    ];
    return `
        <div class="bs-student-extra">
            <div class="bs-student-extra-grid">
                ${rows.map(([label, value]) => detailCell(label, value)).join('')}
            </div>
            <div class="bs-student-extra-actions">
                <a class="bs-call ${tel ? '' : 'is-disabled'}" href="${tel ? `tel:${escapeHtml(tel)}` : '#'}">
                    <i class="ph ph-phone-call"></i><span>${tel ? 'Call' : 'No Phone'}</span>
                </a>
                <a class="bs-profile-link" href="StudentDetailedView.html?stud_id=${encodeURIComponent(id)}">
                    <i class="ph ph-identification-card"></i><span>Full Profile</span>
                </a>
            </div>
        </div>
    `;
}

function detailCell(label, value) {
    return `<div class="bs-detail"><span>${escapeHtml(label)}</span><strong>${escapeHtml(formatValue(value))}</strong></div>`;
}

function getStudentId(student = {}) {
    return student.Stud_ID || student.stud_id || student.StudentID || '';
}

function getPhone(student = {}) {
    return student.MobileNumber || student.Mobile || student.mobile || student.Mobile_No || student.Phone || student.Father_Mobile || '';
}

function getGenderClass(student = {}) {
    const value = String(student.Sex || student.Gender || student.gender || student.Student_Gender || '').trim().toLowerCase();
    if (!value) return 'gender-unknown';
    if (['m', 'male', 'boy', 'boys'].includes(value) || value.startsWith('male')) return 'gender-boy';
    if (['f', 'female', 'girl', 'girls'].includes(value) || value.startsWith('female')) return 'gender-girl';
    return 'gender-unknown';
}

function sanitizePhone(value) {
    const phone = String(value || '').replace(/[^\d+]/g, '');
    return phone.length >= 6 ? phone : '';
}

function isMobileViewport() {
    return window.matchMedia?.('(max-width: 760px)').matches || window.innerWidth <= 760;
}

function buildAddress(student = {}) {
    return [student.Res_Door_no, student.Res_Street, student.Res_City, student.Res_State].filter(Boolean).join(', ');
}

function avatarImage(studId, name) {
    if (!studId) return escapeHtml(initials(name));
    const src = `${API_BASE}/studentDetailedView/photo/${encodeURIComponent(studId)}?ts=${Date.now()}`;
    return `<img src="${src}" alt="" onerror="this.onerror=null;this.src='${PHOTO_FALLBACK}'">`;
}

function initials(value = 'ST') {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'ST';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

function formatValue(value) {
    if (value === null || value === undefined || value === '') return 'Not provided';
    return String(value);
}

function handleError(error) {
    console.error(error);
    showToast(error.message || 'Unable to load Browser Students.', 'error');
    renderClassMessage('Unable to load classes.');
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
