import { API_BASE, apiClient, getSchoolProfileCached, showToast } from './common/common.js';

const PHOTO_FALLBACK = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy5vcmcvMjAwMC9zdmciIHdpZHRoPSI5NiIgaGVpZ2h0PSI5NiIgdmlld0JveD0iMCAwIDk2IDk2IiBmaWxsPSJub25lIj48cmVjdCB3aWR0aD0iOTYiIGhlaWdodD0iOTYiIHJ4PSI0OCIgc3RvcD0iIzEyOGM3ZSIgZmlsbD0iIzEyOGM3ZSIvPjxjaXJjbGUgY3g9IjQ4IiBjeT0iMzYiIHI9IjE2IiBmaWxsPSIjZGNmOGM2Ii8+PHBhdGggZD0iTTIwIDc2YzMuOC0xNy4yIDE1LjItMjYgMjgtMjZzMjQuMiA4LjggMjggMjYiIGZpbGw9IiNkY2Y4YzYiLz48L3N2Zz4=';

const state = {
    step: 'classes',
    mode: 'report',
    academicYear: '',
    courses: [],
    sectionsMap: {},
    selectedCourse: '',
    selectedSection: '',
    students: [],
    selectedStudent: null,
    summary: null,
    loading: false,
};

const els = {};

document.addEventListener('DOMContentLoaded', () => {
    cacheElements();
    bindEvents();
    init().catch((error) => {
        console.error(error);
        showToast(error.message || 'Failed to load WhatsApp Fee Desk.', 'error');
        renderListMessage('Unable to load fee desk data.');
    });
});

function cacheElements() {
    els.schoolName = document.getElementById('wfd-school-name');
    els.yearChip = document.getElementById('wfd-year-chip');
    els.backStep = document.getElementById('wfd-back-step');
    els.search = document.getElementById('wfd-search');
    els.listTitle = document.getElementById('wfd-list-title');
    els.list = document.getElementById('wfd-list');
    els.chatBody = document.getElementById('wfd-chat-body');
    els.activeAvatar = document.getElementById('wfd-active-avatar');
    els.activeKicker = document.getElementById('wfd-active-kicker');
    els.activeTitle = document.getElementById('wfd-active-title');
    els.activeSubtitle = document.getElementById('wfd-active-subtitle');
    els.refresh = document.getElementById('wfd-refresh');
    els.stepButtons = Array.from(document.querySelectorAll('[data-step-jump]'));
    els.modeButtons = Array.from(document.querySelectorAll('[data-mode]'));
}

function bindEvents() {
    els.search?.addEventListener('input', renderCurrentStep);
    els.backStep?.addEventListener('click', goBack);
    els.refresh?.addEventListener('click', refreshCurrent);

    els.stepButtons.forEach((button) => {
        button.addEventListener('click', () => jumpStep(button.dataset.stepJump));
    });

    els.modeButtons.forEach((button) => {
        button.addEventListener('click', () => {
            state.mode = button.dataset.mode || 'report';
            renderModeButtons();
            renderStudentWorkspace();
        });
    });
}

async function init() {
    renderListMessage('Loading classes...');
    const [filters, currentYear, profile] = await Promise.all([
        apiClient.get('/studentDetailedView/filters').catch(() => apiClient.get('/frmFeesReport/filters/initial')),
        apiClient.get('/admin/currentAcademicYear').catch(() => ({ data: {} })),
        getSchoolProfileCached().catch(() => ({})),
    ]);

    const courses = filters.courses || filters.classes || [];
    const sections = filters.sections || filters.sectionsByClass || {};

    state.courses = unique(courses);
    state.sectionsMap = normalizeSectionsMap(sections);
    state.academicYear = currentYear?.data?.AcademicYear || '';

    const schoolName = profile.school_name || profile.SchoolName || profile.name || 'Institute ERP';
    if (els.schoolName) els.schoolName.textContent = schoolName;
    if (els.yearChip) els.yearChip.textContent = `AY ${state.academicYear || '---'}`;

    setStep('classes');
}

function setStep(step) {
    state.step = step;
    if (els.search) {
        els.search.value = '';
        els.search.placeholder = step === 'classes' ? 'Search classes' : step === 'sections' ? 'Search sections' : 'Search students';
    }
    renderCurrentStep();
    renderHeader();
}

