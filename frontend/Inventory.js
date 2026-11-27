import {askText} from './operations-dialog.js';
import { apiClient, getSchoolProfileCached, showToast } from './common/common.js';

const byId = (id) => document.getElementById(id);
const value = (id) => byId(id)?.value?.trim() || '';
const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(amount || 0));
const quantity = (amount) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(Number(amount || 0));
const state = {
    goodsTypes: [],
    items: [],
    reports: { purchases: [], sales: [], stock: [], summary: {} },
    school: {},
};
let editingItemId = null;
const documentRequestKeys=new Map();
let bootstrapLoading = false;
let reportsLoading = false;

function runAction(action, fallbackMessage = 'Unable to complete that inventory action.') {
    return Promise.resolve()
        .then(action)
        .catch((error) => {
            console.error(error);
            showToast(error.message || fallbackMessage, 'error');
        });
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

function today() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function monthStart() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function numberValue(input) {
    return Number(input?.value || 0);
}

function lineCalculation(row, kind) {
    const qty = numberValue(row.querySelector('[data-field="quantity"]'));
    const price = numberValue(row.querySelector(`[data-field="${kind === 'purchase' ? 'unit_cost' : 'unit_price'}"]`));
    const taxRate = numberValue(row.querySelector('[data-field="tax_rate"]'));
    const discount = numberValue(row.querySelector('[data-field="discount"]'));
    const subtotal = qty * price;
    const taxable = Math.max(subtotal - discount, 0);
    const tax = taxable * taxRate / 100;
    return {
        subtotal,
        tax,
        total: taxable + tax,
    };
}

function updateDocumentTotal(kind) {
    const body = byId(`inv-${kind}-lines`);
    const total = [...body.querySelectorAll('tr')].reduce((sum, row) => sum + lineCalculation(row, kind).total, 0);
    byId(`inv-${kind}-total`).textContent = money(total);
}

function itemOptions(kind, selectedId = '') {
    const items = kind === 'sale'
        ? state.items.filter((item) => Number(item.available_quantity || 0) > 0)
        : state.items;
    const placeholder = items.length
        ? '<option value="">Select item</option>'
        : `<option value="">${kind === 'sale' ? 'No purchased stock available' : 'Add an item first'}</option>`;
    return placeholder + items.map((item) => {
        const stock = kind === 'sale' ? ` — Stock ${quantity(item.available_quantity)} ${item.unit || ''}` : '';
        return `<option value="${item.id}" ${String(item.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(item.item_name)} (${escapeHtml(item.sku || '')})${escapeHtml(stock)}</option>`;
    }).join('');
}

function addLine(kind, data = {}) {
    const isPurchase = kind === 'purchase';
    const body = byId(`inv-${kind}-lines`);
    const row = document.createElement('tr');
    row.innerHTML = isPurchase ? `
        <td><select data-field="item_id">${itemOptions('purchase', data.item_id)}</select></td>
        <td><input class="number" data-field="quantity" type="number" min="0.001" step="0.001" value="${escapeHtml(data.quantity || 1)}"></td>
        <td><input class="number" data-field="unit_cost" type="number" min="0" step="0.01" value="${escapeHtml(data.unit_cost || '')}"></td>
        <td><input class="number" data-field="tax_rate" type="number" min="0" max="100" step="0.01" value="${escapeHtml(data.tax_rate || 0)}"></td>
        <td><input class="number" data-field="discount" type="number" min="0" step="0.01" value="${escapeHtml(data.discount || 0)}"></td>
        <td><input data-field="batch_no" maxlength="100" value="${escapeHtml(data.batch_no || '')}" placeholder="Optional"></td>
        <td><input data-field="expiry_date" type="date" value="${escapeHtml(data.expiry_date || '')}"></td>
        <td><strong data-line-total>${money(0)}</strong></td>
        <td><button class="remove-line" type="button" title="Remove line"><i class="ph ph-trash"></i></button></td>
    ` : `
        <td><select data-field="item_id">${itemOptions('sale', data.item_id)}</select></td>
        <td><strong data-available>—</strong></td>
        <td><input class="number" data-field="quantity" type="number" min="0.001" step="0.001" value="${escapeHtml(data.quantity || 1)}"></td>
        <td><input class="number" data-field="unit_price" type="number" min="0" step="0.01" value="${escapeHtml(data.unit_price || '')}"></td>
        <td><input class="number" data-field="tax_rate" type="number" min="0" max="100" step="0.01" value="${escapeHtml(data.tax_rate || 0)}"></td>
        <td><input class="number" data-field="discount" type="number" min="0" step="0.01" value="${escapeHtml(data.discount || 0)}"></td>
        <td><strong data-line-total>${money(0)}</strong></td>
        <td><button class="remove-line" type="button" title="Remove line"><i class="ph ph-trash"></i></button></td>
    `;

    const refreshLine = () => {
        const result = lineCalculation(row, kind);
        row.querySelector('[data-line-total]').textContent = money(result.total);
        if (!isPurchase) {
            const item = state.items.find((entry) => String(entry.id) === row.querySelector('[data-field="item_id"]').value);
            row.querySelector('[data-available]').textContent = item
                ? `${quantity(item.available_quantity)} ${item.unit || ''}`
                : '—';
            const qtyInput = row.querySelector('[data-field="quantity"]');
            if (item) qtyInput.max = Number(item.available_quantity || 0);
        }
        updateDocumentTotal(kind);
    };
    row.addEventListener('input', refreshLine);
    row.addEventListener('change', refreshLine);
    row.querySelector('.remove-line').addEventListener('click', () => {
        row.remove();
        if (!body.children.length) addLine(kind);
        updateDocumentTotal(kind);
    });
    body.appendChild(row);
    refreshLine();
}

function renderGoodsTypes() {
    const options = '<option value="">Uncategorised</option>' + state.goodsTypes.map((type) =>
        `<option value="${type.id}">${escapeHtml(type.name)}</option>`
    ).join('');
    byId('inv-item-type').innerHTML = options;
    const reportType = byId('inv-report-type');
    const selectedType = reportType.value;
    reportType.innerHTML = '<option value="">All goods types</option>' + state.goodsTypes.map((type) =>
        `<option value="${type.id}">${escapeHtml(type.name)}</option>`
    ).join('');
    reportType.value = selectedType;
}

function renderReportItemFilter() {
    const select = byId('inv-report-item');
    const selected = select.value;
    const typeId = value('inv-report-type');
    const items = typeId
        ? state.items.filter((item) => String(item.goods_type_id || '') === typeId)
        : state.items;
    select.innerHTML = '<option value="">All items</option>' + items.map((item) =>
        `<option value="${item.id}">${escapeHtml(item.item_name)} (${escapeHtml(item.sku || '')})</option>`
    ).join('');
    select.value = items.some((item) => String(item.id) === selected) ? selected : '';
}

function stockStatus(item) {
    const available = Number(item.available_quantity || 0);
    const reorder = Number(item.reorder_level || 0);
    if (available <= 0) return '<span class="stock-pill out">Out of stock</span>';
    if (available <= reorder) return '<span class="stock-pill low">Low stock</span>';
    return '<span class="stock-pill">In stock</span>';
}

function stockRows(items, colspan = 8) {
    return items.length ? items.map((item) => `
        <tr>
            <td>${escapeHtml(item.sku || '')}</td>
            <td><strong>${escapeHtml(item.item_name)}</strong></td>
            <td>${escapeHtml(item.goods_type || 'Uncategorised')}</td>
            <td>${escapeHtml(item.unit || '')}</td>
            <td>${quantity(item.purchased_quantity)}</td>
            <td>${quantity(item.sold_quantity)}</td>
            <td><strong>${quantity(item.available_quantity)}</strong></td>
            <td><button type="button" data-history-item="${item.id}">History</button> ${stockStatus(item)} <button type="button" data-edit-item="${item.id}">Edit</button> <button type="button" data-archive-item="${item.id}">Archive</button></td>
        </tr>
    `).join('') : `<tr><td colspan="${colspan}" class="inventory-empty">No inventory items yet.</td></tr>`;
}

function renderStock() {
    byId('inv-stock-body').innerHTML = stockRows(state.items);
    window.dispatchEvent(new Event('inventory-stock-rendered'));
    const availableItems = state.items.filter((item) => Number(item.available_quantity || 0) > 0);
    const units = availableItems.reduce((sum, item) => sum + Number(item.available_quantity || 0), 0);
    const low = state.items.filter((item) => Number(item.available_quantity || 0) <= Number(item.reorder_level || 0)).length;
    byId('inv-hero-stock-items').textContent = String(availableItems.length);
    byId('inv-hero-units').textContent = quantity(units);
    byId('inv-hero-low').textContent = String(low);
}

function refreshOpenLineOptions() {
    document.querySelectorAll('#inv-purchase-lines [data-field="item_id"]').forEach((select) => {
        const selected = select.value;
        select.innerHTML = itemOptions('purchase', selected);
    });
    document.querySelectorAll('#inv-sale-lines [data-field="item_id"]').forEach((select) => {
        const selected = select.value;
        select.innerHTML = itemOptions('sale', selected);
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
}

async function loadBootstrap() {
    if (bootstrapLoading) return;
    bootstrapLoading = true;
    try {
        const result = await apiClient.get('/inventory/bootstrap');
        state.goodsTypes = result.goods_types || [];
        state.items = result.items || [];
        renderGoodsTypes();
        renderReportItemFilter();
        renderStock();
        refreshOpenLineOptions();
    } finally {
        bootstrapLoading = false;
    }
}

async function saveGoodsType() {
    const name = value('inv-type-name');
    if (!name) {
        showToast('Enter a goods type name.', 'error');
        return;
    }
    await apiClient.post('/inventory/goods-types', {
        name,
        description: value('inv-type-description'),
    });
    byId('inv-type-name').value = '';
    byId('inv-type-description').value = '';
    showToast('Goods type added.', 'success');
    await loadBootstrap();
}

async function saveItem() {
    const itemName = value('inv-item-name');
    if (!itemName) {
        showToast('Enter an item name.', 'error');
        return;
    }
    await apiClient[editingItemId ? 'put' : 'post'](editingItemId ? `/inventory/items/${editingItemId}` : '/inventory/items', {
        item_name: itemName,
        sku: value('inv-item-sku'),
        goods_type_id: value('inv-item-type') ? Number(value('inv-item-type')) : null,
        unit: value('inv-item-unit') || 'Nos',
        reorder_level: Number(value('inv-item-reorder') || 0),
        description: value('inv-item-description'),
    });
    editingItemId = null;
    byId('inv-save-item').textContent = 'Add Item';
    ['inv-item-name', 'inv-item-sku', 'inv-item-description'].forEach((id) => { byId(id).value = ''; });
    byId('inv-item-reorder').value = '0';
    showToast('Inventory item saved.', 'success');
    await loadBootstrap();
    window.dispatchEvent(new Event('operations-refresh'));
}

function collectLines(kind, validateStock = true) {
    const rows = [...byId(`inv-${kind}-lines`).querySelectorAll('tr')];
    const isPurchase = kind === 'purchase';
    const lines = rows.map((row) => ({
        item_id: Number(row.querySelector('[data-field="item_id"]').value || 0),
        quantity: numberValue(row.querySelector('[data-field="quantity"]')),
        [isPurchase ? 'unit_cost' : 'unit_price']: numberValue(row.querySelector(`[data-field="${isPurchase ? 'unit_cost' : 'unit_price'}"]`)),
        tax_rate: numberValue(row.querySelector('[data-field="tax_rate"]')),
        discount: numberValue(row.querySelector('[data-field="discount"]')),
        ...(isPurchase ? {
            batch_no: row.querySelector('[data-field="batch_no"]').value.trim(),
            expiry_date: row.querySelector('[data-field="expiry_date"]').value,
        } : {}),
    }));
    if (!lines.length || lines.some((line) => !line.item_id || line.quantity <= 0)) {
        throw new Error('Select an item and enter a valid quantity on every line.');
    }
    if (lines.some((line) => line[isPurchase ? 'unit_cost' : 'unit_price'] < 0)) {
        throw new Error('Unit amount cannot be negative.');
    }
    if (new Set(lines.map((line) => line.item_id)).size !== lines.length) {
        throw new Error('Use only one row per item.');
    }
    if (!isPurchase && validateStock) {
        lines.forEach((line) => {
            const item = state.items.find((entry) => Number(entry.id) === line.item_id);
            if (!item || Number(item.available_quantity || 0) <= 0) throw new Error('Only purchased items with stock can be sold.');
            if (line.quantity > Number(item.available_quantity || 0)) {
                throw new Error(`${item.item_name} has only ${quantity(item.available_quantity)} ${item.unit || ''} available.`);
            }
        });
    }
    return lines;
}

function clearDocument(kind) {
    const isPurchase = kind === 'purchase';
    const ids = isPurchase
        ? ['inv-supplier-name', 'inv-supplier-phone', 'inv-supplier-gstin', 'inv-supplier-invoice', 'inv-purchase-notes']
        : ['inv-customer-name', 'inv-customer-phone', 'inv-customer-gstin', 'inv-sale-notes'];
    ids.forEach((id) => { byId(id).value = ''; });
    if(byId(`ops-${kind}-paid`)) byId(`ops-${kind}-paid`).value='';
    if(byId(`ops-${kind}-draft-id`)) byId(`ops-${kind}-draft-id`).value='';
    byId(`inv-${kind}-status`).value='Paid';
    byId(`inv-${kind}-date`).value = today();
    byId(`inv-${kind}-lines`).innerHTML = '';
    addLine(kind);
}

async function saveDocument(kind, shouldPrint = false, asDraft = false) {
    const isPurchase = kind === 'purchase';
    const partyName = value(isPurchase ? 'inv-supplier-name' : 'inv-customer-name');
    if (!partyName) {
        showToast(`Enter ${isPurchase ? 'supplier' : 'customer'} name.`, 'error');
        return;
    }
    let lines;
    try {
        lines = collectLines(kind, !asDraft);
    } catch (error) {
        showToast(error.message, 'error');
        return;
    }
    const payload = isPurchase ? {
        purchase_date: value('inv-purchase-date'),
        supplier_name: partyName,
        supplier_phone: value('inv-supplier-phone'),
        supplier_gstin: value('inv-supplier-gstin'),
        supplier_invoice_no: value('inv-supplier-invoice'),
        payment_mode: value('inv-purchase-mode'),
        payment_status: value('inv-purchase-status'),
        notes: value('inv-purchase-notes'),
        lines,
    } : {
        sale_date: value('inv-sale-date'),
        customer_name: partyName,
        customer_phone: value('inv-customer-phone'),
        customer_gstin: value('inv-customer-gstin'),
        payment_mode: value('inv-sale-mode'),
        payment_status: value('inv-sale-status'),
        notes: value('inv-sale-notes'),
        lines,
    };
    const paidInput=byId(`ops-${kind}-paid`);
    payload.amount_paid=paidInput?.value ? Number(paidInput.value) : null;
    if (asDraft) {
        const draftId=byId(`ops-${kind}-draft-id`).value;
        if (draftId) await apiClient.put(`/inventory/drafts/${draftId}`,{version:Number(byId(`ops-${kind}-draft-id`).dataset.version),document:payload});
        else await apiClient.post(`/inventory/drafts/${kind}`,payload);
        showToast('Draft saved. Stock and cash are unchanged.','success');
        byId(`ops-${kind}-draft-id`).value='';
        clearDocument(kind);
        window.dispatchEvent(new Event('operations-refresh'));
        return;
    }
    const editingDraft=byId(`ops-${kind}-draft-id`).value;
    let result;
    if(editingDraft){
        await apiClient.put(`/inventory/drafts/${editingDraft}`,{version:Number(byId(`ops-${kind}-draft-id`).dataset.version),document:payload});
        result=await apiClient.post(`/inventory/drafts/${editingDraft}/post`,{});
        byId(`ops-${kind}-draft-id`).value='';
    }else {
        const signature=kind+JSON.stringify(payload);
        if(!documentRequestKeys.has(signature)) documentRequestKeys.set(signature,crypto.randomUUID());
        payload.request_key=documentRequestKeys.get(signature);
        result=await apiClient.post(`/inventory/${isPurchase ? 'purchases' : 'sales'}`, payload);
        documentRequestKeys.delete(signature);
    }
    showToast(isPurchase ? `Purchase ${result.purchase_no} saved.` : `Invoice ${result.invoice_no} saved.`, 'success');
    await loadBootstrap();
    await loadReports();
    clearDocument(kind);
    window.dispatchEvent(new Event('operations-refresh'));
    if (shouldPrint) await printDocument(kind, result.id);
}

function reportQuery() {
    const params = new URLSearchParams({
        from_date: value('inv-report-from'),
        to_date: value('inv-report-to'),
        q: value('inv-report-search'),
        payment_status: value('inv-report-status'),
    });
    if (value('inv-report-type')) params.set('goods_type_id', value('inv-report-type'));
    if (value('inv-report-item')) params.set('item_id', value('inv-report-item'));
    return params.toString();
}

function paymentPill(status) {
    const label = String(status || 'Pending');
    return `<span class="payment-pill ${escapeHtml(label.toLowerCase().replace(/\s+/g, '-'))}">${escapeHtml(label)}</span>`;
}

function renderDocumentRows(kind, rows) {
    const isPurchase = kind === 'purchase';
    const body = byId(isPurchase ? 'inv-purchase-report-body' : 'inv-sale-report-body');
    const columns = isPurchase ? 11 : 10;
    body.innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row[isPurchase ? 'purchase_no' : 'invoice_no'])}</strong></td>
            <td>${escapeHtml(row[isPurchase ? 'purchase_date' : 'sale_date'])}</td>
            <td>${escapeHtml(row[isPurchase ? 'supplier_name' : 'customer_name'])}</td>
            ${isPurchase ? `<td>${escapeHtml(row.supplier_invoice_no || '-')}</td>` : ''}
            <td>${escapeHtml(row.payment_mode || '-')}</td>
            <td>${paymentPill(row.payment_status)}</td>
            <td>${money(row.subtotal)}</td>
            <td>${money(row.tax_total)}</td>
            <td>${money(row.discount_total)}</td>
            <td><strong>${money(row.grand_total)}</strong></td>
            <td><button class="row-print" type="button" data-print-kind="${kind}" data-print-id="${row.id}" title="Print"><i class="ph ph-printer"></i></button></td>
        </tr>
    `).join('') : `<tr><td colspan="${columns}" class="inventory-empty">No ${isPurchase ? 'purchase' : 'sales'} records found.</td></tr>`;
}

function renderStockReport(rows) {
    byId('inv-stock-report-body').innerHTML = rows.length ? rows.map((item) => `
        <tr>
            <td>${escapeHtml(item.sku || '')}</td>
            <td><strong>${escapeHtml(item.item_name)}</strong></td>
            <td>${escapeHtml(item.goods_type || 'Uncategorised')}</td>
            <td>${quantity(item.opening_quantity)}</td>
            <td class="positive">+${quantity(item.inward_quantity)}</td>
            <td class="negative">−${quantity(item.outward_quantity)}</td>
            <td><strong>${quantity(item.closing_quantity)} ${escapeHtml(item.unit || '')}</strong></td>
            <td>${money(item.average_cost)}</td>
            <td><strong>${money(item.stock_value)}</strong></td>
            <td>${money(item.estimated_profit)}</td>
            <td>${stockStatus({ ...item, available_quantity: item.closing_quantity })}</td>
        </tr>
    `).join('') : '<tr><td colspan="11" class="inventory-empty">No stock records found.</td></tr>';
}

function renderRecentActivity(rows) {
    byId('inv-activity-report-body').innerHTML = rows.length ? rows.map((row) => {
        const kind = String(row.kind || '').toLowerCase();
        return `
            <tr>
                <td><span class="activity-kind ${escapeHtml(kind)}">${escapeHtml(row.kind)}</span></td>
                <td><strong>${escapeHtml(row.number)}</strong></td>
                <td>${escapeHtml(row.date)}</td>
                <td>${escapeHtml(row.party)}</td>
                <td>${paymentPill(row.payment_status)}</td>
                <td><strong>${money(row.amount)}</strong></td>
                <td><button class="row-print" type="button" data-print-kind="${kind}" data-print-id="${row.id}" title="Print"><i class="ph ph-printer"></i></button></td>
            </tr>
        `;
    }).join('') : '<tr><td colspan="7" class="inventory-empty">No activity in this period.</td></tr>';
}

async function loadReports() {
    if (reportsLoading) return;
    reportsLoading = true;
    try {
        const result = await apiClient.get(`/inventory/reports?${reportQuery()}`);
        state.reports = result;
        const summary = result.summary || {};
        byId('inv-report-purchases').textContent = money(summary.purchase_total);
        byId('inv-report-sales').textContent = money(summary.sale_total);
        byId('inv-report-margin').textContent = money(summary.estimated_profit);
        byId('inv-report-stock-value').textContent = money(summary.stock_value);
        byId('inv-report-opening').textContent = quantity(summary.opening_units);
        byId('inv-report-low').textContent = String(summary.low_stock_items || 0);
        byId('inv-report-purchase-count').textContent = `${summary.purchase_count || 0} documents · ${quantity(summary.purchase_units)} units`;
        byId('inv-report-sale-count').textContent = `${summary.sale_count || 0} invoices · ${quantity(summary.sale_units)} units`;
        byId('inv-report-closing-units').textContent = `${quantity(summary.closing_units)} units on hand`;
        byId('inv-report-purchase-due').textContent = money(summary.pending_purchase_value);
        byId('inv-report-sale-due').textContent = money(summary.pending_sale_value);
        byId('inv-report-purchase-due-count').textContent = `${summary.pending_purchase_count || 0} pending documents`;
        byId('inv-report-sale-due-count').textContent = `${summary.pending_sale_count || 0} pending invoices`;
        byId('inv-flow-opening').textContent = quantity(summary.opening_units);
        byId('inv-flow-inward').textContent = `+${quantity(summary.purchase_units)}`;
        byId('inv-flow-outward').textContent = `−${quantity(summary.sale_units)}`;
        byId('inv-flow-closing').textContent = quantity(summary.closing_units);
        byId('inv-purchase-tax').textContent = money(summary.purchase_tax);
        byId('inv-sale-tax').textContent = money(summary.sale_tax);
        byId('inv-purchase-discount').textContent = money(summary.purchase_discount);
        byId('inv-sale-discount').textContent = money(summary.sale_discount);
        const updated = result.generated_at ? new Date(result.generated_at) : new Date();
        byId('inv-report-updated').textContent = `Updated ${updated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
        renderDocumentRows('purchase', result.purchases || []);
        renderDocumentRows('sale', result.sales || []);
        renderStockReport(result.balance || result.stock || []);
        renderRecentActivity(result.recent_activity || []);
    } finally {
        reportsLoading = false;
    }
}

function printHeader(title, documentNo) {
    const schoolName = state.school.school_name || state.school.SchoolName || state.school.name || 'Institute ERP';
    const address = [
        state.school.address || state.school.Address,
        state.school.city || state.school.City,
        state.school.state || state.school.State,
    ].filter(Boolean).join(', ');
    return `
        <header class="print-header">
            <div><h1>${escapeHtml(schoolName)}</h1><p>${escapeHtml(address)}</p></div>
            <div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(documentNo)}</p></div>
        </header>
    `;
}

function documentPrintMarkup(kind, document) {
    const isPurchase = kind === 'purchase';
    const number = document[isPurchase ? 'purchase_no' : 'invoice_no'];
    const docDate = document[isPurchase ? 'purchase_date' : 'sale_date'];
    const party = document[isPurchase ? 'supplier_name' : 'customer_name'];
    const phone = document[isPurchase ? 'supplier_phone' : 'customer_phone'];
    const gstin = document[isPurchase ? 'supplier_gstin' : 'customer_gstin'];
    return `
        <article class="print-document">
            ${printHeader(isPurchase ? 'PURCHASE VOUCHER' : 'TAX INVOICE', number)}
            <div class="print-meta">
                <div><strong>Document No:</strong> ${escapeHtml(number)}</div>
                <div><strong>Date:</strong> ${escapeHtml(docDate)}</div>
                <div><strong>Payment Mode:</strong> ${escapeHtml(document.payment_mode || '')}</div>
                <div><strong>Status:</strong> ${escapeHtml(document.payment_status || '')}</div>
            </div>
            <div class="print-party">
                <div><strong>${isPurchase ? 'Supplier' : 'Bill To'}:</strong> ${escapeHtml(party)}</div>
                <div><strong>Phone:</strong> ${escapeHtml(phone || '-')}</div>
                <div><strong>GSTIN:</strong> ${escapeHtml(gstin || '-')}</div>
                ${isPurchase ? `<div><strong>Supplier Invoice:</strong> ${escapeHtml(document.supplier_invoice_no || '-')}</div>` : '<div></div>'}
            </div>
            <table>
                <thead><tr><th>#</th><th>Item</th><th>Type</th><th>Qty</th><th>Rate</th><th>Tax</th><th>Discount</th><th>Total</th></tr></thead>
                <tbody>${(document.lines || []).map((line, index) => `
                    <tr>
                        <td>${index + 1}</td>
                        <td>${escapeHtml(line.item_name)}<br><small>${escapeHtml(line.sku || '')}</small></td>
                        <td>${escapeHtml(line.goods_type || '')}</td>
                        <td>${quantity(line.quantity)} ${escapeHtml(line.unit || '')}</td>
                        <td>${money(line.unit_price)}</td>
                        <td>${money(line.tax_amount)} (${quantity(line.tax_rate)}%)</td>
                        <td>${money(line.discount)}</td>
                        <td>${money(line.line_total)}</td>
                    </tr>
                `).join('')}</tbody>
            </table>
            <div class="print-totals">
                <div><span>Subtotal</span><strong>${money(document.subtotal)}</strong></div>
                <div><span>Discount</span><strong>${money(document.discount_total)}</strong></div>
                <div><span>Tax</span><strong>${money(document.tax_total)}</strong></div>
                <div><span>Grand Total</span><strong>${money(document.grand_total)}</strong></div>
            </div>
            <p><strong>Notes:</strong> ${escapeHtml(document.notes || '-')}</p>
            <div class="print-signatures"><span>Prepared By</span><span>Authorised Signatory</span></div>
        </article>
    `;
}

async function printDocument(kind, id) {
    const isPurchase = kind === 'purchase';
    const result = await apiClient.get(`/inventory/${isPurchase ? 'purchases' : 'sales'}/${id}`);
    const document = result[isPurchase ? 'purchase' : 'sale'];
    byId('inv-print-sheet').innerHTML = documentPrintMarkup(kind, document);
    byId('inv-print-sheet').setAttribute('aria-hidden', 'false');
    window.print();
    byId('inv-print-sheet').setAttribute('aria-hidden', 'true');
}

function reportPrintMarkup() {
    const summary = state.reports.summary || {};
    const purchases = state.reports.purchases || [];
    const sales = state.reports.sales || [];
    const balance = state.reports.balance || state.reports.stock || [];
    return `
        <article class="print-document">
            ${printHeader('INVENTORY REPORT', `${value('inv-report-from') || 'Beginning'} to ${value('inv-report-to') || 'Today'}`)}
            <div class="print-meta">
                <div><strong>Purchase Total:</strong> ${money(summary.purchase_total)}</div>
                <div><strong>Sales Total:</strong> ${money(summary.sale_total)}</div>
                <div><strong>Estimated Profit:</strong> ${money(summary.estimated_profit)}</div>
                <div><strong>Closing Stock Value:</strong> ${money(summary.stock_value)}</div>
                <div><strong>Movement:</strong> ${quantity(summary.opening_units)} + ${quantity(summary.purchase_units)} − ${quantity(summary.sale_units)} = ${quantity(summary.closing_units)}</div>
                <div><strong>Low Stock Alerts:</strong> ${summary.low_stock_items || 0}</div>
            </div>
            <h2>Stock Balance</h2>
            <table>
                <thead><tr><th>SKU</th><th>Item</th><th>Opening</th><th>Inward</th><th>Outward</th><th>Closing</th><th>Avg Cost</th><th>Value</th></tr></thead>
                <tbody>${balance.map((item) => `
                    <tr><td>${escapeHtml(item.sku || '')}</td><td>${escapeHtml(item.item_name)}</td><td>${quantity(item.opening_quantity)}</td><td>${quantity(item.inward_quantity)}</td><td>${quantity(item.outward_quantity)}</td><td>${quantity(item.closing_quantity)} ${escapeHtml(item.unit || '')}</td><td>${money(item.average_cost)}</td><td>${money(item.stock_value)}</td></tr>
                `).join('')}</tbody>
            </table>
            <h2>Purchase Register</h2>
            <table>
                <thead><tr><th>No.</th><th>Date</th><th>Supplier</th><th>Status</th><th>Tax</th><th>Total</th></tr></thead>
                <tbody>${purchases.map((row) => `<tr><td>${escapeHtml(row.purchase_no)}</td><td>${escapeHtml(row.purchase_date)}</td><td>${escapeHtml(row.supplier_name)}</td><td>${escapeHtml(row.payment_status)}</td><td>${money(row.tax_total)}</td><td>${money(row.grand_total)}</td></tr>`).join('')}</tbody>
            </table>
            <h2>Sales Register</h2>
            <table>
                <thead><tr><th>No.</th><th>Date</th><th>Customer</th><th>Status</th><th>Tax</th><th>Total</th></tr></thead>
                <tbody>${sales.map((row) => `<tr><td>${escapeHtml(row.invoice_no)}</td><td>${escapeHtml(row.sale_date)}</td><td>${escapeHtml(row.customer_name)}</td><td>${escapeHtml(row.payment_status)}</td><td>${money(row.tax_total)}</td><td>${money(row.grand_total)}</td></tr>`).join('')}</tbody>
            </table>
        </article>
    `;
}

function printReport() {
    byId('inv-print-sheet').innerHTML = reportPrintMarkup();
    byId('inv-print-sheet').setAttribute('aria-hidden', 'false');
    window.print();
    byId('inv-print-sheet').setAttribute('aria-hidden', 'true');
}

function activateTab(tabName, updateHash = true) {
    const valid = ['items', 'purchases', 'sales', 'reports'];
    const target = valid.includes(tabName) ? tabName : 'items';
    document.querySelectorAll('[data-inventory-tab]').forEach((button) => {
        button.classList.toggle('active', button.dataset.inventoryTab === target);
    });
    document.querySelectorAll('[data-inventory-panel]').forEach((panel) => {
        panel.classList.toggle('active', panel.dataset.inventoryPanel === target);
    });
    if (updateHash) history.replaceState(null, '', `#${target}`);
    if (target === 'reports') runAction(loadReports, 'Unable to load inventory reports.');
}

function activateReportView(viewName) {
    document.querySelectorAll('[data-report-view]').forEach((button) => {
        button.classList.toggle('active', button.dataset.reportView === viewName);
    });
    document.querySelectorAll('[data-report-panel]').forEach((panel) => {
        panel.classList.toggle('active', panel.dataset.reportPanel === viewName);
    });
}

function wireEvents() {
    document.querySelectorAll('[data-inventory-tab]').forEach((button) => {
        button.addEventListener('click', () => activateTab(button.dataset.inventoryTab));
    });
    byId('inv-save-type').addEventListener('click', () => runAction(saveGoodsType));
    byId('inv-save-item').addEventListener('click', () => runAction(saveItem));
    byId('inv-refresh-stock').addEventListener('click', () => runAction(loadBootstrap, 'Unable to refresh stock.'));
    byId('inv-add-purchase-line').addEventListener('click', () => addLine('purchase'));
    byId('inv-add-sale-line').addEventListener('click', () => addLine('sale'));
    byId('inv-save-purchase').addEventListener('click', () => runAction(() => saveDocument('purchase')));
    byId('inv-save-print-purchase').addEventListener('click', () => runAction(() => saveDocument('purchase', true)));
    byId('inv-save-sale').addEventListener('click', () => runAction(() => saveDocument('sale')));
    byId('inv-save-print-sale').addEventListener('click', () => runAction(() => saveDocument('sale', true)));
    byId('inv-clear-purchase').addEventListener('click', () => clearDocument('purchase'));
    byId('inv-clear-sale').addEventListener('click', () => clearDocument('sale'));
    byId('inv-load-reports').addEventListener('click', () => runAction(loadReports, 'Unable to load inventory reports.'));
    byId('inv-print-report').addEventListener('click', printReport);
    byId('inv-report-type').addEventListener('change', () => {
        renderReportItemFilter();
        runAction(loadReports, 'Unable to load inventory reports.');
    });
    ['inv-report-from', 'inv-report-to', 'inv-report-item', 'inv-report-status'].forEach((id) => {
        byId(id).addEventListener('change', () => runAction(loadReports, 'Unable to load inventory reports.'));
    });
    document.querySelectorAll('[data-report-view]').forEach((button) => {
        button.addEventListener('click', () => activateReportView(button.dataset.reportView));
    });
    byId('inv-report-search').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') runAction(loadReports, 'Unable to load inventory reports.');
    });
    document.querySelector('[data-inventory-panel="reports"]').addEventListener('click', (event) => {
        const button = event.target.closest('[data-print-kind]');
        if (button) runAction(() => printDocument(button.dataset.printKind, button.dataset.printId), 'Unable to print this document.');
    });
    window.addEventListener('hashchange', () => activateTab(location.hash.slice(1), false));
    window.setInterval(() => {
        if (!document.hidden && document.querySelector('[data-inventory-panel="reports"]').classList.contains('active')) {
            loadReports().catch((error) => console.warn('Inventory live refresh failed', error));
        }
    }, 30000);
}

