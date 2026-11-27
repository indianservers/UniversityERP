import { apiClient, showToast } from './common/common.js';

let currentPreview = null;
let currentRegisterRows = [];
let currentSlip = null;
let salaryHistory = [];

function $(id) {
    return document.getElementById(id);
}

function setText(id, value) {
    const node = $(id);
    if (node) node.textContent = value ?? '0';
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

function money(value) {
    return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function statusChip(status = 'Draft') {
    const normalized = String(status || 'Draft');
    const cls = normalized === 'Paid' || normalized === 'Approved'
        ? 'good'
        : normalized === 'On Hold' || normalized === 'Needs Review'
            ? 'warning'
            : 'muted';
    return `<span class="faculty-mini-chip ${cls}">${escapeHtml(normalized)}</span>`;
}

function getSelectedFacultyLabel() {
    const select = $('fp-faculty');
    return select?.selectedOptions?.[0]?.textContent || select?.value || '-';
}

function runAction(action) {
    return async (event) => {
        event?.preventDefault?.();
        try {
            await action(event);
        } catch (error) {
            console.error(error);
            showToast(error.message || 'Payroll action failed.', 'error');
        }
    };
}

function downloadText(filename, content, type = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
}

function downloadCsv(filename, rows) {
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    downloadText(filename, csv, 'text/csv;charset=utf-8');
}

function openPrintable(title, html) {
    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
        showToast('Allow popups to print or download payslip.', 'warning');
        return;
    }
    win.document.write(`<!doctype html>
        <html><head><title>${escapeHtml(title)}</title>
        <style>
            body{font-family:Inter,Arial,sans-serif;margin:24px;color:#172033}
            .slip{max-width:820px;margin:auto;border:1px solid #dbe3ef;border-radius:12px;padding:24px}
            h1,h2,p{margin:0}.muted{color:#64748b}.top{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #2563eb;padding-bottom:14px;margin-bottom:16px}
            table{width:100%;border-collapse:collapse;margin-top:16px}th,td{padding:10px;border:1px solid #dbe3ef;text-align:left}th{background:#eff6ff}
            .total{font-size:22px;font-weight:800;color:#0f766e}.actions{margin:18px auto;max-width:820px;text-align:right}
            button{padding:10px 16px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:800}
            @media print{.actions{display:none}body{margin:0}.slip{border:0}}
        </style></head><body>${html}</body></html>`);
    win.document.close();
    win.focus();
}

function buildPayslipHtml(slip = currentSlip) {
    if (!slip) return '';
    const breakdown = slip.breakdown || {};
    const faculty = breakdown.faculty || {};
    const preview = breakdown.payroll_preview || {};
    return `
        <div class="slip">
            <div class="top">
                <div>
                    <h1>Faculty Salary Slip</h1>
                    <p class="muted">${escapeHtml(slip.SalaryMonth)} | ${escapeHtml(slip.PayrollStatus || 'Draft')}</p>
                </div>
                <div>
                    <h2>${escapeHtml(faculty.FullName || faculty.full_name || getSelectedFacultyLabel())}</h2>
                    <p class="muted">${escapeHtml(slip.FacultyID)} | ${escapeHtml(preview.department || faculty.department || '-')}</p>
                </div>
            </div>
            <table>
                <tr><th>Basic Pay</th><td>${money(slip.BasicPay)}</td><th>Additions</th><td>${money(slip.TotalAdditions)}</td></tr>
                <tr><th>Increments</th><td>${money(slip.TotalIncrements)}</td><th>Deductions</th><td>${money(slip.TotalDeductions)}</td></tr>
                <tr><th>Gross Pay</th><td>${money(slip.GrossPay)}</td><th>Net Pay</th><td class="total">${money(slip.NetPay)}</td></tr>
                <tr><th>Payment Mode</th><td>${escapeHtml(slip.PaymentMode || '-')}</td><th>Reference</th><td>${escapeHtml(slip.PaymentReference || '-')}</td></tr>
                <tr><th>Paid On</th><td>${escapeHtml(slip.PaidOn || '-')}</td><th>Remarks</th><td>${escapeHtml(slip.Remarks || '-')}</td></tr>
            </table>
            <table>
                <tr><th>Attendance / Leave Impact</th><td>LOP ${escapeHtml(preview.lop_days || 0)} day(s), late beyond allowed ${escapeHtml(preview.late_beyond_allowed || 0)}, missing punches ${escapeHtml(preview.missing_punches || 0)}</td></tr>
                <tr><th>Generated</th><td>${escapeHtml(slip.GeneratedOn || '-')} by ${escapeHtml(slip.GeneratedBy || '-')}</td></tr>
                <tr><th>Approved</th><td>${escapeHtml(slip.ApprovedOn || '-')} by ${escapeHtml(slip.ApprovedBy || '-')}</td></tr>
            </table>
        </div>
        <div class="actions"><button onclick="window.print()">Print / Save PDF</button></div>
    `;
}

async function loadMeta() {
    const meta = await apiClient.get('/faculty-hrm/meta');
    const options = (meta.faculty || []).map((row) => `<option value="${escapeHtml(row.Facultyid)}">${escapeHtml(row.FullName || row.Facultyid)} (${escapeHtml(row.Facultyid)})</option>`).join('');
    $('fp-faculty').innerHTML = `<option value="">Select Faculty</option>${options}`;
    const today = meta.today || new Date().toISOString().slice(0, 10);
    $('fpincr-date').value = today;
    $('fpslip-month').value = today.slice(0, 7);
    $('fp-paid-on').value = today;
}

function clearOperationPanel() {
    currentSlip = null;
    $('fp-status').value = 'Draft';
    $('fp-payment-mode').value = '';
    $('fp-payment-ref').value = '';
    $('fp-hold-reason').value = '';
    $('fp-lock-month').checked = false;
    $('fp-audit-list').innerHTML = '<div class="faculty-empty">Generate or select a salary slip to view audit details.</div>';
}

function fillOperationPanel(slip) {
    currentSlip = slip || null;
    if (!slip) {
        clearOperationPanel();
        return;
    }
    $('fp-status').value = slip.PayrollStatus || 'Draft';
    $('fp-payment-mode').value = slip.PaymentMode || '';
    $('fp-payment-ref').value = slip.PaymentReference || '';
    $('fp-paid-on').value = slip.PaidOn || '';
    $('fp-hold-reason').value = slip.HoldReason || '';
    $('fp-lock-month').checked = Boolean(Number(slip.IsLocked || 0));
    $('fp-audit-list').innerHTML = `
        <div class="faculty-list-item"><strong>Generated</strong><small>${escapeHtml(slip.GeneratedOn || '-')} by ${escapeHtml(slip.GeneratedBy || '-')}</small></div>
        <div class="faculty-list-item"><strong>Approved</strong><small>${escapeHtml(slip.ApprovedOn || '-')} by ${escapeHtml(slip.ApprovedBy || '-')}</small></div>
        <div class="faculty-list-item"><strong>Paid</strong><small>${escapeHtml(slip.PaidOn || '-')} via ${escapeHtml(slip.PaymentMode || '-')} | ${escapeHtml(slip.PaymentReference || '-')} | by ${escapeHtml(slip.PaidBy || '-')}</small></div>
        <div class="faculty-list-item"><strong>Lock</strong><small>${Number(slip.IsLocked || 0) ? 'Locked' : 'Unlocked'} ${slip.HoldReason ? `| ${escapeHtml(slip.HoldReason)}` : ''}</small></div>
        <div class="faculty-list-item"><strong>Last Updated</strong><small>${escapeHtml(slip.UpdatedOn || '-')} by ${escapeHtml(slip.UpdatedBy || '-')}</small></div>
    `;
}

async function loadSlipDetail(month = $('fpslip-month').value) {
    const facultyId = $('fp-faculty').value;
    if (!facultyId || !month) return null;
    try {
        const data = await apiClient.get(`/faculty-hrm/payroll/slips/detail?faculty_id=${encodeURIComponent(facultyId)}&salary_month=${encodeURIComponent(month)}`);
        fillOperationPanel(data.slip);
        return data.slip;
    } catch (_) {
        clearOperationPanel();
        return null;
    }
}

async function loadSnapshot() {
    const facultyId = $('fp-faculty').value;
    if (!facultyId) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    const data = await apiClient.get(`/faculty-hrm/payroll/${encodeURIComponent(facultyId)}`);
    setText('fp-additions-total', money(data.totals?.additions ?? 0));
    setText('fp-deductions-total', money(data.totals?.deductions ?? 0));
    setText('fp-net-total', money(data.totals?.net_adjustment ?? 0));
    setText('fp-increments-total', money(data.totals?.increments ?? 0));
    setText('fp-paid-leave-days', data.leave_payroll?.paid_leave_days ?? 0);
    setText('fp-lop-days', data.leave_payroll?.lop_days ?? 0);

    const maxRows = Math.max(data.additions?.length || 0, data.deductions?.length || 0);
    $('fp-heads-body').innerHTML = maxRows
        ? Array.from({ length: maxRows }).map((_, index) => `
            <tr><td>${escapeHtml(data.additions?.[index]?.AdditionsID || '-')}</td><td>${money(data.additions?.[index]?.Amount)}</td><td>${escapeHtml(data.deductions?.[index]?.DeductionID || '-')}</td><td>${money(data.deductions?.[index]?.Amount)}</td></tr>
        `).join('')
        : `<tr><td colspan="4" class="faculty-empty">No additions or deductions recorded yet.</td></tr>`;

    $('fp-increments-body').innerHTML = (data.increments || []).length
        ? data.increments.map((row) => `<tr><td>${escapeHtml(row.On_Date || '-')}</td><td>${money(row.Amount)}</td></tr>`).join('')
        : `<tr><td colspan="2" class="faculty-empty">No increments recorded yet.</td></tr>`;

    await loadSalaryHistory();
    await loadPayrollPreview();
}

function renderPayrollPreview(row) {
    currentPreview = row || null;
    setText('fp-paid-leave-days', row?.leave_days ?? 0);
    setText('fp-lop-days', row?.lop_days ?? 0);
    setText('fp-increments-total', money(row?.increments ?? 0));
    $('fp-preview-kpis').innerHTML = row ? `
        <div class="faculty-mini-card"><strong>${money(row.payroll_gross)}</strong><small>Gross salary</small></div>
        <div class="faculty-mini-card"><strong>${money(row.total_deductions)}</strong><small>Total deductions</small></div>
        <div class="faculty-mini-card"><strong>${money(row.net_pay)}</strong><small>Net salary</small></div>
        <div class="faculty-mini-card"><strong>${escapeHtml(row.operation_status || row.payroll_status || 'Ready')}</strong><small>Payroll status</small></div>
    ` : `
        <div class="faculty-mini-card"><strong>-</strong><small>Gross salary</small></div>
        <div class="faculty-mini-card"><strong>-</strong><small>Total deductions</small></div>
        <div class="faculty-mini-card"><strong>-</strong><small>Net salary</small></div>
        <div class="faculty-mini-card"><strong>Select Faculty</strong><small>Payroll status</small></div>
    `;
    $('fp-preview-breakup').innerHTML = row ? `
        <div class="faculty-list-item"><strong>Salary from HR Setup</strong><small>Basic ${money(row.basic_pay)}, HRA ${money(row.hra)}, TA ${money(row.ta)}, DA ${money(row.da)}, Other ${money(row.other_allowance)}</small></div>
        <div class="faculty-list-item"><strong>Additions</strong><small>Manual ${money(row.manual_additions)}, increments ${money(row.increments)}</small></div>
        <div class="faculty-list-item"><strong>Deductions</strong><small>Attendance/LOP/late ${money(row.attendance_deduction)}, manual ${money(row.manual_deductions)}</small></div>
        <div class="faculty-list-item"><strong>Attendance Impact</strong><small>LOP ${escapeHtml(row.lop_days || 0)} day(s), late beyond allowed ${escapeHtml(row.late_beyond_allowed || 0)}, missing punches ${escapeHtml(row.missing_punches || 0)}</small></div>
    ` : '<div class="faculty-empty">Load a faculty payroll preview to see breakup.</div>';
    const issues = row?.issues || [];
    $('fp-preview-issues').innerHTML = row ? (
        issues.length ? issues.map((issue) => `<div class="faculty-list-item faculty-attention-item warning"><strong>Needs Review</strong><small>${escapeHtml(issue)}</small></div>`).join('') : '<div class="faculty-list-item"><strong>Ready for Payroll</strong><small>No blocking HR issues found for this preview.</small></div>'
    ) : '<div class="faculty-empty">No preview loaded.</div>';
}

async function loadPayrollPreview() {
    const facultyId = $('fp-faculty').value;
    const month = $('fpslip-month').value || new Date().toISOString().slice(0, 7);
    if (!facultyId) {
        renderPayrollPreview(null);
        clearOperationPanel();
        return;
    }
    const data = await apiClient.get(`/faculty-hrm/payroll-preview/monthly?month=${encodeURIComponent(month)}&faculty_id=${encodeURIComponent(facultyId)}`);
    renderPayrollPreview((data.rows || [])[0] || null);
    await loadSlipDetail(month);
}

function usePreviewForSlip() {
    if (!currentPreview) {
        showToast('Preview payroll first.', 'error');
        return;
    }
    if (currentPreview.is_locked) {
        showToast('This payroll month is locked. Unlock before changing slip values.', 'warning');
        return;
    }
    $('fpslip-basic').value = currentPreview.basic_pay || 0;
    const issueNote = (currentPreview.issues || []).length ? ` | Review: ${(currentPreview.issues || []).join(', ')}` : '';
    $('fpslip-remarks').value = `Generated from HRM payroll preview${issueNote}`;
    showToast('Preview values copied to salary slip form.', 'success');
}

function renderDepartmentSummary(rows) {
    const departments = new Map();
    rows.forEach((row) => {
        const key = row.department || 'Not Set';
        const item = departments.get(key) || { count: 0, gross: 0, deductions: 0, net: 0, generated: 0, issues: 0 };
        item.count += 1;
        item.gross += Number(row.payroll_gross || 0);
        item.deductions += Number(row.total_deductions || 0);
        item.net += Number(row.net_pay || 0);
        item.generated += row.generated_slip ? 1 : 0;
        item.issues += (row.issues || []).length ? 1 : 0;
        departments.set(key, item);
    });
    $('fp-department-body').innerHTML = departments.size ? [...departments.entries()].map(([department, item]) => `
        <tr><td>${escapeHtml(department)}</td><td>${item.count}</td><td>${money(item.gross)}</td><td>${money(item.deductions)}</td><td><strong>${money(item.net)}</strong></td><td>${item.generated}</td><td>${item.issues}</td></tr>
    `).join('') : '<tr><td colspan="7" class="faculty-empty">Load register to view department totals.</td></tr>';
}

function renderPayrollRegister(rows) {
    currentRegisterRows = rows || [];
    $('fp-register-body').innerHTML = currentRegisterRows.length ? currentRegisterRows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.faculty_name || '-')}</strong><br><small>${escapeHtml(row.faculty_id || '-')} | ${escapeHtml(row.department || '-')}</small></td>
            <td>${statusChip(row.payroll_status || '-')}</td>
            <td>${statusChip(row.operation_status || 'Draft')}</td>
            <td>${money(row.payroll_gross)}</td>
            <td>${money(row.manual_additions)}</td>
            <td>${money(row.increments)}</td>
            <td>${money(row.total_deductions)}</td>
            <td><strong>${money(row.net_pay)}</strong></td>
            <td>${escapeHtml(row.payment_mode || '-')}<br><small>${escapeHtml(row.payment_reference || '')}</small></td>
            <td>${row.is_locked ? '<span class="faculty-mini-chip warning">Locked</span>' : '<span class="faculty-mini-chip muted">Open</span>'}</td>
            <td>${(row.issues || []).length ? `<span class="faculty-mini-chip warning">${escapeHtml((row.issues || []).join(', '))}</span>` : '<span class="faculty-mini-chip good">Clear</span>'}</td>
        </tr>
    `).join('') : '<tr><td colspan="11" class="faculty-empty">No payroll register rows loaded.</td></tr>';
    renderDepartmentSummary(currentRegisterRows);
}

async function loadPayrollRegister() {
    const month = $('fpslip-month').value || new Date().toISOString().slice(0, 7);
    const data = await apiClient.get(`/faculty-hrm/payroll-preview/monthly?month=${encodeURIComponent(month)}`);
    renderPayrollRegister(data.rows || []);
    showToast('Payroll register loaded.', 'success');
}

function registerRowsForExport() {
    return [
        ['Faculty ID', 'Name', 'Department', 'Preview Status', 'Approval Status', 'Gross', 'Manual Additions', 'Increments', 'Deductions', 'Net Pay', 'Payment Mode', 'Reference', 'Paid On', 'Locked', 'Issues'],
        ...currentRegisterRows.map((row) => [
            row.faculty_id,
            row.faculty_name,
            row.department,
            row.payroll_status,
            row.operation_status,
            row.payroll_gross,
            row.manual_additions,
            row.increments,
            row.total_deductions,
            row.net_pay,
            row.payment_mode,
            row.payment_reference,
            row.paid_on,
            row.is_locked ? 'Yes' : 'No',
            (row.issues || []).join('; '),
        ]),
    ];
}

function exportPayrollRegister() {
    const month = $('fpslip-month').value || new Date().toISOString().slice(0, 7);
    downloadCsv(`faculty-payroll-register-${month}.csv`, registerRowsForExport());
}

function exportPayrollExcel() {
    const month = $('fpslip-month').value || new Date().toISOString().slice(0, 7);
    const rows = registerRowsForExport();
    const html = `<table>${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</table>`;
    downloadText(`faculty-payroll-register-${month}.xls`, html, 'application/vnd.ms-excel;charset=utf-8');
}

function exportPayrollPdf() {
    const month = $('fpslip-month').value || new Date().toISOString().slice(0, 7);
    const rows = registerRowsForExport();
    const html = `<div class="slip"><h1>Faculty Payroll Register</h1><p class="muted">${escapeHtml(month)}</p><table>${rows.map((row, index) => `<tr>${row.map((cell) => index ? `<td>${escapeHtml(cell)}</td>` : `<th>${escapeHtml(cell)}</th>`).join('')}</tr>`).join('')}</table></div><div class="actions"><button onclick="window.print()">Print / Save PDF</button></div>`;
    openPrintable(`Faculty Payroll Register ${month}`, html);
}

async function loadSalaryHistory() {
    const facultyId = $('fp-faculty').value;
    if (!facultyId) return;
    const data = await apiClient.get(`/faculty-hrm/payroll/slips/history?faculty_id=${encodeURIComponent(facultyId)}`);
    salaryHistory = data.history || [];
    $('fpslip-history-body').innerHTML = salaryHistory.length
        ? salaryHistory.map((row) => `
            <tr>
                <td>${escapeHtml(row.SalaryMonth || '-')}</td>
                <td>${statusChip(row.PayrollStatus)}</td>
                <td>${money(row.BasicPay)}</td>
                <td>${money(row.TotalAdditions)}</td>
                <td>${money(row.TotalDeductions)}</td>
                <td>${money(row.TotalIncrements)}</td>
                <td>${money(row.GrossPay)}</td>
                <td><strong>${money(row.NetPay)}</strong></td>
                <td>${escapeHtml(row.PaymentMode || '-')}<br><small>${escapeHtml(row.PaymentReference || '')}</small></td>
                <td>${escapeHtml(row.Remarks || '-')}</td>
                <td>${escapeHtml(row.GeneratedOn || '-')}</td>
                <td><button class="faculty-mini-chip" type="button" data-slip-month="${escapeHtml(row.SalaryMonth)}">Open</button></td>
            </tr>
        `).join('')
        : `<tr><td colspan="12" class="faculty-empty">No salary slips generated yet.</td></tr>`;

    $('fpslip-history-body').querySelectorAll('[data-slip-month]').forEach((button) => {
        button.addEventListener('click', runAction(async () => {
            $('fpslip-month').value = button.dataset.slipMonth;
            await loadPayrollPreview();
        }));
    });

    const latest = salaryHistory[0];
    $('fpslip-preview-list').innerHTML = latest ? `
        <div class="faculty-list-item"><strong>Salary Month</strong><small>${escapeHtml(latest.SalaryMonth || '-')} | ${escapeHtml(latest.PayrollStatus || 'Draft')}</small></div>
        <div class="faculty-list-item"><strong>Basic Pay</strong><small>${money(latest.BasicPay)}</small></div>
        <div class="faculty-list-item"><strong>Gross Pay</strong><small>${money(latest.GrossPay)}</small></div>
        <div class="faculty-list-item"><strong>Net Pay</strong><small>${money(latest.NetPay)}</small></div>
    ` : `<div class="faculty-empty">Generate the first salary slip to build payroll history.</div>`;
}

async function saveAdjustment() {
    if (!$('fp-faculty').value) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/payroll/adjustment', {
        faculty_id: $('fp-faculty').value,
        adjustment_type: $('fpadj-type').value,
        head_name: $('fpadj-head').value,
        amount: Number($('fpadj-amount').value || 0),
    });
    showToast('Payroll adjustment saved.');
    await loadSnapshot();
}

async function saveIncrement() {
    if (!$('fp-faculty').value) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/increments', {
        faculty_id: $('fp-faculty').value,
        on_date: $('fpincr-date').value,
        amount: Number($('fpincr-amount').value || 0),
    });
    showToast('Increment saved.');
    await loadSnapshot();
}

async function generateSalarySlip() {
    const facultyId = $('fp-faculty').value;
    const salaryMonth = $('fpslip-month').value;
    if (!facultyId) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    if (currentSlip && currentSlip.FacultyID === facultyId && currentSlip.SalaryMonth === salaryMonth) {
        const currentStatus = currentSlip.PayrollStatus || 'Draft';
        if (Number(currentSlip.IsLocked || 0) === 1) {
            showToast('This payroll month is locked. Unlock it before regenerating.', 'error');
            return;
        }
        if (['Approved', 'Paid'].includes(currentStatus)) {
            showToast('Approved or paid payroll cannot be regenerated. Move it back to Draft or Reviewed first.', 'error');
            return;
        }
    }
    await apiClient.post('/faculty-hrm/payroll/slips/generate', {
        faculty_id: facultyId,
        salary_month: salaryMonth,
        basic_pay: Number($('fpslip-basic').value || 0),
        remarks: $('fpslip-remarks').value.trim(),
    });
    showToast('Salary slip generated.');
    await loadSnapshot();
}

async function saveOperation() {
    if (!currentSlip) {
        showToast('Generate or open a salary slip first.', 'error');
        return;
    }
    if (currentSlip.FacultyID !== $('fp-faculty').value || currentSlip.SalaryMonth !== $('fpslip-month').value) {
        showToast('Open the selected month salary slip before saving approval or payment.', 'error');
        return;
    }
    if ($('fp-status').value === 'On Hold' && !$('fp-hold-reason').value.trim()) {
        showToast('Enter hold reason before marking payroll On Hold.', 'error');
        return;
    }
    if ($('fp-status').value === 'Paid' && (!$('fp-payment-mode').value || !$('fp-paid-on').value)) {
        showToast('Payment mode and paid date are required when marking salary as Paid.', 'error');
        return;
    }
    await apiClient.put('/faculty-hrm/payroll/slips/operation', {
        faculty_id: currentSlip.FacultyID,
        salary_month: currentSlip.SalaryMonth,
        status: $('fp-status').value,
        payment_mode: $('fp-payment-mode').value,
        payment_reference: $('fp-payment-ref').value.trim(),
        paid_on: $('fp-paid-on').value,
        hold_reason: $('fp-hold-reason').value.trim(),
        locked: $('fp-lock-month').checked,
    });
    showToast('Payroll status saved.');
    await loadSalaryHistory();
    await loadPayrollPreview();
}

async function ensureSlipForAction() {
    const facultyId = $('fp-faculty').value;
    const month = $('fpslip-month').value;
    if (currentSlip && currentSlip.FacultyID === facultyId && currentSlip.SalaryMonth === month) return currentSlip;
    const slip = await loadSlipDetail();
    if (!slip) showToast('Generate or open a salary slip first.', 'error');
    return slip;
}

async function printPayslip() {
    const slip = await ensureSlipForAction();
    if (!slip) return;
    openPrintable(`Salary Slip ${slip.FacultyID} ${slip.SalaryMonth}`, buildPayslipHtml(slip));
}

async function sharePayslip(channel) {
    const slip = await ensureSlipForAction();
    if (!slip) return;
    const msg = `Salary slip ${slip.SalaryMonth}: Net Pay ${money(slip.NetPay)}. Status: ${slip.PayrollStatus || 'Draft'}.`;
    if (channel === 'whatsapp') {
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
    } else {
        window.location.href = `mailto:?subject=${encodeURIComponent(`Salary Slip ${slip.SalaryMonth}`)}&body=${encodeURIComponent(msg)}`;
    }
}

async function init() {
    await loadMeta();
    clearOperationPanel();
    $('fp-faculty').addEventListener('change', () => {
        currentPreview = null;
        salaryHistory = [];
        $('fp-preview-kpis').innerHTML = '';
        $('fp-preview-breakup').innerHTML = '<div class="faculty-empty">Load a faculty payroll preview to see breakup.</div>';
        $('fp-preview-issues').innerHTML = '<div class="faculty-empty">No preview loaded.</div>';
        $('fpslip-preview-list').innerHTML = '<div class="faculty-empty">Load snapshot to view latest slip.</div>';
        $('fpslip-history-body').innerHTML = '<tr><td colspan="12" class="faculty-empty">Load snapshot to view salary history.</td></tr>';
        clearOperationPanel();
    });
    $('fp-load-btn').addEventListener('click', runAction(loadSnapshot));
    $('fp-preview-btn').addEventListener('click', runAction(loadPayrollPreview));
    $('fp-use-preview-btn').addEventListener('click', runAction(usePreviewForSlip));
    $('fpslip-month').addEventListener('change', runAction(loadPayrollPreview));
    $('fp-register-load-btn').addEventListener('click', runAction(loadPayrollRegister));
    $('fp-register-csv-btn').addEventListener('click', runAction(exportPayrollRegister));
    $('fp-register-excel-btn').addEventListener('click', runAction(exportPayrollExcel));
    $('fp-register-pdf-btn').addEventListener('click', runAction(exportPayrollPdf));
    $('fpadj-save-btn').addEventListener('click', runAction(saveAdjustment));
    $('fpincr-save-btn').addEventListener('click', runAction(saveIncrement));
    $('fpslip-generate-btn').addEventListener('click', runAction(generateSalarySlip));
    $('fp-operation-save-btn').addEventListener('click', runAction(saveOperation));
    $('fpslip-pdf-btn').addEventListener('click', runAction(printPayslip));
    $('fpslip-print-btn').addEventListener('click', runAction(printPayslip));
    $('fpslip-whatsapp-btn').addEventListener('click', runAction(() => sharePayslip('whatsapp')));
    $('fpslip-email-btn').addEventListener('click', runAction(() => sharePayslip('email')));
}

init().catch((error) => showToast(error.message || 'Failed to load faculty payroll page.', 'error'));
