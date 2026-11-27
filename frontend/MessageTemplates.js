import { apiClient, showToast } from './common/common.js';

const PLACEHOLDERS = [
    ['{{name}}', 'Student full name'],
    ['{{parent_name}}', 'Parent name'],
    ['{{course}}', 'Class or course'],
    ['{{section}}', 'Section'],
    ['{{mobile}}', 'Mobile number'],
    ['{{email}}', 'Email address'],
    ['{{academic_year}}', 'Academic year'],
    ['{{fee_due_amount}}', 'Outstanding fee amount'],
    ['{{due_date}}', 'Payment due date'],
    ['{{attendance_percentage}}', 'Attendance percentage'],
    ['{{exam_name}}', 'Exam name'],
    ['{{report_link}}', 'Portal or download link'],
    ['{{school_name}}', 'Institute name'],
    ['{{issue_date}}', 'Issue date'],
];

const PREVIEW_DATA = {
    '{{name}}': 'Aarav Kumar',
    '{{parent_name}}': 'Lakshmi Kumar',
    '{{course}}': 'Class X',
    '{{section}}': 'A',
    '{{mobile}}': '+91 9876543210',
    '{{email}}': 'parent@example.com',
    '{{academic_year}}': '2025-2026',
    '{{fee_due_amount}}': 'Rs. 12,500',
    '{{due_date}}': '15 April 2026',
    '{{attendance_percentage}}': '94%',
    '{{exam_name}}': 'Term II',
    '{{report_link}}': 'https://portal.school/reports/aarav',
    '{{school_name}}': 'AI Institute Management Software',
    '{{issue_date}}': new Date().toLocaleDateString('en-GB'),
};

const el = {
    list: document.getElementById('message-template-list'),
    form: document.getElementById('message-template-form'),
    newBtn: document.getElementById('message-new-btn'),
    refreshBtn: document.getElementById('message-refresh-btn'),
    resetBtn: document.getElementById('message-reset-btn'),
    deleteBtn: document.getElementById('message-delete-btn'),
    status: document.getElementById('message-status'),
    placeholderChips: document.getElementById('message-placeholder-chips'),
    templateName: document.getElementById('message-template-name'),
    channelType: document.getElementById('message-channel-type'),
    subjectLine: document.getElementById('message-subject-line'),
    bodyText: document.getElementById('message-body-text'),
    placeholdersText: document.getElementById('message-placeholders-text'),
    notes: document.getElementById('message-notes'),
    isActive: document.getElementById('message-is-active'),
    previewMeta: document.getElementById('message-preview-template-meta'),
    previewSubject: document.getElementById('message-preview-subject'),
    previewBody: document.getElementById('message-preview-body'),
    previewSummary: document.getElementById('message-preview-summary'),
};

let templates = [];
let currentTemplateId = null;

