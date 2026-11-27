import { apiClient } from './common.js';

const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENDED = '^{}\\[~]|€\f';
const STATUS_LABELS = {
    queued: 'Waiting for phone', waiting_device: 'Waiting for phone', dispatched: 'Waiting for phone',
    accepted: 'Queued on phone', sent: 'Sent', delivered: 'Delivered',
    failed: 'Failed', rejected: 'Failed', invalid_number: 'Invalid mobile number',
    no_mobile_number: 'Missing mobile number', no_device: 'No phone selected',
};

export function smsDeliveryText({ status, ack_message: reason }) {
    return [STATUS_LABELS[status] || status, reason].filter(Boolean).join(' · ');
}

export function smsTrackingHref(note) {
    const match = /^Handed to SMS Bridge\. Track ([a-f0-9]{32})$/i.exec(note || '');
    return match ? `SmsBridgeConsole.html?message=${match[1]}` : '';
}

export function signedInSchoolCode(user) {
    if (user?.school_code) return user.school_code;
    if (user?.school_id == null) return '';
    try {
        const saved = JSON.parse(localStorage.getItem('erp_signed_in_school'));
        return saved?.id === String(user.school_id) ? saved.code || '' : '';
    } catch {
        return '';
    }
}

export function livePhoneText(devices) {
    if (!devices.length) return 'SMS phone offline';
    return devices.map(({ device_name: name, sim_label: sim }) =>
        [name || 'Android phone', sim, 'Online'].filter(Boolean).join(' · ')
    ).join(' | ');
}

export function mountLiveSmsStatus(node) {
    if (!node) return;
    const refresh = async () => {
        try {
            const { devices = [] } = await apiClient.get('/sms-bridge/live-status', { onError: () => {} });
            node.textContent = livePhoneText(devices);
        } catch {
            node.textContent = 'SMS phone status unavailable';
        }
    };
    void refresh();
    const timer = setInterval(() => {
        if (!node.isConnected) clearInterval(timer);
        else if (!document.hidden) void refresh();
    }, 15000);
}

export function smsSegmentEstimate(message) {
    let septets = 0;
    for (const character of message) {
        if (GSM_BASIC.includes(character)) septets++;
        else if (GSM_EXTENDED.includes(character)) septets += 2;
        else return message.length <= 70 ? 1 : Math.ceil(message.length / 67);
    }
    return septets <= 160 ? 1 : Math.ceil(septets / 153);
}

export function smsReviewSummary(rows, skipped = 0) {
    const segments = rows.reduce((total, row) => total + smsSegmentEstimate(row.message || row.rendered_message || ''), 0);
    return `${rows.length} ${rows.length === 1 ? 'recipient' : 'recipients'} · ${skipped} skipped · approximately ${segments} SMS ${segments === 1 ? 'segment' : 'segments'}`;
}

export function confirmSmsReview(rows, { skipped = 0, action = 'Continue' } = {}) {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Review SMS');
    dialog.style.maxWidth = 'min(38rem, 90vw)';
    const heading = document.createElement('h2');
    heading.textContent = 'Review SMS';
    const summary = document.createElement('p');
    summary.textContent = smsReviewSummary(rows, skipped);
    const sample = document.createElement('blockquote');
    sample.textContent = rows[0]?.message || rows[0]?.rendered_message || '';
    sample.style.whiteSpace = 'pre-wrap';
    const controls = document.createElement('form');
    controls.method = 'dialog';
    const cancel = document.createElement('button');
    cancel.value = 'cancel';
    cancel.className = 'btn btn-secondary';
    cancel.textContent = 'Back';
    const confirm = document.createElement('button');
    confirm.value = 'confirm';
    confirm.className = 'btn btn-primary';
    confirm.textContent = action;
    controls.append(cancel, confirm);
    dialog.append(heading, summary, sample, controls);
    document.body.append(dialog);
    return new Promise((resolve) => {
        dialog.addEventListener('close', () => {
            resolve(dialog.returnValue === 'confirm');
            dialog.remove();
        }, { once: true });
        dialog.showModal();
        cancel.focus();
    });
}
