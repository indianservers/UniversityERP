import {exportEntries} from './Cashbook.js';
import {apiClient, showToast, API_BASE} from './common/common.js';
import {askText} from './operations-dialog.js';
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n||0));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rows=[],summary={},page=1,paging={page:1,pages:1,total:0};
const shell=document.querySelector('.cashbook-shell'),entry=document.querySelector('.entry-card'),register=$('cb-body').closest('.cashbook-card'),ops=$('operations-workspace');
const header=document.createElement('div');header.className='cb-toolbar';header.innerHTML='<div><span class="cb-eyebrow">ACCOUNTS / CASHBOOK</span><h1>Petty Cash Book</h1><p>Manage daily receipts, payments, balances, vouchers and cash controls.</p></div><div class="cb-actions"><button id="cb-new" class="btn btn-primary">＋ New Entry</button><button id="cb-print-top" class="btn btn-secondary">Print</button><button id="cb-export" class="btn btn-secondary">Export CSV</button><button id="cb-refresh" class="btn btn-secondary" aria-label="Refresh cashbook">↻ Refresh</button></div>';
shell.prepend(header);document.querySelector('.erp-page-purpose').hidden=true;
const kpis=document.querySelector('.cashbook-kpis');header.after(kpis);
for(const id of ['cb-today-income','cb-today-expense','cb-today-balance'])$(id).closest('article').hidden=true;
for(const [id,label] of [['cb-income','Total Cash In'],['cb-expense','Total Cash Out'],['cb-balance','Closing Balance'],['cb-count','Total Entries']])$(id).previousElementSibling.textContent=label;
const filters=document.querySelector('.cashbook-head');kpis.after(filters);filters.querySelector('h2').textContent='Selected period';filters.querySelector('p').textContent='Balances and reports follow this date range.';
$('cb-from').setAttribute('aria-label','From date');$('cb-to').setAttribute('aria-label','To date');$('cb-search').setAttribute('aria-label','Search transactions');
const nav=document.createElement('nav');nav.className='cb-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Cashbook workspace');filters.after(nav);
const panels={};for(const [key,label,icon] of [['entry','Entry','note-pencil'],['transactions','Transactions','list-bullets'],['approvals','Approvals','check-circle'],['reports','Reports','chart-line-up'],['settings','Settings','gear']]){nav.insertAdjacentHTML('beforeend',`<button role="tab" id="tab-${key}" aria-controls="panel-${key}" data-tab="${key}"><i class="ph ph-${icon}"></i> ${label}</button>`);const panel=document.createElement('section');panel.id=`panel-${key}`;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',`tab-${key}`);panel.className='cb-panel';shell.append(panel);panels[key]=panel;}
function tab(key){for(const [k,p] of Object.entries(panels)){p.hidden=k!==key;const b=nav.querySelector(`[data-tab="${k}"]`);b.setAttribute('aria-selected',String(k===key));b.tabIndex=k===key?0:-1;}}
nav.onclick=e=>{const b=e.target.closest('[data-tab]');if(b)tab(b.dataset.tab);};nav.onkeydown=e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;e.preventDefault();const buttons=[...nav.children],i=buttons.indexOf(document.activeElement),n=e.key==='Home'?0:e.key==='End'?4:(i+(e.key==='ArrowRight'?1:4))%5;buttons[n].click();buttons[n].focus();};
window.addEventListener('cashbook-tab',e=>tab(e.detail));
panels.entry.classList.add('cb-entry-layout');panels.entry.append(entry);
const aside=document.createElement('aside');aside.className='cashbook-card cb-summary';aside.innerHTML='<h2><i class="ph ph-stack"></i> Cashbook Summary</h2><div class="cb-donut"><strong id="cb-summary-balance">—</strong><span>Closing balance</span></div><div id="cb-summary-lines"></div><h3>Account Balances</h3><div id="cb-accounts"></div><p class="cb-help">Pending expenses are excluded until approved. Physical cash is reconciled separately.</p>';panels.entry.append(aside);
panels.transactions.append(register);register.insertAdjacentHTML('afterbegin','<h2>Cashbook Register</h2><p class="cb-help">Ledger running balances include prior activity. Select View for voucher details and audit history.</p>');
const breakdowns=document.querySelector('.cashbook-breakdowns');panels.reports.append(breakdowns);panels.reports.insertAdjacentHTML('afterbegin','<div class="cashbook-card"><h2>Reports &amp; Cash Movement</h2><p class="cb-help">Posted ledger activity for the selected period. Use Print to save a PDF, or export the filtered register as CSV.</p><div id="cb-trend"></div></div>');
document.body.append(ops.querySelector('dialog'));
panels.settings.append(ops);ops.querySelector('h2').textContent='Accounting Settings & Controls';
const pagination=document.createElement('div');pagination.className='cb-pagination';pagination.innerHTML='<button id="cb-prev">← Previous</button><span id="cb-page"></span><button id="cb-next">Next →</button>';register.append(pagination);
const localFilters=document.createElement('div');localFilters.className='cb-actions';localFilters.innerHTML='<label>Mode <select id="cb-local-mode"><option value="">All modes</option><option>Cash</option><option>UPI</option><option>Bank</option><option>Card</option><option>Cheque</option></select></label><label>Category <select id="cb-local-category"><option value="">All categories</option></select></label>';register.prepend(localFilters);
function paginate(){
    page=paging.page;
    $('cb-page').textContent=`Page ${page} of ${paging.pages} · ${paging.total} entries`;
    $('cb-prev').disabled=page<=1;$('cb-next').disabled=page>=paging.pages;
}
$('cb-prev').onclick=()=>window.dispatchEvent(new CustomEvent('cashbook-page',{detail:page-1}));
$('cb-next').onclick=()=>window.dispatchEvent(new CustomEvent('cashbook-page',{detail:page+1}));
for(const id of ['cb-local-mode','cb-local-category'])$(id).onchange=()=>window.dispatchEvent(new Event('cashbook-data-refresh'));
function render({rows:r,summary:s,pagination}){rows=r;summary=s;paging=pagination;$('cb-summary-balance').textContent=money(s.closing_balance);$('cb-summary-lines').innerHTML=[['Opening',s.opening_balance],['Receipts',s.income],['Payments',s.expense],['Net movement',Number(s.income)-Number(s.expense)],['Pending approvals',s.pending_count]].map(([k,v])=>`<div class="cb-summary-row"><span>${k}</span><strong>${k==='Pending approvals'?Number(v||0):money(v)}</strong></div>`).join('');const total=Number(s.income)+Number(s.expense);aside.querySelector('.cb-donut').style.setProperty('--receipt',`${total?Number(s.income)/total*100:0}%`);$('cb-accounts').innerHTML=['Cash','UPI','Bank',...(s.account_balances||[]).map(a=>a.payment_mode)].filter((v,i,a)=>a.indexOf(v)===i).map(mode=>{const a=(s.account_balances||[]).find(a=>a.payment_mode===mode);return `<div class="cb-summary-row"><span>${esc(mode)}</span><strong>${money(a?.closing_balance)}</strong></div>`;}).join('');
const chosen=$('cb-local-category').value;$('cb-local-category').innerHTML='<option value="">All categories</option>'+[...new Set([...Object.keys(s.by_category||{}),chosen].filter(Boolean))].map(c=>`<option>${esc(c)}</option>`).join('');$('cb-local-category').value=chosen;paginate();
refreshApprovals();
const days=Object.entries(s.by_date||{}).sort(([a],[b])=>a.localeCompare(b));const max=Math.max(1,...days.map(([,v])=>Number(v.income)+Number(v.expense)));$('cb-trend').innerHTML=days.length?days.map(([d,v])=>`<div class="cb-trend-row"><span>${esc(d)}</span><div class="cb-bars"><div title="Receipts ${money(v.income)}" style="width:${Number(v.income)/max*100}%;background:#16b979"></div><div title="Payments ${money(v.expense)}" style="width:${Number(v.expense)/max*100}%;background:#fb7185"></div></div><span>In ${money(v.income)} / Out ${money(v.expense)}</span></div>`).join(''):'<p class="cashbook-empty">No posted cash movement for this period.</p>';
}
window.addEventListener('cashbook-rows',e=>render(e.detail));
panels.approvals.onclick=async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.dataset.view){window.dispatchEvent(new CustomEvent('cashbook-view',{detail:b.dataset.view}));return;}const id=b.dataset.approve||b.dataset.reject;if(!id)return;const reason=await askText(b.dataset.approve?'Approve expense — reason':'Reject expense — reason');if(!reason?.trim())return;b.disabled=true;await apiClient.post(`/cashbook/entries/${id}/${b.dataset.approve?'approve':'reverse'}`,{reason});window.dispatchEvent(new Event('cashbook-data-refresh'));window.dispatchEvent(new Event('operations-refresh'));}catch(err){showToast(err.message,'error');}finally{b.disabled=false;}};
window.addEventListener('cashbook-selected',e=>{$('ops-entry').value=e.detail.id;let actions=$('cb-detail-actions');if(!actions){actions=document.createElement('div');actions.id='cb-detail-actions';actions.className='cb-actions';$('cb-detail-card').append(actions);}actions.innerHTML=['history','approve','attach','download'].map(a=>`<button data-context="${a}">${({history:'Audit history',approve:'Approve expense',attach:'Attach selected bill',download:'Download bill'})[a]}</button>`).join('')+'<p class="cb-help">Choose a bill on Entry to attach it to this voucher.</p>';actions.onclick=ev=>{const a=ev.target.closest('[data-context]')?.dataset.context;if(a)$('ops-'+a).click();};});
$('cb-detail-card').setAttribute('role','dialog');$('cb-detail-card').setAttribute('aria-label','Voucher details');document.addEventListener('keydown',e=>{if(e.key==='Escape')$('cb-close-detail').click();});
$('cb-new').onclick=()=>{tab('entry');$('cb-amount').focus();};$('cb-print-top').onclick=()=>$('cb-print').click();$('cb-refresh').onclick=()=>{window.dispatchEvent(new Event('cashbook-data-refresh'));window.dispatchEvent(new Event('operations-refresh'));};
$('cb-export').onclick=async()=>{
    const button=$('cb-export');if(button.disabled)return;button.disabled=true;
    try {
        const fields=['entry_date','entry_time','voucher_no','entry_type','category','amount','payment_mode','paid_by','paid_to','reference_no','state','running_balance'];
        const quote=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
        const {entries}=await exportEntries();
        const blob=new Blob(['\ufeff'+[fields,...entries.map(r=>fields.map(k=>r[k]))].map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cashbook.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){showToast(error.message,'error');}finally{button.disabled=false;}
};
let timer;$('cb-search').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>$('cb-load').click(),300);});
const reconciliation=document.createElement('p');reconciliation.id='cb-reconciliation';$('ops-close-form').prepend(reconciliation);
let expectedCash=null,reconcileVersion=0;
function showReconciliation(){reconciliation.textContent=expectedCash===null?'Loading expected cash…':`Expected cash through ${$('ops-close-date').value}: ${money(expectedCash)} · Count difference: ${money(Number($('ops-counted').value)-expectedCash)}`;}
async function refreshReconciliation(){const version=++reconcileVersion;expectedCash=null;showReconciliation();try{const data=await apiClient.get(`/cashbook/entries?to_date=${$('ops-close-date').value}&page_size=1`);if(version!==reconcileVersion)return;expectedCash=Number(data.summary.account_balances.find(a=>a.payment_mode==='Cash')?.closing_balance||0);showReconciliation();}catch(error){if(version===reconcileVersion)reconciliation.textContent='Unable to load expected cash: '+error.message;}}
$('ops-counted').addEventListener('input',showReconciliation);$('ops-close-date').addEventListener('change',refreshReconciliation);
window.addEventListener('cashbook-rows',refreshReconciliation);
tab('entry');
// Reuse the existing bill upload and authenticated storage pipeline.
const billLabel=document.createElement('label');billLabel.className='span-all';billLabel.textContent='Supporting bill · PDF, PNG or JPEG · up to 2 MB';const bill=$('ops-bill');billLabel.append(bill);entry.querySelector('.cashbook-form').append(billLabel);
bill.addEventListener('change',()=>{const file=bill.files[0];if(file&&(file.size>2*1024*1024||! /\.(pdf|png|jpe?g)$/i.test(file.name))){bill.value='';showToast('Choose a PDF, PNG or JPEG bill up to 2 MB.','error');}});
const saveNew=document.createElement('button');saveNew.type='button';saveNew.textContent='Save & New';saveNew.onclick=()=>$('cb-save').click();entry.querySelector('.cashbook-form-actions').append(saveNew);
for(const id of ['cb-date','cb-time','cb-category','cb-amount'])$(id).required=true;const recent=document.createElement('section');recent.className='cashbook-card cb-recent';recent.innerHTML='<h2>Recent Transactions</h2><div id="cb-recent-list"></div>';panels.entry.append(recent);
window.addEventListener('cashbook-rows',e=>{const data=e.detail;$('cb-recent-list').innerHTML=data.rows.slice(0,5).map(r=>`<button class="cb-recent-row" data-recent="${r.id}"><span>${esc(r.entry_date)} · ${esc(r.category)}<small>${esc(r.voucher_no)} · ${esc(r.state)}</small></span><strong>${r.entry_type==='income'?'+':'−'} ${money(r.amount)}</strong></button>`).join('')||'<p class="cashbook-empty">No transactions for the selected period.</p>';if(!Number(data.summary.income)&&!Number(data.summary.expense))aside.querySelector('.cb-donut').style.background='#e7edf7';else aside.querySelector('.cb-donut').style.background='';});
recent.onclick=e=>{const id=e.target.closest('[data-recent]')?.dataset.recent;if(id)$('cb-body').querySelector(`[data-action="view"][data-id="${id}"]`)?.click();};
const closeForm=$('ops-close-form');let closeConfirmed=false;closeForm.addEventListener('submit',async e=>{if(closeConfirmed){closeConfirmed=false;return;}e.preventDefault();e.stopImmediatePropagation();if(!closeForm.reportValidity())return;const confirmation=await askText('Confirm closing period — enter confirmation reason');if(!confirmation)return;$('ops-close-reason').value += ' · '+confirmation;closeConfirmed=true;closeForm.requestSubmit();},true);

