import { apiClient, showToast } from './common/common.js';

const el = {
    form: document.getElementById('sms-settings-form'),
    providerName: document.getElementById('sms-provider-name'),
    apiBaseUrl: document.getElementById('sms-api-base-url'),
    senderId: document.getElementById('sms-sender-id'),
    routeName: document.getElementById('sms-route-name'),
    username: document.getElementById('sms-username'),
    entityId: document.getElementById('sms-entity-id'),
    apiKey: document.getElementById('sms-api-key'),
    templateBaseUrl: document.getElementById('sms-template-base-url'),
    supportsUnicode: document.getElementById('sms-supports-unicode'),
    supportsFlash: document.getElementById('sms-supports-flash'),
    supportsBulk: document.getElementById('sms-supports-bulk'),
    notes: document.getElementById('sms-notes'),
    refreshBtn: document.getElementById('sms-refresh-btn'),
    status: document.getElementById('sms-settings-status'),
    previewProvider: document.getElementById('sms-preview-provider'),
    previewUrl: document.getElementById('sms-preview-url'),
    previewSender: document.getElementById('sms-preview-sender'),
    previewCapabilities: document.getElementById('sms-preview-capabilities'),
};

function syncPreview() {
    const capabilities = [
        el.supportsUnicode.checked ? 'Unicode' : null,
        el.supportsFlash.checked ? 'Flash SMS' : null,
        el.supportsBulk.checked ? 'Bulk Send' : null,
    ].filter(Boolean);
    el.previewProvider.textContent = el.providerName.value.trim() || 'Provider not set';
    el.previewUrl.textContent = el.apiBaseUrl.value.trim() || 'API URL will appear here';
    el.previewSender.textContent = [el.senderId.value.trim(), el.routeName.value.trim(), el.entityId.value.trim()].filter(Boolean).join(' | ') || 'Sender id, route, and entity id will appear here';
    el.previewCapabilities.textContent = capabilities.length ? capabilities.join(', ') : 'Gateway capability summary will appear here';
}

function applyData(data = {}) {
    el.providerName.value = data.provider_name || '';
    el.apiBaseUrl.value = data.api_base_url || '';
    el.senderId.value = data.sender_id || '';
    el.routeName.value = data.route_name || '';
    el.username.value = data.username || '';
    el.entityId.value = data.entity_id || '';
    el.apiKey.value = data.api_key || '';
    el.templateBaseUrl.value = data.template_base_url || '';
    el.supportsUnicode.checked = !!data.supports_unicode;
    el.supportsFlash.checked = !!data.supports_flash;
    el.supportsBulk.checked = !!data.supports_bulk;
    el.notes.value = data.notes || '';
    el.status.textContent = data.updated_at ? `Last updated: ${String(data.updated_at).replace('T', ' ').slice(0, 19)}` : '';
    syncPreview();
}

async function loadSettings() {
    const result = await apiClient.get('/admin/integrations/sms');
    applyData(result.data || {});
}

async function saveSettings(event) {
    event.preventDefault();
    const result = await apiClient.post('/admin/integrations/sms', {
        provider_name: el.providerName.value.trim(),
        api_base_url: el.apiBaseUrl.value.trim(),
        sender_id: el.senderId.value.trim(),
        route_name: el.routeName.value.trim(),
        username: el.username.value.trim(),
        api_key: el.apiKey.value.trim(),
        entity_id: el.entityId.value.trim(),
        template_base_url: el.templateBaseUrl.value.trim(),
        supports_unicode: el.supportsUnicode.checked,
        supports_flash: el.supportsFlash.checked,
        supports_bulk: el.supportsBulk.checked,
        notes: el.notes.value.trim(),
    });
    showToast(result.message || 'SMS settings saved.', 'success');
    applyData(result.data || {});
}

document.addEventListener('DOMContentLoaded', async () => {
    Object.values(el).forEach((node) => {
        if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
            node.addEventListener('input', syncPreview);
            node.addEventListener('change', syncPreview);
        }
    });
    el.form?.addEventListener('submit', saveSettings);
    el.refreshBtn?.addEventListener('click', loadSettings);
    await loadSettings();
});
