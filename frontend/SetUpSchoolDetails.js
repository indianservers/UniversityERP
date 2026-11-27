import { apiClient, API_BASE, getSchoolProfileCached, parseResponsePayload, showToast } from './common/common.js';

const form = document.getElementById('school-profile-form');
const fileInput = document.getElementById('school-logo');
const clearInput = document.getElementById('school-logo-clear');
const statusEl = document.getElementById('school-profile-status');
const loginTickerInput = document.getElementById('login-ticker-text');
const loginNewsList = document.getElementById('login-news-list');
const addLoginNewsLineBtn = document.getElementById('add-login-news-line');
const showLoginNewsInput = document.getElementById('show-login-news');
const showParentLoginNewsInput = document.getElementById('show-parent-login-news');
const showParentDashboardNewsInput = document.getElementById('show-parent-dashboard-news');
const attendanceModeInput = document.getElementById('attendance-mode');
const institutionProfileInput = document.getElementById('institution-profile');
const collegeFields = document.querySelectorAll('[data-college-profile]');
const institutionFields = {
    'affiliated-university': 'affiliated_university',
    'institution-code': 'institution_code',
    'academic-calendar-type': 'academic_calendar_type',
};

function syncInstitutionFields() {
    const isCollege = institutionProfileInput.value !== 'school';
    collegeFields.forEach(group => {
        group.hidden = !isCollege;
        group.querySelector('input, select').disabled = !isCollege;
    });
}

const loginImageFields = [
    {
        inputId: 'login-header-image',
        previewId: 'login-header-image-preview',
        clearId: 'login-header-image-clear',
        formKey: 'clear_login_header_image',
        dataKey: 'login_header_image_base64',
    },
    {
        inputId: 'login-left-image',
        previewId: 'login-left-image-preview',
        clearId: 'login-left-image-clear',
        formKey: 'clear_login_left_image',
        dataKey: 'login_left_image_base64',
    },
    {
        inputId: 'login-footer-image',
        previewId: 'login-footer-image-preview',
        clearId: 'login-footer-image-clear',
        formKey: 'clear_login_footer_image',
        dataKey: 'login_footer_image_base64',
    },
];

const fieldIds = [
    'school-name',
    'school-sub-line',
    'school-address-1',
    'school-address-2',
    'school-address-3',
    'school-contact',
    'school-receipt-note',
    'school-sign-left',
    'school-sign-center',
    'school-sign-right',
];

function parseNewsLines(value) {
    return String(value || '')
        .split(/\r?\n|\|/)
        .map((line) => line.trim())
        .filter(Boolean);
}

function syncLoginNewsField() {
    if (!loginTickerInput || !loginNewsList) return;
    const lines = [...loginNewsList.querySelectorAll('.login-news-input')]
        .map((input) => input.value.trim())
        .filter(Boolean);
    loginTickerInput.value = lines.join('\n');
}

function addLoginNewsRow(value = '') {
    if (!loginNewsList) return;

    const row = document.createElement('div');
    row.className = 'login-news-row';

    const icon = document.createElement('i');
    icon.className = 'ph ph-megaphone';
    icon.setAttribute('aria-hidden', 'true');

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'login-news-input';
    input.placeholder = 'Enter login news line';
    input.value = value;
    input.addEventListener('input', syncLoginNewsField);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'icon-btn';
    removeBtn.title = 'Remove news line';
    removeBtn.setAttribute('aria-label', 'Remove news line');
    removeBtn.innerHTML = '<i class="ph ph-trash"></i>';
    removeBtn.addEventListener('click', () => {
        row.remove();
        if (!loginNewsList.querySelector('.login-news-row')) {
            addLoginNewsRow('');
        }
        syncLoginNewsField();
    });

    row.append(icon, input, removeBtn);
    loginNewsList.appendChild(row);
    syncLoginNewsField();
}

function renderLoginNewsEditor(value = '') {
    if (!loginNewsList) return;
    loginNewsList.innerHTML = '';
    const lines = parseNewsLines(value);
    (lines.length ? lines : ['']).forEach((line) => addLoginNewsRow(line));
    syncLoginNewsField();
}

function setCheckbox(id, value) {
    const input = document.getElementById(id);
    if (input) input.checked = Boolean(value);
}

function setImage(previewId, value) {
    const img = document.getElementById(previewId);
    if (!img) return;
    if (value) {
        img.src = value;
        img.classList.remove('hidden');
    } else {
        img.removeAttribute('src');
        img.classList.add('hidden');
    }
}

function syncPreview() {
    document.getElementById('preview-name').textContent = document.getElementById('school-name').value.trim() || 'Institute Name';
    const tagline = document.getElementById('school-sub-line').value.trim();
    document.getElementById('preview-subline').textContent = tagline;
    document.getElementById('preview-subline').hidden = !tagline;
    document.getElementById('preview-address-1').textContent = document.getElementById('school-address-1').value.trim();
    document.getElementById('preview-address-2').textContent = document.getElementById('school-address-2').value.trim();
    document.getElementById('preview-address-3').textContent = document.getElementById('school-address-3').value.trim();
    document.getElementById('preview-contact').textContent = document.getElementById('school-contact').value.trim();
    document.getElementById('preview-note').textContent = document.getElementById('school-receipt-note').value.trim() || 'Thank you note will appear here.';
    document.getElementById('preview-sign-left').textContent = document.getElementById('school-sign-left').value.trim() || 'Class Teacher';
    document.getElementById('preview-sign-center').textContent = document.getElementById('school-sign-center').value.trim() || 'Principal';
    document.getElementById('preview-sign-right').textContent = document.getElementById('school-sign-right').value.trim() || 'Parent / Guardian';
}