window.addEventListener('cashbook-selected',e=>{
    const selected=e.detail;
    const preview=document.createElement('button');preview.textContent='Preview bill';preview.onclick=async()=>{
        try {
            const response=await fetch(`${API_BASE}/cashbook/entries/${selected.id}/attachment`,{credentials:'include'});
            if(!response.ok)throw Error('No accessible bill is attached to this voucher.');
            const data=await response.blob();
            const ext=(selected.attachment_name||'').split('.').pop().toLowerCase();
            const type=ext==='pdf'?'application/pdf':ext==='png'?'image/png':'image/jpeg';
            const url=URL.createObjectURL(new Blob([data],{type}));
            const dialog=document.createElement('dialog');dialog.className='cb-bill-preview';
            const close=document.createElement('button');close.textContent='Close preview';close.onclick=()=>dialog.close();dialog.append(close);
            const media=document.createElement(type==='application/pdf'?'iframe':'img');media.src=url;media.title='Supporting bill';media.alt='Supporting bill';dialog.append(media);
            dialog.addEventListener('close',()=>{URL.revokeObjectURL(url);dialog.remove();});document.body.append(dialog);dialog.showModal();
        } catch(error){showToast(error.message,'error');}
    };
    $('cb-detail-actions').append(preview);
});
const daily=document.createElement('section');daily.className='cashbook-card';daily.innerHTML='<h2>Date-wise Cash Register</h2><div id="cb-daily-register" class="cashbook-table-wrap"></div>';panels.reports.append(daily);
window.addEventListener('cashbook-rows',e=>{const s=e.detail.summary;let balance=Number(s.opening_balance||0);const days=Object.entries(s.by_date||{}).sort(([a],[b])=>a.localeCompare(b));$('cb-daily-register').innerHTML=days.length?'<table class="cashbook-table"><thead><tr><th>Date</th><th>Opening</th><th>Receipts</th><th>Payments</th><th>Closing</th></tr></thead><tbody>'+days.map(([d,v])=>{const opening=balance;balance+=Number(v.income)-Number(v.expense);return `<tr><td>${esc(d)}</td><td>${money(opening)}</td><td>${money(v.income)}</td><td>${money(v.expense)}</td><td>${money(balance)}</td></tr>`;}).join('')+'</tbody></table>':'<p class="cashbook-empty">No posted activity in this period.</p>';});
const custom=document.createElement('button');custom.type='button';custom.textContent='Custom';custom.onclick=()=>$('cb-from').focus();document.querySelector('.cashbook-quick-filters').append(custom);
const closingSearch=document.createElement('input');closingSearch.type='search';closingSearch.placeholder='Search closing history';closingSearch.setAttribute('aria-label','Search closing history');$('ops-closings').before(closingSearch);closingSearch.oninput=()=>{for(const row of $('ops-closings').querySelectorAll('tbody tr'))row.hidden=!row.textContent.toLowerCase().includes(closingSearch.value.toLowerCase());};
const auditControls=document.createElement('button');auditControls.textContent='View control audit history';auditControls.onclick=async()=>{try{const {history}=await apiClient.get('/cashbook/entries/0/history');const dialog=document.createElement('dialog');dialog.className='cb-bill-preview';const close=document.createElement('button');close.textContent='Close';close.onclick=()=>dialog.close();dialog.append(close);const list=document.createElement('div');list.innerHTML=history.length?history.map(r=>`<article class="cb-summary-row"><span>${esc(r.created_at)} · ${esc(r.action)}<br>${esc(r.reason)}</span><strong>${esc(r.actor)}</strong></article>`).join(''):'<p>No control changes recorded.</p>';dialog.append(list);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}catch(error){showToast(error.message,'error');}};ops.append(auditControls);
for(const b of document.querySelectorAll('[data-entry-type]'))b.addEventListener('click',()=>{const label=$('cb-received-by').closest('label');label.firstChild.textContent=b.dataset.entryType==='expense'?'Paid By':'Received By';});
for(const id of ['cb-clear-form','cb-cancel-edit'])$(id).addEventListener('click',()=>{bill.value='';});

