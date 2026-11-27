import { apiClient, showToast } from './common/common.js';

const DEFAULT_SERVICES = [
    { key: 'lookup', label: 'Student Lookup', icon: 'ID', enabled: true },
    { key: 'fee_balance', label: 'Fee Balance', icon: 'FEE', enabled: true },
    { key: 'fee_receipt', label: 'Last Fee Receipt', icon: 'RCP', enabled: true },
    { key: 'fee_receipt_pdf', label: 'Fee Receipt PDF', icon: 'PDF', enabled: true },
    { key: 'attendance', label: 'Attendance', icon: 'ATT', enabled: true },
    { key: 'exams', label: 'Subject-wise Exams', icon: 'EXM', enabled: true },
    { key: 'marks_latest', label: 'Latest Marks', icon: 'MRK', enabled: true },
    { key: 'marks_all', label: 'All Exams', icon: 'ALL', enabled: true },
    { key: 'progress_report_pdf', label: 'Progress Report PDF', icon: 'PDF', enabled: true },
    { key: 'progress_brief', label: 'Progress Brief', icon: 'PRG', enabled: true },
    { key: 'notices', label: 'Notifications', icon: 'NTC', enabled: true },
    { key: 'parent_notes', label: 'Parent Notes', icon: 'PAR', enabled: true },
];

const state = {
    services: [...DEFAULT_SERVICES],
    templates: {},
    tokenMasked: '',
};

const el = {
    form: document.getElementById('tg-config-form'),
    token: document.getElementById('tg-token'),
    botName: document.getElementById('tg-bot-name'),
    allowedChats: document.getElementById('tg-allowed-chats'),
    welcome: document.getElementById('tg-welcome'),
    serviceGrid: document.getElementById('tg-service-grid'),
    previewId: document.getElementById('tg-preview-id'),
    previewService: document.getElementById('tg-preview-service'),
    previewOutput: document.getElementById('tg-preview-output'),
    startBtn: document.getElementById('tg-start-btn'),
    stopBtn: document.getElementById('tg-stop-btn'),
    statusBtn: document.getElementById('tg-status-btn'),
    reloadBtn: document.getElementById('tg-reload-btn'),
    previewBtn: document.getElementById('tg-preview-btn'),
    queryRefreshBtn: document.getElementById('tg-query-refresh-btn'),
    queryLimit: document.getElementById('tg-query-limit'),
    queryList: document.getElementById('tg-query-list'),
    queryStatus: document.getElementById('tg-query-status'),
    actionStatus: document.getElementById('tg-action-status'),
    saveStatus: document.getElementById('tg-save-status'),
    runtime: document.getElementById('tg-runtime'),
    thread: document.getElementById('tg-thread'),
    lastUpdate: document.getElementById('tg-last-update'),
    tokenState: document.getElementById('tg-token-state'),
};

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderServices() {
    el.previewService.innerHTML = state.services
        .map((service) => `<option value="${escapeHtml(service.key)}">${escapeHtml(service.label)}</option>`)
        .join('');

    el.serviceGrid.innerHTML = state.services.map((service) => `
        <article class="service-card ${service.enabled ? '' : 'is-off'}" data-service-key="${escapeHtml(service.key)}">
            <div class="service-head">
                <div style="display:flex;align-items:center;gap:10px;">
                    <span class="service-icon">${escapeHtml(service.icon || service.key.slice(0, 3).toUpperCase())}</span>
                    <strong>${escapeHtml(service.label || service.key)}</strong>
                </div>
                <label class="switch">
                    <input type="checkbox" class="tg-service-enabled" ${service.enabled ? 'checked' : ''}> Enabled
                </label>
            </div>
            <div class="form-group">
                <label>Telegram Reply Template</label>
                <textarea class="tg-service-template" placeholder="Use placeholders like {student_name}, {balance}, {percentage}">${escapeHtml(state.templates[service.key] || '')}</textarea>
            </div>
        </article>
    `).join('');

    el.serviceGrid.querySelectorAll('.service-card').forEach((card) => {
        const key = card.dataset.serviceKey;
        const service = state.services.find((item) => item.key === key);
        card.querySelector('.tg-service-enabled')?.addEventListener('change', (event) => {
            service.enabled = event.target.checked;
            card.classList.toggle('is-off', !service.enabled);
        });
        card.querySelector('.tg-service-template')?.addEventListener('input', (event) => {
            state.templates[key] = event.target.value;
        });
    });
}

