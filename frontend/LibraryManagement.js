import {mountLibraryPresentation,setLibraryView,renderLibraryAnalytics,renderRackExplorer,updateBorrowerPreview,updateBookPreview,bookMark,refreshBorrowerPreview} from './library-presentation.js?v=reference-v5';
import {apiClient,showToast,getTodayIsoDate,getSessionUserCached} from './common/common.js';
import {allMasterRows,renderModuleSetupGuide,openCampusQuickAdd} from './common/campus-masters.js';

const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const data=form=>Object.fromEntries(new FormData($(form)));
const state={catalog:'titles',pages:{},rows:{},student:null,copy:null,policy:null,issueKey:crypto.randomUUID(),isAdmin:false,setupReady:false};
const views=['overview','books','search','racks','issue','loans','members','reports','settings'];
const statusTag=status=>`<span class="library-status ${esc(status.toLowerCase().replace(' ','-'))}">${esc(status)}</span>`;
const action=(name,id,label,danger=false)=>`<button type="button" data-action="${name}" data-id="${id}"${danger?' class="danger"':''}>${label}</button>`;
const actions=html=>`<div class="library-row-actions">${html}</div>`;
const empty=(columns,message)=>`<tr><td colspan="${columns}" class="library-empty">${esc(message)}</td></tr>`;

async function run(task,button){
    if(button?.disabled) return;
    if(button) button.disabled=true;
    $('library-error').hidden=true;
    try{return await task();}catch(error){
        $('library-error').textContent=error.message || 'Operation failed';$('library-error').hidden=false;
        // Dialog errors must remain visible without dismissing the edited form.
        const dialog=document.querySelector('dialog[open]');
        if(dialog){let errorBox=dialog.querySelector('[data-form-error]');if(!errorBox){errorBox=document.createElement('p');errorBox.dataset.formError='';errorBox.className='library-error';errorBox.setAttribute('role','alert');dialog.prepend(errorBox);}errorBox.textContent=error.message;}
    }finally{if(button)button.disabled=button.id==='issue-submit'?!(state.student&&state.copy&&state.setupReady):false;}
}

function pager(key,result){
    state.pages[key]=result.offset;
    const target=$(key+'-pager');if(!target)return;
    target.innerHTML=`<span>${result.total?result.offset+1:0}–${Math.min(result.offset+result.items.length,result.total)} of ${result.total}</span><button type="button" data-page="${key}" data-offset="${Math.max(0,result.offset-result.limit)}" ${result.offset===0?'disabled':''}>Previous</button><button type="button" data-page="${key}" data-offset="${result.offset+result.limit}" ${result.offset+result.items.length>=result.total?'disabled':''}>Next</button>`;
}

function openForm(kind,row={}){
    const form=$(kind+'-form');form.reset();
    for(const [key,value] of Object.entries(row))if(form.elements.namedItem(key))form.elements.namedItem(key).value=value??'';
    const errorBox=$(kind+'-dialog').querySelector('[data-form-error]');if(errorBox)errorBox.remove();
    if($(kind+'-dialog-heading'))$(kind+'-dialog-heading').textContent=`${row.id?'Edit':'Add'} ${kind==='title'?'book title':kind==='copy'?'physical copy':'rack'}`;
    if(kind==='title')updateBookPreview(row);
    $(kind+'-dialog').showModal();
}

