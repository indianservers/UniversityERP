import { apiClient, showToast } from './common/common.js';

let state = { leave_types: [], salary_components: [], salary_formulas: [] };

function el(id) {
    return document.getElementById(id);
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function setText(id, value) {
    const node = el(id);
    if (node) node.textContent = value;
}

function boolValue(id) {
    return el(id).value === 'true';
}

function checked(id) {
    return Boolean(el(id).checked);
}

function renderConfig() {
    const leaveTypes = state.leave_types || [];
    const components = state.salary_components || [];
    const formulas = state.salary_formulas || [];
    setText('kpi-leave-types', leaveTypes.length);
    setText('kpi-components', components.length);
    setText('kpi-formulas', formulas.length);
    setText('kpi-ready', leaveTypes.length && components.length && formulas.length ? 'Yes' : 'No');

    el('leave-table').innerHTML = leaveTypes.length ? leaveTypes.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.LeaveType)}</strong><br><small>${escapeHtml(row.Description || '-')}</small></td>
            <td>${escapeHtml(row.DefaultDays ?? 0)}</td>
            <td>
                <span class="faculty-mini-chip ${Number(row.Active || 0) ? 'good' : 'muted'}">${Number(row.Active || 0) ? 'Active' : 'Inactive'}</span>
                <small>${Number(row.IsPaid || 0) ? 'Paid' : 'Unpaid'} | ${Number(row.CarryForward || 0) ? 'Carry forward' : 'No carry'} | ${Number(row.RequiresApproval || 0) ? 'Approval' : 'Auto'}</small>
            </td>
        </tr>
    `).join('') : '<tr><td colspan="3" class="faculty-empty">No leave types configured.</td></tr>';

    el('component-table').innerHTML = components.length ? components.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.ComponentName)}</strong><br><small>${escapeHtml(row.Description || '-')}</small></td>
            <td>${escapeHtml(row.ComponentType)}<br><small>${Number(row.Taxable || 0) ? 'Taxable' : 'Non-taxable'}</small></td>
            <td>${escapeHtml(row.CalculationType)}<br><small>Default ${escapeHtml(row.DefaultValue ?? 0)} | ${Number(row.Active || 0) ? 'Active' : 'Inactive'}</small></td>
        </tr>
    `).join('') : '<tr><td colspan="3" class="faculty-empty">No salary components configured.</td></tr>';

    el('formula-table').innerHTML = formulas.length ? formulas.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.FormulaName)}</strong><br><small>${escapeHtml(row.FormulaKey)}</small></td>
            <td>${escapeHtml(row.FormulaText)}<br><small>${escapeHtml(row.Description || row.AppliesTo || '-')}</small></td>
            <td><span class="faculty-mini-chip ${Number(row.Active || 0) ? 'good' : 'muted'}">${Number(row.Active || 0) ? 'Active' : 'Inactive'}</span></td>
        </tr>
    `).join('') : '<tr><td colspan="3" class="faculty-empty">No formulas configured.</td></tr>';
}

async function loadConfig() {
    state = await apiClient.get('/faculty-hrm/hr-config');
    renderConfig();
}

async function saveLeaveType() {
    const leaveType = el('leave-name').value.trim();
    if (!leaveType) {
        showToast('Enter leave type.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/leaves/config/types', {
        leave_type: leaveType,
        default_days: Number(el('leave-days').value || 0),
        is_paid: checked('leave-paid'),
        carry_forward: checked('leave-carry'),
        requires_approval: checked('leave-approval'),
        active: boolValue('leave-status'),
        description: el('leave-desc').value.trim() || null,
    });
    showToast('Leave setup saved.', 'success');
    await loadConfig();
}

async function saveComponent() {
    const componentName = el('component-name').value.trim();
    if (!componentName) {
        showToast('Enter salary component name.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/hr-config/salary-components', {
        component_name: componentName,
        component_type: el('component-type').value,
        calculation_type: el('component-calc').value,
        default_value: Number(el('component-value').value || 0),
        active: boolValue('component-active'),
        taxable: boolValue('component-taxable'),
        description: el('component-desc').value.trim() || null,
    });
    showToast('Salary component saved.', 'success');
    await loadConfig();
}

async function saveFormula() {
    const formulaName = el('formula-name').value.trim();
    const formulaKey = el('formula-key').value.trim();
    const formulaText = el('formula-text').value.trim();
    if (!formulaName || !formulaKey || !formulaText) {
        showToast('Enter formula name, key, and formula.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/hr-config/formulas', {
        formula_name: formulaName,
        formula_key: formulaKey,
        formula_text: formulaText,
        applies_to: el('formula-applies').value.trim() || 'All Faculty',
        active: boolValue('formula-active'),
        description: el('formula-desc').value.trim() || null,
    });
    showToast('Salary formula saved.', 'success');
    await loadConfig();
}

function bindEvents() {
    el('hrsetup-refresh-btn').addEventListener('click', loadConfig);
    el('leave-save-btn').addEventListener('click', saveLeaveType);
    el('component-save-btn').addEventListener('click', saveComponent);
    el('formula-save-btn').addEventListener('click', saveFormula);
}

bindEvents();
loadConfig().catch((error) => showToast(error.message || 'Failed to load HRM setup.', 'error'));