function applyConfig(data = {}) {
    state.services = Array.isArray(data.services) && data.services.length ? data.services : [...DEFAULT_SERVICES];
    state.templates = data.templates || {};
    state.tokenMasked = data.bot_token_masked || '';
    el.token.value = '';
    el.botName.value = data.bot_name || '';
    el.allowedChats.value = data.allowed_chat_ids || '';
    el.welcome.value = data.welcome_message || '';
    el.tokenState.textContent = state.tokenMasked ? `Saved: ${state.tokenMasked}` : 'Not saved';
    el.saveStatus.textContent = data.updated_at ? `Last saved: ${String(data.updated_at).replace('T', ' ').slice(0, 19)}` : '';
    renderServices();
}

function collectConfigPayload() {
    return {
        bot_token: el.token.value.trim(),
        bot_name: el.botName.value.trim(),
        allowed_chat_ids: el.allowedChats.value.trim(),
        welcome_message: el.welcome.value.trim(),
        services: state.services,
        templates: state.templates,
    };
}

function statusClass(status) {
    const normalized = String(status || '').toLowerCase();
    if (['ok', 'success'].includes(normalized)) return 'ok';
    if (['error', 'invalid', 'blocked'].includes(normalized)) return normalized;
    return '';
}

function formatDateTime(value) {
    if (!value) return '--';
    return String(value).replace('T', ' ').slice(0, 19);
}

function renderQueries(rows = []) {
    if (!el.queryList) return;
    if (!rows.length) {
        el.queryList.innerHTML = '<div class="query-empty">No Telegram queries saved yet. Once users message the bot, they will appear here.</div>';
        return;
    }
    el.queryList.innerHTML = rows.map((row) => {
        const status = row.status || 'received';
        const cls = statusClass(status);
        const metaTitle = row.telegram_user || row.telegram_user_id || row.chat_id || 'Telegram user';
        const service = row.service_key || '-';
        const identifier = row.identifier || '-';
        const errorLine = row.error_text ? `<span><strong>Error:</strong> ${escapeHtml(row.error_text)}</span>` : '';
        return `
            <article class="query-card ${cls ? `is-${cls}` : ''}">
                <div class="query-meta">
                    <strong>${escapeHtml(metaTitle)}</strong>
                    <span><strong>Chat:</strong> ${escapeHtml(row.chat_id || '-')}</span>
                    <span><strong>Type:</strong> ${escapeHtml(row.query_type || '-')}</span>
                    <span><strong>Service:</strong> ${escapeHtml(service)}</span>
                    <span><strong>Identifier:</strong> ${escapeHtml(identifier)}</span>
                    <span><strong>Time:</strong> ${escapeHtml(formatDateTime(row.created_at))}</span>
                    ${errorLine}
                </div>
                <div>
                    <span class="query-label">User Query</span>
                    <div class="query-text">${escapeHtml(row.query_text || '-')}</div>
                </div>
                <div>
                    <span class="query-label">Bot Response</span>
                    <div class="query-response">${escapeHtml(row.response_text || '-')}</div>
                </div>
                <span class="query-status ${escapeHtml(cls)}">${escapeHtml(status)}</span>
            </article>
        `;
    }).join('');
}

async function loadConfig() {
    el.saveStatus.textContent = 'Loading Telegram connector configuration...';
    const result = await apiClient.get('/telegram-bot/config');
    applyConfig(result.data || {});
    await refreshStatus();
    await loadQueries();
}

