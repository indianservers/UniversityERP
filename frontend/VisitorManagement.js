import { apiClient, applyCurrentDateDefaults, getTodayIsoDate, showToast } from './common/common.js';

const state = {
    editingId: null,
    visitors: [],
    gatePassVisitor: null,
    saving: false,
};

document.addEventListener('DOMContentLoaded', () => visitorManagement.init());

const visitorManagement = {
    async init() {
        applyCurrentDateDefaults('#visitor-date, #visitor-filter-date');
        this.bindEvents();
        await this.refreshAll();
    },

    bindEvents() {
        document.getElementById('visitor-save-btn').addEventListener('click', () => this.saveVisitor());
        document.getElementById('visitor-reset-btn').addEventListener('click', () => this.resetForm());
        document.getElementById('visitor-refresh-btn').addEventListener('click', () => this.loadVisitors());
        document.getElementById('visitor-gate-pass-btn').addEventListener('click', () => this.useCurrentFormForGatePass());
        document.getElementById('visitor-gate-pass-fill-current').addEventListener('click', () => this.useCurrentFormForGatePass());
        document.getElementById('visitor-gate-pass-print').addEventListener('click', () => this.printGatePass());
        document.getElementById('visitor-search').addEventListener('keydown', (event) => {
            if (event.key === 'Enter') this.loadVisitors();
        });
    },

    async refreshAll() {
        await Promise.all([this.loadMeta(), this.loadVisitors()]);
    },

    async loadMeta() {
        const res = await apiClient.get('/visitor-management/meta');
        const counts = res.data?.counts || {};
        document.getElementById('visitor-total').textContent = counts.total ?? 0;
        document.getElementById('visitor-today').textContent = counts.today ?? 0;
        document.getElementById('visitor-inside').textContent = counts.inside ?? 0;
        document.getElementById('visitor-expected').textContent = counts.expected ?? 0;
    },

    async loadVisitors() {
        const params = new URLSearchParams({
            q: getValue('visitor-search'),
            status: getValue('visitor-filter-status'),
            visit_date: getValue('visitor-filter-date'),
        });
        const res = await apiClient.get(`/visitor-management/visitors?${params.toString()}`);
        state.visitors = res.visitors || [];
        this.renderVisitors();
    },

    renderVisitors() {
        const body = document.getElementById('visitors-body');
        if (!state.visitors.length) {
            body.innerHTML = '<tr><td colspan="6" class="ops-empty">No visitor records found.</td></tr>';
            return;
        }
        body.innerHTML = state.visitors.map((visitor) => `
            <tr>
                <td><strong>${escapeHtml(visitor.visitor_name || '')}</strong><br><span class="ops-subtle">${escapeHtml(visitor.mobile_number || '')}</span></td>
                <td>${escapeHtml(visitor.visitor_date || '--')}<br><span class="ops-subtle">${escapeHtml([visitor.in_time, visitor.out_time].filter(Boolean).join(' - ') || '')}</span></td>
                <td>${escapeHtml(visitor.purpose || '--')}</td>
                <td>${escapeHtml(visitor.person_to_meet || '--')}<br><span class="ops-subtle">${escapeHtml(visitor.department || '')}</span></td>
                <td><span class="ops-stage-pill">${escapeHtml(visitor.status || 'expected')}</span></td>
                <td class="ops-actions">
                    <button class="btn btn-secondary" onclick="visitorManagement.editVisitor(${Number(visitor.id)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                    <button class="btn btn-secondary" onclick="visitorManagement.prepareGatePass(${Number(visitor.id)})"><i class="ph ph-identification-card"></i> Gate Pass</button>
                    <button class="btn btn-danger" onclick="visitorManagement.deleteVisitor(${Number(visitor.id)})"><i class="ph ph-trash"></i> Delete</button>
                </td>
            </tr>
        `).join('');
    },

    editVisitor(id) {
        const visitor = state.visitors.find((item) => Number(item.id) === Number(id));
        if (!visitor) return;
        state.editingId = Number(id);
        setValue('visitor-name', visitor.visitor_name);
        setValue('visitor-mobile', visitor.mobile_number);
        setValue('visitor-date', normalizeDate(visitor.visitor_date));
        setValue('visitor-status', visitor.status || 'expected');
        setValue('visitor-in-time', normalizeTime(visitor.in_time));
        setValue('visitor-out-time', normalizeTime(visitor.out_time));
        setValue('visitor-purpose', visitor.purpose);
        setValue('visitor-meet', visitor.person_to_meet);
        setValue('visitor-department', visitor.department);
        setValue('visitor-id-type', visitor.id_type);
        setValue('visitor-id-number', visitor.id_number);
        setValue('visitor-vehicle', visitor.vehicle_number);
        setValue('visitor-badge', visitor.badge_number);
        setValue('visitor-notes', visitor.notes);
        document.getElementById('visitor-form-status').textContent = `Editing visitor #${visitor.id}`;
        this.setGatePassVisitor(visitor);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    async saveVisitor() {
        if (state.saving) return;
        const payload = {
            visitor_name: getValue('visitor-name'),
            mobile_number: getValue('visitor-mobile'),
            visitor_date: getValue('visitor-date'),
            in_time: getValue('visitor-in-time'),
            out_time: getValue('visitor-out-time'),
            purpose: getValue('visitor-purpose'),
            person_to_meet: getValue('visitor-meet'),
            department: getValue('visitor-department'),
            id_type: getValue('visitor-id-type'),
            id_number: getValue('visitor-id-number'),
            vehicle_number: getValue('visitor-vehicle'),
            badge_number: getValue('visitor-badge'),
            status: getValue('visitor-status'),
            notes: getValue('visitor-notes'),
        };
        if (!payload.visitor_name) {
            showToast('Visitor name is required', 'error');
            return;
        }
        state.saving = true;
        const saveButton = document.getElementById('visitor-save-btn');
        saveButton.disabled = true;
        try {
            if (state.editingId) {
                await apiClient.put(`/visitor-management/visitors/${state.editingId}`, payload);
                showToast('Visitor updated');
                state.gatePassVisitor = { ...payload, id: state.editingId };
            } else {
                const res = await apiClient.post('/visitor-management/visitors', payload);
                state.gatePassVisitor = { ...payload, id: res.visitor_id || null };
                showToast('Visitor saved');
            }
            this.setGatePassVisitor(state.gatePassVisitor);
            this.resetForm();
            await this.refreshAll();
        } catch (error) {
            showToast(error.message || 'Unable to save visitor. Your form has been kept.', 'error');
        } finally {
            state.saving = false;
            saveButton.disabled = false;
        }
    },

    async deleteVisitor(id) {
        if (!confirm('Delete this visitor entry?')) return;
        await apiClient.delete(`/visitor-management/visitors/${id}`);
        await this.refreshAll();
    },

    resetForm() {
        state.editingId = null;
        ['visitor-name', 'visitor-mobile', 'visitor-in-time', 'visitor-out-time', 'visitor-purpose', 'visitor-meet', 'visitor-department', 'visitor-id-type', 'visitor-id-number', 'visitor-vehicle', 'visitor-badge', 'visitor-notes'].forEach((id) => setValue(id, ''));
        setValue('visitor-status', 'expected');
        document.getElementById('visitor-form-status').textContent = 'New entry';
        setValue('visitor-date', getTodayIsoDate());
    },

    async prepareGatePass(id) {
        const localVisitor = state.visitors.find((item) => Number(item.id) === Number(id));
        if (localVisitor) {
            this.setGatePassVisitor(localVisitor);
            window.scrollTo({ top: document.body.scrollHeight * 0.45, behavior: 'smooth' });
            return;
        }
        const res = await apiClient.get(`/visitor-management/visitors/${id}`);
        if (res.visitor) {
            this.setGatePassVisitor(res.visitor);
            window.scrollTo({ top: document.body.scrollHeight * 0.45, behavior: 'smooth' });
        }
    },

    useCurrentFormForGatePass() {
        const visitor = {
            id: state.editingId,
            visitor_name: getValue('visitor-name'),
            mobile_number: getValue('visitor-mobile'),
            visitor_date: getValue('visitor-date'),
            in_time: getValue('visitor-in-time'),
            out_time: getValue('visitor-out-time'),
            purpose: getValue('visitor-purpose'),
            person_to_meet: getValue('visitor-meet'),
            department: getValue('visitor-department'),
            id_type: getValue('visitor-id-type'),
            id_number: getValue('visitor-id-number'),
            vehicle_number: getValue('visitor-vehicle'),
            badge_number: getValue('visitor-badge'),
            status: getValue('visitor-status'),
            notes: getValue('visitor-notes'),
        };
        if (!visitor.visitor_name) {
            showToast('Enter or select a visitor first', 'warning');
            return;
        }
        this.setGatePassVisitor(visitor);
        showToast('Gate pass is ready to print');
    },

    setGatePassVisitor(visitor) {
        state.gatePassVisitor = visitor || null;
        const safeVisitor = visitor || {};
        setText('gatepass-visitor-name', safeVisitor.visitor_name || 'Visitor Name');
        setText('gatepass-badge', `Badge: ${safeVisitor.badge_number || '--'}`);
        setText('gatepass-status', `Status: ${safeVisitor.status || '--'}`);
        setText('gatepass-date', `Date: ${safeVisitor.visitor_date || '--'}`);
        setText('gatepass-mobile', safeVisitor.mobile_number || '--');
        setText('gatepass-purpose', safeVisitor.purpose || '--');
        setText('gatepass-host', safeVisitor.person_to_meet || '--');
        setText('gatepass-department', safeVisitor.department || '--');
        setText('gatepass-in-time', safeVisitor.in_time || '--');
        setText('gatepass-out-time', safeVisitor.out_time || '--');
        setText('gatepass-id-proof', [safeVisitor.id_type, safeVisitor.id_number].filter(Boolean).join(' / ') || '--');
        setText('gatepass-vehicle', safeVisitor.vehicle_number || '--');
        setText('gatepass-notes', safeVisitor.notes || 'Carry this pass while inside campus and return it at the gate during exit.');
        document.getElementById('visitor-gate-pass-status').textContent = safeVisitor.visitor_name
            ? `${safeVisitor.visitor_name} gate pass ready`
            : 'No visitor selected';
    },

    printGatePass() {
        if (!state.gatePassVisitor?.visitor_name) {
            showToast('Select or enter a visitor first', 'warning');
            return;
        }
        window.print();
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

function normalizeTime(value) {
    return /^\d{2}:\d{2}$/.test(String(value || '')) ? value : '';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.visitorManagement = visitorManagement;
