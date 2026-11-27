import { apiClient, showToast } from './common/common.js';

const state = {
    events: [],
    tasks: [],
    selectedEventId: null,
};

document.addEventListener('DOMContentLoaded', () => schoolEventCalendar.init());

const schoolEventCalendar = {
    async init() {
        this.bindEvents();
        await this.refreshAll();
        this.applyQuerySelection();
    },

    bindEvents() {
        document.getElementById('event-refresh-btn')?.addEventListener('click', () => this.loadEvents());
        document.getElementById('event-search')?.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') this.loadEvents();
        });
        document.getElementById('event-filter-status')?.addEventListener('change', () => this.loadEvents());
        document.getElementById('event-filter-month')?.addEventListener('change', () => this.loadEvents());
    },

    async refreshAll() {
        await Promise.all([this.loadMeta(), this.loadEvents()]);
    },

    async loadMeta() {
        try {
            const res = await apiClient.get('/event-planner/meta');
            const counts = res.data?.counts || {};
            setText('event-total', counts.events ?? 0);
            setText('event-pipeline', counts.pipeline ?? 0);
            setText('event-upcoming', counts.upcoming ?? 0);
            setText('event-overdue', counts.overdue_tasks ?? 0);
        } catch (error) {
            console.error('Failed to load event meta', error);
        }
    },

    async loadEvents() {
        const params = new URLSearchParams({
            q: getValue('event-search'),
            status: getValue('event-filter-status'),
            month: getValue('event-filter-month'),
        });

        try {
            const res = await apiClient.get(`/event-planner/events?${params.toString()}`);
            state.events = res.events || [];
            setText('events-loaded-count', `${state.events.length} event${state.events.length === 1 ? '' : 's'}`);
            this.renderEvents();

            if (!state.events.length) {
                state.selectedEventId = null;
                state.tasks = [];
                this.renderSelectedEvent();
                return;
            }

            const selectedExists = state.events.some((event) => Number(event.id) === Number(state.selectedEventId));
            const nextId = selectedExists ? state.selectedEventId : Number(state.events[0].id);
            await this.selectEvent(nextId, false);
        } catch (error) {
            console.error('Failed to load events', error);
            showToast('Unable to load events right now', 'error');
            state.events = [];
            this.renderEvents();
            state.selectedEventId = null;
            state.tasks = [];
            this.renderSelectedEvent();
        }
    },

    renderEvents() {
        const board = document.getElementById('events-board');
        if (!board) return;

        if (!state.events.length) {
            board.innerHTML = '<div class="ops-empty-panel">No events found for the selected filters.</div>';
            return;
        }

        board.innerHTML = state.events.map((event) => {
            const isActive = Number(event.id) === Number(state.selectedEventId);
            const completed = Number(event.completed_tasks || 0);
            const total = Number(event.total_tasks || 0);
            const progress = total ? Math.round((completed / total) * 100) : 0;
            return `
                <article class="ops-event-card ${isActive ? 'is-active' : ''}">
                    <div class="ops-event-card-head">
                        <div>
                            <h4>${escapeHtml(event.title || '')}</h4>
                            <p class="ops-subtle">${escapeHtml(event.event_type || 'Institute Event')} • ${escapeHtml(event.audience || 'General audience')}</p>
                        </div>
                        <span class="ops-stage-pill ${statusClass(event.status)}">${escapeHtml(statusLabel(event.status))}</span>
                    </div>
                    <div class="ops-meta-pills">
                        <span class="ops-pill"><i class="ph ph-calendar"></i> ${escapeHtml(formatDateRange(event.start_date, event.end_date))}</span>
                        <span class="ops-pill"><i class="ph ph-map-pin"></i> ${escapeHtml(event.venue || 'Venue not set')}</span>
                        <span class="ops-pill"><i class="ph ph-user-circle"></i> ${escapeHtml(event.coordinator || 'Coordinator pending')}</span>
                    </div>
                    <div class="ops-progress">
                        <div class="ops-split-line">
                            <span class="ops-subtle">Task completion</span>
                            <strong>${completed} / ${total}</strong>
                        </div>
                        <div class="ops-progress-track">
                            <div class="ops-progress-fill" style="width:${progress}%;"></div>
                        </div>
                    </div>
                    <div class="ops-actions" style="margin-top:12px;">
                        <button class="btn btn-secondary" onclick="schoolEventCalendar.selectEvent(${Number(event.id)})"><i class="ph ph-eye"></i> View</button>
                        <a class="btn btn-primary" href="SchoolEventPlannerManage.html?event_id=${Number(event.id)}"><i class="ph ph-pencil-simple"></i> Manage</a>
                    </div>
                </article>
            `;
        }).join('');
    },

    async selectEvent(id, smooth = true) {
        state.selectedEventId = Number(id);
        this.renderEvents();
        await this.loadTasks(id);
        this.renderSelectedEvent();

        if (smooth) {
            document.getElementById('selected-event-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    },

    async loadTasks(eventId) {
        try {
            const res = await apiClient.get(`/event-planner/events/${eventId}/tasks`);
            state.tasks = res.tasks || [];
        } catch (error) {
            console.error('Failed to load event tasks', error);
            state.tasks = [];
        }
    },

    renderSelectedEvent() {
        const panel = document.getElementById('selected-event-panel');
        const statusNode = document.getElementById('selected-event-status');
        if (!panel || !statusNode) return;

        const event = state.events.find((item) => Number(item.id) === Number(state.selectedEventId));
        if (!event) {
            statusNode.textContent = 'No event';
            panel.className = 'ops-empty-panel';
            panel.innerHTML = 'Select an event from the board to view details.';
            return;
        }

        const completed = Number(event.completed_tasks || 0);
        const total = Number(event.total_tasks || 0);
        const progress = total ? Math.round((completed / total) * 100) : 0;
        const overdueTasks = state.tasks.filter((task) => task.status !== 'done' && task.due_date && isPastDate(task.due_date)).length;

        statusNode.textContent = statusLabel(event.status);
        panel.className = '';
        panel.innerHTML = `
            <div class="ops-split-line">
                <div>
                    <h4 style="margin:0;font-family:'Outfit',sans-serif;font-size:1.12rem;">${escapeHtml(event.title || '')}</h4>
                    <p class="ops-subtle">${escapeHtml(event.event_type || 'Institute Event')} • ${escapeHtml(event.audience || 'General audience')}</p>
                </div>
                <a class="btn btn-primary" href="SchoolEventPlannerManage.html?event_id=${Number(event.id)}"><i class="ph ph-pencil-simple"></i> Edit</a>
            </div>
            <div class="ops-detail-grid">
                <div class="ops-detail-box"><span>Schedule</span><strong>${escapeHtml(formatDateRange(event.start_date, event.end_date))}</strong></div>
                <div class="ops-detail-box"><span>Venue</span><strong>${escapeHtml(event.venue || 'Venue pending')}</strong></div>
                <div class="ops-detail-box"><span>Coordinator</span><strong>${escapeHtml(event.coordinator || 'Not assigned')}</strong></div>
                <div class="ops-detail-box"><span>Budget</span><strong>${escapeHtml(formatCurrency(event.budget))}</strong></div>
            </div>
            <div class="ops-progress">
                <div class="ops-split-line">
                    <span class="ops-subtle">Execution readiness</span>
                    <strong>${progress}%</strong>
                </div>
                <div class="ops-progress-track">
                    <div class="ops-progress-fill" style="width:${progress}%;"></div>
                </div>
                <div class="ops-meta-pills" style="margin-top:10px;">
                    <span class="ops-pill"><i class="ph ph-list-checks"></i> ${completed} done / ${total} tasks</span>
                    <span class="ops-pill"><i class="ph ph-warning-circle"></i> ${overdueTasks} overdue</span>
                </div>
            </div>
            <div class="ops-highlight" style="margin-top:16px;">
                <h4>Description</h4>
                <p>${escapeHtml(event.description || 'No event description yet. Add agenda, guest details, rehearsal plan, or academic purpose from Manage Events.')}</p>
            </div>
            <div class="ops-highlight" style="margin-top:14px;">
                <h4>Checklist Notes</h4>
                <p>${escapeHtml(event.checklist_notes || 'No checklist notes yet. Add stage setup, sound, chief guest, seating, exam hall, transport, or volunteer instructions.')}</p>
            </div>
            <div style="margin-top:16px;">
                <h4 style="margin:0 0 10px;font-family:'Outfit',sans-serif;">Task Desk</h4>
                ${renderTaskList(state.tasks)}
            </div>
        `;
    },

    applyQuerySelection() {
        const params = new URLSearchParams(window.location.search);
        const eventId = Number(params.get('event_id') || 0);
        if (!eventId) return;

        const eventExists = state.events.some((event) => Number(event.id) === eventId);
        if (!eventExists) return;

        this.selectEvent(eventId, false).catch((error) => {
            console.error('Unable to preselect event in viewer', error);
        });
    },
};

function getValue(id) {
    return document.getElementById(id)?.value?.trim() || '';
}

function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = String(value ?? '');
}

function formatDateRange(startDate, endDate) {
    const start = formatDate(startDate);
    const end = formatDate(endDate);
    if (!start && !end) return 'Dates not set';
    if (start && end && start !== end) return `${start} to ${end}`;
    return start || end;
}

function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(date);
}