async function saveConfig(event) {
    event?.preventDefault?.();
    const result = await apiClient.post('/telegram-bot/config', collectConfigPayload());
    showToast(result.message || 'Telegram connector saved.', 'success');
    applyConfig(result.data || {});
}

async function refreshStatus() {
    el.actionStatus.textContent = 'Checking backend Telegram bot status...';
    const result = await apiClient.get('/telegram-bot/status');
    const data = result.data || {};
    const running = !!data.running || !!data.thread_alive;
    el.runtime.textContent = running ? 'Running' : 'Stopped';
    el.thread.textContent = data.thread_alive ? 'Alive' : 'Idle';
    el.lastUpdate.textContent = data.last_update_at || '--';
    el.actionStatus.textContent = data.last_error ? `Last error: ${data.last_error}` : (running ? `Started: ${data.started_at || '--'}` : 'Bot responses are currently stopped.');
}

async function startBot() {
    const result = await apiClient.post('/telegram-bot/start', {});
    showToast(result.message || 'Telegram bot started.', 'success');
    el.actionStatus.textContent = result.message || '';
    await refreshStatus();
}

async function stopBot() {
    const result = await apiClient.post('/telegram-bot/stop', {});
    showToast(result.message || 'Telegram bot stopped.', 'success');
    el.actionStatus.textContent = result.message || '';
    await refreshStatus();
}

async function previewService() {
    const identifier = el.previewId.value.trim();
    if (!identifier) {
        showToast('Enter student ID or mobile number for preview.', 'warning');
        return;
    }
    el.previewOutput.textContent = 'Generating preview...';
    const result = await apiClient.post('/telegram-bot/preview', {
        identifier,
        service: el.previewService.value,
    });
    el.previewOutput.textContent = result.message || 'No response generated.';
}

async function loadQueries() {
    if (!el.queryList) return;
    const limit = el.queryLimit?.value || '80';
    el.queryStatus.textContent = 'Loading recent Telegram user queries...';
    const result = await apiClient.get(`/telegram-bot/queries?limit=${encodeURIComponent(limit)}`);
    const rows = Array.isArray(result.data) ? result.data : [];
    renderQueries(rows);
    el.queryStatus.textContent = rows.length ? `Showing ${rows.length} recent queries.` : 'No user queries saved yet.';
}

document.addEventListener('DOMContentLoaded', async () => {
    el.form?.addEventListener('submit', saveConfig);
    el.reloadBtn?.addEventListener('click', loadConfig);
    el.startBtn?.addEventListener('click', () => startBot().catch((error) => showToast(error.message || 'Unable to start bot.', 'error')));
    el.stopBtn?.addEventListener('click', () => stopBot().catch((error) => showToast(error.message || 'Unable to stop bot.', 'error')));
    el.statusBtn?.addEventListener('click', () => refreshStatus().catch((error) => showToast(error.message || 'Unable to refresh status.', 'error')));
    el.queryRefreshBtn?.addEventListener('click', () => loadQueries().catch((error) => showToast(error.message || 'Unable to load Telegram queries.', 'error')));
    el.queryLimit?.addEventListener('change', () => loadQueries().catch((error) => showToast(error.message || 'Unable to load Telegram queries.', 'error')));
    el.previewBtn?.addEventListener('click', () => previewService().catch((error) => {
        el.previewOutput.textContent = error.message || 'Preview failed.';
        showToast(error.message || 'Preview failed.', 'error');
    }));
    try {
        await loadConfig();
    } catch (error) {
        el.saveStatus.textContent = `Unable to reach Telegram connector API: ${error.message || 'Failed to Fetch'}. Restart backend if this page was added after backend startup.`;
        el.actionStatus.textContent = 'Telegram connector API is not reachable from this browser session.';
        showToast(error.message || 'Unable to load Telegram connector.', 'error');
    }
});
