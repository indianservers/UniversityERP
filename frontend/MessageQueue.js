import { apiClient, showToast } from './common/common.js';
import { confirmSmsReview, mountLiveSmsStatus, smsTrackingHref } from './common/sms-ui.js';

const TAB_CONFIG = {
    all: {
        statuses: [],
        actionLabel: 'Process Selected',
        actionIcon: 'ph-paper-plane-right',
        mode: 'process',
    },
    pending: {
        statuses: ['draft', 'waiting', 'queued'],
        actionLabel: 'Send Selected',
        actionIcon: 'ph-paper-plane-right',
        mode: 'process',
    },
    failed: {
        statuses: ['failed'],
        actionLabel: 'Retry Selected',
        actionIcon: 'ph-arrow-clockwise',
        mode: 'process',
    },
    sent: {
        statuses: ['sent'],
        actionLabel: 'Resend Same Messages',
        actionIcon: 'ph-repeat',
        mode: 'resend',
    },
};

const state = {
    rows: [],
    activeTab: 'all',
    activeChannel: 'all',
};

const els = {};

document.addEventListener('DOMContentLoaded', async () => {
    cache();
    mountLiveSmsStatus(document.getElementById('mq-live-phone'));
    bind();
    applyTabUi();
    await loadQueue();
});

function cache() {
    els.tabs = Array.from(document.querySelectorAll('[data-mq-tab]'));
    els.panels = Array.from(document.querySelectorAll('[data-mq-panel]'));
    els.channelTabs = Array.from(document.querySelectorAll('[data-channel]'));
    els.filterCampaign = document.getElementById('mq-filter-campaign');
    els.filterSearch = document.getElementById('mq-filter-search');
    els.refresh = document.getElementById('mq-refresh-btn');
    els.selectVisible = document.getElementById('mq-select-visible-btn');
    els.clear = document.getElementById('mq-clear-btn');
    els.action = document.getElementById('mq-action-btn');
    els.delete = document.getElementById('mq-delete-btn');
    els.status = document.getElementById('mq-status');
    els.master = document.getElementById('mq-master-checkbox');
    els.body = document.getElementById('mq-body');
    els.totalCount = document.getElementById('mq-total-count');
    els.waitingCount = document.getElementById('mq-waiting-count');
    els.sentCount = document.getElementById('mq-sent-count');
    els.draftCount = document.getElementById('mq-draft-count');
    els.failedCount = document.getElementById('mq-failed-count');
    els.parentCount = document.getElementById('mq-parent-count');
    els.studentCount = document.getElementById('mq-student-count');
    els.waitingOnlyCount = document.getElementById('mq-waiting-only-count');
    els.queuedCount = document.getElementById('mq-queued-count');
    els.waitingDraftCount = document.getElementById('mq-waiting-draft-count');
    els.waitingMissingMobileCount = document.getElementById('mq-waiting-missing-mobile-count');
    els.oldestWaitingAge = document.getElementById('mq-oldest-waiting-age');
    els.oldestWaitingNote = document.getElementById('mq-oldest-waiting-note');
    els.waitingChannelBreakdown = document.getElementById('mq-waiting-channel-breakdown');
}