function jumpStep(step) {
    if (step === 'classes') {
        setStep('classes');
        return;
    }
    if (step === 'sections' && state.selectedCourse) {
        setStep('sections');
        return;
    }
    if (step === 'students' && state.selectedCourse && state.selectedSection) {
        loadStudents().catch(handleLoadError);
        return;
    }
    showToast('Complete the previous selection first.', 'warning');
}

function goBack() {
    if (state.step === 'students') {
        state.selectedStudent = null;
        state.summary = null;
        setStep('sections');
        return;
    }
    if (state.step === 'sections') {
        state.selectedSection = '';
        state.students = [];
        setStep('classes');
    }
}

async function refreshCurrent() {
    if (state.step === 'students' && state.selectedCourse && state.selectedSection) {
        await loadStudents(true).catch(handleLoadError);
        if (state.selectedStudent) {
            await loadStudentSummary(state.selectedStudent).catch(handleLoadError);
        }
        return;
    }
    await init().catch(handleLoadError);
}

function renderCurrentStep() {
    renderStepButtons();
    if (state.step === 'classes') renderClasses();
    if (state.step === 'sections') renderSections();
    if (state.step === 'students') renderStudents();
}

function renderStepButtons() {
    els.stepButtons.forEach((button) => {
        const step = button.dataset.stepJump;
        button.classList.toggle('active', step === state.step);
        button.disabled = (step === 'sections' && !state.selectedCourse) || (step === 'students' && !state.selectedSection);
    });
}

function renderModeButtons() {
    els.modeButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.mode === state.mode);
    });
}

function renderHeader() {
    if (els.listTitle) {
        els.listTitle.textContent = state.step === 'classes' ? 'Classes' : state.step === 'sections' ? 'Sections' : 'Students';
    }

    if (!state.selectedStudent) {
        const title = [state.selectedCourse, state.selectedSection].filter(Boolean).join(' - ') || 'Fee Reports and Fee Payment';
        const subtitle = state.selectedCourse
            ? 'Continue the WhatsApp-style flow to select a student.'
            : 'Choose class, section, and student to check fee transactions.';
        setActiveHeader('Selection', title, subtitle, initials(title));
        renderEmpty();
    }
}

function renderClasses() {
    const rows = filterRows(state.courses);
    if (!rows.length) {
        renderListMessage('No classes found.');
        return;
    }
    els.list.innerHTML = rows.map((course) => listItem({
        id: course,
        title: course,
        subtitle: `${(state.sectionsMap[course] || []).length} section(s)`,
        meta: course === state.selectedCourse ? 'Selected' : '',
        avatar: initials(course),
        active: course === state.selectedCourse,
    })).join('');

    bindListClicks((course) => {
        state.selectedCourse = course;
        state.selectedSection = '';
        state.students = [];
        state.selectedStudent = null;
        state.summary = null;
        setStep('sections');
    });
}

function renderSections() {
    const sections = state.sectionsMap[state.selectedCourse] || [];
    const rows = filterRows(sections);
    if (!rows.length) {
        renderListMessage('No sections found for this class.');
        return;
    }
    els.list.innerHTML = rows.map((section) => listItem({
        id: section,
        title: `Section ${section}`,
        subtitle: state.selectedCourse,
        meta: section === state.selectedSection ? 'Selected' : '',
        avatar: section.slice(0, 2).toUpperCase(),
        active: section === state.selectedSection,
    })).join('');

    bindListClicks((section) => {
        state.selectedSection = section;
        state.selectedStudent = null;
        state.summary = null;
        loadStudents().catch(handleLoadError);
    });
}

async function loadStudents(force = false) {
    if (!state.selectedCourse || !state.selectedSection) return;
    if (state.students.length && !force) {
        setStep('students');
        return;
    }

    state.loading = true;
    state.step = 'students';
    renderStepButtons();
    renderListMessage('Loading students...');
    renderHeader();

    const params = new URLSearchParams({
        course: state.selectedCourse,
        section: state.selectedSection,
    });
    const payload = await apiClient.get(`/feepayment/students?${params.toString()}`)
        .catch(() => apiClient.get(`/studentDetailedView/students?${params.toString()}`));

    state.students = payload.students || payload.data || [];
    state.loading = false;
    setStep('students');
}

