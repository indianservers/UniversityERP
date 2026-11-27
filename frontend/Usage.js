import './common/grid-headers.js';
import { API_BASE } from './common/runtime-config.js';

const $ = id => document.getElementById(id);
const company = new URLSearchParams(location.search).get('company') === '1';
const number = value => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value);
const money = value => value == null ? 'Quote required' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(value);
const bytes = value => value >= 1048576 ? `${number(value / 1048576)} MB` : `${number(value / 1024)} KB`;
let password = company ? sessionStorage.getItem('company_core_admin_password') || '' : '';
let period = 'daily', data, requestChart, healthChart, sequence = 0;

async function api(path, options = {}) {
    const response = await fetch(`${API_BASE}${path}`, {
        credentials: 'include', cache: 'no-store', ...options,
        headers: { ...(company ? { 'X-Company-Admin-Password': password } : {}), ...options.headers },
    });
    const body = await response.json();
    if (!response.ok) {
        if (company && response.status === 401) $('companyLogin').hidden = false;
        if (!company && response.status === 401) window.location.href = 'Login.html';
        throw new Error(typeof body.detail === 'string' ? body.detail : 'Unable to load usage. Check your access and try again.');
    }
    return body;
}

function cell(row, value) {
    const td = document.createElement('td'); td.textContent = value; row.append(td);
}

function render() {
    const { totals: t, monthly: m, plan: p, billing: b } = data;
    $('content').hidden = false;
    $('pack').textContent = p.pack;
    $('studentTier').textContent = `${p.student_count == null ? 'Student count unavailable' : `${number(p.student_count)} current students`} · ${p.tier_label} · ${p.source === 'override' ? 'Company-admin override' : 'Automatic monthly pricing'}`;
    $('consumed').textContent = number(m.requests);
    $('allowanceText').textContent = p.quota === null ? 'API requests · allowance not configured' : `requests used · ${number(p.quota)} included`;
    const percentage = p.quota ? m.requests / p.quota * 100 : (m.requests ? 100 : 0);
    $('progress').value = Math.min(100, percentage);
    $('quotaBadge').textContent = p.quota === null ? 'UNCONFIGURED' : `${number(percentage)}% USED`;
    $('quotaNote').textContent = p.quota === null ? 'Set an allowance to calculate overages.' : `${number(b.free_requests_remaining)} free requests remaining · ${number(b.extra_requests)} extra requests. Resets ${new Date(b.resets_at).toLocaleDateString(undefined, { timeZone: 'UTC' })} (UTC).`;
    $('estimate').textContent = p.pack === 'Unavailable' ? 'Unavailable' : money(b.estimated_monthly_inr);
    $('billBreakdown').textContent = `${money(b.base_price_inr)} school plan + ${money(b.extra_usage_inr)} extra usage`;
    const renderCards = (id, items) => $(id).replaceChildren(...items.map(([label, value, note]) => {
        const card = document.createElement('article'); card.className = 'metric';
        const name = document.createElement('span'); name.className = 'muted'; name.textContent = label;
        const strong = document.createElement('strong'); strong.textContent = value;
        const hint = document.createElement('span'); hint.className = 'muted'; hint.textContent = note;
        card.append(name, strong, hint); return card;
    }));
    renderCards('billingCards', [
        ['Current students', p.student_count == null ? 'Unavailable' : number(p.student_count), p.tier_label],
        ['Free requests remaining', b.free_requests_remaining == null ? 'Not configured' : number(b.free_requests_remaining), 'Current UTC calendar month'],
        ['Extra API requests', b.extra_requests == null ? 'Not configured' : number(b.extra_requests), p.per_thousand == null ? 'Rate not configured' : `${money(p.per_thousand)} per 1,000 requests`],
        ['Extra usage cost', money(b.extra_usage_inr), 'Added to the monthly school plan'],
    ]);
    const metrics = [
        ['API requests', number(t.requests), 'All measured school API traffic'],
        ['Successful requests', number(t.billable), 'HTTP 200–399 · all outcomes count for billing'],
        ['Server error rate', `${number(t.requests ? t.errors / t.requests * 100 : 0)}%`, `${number(t.errors)} server errors · HTTP 500+`],
        ['Average response', t.requests ? `${number(t.duration_ms / t.requests)} ms` : '—', 'Application time, including streaming'],
        ['Data sent', bytes(t.outbound), 'Measured API response bodies'],
        ['Data received', bytes(t.inbound), 'Consumed API request bodies'],
        ['Slow requests', number(t.slow), 'Responses taking more than 1 second'],
        ['Client errors', number(t.rejected), 'HTTP 400–499 · included in monthly usage'],
    ];
    renderCards('cards', metrics);
    $('modules').replaceChildren(...data.modules.map(module => {
        const tr = document.createElement('tr');
        [module.module, number(module.requests), number(module.billable), number(module.errors), `${number(module.duration_ms / module.requests)} ms`, bytes(module.outbound)].forEach(v => cell(tr, v));
        return tr;
    }));
    if (!data.modules.length) { const tr = document.createElement('tr'); cell(tr, 'No measured activity yet.'); tr.firstChild.colSpan = 6; $('modules').append(tr); }
    $('empty').hidden = t.requests > 0;
    $('range').textContent = `${period === 'daily' ? 'Last 30 days' : period === 'weekly' ? 'Last 12 weeks' : 'Last 12 months'} · UTC`;
    $('chartPeriod').textContent = period.toUpperCase();
    $('tracking').textContent = `Tracking started ${new Date(data.started_at).toLocaleString()}. Expanded all-request tracking started ${new Date(data.all_requests_started_at).toLocaleString()}. Earlier excluded requests cannot be backfilled; previously recorded requests (including errors) are included in the current-month estimate. Shared server CPU/RAM is not attributed to individual schools.`;
    $('planPack').value = p.source === 'automatic' ? 'Automatic' : p.pack; $('planQuota').value = p.quota ?? ''; $('planBase').value = p.base_price ?? ''; $('planRate').value = p.per_thousand ?? '';
    updatePlanInputs();
    requestChart?.destroy(); healthChart?.destroy();
    const labels = data.series.map(row => row.start);
    const options = { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, usePointStyle: true } } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 7 } }, y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#eef0f5' } } } };
    if (window.Chart) {
        const dataset = (label, key, color) => ({ label, data: data.series.map(row => row[key]), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, tension: .25 });
        requestChart = new Chart($('requestsChart'), { type: 'line', data: { labels, datasets: [dataset('All requests (billing basis)', 'requests', '#6366f1'), dataset('Successful', 'billable', '#10b981')] }, options });
        healthChart = new Chart($('healthChart'), { type: 'bar', data: { labels, datasets: [dataset('Server errors', 'errors', '#f87171'), dataset('Slow requests', 'slow', '#fbbf24')] }, options });
    }
    $('export').disabled = false;
}