async function refreshLibrarySetup(){
    const [summary,racks]=await Promise.all([apiClient.get('/library/summary'),apiClient.get('/library/racks?limit=1')]);
    const setup={...summary,racks:racks.total};state.setupReady=setup.racks>0&&setup.titles>0&&setup.copies>0;
    renderModuleSetupGuide($('library-module-setup'),'library',setup,kind=>run(()=>quickLibraryMaster(kind)));
    selection(false);
}
async function quickLibraryMaster(kind){
    const seed=kind==='copy'?{title_id:Number($('issue-title-select').value)||state.copy?.title_id}:{};
    await openCampusQuickAdd(kind,{seed,onSaved:async(result,payload)=>{
        await refreshLibrarySetup();
        if(location.hash==='#issue')await loadBookChoices(kind==='title'?result.id:payload.title_id,kind==='copy'?result.id:null);
        else await route();
    }});
}
async function loadBookChoices(preferredTitle=null,preferredCopy=null){
    const selected=preferredTitle ?? state.copy?.title_id ?? $('issue-title-select').value;
    if(preferredTitle && state.copy?.title_id!==Number(preferredTitle)){state.copy=null;selection();}
    const titles=await allMasterRows('/library/titles');
    $('issue-title-select').innerHTML='<option value="">Select a book title</option>'+titles.map(row=>`<option value="${row.id}">${esc(row.title)}${row.authors?' · '+esc(row.authors):''}</option>`).join('');
    $('issue-title-select').value=String(selected || '');
    await loadAvailableChoices(preferredCopy);
}
async function loadAvailableChoices(preferredCopy=null){
    const title=$('issue-title-select').value;
    const previous=preferredCopy ?? state.copy?.id;
    if(!title){$('issue-copy-select').innerHTML='<option value="">Choose a book or search below</option>';$('issue-copy-select').disabled=true;return;}
    $('issue-copy-select').disabled=true;
    const rows=await allMasterRows('/library/copies?'+new URLSearchParams({status:'Available',title_id:title}));
    state.rows.issueChoices=rows;
    $('issue-copy-select').innerHTML=`<option value="">${rows.length?'Select an accession':'No available copies'}</option>`+rows.map(row=>`<option value="${row.id}">${esc(row.accession)} · ${esc(row.rack_code||'Rack not assigned')}</option>`).join('');
    $('issue-copy-select').disabled=!rows.length;
    $('issue-copy-select').value=String(previous || '');
    state.copy=rows.find(row=>row.id===Number(previous)) || null;selection(false);
}

async function summary(){
    const counts=await apiClient.get('/library/summary');
    $('library-metrics').innerHTML=[['Book titles',counts.titles],['Physical copies',counts.copies],['Available now',counts.available],['On loan',counts.on_loan]].map(([label,value],index)=>`<article class="library-metric"><i class="ph ph-${['book-open','books','archive','users'][index]}" aria-hidden="true"></i><span>${label}</span><strong>${esc(value)}</strong></article>`).join('');
    $('library-attention').textContent=`${counts.overdue} overdue loan(s) · ${counts.damaged} damaged copy/copies · ${counts.lost} lost copy/copies. ${counts.overdue?'Open the overdue list to follow up with borrowers.':'No overdue loans right now.'}`;
}

async function catalog(offset=0){
    const fields=data('catalog-search');const params=new URLSearchParams({q:fields.q,category:fields.category||'',limit:50,offset});
    if(state.catalog==='copies')params.set('status',fields.status);
    const result=await apiClient.get(`/library/${state.catalog}?${params}`);state.rows.catalog=result.items;
    const titles=state.catalog==='titles';
    $('catalog-head').innerHTML=`<tr>${(titles?['Book title','Author / ISBN','Category','Copies','Available','Actions']:['Book / accession','Rack','Condition','Availability','Actions']).map(x=>`<th>${x}</th>`).join('')}</tr>`;
    $('catalog-body').innerHTML=result.items.map(row=>titles?`<tr><td><div class="lp-catalog-book">${bookMark(row)}<div><strong>${esc(row.title)}</strong><small>${esc([row.edition,row.publication_year,row.volume && "Vol. "+row.volume,row.language,row.pages && row.pages+" pages",row.publisher].filter(Boolean).join(' · '))}</small></div></div></td><td>${esc(row.authors||'—')}<small>${esc(row.isbn)}</small></td><td>${esc(row.category||'—')}</td><td>${row.copies}</td><td><span class="library-status available">${Number(row.available||0)}</span></td><td>${actions(action('add-copy',row.id,'Add copy')+action('edit-title',row.id,'Edit')+action('delete-title',row.id,'Delete',true))}</td></tr>`:`<tr><td><strong>${esc(row.title)}</strong><small>${esc(row.accession)}</small></td><td>${esc(row.rack_code||'Unassigned')}</td><td>${esc(row.condition_name)}</td><td>${statusTag(row.availability)}</td><td>${actions((row.availability==='Available'?action('issue-copy',row.id,'Issue'):'')+(row.loan_id?'':action('edit-copy',row.id,'Edit')+action('delete-copy',row.id,'Archive',true)))}</td></tr>`).join('')||empty(titles?6:5,titles?'No titles found. Add a book title to begin.':'No copies found for this search.');
    pager('catalog',result);
}

