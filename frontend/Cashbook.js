import {askText} from './operations-dialog.js';
import { apiClient, getSchoolProfileCached, showToast } from './common/common.js';

const fmt = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0));
const byId = (id) => document.getElementById(id);
const value = (id) => byId(id)?.value?.trim() || '';
let currentEntries = [];
let currentSummary = {};
let schoolProfile = {};
let entriesLoading = false;
let savingEntry = false;
let reloadRequested = false;
let registerPage = 1;
let filterKey = "";
let requestRevision = 0;
let pendingRequest = null;
let savedAttachment = null;

function runAction(action, fallbackMessage = 'Unable to complete that petty cash action.') {
    return Promise.resolve()
        .then(action)
        .catch((error) => {
            console.error(error);
            showToast(error.message || fallbackMessage, 'error');
        });
}

function today() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next.toISOString().slice(0, 10);
}

function monthStart() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
}

function nowTime() {
    return new Date().toTimeString().slice(0, 5);
}

function escapeHtml(raw) {
    return String(raw ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function setText(id, text) {
    const node = byId(id);
    if (node) node.textContent = text;
}

function entryPayload() {
    return {
        entry_type: value('cb-type'),
        entry_date: value('cb-date'),
        entry_time: value('cb-time'),
        category: value('cb-category'),
        amount: Number(value('cb-amount') || 0),
        payment_mode: value('cb-mode') || 'Cash',
        received_by: value('cb-received-by'),
        paid_by: value('cb-paid-by'),
        paid_to: value('cb-paid-to'),
        reference_no: value('cb-ref'),
        remarks: value('cb-remarks'),
    };
}

function setFormMode(entry = null) {
    byId('cb-entry-id').value = entry?.id || '';
    byId('cb-type').value = entry?.entry_type || 'income';
    byId('cb-date').value = entry?.entry_date || today();
    byId('cb-time').value = entry?.entry_time || nowTime();
    byId('cb-category').value = entry?.category || '';
    byId('cb-amount').value = entry?.amount ?? '';
    byId('cb-mode').value = entry?.payment_mode==='Bank' ? 'Bank Transfer' : (entry?.payment_mode || 'Cash');
    byId('cb-paid-by').value = entry?.paid_by || '';
    byId('cb-paid-to').value = entry?.paid_to || '';
    byId('cb-received-by').value = entry?.received_by || '';
    byId('cb-ref').value = entry?.reference_no || '';
    byId('cb-remarks').value = entry?.remarks || '';

    const isEdit = Boolean(entry?.id);
    setText('cb-form-title', isEdit ? `Edit Entry #${entry.id}` : 'New Entry');
    setText('cb-form-note', isEdit ? 'Update the selected cashbook entry, then save.' : 'Save daily income or expense entries. Select a row below to view or edit.');
    byId('cb-save').innerHTML = isEdit ? '<i class="ph ph-floppy-disk"></i> Update Entry' : '<i class="ph ph-floppy-disk"></i> Save Entry';
    byId('cb-edit-chip')?.classList.toggle('hidden', !isEdit);
    byId('cb-cancel-edit')?.classList.toggle('hidden', !isEdit);
    document.querySelectorAll('[data-entry-type]').forEach((button) => {
        button.classList.toggle('active', button.dataset.entryType === byId('cb-type').value);
    });
}

function clearForm() {
    savedAttachment = null;
    setFormMode(null);
}

async function saveEntry() {
    if (savingEntry) return;
    const payload = entryPayload();
    const entryId = value('cb-entry-id');
    if (!payload.entry_date || !payload.entry_time || !payload.category || !Number.isFinite(payload.amount) || payload.amount <= 0) {
        showToast('Enter a date, time, category and positive amount.', 'error');
        return;
    }

    savingEntry = true;
    byId('cb-save').disabled = true;
    try {
    let savedId = entryId;
    if (entryId && savedAttachment?.id === String(entryId) && savedAttachment.signature === JSON.stringify(payload)) {
        // Retry only the failed bill upload; the financial entry already exists.
    } else if (entryId) {
        payload.reason=await askText('Correct cashbook entry');
        if (!payload.reason?.trim()) return;
        await apiClient.put(`/cashbook/entries/${entryId}`, payload);
        showToast('Cashbook entry updated.', 'success');
    } else {
        const signature=JSON.stringify(payload);
        if (!pendingRequest || pendingRequest.signature!==signature) pendingRequest={signature,key:crypto.randomUUID()};
        const saved = await apiClient.post('/cashbook/entries', {...payload,request_key:pendingRequest.key});
        pendingRequest=null;
        savedId = saved.id;
        showToast('Cashbook entry saved.', 'success');
    }
    const bill = byId('ops-bill')?.files[0];
    if (bill) {
        try {
            const data = await new Promise((resolve,reject)=>{
                const reader = new FileReader();
                reader.onload=()=>resolve(reader.result.split(',')[1]); reader.onerror=reject; reader.readAsDataURL(bill);
            });
            await apiClient.put(`/cashbook/entries/${savedId}/attachment`,{name:bill.name,data});
            byId('ops-bill').value='';
        } catch (error) {
            setFormMode({...payload,id:savedId});
            savedAttachment={id:String(savedId),signature:JSON.stringify(entryPayload())};
            showToast(`Entry saved as #${savedId}, but bill upload failed. Retry attachment from voucher details. ${error.message}`, 'error');
            await loadEntries();
            return;
        }
    }
    clearForm();
    await loadEntries();
    window.dispatchEvent(new Event('operations-refresh'));
    } finally { savingEntry = false; byId('cb-save').disabled = false; }
}

function renderMiniList(id, data, limit = 6) {
    const container = byId(id);
    if (!container) return;
    const rows = Object.entries(data || {})
        .map(([label, totals]) => ({ label, ...totals }))
        .sort((a, b) => Math.abs(b.balance || 0) - Math.abs(a.balance || 0))
        .slice(0, limit);

    container.innerHTML = rows.length ? rows.map((row) => `
        <div class="cashbook-mini-row">
            <strong>${escapeHtml(row.label)}</strong>
            <span>${fmt(row.balance)}</span>
            <small>In ${fmt(row.income)} / Out ${fmt(row.expense)}</small>
        </div>
    `).join('') : '<p class="cashbook-empty">No data for this filter.</p>';
}

function updateCategoryDatalist(rows) {
    const categories = [...new Set([...byId('cb-category-list').options].map(o=>o.value).concat(rows.map((row) => row.category)).filter(Boolean))].sort();
    byId('cb-category-list').innerHTML = categories.map((category) => `<option value="${escapeHtml(category)}"></option>`).join('');
}

function renderRows(rows) {
    byId('cb-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td>${escapeHtml(row.entry_date || '')}</td>
            <td>${escapeHtml(row.entry_time || '')}</td>
            <td>${escapeHtml(row.voucher_no || '')}<br><small>${escapeHtml(row.state || 'posted')}</small></td>
            <td><span class="cashbook-type ${escapeHtml(row.entry_type || '')}">${escapeHtml(row.entry_type || '')}</span></td>
            <td>${escapeHtml(row.category || '')}</td>
            <td><strong>${fmt(row.amount)}</strong></td>
            <td>${escapeHtml(row.payment_mode || '')}</td>
            <td>${escapeHtml(row.paid_by || row.received_by || '')}</td>
            <td>${escapeHtml(row.paid_to || '')}</td>
            <td>${escapeHtml(row.reference_no || '')}</td>
            <td><strong>${fmt(row.running_balance)}</strong></td>
            <td class="cashbook-row-actions">
                <button type="button" aria-label="View entry" data-action="view" data-id="${row.id}" title="View"><i class="ph ph-eye"></i></button>
                <button type="button" aria-label="Edit entry" data-action="edit" data-id="${row.id}" title="Edit"><i class="ph ph-pencil-simple"></i></button>
                <button type="button" aria-label="Reverse entry" data-action="delete" data-id="${row.id}" title="Reverse / void"><i class="ph ph-trash"></i></button>
            </td>
        </tr>
    `).join('') : '<tr><td colspan="12">No cashbook entries found.</td></tr>';
}

async function loadEntries() {
    const revision = ++requestRevision;
    if (entriesLoading) { reloadRequested = true; return; }
    entriesLoading = true;
    const params = new URLSearchParams({
        from_date: value('cb-from'),
        to_date: value('cb-to'),
        entry_type: value('cb-filter-type') || 'ALL',
        q: value('cb-search'),
        payment_mode: value('cb-local-mode'),
        category: value('cb-local-category'),
    });
    const key = params.toString();
    if (key !== filterKey) { registerPage = 1; filterKey = key; }
    params.set("page", registerPage);
    params.set("page_size", 20);
    try {
        const result = await apiClient.get(`/cashbook/entries?${params.toString()}`);
        if (revision !== requestRevision) return;
        registerPage = result.pagination.page;
        const summary = result.summary || {};
        currentEntries = result.entries || [];
        currentSummary = summary;

        setText('cb-income', fmt(summary.income));
        setText('cb-expense', fmt(summary.expense));
        setText('cb-opening', fmt(summary.opening_balance));
        setText('cb-balance', fmt(summary.closing_balance));
        setText('cb-today-income', fmt(summary.today_income));
        setText('cb-today-expense', fmt(summary.today_expense));
        setText('cb-today-balance', fmt(summary.today_balance));
        setText('cb-count', String(summary.count || currentEntries.length || 0));
        const updated = result.generated_at ? new Date(result.generated_at) : new Date();
        setText('cb-updated', `Updated ${updated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`);
        renderMiniList('cb-datewise', summary.by_date);
        renderMiniList('cb-modewise', summary.by_mode);
        renderMiniList('cb-categorywise', summary.by_category);
        updateCategoryDatalist(currentEntries);
        renderRows(currentEntries);
        window.dispatchEvent(new CustomEvent('cashbook-balances',{detail:summary}));
        window.dispatchEvent(new CustomEvent('cashbook-rows',{detail:{rows:currentEntries,summary,pagination:result.pagination}}));
    } finally {
        entriesLoading = false;
        if (reloadRequested) { reloadRequested = false; runAction(loadEntries); }
    }
}

export async function exportEntries() {
    const params = new URLSearchParams({from_date:value('cb-from'),to_date:value('cb-to'),entry_type:value('cb-filter-type')||'ALL',q:value('cb-search'),payment_mode:value('cb-local-mode'),category:value('cb-local-category'),export_all:'true'});
    return apiClient.get(`/cashbook/entries?${params}`);
}

async function printCashbook() {
    const report = await exportEntries();
    const printEntries = report.entries;
    const printSummary = report.summary;
    const sheet = byId('cb-print-sheet');
    const schoolName = schoolProfile.school_name || schoolProfile.SchoolName || schoolProfile.name || 'Institute ERP';
    const schoolAddress = schoolProfile.address || schoolProfile.Address || '';
    sheet.innerHTML = `
        <article>
            <header class="cashbook-print-head">
                <div><h1>Petty Cash Book</h1><p>${escapeHtml(schoolName)}${schoolAddress ? `<br>${escapeHtml(schoolAddress)}` : ''}</p></div>
                <div><strong>${escapeHtml(value('cb-from') || 'Beginning')} to ${escapeHtml(value('cb-to') || today())}</strong><p>Printed ${escapeHtml(new Date().toLocaleString('en-IN'))}</p></div>
            </header>
            <div class="cashbook-print-summary">
                <div><span>Opening</span><strong>${fmt(printSummary.opening_balance)}</strong></div>
                <div><span>Cash In</span><strong>${fmt(printSummary.income)}</strong></div>
                <div><span>Cash Out</span><strong>${fmt(printSummary.expense)}</strong></div>
                <div><span>Closing</span><strong>${fmt(printSummary.closing_balance)}</strong></div>
            </div>
            <table class="cashbook-print-table">
                <thead><tr><th>Date</th><th>Time</th><th>Type</th><th>Category</th><th>By / To</th><th>Reference</th><th>Cash In</th><th>Cash Out</th><th>Running Balance</th></tr></thead>
                <tbody>${(() => {
                    let running = Number(printSummary.opening_balance || 0);
                    return [...printEntries].filter(r=>!['pending','void'].includes(r.state)).reverse().map((row) => {
                        const amount = Number(row.amount || 0);
                        running += row.entry_type === 'income' ? amount : -amount;
                        return `<tr><td>${escapeHtml(row.entry_date)}</td><td>${escapeHtml(row.entry_time || '')}</td><td>${escapeHtml(row.entry_type)}</td><td>${escapeHtml(row.category || '')}</td><td>${escapeHtml(row.paid_to || row.paid_by || row.received_by || '')}</td><td>${escapeHtml(row.voucher_no || row.reference_no || '')}<br><small>${escapeHtml(row.state || 'posted')} · Balance ${fmt(row.running_balance)}</small></td><td>${row.entry_type === 'income' ? fmt(amount) : ''}</td><td>${row.entry_type === 'expense' ? fmt(amount) : ''}</td><td>${fmt(row.running_balance)}</td></tr>`;
                    }).join('');
                })()}</tbody>
            </table>
            <div class="cashbook-print-sign"><span>Prepared By</span><span>Verified By</span><span>Authorised Signatory</span></div>
        </article>
    `;
    sheet.setAttribute('aria-hidden', 'false');
    window.print();
    sheet.setAttribute('aria-hidden', 'true');
}

function renderDetail(entry) {
    if (!entry) return;
    const fields = [
        ['Entry ID', entry.id],
        ['Type', entry.entry_type],
        ['Date', entry.entry_date],
        ['Time', entry.entry_time],
        ['Category', entry.category],
        ['Amount', fmt(entry.amount)],
        ['Payment Mode', entry.payment_mode],
        ['Paid By / Source', entry.paid_by],
        ['Paid To / Whom', entry.paid_to],
        ['Received By', entry.received_by],
        ['Reference', entry.reference_no],
        ['Remarks', entry.remarks],
        ['Created By', entry.created_by],
        ['Created At', entry.created_at],
        ['Updated At', entry.updated_at],
    ];
    byId('cb-detail-grid').innerHTML = fields.map(([label, text]) => `
        <div>
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(text || '-')}</strong>
        </div>
    `).join('');
    setText('cb-detail-subtitle', `${entry.entry_date || ''} ${entry.entry_time || ''} - ${fmt(entry.amount)}`);
    byId('cb-detail-card')?.classList.remove('hidden');
    window.dispatchEvent(new CustomEvent('cashbook-selected',{detail:entry}));
}

async function handleRowAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const id = button.dataset.id;
    const action = button.dataset.action;
    const entry = currentEntries.find((row) => String(row.id) === String(id));

    if (action === 'view') {
        renderDetail(entry || (await apiClient.get(`/cashbook/entries/${id}`)).entry);
        return;
    }

    if (action === 'edit') {
        window.dispatchEvent(new CustomEvent('cashbook-tab',{detail:'entry'}));
        setFormMode(entry || (await apiClient.get(`/cashbook/entries/${id}`)).entry);
        document.querySelector('.entry-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }

    if (action === 'delete') {
        const reason=await askText(`Reverse or void entry #${id}`);
        if (!reason?.trim()) return;
        await apiClient.post(`/cashbook/entries/${id}/reverse`,{reason});
        showToast('Reversal recorded. Original retained.', 'success');
        if (value('cb-entry-id') === String(id)) clearForm();
        byId('cb-detail-card')?.classList.add('hidden');
        await loadEntries();
    }
}

function applyQuickRange(range) {
    const end = today();
    if (range === 'today') {
        byId('cb-from').value = end;
        byId('cb-to').value = end;
    } else if (range === 'week') {
        byId('cb-from').value = addDays(new Date(), -6);
        byId('cb-to').value = end;
    } else if (range === 'month') {
        byId('cb-from').value = monthStart();
        byId('cb-to').value = end;
    } else {
        byId('cb-from').value = '';
        byId('cb-to').value = '';
    }
    return loadEntries();
}

document.addEventListener('DOMContentLoaded', () => {
    byId('cb-date').value = today();
    byId('cb-time').value = nowTime();
    byId('cb-from').value = today();
    byId('cb-to').value = today();
    byId('cb-save').addEventListener('click', () => runAction(saveEntry));
    byId('cb-load').addEventListener('click', () => runAction(loadEntries, 'Unable to load petty cash entries.'));
    byId('cb-print').addEventListener('click', () => runAction(printCashbook));
    byId('cb-clear-form').addEventListener('click', clearForm);
    byId('cb-cancel-edit').addEventListener('click', clearForm);
    byId('cb-close-detail').addEventListener('click', () => byId('cb-detail-card')?.classList.add('hidden'));
    byId('cb-body').addEventListener('click', (event) => runAction(() => handleRowAction(event)));
    document.querySelectorAll('[data-range]').forEach((button) => {
        button.addEventListener('click', () => runAction(() => applyQuickRange(button.dataset.range), 'Unable to load this date range.'));
    });
    document.querySelectorAll('[data-entry-type]').forEach((button) => {
        button.addEventListener('click', () => {
            byId('cb-type').value = button.dataset.entryType;
            document.querySelectorAll('[data-entry-type]').forEach((entryButton) => {
                entryButton.classList.toggle('active', entryButton === button);
            });
        });
    });
    ['cb-from', 'cb-to', 'cb-filter-type'].forEach((id) => byId(id)?.addEventListener('change', () => runAction(loadEntries, 'Unable to load petty cash entries.')));
    byId('cb-search').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') runAction(loadEntries, 'Unable to search petty cash entries.');
    });
    getSchoolProfileCached().then((profile) => { schoolProfile = profile || {}; }).catch(() => {});
    runAction(loadEntries, 'Unable to load petty cash entries.');
    window.setInterval(() => {
        if (!document.hidden && !value('cb-entry-id')) {
            loadEntries().catch((error) => console.warn('Petty cash live refresh failed', error));
        }
    }, 15000);
});

window.addEventListener('cashbook-data-refresh',()=>runAction(loadEntries));

window.addEventListener('cashbook-page',e=>{registerPage=e.detail;runAction(loadEntries);});
window.addEventListener('cashbook-view',e=>runAction(async()=>renderDetail((await apiClient.get(`/cashbook/entries/${e.detail}`)).entry)));
