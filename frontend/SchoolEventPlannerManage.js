import { apiClient, showToast } from './common/common.js';

const state = {
    editingEventId: null,
    selectedEventId: null,
    editingTaskId: null,
    events: [],
    tasks: [],
};

const EVENT_TEMPLATES = {
    independence: {
        title: 'Independence Day Celebration',
        event_type: 'National Day',
        audience: 'Whole Institute',
        status: 'planning',
        venue: 'Campus Ground',
        coordinator: 'Cultural Coordinator',
        budget: 15000,
        description: 'Flag hoisting, patriotic songs, speeches, cultural performances, and guest welcome.',
        checklist_notes: 'Flag arrangement, sound system, stage, chief guest seating, student lineup, refreshments, discipline duty',
    },
    'annual-day': {
        title: 'Annual Day Function',
        event_type: 'Annual Day',
        audience: 'Whole Institute',
        status: 'planning',
        venue: 'Main Auditorium',
        coordinator: 'Event Committee Lead',
        budget: 85000,
        description: 'Annual celebrations with performances, awards, chief guest address, and parent audience management.',
        checklist_notes: 'Invitations, stage decor, lighting, costumes, rehearsal slots, seating plan, anchors, photography',
    },
    ptm: {
        title: 'Parent Teacher Meeting',
        event_type: 'Parent Teacher Meeting',
        audience: 'Parents',
        status: 'planning',
        venue: 'Academic Block',
        coordinator: 'Academic Incharge',
        budget: 5000,
        description: 'Class-wise parent interaction, progress review, counselling support, and fee or attendance follow-up.',
        checklist_notes: 'Teacher seating, report card readiness, sign-in desk, class schedule display, counselling table',
    },
    farewell: {
        title: 'Farewell Ceremony',
        event_type: 'Farewell',
        audience: 'Senior Wing',
        status: 'planning',
        venue: 'Institute Hall',
        coordinator: 'Senior Wing Coordinator',
        budget: 30000,
        description: 'Farewell for outgoing students with speeches, memory wall, photo moments, and student performances.',
        checklist_notes: 'Decoration, photo area, mementos, refreshments, anchor list, seating, invitation flow',
    },
    'exam-week': {
        title: 'Examination Week',
        event_type: 'Examination',
        audience: 'Selected Class / Section',
        status: 'planning',
        venue: 'Exam Block',
        coordinator: 'Examination Incharge',
        budget: 10000,
        description: 'Exam scheduling, hall preparation, invigilation readiness, material handling, and student discipline control.',
        checklist_notes: 'Hall allotment, invigilators, timetable display, stationery, attendance sheets, question paper movement',
    },
};

document.addEventListener('DOMContentLoaded', () => schoolEventPlannerManage.init());