function escapeHtml(value = '') {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function replacePlaceholders(text = '') {
    let output = text;
    Object.entries(PREVIEW_DATA).forEach(([token, sample]) => {
        output = output.split(token).join(sample);
    });
    return output;
}

function insertAtCursor(textarea, token) {
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.value = `${textarea.value.slice(0, start)}${token}${textarea.value.slice(end)}`;
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + token.length;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function renderPlaceholderChips() {
    el.placeholderChips.innerHTML = PLACEHOLDERS.map(([token, note]) => `
        <button type="button" class="placeholder-chip" data-token="${token}">
            ${token}
            <small>${note}</small>
        </button>
    `).join('');

    el.placeholderChips.querySelectorAll('[data-token]').forEach((button) => {
        button.addEventListener('click', () => insertAtCursor(el.bodyText, button.dataset.token || ''));
    });
}

function renderList() {
    if (!templates.length) {
        el.list.innerHTML = '<div class="template-item"><h4>No message templates yet</h4><p>Create your first communication template for SMS, WhatsApp, or email workflows.</p></div>';
        return;
    }

    el.list.innerHTML = templates.map((template) => `
        <button type="button" class="template-item ${template.id === currentTemplateId ? 'active' : ''}" data-id="${template.id}">
            <h4>${escapeHtml(template.template_name || 'Untitled Template')}</h4>
            <p>${escapeHtml(template.subject_line || 'No subject yet')}</p>
            <div class="meta-line">
                <span class="mini-chip"><i class="ph ph-broadcast"></i> ${escapeHtml(template.channel_type || 'multichannel')}</span>
                <span class="mini-chip"><i class="ph ph-${template.is_active ? 'check-circle' : 'pause-circle'}"></i> ${template.is_active ? 'Active' : 'Inactive'}</span>
            </div>
        </button>
    `).join('');

    el.list.querySelectorAll('[data-id]').forEach((button) => {
        button.addEventListener('click', () => {
            const template = templates.find((item) => item.id === Number(button.dataset.id));
            if (template) applyTemplate(template);
        });
    });
}

function applyTemplate(template = null) {
    currentTemplateId = template?.id ?? null;
    el.templateName.value = template?.template_name || '';
    el.channelType.value = template?.channel_type || 'multichannel';
    el.subjectLine.value = template?.subject_line || '';
    el.bodyText.value = template?.body_text || '';
    el.placeholdersText.value = template?.placeholders_text || PLACEHOLDERS.map(([token, note]) => `${token} - ${note}`).join('\n');
    el.notes.value = template?.notes || '';
    el.isActive.checked = template ? !!template.is_active : true;
    el.status.textContent = template?.updated_at ? `Editing template last updated on ${String(template.updated_at).replace('T', ' ').slice(0, 19)}` : 'Creating a fresh template.';
    renderList();
    syncPreview();
}

function syncPreview() {
    const name = el.templateName.value.trim() || 'Untitled Message Template';
    const channel = el.channelType.value || 'multichannel';
    el.previewMeta.textContent = `${name} | ${channel} | ${el.isActive.checked ? 'Active' : 'Inactive'}`;
    el.previewSubject.textContent = replacePlaceholders(el.subjectLine.value.trim()) || 'Message subject preview';
    el.previewBody.textContent = replacePlaceholders(el.bodyText.value.trim()) || 'Message body preview will appear here.';
    el.previewSummary.textContent = `Preview for ${channel}: ${replacePlaceholders(el.bodyText.value.trim() || 'Once you write the message, its rendered version will appear here.')}`;
}

async function loadTemplates() {
    const result = await apiClient.get('/admin/templates/messages');
    templates = result.data || [];
    if (currentTemplateId) {
        const current = templates.find((item) => item.id === currentTemplateId);
        if (current) {
            applyTemplate(current);
            return;
        }
    }
    renderList();
    applyTemplate(templates[0] || null);
}

async function saveTemplate(event) {
    event.preventDefault();
    const payload = {
        template_name: el.templateName.value.trim(),
        channel_type: el.channelType.value,
        subject_line: el.subjectLine.value.trim(),
        body_text: el.bodyText.value,
        placeholders_text: el.placeholdersText.value.trim(),
        notes: el.notes.value.trim(),
        is_active: el.isActive.checked,
    };

    if (!payload.template_name) {
        showToast('Template name is required.', 'error');
        el.templateName.focus();
        return;
    }

    const result = currentTemplateId
        ? await apiClient.put(`/admin/templates/messages/${currentTemplateId}`, payload)
        : await apiClient.post('/admin/templates/messages', payload);

    showToast(result.message || 'Message template saved.', 'success');
    await loadTemplates();
    if (result.data) applyTemplate(result.data);
}

async function deleteTemplate() {
    if (!currentTemplateId) {
        showToast('Select a template first.', 'error');
        return;
    }
    if (!window.confirm('Delete this message template?')) return;
    const result = await apiClient.delete(`/admin/templates/messages/${currentTemplateId}`);
    showToast(result.message || 'Message template deleted.', 'success');
    currentTemplateId = null;
    await loadTemplates();
}

document.addEventListener('DOMContentLoaded', async () => {
    renderPlaceholderChips();
    [el.templateName, el.channelType, el.subjectLine, el.bodyText, el.placeholdersText, el.notes, el.isActive].forEach((node) => {
        node?.addEventListener('input', syncPreview);
        node?.addEventListener('change', syncPreview);
    });
    el.form?.addEventListener('submit', saveTemplate);
    el.newBtn?.addEventListener('click', () => applyTemplate(null));
    el.refreshBtn?.addEventListener('click', loadTemplates);
    el.resetBtn?.addEventListener('click', () => applyTemplate(null));
    el.deleteBtn?.addEventListener('click', deleteTemplate);
    await loadTemplates();
});
