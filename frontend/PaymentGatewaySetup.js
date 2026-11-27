import { apiClient, showToast } from './common/common.js';

const el = {
    form: document.getElementById('payment-gateway-form'),
    providerName: document.getElementById('pg-provider-name'),
    merchantId: document.getElementById('pg-merchant-id'),
    gatewayKey: document.getElementById('pg-gateway-key'),
    secretKey: document.getElementById('pg-secret-key'),
    saltKey: document.getElementById('pg-salt-key'),
    webhookSecret: document.getElementById('pg-webhook-secret'),
    webhookUrl: document.getElementById('pg-webhook-url'),
    successUrl: document.getElementById('pg-success-url'),
    cancelUrl: document.getElementById('pg-cancel-url'),
    currencyCode: document.getElementById('pg-currency-code'),
    convenienceMode: document.getElementById('pg-convenience-mode'),
    convenienceValue: document.getElementById('pg-convenience-value'),
    collectOnline: document.getElementById('pg-collect-online'),
    testMode: document.getElementById('pg-test-mode'),
    gatewayNotes: document.getElementById('pg-gateway-notes'),
    refreshBtn: document.getElementById('pg-refresh-btn'),
    status: document.getElementById('pg-settings-status'),
    previewProvider: document.getElementById('pg-preview-provider'),
    previewMerchant: document.getElementById('pg-preview-merchant'),
    previewMode: document.getElementById('pg-preview-mode'),
    previewLinks: document.getElementById('pg-preview-links'),
    previewFee: document.getElementById('pg-preview-fee'),
};

function syncPreview() {
    el.previewProvider.textContent = el.providerName.value.trim() || 'Gateway provider not set';
    el.previewMerchant.textContent = [el.merchantId.value.trim(), el.gatewayKey.value.trim()].filter(Boolean).join(' | ') || 'Merchant and key details will appear here';
    el.previewMode.textContent = `${el.collectOnline.checked ? 'Online collection enabled' : 'Online collection disabled'} | ${el.testMode.checked ? 'Test mode' : 'Live mode'}`;
    el.previewLinks.textContent = [el.webhookUrl.value.trim(), el.successUrl.value.trim(), el.cancelUrl.value.trim()].filter(Boolean).join(' | ') || 'Webhook and redirect URLs will appear here';
    const feeMode = el.convenienceMode.value || 'none';
    const feeValue = el.convenienceValue.value || '0';
    el.previewFee.textContent = feeMode === 'none' ? 'No convenience fee applied.' : `${feeMode} convenience fee: ${feeValue}`;
}

function applyData(data = {}) {
    el.providerName.value = data.provider_name || '';
    el.merchantId.value = data.merchant_id || '';
    el.gatewayKey.value = data.gateway_key || '';
    el.secretKey.value = data.secret_key || '';
    el.saltKey.value = data.salt_key || '';
    el.webhookSecret.value = data.webhook_secret || '';
    el.webhookUrl.value = data.webhook_url || '';
    el.successUrl.value = data.success_url || '';
    el.cancelUrl.value = data.cancel_url || '';
    el.currencyCode.value = data.currency_code || 'INR';
    el.convenienceMode.value = data.convenience_fee_mode || 'none';
    el.convenienceValue.value = data.convenience_fee_value ?? 0;
    el.collectOnline.checked = !!data.collect_fee_online;
    el.testMode.checked = !!data.test_mode;
    el.gatewayNotes.value = data.gateway_notes || '';
    el.status.textContent = data.updated_at ? `Last updated: ${String(data.updated_at).replace('T', ' ').slice(0, 19)}` : '';
    syncPreview();
}

async function loadSettings() {
    const result = await apiClient.get('/admin/integrations/payment-gateway');
    applyData(result.data || {});
}

async function saveSettings(event) {
    event.preventDefault();
    const result = await apiClient.post('/admin/integrations/payment-gateway', {
        provider_name: el.providerName.value.trim(),
        merchant_id: el.merchantId.value.trim(),
        gateway_key: el.gatewayKey.value.trim(),
        secret_key: el.secretKey.value.trim(),
        salt_key: el.saltKey.value.trim(),
        webhook_secret: el.webhookSecret.value.trim(),
        webhook_url: el.webhookUrl.value.trim(),
        success_url: el.successUrl.value.trim(),
        cancel_url: el.cancelUrl.value.trim(),
        collect_fee_online: el.collectOnline.checked,
        test_mode: el.testMode.checked,
        currency_code: el.currencyCode.value.trim() || 'INR',
        convenience_fee_mode: el.convenienceMode.value.trim() || 'none',
        convenience_fee_value: Number(el.convenienceValue.value || 0),
        gateway_notes: el.gatewayNotes.value.trim(),
    });
    showToast(result.message || 'Payment gateway settings saved.', 'success');
    applyData(result.data || {});
}

document.addEventListener('DOMContentLoaded', async () => {
    Object.values(el).forEach((node) => {
        if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) {
            node.addEventListener('input', syncPreview);
            node.addEventListener('change', syncPreview);
        }
    });
    el.form?.addEventListener('submit', saveSettings);
    el.refreshBtn?.addEventListener('click', loadSettings);
    await loadSettings();
});
