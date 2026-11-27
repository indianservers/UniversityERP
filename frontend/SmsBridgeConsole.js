import { API_BASE, apiClient, showToast } from './common/common.js';
import { mountMenu } from './common/menu.js';
import { livePhoneText, smsDeliveryText } from './common/sms-ui.js';

const state = {
    devices: [],
    messages: [],
    summary: {},
    connectionInfo: null,
    adminSocket: null,
    refreshTimer: null,
};

const trackedMessage = new URLSearchParams(location.search).get('message');

document.addEventListener('DOMContentLoaded', () => smsBridge.init());

const smsBridge = {
    async init() {
        if (new URLSearchParams(location.search).get('source') === 'fee-payment') {
            document.body.classList.add('sms-fee-popup');
            const devices = document.getElementById('smsDeviceList');
            const config = document.getElementById('smsConnectionInfo');
            const count = document.getElementById('smsConnectedDevices');
            const refresh = async () => {
                try {
                    const status = await apiClient.get('/sms-bridge/live-status', { onError: () => {} });
                    config.textContent = 'Android ERP server: ' + status.server;
                    count.textContent = status.devices.length;
                    devices.replaceChildren(...status.devices.map((phone) => {
                        const item = document.createElement('p');
                        item.textContent = livePhoneText([phone]);
                        return item;
                    }));
                    if (!status.devices.length) devices.textContent = 'No live Android phone connected.';
                } catch {
                    count.textContent = '—';
                    devices.textContent = 'Mobile connection status unavailable.';
                }
            };
            void refresh();
            setInterval(refresh, 5000);
            return;
        }
        await mountMenu(document.getElementById('menuMount'), {
            role: 'admin',
            logoutHref: 'Login.html',
            activeHref: 'SmsBridgeConsole.html',
            activeSectionId: 'communication',
        });
        this.cache();
        this.bind();
        await this.loadOverview();
        if (trackedMessage) {
            this.els.historyBody.closest('section')?.scrollIntoView({ block: 'start' });
        }
        await this.loadConnectionInfo();
        this.connectAdminSocket();
        this.startAutoRefresh();
        this.updateJsonPreview([]);
    },

    cache() {
        this.els = {
            socketState: document.getElementById('smsSocketState'),
            connectedDevices: document.getElementById('smsConnectedDevices'),
            deliveredCount: document.getElementById('smsDeliveredCount'),
            failedCount: document.getElementById('smsFailedCount'),
            deviceList: document.getElementById('smsDeviceList'),
            connectionInfo: document.getElementById('smsConnectionInfo'),
            selectedDevice: document.getElementById('smsSelectedDevice'),
            singleRecipient: document.getElementById('smsSingleRecipient'),
            singleMobile: document.getElementById('smsSingleMobile'),
            singleReference: document.getElementById('smsSingleReference'),
            singleMessage: document.getElementById('smsSingleMessage'),
            sendSingleBtn: document.getElementById('smsSendSingleBtn'),
            batchLabel: document.getElementById('smsBatchLabel'),
            batchPayload: document.getElementById('smsBatchPayload'),
            sendBatchBtn: document.getElementById('smsSendBatchBtn'),
            jsonPreview: document.getElementById('smsJsonPreview'),
            statusGrid: document.getElementById('smsStatusGrid'),
            historyStatus: document.getElementById('smsHistoryStatus'),
            loadHistoryBtn: document.getElementById('smsLoadHistoryBtn'),
            historyBody: document.getElementById('smsHistoryBody'),
        };
    },

    bind() {
        this.els.sendSingleBtn?.addEventListener('click', () => this.sendSingle());
        this.els.sendBatchBtn?.addEventListener('click', () => this.sendBatch());
        this.els.loadHistoryBtn?.addEventListener('click', () => this.loadHistory());
        this.els.deviceList?.addEventListener('click', (event) => {
            const button = event.target.closest('[data-delete-device]');
            if (!button) return;
            this.deleteDevice(button.dataset.deleteDevice || '');
        });
        this.els.historyBody?.addEventListener('click', (event) => {
            const button = event.target.closest('[data-retry-message]');
            if (!button) return;
            this.retryMessage(button.dataset.retryMessage || '');
        });
        this.els.batchPayload?.addEventListener('input', () => {
            try {
                this.updateJsonPreview(this.parseBatchRecipients(false));
            } catch {
                this.els.jsonPreview.textContent = 'Invalid batch format. Use JSON array or Name|Mobile|Message|Reference lines.';
            }
        });
        this.els.singleRecipient?.addEventListener('input', () => this.previewSingle());
        this.els.singleMobile?.addEventListener('input', () => this.previewSingle());
        this.els.singleReference?.addEventListener('input', () => this.previewSingle());
        this.els.singleMessage?.addEventListener('input', () => this.previewSingle());
        this.els.selectedDevice?.addEventListener('change', () => this.previewSingle());
    },

    async loadOverview() {
        try {
            const result = await apiClient.get('/sms-bridge/overview?limit=80');
            state.devices = result.devices || [];
            state.messages = result.messages || [];
            state.summary = result.summary || {};
            this.renderSummary();
            this.renderDevices();
            if (trackedMessage) await this.loadHistory();
            else this.renderHistory(state.messages);
        } catch (error) {
            console.error('SMS bridge overview failed', error);
        }
    },

    async loadConnectionInfo() {
        try {
            const result = await apiClient.get('/sms-bridge/connection-info');
            state.connectionInfo = result || null;
            this.renderConnectionInfo();
        } catch (error) {
            console.error('SMS bridge connection info failed', error);
        }
    },

    async loadHistory() {
        try {
            const status = this.els.historyStatus?.value || '';
            const query = new URLSearchParams();
            if (status) query.set('status', status);
            if (trackedMessage) query.set('message_uuid', trackedMessage);
            query.set('limit', '150');
            const result = await apiClient.get(`/sms-bridge/history?${query.toString()}`);
            state.messages = result.messages || [];
            this.renderHistory(state.messages);
        } catch (error) {
            console.error('SMS bridge history failed', error);
        }
    },

    renderSummary() {
        const connected = Number(state.summary.connected_devices || 0);
        const delivered = Number(state.summary.delivered || 0);
        const failed = Number(state.summary.failed || 0)
            + Number(state.summary.rejected || 0)
            + Number(state.summary.invalid_number || 0)
            + Number(state.summary.no_mobile_number || 0)
            + Number(state.summary.no_device || 0);

        this.els.connectedDevices.textContent = String(connected);
        this.els.deliveredCount.textContent = String(delivered);
        this.els.failedCount.textContent = String(failed);

        const cards = [
            ['Queued', state.summary.queued || 0],
            ['Waiting Device', state.summary.waiting_device || 0],
            ['Dispatched', state.summary.dispatched || 0],
            ['Accepted', state.summary.accepted || 0],
            ['Sent', state.summary.sent || 0],
            ['Delivered', state.summary.delivered || 0],
            ['Rejected', state.summary.rejected || 0],
            ['Failed', state.summary.failed || 0],
            ['Invalid Number', state.summary.invalid_number || 0],
            ['No Mobile', state.summary.no_mobile_number || 0],
            ['No Device', state.summary.no_device || 0],
        ];
        this.els.statusGrid.innerHTML = cards.map(([label, value]) => `
            <article class="sms-status-card">
                <div class="sms-status-card__top">
                    <strong>${escapeHtml(label)}</strong>
                    <span>${escapeHtml(String(value))}</span>
                </div>
                <p>${escapeHtml(this.describeStatus(label))}</p>
            </article>
        `).join('');
    },

    renderDevices() {
        const liveDevices = state.devices.filter((device) => device.live_send && device.connection_status === 'connected');
        const previousDevice = this.els.selectedDevice.value;
        this.els.connectedDevices.textContent = String(liveDevices.length);
        if (!state.devices.length) {
            this.els.deviceList.innerHTML = '<div class="sms-empty">No Android phones registered yet.</div>';
            this.els.selectedDevice.innerHTML = '<option value="">Auto-select connected device</option>';
            return;
        }

        this.els.deviceList.innerHTML = state.devices.map((device) => `
            <article class="sms-device-card">
                <div class="sms-device-card__top">
                    <div>
                        <strong>${escapeHtml(device.device_name || device.device_key)}</strong>
                        <p>${escapeHtml(device.device_key)}</p>
                    </div>
                    <div class="sms-device-card__actions">
                        <span class="sms-badge ${escapeHtml(device.connection_status)}">${escapeHtml(device.live_send && device.connection_status === 'connected' ? 'Live sending enabled' : device.connection_status.replaceAll('_', ' '))}</span>
                        <button type="button" class="btn-outline btn-inline sms-delete-device-btn" data-delete-device="${escapeHtml(device.device_key)}">
                            <i class="ph ph-trash"></i> Delete
                        </button>
                    </div>
                </div>
                <div class="sms-device-meta">
                    <div><strong>Platform:</strong> ${escapeHtml(device.platform || 'android')} ${escapeHtml(device.app_version || '')}</div>
                    ${device.capabilities?.sim_label ? `<div>${escapeHtml(device.capabilities.sim_label)}</div>` : ''}
                    <div><strong>Last Seen:</strong> ${escapeHtml(device.last_seen_at || '-')}</div>
                    <div><strong>Last Error:</strong> ${escapeHtml(device.last_error || '-')}</div>
                </div>
            </article>
        `).join('');

        const options = ['<option value="">Auto-select connected device</option>']
            .concat(liveDevices.map((device) => `<option value="${escapeHtml(device.device_key)}">${escapeHtml(device.device_name || device.device_key)}</option>`));
        this.els.selectedDevice.innerHTML = options.join('');
        if (liveDevices.some((device) => device.device_key === previousDevice)) this.els.selectedDevice.value = previousDevice;
    },

    renderConnectionInfo() {
        const info = state.connectionInfo;
        if (!info || !this.els.connectionInfo) {
            return;
        }
        const server = this.getPreferredApiUrl().origin;
        this.els.connectionInfo.innerHTML = `
            <article class="sms-setup-card">
                <strong>ERP server for Android</strong>
                <code>${escapeHtml(server)}</code>
            </article>
        `;
    },

    renderHistory(messages) {
        if (!messages.length) {
            this.els.historyBody.innerHTML = '<tr><td colspan="9" class="sms-empty-cell">No messages found for the selected filter.</td></tr>';
            return;
        }

        this.els.historyBody.innerHTML = messages.map((message) => `
            <tr>
                <td><span class="sms-badge ${escapeHtml(message.status)}">${escapeHtml(smsDeliveryText({ status: message.status }))}</span></td>
                <td>${escapeHtml(message.recipient_name || '-')}</td>
                <td>${escapeHtml(message.mobile_number || '-')}</td>
                <td>${escapeHtml(message.device_key || '-')}</td>
                <td>${escapeHtml(message.batch_label || '-')}</td>
                <td class="sms-message-cell">${escapeHtml(message.message_body || '')}</td>
                <td>${escapeHtml(message.ack_message || message.ack_code || '-')}</td>
                <td>${escapeHtml(message.queued_at || '-')}</td>
                <td>${this.renderActionButton(message)}</td>
            </tr>
        `).join('');
    },

    renderActionButton(message) {
        if (['failed', 'rejected', 'no_device', 'invalid_number', 'no_mobile_number'].includes(message.status)) {
            return `<button class="btn-outline btn-inline" data-retry-message="${escapeHtml(message.message_uuid)}">Retry</button>`;
        }
        return '-';
    },

    async deleteDevice(deviceKey) {
        const normalizedKey = String(deviceKey || '').trim();
        if (!normalizedKey) return;
        const device = state.devices.find((item) => item.device_key === normalizedKey);
        const label = device?.device_name || normalizedKey;
        const confirmed = window.confirm(`Delete mobile device "${label}"?\n\nQueued messages for this mobile will be marked as no_device. SMS history will be kept.`);
        if (!confirmed) return;

        try {
            const result = await apiClient.delete(`/sms-bridge/devices/${encodeURIComponent(normalizedKey)}`);
            if (state.lastProvisionedDevice?.device_key === normalizedKey) {
                state.lastProvisionedDevice = null;
            }
            if (this.els.selectedDevice?.value === normalizedKey) {
                this.els.selectedDevice.value = '';
            }
            showToast(`Device deleted. ${result.affected_messages || 0} queued messages updated.`, 'success');
            await this.loadOverview();
            await this.loadHistory();
            this.renderConnectionInfo();
        } catch (error) {
            console.error('Device delete failed', error);
        }
    },

    previewSingle() {
        const recipient = this.collectSingleRecipient();
        this.updateJsonPreview(recipient ? [recipient] : []);
    },

    collectSingleRecipient() {
        const message = this.els.singleMessage.value.trim();
        const mobile = this.els.singleMobile.value.trim();
        if (!message && !mobile) return null;
        return {
            recipient_name: this.els.singleRecipient.value.trim(),
            mobile_number: mobile,
            message_body: message,
            reference_id: this.els.singleReference.value.trim(),
            metadata: {
                source: 'single_console',
            },
        };
    },

    parseBatchRecipients(throwOnError = true) {
        const raw = this.els.batchPayload.value.trim();
        if (!raw) return [];
        if (raw.startsWith('[')) {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) {
                throw new Error('JSON batch payload must be an array');
            }
            return parsed.map((item) => ({
                recipient_name: String(item.recipient_name || item.name || '').trim(),
                mobile_number: String(item.mobile_number || item.mobile || '').trim(),
                message_body: String(item.message_body || item.message || '').trim(),
                reference_id: String(item.reference_id || item.reference || '').trim(),
                metadata: typeof item.metadata === 'object' && item.metadata ? item.metadata : { source: 'batch_json' },
            }));
        }
        const recipients = raw.split(/\r?\n/).filter(Boolean).map((line, index) => {
            const parts = line.split('|');
            if (parts.length < 3) {
                throw new Error(`Invalid batch line ${index + 1}. Use Name|Mobile|Message|Reference`);
            }
            return {
                recipient_name: (parts[0] || '').trim(),
                mobile_number: (parts[1] || '').trim(),
                message_body: (parts[2] || '').trim(),
                reference_id: (parts[3] || '').trim(),
                metadata: { source: 'batch_text', row: index + 1 },
            };
        });
        if (!throwOnError) return recipients;
        return recipients;
    },

    updateJsonPreview(recipients) {
        const payload = {
            device_key: this.els.selectedDevice.value || '',
            batch_label: this.els.batchLabel?.value?.trim?.() || '',
            recipients,
        };
        this.els.jsonPreview.textContent = JSON.stringify(payload, null, 2);
    },

    async sendSingle() {
        const recipient = this.collectSingleRecipient();
        if (!recipient?.message_body) {
            showToast('Message is required for single SMS', 'error');
            return;
        }
        if (!recipient.mobile_number) {
            showToast('Mobile number is required for single SMS', 'error');
            return;
        }
        this.updateJsonPreview([recipient]);
        await this.queueMessages('', [recipient], this.els.sendSingleBtn);
    },

    async sendBatch() {
        let recipients = [];
        try {
            recipients = this.parseBatchRecipients(true);
        } catch (error) {
            showToast(error.message || 'Invalid batch payload', 'error');
            return;
        }
        if (!recipients.length) {
            showToast('Add at least one batch row', 'error');
            return;
        }
        this.updateJsonPreview(recipients);
        await this.queueMessages(this.els.batchLabel.value.trim(), recipients, this.els.sendBatchBtn);
    },

    async queueMessages(batchLabel, recipients, button) {
        const originalText = button?.innerHTML || '';
        try {
            if (button) button.disabled = true;
            if (button) button.innerHTML = '<i class="ph ph-spinner-gap"></i> Queueing...';
            const result = await apiClient.post('/sms-bridge/messages/queue', {
                device_key: this.els.selectedDevice.value,
                require_live: true,
                batch_label: batchLabel,
                recipients,
            });
            showToast(`Queued ${result.queued_count || recipients.length} message(s)`, 'success');
            this.clearComposer(recipients.length === 1);
            await this.loadOverview();
        } catch (error) {
            console.error('Queue SMS failed', error);
            showToast(error.message || 'Could not queue SMS.', 'warning');
        } finally {
            if (button) {
                button.disabled = false;
                button.innerHTML = originalText;
            }
        }
    },

    clearComposer(singleOnly = false) {
        if (singleOnly) {
            this.els.singleRecipient.value = '';
            this.els.singleMobile.value = '';
            this.els.singleReference.value = '';
            this.els.singleMessage.value = '';
            this.updateJsonPreview([]);
            return;
        }
        this.els.batchLabel.value = '';
        this.els.batchPayload.value = '';
        this.updateJsonPreview([]);
    },

    async retryMessage(messageUuid) {
        if (!messageUuid) return;
        try {
            await apiClient.post(`/sms-bridge/messages/${messageUuid}/retry`, {
                device_key: this.els.selectedDevice.value,
            });
            showToast('Message moved back to queue', 'success');
            await this.loadOverview();
        } catch (error) {
            console.error('Retry failed', error);
        }
    },

    connectAdminSocket() {
        const url = this.buildWebSocketUrl('/api/sms-bridge/ws/admin');
        try {
            this.els.socketState.textContent = 'Connecting';
            const socket = new WebSocket(url);
            state.adminSocket = socket;

            socket.addEventListener('open', () => {
                this.els.socketState.textContent = 'Live Auto';
            });

            socket.addEventListener('message', (event) => {
                try {
                    const payload = JSON.parse(event.data);
                    this.handleSocketEvent(payload);
                } catch (error) {
                    console.error('SMS bridge socket parse failed', error);
                }
            });

            socket.addEventListener('close', () => {
                this.els.socketState.textContent = 'Reconnecting';
                setTimeout(() => this.connectAdminSocket(), 2500);
            });

            socket.addEventListener('error', () => {
                this.els.socketState.textContent = 'Error';
            });
        } catch (error) {
            console.error('SMS bridge socket connect failed', error);
            this.els.socketState.textContent = 'Offline';
        }
    },

    handleSocketEvent(payload) {
        const type = payload.type || '';
        if (type === 'message_queued' || type === 'message_dispatched' || type === 'message_status') {
            const message = payload.message;
            if (message?.message_uuid && (!trackedMessage || trackedMessage === message.message_uuid)) {
                const index = state.messages.findIndex((item) => item.message_uuid === message.message_uuid);
                if (index >= 0) {
                    state.messages[index] = message;
                } else {
                    state.messages.unshift(message);
                }
                state.messages = state.messages.slice(0, 150);
                this.renderHistory(state.messages);
                this.bumpSummaryForMessage();
            }
        }
        if (type === 'device_connected' || type === 'device_disconnected' || type === 'device_heartbeat' || type === 'device_error') {
            const incoming = payload.device;
            if (incoming?.device_key) {
                const index = state.devices.findIndex((item) => item.device_key === incoming.device_key);
                if (index >= 0) {
                    state.devices[index] = { ...state.devices[index], ...incoming };
                } else {
                    state.devices.unshift(incoming);
                }
                this.renderDevices();
                this.renderConnectionInfo();
            }
        }
    },

    bumpSummaryForMessage() {
        this.loadOverview();
    },

    startAutoRefresh() {
        if (state.refreshTimer) {
            clearInterval(state.refreshTimer);
        }
        state.refreshTimer = setInterval(() => {
            this.loadOverview();
        }, 10000);
    },

    buildWebSocketUrl(pathname) {
        const apiUrl = this.getPreferredApiUrl();
        const protocol = apiUrl.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${protocol}//${apiUrl.host}${pathname}`;
    },

    getPreferredApiUrl() {
        const apiUrl = new URL(API_BASE, window.location.href);
        const protocol = apiUrl.protocol === 'https:' ? 'https:' : 'http:';
        return new URL(`${protocol}//${apiUrl.host}/api`);
    },

    describeStatus(label) {
        const map = {
            Queued: 'Ready to send as soon as a device is available.',
            'Waiting Device': 'Valid message, but the assigned mobile is offline.',
            Dispatched: 'Sent to mobile app and waiting for acknowledgement.',
            Accepted: 'Mobile app accepted the job and is attempting to send it.',
            Sent: 'Android reported that the SMS was submitted to the network.',
            Delivered: 'Mobile app confirmed successful SMS delivery.',
            Rejected: 'Mobile app or Android SMS layer rejected the message.',
            Failed: 'Mobile reported a send failure.',
            'Invalid Number': 'Input was present but did not look like a valid phone number.',
            'No Mobile': 'Recipient data was saved without a mobile number.',
            'No Device': 'Message was queued before any mobile gateway was assigned.',
        };
        return map[label] || 'Tracked in live SMS bridge history.';
    },
};

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