function bind() {
    els.tabs.forEach((tab) => {
        tab.setAttribute('role', 'tab');
        tab.id = `mq-tab-${tab.dataset.mqTab}`;
        tab.setAttribute('aria-controls', `mq-panel-${tab.dataset.mqTab}`);
        tab.addEventListener('keydown', event => {
            if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const tabs = els.tabs, i = tabs.indexOf(tab);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (i + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            tabs[next].focus(); tabs[next].click();
        });
        tab.addEventListener('click', () => {
            state.activeTab = tab.dataset.mqTab || 'all';
            applyTabUi();
            renderRows();
        });
    });
    els.channelTabs.forEach((tab) => {
        tab.addEventListener('click', () => {
            state.activeChannel = tab.dataset.channel || 'all';
            applyChannelUi();
            renderRows();
        });
    });
    els.refresh?.addEventListener('click', loadQueue);
    els.selectVisible?.addEventListener('click', () => setVisibleRows(true));
    els.clear?.addEventListener('click', () => setVisibleRows(false));
    els.action?.addEventListener('click', handlePrimaryAction);
    els.delete?.addEventListener('click', handleDeleteAction);
    els.master?.addEventListener('change', (event) => setVisibleRows(event.target.checked));
    els.filterCampaign?.addEventListener('change', renderRows);
    els.filterSearch?.addEventListener('input', renderRows);
}

function applyTabUi() {
    els.tabs.forEach((tab) => {
        const isActive = tab.dataset.mqTab === state.activeTab;
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
        tab.tabIndex = isActive ? 0 : -1;
    });
    els.panels.forEach((panel) => {
        panel.id = `mq-panel-${panel.dataset.mqPanel}`;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', `mq-tab-${panel.dataset.mqPanel}`);
        panel.classList.toggle('active', panel.dataset.mqPanel === state.activeTab);
    });
    applyChannelUi();
    const cfg = TAB_CONFIG[state.activeTab];
    if (els.action) {
        els.action.innerHTML = `<i class="ph ${cfg.actionIcon}"></i> ${cfg.actionLabel}`;
    }
    syncToolbarActions();
}

function applyChannelUi() {
    els.channelTabs.forEach((tab) => {
        tab.classList.toggle('active', tab.dataset.channel === state.activeChannel);
    });
}

async function loadQueue() {
    try {
        els.status.textContent = 'Loading queue...';
        const result = await apiClient.get('/mega-communication/queue?limit=500');
        state.rows = (result.rows || []).map((row) => ({
            ...row,
            _checked: false,
        }));
        const campaigns = new Set(state.rows.map(row => row.campaign_type));
        els.filterCampaign.querySelectorAll('option[value^="college_"]').forEach(option => {
            option.hidden = !campaigns.has(option.value);
        });
        renderRows();
        renderStats();
        els.status.textContent = `${state.rows.length} queue row(s) loaded, ${getFilteredRows().length} visible in current tab.`;
    } catch (error) {
        els.status.textContent = error.message || 'Failed to load queue.';
        showToast(error.message || 'Failed to load queue', 'error');
    }
}

function getFilteredRows() {
    const campaign = String(els.filterCampaign?.value || '').trim();
    const needle = String(els.filterSearch?.value || '').trim().toLowerCase();
    const statuses = TAB_CONFIG[state.activeTab].statuses || [];
    const statusSet = new Set(statuses);

    return state.rows.filter((row) => {
        if (statuses.length && !statusSet.has(row.status)) return false;
        if (state.activeChannel !== 'all' && row.channel !== state.activeChannel) return false;
        if (campaign && row.campaign_type !== campaign) return false;
        if (!needle) return true;
        const haystack = [
            row.stud_id,
            row.stud_name,
            row.recipient_name,
            row.parent_username,
            row.mobile_number,
            row.rendered_message,
            row.subject,
            row.channel,
        ].join(' ').toLowerCase();
        return haystack.includes(needle);
    });
}

function renderRows() {
    const rows = getFilteredRows();
    if (!rows.length) {
        els.body.innerHTML = '<tr><td colspan="9" class="empty-state">No queue rows matched the current tab and filters.</td></tr>';
        if (els.master) els.master.checked = false;
        syncToolbarActions();
        if (state.rows.length) {
            els.status.textContent = `${state.rows.length} queue row(s) loaded, 0 visible in current tab.`;
        }
        return;
    }

    els.body.innerHTML = rows.map((row) => `
        <tr>
            <td><input type="checkbox" class="mq-row-check" data-id="${row.id}" ${row._checked ? 'checked' : ''}></td>
            <td><span class="pill-badge ${statusTone(row.status)}">${escapeHtml(row.status === 'sent' && row.info_note?.startsWith('Handed to SMS Bridge.') ? 'Handed to SMS Bridge' : row.status || '')}</span></td>
            <td>${escapeHtml(row.campaign_type || '')}</td>
            <td>
                <strong>${escapeHtml(row.stud_name || row.stud_id || '')}</strong>
                <div class="recipient-note">${escapeHtml([row.course, row.section].filter(Boolean).join(' / '))}</div>
            </td>
            <td>
                <strong>${escapeHtml(row.recipient_name || '')}</strong>
                <div class="recipient-note">${escapeHtml(row.recipient_role || row.audience || '')}</div>
            </td>
            <td>
                <input type="text" class="add-input compact-input mq-mobile-edit" data-id="${row.id}" value="${escapeHtml(row.mobile_number || '')}" placeholder="Mobile number">
                ${row.error_message ? `<div class="queue-error">${escapeHtml(row.error_message)}</div>` : ''}
            </td>
            <td>${escapeHtml(row.channel || '')}</td>
            <td>
                <div class="queue-message">${escapeHtml(row.rendered_message || '')}</div>
                <div class="recipient-note">${escapeHtml(row.subject || '')}</div>
                ${row.status === 'sent' && smsTrackingHref(row.info_note) ? `<a href="${smsTrackingHref(row.info_note)}">Track SMS delivery</a>` : ''}
            </td>
            <td>
                <div>${escapeHtml(formatDateTime(row.created_at))}</div>
                <div class="recipient-note">${row.sent_at ? `Sent: ${escapeHtml(formatDateTime(row.sent_at))}` : 'Not sent yet'}</div>
            </td>
        </tr>
    `).join('');

    bindTableEvents();
    syncMaster();
    syncToolbarActions();
    els.status.textContent = `${state.rows.length} queue row(s) loaded, ${rows.length} visible in current tab.`;
}

function bindTableEvents() {
    els.body.querySelectorAll('.mq-row-check').forEach((node) => {
        node.addEventListener('change', (event) => {
            const row = state.rows.find((item) => Number(item.id) === Number(event.target.dataset.id));
            if (row) row._checked = event.target.checked;
            syncMaster();
            syncToolbarActions();
        });
    });

    els.body.querySelectorAll('.mq-mobile-edit').forEach((node) => {
        node.addEventListener('change', async (event) => {
            const row = state.rows.find((item) => Number(item.id) === Number(event.target.dataset.id));
            if (!row) return;
            row.mobile_number = event.target.value;
            await apiClient.put(`/mega-communication/queue/${row.id}`, { mobile_number: row.mobile_number });
            showToast('Mobile number updated', 'success', 1600);
        });
    });
}

function setVisibleRows(checked) {
    const visibleIds = new Set(getFilteredRows().map((row) => Number(row.id)));
    state.rows.forEach((row) => {
        if (visibleIds.has(Number(row.id))) {
            row._checked = checked;
        }
    });
    renderRows();
}

function syncMaster() {
    const rows = getFilteredRows();
    const selected = rows.filter((row) => row._checked).length;
    if (els.master) {
        els.master.checked = !!rows.length && selected === rows.length;
    }
}

function syncToolbarActions() {
    const selectedCount = state.rows.filter((row) => row._checked).length;
    if (els.action) els.action.disabled = !selectedCount;
    if (els.delete) els.delete.disabled = !selectedCount;
}

async function handlePrimaryAction() {
    const selectedRows = state.rows.filter((row) => row._checked);
    if (!selectedRows.length) {
        showToast('Select queue rows first', 'error');
        return;
    }

    const mode = TAB_CONFIG[state.activeTab].mode;
    if (mode === 'resend') {
        await resendSelected(selectedRows);
        return;
    }
    await processSelected(selectedRows);
}

async function handleDeleteAction() {
    const selectedRows = state.rows.filter((row) => row._checked);
    if (!selectedRows.length) {
        showToast('Select queue rows first', 'error');
        return;
    }

    const confirmDelete = window.confirm(`Delete ${selectedRows.length} selected queue row(s)? This cannot be undone.`);
    if (!confirmDelete) return;
    await deleteSelected(selectedRows);
}

async function processSelected(rows) {
    const ids = rows.map((row) => Number(row.id)).filter(Boolean);
    try {
        els.action.disabled = true;
        const smsRows = rows.filter((row) => row.channel === 'sms' || row.delivery_channels?.includes('sms'));
        if (smsRows.length && !await confirmSmsReview(smsRows, {
            action: rows.every((row) => row.channel === 'sms') ? 'Send SMS' : 'Process Selected',
        })) return;
        els.status.textContent = `${TAB_CONFIG[state.activeTab].actionLabel} for ${ids.length} row(s)...`;
        const result = await apiClient.post('/mega-communication/queue/process', { queue_ids: ids });
        showToast(result.message || 'Queue processed', 'success');
        await loadQueue();
    } catch (error) {
        els.status.textContent = error.message || 'Queue processing failed.';
        showToast(error.message || 'Queue processing failed', 'error');
    } finally {
        els.action.disabled = false;
        syncToolbarActions();
    }
}

async function deleteSelected(rows) {
    const ids = rows.map((row) => Number(row.id)).filter(Boolean);
    try {
        if (els.delete) els.delete.disabled = true;
        els.status.textContent = `Deleting ${ids.length} queue row(s)...`;
        const result = await apiClient.post('/mega-communication/queue/delete', { queue_ids: ids });
        showToast(result.message || 'Queue rows deleted', 'success');
        await loadQueue();
    } catch (error) {
        els.status.textContent = error.message || 'Delete failed.';
        showToast(error.message || 'Delete failed', 'error');
    } finally {
        if (els.delete) els.delete.disabled = false;
        syncToolbarActions();
    }
}

async function resendSelected(rows) {
    if (rows.some(row => row.source_type === 'college_academics')) {
        showToast('Open Mega Communication to review the latest college records before sending again.', 'error');
        return;
    }
    try {
        els.action.disabled = true;
        els.status.textContent = `Resending ${rows.length} sent row(s)...`;

        const recipients = rows.map((row) => ({
            stud_id: row.stud_id || '',
            stud_name: row.stud_name || '',
            course: row.course || '',
            section: row.section || '',
            exam_name: row.exam_name || '',
            recipient_name: row.recipient_name || '',
            recipient_role: row.recipient_role || '',
            parent_username: row.parent_username || '',
            mobile_number: row.mobile_number || '',
            email: row.email || '',
            message: row.rendered_message || '',
            info_note: row.info_note || `Resent from queue item ${row.id}`,
        }));

        const first = rows[0];
        const payload = {
            campaign_type: first.campaign_type || '',
            audience: first.audience || 'parent',
            channel: first.channel || 'portal',
            subject: first.subject || '',
            message: first.template_message || first.rendered_message || '',
            status: 'waiting',
            recipients,
        };

        const result = await apiClient.post('/mega-communication/queue', payload);
        showToast(result.message || 'Messages re-queued for resend', 'success');
        await loadQueue();
    } catch (error) {
        els.status.textContent = error.message || 'Resend failed.';
        showToast(error.message || 'Resend failed', 'error');
    } finally {
        els.action.disabled = false;
        syncToolbarActions();
    }
}

function renderStats() {
    const rows = state.rows;
    const countBy = (predicate) => rows.filter(predicate).length;
    els.totalCount.textContent = String(rows.length);
    els.waitingCount.textContent = String(countBy((row) => ['waiting', 'queued'].includes(row.status)));
    els.sentCount.textContent = String(countBy((row) => row.status === 'sent'));
    els.draftCount.textContent = String(countBy((row) => row.status === 'draft'));
    els.failedCount.textContent = String(countBy((row) => row.status === 'failed'));
    els.parentCount.textContent = String(countBy((row) => row.audience === 'parent'));
    els.studentCount.textContent = String(countBy((row) => row.audience === 'student'));
    renderWaitingStats(rows);
}

function renderWaitingStats(rows) {
    const pendingRows = rows.filter((row) => ['draft', 'waiting', 'queued'].includes(row.status));
    const waitingRows = rows.filter((row) => row.status === 'waiting');
    const queuedRows = rows.filter((row) => row.status === 'queued');
    const draftRows = rows.filter((row) => row.status === 'draft');
    const missingMobileRows = pendingRows.filter((row) => !String(row.mobile_number || '').trim());
    const oldestPending = getOldestPendingRow(pendingRows);

    if (els.waitingOnlyCount) els.waitingOnlyCount.textContent = String(waitingRows.length);
    if (els.queuedCount) els.queuedCount.textContent = String(queuedRows.length);
    if (els.waitingDraftCount) els.waitingDraftCount.textContent = String(draftRows.length);
    if (els.waitingMissingMobileCount) els.waitingMissingMobileCount.textContent = String(missingMobileRows.length);

    if (els.oldestWaitingAge) {
        els.oldestWaitingAge.textContent = oldestPending ? formatAge(oldestPending.created_at) : '--';
    }
    if (els.oldestWaitingNote) {
        els.oldestWaitingNote.textContent = oldestPending
            ? `${oldestPending.status || 'pending'} row created ${formatDateTime(oldestPending.created_at)}`
            : 'No waiting rows yet.';
    }

    if (!els.waitingChannelBreakdown) return;
    const channelCounts = pendingRows.reduce((acc, row) => {
        const channel = row.channel || 'unknown';
        acc[channel] = (acc[channel] || 0) + 1;
        return acc;
    }, {});
    const entries = Object.entries(channelCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    els.waitingChannelBreakdown.innerHTML = entries.length
        ? entries.map(([channel, count]) => (
            `<span class="waiting-channel-pill"><span>${escapeHtml(formatChannel(channel))}</span><strong>${count}</strong></span>`
        )).join('')
        : '<span class="waiting-channel-pill">No pending rows</span>';
}

function getOldestPendingRow(rows) {
    return rows
        .map((row) => ({ row, time: new Date(row.created_at).getTime() }))
        .filter((item) => Number.isFinite(item.time))
        .sort((a, b) => a.time - b.time)[0]?.row || null;
}

function formatAge(value) {
    const created = new Date(value);
    if (Number.isNaN(created.getTime())) return '--';
    const diffMs = Math.max(0, Date.now() - created.getTime());
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return 'Now';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    return `${days}d`;
}

function formatChannel(value) {
    return String(value || 'unknown')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());
}

function statusTone(status) {
    if (status === 'sent') return 'ok';
    if (status === 'failed') return 'warn';
    if (status === 'draft') return 'soon';
    return 'info-chip';
}

function formatDateTime(value) {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleString('en-IN');
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
