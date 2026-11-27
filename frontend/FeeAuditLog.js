import { apiFetch } from './common/common.js';
import Chart from 'chart.js/auto';
import { categories, labels, colors, ruleLabels, ruleDescriptions, escapeHtml as esc, changeRows, payload, trendDelta, periodBounds } from './fee-audit-domain.mjs';

const $ = id => document.getElementById(`fal-${id}`), form = $('filters');
const money = v => v == null ? 'Not logged' : new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v));
const num = v => Number(v || 0).toLocaleString('en-IN');
const state = {offset:0,limit:50,sort:'created_at',direction:'desc',category:'',rule:'',tab:'overview',data:null,selected:new Set(),filters:{},version:0,detailVersion:0,threshold:5000,business_start:'',business_end:'',busy:false};
let line, donut, controller, lastFocus;
const definitions = [['created_at','Time'],['action','Action'],['entity_type','Entity / record'],['stud_id','Student ID'],['course','Class / section'],['fee_type','Fee type'],['amount','Amount'],['receipt_no','Receipt'],['actor_username','Actor / role'],['actor_ip','IP address'],['remarks','Remarks'],['risk','Review level'],['academic_year','Academic year'],['id','Event ID']];
let columns = definitions.map(d=>d[0]), hidden = new Set(['academic_year','id']);
try { const saved=JSON.parse(localStorage.getItem('fee-audit-columns-v1')); if(saved){columns=[...new Set([...saved.order.filter(k=>columns.includes(k)),...columns])];hidden=new Set(saved.hidden);} } catch {}
function saveColumns(){try{localStorage.setItem('fee-audit-columns-v1',JSON.stringify({order:columns,hidden:[...hidden]}));}catch{}}
function error(message=''){$('error').hidden=!message;$('error').textContent=message;}
async function request(path,options={}){
    // Sensitive search URLs must not enter common API telemetry or offline storage.
    const res=await apiFetch(`/feepayment/audit-dashboard${path}`,{cache:'no-store',signal:AbortSignal.timeout(30000),...options});
    if(!res.ok){let data;try{data=await res.json();}catch{}throw new Error(typeof data?.detail==='string'?data.detail:`Audit request failed (${res.status}). Please retry.`);}
    return res;
}
function params(paging=true){
    const p=new URLSearchParams(state.filters);
    if(state.category)p.set('category',state.category);if(state.rule)p.set('rule',state.rule);if(state.tab==='exceptions')p.set('exceptions','true');
    p.set('threshold',state.threshold);if(state.business_start!==''){p.set('business_start',state.business_start);p.set('business_end',state.business_end);}
    if(paging)for(const [k,v] of Object.entries({limit:state.limit,offset:state.offset,sort:state.sort,direction:state.direction,bucket:$('bucket').value}))p.set(k,v);
    return p;
}
function capture(){state.filters=Object.fromEntries([...new FormData(form)].filter(([,v])=>v!==''));}
const badge=r=>`<span class="fal-badge ${esc(r.category||'')}">${esc(r.action||'Not logged')}</span>`;
function cell(r,k){
    if(k==='action')return badge(r);if(k==='amount')return money(r.amount);
    if(k==='entity_type')return `<button class="fal-link" data-detail="${r.id}">${esc(r.entity_type)}<small>#${esc(r.entity_id||'Not logged')}</small></button>`;
    if(k==='receipt_no'&&r.receipt_no)return `<button class="fal-link" data-detail="${r.id}">${esc(r.receipt_no)} ↗</button>`;
    if(k==='actor_username')return `${esc(r.actor_username||'Not logged')}<small>${esc(r.actor_role||'Role not logged')}</small>`;
    if(k==='course')return esc([r.course,r.section].filter(Boolean).join(' / ')||'Not logged');
    if(k==='risk')return `<span class="fal-risk ${esc(r.risk)}">${esc(r.risk)}</span>`;
    return esc(r[k]??'Not logged');
}
function renderTable(){
    const visible=columns.filter(k=>!hidden.has(k)),rows=state.data?.logs||[];
    $('table').querySelector('thead').innerHTML=`<tr><th><input type="checkbox" id="fal-select-all" aria-label="Select current page" ${rows.length&&rows.every(r=>state.selected.has(r.id))?'checked':''}></th>${visible.map(k=>`<th data-key="${k}" aria-sort="${state.sort===k?(state.direction==='asc'?'ascending':'descending'):'none'}"><span class="fal-grip" draggable="true" title="Drag to reorder" aria-hidden="true">⠿</span><button data-sort="${k}" ${k==='risk'?'disabled':''}>${esc(definitions.find(d=>d[0]===k)[1])}${state.sort===k?(state.direction==='asc'?' ↑':' ↓'):''}</button><span class="fal-resizer" aria-hidden="true"></span></th>`).join('')}<th>Details</th></tr>`;
    $('body').innerHTML=rows.length?rows.map(r=>`<tr data-id="${r.id}" class="${state.selected.has(r.id)?'fal-selected':''}"><td><input type="checkbox" data-select="${r.id}" aria-label="Select event ${r.id}" ${state.selected.has(r.id)?'checked':''}></td>${visible.map(k=>`<td>${cell(r,k)}</td>`).join('')}<td><button class="fal-link" data-detail="${r.id}">Inspect ↗</button></td></tr>`).join(''):`<tr><td colspan="${visible.length+2}" class="fal-empty">${state.data?.unavailable?'Audit storage is unavailable. Ask an administrator to check database readiness.':'No matching events. Widen the date range or reset filters.'}</td></tr>`;
    $('selected').textContent=state.selected.size?`${state.selected.size} selected on this page`:'';
    $('count').textContent=`(${num(state.data?.total)} records)`;
    $('page-info').textContent=rows.length?`${num(state.offset+1)}–${num(state.offset+rows.length)} of ${num(state.data.total)}`:'0 matching events';
    $('prev').disabled=state.busy||!state.offset;$('next').disabled=state.busy||state.offset+state.limit>=(state.data?.total||0);
}
const icons=['M4 7c0-5 16-5 16 0s-16 5-16 0m0 0v10c0 5 16 5 16 0V7M4 12c0 5 16 5 16 0','m5 12 4 4L19 6','M14 4l6 6M4 20l5-1L21 7l-6-6L3 14z','M4 10a8 8 0 1 1 0 7M4 4v6h6','M5 20 19 4M7 5a2 2 0 1 0 0 .1M17 17a2 2 0 1 0 0 .1','M9 4h6l1 4 4 1v6l-4 1-1 4H9l-1-4-4-1V9l4-1zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'];
function renderKpis(){
    const d=state.data,cur=Object.fromEntries(d.categories.map(x=>[x.category,x])),prev=Object.fromEntries(d.previous.map(x=>[x.category,x]));
    $('kpis').innerHTML=['',...categories.slice(0,5)].map((k,i)=>{
        const count=k?cur[k]?.count||0:d.total,previous=k?prev[k]?.count||0:d.previous.reduce((n,x)=>n+Number(x.count),0);
        return `<button class="fal-kpi ${k||'total'} ${state.category===k?'fal-kpi-active':''}" data-category="${k}" aria-pressed="${state.category===k}"><span class="fal-kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${icons[i]}"/></svg></span><span><span class="fal-kpi-label">${k?labels[k]:'Total actions'}</span><strong>${num(count)}</strong><small>${esc(trendDelta(Number(count),Number(previous),d.comparison_available))}</small>${['payments','refunds','concessions'].includes(k)?`<small>${money(cur[k]?.amount||0)} ${k==='concessions'?'added':'logged'}${cur[k]?.missing_amount?` · ${num(cur[k].missing_amount)} missing amounts`:''}</small>`:''}</span></button>`;
    }).join('');
}
function chartFilter(category,period){
    state.category=state.category===category&&!period?'':category;state.rule='';
    if(period){const[start,end]=periodBounds(period,$('bucket').value);form.elements.start.value=state.filters.start&&state.filters.start>start?state.filters.start:start;form.elements.end.value=state.filters.end&&state.filters.end<end?state.filters.end:end;capture();}
    state.offset=0;load();
}
function renderCharts(){
    line?.destroy();donut?.destroy();
    const periods=[...new Set(state.data.trend.map(x=>String(x.period).slice(0,10)))];
    line=new Chart($('line'),{type:'line',data:{labels:periods,datasets:categories.map(k=>({label:labels[k],data:periods.map(p=>Number(state.data.trend.find(x=>String(x.period).slice(0,10)===p&&x.category===k)?.count||0)),borderColor:colors[k],backgroundColor:colors[k]+'12',fill:true,tension:.3,pointRadius:3,borderWidth:2}))},options:{animation:false,maintainAspectRatio:false,plugins:{legend:{position:'top',labels:{boxWidth:8,font:{size:10}}}},scales:{y:{beginAtZero:true,ticks:{precision:0}},x:{ticks:{maxTicksLimit:9,font:{size:10}}}},onClick:(_,points)=>{if(points.length){const p=points[0];chartFilter(categories[p.datasetIndex],periods[p.index]);}}}});
    const counts=categories.map(k=>Number(state.data.categories.find(x=>x.category===k)?.count||0));
    donut=new Chart($('donut'),{type:'doughnut',data:{labels:categories.map(k=>labels[k]),datasets:[{data:counts,backgroundColor:categories.map(k=>colors[k]),borderWidth:2,cutout:'74%'}]},options:{animation:false,maintainAspectRatio:false,plugins:{legend:{display:false}},onClick:(_,points)=>{if(points.length)chartFilter(categories[points[0].index]);}}});
    $('legend').innerHTML=categories.map((k,i)=>`<button data-category="${k}"><i style="background:${colors[k]}"></i>${labels[k]}<b>${state.data.total?(counts[i]/state.data.total*100).toFixed(1):'0'}% <small>(${num(counts[i])})</small></b></button>`).join('');
    $('insights').innerHTML=state.data.insights.length?state.data.insights.map(x=>`<button class="fal-insight" data-rule="${x.rule}"><span class="fal-risk ${x.severity}">${x.severity}</span><span><b>${num(x.count)}</b> ${esc(ruleLabels[x.rule])}<small>${esc(ruleDescriptions[x.rule])}</small></span></button>`).join(''):'<div class="fal-empty">No indicators matched the enabled rules. This does not verify the absence of irregularities.</div>';
}
function renderActors(){
    $('actor-list').innerHTML=state.data.actors.length?state.data.actors.map((a,i)=>`<button data-actor-index="${i}" ${a.actor_username?'':'disabled'}><span><b>${esc(a.actor_username||'Actor not logged')}</b><small>${esc(a.actor_role||'Role not logged')} · ${esc(a.first_at)} → ${esc(a.last_at)}</small></span><strong>${num(a.count)} events</strong><span>${num(a.flagged)} high review indicators</span></button>`).join(''):'<p class="fal-empty">No matching actor activity.</p>';
}
async function load(){
    const version=++state.version;controller?.abort();controller=new AbortController();state.busy=true;state.selected.clear();closeDetail();error();
    $('load-btn').disabled=true;$('load-btn').textContent='Loading…';$('workspace').setAttribute('aria-busy','true');$('body').classList.add('fal-loading');
    for(const id of ['prev','next','export','excel'])$(id).disabled=true;
    try{
        const d=await(await request(`?${params()}`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])})).json();if(version!==state.version)return;
        state.data=d;if(state.offset>=d.total&&state.offset>0){state.offset=0;return load();}
        renderKpis();renderTable();renderCharts();renderActors();
        for(const[k,values]of Object.entries(d.options)){let list=$(`list-${k}`);if(!list){list=document.createElement('datalist');list.id=`fal-list-${k}`;form.append(list);}list.innerHTML=values.map(v=>`<option value="${esc(v)}"></option>`).join('');}
        $('active').textContent=[state.category?labels[state.category]:'',state.rule?ruleLabels[state.rule]:'',state.tab==='exceptions'?'Changes & exceptions':''].filter(Boolean).join(' · ');
        $('scope').textContent=`Cards, charts and exports share ${num(d.total)} matching events. Table shows one page. ${d.timezone||'Database timestamps.'}`;
    }catch(e){if(version===state.version&&e.name!=='AbortError'){error(e.name==='TimeoutError'?'Request timed out. Narrow the date range or retry.':e.message);$('scope').textContent='Refresh failed. Previous results are stale; retry Load logs.';}}
    finally{if(version===state.version){state.busy=false;$('load-btn').disabled=false;$('load-btn').textContent='⌕ Load logs';$('workspace').setAttribute('aria-busy','false');$('body').classList.remove('fal-loading');if(state.data&&!$('error').textContent){renderTable();$('export').disabled=false;$('excel').disabled=false;}}}
}
function closeDetail(){state.detailVersion++;$('drawer').hidden=true;}
async function showDetail(id){
    const version=++state.detailVersion;lastFocus=document.activeElement;$('drawer').hidden=false;$('detail-content').textContent='Loading event details…';$('drawer').focus();
    try{
        const d=await(await request(`/${encodeURIComponent(id)}`)).json();if(version!==state.detailVersion)return;
        const r=d.event,changes=changeRows(r.payload_json),logged=payload(r.payload_json);
        const fields=[['Event ID',r.id],['Exact timestamp',r.created_at],['Entity',`${r.entity_type} #${r.entity_id||'Not logged'}`],['Student ID',r.stud_id],['Student name',logged.before?.ST_Name||logged.student_name],['Class / section',[r.course,r.section].filter(Boolean).join(' / ')],['Academic year',r.academic_year],['Fee type',r.fee_type],['Logged amount',money(r.amount)],['Receipt',r.receipt_no],['Remarks',r.remarks],['Actor',r.actor_username],['Role',r.actor_role],['IP address',r.actor_ip]];
        $('detail-content').innerHTML=`${badge(r)}<h3>Transaction & actor</h3><dl>${fields.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v??'Not logged')}</dd>`).join('')}</dl><p class="fal-footnote">Device / session: not reliably logged. Timestamps are shown as stored. Deletion or reversal events do not establish current payment status.</p><h3>Before & after</h3><p class="fal-footnote">These are logged before values and update request fields, not a reconstructed final transaction. Null fields may retain their existing value.</p>${changes.length?`<div class="fal-table-wrap"><table><thead><tr><th>Field</th><th>Logged before</th><th>Update payload</th></tr></thead><tbody>${changes.map(c=>`<tr class="${c.changed?'fal-changed':''}"><td>${esc(c.key)}</td><td>${esc(c.available?JSON.stringify(c.before):'Not logged')}</td><td>${esc(JSON.stringify(c.after))}</td></tr>`).join('')}</tbody></table></div>`:'<p>Comparable before-and-after values were not logged for this event.</p>'}<details><summary>All logged fields & payload</summary><pre>${esc(JSON.stringify(r,null,2))}</pre></details><h3>Related activity</h3><p class="fal-footnote">${esc(d.note)}</p><div class="fal-related">${d.related.map(e=>`<button data-detail="${e.id}"><b>${esc(e.action)}</b><span>${esc(e.created_at)} · #${e.id}</span><small>Student ${esc(e.stud_id||'not logged')} · receipt ${esc(e.receipt_no||'not logged')}</small></button>`).join('')||'<p>No reliably linked events were found.</p>'}</div>${d.related_has_more?'<p>More than 50 related events. Narrow the investigation in Audit Explorer.</p>':''}<div class="fal-actions"><a href="FeePayment.html">Open fee payment / receipt tools ↗</a></div><p class="fal-footnote">Use the student ID, academic year and receipt above in the existing tools. Receipt numbers alone may not be unique.</p>`;
    }catch(e){if(version===state.detailVersion)$('detail-content').textContent=e.message;}
}
function setDates(days){const local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;const end=new Date(),start=new Date();start.setDate(start.getDate()-days+1);form.elements.start.value=local(start);form.elements.end.value=local(end);}
form.addEventListener('submit',e=>{e.preventDefault();capture();state.offset=0;load();});
$('reset').onclick=()=>{form.reset();setDates(30);state.category='';state.rule='';capture();state.offset=0;load();};
$('workspace').addEventListener('click',e=>{
    const detail=e.target.closest('[data-detail]');if(detail)return showDetail(detail.dataset.detail);
    const cat=e.target.closest('[data-category]');if(cat)return chartFilter(cat.dataset.category);
    const rule=e.target.closest('[data-rule]');if(rule){state.rule=state.rule===rule.dataset.rule?'':rule.dataset.rule;state.offset=0;return load();}
    const quick=e.target.closest('[data-quick]');if(quick){state.category='';state.rule='';if(quick.dataset.quick==='high')form.elements.risk.value='High';else{form.elements.risk.value='';setDates(quick.dataset.quick==='today'?1:7);}capture();state.offset=0;return load();}
    const actor=e.target.closest('[data-actor-index]');if(actor){form.elements.actor_username.value=state.data.actors[actor.dataset.actorIndex].actor_username;capture();state.offset=0;return load();}
    const sort=e.target.closest('[data-sort]');if(sort&&!sort.disabled){state.direction=state.sort===sort.dataset.sort&&state.direction==='desc'?'asc':'desc';state.sort=sort.dataset.sort;state.offset=0;load();}
    const row=e.target.closest('tr[data-id]');if(row&&!e.target.closest('input,button,a'))showDetail(row.dataset.id);
});
for(const tab of document.querySelectorAll('[data-tab]'))tab.onclick=()=>{state.tab=tab.dataset.tab;state.offset=0;state.rule='';document.querySelectorAll('[data-tab]').forEach(t=>t.setAttribute('aria-current',t===tab?'page':'false'));$('analysis').hidden=state.tab!=='overview';$('actors').hidden=state.tab!=='actors';load();};
$('bucket').onchange=()=>load();$('prev').onclick=()=>{state.offset=Math.max(0,state.offset-state.limit);load();};$('next').onclick=()=>{state.offset+=state.limit;load();};$('page-size').onchange=e=>{state.limit=Number(e.target.value);state.offset=0;load();};
$('table').addEventListener('change',e=>{if(e.target.id==='fal-select-all')state.data.logs.forEach(r=>e.target.checked?state.selected.add(r.id):state.selected.delete(r.id));else if(e.target.dataset.select)e.target.checked?state.selected.add(Number(e.target.dataset.select)):state.selected.delete(Number(e.target.dataset.select));renderTable();});
$('columns').querySelector('div').innerHTML=definitions.map(([k,label])=>`<label><input type="checkbox" value="${k}" ${hidden.has(k)?'':'checked'}>${label}</label>`).join('');
$('columns').addEventListener('change',e=>{e.target.checked?hidden.delete(e.target.value):hidden.add(e.target.value);if(hidden.size===definitions.length){hidden.delete(e.target.value);e.target.checked=true;}saveColumns();renderTable();});
let dragged;
$('table').addEventListener('dragstart',e=>{dragged=e.target.closest('th')?.dataset.key;if(dragged)e.dataTransfer.setData('text/plain',dragged);});
$('table').addEventListener('dragover',e=>{if(e.target.closest('th[data-key]'))e.preventDefault();});
$('table').addEventListener('drop',e=>{e.preventDefault();const target=e.target.closest('th')?.dataset.key;if(!dragged||!target||dragged===target)return;columns=columns.filter(k=>k!==dragged);columns.splice(columns.indexOf(target),0,dragged);saveColumns();renderTable();});
$('table').addEventListener('pointerdown',e=>{if(!e.target.classList.contains('fal-resizer'))return;e.preventDefault();const th=e.target.closest('th'),x=e.clientX,width=th.offsetWidth;const move=ev=>{th.style.minWidth=`${Math.max(80,width+ev.clientX-x)}px`;};const end=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);};window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);});
$('close').onclick=()=>{closeDetail();lastFocus?.focus();};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('drawer').hidden){closeDetail();lastFocus?.focus();}});
$('settings-btn').onclick=()=>$('settings').showModal();
$('settings-apply').onclick=()=>{const t=$('threshold'),s=$('hours-start'),e=$('hours-end');if(![t,s,e].every(x=>x.reportValidity()))return;if(t.value===''||(s.value==='')!==(e.value==='')||(s.value!==''&&Number(s.value)>=Number(e.value))){error('Use a nonnegative threshold and business start before end, or leave both hours blank.');return;}state.threshold=Number(t.value);state.business_start=s.value;state.business_end=e.value;$('settings').close();state.offset=0;load();};
async function exportData(excel){
    if(state.busy)return;$('export').disabled=true;$('excel').disabled=true;error();
    try{const response=await request(`/export?${params(false)}`);let blob,filename;
        if(excel){const XLSX=await import('xlsx'),book=XLSX.read(await response.text(),{type:'string',raw:true});blob=new Blob([XLSX.write(book,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});filename='fee-audit.xlsx';}
        else{blob=await response.blob();filename='fee-audit.csv';}
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){error(e.message);}finally{$('export').disabled=false;$('excel').disabled=false;}
}
$('export').onclick=()=>exportData(false);$('excel').onclick=()=>exportData(true);$('print').onclick=()=>window.print();
$('kpis').innerHTML=Array.from({length:6},()=>'<div class="fal-kpi fal-loading" aria-hidden="true" style="height:94px"></div>').join('');
$('body').innerHTML='<tr><td class="fal-empty">Loading audit events…</td></tr>';
setDates(30);capture();load();
