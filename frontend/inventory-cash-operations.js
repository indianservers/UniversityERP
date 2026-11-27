import {askForm,askText} from './operations-dialog.js';
import {apiClient, showToast, API_BASE} from './common/common.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n||0));
const day=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const run=async(fn,button)=>{if(button?.disabled)return; if(button)button.disabled=true;try{await fn();}catch(e){showToast(e.message||'Action failed','error');}finally{if(button)button.disabled=false;}};
const input=(id,label,type='text',extra='')=>`<label>${label}<input id="${id}" type="${type}" ${extra}></label>`;
let overview={},items=[],paymentKeys=new Map();
const inventory=Boolean($('inv-stock-body'));
const style=document.createElement('style');style.textContent=`.cashbook-shell,.inventory-shell{min-width:0;grid-template-columns:minmax(0,1fr)}.ops{min-width:0;width:100%;box-sizing:border-box;margin:24px auto;padding:24px;background:#fff;border:1px solid #dbe3ee;border-radius:16px;max-width:min(1400px,100%);color:#172b4d}.ops h2,.ops h3{margin:12px 0}.ops p{color:#53647e}.ops-grid{display:flex;flex-wrap:wrap;gap:14px;align-items:end;margin:16px 0}.ops label{display:grid;gap:6px;font-size:13px;min-width:140px;flex:1}.ops input,.ops select,.ops button,.ops textarea{box-sizing:border-box;max-width:100%;min-width:0;padding:10px;border:1px solid #b8c6d9;border-radius:7px;font:inherit}.ops button{cursor:pointer;background:#edf3ff;color:#163e75}.ops button:disabled{opacity:.5;cursor:wait}.ops-table{overflow:auto;min-width:0;max-width:100%;width:100%}.ops table{width:100%;border-collapse:collapse;font-size:13px}.ops th,.ops td{text-align:left;padding:10px;border-bottom:1px solid #e0e7ef;white-space:nowrap}.ops td button{margin:3px}.ops pre{white-space:pre-wrap;word-break:break-word;font-size:12px}.ops-result{padding:12px;background:#f3f7fc;max-height:460px;overflow:auto}.ops dialog{max-width:min(900px,95vw);border:1px solid #ccd7e8;border-radius:12px}.ops-inline{display:inline-flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px}.ops-inline input{max-width:160px}@media(max-width:600px){.ops{padding:16px}.ops-grid{display:grid;grid-template-columns:minmax(0,1fr)}.ops label{min-width:0;width:100%}.ops-inline{display:grid;grid-template-columns:minmax(0,1fr);width:100%;margin:8px 0}.ops-inline input{max-width:100%}}@media print{.ops{display:none}}`;
document.head.append(style);
const root=document.createElement('section');root.className='ops';root.id='operations-workspace';document.querySelector('main').append(root);
root.innerHTML=inventory?`<h2>Stock &amp; Payment Operations</h2><p>Save drafts before posting. Posted purchases and sales update stock and create vouchers for the actual amount paid.</p>
<button id="ops-refresh">Refresh operations</button>
<h3>Drafts</h3><div id="ops-drafts" class="ops-table"></div>
<h3>Payments &amp; Cancellations</h3><div id="ops-documents" class="ops-table"></div>
<h3>Opening stock, counts, issues &amp; returns</h3>
<form id="ops-movement"><div class="ops-grid"><label>Item<select id="ops-item" required></select></label><label>Operation<select id="ops-kind"><option value="opening">Opening stock</option><option value="adjustment">Signed adjustment</option><option value="count">Physical stock count</option><option value="issue">Issue to student / staff / department</option><option value="return">Return from issue</option><option value="damage">Damage</option><option value="loss">Loss</option></select></label>${input('ops-date','Date','date','required')}${input('ops-quantity','Quantity / counted total','number','required step="0.001"')}${input('ops-cost','Unit cost for inward stock','number','min="0" step="0.01" value="0"')}${input('ops-recipient','Student / staff / department')}
<label>Original issue (for return)<select id="ops-parent"><option value="">Select issue</option></select></label>${input('ops-reason','Reason','text','required maxlength="500"')}<button>Save stock operation</button></div></form>
<p>Counts use the entered total. Issues, damage and loss subtract the entered quantity. Adjustments accept positive or negative quantities. Returns require the original issue.</p><div id="ops-movements" class="ops-table"></div>`:
`<h2>Cashbook Controls &amp; History</h2><p>Pending expenses are excluded from balances until approved. Corrections require a reason; reversals preserve the original voucher.</p><button id="ops-refresh">Refresh controls</button><div id="ops-balances" class="ops-result"></div><div id="ops-control-info"></div>
<form id="ops-limit-form"><div class="ops-grid">${input('ops-limit','Expense approval threshold','number','required min="0.01" step="0.01"')}${input('ops-limit-reason','Reason','text','required')}<button>Save approval threshold (admin)</button></div></form>
<form id="ops-close-form"><div class="ops-grid">${input('ops-close-date','Close through','date','required')}${input('ops-counted','Counted physical cash','number','required min="0" step="0.01"')}${input('ops-close-reason','Closing explanation','text','required')}<button>Close period (admin)</button><button type="button" id="ops-reopen">Reopen period (admin)</button></div></form>
<h3>Closing history</h3><div id="ops-closings" class="ops-table"></div><h3>Voucher actions</h3><div class="ops-grid">${input('ops-entry','Entry ID','number','min="1" required')}<button id="ops-history">View audit history</button><button id="ops-approve">Approve expense (admin)</button><label>Bill (PDF / PNG / JPEG, max 2 MB)<input id="ops-bill" type="file" accept=".pdf,.png,.jpg,.jpeg"></label><button id="ops-attach">Attach bill</button><button id="ops-download">Download bill</button></div>`;
const dialog=document.createElement('dialog');dialog.setAttribute('aria-label','Operation details');dialog.style.cssText='margin:auto;position:fixed;inset:0;padding:24px;width:min(900px,95vw);max-height:90vh;overflow:auto';dialog.innerHTML='<button type="button">Close</button><div class="ops-result"></div>';root.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();
const show=data=>{
 const panel=dialog.querySelector('div');
 if(data.history){
  if(data.history.some(r=>r.action)){
   const parse=v=>{try{return JSON.parse(v)||{};}catch{return {};}};
   panel.innerHTML=table(['When','Action','By','Reason','Changes'],data.history.filter(r=>r.action!=='request').map(r=>{
    const before=parse(r.before_data),after=parse(r.after_data);
    const changes=Object.keys(after).filter(k=>String(before[k]??'')!==String(after[k]??'')).map(k=>`${k.replaceAll('_',' ')}: ${before[k]??'—'} → ${after[k]??'—'}`).join('; ');
    return [esc(r.created_at),esc(r.action),esc(r.actor),esc(r.reason),esc(changes||'Original entry retained')];
   }));
  }else panel.innerHTML=table(['Date','Operation','Quantity','Reference / reason'],data.history.map(r=>[esc(r.date),esc(r.kind),Number(r.quantity),esc(r.reference)]));
 }else if(data.status==='success')panel.textContent=`Saved successfully.${data.expected_cash!==undefined?' Expected cash: '+cash(data.expected_cash)+'. Count difference: '+cash(data.difference)+'.':''}`;
 else panel.textContent=String(data);
 dialog.showModal();
};
function table(headers,rows){return `<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}">No records</td></tr>`}</tbody></table>`;}
async function refresh(){
 if(inventory){
  [overview,{items}]=await Promise.all([apiClient.get('/inventory/operations'),apiClient.get('/inventory/bootstrap')]);
  const category=$('ops-stock-category'),supplier=$('ops-stock-supplier');
  if(category){const chosen=category.value;category.innerHTML='<option value="">All categories</option>'+[...new Set(items.map(i=>i.goods_type||'Uncategorised'))].map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');category.value=chosen;}
  if(supplier){const chosen=supplier.value;supplier.innerHTML='<option value="">All suppliers</option>'+overview.suppliers.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');supplier.value=chosen;}
  const low=items.filter(i=>Number(i.available_quantity)<=Number(i.reorder_level));
  let alert=$('ops-stock-alert');if(!alert){alert=document.createElement('p');alert.id='ops-stock-alert';alert.setAttribute('role','status');root.prepend(alert);}
  alert.textContent=low.length?`Reorder alert: ${low.length} item(s) are at or below their reorder level.`:'All active items are above their reorder levels.';
  $('ops-item').innerHTML=items.map(i=>`<option value="${i.id}">${esc(i.item_name)} (${esc(i.sku)}) · ${Number(i.available_quantity)} ${esc(i.unit)}</option>`).join('');
  $('ops-parent').innerHTML='<option value="">Select issue</option>'+overview.movements.filter(m=>m.kind==='issue').map(m=>`<option value="${m.id}">#${m.id} ${esc(m.item_name)} → ${esc(m.recipient)} (${Math.abs(m.quantity)})</option>`).join('');
  for(const b of document.querySelectorAll('[data-archive-item]'))b.hidden=overview.role!=='admin';
  $('ops-drafts').innerHTML=table(['Draft','Type','Party','Actions'],overview.drafts.map(d=>[d.id,esc(d.kind),esc(JSON.parse(d.payload)[d.kind==='purchase'?'supplier_name':'customer_name']),`<button data-draft-edit="${d.id}">Edit</button><button data-draft-post="${d.id}">Post</button><button data-draft-delete="${d.id}">Discard</button>`]));
  $('ops-documents').innerHTML=table(['Document','Date','Party','State','Total','Paid','Outstanding','Actions'],overview.documents.map(d=>[esc(d.number),esc(d.document_date),esc(d.party),esc(d.state),cash(d.grand_total),cash(d.amount_paid),d.state==='cancelled'?'—':cash(Number(d.grand_total)-Number(d.amount_paid)),d.state==='posted'?`<button data-payment="${d.kind}:${d.id}">Record payment</button><button data-cancel="${d.kind}:${d.id}">Cancel (admin)</button>`:'']));
  $('ops-movements').innerHTML=table(['ID','Date','Item','Operation','Change','Recipient','Reason'],overview.movements.map(m=>[m.id,esc(m.movement_date),esc(m.item_name),esc(m.kind),Number(m.quantity),esc(m.recipient),esc(m.reason)]));
  for(const party of ['supplier','customer']){
    let list=$(`ops-${party}-list`);if(!list){list=document.createElement('datalist');list.id=`ops-${party}-list`;root.append(list);$(`inv-${party}-name`).setAttribute('list',list.id);}
    list.innerHTML=overview[party==='supplier'?'suppliers':'customers'].map(p=>`<option value="${esc(p.name)}"></option>`).join('');
  }
 }else{
  const c=await apiClient.get('/cashbook/controls');$('ops-limit').value=c.expense_limit;
  for(const b of root.querySelectorAll('button'))if(b.textContent.includes('(admin)'))b.hidden=c.role!=='admin';
  $('ops-control-info').textContent=`Closed through: ${c.closed_through||'No locked period'}. Approval threshold: ${cash(c.expense_limit)}.`;
  $('ops-closings').innerHTML=table(['Date','Expected cash','Counted','Difference','Reason','By'],c.closings.map(r=>[esc(r.closing_date),cash(r.expected_cash),cash(r.counted_cash),cash(Number(r.counted_cash)-Number(r.expected_cash)),esc(r.reason),esc(r.actor)]));
  let list=$('ops-payees');if(!list){list=document.createElement('datalist');list.id='ops-payees';root.append(list);for(const id of ['cb-paid-by','cb-paid-to','cb-received-by'])$(id)?.setAttribute('list',list.id);}
  list.innerHTML=c.payees.map(n=>`<option value="${esc(n)}"></option>`).join('');
  $('cb-category-list').innerHTML=c.categories.map(n=>`<option value="${esc(n)}"></option>`).join('');
 }
}
const changed=async()=>{await refresh();window.dispatchEvent(new Event(inventory?'inventory-data-refresh':'cashbook-data-refresh'));};
$('ops-refresh').onclick=e=>run(changed,e.currentTarget);
window.addEventListener('operations-refresh',()=>run(refresh));
if(inventory){
 for(const kind of ['purchase','sale']){
  const controls=document.createElement('div');controls.className='ops-inline';controls.innerHTML=`<label>Actual amount paid <input id="ops-${kind}-paid" type="number" min="0" step="0.01" placeholder="Auto for Paid; 0 for Pending"></label><input type="hidden" id="ops-${kind}-draft-id"><button type="button" id="ops-${kind}-draft">Save draft</button>`;
  $(`inv-${kind}-lines`).closest('.inventory-card')?.append(controls);
  if(!controls.isConnected)$(`inv-${kind}-lines`).closest('section').append(controls);
  $(`ops-${kind}-draft`).onclick=()=>window.dispatchEvent(new CustomEvent('inventory-draft-save',{detail:kind}));
 }
 const filters=document.createElement('div');filters.className='ops-inline';filters.innerHTML='<label>Search name / SKU / barcode <input id="ops-stock-search" placeholder="Scan barcode or type"></label><label>Category <select id="ops-stock-category"><option value="">All categories</option></select></label><label>Supplier <select id="ops-stock-supplier"><option value="">All suppliers</option></select></label><label>Stock status <select id="ops-stock-status"><option value="">All</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></label><button id="ops-edit-cancel" type="button">Cancel item edit</button>';
 $('inv-stock-body').closest('.inventory-table-wrap').before(filters);
 const filter=()=>{const needle=$('ops-stock-search').value.toLowerCase(),status=$('ops-stock-status').value,category=$('ops-stock-category').value,supplier=$('ops-stock-supplier').value;for(const row of $('inv-stock-body').rows){const item=items.find(i=>row.cells[0]?.textContent===i.sku);row.hidden=(!row.textContent.toLowerCase().includes(needle))||(status==='low'&&item&&Number(item.available_quantity)>Number(item.reorder_level))||(status==='out'&&item&&Number(item.available_quantity)>0)||(category&&item&&(item.goods_type||'Uncategorised')!==category)||(supplier&&item&&!String(item.supplier_names||'').split(' | ').includes(supplier));}};
 window.addEventListener('inventory-stock-rendered',filter);
 $('ops-stock-search').oninput=filter;$('ops-stock-status').onchange=filter;$('ops-stock-category').onchange=filter;$('ops-stock-supplier').onchange=filter;
 $('ops-edit-cancel').onclick=()=>window.dispatchEvent(new Event('inventory-item-cancel'));
 $('ops-date').value=day();
 $('ops-movement').onsubmit=e=>{e.preventDefault();run(async()=>{await apiClient.post('/inventory/movements',{item_id:Number($('ops-item').value),movement_date:$('ops-date').value,kind:$('ops-kind').value,quantity:$('ops-quantity').value,unit_cost:$('ops-cost').value||'0',recipient:$('ops-recipient').value,reason:$('ops-reason').value,parent_id:$('ops-parent').value?Number($('ops-parent').value):null});showToast('Stock updated','success');await changed();},e.submitter);};
 $('inv-stock-body').addEventListener('click',e=>{const id=e.target.closest('[data-history-item]')?.dataset.historyItem;if(id)run(async()=>show(await apiClient.get(`/inventory/items/${id}/history`)));});
 $('inv-stock-body').addEventListener('dblclick',e=>{const row=e.target.closest('tr');const item=items.find(i=>row?.cells[0]?.textContent===i.sku);if(item)run(async()=>show(await apiClient.get(`/inventory/items/${item.id}/history`)));});
 root.addEventListener('click',e=>{if(!e.target.closest('[data-draft-edit],[data-draft-post],[data-draft-delete],[data-payment],[data-cancel]'))return;return run(async()=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.draftEdit){window.dispatchEvent(new CustomEvent('inventory-draft-edit',{detail:overview.drafts.find(d=>String(d.id)===b.dataset.draftEdit)}));return;}
  if(b.dataset.draftPost){await apiClient.post(`/inventory/drafts/${b.dataset.draftPost}/post`,{});await changed();}
  if(b.dataset.draftDelete && await askText('Discard this draft')){await apiClient.delete(`/inventory/drafts/${b.dataset.draftDelete}`);await changed();}
  if(b.dataset.payment){const [kind,id]=b.dataset.payment.split(':');const data=await askForm('Record inventory payment',[{name:'amount',label:'Amount paid now',type:'number'},{name:'payment_date',label:'Payment date',type:'date',value:day()},{name:'payment_mode',label:'Payment mode',options:['Cash','Bank','UPI','Cheque','Card']}]);if(!data)return;const key=b.dataset.payment+':'+JSON.stringify(data);if(!paymentKeys.has(key))paymentKeys.set(key,crypto.randomUUID());await apiClient.post(`/inventory/documents/${kind}/${id}/payments`,{...data,request_key:paymentKeys.get(key)});paymentKeys.delete(key);await changed();}
  if(b.dataset.cancel){const reason=await askText('Cancel document and reverse linked payments');if(!reason?.trim())return;const [kind,id]=b.dataset.cancel.split(':');await apiClient.post(`/inventory/documents/${kind}/${id}/cancel`,{reason});await changed();}
 },e.target.closest('button'));});
}else{
 $('ops-close-date').value=day();
 window.addEventListener('cashbook-balances',e=>{$('ops-balances').innerHTML=table(['Account / mode','Opening','Closing'],(e.detail.account_balances||[]).map(a=>[esc(a.payment_mode),cash(a.opening_balance),cash(a.closing_balance)]))+`<p>Pending approvals: ${Number(e.detail.pending_count||0)}</p>`;});
 for(const [form,route,data] of [['ops-limit-form','/controls',()=>({expense_limit:$('ops-limit').value,reason:$('ops-limit-reason').value})],['ops-close-form','/close',()=>({closing_date:$('ops-close-date').value,counted_cash:$('ops-counted').value,reason:$('ops-close-reason').value})]])$(form).onsubmit=e=>{e.preventDefault();run(async()=>{const result=await apiClient[route==='/controls'?'put':'post']('/cashbook'+route,data());show(result);await changed();},e.submitter);};
 $('ops-reopen').onclick=e=>run(async()=>{const reason=await askText('Reopen accounting period');if(!reason?.trim())return;await apiClient.post('/cashbook/reopen',{reason});await changed();},e.currentTarget);
 const entry=()=>{const id=Number($('ops-entry').value);if(!Number.isInteger(id)||id<=0)throw Error('Enter a valid entry ID');return id;};
 $('ops-history').onclick=e=>run(async()=>show(await apiClient.get(`/cashbook/entries/${entry()}/history`)),e.currentTarget);
 $('ops-approve').onclick=e=>run(async()=>{const reason=await askText('Approve expense');if(!reason?.trim())return;await apiClient.post(`/cashbook/entries/${entry()}/approve`,{reason});await changed();},e.currentTarget);
 $('ops-attach').onclick=e=>run(async()=>{const file=$('ops-bill').files[0];if(!file)throw Error('Select a bill');if(file.size>2*1024*1024)throw Error('Maximum bill size is 2 MB');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});await apiClient.put(`/cashbook/entries/${entry()}/attachment`,{name:file.name,data});showToast('Bill attached','success');},e.currentTarget);
 $('ops-download').onclick=e=>run(async()=>{const response=await fetch(`${API_BASE}/cashbook/entries/${entry()}/attachment`,{credentials:'include'});if(!response.ok)throw Error('Bill not available');const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download=(response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)||[])[1]||`bill-${entry()}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},e.currentTarget);
}
run(refresh);