function renderStudents() {
    const term = getSearchTerm();
    const rows = state.students.filter((student) => {
        const text = [
            student.Stud_ID,
            student.stud_id,
            student.Stud_Name,
            student.name,
            student.AdmnNo,
            student.Father_Name,
            student.MobileNumber,
        ].join(' ').toLowerCase();
        return !term || text.includes(term);
    });

    if (!rows.length) {
        renderListMessage('No students found.');
        return;
    }

    els.list.innerHTML = rows.map((student) => {
        const id = getStudentId(student);
        const name = getStudentName(student);
        return listItem({
            id,
            title: name,
            subtitle: [student.Father_Name, student.AdmnNo || id].filter(Boolean).join(' | '),
            meta: student.MobileNumber || '',
            avatarImg: getPhotoUrl(id),
            active: getStudentId(state.selectedStudent) === id,
        });
    }).join('');

    bindListClicks((studId) => {
        const student = state.students.find((row) => getStudentId(row) === studId);
        if (!student) return;
        state.selectedStudent = student;
        loadStudentSummary(student).catch(handleLoadError);
    });
}

async function loadStudentSummary(student) {
    const studId = getStudentId(student);
    if (!studId) return;

    setActiveHeader(
        [state.selectedCourse, state.selectedSection].filter(Boolean).join(' - '),
        getStudentName(student),
        `Student ID ${studId}`,
        '',
        getPhotoUrl(studId),
    );
    renderChatLoading('Loading fee transactions...');

    const params = new URLSearchParams({
        stud_id: studId,
        academic_year: state.academicYear,
    });
    state.summary = await apiClient.get(`/feepayment/summary?${params.toString()}`);
    renderStudentWorkspace();
}

function renderStudentWorkspace() {
    renderModeButtons();
    if (!state.selectedStudent) {
        renderHeader();
        return;
    }
    if (!state.summary) {
        renderChatLoading('Loading fee transactions...');
        return;
    }

    const student = state.summary.student || state.selectedStudent;
    const feeData = state.summary.fee_data || [];
    const transactions = state.summary.transaction_history || [];
    const totals = feeData.reduce((acc, row) => {
        acc.total += Number(row.TotalFee || 0);
        acc.paid += Number(row.Paid || 0);
        acc.concession += Number(row.Concession || 0);
        acc.balance += Number(row.Balance || 0);
        return acc;
    }, { total: 0, paid: 0, concession: 0, balance: 0 });

    const paymentCopy = totals.balance > 0
        ? `Balance due is ${money(totals.balance)}. Existing Fee Payment can collect against this ledger.`
        : 'No balance due is showing for this academic year.';

    const ledgerRows = feeData.map((row) => `
        <div class="wfd-ledger-row ${Number(row.Balance || 0) > 0 ? 'is-due' : ''}">
            <strong>${escapeHtml(row.FeeType || 'Fee')}</strong>
            <span><span class="wfd-mini-label">Total</span>${money(row.TotalFee)}</span>
            <span><span class="wfd-mini-label">Paid</span>${money(row.Paid)}</span>
            <span><span class="wfd-mini-label">Concession</span>${money(row.Concession)}</span>
            <strong><span class="wfd-mini-label">Balance</span>${money(row.Balance)}</strong>
        </div>
    `).join('') || '<div class="wfd-note">No fee heads found for this student.</div>';

    const transactionRows = transactions.map((row) => `
        <div class="wfd-transaction-row">
            <strong>#${escapeHtml(row.Fee_Reciept_No || row.ID || '---')}</strong>
            <span>${escapeHtml(row.Type || 'Fee')}</span>
            <span>${formatDate(row.On_Date)}</span>
            <strong>${money(row.Amount_Paid)}</strong>
            <span>${escapeHtml(row.Payment_Mode || row.PaidBy || '---')}</span>
        </div>
    `).join('') || '<div class="wfd-note">No payment transactions found.</div>';

    els.chatBody.innerHTML = `
        <div class="wfd-message-stack">
            <section class="wfd-bubble">
                <h3>${escapeHtml(getStudentName(student))}</h3>
                <p>${escapeHtml([student.course || student.Course, student.section || student.Section, state.academicYear].filter(Boolean).join(' | '))}</p>
                <div class="wfd-stats">
                    <div class="wfd-stat"><span>Total Fee</span><strong>${money(totals.total)}</strong></div>
                    <div class="wfd-stat"><span>Paid</span><strong class="wfd-ok">${money(totals.paid)}</strong></div>
                    <div class="wfd-stat"><span>Concession</span><strong>${money(totals.concession)}</strong></div>
                    <div class="wfd-stat"><span>Balance</span><strong class="${totals.balance > 0 ? 'wfd-danger' : 'wfd-ok'}">${money(totals.balance)}</strong></div>
                </div>
            </section>

            <section class="wfd-bubble out">
                <h4>${state.mode === 'payment' ? 'Fee Payment Check' : 'Fee Report Check'}</h4>
                <p>${state.mode === 'payment' ? paymentCopy : `Showing fee report ledger and ${transactions.length} transaction(s).`}</p>
            </section>

            <section class="wfd-bubble">
                <h4>Fee Ledger</h4>
                <div class="wfd-ledger">${ledgerRows}</div>
            </section>

            <section class="wfd-bubble">
                <h4>Fee Transactions</h4>
                <div class="wfd-transactions">${transactionRows}</div>
            </section>
        </div>
    `;
}

