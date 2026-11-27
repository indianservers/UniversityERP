import { loadStylesheet } from './load-stylesheet.js';
loadStylesheet(new URL('./grid-headers.css', import.meta.url));

// Shared by native tables and virtualized grids. Explicit categories take priority
// for domain-specific headings that cannot be inferred from their visible label.
const categories = [
    ['risk', /\b(absent|absence|dues?|overdue|pending|unpaid|failed?|arrears|shortage|shortfall|deficit|outstanding|errors?|missing|unmarked|late|lop|conflict|severity|attention)\b/i],
    ['positive', /\b(present|attendance|paid|collected|received|passed?|eligible|success|approved)\b/i],
    ['finance', /\b(fees?|amount|balance|payments?|salary|price|cost|debit|credit|income|expense|tax|discount|refund|receipts?|concession|pay|gross|net|deductions?|additions|increments|cash|opening|closing|payable|billable|subscription|interest|rate|voucher|utr)\b|[₹$€£]/i],
    ['time', /\b(dates?|days?|months?|year|yr|time|timing|sessions?|periods?|hours|duration|joined|updated|created|dob|doj|birthday|expires|expiry|validity|schedule|holidays|working|worked|punch|check-in|early exit|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\b|^\d{1,2}$|^P\d+$/i],
    ['academic', /\b(class|course|section|sec|subject|exam|examination|marks|grade|score|rank|percent|pct|percentage|result|assessment|term|semester|trend|qualification|board|university|batch|assignment|obtained|maximum|max|topper|highest|average)\b|%/i],
    ['identity', /\b(name|students?|faculty|staff|teacher|admission|admn|adm|roll|id|code|phone|mobiles?|email|contact|parent|guardian|address|department|apaar|pen|aadhar|father|mother|gender|sex|age|blood|photo|user|username|owner|actor|admin|recipient|customer|supplier|driver|visitor|host|coordinator|designation|institute|school|complainant|relationship)\b/i],
    ['action', /\b(actions?|details?|view|edit|manage|select|status|record|access|approval|review|consent|lock|stage|priority|complete|ready|queued|download|preview|copy|ack|printed|signed)\b/i],
    ['operations', /\b(item|sku|qty|quantity|count|capacity|copies|books?|accession|inventory|vehicle|buses|bus|route|stop|pickup|drop|room|bed|hostler|meal|mess|diet|location|venue|area|block|device|module|requests?|response|data|database|deployment|backend|channel|message|campaign|source|type|category|reference|field|value|order|method|mode|metric|task|event|file|title)\b/i],
];
const paths = {
    identity: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    academic: 'm2 9 10-5 10 5-10 5-10-5 M6 11v6c4 3 8 3 12 0v-6 M22 9v7',
    time: 'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2 M8 14h3 M8 17h6',
    positive: 'M9 12l2 2 4-4 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    risk: 'M12 8v5 M12 16h.01 M10 3 1 19h22L14 3z',
    finance: 'M3 5h18v14H3z M3 9h18 M16 14h2 M7 14h3',
    action: 'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4',
    operations: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
};
const icons = Object.fromEntries(Object.entries(paths).map(([key, path]) => [key,
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`)}")`]));
const selector = 'thead th, table > tr > th, table > tbody > tr:first-child > th, .ag-header-cell, .ag-header-group-cell, [role="columnheader"]';

function decorate(header) {
    if (header.closest('[data-grid-headers="off"]')) return;
    const target = header.querySelector('.ag-header-cell-text, .ag-header-group-text') || header;
    const label = target.cloneNode(true);
    label.querySelectorAll('.erp-header-icon, .erp-column-resizer, .ag-header-icon, select, input, .sort-indicator').forEach(node => node.remove());
    const text = (label.textContent || '').replace(/[_\u2190-\u21ff]/g, ' ').trim();
    const explicit = header.dataset.columnCategory;
    const category = Object.hasOwn(paths, explicit) ? explicit : categories.find(([, pattern]) => pattern.test(text))?.[0] || 'operations';
    if (!text || /^(#|no\.?|s\.?\s*no\.?)$/i.test(text) || header.matches('[scope="row"]') || header.querySelector('input[type="checkbox"]')) {
        delete header.dataset.gridCategory;
        header.querySelectorAll('.erp-header-icon').forEach(icon => icon.remove());
        return;
    }
    header.dataset.gridCategory = category;
    // Put icons inside sort buttons so existing click targets and keyboard support stay intact.
    const host = header.querySelector('.ag-header-cell-text, .ag-header-group-text, button') || header;
    let icon = header.querySelector('.erp-header-icon');
    // Day/period numbers and existing page icons need no extra visual weight.
    if (/^(\d{1,2}|P\d+|[IVX]+|[MTWFS])$/i.test(text) || host.querySelector('svg, i, img, [data-lucide], .lucide, [class*="ph-"]')) {
        icon?.remove();
        return;
    }
    if (!icon) {
        icon = document.createElement('span');
        icon.className = 'erp-header-icon';
        icon.setAttribute('aria-hidden', 'true');
        host.prepend(icon);
    }
    if (icon.parentElement !== host) host.prepend(icon);
    icon.style.setProperty('--header-icon', icons[category]);
}

function start() {
    if (document.body.hasAttribute('data-coe-workspace')) return;
    const scan = root => {
        if (root.nodeType !== 1) return;
        if (root.matches(selector)) decorate(root);
        root.querySelectorAll(selector).forEach(decorate);
    };
    scan(document.body);
    const pending = new Set();
    let frame;
    new MutationObserver(records => {
        for (const record of records) {
            if (record.type === 'attributes' && record.attributeName === 'data-column-category') {
                pending.add(record.target);
                continue;
            }
            if (record.target.closest?.('.erp-header-icon')) continue;
            const element = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            const header = element?.closest(selector);
            if (header) pending.add(header);
            for (const node of record.addedNodes) {
                if (node.nodeType === 1 && !node.matches('.erp-header-icon')) pending.add(node);
            }
        }
        if (!pending.size || frame) return;
        frame = requestAnimationFrame(() => {
            frame = null;
            for (const node of pending) if (node.isConnected) scan(node);
            pending.clear();
        });
    }).observe(document.body, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-column-category']});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
else start();