const schoolEventPlannerManage = {
    async init() {
        this.bindEvents();
        await this.refreshAll();
        this.applyQuerySelection();
    },

    bindEvents() {
        document.getElementById('event-save-btn')?.addEventListener('click', () => this.saveEvent());
        document.getElementById('event-reset-btn')?.addEventListener('click', () => this.resetEventForm());
        document.getElementById('task-save-btn')?.addEventListener('click', () => this.saveTask());
        document.getElementById('event-refresh-btn')?.addEventListener('click', () => this.loadEvents());
        document.getElementById('event-search')?.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') this.loadEvents();
        });
        document.getElementById('event-filter-status')?.addEventListener('change', () => this.loadEvents());
        document.getElementById('event-filter-month')?.addEventListener('change', () => this.loadEvents());

        document.querySelectorAll('[data-template]').forEach((button) => {
            button.addEventListener('click', () => this.applyTemplate(button.getAttribute('data-template')));
        });
    },

    async refreshAll() {
        await Promise.all([this.loadMeta(), this.loadEvents()]);
    },

    async loadMeta() {
        const res = await apiClient.get('/event-planner/meta');
        const counts = res.data?.counts || {};
        setText('event-total', counts.events ?? 0);
        setText('event-pipeline', counts.pipeline ?? 0);
        setText('event-upcoming', counts.upcoming ?? 0);
        setText('event-overdue', counts.overdue_tasks ?? 0);
    },

    async loadEvents() {
        const params = new URLSearchParams({
            q: getValue('event-search'),
            status: getValue('event-filter-status'),
            month: getValue('event-filter-month'),
        });
        const res = await apiClient.get(`/event-planner/events?${params.toString()}`);
        state.events = res.events || [];
        this.renderEvents();
    },

    renderEvents() {
        const body = document.getElementById('events-body');
        if (!body) return;

        if (!state.events.length) {
            body.innerHTML = '<tr><td colspan="6" class="ops-empty">No events found.</td></tr>';
            return;
        }

        body.innerHTML = state.events.map((event) => `
            <tr>
                <td><strong>${escapeHtml(event.title || '')}</strong><br><span class="ops-subtle">${escapeHtml(event.event_type || '')}</span></td>
                <td>${escapeHtml(event.start_date || '--')}<br><span class="ops-subtle">${escapeHtml(event.end_date || '')}</span></td>
                <td>${escapeHtml(event.venue || '--')}<br><span class="ops-subtle">${escapeHtml(event.audience || '')}</span></td>
                <td>${escapeHtml(event.coordinator || '--')}<br><span class="ops-stage-pill">${escapeHtml(event.status || 'planning')}</span></td>
                <td>${Number(event.completed_tasks || 0)} / ${Number(event.total_tasks || 0)}</td>
                <td class="ops-actions">
                    <button class="btn btn-secondary" onclick="schoolEventPlannerManage.editEvent(${Number(event.id)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                    <button class="btn btn-secondary" onclick="schoolEventPlannerManage.selectEvent(${Number(event.id)})"><i class="ph ph-list-checks"></i> Tasks</button>
                    <a class="btn btn-secondary" href="SchoolEventPlanner.html?event_id=${Number(event.id)}"><i class="ph ph-eye"></i> View</a>
                    <button class="btn btn-danger" onclick="schoolEventPlannerManage.deleteEvent(${Number(event.id)})"><i class="ph ph-trash"></i> Delete</button>
                </td>
            </tr>
        `).join('');
    },

    applyTemplate(templateKey) {
        const template = EVENT_TEMPLATES[templateKey];
        if (!template) return;

        state.editingEventId = null;
        setValue('event-title', template.title);
        setValue('event-type', template.event_type);
        setValue('event-audience', template.audience);
        setValue('event-status', template.status);
        setValue('event-venue', template.venue);
        setValue('event-coordinator', template.coordinator);
        setValue('event-budget', template.budget);
        setValue('event-description', template.description);
        setValue('event-checklist', template.checklist_notes);
        setText('event-form-status', `Template: ${template.title}`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    editEvent(id) {
        const event = state.events.find((item) => Number(item.id) === Number(id));
        if (!event) return;
        state.editingEventId = Number(id);
        setValue('event-title', event.title);
        setValue('event-type', event.event_type);
        setValue('event-audience', event.audience);
        setValue('event-status', event.status || 'planning');
        setValue('event-start-date', normalizeDate(event.start_date));
        setValue('event-end-date', normalizeDate(event.end_date));
        setValue('event-venue', event.venue);
        setValue('event-coordinator', event.coordinator);
        setValue('event-budget', event.budget ?? '');
        setValue('event-description', event.description);
        setValue('event-checklist', event.checklist_notes);
        setText('event-form-status', `Editing ${event.title}`);
        setViewLink(event.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    async selectEvent(id) {
        state.selectedEventId = Number(id);
        const event = state.events.find((item) => Number(item.id) === Number(id));
        setText('task-selected-event', event ? event.title : `Event ${id}`);
        setViewLink(id);
        await this.loadTasks(id);
    },

    async loadTasks(id) {
        const res = await apiClient.get(`/event-planner/events/${id}/tasks`);
        state.tasks = res.tasks || [];
        this.renderTasks();
    },

    renderTasks() {
        const body = document.getElementById('tasks-body');
        if (!body) return;

        if (!state.tasks.length) {
            body.innerHTML = '<tr><td colspan="5" class="ops-empty">No tasks for the selected event.</td></tr>';
            return;
        }

        body.innerHTML = state.tasks.map((task) => `
            <tr>
                <td>${escapeHtml(task.task_title || '')}<br><span class="ops-subtle">${escapeHtml(task.notes || '')}</span></td>
                <td>${escapeHtml(task.owner_name || '--')}</td>
                <td>${escapeHtml(task.due_date || '--')}</td>
                <td><span class="ops-stage-pill">${escapeHtml(task.status || 'pending')}</span></td>
                <td class="ops-actions">
                    <button class="btn btn-secondary" onclick="schoolEventPlannerManage.editTask(${Number(task.id)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                    <button class="btn btn-danger" onclick="schoolEventPlannerManage.deleteTask(${Number(task.id)})"><i class="ph ph-trash"></i> Delete</button>
                </td>
            </tr>
        `).join('');
    },

    editTask(id) {
        const task = state.tasks.find((item) => Number(item.id) === Number(id));
        if (!task) return;
        state.editingTaskId = Number(id);
        setValue('task-title', task.task_title);
        setValue('task-owner', task.owner_name);
        setValue('task-due-date', normalizeDate(task.due_date));
        setValue('task-status', task.status || 'pending');
        setValue('task-notes', task.notes);
    },

    async saveEvent() {
        const payload = {
            title: getValue('event-title'),
            event_type: getValue('event-type'),
            audience: getValue('event-audience'),
            start_date: getValue('event-start-date'),
            end_date: getValue('event-end-date'),
            venue: getValue('event-venue'),
            coordinator: getValue('event-coordinator'),
            budget: Number(getValue('event-budget') || 0),
            status: getValue('event-status'),
            description: getValue('event-description'),
            checklist_notes: getValue('event-checklist'),
        };

        if (!payload.title) {
            showToast('Event title is required', 'error');
            return;
        }

        if (!payload.event_type) {
            showToast('Select an event type', 'error');
            return;
        }

        if (state.editingEventId) {
            await apiClient.put(`/event-planner/events/${state.editingEventId}`, payload);
            showToast('Event updated');
            setViewLink(state.editingEventId);
        } else {
            const response = await apiClient.post('/event-planner/events', payload);
            state.selectedEventId = Number(response.event_id || 0) || null;
            showToast('Event saved');
            if (state.selectedEventId) setViewLink(state.selectedEventId);
        }

        this.resetEventForm(false);
        await this.refreshAll();

        if (state.selectedEventId) {
            await this.selectEvent(state.selectedEventId);
        }
    },

    async saveTask() {
        if (!state.selectedEventId) {
            showToast('Select an event first', 'error');
            return;
        }

        const payload = {
            task_title: getValue('task-title'),
            owner_name: getValue('task-owner'),
            due_date: getValue('task-due-date'),
            status: getValue('task-status'),
            notes: getValue('task-notes'),
        };

        if (!payload.task_title) {
            showToast('Task title is required', 'error');
            return;
        }

        if (state.editingTaskId) {
            await apiClient.put(`/event-planner/tasks/${state.editingTaskId}`, payload);
            showToast('Task updated');
        } else {
            await apiClient.post(`/event-planner/events/${state.selectedEventId}/tasks`, payload);
            showToast('Task added');
        }

        state.editingTaskId = null;
        resetTaskForm();
        await this.refreshAll();
        await this.selectEvent(state.selectedEventId);
    },

    async deleteEvent(id) {
        if (!confirm('Delete this event and its tasks?')) return;
        await apiClient.delete(`/event-planner/events/${id}`);
        await this.refreshAll();
        if (state.selectedEventId === Number(id)) {
            state.selectedEventId = null;
            state.tasks = [];
            this.renderTasks();
            setText('task-selected-event', 'No event selected');
            setViewLink(null);
        }
    },

    async deleteTask(id) {
        if (!confirm('Delete this task?')) return;
        await apiClient.delete(`/event-planner/tasks/${id}`);
        if (state.selectedEventId) {
            await this.selectEvent(state.selectedEventId);
        }
        await this.refreshAll();
    },

    resetEventForm(resetViewLink = true) {
        state.editingEventId = null;
        ['event-title', 'event-type', 'event-audience', 'event-start-date', 'event-end-date', 'event-venue', 'event-coordinator', 'event-budget', 'event-description', 'event-checklist'].forEach((id) => setValue(id, ''));
        setValue('event-status', 'planning');
        setText('event-form-status', 'New event');
        if (resetViewLink) setViewLink(state.selectedEventId);
    },

    applyQuerySelection() {
        const params = new URLSearchParams(window.location.search);
        const eventId = Number(params.get('event_id') || 0);
        if (!eventId) return;
        const run = async () => {
            await this.selectEvent(eventId);
            this.editEvent(eventId);
        };
        run().catch((error) => {
            console.error('Unable to preselect event from query', error);
        });
    },
};

function getValue(id) {
    return document.getElementById(id)?.value?.trim() || '';
}

function setValue(id, value) {
    const node = document.getElementById(id);
    if (node) node.value = value || '';
}

function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value || '';
}

function normalizeDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : '';
}

function resetTaskForm() {
    ['task-title', 'task-owner', 'task-due-date', 'task-notes'].forEach((id) => setValue(id, ''));
    setValue('task-status', 'pending');
}

function setViewLink(eventId) {
    const node = document.getElementById('event-open-view-btn');
    if (!node) return;
    node.href = eventId ? `SchoolEventPlanner.html?event_id=${Number(eventId)}` : 'SchoolEventPlanner.html';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.schoolEventPlannerManage = schoolEventPlannerManage;