async function load() {
    const current = ++sequence;
    $('refresh').disabled = true; $('status').className = ''; $('status').textContent = 'Loading usage…';
    $('content').hidden = true; $('export').disabled = true;
    try {
        const query = new URLSearchParams({ period });
        if (company) query.set('school', $('school').value);
        const result = await api(`${company ? '/company-admin/usage' : '/usage'}?${query}`);
        if (current !== sequence) return;
        data = result; render();
        $('status').textContent = `Updated ${new Date(data.updated_at).toLocaleString()} · School: ${company ? $('school').selectedOptions[0]?.textContent : data.school}`;
    } catch (error) {
        if (current !== sequence) return;
        $('status').textContent = error.message; $('status').className = 'error';
    } finally { if (current === sequence) $('refresh').disabled = false; }
}

async function initialize() {
    if (company) {
        $('back').href = 'CompanyAdmin.html'; $('back').textContent = '← Company admin';
        $('companyLogin').hidden = true;
        try {
            const schools = await api('/company-admin/usage/schools');
            $('school').replaceChildren(...schools.map(s => new Option(s.name, s.id)));
            const requestedSchool = new URLSearchParams(location.search).get('school');
            if (schools.some(s => s.id === requestedSchool)) $('school').value = requestedSchool;
            $('schoolControl').hidden = false; $('planPanel').hidden = false; $('companyLogin').hidden = true;
        } catch (error) { $('status').textContent = error.message; $('status').className = 'error'; return; }
    }
    await load();
}

function updatePlanInputs() {
    const free = $('planPack').value === 'Free';
    const automatic = $('planPack').value === 'Automatic';
    $('planQuota').readOnly = free || automatic; $('planBase').readOnly = free || automatic;
    $('planRate').readOnly = automatic;
    if (free) { $('planQuota').value = 5000; $('planBase').value = 0; }
}
$('planPack').addEventListener('change', updatePlanInputs);
$('refresh').addEventListener('click', () => company && !$('school').value ? initialize() : load());
$('school').addEventListener('change', () => { $('planStatus').textContent = ''; load(); });
document.querySelectorAll('[data-period]').forEach(button => button.addEventListener('click', () => {
    period = button.dataset.period;
    document.querySelectorAll('[data-period]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    if (!company || $('school').value) load();
}));
$('loginForm').addEventListener('submit', async event => { event.preventDefault(); password = $('password').value; await initialize(); });
$('planForm').addEventListener('submit', async event => {
    event.preventDefault();
    const school = $('school').value;
    const optional = id => $(id).value === '' ? null : Number($(id).value);
    $('savePlan').disabled = true; $('planStatus').textContent = 'Saving…'; $('planStatus').className = '';
    try {
        await api(`/company-admin/usage/plan?${new URLSearchParams({ school })}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pack: $('planPack').value, quota: optional('planQuota'), base_price: optional('planBase'), per_thousand: optional('planRate') }) });
        $('planStatus').textContent = 'Pack saved. No payment collected.'; await load();
    } catch (error) { $('planStatus').textContent = error.message; $('planStatus').className = 'error'; }
    finally { $('savePlan').disabled = false; }
});
$('export').addEventListener('click', () => {
    if (!data) return;
    const keys = ['start', 'requests', 'billable', 'errors', 'rejected', 'duration_ms', 'inbound', 'outbound', 'slow'];
    const headers = keys.map(key => key === 'billable' ? 'successful_requests' : key);
    const csv = [headers.join(','), ...data.series.map(row => keys.map(key => row[key]).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a'); a.href = url; a.download = `usage-${period}.csv`; a.click(); URL.revokeObjectURL(url);
});
initialize();