async function racks(offset=0){
    const result=await apiClient.get('/library/racks?'+new URLSearchParams({q:data('rack-search').q,limit:50,offset}));state.rows.racks=result.items;
    $('rack-body').innerHTML=result.items.map(row=>`<tr><td><strong>${esc(row.code)}</strong></td><td>${esc(row.name)}</td><td>${esc(row.location||'—')}</td><td>${row.copies}</td><td>${actions(action('edit-rack',row.id,'Edit')+action('delete-rack',row.id,'Delete',true))}</td></tr>`).join('')||empty(5,'No racks found. Add a rack to organize your collection.');
    pager('rack',result);await renderRackExplorer(result.items);
}

async function loadRackOptions(){
    let items=[],offset=0;
    do{const page=await apiClient.get(`/library/racks?limit=200&offset=${offset}`);items.push(...page.items);offset+=page.items.length;if(offset>=page.total||!page.items.length)break;}while(true);
    $('copy-form').elements.rack_id.innerHTML='<option value="">Select a rack</option>'+items.map(row=>`<option value="${row.id}">${esc(row.code)} · ${esc(row.name)}</option>`).join('');
}

async function loanList(offset=0){
    const result=await apiClient.get('/library/loans?'+new URLSearchParams({...data('loan-search'),limit:50,offset}));state.rows.loans=result.items;
    $('loan-body').innerHTML=result.items.map(row=>`<tr><td><strong>${esc(row.title)}</strong><small>${esc(row.accession)}</small></td><td>${esc(row.Stud_Name||row.stud_id)}<small>${esc(row.stud_id)} · ${esc([row.Course,row.Section].filter(Boolean).join(' '))}</small></td><td>${esc(row.issued_on)}<small>Due ${esc(row.due_on)}${row.returned_on?'<br>Returned '+esc(row.returned_on.replace('T',' ').slice(0,16)):''}</small></td><td>${statusTag(row.status)}${Number(row.overdue_days)>0?'<small>'+Number(row.overdue_days)+' day(s) late</small>':''}</td><td>${row.renewals} / ${row.renewal_limit}</td><td>${actions((!row.returned_on?action('return-loan',row.id,'Return')+(row.renewals<row.renewal_limit?action('renew-loan',row.id,'Renew'):''):'')+action('receipt',row.id,'Receipt'))}</td></tr>`).join('')||empty(6,'No loans match this search.');
    pager('loan',result);
}

async function studentSearch(offset=0){
    const result=await apiClient.get('/library/students?'+new URLSearchParams({q:data('student-search').q,limit:20,offset}));state.rows.students=result.items;
    $('student-results').innerHTML=result.items.map(row=>`<button class="library-result ${state.student?.Stud_ID===row.Stud_ID?'selected':''}" data-student="${esc(row.Stud_ID)}" type="button"><span><strong>${esc(row.Stud_Name)}</strong><small>${esc(row.Stud_ID)} · ${esc([row.Course,row.Section].filter(Boolean).join(' '))}</small></span><span>Select</span></button>`).join('')||'<p>No students match. Try a name or exact student ID.</p>';
    pager('student',result);
}

async function copySearch(offset=0){
    const result=await apiClient.get('/library/copies?'+new URLSearchParams({q:data('issue-copy-search').q,status:'Available',limit:20,offset}));state.rows.issueCopies=result.items;
    $('issue-copy-results').innerHTML=result.items.map(row=>`<button class="library-result ${state.copy?.id===row.id?'selected':''}" data-select-copy="${row.id}" type="button"><span><strong>${esc(row.title)}</strong><small>${esc(row.accession)} · ${esc(row.rack_code||'Unassigned rack')}</small></span><span>Select</span></button>`).join('')||'<p>No available copies match this search.</p>';
    pager('issue-copy',result);
}