async function loadProfile() {
    const result = await apiClient.get('/admin/school-profile');
    const data = result.data || {};
    institutionProfileInput.value = data.institution_profile || 'school';
    institutionProfileInput.disabled = false;
    document.getElementById('college-academics-link').hidden = institutionProfileInput.value === 'school';
    Object.entries(institutionFields).forEach(([id, key]) => {
        document.getElementById(id).value = data[key] || '';
    });
    syncInstitutionFields();
    const loginImagesEditable = data.login_images_editable !== false;
    document.getElementById('login-screen-images-settings').hidden = !loginImagesEditable;
    document.getElementById('login-screen-images-settings').style.display = loginImagesEditable ? '' : 'none';
    document.getElementById('platform-login-images-note').hidden = loginImagesEditable;
    document.getElementById('platform-login-images-note').style.display = loginImagesEditable ? 'none' : '';
    loginImageFields.forEach(field => {
        document.getElementById(field.inputId).disabled = !loginImagesEditable;
        document.getElementById(field.clearId).disabled = !loginImagesEditable;
    });
    document.getElementById('school-name').value = data.school_name || '';
    document.getElementById('school-sub-line').value = data.sub_line || '';
    document.getElementById('school-address-1').value = data.address_line1 || '';
    document.getElementById('school-address-2').value = data.address_line2 || '';
    document.getElementById('school-address-3').value = data.address_line3 || '';
    document.getElementById('school-contact').value = data.contact_info || '';
    document.getElementById('school-receipt-note').value = data.receipt_note || '';
    renderLoginNewsEditor(data.login_ticker_text || '');
    setCheckbox('show-login-news', data.show_login_news !== false);
    setCheckbox('show-parent-login-news', data.show_parent_login_news !== false);
    setCheckbox('show-parent-dashboard-news', data.show_parent_dashboard_news === true);
    if (attendanceModeInput) {
        attendanceModeInput.value = data.attendance_mode === 'month_wise' ? 'month_wise' : 'period_wise';
    }
    document.getElementById('school-sign-left').value = data.signature_left || '';
    document.getElementById('school-sign-center').value = data.signature_center || '';
    document.getElementById('school-sign-right').value = data.signature_right || '';

    const logoSrc = data.logo_base64 ? `data:image/*;base64,${data.logo_base64}` : '';
    setImage('school-logo-preview', logoSrc);
    setImage('preview-logo', logoSrc);
    loginImageFields.forEach((field) => {
        setImage(field.previewId, data[field.dataKey] ? `data:image/*;base64,${data[field.dataKey]}` : '');
        const clearBox = document.getElementById(field.clearId);
        if (clearBox) clearBox.checked = false;
    });
    statusEl.textContent = data.updated_at ? `Last updated: ${String(data.updated_at).replace('T', ' ').slice(0, 19)}` : '';
    syncPreview();
}

async function saveProfile(event) {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton?.disabled) return;
    syncLoginNewsField();
    const formData = new FormData(form);
    formData.set('clear_logo', clearInput.checked ? 'true' : 'false');
    formData.set('show_login_news', showLoginNewsInput?.checked ? 'true' : 'false');
    formData.set('show_parent_login_news', showParentLoginNewsInput?.checked ? 'true' : 'false');
    formData.set('show_parent_dashboard_news', showParentDashboardNewsInput?.checked ? 'true' : 'false');
    loginImageFields.forEach((field) => {
        const clearBox = document.getElementById(field.clearId);
        formData.set(field.formKey, clearBox?.checked ? 'true' : 'false');
    });

    if (submitButton) submitButton.disabled = true;
    try {
        const response = await fetch(`${API_BASE}/admin/school-profile`, {
            method: 'POST',
            credentials: 'include',
            body: formData,
        });
        const result = await parseResponsePayload(response);
        if (!response.ok) throw new Error(result.detail || 'Failed to save institute details');
        await getSchoolProfileCached(true);
        showToast('Institute details saved.', 'success');
        fileInput.value = '';
        clearInput.checked = false;
        loginImageFields.forEach((field) => {
            const input = document.getElementById(field.inputId);
            if (input) input.value = '';
        });
        await loadProfile();
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Failed to save institute details', 'error');
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    fieldIds.forEach((id) => {
        document.getElementById(id)?.addEventListener('input', syncPreview);
    });

    fileInput?.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        const url = URL.createObjectURL(file);
        setImage('school-logo-preview', url);
        setImage('preview-logo', url);
        clearInput.checked = false;
    });

    clearInput?.addEventListener('change', () => {
        if (clearInput.checked) {
            setImage('school-logo-preview', '');
            setImage('preview-logo', '');
        }
    });

    loginImageFields.forEach((field) => {
        const input = document.getElementById(field.inputId);
        const clearBox = document.getElementById(field.clearId);
        input?.addEventListener('change', () => {
            const file = input.files?.[0];
            if (!file) return;
            setImage(field.previewId, URL.createObjectURL(file));
            if (clearBox) clearBox.checked = false;
        });
        clearBox?.addEventListener('change', () => {
            if (clearBox.checked) setImage(field.previewId, '');
        });
    });

    institutionProfileInput.addEventListener('change', syncInstitutionFields);
    form?.addEventListener('submit', saveProfile);
    addLoginNewsLineBtn?.addEventListener('click', () => {
        addLoginNewsRow('');
        loginNewsList?.querySelector('.login-news-row:last-child .login-news-input')?.focus();
    });
    await loadProfile();
});