function listItem({ id, title, subtitle, meta, avatar, avatarImg, active }) {
    const safeId = escapeHtml(id);
    const avatarMarkup = avatarImg
        ? `<div class="wfd-avatar"><img src="${escapeHtml(avatarImg)}" alt="" onerror="this.src='${PHOTO_FALLBACK}'"></div>`
        : `<div class="wfd-avatar">${escapeHtml(avatar || initials(title))}</div>`;
    return `
        <button type="button" class="wfd-list-item ${active ? 'active' : ''}" data-id="${safeId}">
            ${avatarMarkup}
            <span class="wfd-item-copy">
                <strong>${escapeHtml(title)}</strong>
                <span>${escapeHtml(subtitle || '')}</span>
            </span>
            <span class="wfd-item-meta">${escapeHtml(meta || '')}</span>
        </button>
    `;
}

function bindListClicks(handler) {
    els.list.querySelectorAll('[data-id]').forEach((button) => {
        button.addEventListener('click', () => handler(button.dataset.id || ''));
    });
}

function renderListMessage(message) {
    if (els.list) els.list.innerHTML = `<div class="wfd-loading">${escapeHtml(message)}</div>`;
}

function renderEmpty() {
    if (!els.chatBody) return;
    els.chatBody.innerHTML = `
        <div class="wfd-empty">
            <i class="ph ph-chats-circle"></i>
            <h3>Start from ${state.step === 'classes' ? 'Classes' : state.step === 'sections' ? 'Sections' : 'Students'}</h3>
            <p>The fee desk will show sections, students with photos, and then fee transactions.</p>
        </div>
    `;
}

function renderChatLoading(message) {
    els.chatBody.innerHTML = `<div class="wfd-empty"><i class="ph ph-spinner-gap"></i><h3>${escapeHtml(message)}</h3></div>`;
}

function setActiveHeader(kicker, title, subtitle, avatarText, avatarImg = '') {
    if (els.activeKicker) els.activeKicker.textContent = kicker || 'Fee Desk';
    if (els.activeTitle) els.activeTitle.textContent = title || 'Fee Reports and Fee Payment';
    if (els.activeSubtitle) els.activeSubtitle.textContent = subtitle || '';
    if (!els.activeAvatar) return;
    if (avatarImg) {
        els.activeAvatar.innerHTML = `<img src="${escapeHtml(avatarImg)}" alt="" onerror="this.src='${PHOTO_FALLBACK}'">`;
    } else {
        els.activeAvatar.textContent = avatarText || 'FD';
    }
}

function handleLoadError(error) {
    console.error(error);
    showToast(error.message || 'Failed to load data.', 'error');
    renderListMessage(error.message || 'Failed to load data.');
}

function getSearchTerm() {
    return String(els.search?.value || '').trim().toLowerCase();
}

function filterRows(rows) {
    const term = getSearchTerm();
    return rows.filter((value) => !term || String(value).toLowerCase().includes(term));
}

function normalizeSectionsMap(sections) {
    const output = {};
    Object.entries(sections || {}).forEach(([course, values]) => {
        output[course] = unique(Array.isArray(values) ? values : []);
    });
    return output;
}

function unique(values) {
    return Array.from(new Set((values || []).map((value) => String(value || '').trim()).filter(Boolean)));
}

function initials(value = 'FD') {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'FD';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getStudentId(student) {
    return String(student?.stud_id || student?.Stud_ID || student?.id || '').trim();
}

function getStudentName(student = {}) {
    return student.name || student.Stud_Name || student.ST_Name || 'Student';
}

function getPhotoUrl(studId) {
    return studId ? `${API_BASE}/studentDetailedView/photo/${encodeURIComponent(studId)}?ts=${Date.now()}` : PHOTO_FALLBACK;
}

function money(value) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(Number(value || 0));
}

function formatDate(value) {
    if (!value) return '---';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('en-IN');
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
