import { apiClient, getSchoolProfileCached, showToast } from './common/common.js';
import { attachWhatsAppOnboarding } from './whatsapp-onboarding.js';

const el = {
    form: document.getElementById('whatsapp-settings-form'),
    providerName: document.getElementById('wa-provider-name'),
    apiBaseUrl: document.getElementById('wa-api-base-url'),
    instanceId: document.getElementById('wa-instance-id'),
    businessAccountId: document.getElementById('wa-business-account-id'),
    senderPhone: document.getElementById('wa-sender-phone'),
    defaultCountryCode: document.getElementById('wa-default-country-code'),
    accessToken: document.getElementById('wa-access-token'),
    webhookUrl: document.getElementById('wa-webhook-url'),
    statusCallbackUrl: document.getElementById('wa-status-callback-url'),
    templateNamespace: document.getElementById('wa-template-namespace'),
    allowText: document.getElementById('wa-allow-text'),
    allowImage: document.getElementById('wa-allow-image'),
    allowPdf: document.getElementById('wa-allow-pdf'),
    mediaNotes: document.getElementById('wa-media-notes'),
    refreshBtn: document.getElementById('wa-refresh-btn'),
    status: document.getElementById('wa-settings-status'),
    previewProvider: document.getElementById('wa-preview-provider'),
    previewUrl: document.getElementById('wa-preview-url'),
    previewCapabilities: document.getElementById('wa-preview-capabilities'),
    previewSender: document.getElementById('wa-preview-sender'),
    previewWebhooks: document.getElementById('wa-preview-webhooks'),
};

const collegeTemplateInputs = {
    college_daily_absence: document.getElementById('wa-college-daily'),
    college_subject_attendance: document.getElementById('wa-college-subject'),
    college_marks: document.getElementById('wa-college-marks'),
};

getSchoolProfileCached().then(profile => {
    document.getElementById('wa-college-templates').hidden =
        !profile?.institution_profile || profile.institution_profile === 'school';
}).catch(() => {});

function syncPreview() {
    const capabilities = [el.allowText.checked ? 'Text' : null, el.allowImage.checked ? 'Images' : null, el.allowPdf.checked ? 'PDF Files' : null].filter(Boolean);
    el.previewProvider.textContent = el.providerName.value.trim() || 'Provider not set';
    el.previewUrl.textContent = el.apiBaseUrl.value.trim() || 'API base URL will appear here';
    el.previewCapabilities.textContent = capabilities.length ? capabilities.join(', ') : 'No delivery mode has been enabled yet.';
    el.previewSender.textContent = [el.senderPhone.value.trim(), el.businessAccountId.value.trim()].filter(Boolean).join(' | ') || 'Sender number and business account details will appear here';
    el.previewWebhooks.textContent = [el.webhookUrl.value.trim(), el.statusCallbackUrl.value.trim()].filter(Boolean).join(' | ') || 'Webhook and status callback URLs will appear here';
}

function applyData(data = {}) {
    el.providerName.value = data.provider_name || '';
    el.apiBaseUrl.value = data.api_base_url || '';
    el.instanceId.value = data.instance_id || '';
    el.businessAccountId.value = data.business_account_id || '';
    el.senderPhone.value = data.sender_phone || '';
    el.defaultCountryCode.value = data.default_country_code || '';
    el.accessToken.value = '';
    el.accessToken.placeholder = data.access_token_configured ? 'Token saved. Leave blank to keep it, or enter a replacement.' : 'Enter access token';
    const options = data.fee_options || {};
    for (const [campaign, field] of Object.entries(collegeTemplateInputs)) {
        field.value = options.college_templates?.[campaign] || '';
    }
    document.getElementById('wa-payment-enabled').checked = options.payment_enabled !== false;
    document.getElementById('wa-pending-enabled').checked = options.pending_enabled !== false;
    document.getElementById('wa-payment-template').value = options.payment_template || '';
    document.getElementById('wa-pending-template').value = options.pending_template || '';
    document.getElementById('wa-template-language').value = options.language || 'en_US';
    el.webhookUrl.value = data.webhook_url || '';
    el.statusCallbackUrl.value = data.status_callback_url || '';
    el.templateNamespace.value = data.template_namespace || '';
    el.allowText.checked = !!data.allow_text;
    el.allowImage.checked = !!data.allow_image;
    el.allowPdf.checked = !!data.allow_pdf;
    el.mediaNotes.value = data.media_notes || '';
    el.status.textContent = data.updated_at ? `Last updated: ${String(data.updated_at).replace('T', ' ').slice(0, 19)}` : '';
    syncPreview();
}

async function loadSettings() {
    const result = await apiClient.get('/admin/integrations/whatsapp');
    applyData(result.data || {});
}

async function saveSettings(event) {
    event.preventDefault();
    const result = await apiClient.post('/admin/integrations/whatsapp', {
        fee_options: {
            college_templates: Object.fromEntries(Object.entries(collegeTemplateInputs)
                .map(([campaign, field]) => [campaign, field.value.trim()])),
            payment_enabled: document.getElementById('wa-payment-enabled').checked,
            pending_enabled: document.getElementById('wa-pending-enabled').checked,
            payment_template: document.getElementById('wa-payment-template').value.trim(),
            pending_template: document.getElementById('wa-pending-template').value.trim(),
            language: document.getElementById('wa-template-language').value.trim(),
        },
        provider_name: el.providerName.value.trim(),
        api_base_url: el.apiBaseUrl.value.trim(),
        instance_id: el.instanceId.value.trim(),
        business_account_id: el.businessAccountId.value.trim(),
        sender_phone: el.senderPhone.value.trim(),
        default_country_code: el.defaultCountryCode.value.trim(),
        access_token: el.accessToken.value.trim(),
        webhook_url: el.webhookUrl.value.trim(),
        status_callback_url: el.statusCallbackUrl.value.trim(),
        template_namespace: el.templateNamespace.value.trim(),
        allow_text: el.allowText.checked,
        allow_image: el.allowImage.checked,
        allow_pdf: el.allowPdf.checked,
        media_notes: el.mediaNotes.value.trim(),
    });
    showToast(result.message || 'WhatsApp settings saved.', 'success');
    applyData(result.data || {});
}

document.addEventListener('DOMContentLoaded', async () => {
    attachWhatsAppOnboarding({ api: apiClient, refresh: loadSettings });
    Object.values(el).forEach((node) => {
        if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
            node.addEventListener('input', syncPreview);
            node.addEventListener('change', syncPreview);
        }
    });
    el.form?.addEventListener('submit', (event) => { saveSettings(event).catch(error => showToast(error.message || 'Unable to save WhatsApp settings', 'error')); });
    el.refreshBtn?.addEventListener('click', loadSettings);
    await loadSettings();
});