async function init() {
    const currentDate = today();
    byId('inv-purchase-date').value = currentDate;
    byId('inv-sale-date').value = currentDate;
    byId('inv-report-from').value = monthStart();
    byId('inv-report-to').value = currentDate;
    wireEvents();
    addLine('purchase');
    addLine('sale');
    const [profile] = await Promise.all([
        getSchoolProfileCached().catch(() => ({})),
        loadBootstrap(),
        loadReports(),
    ]);
    state.school = profile || {};
    activateTab(location.hash.slice(1) || 'items', false);
}

document.addEventListener('DOMContentLoaded', () => {
    init().catch((error) => {
        console.error(error);
        showToast(error.message || 'Unable to load Inventory.', 'error');
    });
});

document.addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit-item]');
    const archive = event.target.closest('[data-archive-item]');
    if (edit) {
        const item = state.items.find(i => String(i.id) === edit.dataset.editItem);
        if (!item) return;
        editingItemId = item.id;
        for (const [field, key] of Object.entries({name:'item_name',sku:'sku',type:'goods_type_id',unit:'unit',reorder:'reorder_level',description:'description'})) byId(`inv-item-${field}`).value = item[key] ?? '';
        byId('inv-save-item').textContent = 'Save Changes';
        byId('inv-item-name').focus();
    }
    if (archive && await askText('Archive zero-stock item; retain transaction history')) runAction(async () => {
        await apiClient.delete(`/inventory/items/${archive.dataset.archiveItem}`);
        await loadBootstrap();
    });
});