function formatCurrency(value) {
    const amount = Number(value || 0);
    return `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount)}`;
}

function isPastDate(value) {
    if (!value) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date < today;
}

function statusClass(value) {
    const normalized = String(value || '').toLowerCase();
    if (normalized === 'cancelled') return 'high';
    if (normalized === 'approval') return 'medium';
    return '';
}

function statusLabel(value) {
    const normalized = String(value || 'planning').replace(/_/g, ' ');
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function renderTaskList(tasks) {
    if (!tasks.length) {
        return '<div class="ops-empty-panel">No tasks linked to this event yet.</div>';
    }

    return `<div class="ops-task-list">${tasks.map((task) => `
        <article class="ops-task-card">
            <div class="ops-split-line">
                <div>
                    <strong>${escapeHtml(task.task_title || '')}</strong>
                    <p class="ops-subtle">${escapeHtml(task.owner_name || 'Owner not assigned')}</p>
                </div>
                <span class="ops-stage-pill ${task.status === 'blocked' ? 'high' : task.status === 'in_progress' ? 'medium' : ''}">${escapeHtml(statusLabel(task.status || 'pending'))}</span>
            </div>
            <div class="ops-meta-pills">
                <span class="ops-pill"><i class="ph ph-calendar"></i> ${escapeHtml(formatDate(task.due_date) || 'No due date')}</span>
                ${task.notes ? `<span class="ops-pill"><i class="ph ph-note"></i> ${escapeHtml(task.notes)}</span>` : ''}
            </div>
        </article>
    `).join('')}</div>`;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.schoolEventCalendar = schoolEventCalendar;
