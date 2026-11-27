import { apiFetch, parseResponsePayload, getSchoolProfileCached, getSessionUserCached } from './common/common.js';
import { styleSchoolBrands } from './common/school-brand.js';
import { analyze, aggregate, money, compactMoney, pctText, percent, statusOf, isRisk, pivotAccounts, exactRupees } from './fee-intelligence-model.mjs';
import 'ag-grid-community/styles/ag-theme-alpine.css';
import 'ag-grid-community/styles/ag-theme-balham.css';
let gridModule;

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const icons = { executive: 'crown', revenue: 'chart-bar', recovery: 'target', heads: 'stack', audit: 'table' };
const titles = { executive: 'Executive Command Center', revenue: 'Revenue Intelligence', recovery: 'Collections & Recovery', heads: 'Fee Head Analytics', audit: 'Transactional Audit Grid' };
const descriptions = { executive: 'Fee performance, collections intelligence, and revenue health.', revenue: 'Demand, concessions, realization, and performance drivers.', recovery: 'Prioritized balances and existing collection workflows.', heads: 'Dynamic fee components, contribution, and collection performance.', audit: 'Receipt-level records, refunds, data exceptions, and financial verification.' };
const state = { tab: 'executive', snapshot: null, model: null, profile: {}, user: {}, filters: {}, grid: null, charts: [], gridState: null, gridFilters: null, request: 0, controller: null, inspector: null, inspectorTab: 'details', mobilePage: 1, mobileSort: 'date', auditView: 'all', modalRows: null, key: '' };
const auditHistory = new Map();
const tabNames = Object.keys(titles);
const form = $('#fi-filters');
let toastTimer;
function toast(message) { $('#fi-toast').textContent = message; $('#fi-toast').classList.add('is-visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#fi-toast').classList.remove('is-visible'), 4500); }
function error(message) { $('#fi-status').textContent = message; $('#fi-status').dataset.kind = 'error'; }
function getStorage(key) { try { return JSON.parse(localStorage.getItem(state.key + key) || 'null'); } catch { return null; } }
function saveStorage(key, value) { try { localStorage.setItem(state.key + key, JSON.stringify(value)); return true; } catch { toast('Browser storage is unavailable. Filters remain active for this visit.'); return false; } }
function readFilters() {
  const data = new FormData(form), result = {};
  for (const key of ['course','section','head','mode','seat','category']) result[key] = data.getAll(key).filter(Boolean);
  for (const key of ['from','to','search','status','population','structure','group']) result[key] = data.get(key) || '';
  result.exceptions = data.has('exceptions');
  return result;
}
function setFilters(filters) {
  for (const [key, value] of Object.entries(filters)) {
    const element = form.elements.namedItem(key);
    if (!element) continue;
    if (element.type === 'checkbox') element.checked = Boolean(value);
    else if (element.multiple) { [...element.options].forEach(option => { option.selected = value?.includes(option.value) || !value?.length && !option.value; }); renderMultiSelect(element, element.options[0]?.text || 'All'); }
    else element.value = value;
  }
}
function options(name, values, selected = [], placeholder = 'All') {
  const element = form.elements.namedItem(name);
  element.innerHTML = `<option value="">${esc(placeholder)}</option>` + [...new Set(values)].filter(Boolean).sort((a,b) => a.localeCompare(b, undefined, { numeric: true })).map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join('');
  [...element.options].forEach(option => { option.selected = selected.includes(option.value) || !selected.length && !option.value; });
  renderMultiSelect(element, placeholder);
}
function renderMultiSelect(element, placeholder) {
  let details = element.nextElementSibling;
  if (!details?.classList.contains('fi-select')) {
    details = document.createElement('details'); details.className = 'fi-select';
    element.after(details); element.hidden = true;
  }
  const selected = [...element.selectedOptions].filter(option => option.value);
  details.innerHTML = `<summary>${esc(selected.length === 1 ? selected[0].text : selected.length ? selected.length + ' selected' : placeholder)}<i aria-hidden="true" class="ph ph-caret-down"></i></summary><div class="fi-option-popover"><input type="search" data-option-search aria-label="Search ${esc(element.name)} options" placeholder="Search options…"><button type="button" data-multi-clear="${esc(element.name)}">Clear selection</button><div>${[...element.options].filter(option=>option.value).map(option=>`<button type="button" role="checkbox" aria-checked="${option.selected}" data-multi="${esc(element.name)}" data-value="${esc(option.value)}"><i aria-hidden="true" class="ph ph-${option.selected?'check-square':'square'}"></i>${esc(option.text)}</button>`).join('')}</div></div>`;
}
function populateFilters(selected = readFilters()) {
  const snapshot = state.snapshot;
  const year = $('#academicYear');
  year.innerHTML = [...new Set([snapshot.academic_year, ...snapshot.years])].map(value => `<option>${esc(value)}</option>`).join('');
  year.value = snapshot.academic_year;
  const all = snapshot.accounts;
  options('course', all.map(row => row.course), selected.course, 'All courses');
  const scoped = all.filter(row => !selected.course?.length || selected.course.includes(row.course));
  options('section', scoped.map(row => row.section), selected.section, 'All sections');
  options('head', scoped.map(row => row.head), selected.head, 'All fee heads');
  options('category', all.map(row => row.category), selected.category, 'All categories');
  options('seat', all.map(row => row.seat), selected.seat, 'All seat types');
  options('mode', snapshot.transactions.map(row => row.mode), selected.mode, 'All modes');
  setFilters(selected);
}
async function loadReport({ preserve = true } = {}) {
  const request = ++state.request;
  state.controller?.abort(); state.controller = new AbortController();
  const selected = preserve ? readFilters() : { population: 'active', structure: 'Standard', group: 'course' };
  const year = $('#academicYear').value;
  $('#fi-status').dataset.kind = 'loading'; $('#fi-status').textContent = 'Reading a consistent, read-only fee ledger snapshot…';
  $('#fi-view').setAttribute('aria-busy', 'true');
  document.querySelectorAll('[data-action=refresh]').forEach(button => button.disabled = true);
  try {
    const response = await apiFetch('/fee-intelligence/snapshot' + (year ? `?academic_year=${encodeURIComponent(year)}` : ''), { signal: state.controller.signal, cache: 'no-store' });
    const data = await parseResponsePayload(response);
    if (!response.ok || data.error) throw new Error(data.detail || data.error || 'Unable to load fee intelligence');
    if (request !== state.request) return false;
    state.snapshot = data;
    auditHistory.clear();
    populateFilters(preserve ? readFilters() : selected);
    state.filters = readFilters(); state.mobilePage = 1;
    $('#fi-status').textContent = '';
    if (!applyFilters()) return false;
    $('#fi-updated').textContent = 'Updated ' + new Date(data.generated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST';
    return true;
  } catch (failure) {
    if (failure.name === 'AbortError' || request !== state.request) return false;
    error(failure.message + (state.snapshot ? ' The previous snapshot remains visible; it is not refreshed.' : ' Use Refresh Data to retry.'));
    if (!state.snapshot) $('#fi-view').innerHTML = `<section class="fi-card fi-missing"><i aria-hidden="true" class="ph ph-warning-circle"></i><strong>No financial totals loaded</strong><p>${esc(failure.message)}</p><button data-action="refresh">Retry loading ledger</button></section>`;
    return false;
  } finally {
    if (request === state.request) { $('#fi-view').removeAttribute('aria-busy'); document.querySelectorAll('[data-action=refresh]').forEach(button => button.disabled = false); }
  }
}
function applyFilters() {
  if (!state.snapshot) return false;
  const filters = readFilters();
  if (filters.from && filters.to && filters.from > filters.to) { error('The receipt start date must be on or before the end date.'); return false; }
  try {
    state.filters = filters; state.model = analyze(state.snapshot, filters); state.mobilePage = 1;
    document.querySelectorAll('.fi-select[open]').forEach(details => details.open = false);
    $('#fi-status').textContent = '';
    const scoped = filters.from || filters.to || filters.mode.length || filters.search;
    $('#fi-scope-text').textContent = `${state.snapshot.academic_year} · ${state.model.metrics.students} students · ${state.model.accounts.length} fee accounts · Demand and balances are full-session${scoped ? ' for accounts matching receipt filters; cash flow uses the selected period/mode' : '; receipt cash flow covers the selected session'}.`;
    saveStorage('last-filters', filters); render();
    return true;
  } catch (failure) { error(failure.message); return false; }
}
function destroyViews() {
  for (const chart of state.charts) chart.destroy(); state.charts = [];
  if (state.grid) { state.gridState = state.grid.getColumnState(); state.gridFilters = state.grid.getFilterModel(); state.grid.destroy(); state.grid = null; }
}
function kpi(label, value, icon, tone = '', detail = 'View supporting records', drill = 'accounts') {
  return `<button class="fi-kpi" data-tone="${tone}" data-drill="${drill}"><span><i aria-hidden="true" class="ph ph-${icon}"></i>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(detail)}</small></button>`;
}
function card(title, icon, body, classes = '') { return `<section class="fi-card ${classes}"><h2><i aria-hidden="true" class="ph ph-${icon}"></i>${esc(title)}</h2>${body}</section>`; }
function missing(title, detail) { return `<div class="fi-missing"><i aria-hidden="true" class="ph ph-info"></i><strong>${esc(title)}</strong><p>${esc(detail)}</p></div>`; }
function canvas(id, small = false) { return `<div class="fi-chart${small ? ' fi-chart-small' : ''}"><canvas id="${id}" role="img" aria-label="${esc(id.replaceAll('-', ' '))}"></canvas></div>`; }
function meter(value) { return `<div class="fi-meter" aria-hidden="true"><b style="width:${Math.min(100, Math.max(0, value || 0))}%"></b></div>`; }
function badge(text, tone = '') { return `<span class="fi-badge" data-tone="${tone}">${esc(text)}</span>`; }
function table(headers, rows, caption = '') {
  return `<div class="fi-table-scroll"><table class="fi-table">${caption ? `<caption class="fi-sr">${esc(caption)}</caption>` : ''}<thead><tr>${headers.map(header => `<th scope="col">${esc(header)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(row => '<tr>' + row.map(cell => `<td>${cell}</td>`).join('') + '</tr>').join('') : `<tr><td colspan="${headers.length}">No matching records</td></tr>`}</tbody></table></div>`;
}
function groupButton(group, field) { return `<button data-group="${field}" data-value="${esc(group.name)}">${esc(group.name)} <i aria-hidden="true" class="ph ph-arrow-up-right"></i></button>`; }
function insightsPanel(expanded = false) {
  const insights = state.model.insights;
  return `<section class="fi-card fi-insights"><div class="fi-insight-banner"><h2><i aria-hidden="true" class="ph ph-sparkle"></i> Intelligence &amp; recommendations</h2><p>Explainable analysis · ${esc(state.snapshot.academic_year)} · As of ${esc(state.model.asOf)}</p></div><div class="fi-insight-list">${(expanded ? insights : insights.slice(0, 4)).map((insight, index) => `<article class="fi-insight" data-kind="${insight.kind}"><strong>${esc(insight.title)}</strong><p>${esc(insight.text)}</p><div class="fi-card-actions">${insight.course ? `<button data-group="course" data-value="${esc(insight.course)}">Inspect class</button>` : insight.field ? `<button data-group="${esc(insight.field)}" data-value="${esc(insight.value)}">Inspect segment</button>` : insight.drill ? `<button data-drill="${esc(insight.drill)}">Supporting records</button>` : ''}<button data-insight-index="${index}">Evidence <i aria-hidden="true" class="ph ph-info"></i></button></div></article>`).join('')}${!expanded && insights.length > 4 ? `<button data-action="insights">View all ${insights.length} intelligence findings <i aria-hidden="true" class="ph ph-arrow-right"></i></button>` : ''}<p class="fi-note">Balance priorities do not imply overdue fees. Open Evidence for the period and calculation rule.</p></div></section>`;
}
function groupTable(field = state.filters.group || 'course', limit = 10) {
  return table(['Segment', 'Net demand', 'Collected', 'Collection %'], state.model.groups[field].slice(0, limit).map(row => [groupButton(row, field), money(row.net), money(row.paid), pctText(row.collectionPct) + meter(row.collectionPct)]));
}
function heatmapTable() {
  const field = state.filters.group || 'course';
  return table(['Segment', 'Collection %'], state.model.groups[field].slice(0, 10).map(row => [groupButton(row, field), pctText(row.collectionPct) + meter(row.collectionPct)]));
}
function forecastCard() {
  const forecast = state.model.forecast;
  return card('Month-end collection run rate', 'trend-up', forecast.available ? `<div class="fi-callout"><strong>${money(forecast.projected)}</strong><span>Projected session collections at month end</span><span>Additional ${money(forecast.additional)} over ${forecast.remainingDays} remaining days.</span></div><p class="fi-note">${esc(forecast.reason)} ${esc(forecast.basis)}</p>` : missing('Insufficient recent collection history', forecast.reason));
}
function executiveView() {
  const { metrics: m, forecast, audit } = state.model;
  const risk = [...state.model.groups.course].sort((a,b) => b.outstanding-a.outstanding).slice(0, 6);
  return `<div class="fi-kpis">${kpi('Gross fee demand', money(m.gross), 'coins', '', 'Before recorded concessions')}${kpi('Collected revenue', money(m.paid), 'wallet', 'good', 'Session receipts less refunds', 'payments')}${kpi('Outstanding dues', money(m.outstanding), 'warning', 'bad', 'Positive balances; credits kept separate', 'outstanding')}${kpi('Collection percentage', pctText(m.collectionPct), 'percent', 'good', 'Net collections ÷ net demand')}${kpi('Projected collection', forecast.available ? money(forecast.projected) : 'Not enough data', 'target', '', 'Month-end run rate · tap for method', 'forecast')}${kpi('Recovery-priority students', m.riskStudents.toLocaleString('en-IN'), 'users-three', 'bad', 'Student total below 25% or exception', 'risk')}</div>
  <div class="fi-dashboard">${insightsPanel()}${card('Revenue realization', 'chart-donut', `<div class="fi-realization">${canvas('fi-realization')}<div class="fi-donut-label"><strong>${pctText(percent(m.applied,m.applied+m.outstanding))}</strong><span>applied collections / open balances</span></div></div><div class="fi-legend-totals"><span>Net demand<strong>${compactMoney(m.net)}</strong></span><span>Credits / advances<strong>${compactMoney(m.advance)}</strong></span></div>`)}${card('Monthly receipt cash flow', 'chart-line-up', canvas('fi-monthly') + `<p class="fi-note">Net receipts in selected period: <strong>${money(state.model.periodPaid)}</strong>. Undated records remain in session totals but cannot appear on a time axis.</p>`)}${card('Collection heatmap by segment', 'squares-four', heatmapTable())}${card('Top outstanding segments', 'users-three', table(['Segment','Outstanding'],risk.map(row=>[groupButton(row,'course'),money(row.outstanding)])))}${forecastCard()}${card('Payment health & data quality', 'heartbeat', `<div class="fi-callout"><strong>${pctText(m.collectionPct)}</strong><span>Session balance coverage</span>${meter(m.collectionPct)}</div><div class="fi-legend-totals"><span>Flagged lines<strong>${audit.exceptions}</strong></span><span>Refund records<strong>${audit.refunds}</strong></span></div><p class="fi-note">On-time payment and settlement scores are unavailable without contractual due dates and bank settlement records.</p>`)}</div>`;
}
function revenueView() {
  const { metrics:m, prior, growth } = state.model;
  const delta = growth === null ? 'No previous-session demand available' : `${growth >= 0 ? '+' : ''}${growth.toFixed(1)}% vs ${state.snapshot.previous_year} full session`;
  return `<div class="fi-kpis">${kpi('Gross fee demand',money(m.gross),'coins','','Before concessions')}${kpi('Net fee demand',money(m.net),'wallet','good','Gross less recorded concessions')}${kpi('Realized revenue',money(m.paid),'check-circle','','Net receipts after refunds','payments')}${kpi('Unrealized demand',money(m.outstanding),'calendar-x','bad','Positive account balances','outstanding')}${kpi('Net demand growth',growth===null?'Unavailable':`${growth>=0?'+':''}${growth.toFixed(1)}%`,'chart-line-up','',delta,'comparison')}${kpi('Average net fee / student',m.students?money(Math.round(m.net/m.students)):'—','student','','Unique students, not fee-head rows')}</div>
  <div class="fi-stack"><div class="fi-grid-two">${card('Revenue comparison by segment','chart-bar',canvas('fi-comparison')+'<p class="fi-note">Current session net demand and net collected amounts. Click a segment to inspect its accounts.</p>')}${card('Monthly receipts & refunds','chart-line-up',canvas('fi-monthly')+'<p class="fi-note">Monthly targets are not configured; no artificial target line is shown.</p>')}</div><div class="fi-grid-three">${card('Revenue bridge · selected session','chart-bar',canvas('fi-bridge',true)+'<p class="fi-note">Gross demand − concessions = net demand. Refunds reduce collections, not fee demand.</p>')}${card('Cohort revenue realization','users',groupTable())}${card('Concession impact','seal-percent',canvas('fi-concessions',true)+`<p class="fi-note">${money(m.concession)} recorded concessions (${pctText(percent(m.concession,m.gross))} of gross demand). Scholarship and write-off classifications are not separately recorded.</p>`)}</div><div class="fi-grid-two">${insightsPanel()}${card('Top revenue-generating segments','ranking',groupTable(state.filters.group,12)+`<p class="fi-note">Previous session: ${prior?money(prior.net)+' net demand; '+money(prior.paid)+' net collections. Full-session comparison; cohort membership may differ.':'No comparable session data.'}</p>`)}</div></div>`;
}
function recoveryView() {
  const {metrics:m} = state.model; const priorities = state.model.students.filter(student => student.outstanding > 0);
  return `<div class="fi-kpis">${kpi('Total outstanding',money(m.outstanding),'coins','bad','Positive fee-account balances','outstanding')}${kpi('Contractually overdue','Unavailable','clock','', 'Due dates are not stored','capabilities')}${kpi('Priority students',String(m.riskStudents),'users-three','bad','Below 25% paid or a balance exception','risk')}${kpi('Session realization',pctText(m.collectionPct),'percent','good','Not a recovery-rate estimate')}${kpi('Promises to pay','Not recorded','handshake','','No promise ledger is configured','capabilities')}${kpi('Advance / credit balance',money(m.advance),'wallet','good','Not deducted from other students’ dues','advances')}</div>
  <div class="fi-grid-two">${card('Prioritized student balances','list-numbers',table(['Student','Class','Outstanding','Review priority'],priorities.slice(0,25).map(row=>[`<button data-student="${esc(row.id)}">${esc(row.name)}</button>`,esc(row.course),money(row.outstanding),badge(row.priority?'Low realization / exception':'Balance review',row.priority?'warn':'' )]))+`<p class="fi-note">${priorities.length} unique students with open balances. Priority uses total student realization across fee heads; contractual due dates are not available.</p><div class="fi-card-actions"><button data-drill="outstanding">View all supporting balances</button><a class="fi-card-link" href="FeeReports.html">Prepare fee reminders <i aria-hidden="true" class="ph ph-arrow-up-right"></i></a></div>`)}<div class="fi-stack">${forecastCard()}${card('Outstanding aging','hourglass',missing('Due dates are not recorded','The 0–30, 31–60, 61–90, 91–180 and 180+ day buckets cannot be calculated reliably. A last payment date is not a fee due date.'))}${card('Recovery workflow','path',`<p>Use the existing fee reminder and communication workspaces. Sending, scheduling, and approvals remain in those workflows.</p><div class="fi-card-actions"><a class="fi-card-link" href="FeeReports.html">Fee reminders</a><a class="fi-card-link" href="MegaCommunication.html">Communication center</a><a class="fi-card-link" href="MessageQueue.html">Reminder history</a></div><p class="fi-note">Promises, assigned collectors, and opening-outstanding snapshots are not stored in the current fee model. Recovery rate and cashier rankings are not inferred from the payer field.</p>`)}</div>${card('Course-wise recovery opportunity','chart-bar',canvas('fi-outstanding'))}${insightsPanel()}</div>`;
}
function headsView() {
  const {metrics:m,groups} = state.model;
  const top = groups.head.slice(0,4);
  return `<div class="fi-kpis">${top.map(row=>kpi(row.name+' · collected',money(row.paid),'stack','',pctText(row.collectionPct)+' realization','head:'+row.name)).join('')}${top.length<4?Array.from({length:4-top.length},()=>kpi('Additional fee head','Not configured','stack','','All configured heads appear below','heads')).join(''):''}${kpi('Concessions',money(m.concession),'seal-percent','',pctText(percent(m.concession,m.gross))+' of gross demand')}${kpi('Net realization',money(m.paid),'wallet','good','Receipts less recorded refunds','payments')}</div>
  <div class="fi-stack"><div class="fi-head-dashboard">${insightsPanel()}${card('Fee head contribution · net demand','chart-donut',canvas('fi-head-donut')+`<p class="fi-note">${groups.head.length} configured / transacted heads. Click a slice for supporting accounts.</p>`)}${card('Fee heads across classes','chart-bar',canvas('fi-head-stack')+'<p class="fi-note">Net demand; top eight courses and six heads are shown. The drilldown table includes every head.</p>')}${card('Fee head receipt trends','chart-line-up',canvas('fi-head-trend'))}${card('Student category & seat-type analysis','users',groupTable('category')+groupTable('seat'))}</div>${card('Fee head drilldown · demand versus collection','table',table(['Fee head','Students','Gross','Concessions','Net demand','Collected','Refunds','Outstanding','Collection %'],groups.head.map(row=>[groupButton(row,'head'),String(row.students),money(row.gross),money(row.concession),money(row.net),money(row.paid),money(row.refunds),money(row.outstanding),pctText(row.collectionPct)+meter(row.collectionPct)])))}</div>`;
}
function auditView() {
  const a=state.model.audit;
  return `<div class="fi-kpis">${kpi('Transaction lines',a.count.toLocaleString('en-IN'),'receipt','','Individual payment / refund records','payments')}${kpi('Flagged transactions',String(a.exceptions),'warning','bad','Rule matches requiring review','exceptions')}${kpi('Non-positive entries',String(a.adjustments),'sliders-horizontal','','Not assumed to be approved adjustments','adjustments')}${kpi('Refund lines',String(a.refunds),'arrow-u-up-left','','Included as cash outflows','refunds')}${kpi('Missing receipts',String(a.missingReceipts),'file-x','bad','Positive payments without a receipt','exceptions')}${kpi('Selected-period cash flow',money(state.model.periodPaid),'wallet','good','Receipts less refunds in active scope','payments')}</div>
  <div class="fi-audit-layout">${card('Transaction Audit Grid','table',`<div class="fi-grid-tools"><div><label for="fi-audit-view">View</label><select id="fi-audit-view"><option value="all">All transactions</option><option value="exceptions">Exceptions only</option><option value="refunds">Refunds</option><option value="balances">Fee balances · ${state.filters.structure==='AllInOneRow'?'Multi-head':'Standard'}</option></select><select id="grid-theme" aria-label="Grid theme"><option value="ag-theme-quartz">Quartz · light</option><option value="ag-theme-alpine">Alpine · light</option><option value="ag-theme-quartz-dark">Quartz · dark</option><option value="ag-theme-alpine-dark">Alpine · dark</option><option value="ag-theme-balham-dark">Balham · high density</option></select></div><div><details><summary><i aria-hidden="true" class="ph ph-columns"></i> Columns</summary><div id="fi-columns" class="fi-column-list"></div></details><button data-action="clear-grid">Reset grid</button><button data-action="export-selected"><i aria-hidden="true" class="ph ph-download-simple"></i> Export selection</button><button data-action="review-selected">Inspect selection</button></div></div><div id="fee-grid" class="fi-audit-grid ag-theme-quartz" aria-label="Fee audit records"></div><div id="fi-audit-mobile" class="fi-audit-mobile"></div><div class="fi-grid-summary"><span id="fi-grid-count"></span><span>Shift-click headers for multiple sorting · Drag headers to reorder · Floating filters per column</span></div>`)}<div class="fi-grid-three">${card('Audit insights & exceptions','sparkle',`<div class="fi-insight" data-kind="warn"><strong>Deterministic review rules</strong><p>Duplicate signatures compare student, head, kind, amount, date, time, mode, and reference. Shared multi-head receipts are legitimate. A flag is a review request, not evidence of fraud.</p></div><div class="fi-card-actions"><button data-drill="exceptions">Review flagged records</button><a class="fi-card-link" href="FeeAuditLog.html">Existing fee audit history</a></div>`)}${card('Reconciliation coverage','git-merge',missing('Bank settlement records unavailable','Receipt presence is checked, but settlement matching cannot be asserted without a bank reference ledger.'))}${card('Audit summary · selected scope','clipboard-text',`<div class="fi-callout"><span>Net cash flow <strong>${money(state.model.periodPaid)}</strong></span><span>Session net collections <strong>${money(state.model.metrics.paid)}</strong></span><span>Account-level advances <strong>${money(state.model.metrics.advance)}</strong></span></div><p class="fi-note">Pending / total fee columns repeat the linked account balance for context. They must never be summed across receipt lines. Balance view exports each account once.</p>`)}</div></div>`;
}
function render() {
  if(!state.model) return;
  closeInspector(); destroyViews();
  $('#fi-view').setAttribute('aria-labelledby','fi-tab-'+state.tab);
  $('#fi-view').innerHTML = ({executive:executiveView,revenue:revenueView,recovery:recoveryView,heads:headsView,audit:auditView})[state.tab]();
  $('#fi-title').textContent=titles[state.tab]; $('#fi-title-icon').className='ph ph-'+icons[state.tab]; $('#fi-subtitle').textContent=descriptions[state.tab];
  document.querySelectorAll('[data-tab]').forEach(button=>{const active=button.dataset.tab===state.tab;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
  if(state.tab==='audit') initGrid().catch(failure=>error(failure.message)); else renderCharts();
}
function switchTab(tab) { if(!tabNames.includes(tab)) return; state.tab=tab; location.hash=tab; render(); }
function chart(id,type,labels,datasets,{group=null,stacked=false,doughnut=false}={}) {
  const element=$('#'+id); if(!element) return;
  const meaningful=datasets.some(dataset=>dataset.data.some(value=>value!==0));
  if(!labels.length||!meaningful){element.parentElement.innerHTML=missing('No chartable values','No dated or non-zero records match this scope. Use the supporting tables for complete ledger records.');return;}
  const colors=['#038dcc','#00b58c','#f5b92e','#a08aee','#719db8','#ef7c85'];
  datasets=datasets.map((dataset,index)=>({borderWidth:type==='line'?2:0,pointRadius:3,borderRadius:4,backgroundColor:type==='doughnut'?colors:colors[index%colors.length],borderColor:colors[index%colors.length],...dataset}));
  const c=new Chart(element,{type,data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,animation:false,cutout:'74%',plugins:{legend:{position:'bottom',labels:{boxWidth:9,font:{size:10},color:'#36536c'}},tooltip:{callbacks:{label:context=>`${context.dataset.label||context.label}: ${money(Math.round(context.parsed.y??context.parsed))}`}}},...(type==='doughnut'?{}:{scales:{x:{stacked,grid:{display:false},ticks:{font:{size:10},color:'#526f87',maxRotation:25}},y:{stacked,beginAtZero:true,ticks:{callback:value=>compactMoney(value),font:{size:9},color:'#526f87'},grid:{color:'#edf2f7'}}}}),onClick:(_event,elements)=>{if(!elements.length||!group)return;const index=elements[0].index;drillGroup(group,labels[index]);}}});
  state.charts.push(c);
}
function renderCharts() {
  const m=state.model, metric=m.metrics, groups=m.groups[state.filters.group||'course'].slice(0,10), months=m.monthly.slice(-6);
  chart('fi-realization','doughnut',['Applied collections','Outstanding'],[{label:'Realization',data:[metric.applied,metric.outstanding]}]);
  chart('fi-monthly','bar',months.map(row=>row.month),[{label:'Receipts',data:months.map(row=>row.received)},{label:'Refunds',data:months.map(row=>row.refunds)}]);
  chart('fi-comparison','bar',groups.map(row=>row.name),[{label:'Net demand',data:groups.map(row=>row.net)},{label:'Net collected',data:groups.map(row=>row.paid)}],{group:state.filters.group});
  chart('fi-bridge','bar',['Gross demand','Concessions','Net demand'],[{label:'Recorded fee bridge',data:[metric.gross,-metric.concession,metric.net],backgroundColor:['#038dcc','#f5b92e','#00b58c']}]);
  chart('fi-concessions','doughnut',['Net demand','Concessions'],[{label:'Demand',data:[Math.max(0,metric.net),Math.max(0,metric.concession)]}]);
  const heads=m.groups.head;
  chart('fi-head-donut','doughnut',heads.map(row=>row.name),[{label:'Net demand',data:heads.map(row=>Math.max(0,row.net))}],{group:'head'});
  const classes=m.groups.course.slice(0,8);
  chart('fi-head-stack','bar',classes.map(row=>row.name),heads.slice(0,6).map(head=>({label:head.name,data:classes.map(course=>aggregate(course.rows.filter(row=>row.head===head.name)).net)})),{stacked:true,group:'course'});
  chart('fi-head-trend','line',months.map(row=>row.month),heads.slice(0,5).map(head=>({label:head.name,data:months.map(month=>m.transactions.filter(row=>row.head===head.name&&row.date.startsWith(month.month)).reduce((sum,row)=>sum+(row.kind==='Refund'?-row.amount:row.amount),0))})));
  const outstanding=[...m.groups.course].sort((a,b)=>b.outstanding-a.outstanding).slice(0,10);
  chart('fi-outstanding','bar',outstanding.map(row=>row.name),[{label:'Outstanding',data:outstanding.map(row=>row.outstanding)}],{group:'course'});
}
function auditRows() {
  const model=state.model;
  if(state.auditView==='balances') return state.filters.structure==='AllInOneRow'?pivotAccounts(model.accounts):model.accounts.map(account=>({...account,status:statusOf(account)}));
  return model.transactions.filter(row=>state.auditView==='refunds'?row.kind==='Refund':state.auditView==='exceptions'?row.flags.length:true);
}
function currencyColumn(field,headerName,width=135) { return {field,headerName,width,filter:'agNumberColumnFilter',valueFormatter:params=>money(params.value)}; }
function columnsForView() {
  const balance=state.auditView==='balances', multi=balance&&state.filters.structure==='AllInOneRow';
  const columns=[{field:balance?'id':'student_id',headerName:'Student ID',width:135},{field:'name',headerName:'Student name',width:165},{field:'course',headerName:'Course',width:120},{field:'section',headerName:'Section',width:95},{field:'mobile',headerName:'Contact',width:130}];
  if(!multi) columns.push({field:'head',headerName:'Fee head',width:135});
  if(balance) {
    if(multi) for(const head of state.model.groups.head) columns.push({colId:'head:'+head.name,headerName:head.name,filter:'agNumberColumnFilter',valueGetter:params=>params.data?.heads?.[head.name]||0,valueFormatter:params=>money(params.value),width:135});
    columns.push(currencyColumn('gross','Gross demand'),currencyColumn('concession','Concessions'),currencyColumn('net','Net demand'),currencyColumn('received','Received'),currencyColumn('refunds','Refunds'),currencyColumn('paid','Net collected'),currencyColumn('outstanding','Outstanding'),currencyColumn('advance','Credit / advance'));
  } else columns.push({field:'id',headerName:'Record ID',width:110},{field:'kind',headerName:'Record kind',width:110},currencyColumn('amount','Received / refund'),currencyColumn('outstanding','Account pending'),currencyColumn('net','Account net fee'),{field:'date',headerName:'Transaction date',width:145,sort:'desc'},{field:'time',headerName:'Time',width:100},{field:'mode',headerName:'Payment mode',width:125},{field:'receipt',headerName:'Receipt no.',width:125},{field:'reference',headerName:'Payment reference',width:160},{field:'payer',headerName:'Paid by (not collector)',width:170},{field:'details',headerName:'Details',width:200},{field:'risk',headerName:'Review indicator',width:165,tooltipValueGetter:params=>params.data?.flags.join('; ')});
  columns.push({field:'status',headerName:'Balance status',width:120});
  columns.push({field:'flags',headerName:'Rule findings',width:220,valueFormatter:params=>(params.value||[]).join('; '),filterValueGetter:params=>(params.data?.flags||[]).join('; ')});
  columns.push({colId:'inspect',headerName:'Inspect',width:95,sortable:false,filter:false,floatingFilter:false,cellRenderer:params=>{const button=document.createElement('button');button.type='button';button.textContent='Inspect';button.style.cssText='font-size:10px;padding:2px 7px;min-height:25px';button.addEventListener('click',event=>{event.stopPropagation();inspectRow(params.data);});return button;}});
  return columns;
}
function gridPrefKey() { return `grid-${state.auditView}-${state.filters.structure}`; }
function saveGridPreferences() {
  if(!state.grid) return;
  saveStorage(gridPrefKey(),{columns:state.grid.getColumnState(),filters:state.grid.getFilterModel()});
}
async function initGrid() {
  const element = $('#fee-grid');
  element.innerHTML = '<div class="fi-missing">Loading transaction grid…</div>';
  const library = await (gridModule ||= import('ag-grid-community').then(module => { module.ModuleRegistry.registerModules([module.AllCommunityModule]); return module; }));
  if (state.tab !== 'audit' || element !== $('#fee-grid')) return;
  element.innerHTML = '';
  $('#fi-audit-view').value=state.auditView;
  const rows=auditRows(), pref=getStorage(gridPrefKey());
  state.grid=library.createGrid(element,{theme:'legacy',columnDefs:columnsForView(),rowData:rows,defaultColDef:{sortable:true,resizable:true,filter:'agTextColumnFilter',floatingFilter:true,minWidth:85},
    pagination:true,paginationPageSize:25,paginationPageSizeSelector:[10,25,50,100],rowSelection:{mode:'multiRow',checkboxes:true,headerCheckbox:true,enableClickSelection:false},
    getRowId:params=>params.data.key||params.data.id,animateRows:false,tooltipShowDelay:250,
    rowClassRules:{'fi-audit-review':params=>Boolean(params.data?.flags?.length),'fi-audit-refund':params=>params.data?.kind==='Refund'},
    onRowClicked:event=>inspectRow(event.data),onCellKeyDown:event=>{if(event.event.key==='Enter')inspectRow(event.data);},
    onFilterChanged:()=>{updateGridSummary();renderMobileRows();saveGridPreferences();},onSortChanged:()=>{renderMobileRows();saveGridPreferences();},
    onColumnMoved:event=>{if(event.finished)saveGridPreferences();},onColumnVisible:()=>{saveGridPreferences();renderColumns();},onSelectionChanged:updateGridSummary,
    suppressCellFocus:false,ensureDomOrder:true,
    onGridReady:event=>{if(pref?.columns)event.api.applyColumnState({state:pref.columns,applyOrder:true});if(pref?.filters)event.api.setFilterModel(pref.filters);}
  });
  renderColumns();updateGridSummary();renderMobileRows();
}
function renderColumns() {
  if(!state.grid||!$('#fi-columns'))return;
  $('#fi-columns').innerHTML=state.grid.getColumns().filter(column=>column.getColDef().field||column.getColId().startsWith('head:')).map(column=>`<label><input type="checkbox" data-column="${esc(column.getColId())}" ${column.isVisible()?'checked':''}>${esc(column.getColDef().headerName)}</label>`).join('');
}
function displayedRows() { const rows=[];if(state.grid)state.grid.forEachNodeAfterFilterAndSort(node=>rows.push(node.data));return rows; }
function updateGridSummary() {
  if(!state.grid||!$('#fi-grid-count'))return;
  const rows=displayedRows(),selected=state.grid.getSelectedRows().length;
  const total=state.auditView==='balances'?rows.reduce((sum,row)=>sum+(row.paid||0),0):rows.reduce((sum,row)=>sum+(row.kind==='Refund'?-row.amount:row.amount),0);
  $('#fi-grid-count').textContent=`${rows.length} rows · ${selected} selected · ${state.auditView==='balances'?'Session net collected':'Net cash flow'} ${money(total)}`;
}
function renderMobileRows() {
  const element=$('#fi-audit-mobile');if(!element||!state.grid)return;
  let rows=displayedRows();
  if(state.mobileSort==='amount')rows.sort((a,b)=>(b.amount??b.outstanding)-(a.amount??a.outstanding));
  else if(state.mobileSort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name));
  const pages=Math.max(1,Math.ceil(rows.length/10));state.mobilePage=Math.min(pages,state.mobilePage);
  element.innerHTML=`<label>Mobile sort <select id="fi-mobile-sort"><option value="date">Grid / date order</option><option value="amount">Amount · highest first</option><option value="name">Student name</option></select></label>`+rows.slice((state.mobilePage-1)*10,state.mobilePage*10).map(row=>`<article class="fi-mobile-row"><div><input type="checkbox" data-mobile-select="${esc(row.key||row.id)}" aria-label="Select record ${esc(row.id)}" ${state.grid.getRowNode(row.key||row.id)?.isSelected()?'checked':''}><strong>${esc(row.name)}</strong>${badge(row.kind||row.status,row.kind==='Refund'?'bad':'')}</div><div><span>${esc(row.student_id||row.id)} · ${esc(row.course)} ${esc(row.section)}</span><strong>${money(row.amount??row.outstanding)}</strong></div><div><span>${esc(row.head||'All fee heads')}</span><span>${esc(row.receipt||row.date||'')}</span></div>${row.flags?.length?badge(row.flags.join('; '),'warn'):''}<button data-row="${esc(row.key||row.id)}">Inspect record <i aria-hidden="true" class="ph ph-arrow-right"></i></button></article>`).join('')+(rows.length?'':missing('No records match','Reset the grid filters or choose a different ledger scope.'))+`<div class="fi-mobile-pager"><button data-action="mobile-prev" ${state.mobilePage===1?'disabled':''} aria-label="Previous records"><i aria-hidden="true" class="ph ph-caret-left"></i></button><span>Page ${state.mobilePage} / ${pages}</span><button data-action="mobile-next" ${state.mobilePage===pages?'disabled':''} aria-label="Next records"><i aria-hidden="true" class="ph ph-caret-right"></i></button></div>`;
  $('#fi-mobile-sort').value=state.mobileSort;
}
function inspectRow(row) { if(row.kind)openInspector(row);else inspectAccount(row.key||state.model.accounts.find(account=>account.id===row.id)?.key); }
function inspectAccount(key) {
  const account=state.model.accounts.find(row=>row.key===key);if(!account)return;
  const transactions=state.model.transactions.filter(row=>row.account===key);
  openInspector(transactions[0]||{id:'Account balance',account:key,student_id:account.id,name:account.name,course:account.course,section:account.section,head:account.head,amount:0,date:'',time:'',receipt:'',mode:'Not recorded',reference:'',details:'No matching receipt in the selected period',kind:'Account',flags:account.flags,status:statusOf(account)});
}
function closeInspector() { $('#fi-inspector').hidden=true;$('#fi-inspector-backdrop').hidden=true;state.inspector=null; }
function openInspector(row) { state.inspector=row;state.inspectorTab='details';renderInspector();$('#fi-inspector').hidden=false;$('#fi-inspector-backdrop').hidden=false;$('#fi-inspector [data-action=close-inspector]').focus(); }
function renderInspector() {
  const row=state.inspector;if(!row)return;
  const account=state.model.accounts.find(item=>item.key===row.account),history=state.snapshot.transactions.filter(item=>item.account===row.account).sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time));
  const details=[['Fee head',row.head],['Record ID',row.id],['Record kind',row.kind],['Transaction amount',money(row.amount)],['Transaction date',[row.date||row.raw_date||'Not recorded',row.time].filter(Boolean).join(' ')],['Payment mode',row.mode],['Receipt',row.receipt||'Not recorded / not applicable'],['Reference',row.reference||'Not recorded'],['Session net demand',money(account?.net)],['Session net collected',money(account?.paid)],['Current account pending',money(account?.outstanding)],['Credit / advance',money(account?.advance)]];
  let content='';
  if(state.inspectorTab==='details')content=`<dl class="fi-detail-list">${details.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><section class="fi-card"><h2>Review findings</h2>${[...(account?.flags||[]),...row.flags].map(flag=>badge(flag,'warn')).join(' ')||'<p class="fi-note">No configured rule triggered. This does not certify bank reconciliation.</p>'}<p class="fi-note">${esc(row.details)}</p></section>`;
  else if(state.inspectorTab==='timeline')content=`<p class="fi-note">Recorded payment and refund events for this fee account, across the entire selected academic session.</p><ol class="fi-timeline">${history.map(item=>`<li><strong>${esc(item.kind)} · ${money(item.amount)}</strong><span>${esc(item.date||item.raw_date)} ${esc(item.time)}</span><span>${esc(item.receipt?'Receipt '+item.receipt:item.details)}</span></li>`).join('')||'<li>No recorded events.</li>'}</ol>`;
  else if(state.inspectorTab==='receipts')content=history.filter(item=>item.receipt).map(item=>`<div class="fi-card"><strong>Receipt ${esc(item.receipt)}</strong><p>${esc(item.date)} · ${money(item.amount)}</p><button data-receipt="${esc(item.receipt)}">View receipt lines</button></div>`).join('')||missing('No receipt recorded','Refunds use their own source record ID. No receipt number is invented.');
  else {
    const history = auditHistory.get(row.student_id);
    const records = history?.records || [];
    content=`<div class="fi-card"><h2>Source audit history</h2>${history?.error ? `<p class="fi-note">${esc(history.error)}</p>` : history?.records ? table(['Date','Action','Actor','Amount','Reason'],records.map(record=>[esc(record.created_at),esc(record.action),esc(record.actor_username||record.actor_role||'Not recorded'),record.amount===null?'—':money(Math.round(Number(record.amount)*100)),esc(record.remarks||'')])) : '<p class="fi-note">Loading existing fee audit records…</p>'}<p class="fi-note">Up to 200 latest stored events for this student and session. No separate note ledger is created.</p><a class="fi-card-link" href="FeeAuditLog.html">Open fee audit log <i aria-hidden="true" class="ph ph-arrow-up-right"></i></a></div>${missing('Settlement matching is unavailable','No bank settlement ledger is connected. This transaction has not been marked reconciled by this page.')}`;
  }
  $('#fi-inspector').innerHTML=`<header><h2 id="fi-inspector-title">Transaction Inspection</h2><button data-action="close-inspector" aria-label="Close inspection panel"><i aria-hidden="true" class="ph ph-x"></i></button></header><div class="fi-person"><span><i aria-hidden="true" class="ph ph-user"></i></span><div><strong>${esc(row.name)}</strong><small>${esc(row.student_id)} · ${esc(row.course)} ${esc(row.section)}</small></div></div>${badge(row.kind==='Refund'?'Refund':row.status,row.flags.length?'warn':'')}<div class="fi-inspect-tabs" aria-label="Inspection views">${[['details','Details'],['timeline','Timeline'],['receipts','Receipts'],['audit','Audit / notes']].map(([tab,label])=>`<button data-inspect-tab="${tab}" aria-pressed="${state.inspectorTab===tab}">${label}</button>`).join('')}</div>${content}<section class="fi-card"><h2>Authorized workspaces</h2><p class="fi-note">Analytics never updates a fee, refund, or reconciliation state. Use the cashier’s existing validation and audit workflow for financial changes.</p><div class="fi-card-actions"><a class="fi-card-link" href="StudentDetailedView.html?stud_id=${encodeURIComponent(row.student_id)}&course=${encodeURIComponent(row.course)}&section=${encodeURIComponent(row.section)}">Student record</a><a class="fi-card-link" href="FeePayment.html">Cashier desk</a>${account?.mobile?`<a class="fi-card-link" href="tel:${esc(account.mobile.replace(/[^+\d]/g,''))}">Call recorded contact</a>`:''}<button data-action="export-inspector">Download record</button></div></section>`;
}
async function loadAuditHistory() {
  const student = state.inspector?.student_id;
  const snapshot = state.snapshot;
  if (!student || auditHistory.has(student)) return;
  auditHistory.set(student, { loading: true });
  try {
    const response = await apiFetch(`/feepayment/audit-logs?stud_id=${encodeURIComponent(student)}&academic_year=${encodeURIComponent(state.snapshot.academic_year)}&limit=200`);
    const data = await parseResponsePayload(response);
    if (state.snapshot !== snapshot) return;
    if (!response.ok) throw new Error(response.status === 403 ? 'Your role does not have permission to read the existing fee audit log.' : data.detail || 'Audit history is unavailable.');
    auditHistory.set(student, { records: data.logs || [] });
  } catch (failure) { if (state.snapshot === snapshot) auditHistory.set(student, { error: failure.message }); }
  if (state.inspector?.student_id === student && state.inspectorTab === 'audit') renderInspector();
}
function dialog(title,body) { $('#fi-dialog-title').textContent=title;$('#fi-dialog-content').innerHTML=body;if(!$('#fi-dialog').open)$('#fi-dialog').showModal(); }
function accountTable(rows) { return table(['Student ID','Name','Course / Section','Fee head','Gross','Concession','Net','Collected','Refunds','Outstanding','Credit'],rows.map(row=>[esc(row.id),`<button data-account="${esc(row.key)}">${esc(row.name)}</button>`,esc(row.course+' '+row.section),esc(row.head),money(row.gross),money(row.concession),money(row.net),money(row.paid),money(row.refunds),money(row.outstanding),money(row.advance)])); }
function transactionTable(rows) { return table(['Record','Student','Kind','Fee head','Date','Receipt','Amount','Review'],rows.map(row=>[`<button data-transaction="${esc(row.id)}">${esc(row.id)}</button>`,esc(row.name||row.student_id),esc(row.kind),esc(row.head),esc(row.date||'Not recorded'),esc(row.receipt||'—'),money(row.amount),esc(row.flags.join('; ')||'No rule triggered')])); }
function drill(type) {
  if(!state.model)return;
  if(type==='forecast')return dialog('Collection forecast methodology',`<p>${esc(state.model.forecast.reason)}</p><p>${esc(state.model.forecast.basis)}</p><p>${state.model.forecast.available?'Projected month-end session collection: '+money(state.model.forecast.projected):'No prediction has been generated.'}</p><p>It excludes future-dated and undated records from the run rate; it is not a promise-to-pay model.</p>`);
  if(type==='comparison')return dialog('Historical comparison',`<p>Current-session net demand: ${money(state.model.metrics.net)}.</p><p>${state.model.prior?'Previous-session net demand ('+esc(state.snapshot.previous_year)+'): '+money(state.model.prior.net):'No earlier session is available.'}</p><p>These are full-session cohorts, not like-for-like same-date growth. Current student category and active status are used where historical demographics are unavailable.</p>`);
  if(type==='capabilities')return dialog('Source data availability',capabilitiesHTML());
  const transactionTypes=['payments','refunds','exceptions','adjustments','date-exceptions'];
  if(transactionTypes.includes(type)) {
    const sourceRows=type==='date-exceptions'?state.snapshot.transactions.filter(row=>state.model.accounts.some(account=>account.key===row.account)).map(row=>({...row,name:state.model.accounts.find(account=>account.key===row.account)?.name})):state.model.transactions;
    const rows=sourceRows.filter(row=>type==='date-exceptions'?!row.date||row.date>state.model.asOf:type==='refunds'?row.kind==='Refund':type==='exceptions'?row.flags.length:type==='adjustments'?row.amount<=0:true);
    state.modalRows={kind:'transactions',rows};
    dialog('Supporting transaction records',`<p>${rows.length} transaction lines · net cash flow ${money(rows.reduce((sum,row)=>sum+(row.kind==='Refund'?-row.amount:row.amount),0))}. Showing the first 250 lines; the export includes every supporting line.</p>${transactionTable(rows.slice(0,250))}<div class="fi-card-actions"><button data-action="export-supporting">Export supporting CSV</button><button data-action="open-audit">Open audit grid</button></div>`);
  } else {
    const studentIds = new Set(type==='top-balances' ? [...state.model.students].filter(student=>student.outstanding>0).sort((a,b)=>b.outstanding-a.outstanding).slice(0,10).map(student=>student.id) : type==='missing-mobile' ? state.model.students.filter(student=>student.outstanding>0&&!String(student.mobile||'').replace(/\D/g,'')).map(student=>student.id) : state.model.students.filter(student=>student.priority).map(student=>student.id));
    const rows=state.model.accounts.filter(row=>['top-balances','missing-mobile','risk'].includes(type)?studentIds.has(row.id):type==='outstanding'?row.outstanding>0:type==='advances'?row.advance>0:type.startsWith('head:')?row.head===type.slice(5):true);
    state.modalRows={kind:'accounts',rows};
    const totals=aggregate(rows);
    dialog('Supporting fee accounts',`<p>${rows.length} accounts · ${totals.students} unique students · net demand ${money(totals.net)} · net collected ${money(totals.paid)} · outstanding ${money(totals.outstanding)}. Showing the first 250 rows; export includes all supporting accounts.</p>${accountTable(rows.slice(0,250))}<div class="fi-card-actions"><button data-action="export-supporting">Export supporting CSV</button></div>`);
  }
}
function drillGroup(field,value) {
  const group=state.model.groups[field]?.find(row=>row.name===value);if(!group)return;
  state.modalRows={kind:'accounts',rows:group.rows};
  dialog(value+' · supporting accounts',`<p>Net demand ${money(group.net)} · collected ${money(group.paid)} · outstanding ${money(group.outstanding)}.</p>${accountTable(group.rows.slice(0,250))}<div class="fi-card-actions"><button data-action="export-supporting">Export all supporting CSV</button><button data-apply-group="${esc(field)}" data-value="${esc(value)}">Apply this segment to all views</button></div>`);
}
function receiptDialog(number) {
  const rows=state.snapshot.transactions.filter(row=>row.receipt===number);
  const names=new Map(state.snapshot.accounts.map(account=>[account.key,account]));
  const normalized=rows.map(row=>({...row,name:names.get(row.account)?.name||row.student_id}));
  state.modalRows={kind:'transactions',rows:normalized};
  dialog('Receipt '+number,`<p>${esc(state.profile.school_name||state.profile.SchoolName||'Institution')} · ${esc(state.snapshot.academic_year)}</p><p>Source receipt lines, including multiple fee heads on the same receipt. Total: <strong>${money(rows.reduce((sum,row)=>sum+row.amount,0))}</strong></p>${transactionTable(normalized)}<div class="fi-card-actions"><button data-action="export-supporting">Download receipt lines CSV</button></div>`);
}
function capabilitiesHTML() { return `<p>Available: student-specific and course-master fee structures, custom heads, concessions, payments, refunds, receipt numbers, source dates, and existing fee audit history.</p><p>Not stored in a reliable ledger: contractual due dates, opening outstanding snapshots, separately classified write-offs or discounts, bank settlement matches, named collectors, promises to pay, and scheduled financial report delivery. These metrics are explicitly unavailable.</p><p>Use <a href="MegaCommunication.html">Communication Center</a> for existing reminder scheduling and <a href="MessageQueue.html">Message Queue</a> for delivery history. This page never queues a message automatically.</p>`; }
function policyHTML() { return `<div class="fi-policy-grid"><section><h3>Demand &amp; balances</h3><p>Gross demand = applicable assigned fee amount; if absent, applicable course-master head. Student override takes priority. AddToDue and seat / hostel rules follow the cashier.</p><p>Net demand = gross − recorded concessions. Net collected = receipts − recorded refunds. Balance = net demand − net collected.</p><p>Outstanding = sum of positive account balances. Advance / credit = sum of negative account balances, shown as positive credits. One student’s credit never cancels another student’s debt.</p></section><section><h3>Exact amounts &amp; populations</h3><p>Source amounts use Decimal, rounding each source line half-up to integer paise. Client totals use exact safe integers. Gross − concessions = net; net − net collected = outstanding − advances.</p><p>Standard and multi-head views share one student / fee-head ledger. Student KPIs deduplicate student IDs. Transactions never repeat fee demand in totals.</p><p>Default population: active students plus orphan transactions requiring review. Inactive students can be included. Current demographics are used when historical ones are unavailable.</p></section><section><h3>Dates, refunds &amp; comparisons</h3><p>Demand and balances are full-session. Date / mode filters select matching accounts and receipt cash flow; they do not rewrite historical demand. Backdated records use their source transaction date. Undated records remain in session totals but not date charts.</p><p>Refund records are reported as recorded cash outflows, not certified approvals. They reopen the account balance. No cancellation / settlement status is inferred.</p><p>Previous-session comparisons use full sessions with the same filters; they are not like-for-like cohort growth.</p></section><section><h3>Limits &amp; review flags</h3><p>Duplicate student structures use latest ID per student / head, matching the fee report override model, and are flagged. Multi-head receipts are legitimate. Possible duplicate transaction signatures, missing receipts, orphan students, invalid dates, future dates, non-positive amounts and excess refunds remain included and flagged.</p><p>The realization donut caps applied collections at each account’s positive net demand; credits and refund-related debt cannot erase another account’s applied collections.</p><p>Collection % = net collected / net demand; no percentage is fabricated for zero demand. Overpayments may produce more than 100%. Opening balances, contractual overdue aging, recovery efficiency and bank reconciliation cannot be derived from the available records.</p></section></div>`; }
const monetaryFields=new Set(['amount','gross','concession','net','received','refunds','paid','outstanding','advance','balance']);
function exportDataset({selected=false,supporting=false,inspector=false}={}) {
  let rows,columns,kind;
  if(inspector) { rows=[state.inspector];kind='transactions'; }
  else if(supporting&&state.modalRows){({rows,kind}=state.modalRows);}
  else if(state.grid) {
    rows=displayedRows();
    if(selected){const chosen=new Set(state.grid.getSelectedRows());rows=rows.filter(row=>chosen.has(row));if(!rows.length)throw new Error('Select at least one visible record before exporting.');}
    const visible=state.grid.getAllDisplayedColumns().filter(column=>column.getColDef().field||column.getColId().startsWith('head:'));
    columns=visible.map(column=>({label:column.getColDef().headerName,field:column.getColDef().field||column.getColId(),head:column.getColId().startsWith('head:')?column.getColId().slice(5):null}));
    kind=state.auditView==='balances'?'accounts':'transactions';
  } else { rows=state.filters.structure==='AllInOneRow'?pivotAccounts(state.model.accounts):state.model.accounts;kind='accounts'; }
  if(!columns)columns=kind==='transactions'?[['Record','id'],['Student ID','student_id'],['Name','name'],['Course','course'],['Section','section'],['Fee head','head'],['Kind','kind'],['Date','date'],['Mode','mode'],['Receipt','receipt'],['Amount (INR)','amount'],['Flags','flags']].map(([label,field])=>({label,field})):[['Student ID','id'],['Name','name'],['Course','course'],['Section','section'],['Fee head','head'],['Gross (INR)','gross'],['Concessions (INR)','concession'],['Net demand (INR)','net'],['Received (INR)','received'],['Refunds (INR)','refunds'],['Net collected (INR)','paid'],['Outstanding (INR)','outstanding'],['Advance / credit (INR)','advance']].map(([label,field])=>({label,field}));
  if(!state.grid&&!supporting&&!inspector&&state.filters.structure==='AllInOneRow')columns=columns.filter(column=>column.field!=='head').concat(state.model.groups.head.map(head=>({label:head.name+' net demand (INR)',field:'head:'+head.name,head:head.name})));
  const values=rows.map(row=>columns.map(column=>{let value=column.head?row.heads?.[column.head]||0:row[column.field]??'';if(monetaryFields.has(column.field)||column.head)value=Math.abs(value||0)>90000000000000?exactRupees(value):(value||0)/100;return Array.isArray(value)?value.join('; '):value;}));
  const total=kind==='transactions'?rows.reduce((sum,row)=>sum+(row.kind==='Refund'?-row.amount:row.amount),0):rows.reduce((sum,row)=>sum+(row.paid||0),0);
  const school=state.profile.school_name||state.profile.SchoolName||state.profile.name||'Institution';
  const metadata=[['Institution',school],['Report',titles[state.tab]],['Academic session',state.snapshot.academic_year],['Generated (IST)',new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})],['Filters',JSON.stringify(state.filters)],['Policy',state.snapshot.policy_version],['Currency','INR; monetary columns in rupees'],['Rows',rows.length],[kind==='transactions'?'Exported net cash flow':'Exported net collected',total/100],['Balance policy','Account pending / demand columns repeat across receipt lines; do not sum them. Session balances include all session receipts and recorded refunds.']];
  return {columns,values,metadata,total,kind,rows};
}
function csvCell(value) { const safe=typeof value==='string'&&/^[\s]*[=+\-@]/.test(value)?"'"+value:value;return '"'+String(safe??'').replaceAll('"','""')+'"'; }
function download(blob,name) { const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),2000); }
async function exportReport(format,opts={}) {
  if(!state.model) return toast('Load a ledger snapshot before exporting.');
  if(opts.selected && (!state.grid || !displayedRows().some(row => state.grid.getSelectedRows().includes(row)))) return toast('Select at least one visible record before exporting.');
  try {
    const data=exportDataset(opts),name=`fee-intelligence-${state.snapshot.academic_year}-${state.tab}`;
    if(format==='csv') {
      const rows=[...data.metadata,[],data.columns.map(column=>column.label),...data.values];
      download(new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),name+'.csv');
    } else if(format==='xlsx') {
      const XLSX=await import('xlsx');const book=XLSX.utils.book_new();
      const sheet=XLSX.utils.aoa_to_sheet([data.columns.map(column=>column.label),...data.values]);
      data.columns.forEach((column,index)=>{if(!monetaryFields.has(column.field)&&!column.head)return;for(let row=1;row<=data.values.length;row++){const cell=sheet[XLSX.utils.encode_cell({r:row,c:index})];if(cell)cell.z='#,##0.00';}});
      sheet['!cols']=data.columns.map(()=>({wch:20}));XLSX.utils.book_append_sheet(book,sheet,'Ledger');XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(data.metadata),'Scope & policy');
      download(new Blob([XLSX.write(book,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name+'.xlsx');
    } else {
      const [{jsPDF},{default:autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')]);
      const doc=new jsPDF({orientation:'landscape',unit:'mm'});doc.setFontSize(15);doc.text(titles[state.tab],12,15);doc.setFontSize(9);
      let top=23;
      for(const [key,value] of data.metadata.slice(0,4)) { const lines=doc.splitTextToSize(`${key}: ${value}`,273);doc.text(lines,12,top);top+=lines.length*4; }
      doc.text(`Rows: ${data.rows.length}; ${data.kind==='transactions'?'net cash flow':'net collected'}: INR ${(data.total/100).toFixed(2)}`,12,top+2);top+=8;
      doc.setFontSize(7);const scope=doc.splitTextToSize('Active filters: '+JSON.stringify(state.filters)+'; policy: '+state.snapshot.policy_version,273);doc.text(scope,12,top);top+=scope.length*3+5;
      const text=value=>String(value??'').replaceAll('₹','INR ');
      autoTable(doc,{startY:top,head:[data.columns.map(column=>text(column.label))],body:data.values.map(row=>row.map(text)),styles:{fontSize:6,cellPadding:1.7,overflow:'linebreak'},headStyles:{fillColor:[7,56,88]},margin:{left:12,right:12,bottom:14},didDrawPage:()=>{doc.setFontSize(7);doc.text('Fee Intelligence · '+state.snapshot.academic_year+' · '+state.snapshot.policy_version,12,doc.internal.pageSize.height-8);}});
      download(doc.output('blob'),name+'.pdf');
    }
    $('#fi-export-menu').open=false;toast(`Exported ${data.rows.length} records with active scope and calculation policy.`);
  } catch(failure){error(failure.message);toast(failure.message);}
}
function printReport() {
  if(!state.model)return toast('Load a ledger snapshot before printing.');
  const data=exportDataset();$('#fi-print-report').innerHTML=`<h1>${esc(titles[state.tab])}</h1><div class="fi-print-meta">${data.metadata.map(([key,value])=>`<div><strong>${esc(key)}:</strong> ${esc(value)}</div>`).join('')}</div><table><thead><tr>${data.columns.map(column=>`<th>${esc(column.label)}</th>`).join('')}</tr></thead><tbody>${data.values.map(row=>'<tr>'+row.map(value=>`<td>${esc(value)}</td>`).join('')+'</tr>').join('')}</tbody></table>`;window.print();
}
function applyGroup(field,value) {
  const filters=readFilters();
  if(field==='section') { const group=state.model.groups.section.find(row=>row.name===value);filters.course=[group.rows[0].course];filters.section=[group.rows[0].section]; }
  else filters[field]=[value];
  populateFilters(filters);applyFilters();$('#fi-dialog').close();
}
const actions={
  refresh:()=>loadReport(),reset:()=>{form.reset();populateFilters({population:'active',structure:'Standard',group:'course'});state.auditView='all';state.gridFilters=null;applyFilters();toast('Filters reset.');},
  'focus-search':()=>{ $('#fi-filter-fields').hidden=false;$('#fi-filter-toggle').setAttribute('aria-expanded','true');$('#fi-search').focus(); },
  'save-preset':()=>{if(saveStorage('preset',{year:$('#academicYear').value,filters:readFilters()}))toast('Saved this filter preset on this device for your institution and account.');},
  'load-preset':async()=>{const preset=getStorage('preset');if(!preset)return toast('No saved filter preset for this institution and account.');populateFilters(preset.filters);$('#academicYear').value=preset.year||state.snapshot.academic_year;setFilters(preset.filters);if(await loadReport())toast('Saved filter preset applied.');},
  policy:()=>dialog('Financial calculation policy',policyHTML()),
  schedule:()=>dialog('Scheduled financial reports',`<p>Automated financial report delivery is not configured in this application. No schedule has been created.</p><p>Export the current report as CSV, Excel or PDF. Existing message scheduling is available in Communication Center; it does not automatically regenerate this financial report.</p><div class="fi-card-actions"><button data-export="pdf">Export current PDF</button><a class="fi-card-link" href="MegaCommunication.html">Communication Center</a></div>`),
  insights:()=>{if(!state.model)return toast('Load the fee ledger first.');dialog('Explainable financial analysis',insightsPanel(true)+`<p>Source: ${esc(state.snapshot.academic_year)}; ${state.model.accounts.length} fee accounts; generated ${esc(state.snapshot.generated_at)}. No paid AI service or fabricated findings.</p>`);},
  'close-dialog':()=>$('#fi-dialog').close(),'close-inspector':closeInspector,
  print:printReport,'export-selected':()=>exportReport('csv',{selected:true}),'export-supporting':()=>exportReport('csv',{supporting:true}),'export-inspector':()=>exportReport('csv',{inspector:true}),
  'open-audit':()=>{$('#fi-dialog').close();switchTab('audit');},
  'clear-grid':()=>{if(!state.grid)return;state.grid.setFilterModel(null);state.grid.resetColumnState();saveStorage(gridPrefKey(),null);renderColumns();updateGridSummary();renderMobileRows();toast('Grid filters, columns and sorting reset.');},
  'review-selected':()=>{const rows=state.grid?.getSelectedRows()||[];if(!rows.length)return toast('Select a record to inspect.');inspectRow(rows[0]);},
  'mobile-prev':()=>{if(state.mobilePage>1)state.mobilePage--;renderMobileRows();},'mobile-next':()=>{state.mobilePage++;renderMobileRows();}
};
document.addEventListener('click',event=>{
  const target=event.target.closest('button, a[data-action]');if(!target)return;
  if(target.dataset.multi||target.dataset.multiClear){
    event.preventDefault();
    const name=target.dataset.multi||target.dataset.multiClear,select=form.elements.namedItem(name);
    if(target.dataset.multiClear){[...select.options].forEach(option=>option.selected=!option.value);}
    else {const option=[...select.options].find(option=>option.value===target.dataset.value);option.selected=!option.selected;select.options[0].selected=false;}
    renderMultiSelect(select,select.options[0]?.text||'All');select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  else if(target.dataset.action&&actions[target.dataset.action]){event.preventDefault();Promise.resolve(actions[target.dataset.action]()).catch(failure=>error(failure.message));}
  else if(target.dataset.tab)switchTab(target.dataset.tab);
  else if(target.dataset.export)exportReport(target.dataset.export);
  else if(target.dataset.drill)drill(target.dataset.drill);
  else if(target.dataset.insightIndex!==undefined){const insight=state.model.insights[Number(target.dataset.insightIndex)];if(insight)dialog(insight.title+' · evidence',`<p><strong>${esc(insight.period)}</strong></p><p>${esc(insight.text)}</p><p>${esc(insight.basis)}</p><p>Financial source records remain unchanged. Recommendations require staff review.</p>`);}
  else if(target.dataset.student){const rows=state.model.accounts.filter(row=>row.id===target.dataset.student);state.modalRows={kind:'accounts',rows};dialog('Student balances · '+(rows[0]?.name||target.dataset.student),accountTable(rows)+'<button data-action="export-supporting">Export student balances CSV</button>');}
  else if(target.dataset.group)drillGroup(target.dataset.group,target.dataset.value);
  else if(target.dataset.applyGroup)applyGroup(target.dataset.applyGroup,target.dataset.value);
  else if(target.dataset.account){$('#fi-dialog').close();inspectAccount(target.dataset.account);}
  else if(target.dataset.transaction){const row=state.model.transactions.find(row=>row.id===target.dataset.transaction);if(row){$('#fi-dialog').close();openInspector(row);}}
  else if(target.dataset.inspectTab){state.inspectorTab=target.dataset.inspectTab;renderInspector();if(state.inspectorTab==='audit')loadAuditHistory();}
  else if(target.dataset.receipt)receiptDialog(target.dataset.receipt);
  else if(target.dataset.row){const row=auditRows().find(row=>(row.key||row.id)===target.dataset.row);if(row)inspectRow(row);}
});
document.addEventListener('change',event=>{
  const target=event.target;
  if(target.name==='course'&&state.snapshot){const selected=readFilters();populateFilters({...selected,section:[],head:[]});}
  if(target.id==='academicYear')loadReport();
  if(target.id==='fi-audit-view'){state.auditView=target.value;state.mobilePage=1;render();}
  if(target.id==='grid-theme'){$('#fee-grid').className='fi-audit-grid '+target.value;toast('Grid theme updated.');}
  if(target.id==='fi-mobile-sort'){state.mobileSort=target.value;state.mobilePage=1;renderMobileRows();}
  if(target.dataset.column)state.grid?.setColumnsVisible([target.dataset.column],target.checked);
  if(target.hasAttribute('data-mobile-select'))state.grid?.getRowNode(target.dataset.mobileSelect)?.setSelected(target.checked);
});
form.addEventListener('submit',event=>{event.preventDefault();applyFilters();});
document.addEventListener('input',event=>{if(event.target.matches('[data-option-search]')){const query=event.target.value.toLowerCase();event.target.closest('.fi-option-popover').querySelectorAll('[data-multi]').forEach(button=>button.hidden=!button.textContent.toLowerCase().includes(query));}});
document.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('[data-option-search]'))event.preventDefault();});
$('#fi-filter-toggle').addEventListener('click',()=>{const fields=$('#fi-filter-fields');fields.hidden=!fields.hidden;$('#fi-filter-toggle').setAttribute('aria-expanded',String(!fields.hidden));});
$('.fi-tabs').addEventListener('keydown',event=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;event.preventDefault();const current=tabNames.indexOf(state.tab);const index=event.key==='Home'?0:event.key==='End'?4:(current+(event.key==='ArrowRight'?1:-1)+5)%5;switchTab(tabNames[index]);$('#fi-tab-'+state.tab).focus();});
$('#fi-inspector-backdrop').addEventListener('click',closeInspector);
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeInspector();});
window.addEventListener('hashchange',()=>{const tab=location.hash.slice(1);if(tabNames.includes(tab)&&tab!==state.tab){state.tab=tab;render();}});
window.addEventListener('beforeunload',()=>{state.controller?.abort();for(const chart of state.charts)chart.destroy();state.grid?.destroy();});
async function init() {
  try {
    const [profile,user]=await Promise.all([getSchoolProfileCached(),getSessionUserCached()]);
    state.profile=profile||{};state.user=user||{};
    state.key=`fee-intelligence:${location.host}:${user?.tenant_id||user?.school_id||profile?.school_id||profile?.school_name||''}:${user?.username||''}:`;
    styleSchoolBrands(profile||{});
    $('#fi-institution').value=profile?.school_name||profile?.SchoolName||'Current authenticated institution';
    $('#fi-user').textContent=user?.username||'School workspace';$('#fi-role').textContent=user?.role||'Financial analytics';$('#fi-avatar').textContent=(user?.username||'IS').slice(0,2).toUpperCase();
    const initial=location.hash.slice(1);if(tabNames.includes(initial))state.tab=initial;
    const remembered = getStorage('last-filters');
    await loadReport({preserve:false});
    if (remembered && state.snapshot) { populateFilters(remembered); applyFilters(); }
  } catch(failure){error(failure.message);$('#fi-view').innerHTML=missing('Workspace unavailable','Please refresh or sign in again.');}
}
// Preserve the existing integration surface used by older dashboard links.
window.feeEngine={loadReport,switchTab:tab=>switchTab(({overview:'executive',visuals:'revenue',grid:'audit'})[tab]||tab),updateDependentFilters:()=>state.snapshot&&populateFilters(readFilters()),switchTheme:()=>$('#grid-theme')?.dispatchEvent(new Event('change',{bubbles:true}))};
init();