window.addEventListener('inventory-draft-save', e => runAction(() => saveDocument(e.detail, false, true)));
window.addEventListener('inventory-draft-edit', e => {
    const draft=e.detail, data=JSON.parse(draft.payload), kind=draft.kind;
    const fields=kind==='purchase' ? {date:'purchase_date',mode:'payment_mode',status:'payment_status',notes:'notes'} : {date:'sale_date',mode:'payment_mode',status:'payment_status',notes:'notes'};
    for (const [field,key] of Object.entries(fields)) byId(`inv-${kind}-${field}`).value=data[key] ?? '';
    const party=kind==='purchase'?'supplier':'customer';
    for (const field of ['name','phone','gstin']) byId(`inv-${party}-${field}`).value=data[`${party}_${field}`] ?? '';
    if(kind==='purchase') byId('inv-supplier-invoice').value=data.supplier_invoice_no||'';
    byId(`ops-${kind}-paid`).value=data.amount_paid??'';
    byId(`ops-${kind}-draft-id`).value=draft.id;
    byId(`ops-${kind}-draft-id`).dataset.version=draft.version;
    byId(`inv-${kind}-lines`).innerHTML='';
    data.lines.forEach(line=>addLine(kind,line));
    document.querySelector(`[data-inventory-tab="${kind==='purchase'?'purchases':'sales'}"]`)?.click();
    byId(`inv-${kind}-date`).focus();
});
window.addEventListener('inventory-data-refresh',()=>runAction(async()=>{await loadBootstrap();await loadReports();}));
window.addEventListener('inventory-item-cancel',()=>{
    editingItemId=null;
    for(const id of ['inv-item-name','inv-item-sku','inv-item-description']) byId(id).value='';
    byId('inv-item-reorder').value='0';
    byId('inv-save-item').textContent='Add Item';
});