function selection(resetKey=true){
    updateBorrowerPreview(state);
    $('issue-selection').innerHTML=`<strong>Student:</strong> ${state.student?esc(state.student.Stud_Name)+' ('+esc(state.student.Stud_ID)+')':'Select a student'}<br><strong>Copy:</strong> ${state.copy?esc(state.copy.title)+' · '+esc(state.copy.accession):'Select an available copy'}`;
    $('issue-submit').disabled=!(state.student&&state.copy&&state.setupReady);
    if(resetKey)state.issueKey=crypto.randomUUID();
}

async function policy(){
    state.policy=await apiClient.get('/library/policy');
    for(const key of ['loan_days','max_loans','max_renewals'])$('policy-form').elements[key].value=state.policy[key];
    $('issue-policy').textContent=`${state.policy.loan_days}-day loan period · Up to ${state.policy.max_loans} current loans per student · ${state.policy.max_renewals} renewal(s).`;
    const day=new Date(getTodayIsoDate()+'T12:00:00');day.setDate(day.getDate()+state.policy.loan_days);
    const iso=`${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;
    $('issue-form').elements.due_on.value=iso;$('issue-form').elements.due_on.min=getTodayIsoDate();
}

async function auditList(offset=0){
    const result=await apiClient.get(`/library/audit?limit=20&offset=${offset}`);
    $('library-audit').innerHTML=result.items.map(row=>`<div class="library-audit-row"><span>${esc(row.action.replaceAll('_',' '))} · #${esc(row.record_key)}<br><small>${esc(row.actor)}</small></span><small>${esc(row.created_at.replace('T',' ').slice(0,16))}</small></div>`).join('')||'<p>No library activity recorded yet.</p>';
    pager('audit',result);
}