let approvalPage=1,approvalVersion=0;
async function refreshApprovals(){
    const version=++approvalVersion;
    try {
        const params=new URLSearchParams({from_date:$('cb-from').value,to_date:$('cb-to').value,state:'pending',page:approvalPage,page_size:20});
        const data=await apiClient.get(`/cashbook/entries?${params}`);if(version!==approvalVersion)return;
        approvalPage=data.pagination.page;
        panels.approvals.innerHTML=`<div class="cashbook-card"><h2>Expense Approvals <span class="cashbook-chip">${data.pagination.total} pending</span></h2><p class="cb-help">Reject voids the pending voucher and preserves its audit history.</p><div class="cb-summary-row"><span>Pending amount</span><strong>${money(data.summary.pending_amount)}</strong></div>${data.entries.map(r=>`<article class="cb-approval"><div><strong>${esc(r.voucher_no)} · ${money(r.amount)}</strong><p>${esc(r.entry_date)} · ${esc(r.created_by||r.paid_by)} · ${esc(r.category)}</p><p>${esc(r.remarks)}</p></div><button data-view="${r.id}">Details</button><button data-approve="${r.id}">Approve</button><button data-reject="${r.id}">Reject</button></article>`).join('')||'<p>No pending expenses for this period.</p>'}<div class="cb-pagination"><button data-approval-page="${approvalPage-1}" ${approvalPage<=1?'disabled':''}>Previous</button><span>Page ${approvalPage} of ${data.pagination.pages}</span><button data-approval-page="${approvalPage+1}" ${approvalPage>=data.pagination.pages?'disabled':''}>Next</button></div></div>`;
    }catch(error){panels.approvals.textContent='Unable to load approvals: '+error.message;}
}
panels.approvals.addEventListener('click',e=>{const p=e.target.closest('[data-approval-page]');if(p){approvalPage=Number(p.dataset.approvalPage);refreshApprovals();}});