async function receipt(id){
    const row=await apiClient.get(`/library/loans/${id}`);
    $('library-receipt').innerHTML=`<p class="library-eyebrow">${esc($('cw-school-name').textContent)} · LIBRARY</p><h2>Lending receipt #${row.id}</h2><dl>${[['Student',row.Stud_Name||row.stud_id],['Student ID',row.stud_id],['Class',[row.Course,row.Section].filter(Boolean).join(' ')],['Book',row.title],['Accession',row.accession],['Issued',row.issued_on],['Due',row.due_on],['Status',row.status],['Returned',row.returned_on?.replace('T',' ').slice(0,16)||'—'],['Condition',row.return_condition||'—'],['Issued by',row.issued_by]].map(([label,value])=>`<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl>`;
    $('receipt-dialog').showModal();
}

async function route(){
    const requested=views.includes(location.hash.slice(1))?location.hash.slice(1):'overview';
    const view=requested==='search'?'books':requested;
    setLibraryView(requested);
    document.querySelectorAll('[data-panel]').forEach(panel=>panel.hidden=panel.dataset.panel!==view);
    document.querySelectorAll('.library-nav a').forEach(link=>{link.classList.toggle('active',link.hash==='#'+requested);if(link.hash==='#'+requested)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
    if(view==='overview')await Promise.all([summary(),renderLibraryAnalytics()]);
    if(view==='books')await catalog();
    if(view==='racks')await racks();
    if(view==='loans')await loanList();
    if(view==='reports')await Promise.all([auditList(),renderLibraryAnalytics()]);
    if(view==='settings')await policy();
    if(view==='issue'){if(!state.policy)await policy();await loadBookChoices();}
}

function bindForm(id,handler){
    $(id).addEventListener('submit',event=>{event.preventDefault();run(()=>handler(data(id)),event.submitter);});
}

async function exportLoans(fields){
    if(fields.from_date&&fields.to_date&&fields.from_date>fields.to_date)throw new Error('End date must be after start date');
    let items=[],offset=0;const filters=Object.fromEntries(Object.entries(fields).filter(([,value])=>value));
    do{const result=await apiClient.get('/library/loans?'+new URLSearchParams({...filters,limit:200,offset}));items.push(...result.items);offset+=result.items.length;if(offset>=result.total||!result.items.length)break;}while(true);
    const cell=value=>{let text=String(value??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
    const header=['Loan ID','Accession','Title','Student ID','Student','Class','Section','Issued','Due','Returned','Status','Overdue days','Renewals','Issued by','Returned by'];
    const body=items.map(r=>[r.id,r.accession,r.title,r.stud_id,r.Stud_Name,r.Course,r.Section,r.issued_on,r.due_on,r.returned_on,r.status,r.overdue_days,r.renewals,r.issued_by,r.returned_by]);
    const blob=new Blob(['\uFEFF'+[header,...body].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`library-loans-${getTodayIsoDate()}.csv`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);showToast(`Exported ${items.length} loans`);
}

document.addEventListener('DOMContentLoaded',()=>run(async()=>{
    mountLibraryPresentation({
        searchCatalog(query){$('catalog-search').elements.q.value=query;if($('catalog-search').elements.category)$('catalog-search').elements.category.value='';state.catalog='titles';$('copy-status-field').hidden=true;document.querySelectorAll('[data-catalog]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.catalog==='titles')));if(location.hash==='#search')run(catalog);else location.hash='search';},
        selectMember(member){state.student=member;selection();if(location.hash==='#issue')run(route);else location.hash='issue';},
        openHistory(studentId){$('loan-search').elements.q.value=studentId;$('loan-search').elements.status.value='';if(location.hash==='#loans')run(loanList);else location.hash='loans';}
    });
    const user=await getSessionUserCached();state.isAdmin=user?.role==='admin';
    $('policy-save').hidden=!state.isAdmin;
    $('policy-access').textContent=state.isAdmin?'Administrators can update the borrowing policy.':'Only an administrator can update this policy.';
    [...$('policy-form').elements].forEach(el=>el.disabled=!state.isAdmin);
    document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
    $('receipt-print').addEventListener('click',()=>window.print());
    $('copy-add-rack').addEventListener('click',()=>run(()=>openCampusQuickAdd('rack',{onSaved:async(result)=>{await loadRackOptions();$('copy-form').elements.rack_id.value=String(result.id);await refreshLibrarySetup();}})));
    $('issue-add-title').addEventListener('click',()=>run(()=>quickLibraryMaster('title')));
    $('issue-add-copy').addEventListener('click',()=>run(()=>quickLibraryMaster('copy')));
    $('issue-title-select').addEventListener('change',()=>run(async()=>{state.copy=null;selection();await loadAvailableChoices();}));
    $('issue-copy-select').addEventListener('change',()=>{state.copy=state.rows.issueChoices?.find(row=>row.id===Number($('issue-copy-select').value)) || null;selection();});
    $('library-refresh').addEventListener('click',event=>run(async()=>{await policy();await refreshLibrarySetup();await route();showToast('Library refreshed');},event.currentTarget));
    window.addEventListener('hashchange',()=>run(route));
    $('view-overdue').addEventListener('click',()=>{$('loan-search').elements.status.value='overdue';});
    document.querySelectorAll('[data-catalog]').forEach(button=>button.addEventListener('click',()=>run(async()=>{
        state.catalog=button.dataset.catalog;$('copy-status-field').hidden=state.catalog!=='copies';
        document.querySelectorAll('[data-catalog]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));await catalog();
    })));
    bindForm('catalog-search',()=>catalog());bindForm('rack-search',()=>racks());bindForm('loan-search',()=>loanList());bindForm('student-search',()=>studentSearch());bindForm('issue-copy-search',()=>copySearch());
    for(const kind of ['title','rack','copy'])bindForm(kind+'-form',async fields=>{
        const id=fields.id;delete fields.id;
        if(kind==='copy'){fields.title_id=Number(fields.title_id);fields.rack_id=fields.rack_id?Number(fields.rack_id):null;}
        const endpoint='/library/'+({title:'titles',rack:'racks',copy:'copies'}[kind])+(id?'/'+id:'');
        await apiClient[id?'put':'post'](endpoint,fields);$(kind+'-dialog').close();await refreshLibrarySetup();await route();showToast('Saved successfully');
    });
    bindForm('issue-form',async fields=>{
        if(!state.student||!state.copy)throw new Error('Select a student and an available copy');
        const loan=await apiClient.post('/library/loans',{copy_id:state.copy.id,stud_id:state.student.Stud_ID,...fields,request_key:state.issueKey});
        await refreshBorrowerPreview(state);
        state.copy=null;selection();$('issue-copy-results').innerHTML='';$('issue-copy-pager').innerHTML='';
        await refreshLibrarySetup();await loadAvailableChoices();await receipt(loan.id);showToast('Book issued successfully');
    });
    bindForm('return-form',async fields=>{
        await apiClient.post(`/library/loans/${fields.id}/return`,{condition_name:fields.condition_name});$('return-dialog').close();await refreshLibrarySetup();await loanList();await refreshBorrowerPreview(state);showToast('Book returned');
    });
    bindForm('renew-form',async fields=>{
        await apiClient.post(`/library/loans/${fields.id}/renew`,{request_key:fields.request_key});$('renew-dialog').close();await loanList();showToast('Loan renewed');
    });
    bindForm('policy-form',async fields=>{
        await apiClient.put('/library/policy',Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,Number(value)])));await policy();showToast('Policy updated');
    });
    bindForm('report-form',exportLoans);
    document.addEventListener('click',event=>{
        const button=event.target.closest('[data-action],[data-page],[data-student],[data-select-copy]');if(!button)return;
        run(async()=>{
            if(button.dataset.page){await ({catalog,rack:racks,loan:loanList,student:studentSearch,'issue-copy':copySearch,audit:auditList}[button.dataset.page])(Number(button.dataset.offset));return;}
            if(button.dataset.student){state.student=state.rows.students.find(r=>r.Stud_ID===button.dataset.student);selection();$('student-results').querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b===button));return;}
            if(button.dataset.selectCopy){state.copy=state.rows.issueCopies.find(r=>r.id===Number(button.dataset.selectCopy));selection();$('issue-copy-results').querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b===button));return;}
            const id=Number(button.dataset.id),name=button.dataset.action;
            const row=(name.includes('rack')?state.rows.racks:name.includes('loan')?state.rows.loans:state.rows.catalog)?.find(r=>r.id===id);
            if(name==='new-title')openForm('title');
            if(name==='new-rack')openForm('rack');
            if(name==='edit-title')openForm('title',row);
            if(name==='edit-rack')openForm('rack',row);
            if(name==='add-copy'||name==='edit-copy'){
                await loadRackOptions();$('copy-title-label').textContent=row.title;
                openForm('copy',name==='add-copy'?{title_id:row.id}:row);
                // reset() selects the first rack; apply explicit unassigned default for new copies.
                if(name==='add-copy')$('copy-form').elements.rack_id.value='';
            }
            if(name.startsWith('delete-')){
                const kind=name.split('-')[1];const endpoint={title:'titles',rack:'racks',copy:'copies'}[kind];
                if(!confirm(kind==='copy'?'Archive this copy? Its lending history will be retained.':`Delete this ${kind}? Referenced records cannot be deleted.`))return;
                await apiClient.delete(`/library/${endpoint}/${id}`);await refreshLibrarySetup();await route();showToast(kind==='copy'?'Copy archived':'Record deleted');
            }
            if(name==='issue-copy'){state.copy=row;selection();location.hash='issue';}
            if(name==='return-loan'){$('return-details').textContent=`${row.title} · ${row.accession} — ${row.Stud_Name||row.stud_id}`;openForm('return',{id});}
            if(name==='renew-loan'){
                $('renew-details').textContent=`${row.title} · ${row.accession} — ${row.Stud_Name||row.stud_id}. Current due date: ${row.due_on}.`;
                openForm('renew',{id,request_key:crypto.randomUUID()});
            }
            if(name==='receipt')await receipt(id);
        },button);
    });
    await refreshLibrarySetup();await policy();await route();
}).finally(()=>{document.querySelector('main').inert=false;document.querySelector('main').removeAttribute('aria-busy');$('library-loading').hidden=true;}));
