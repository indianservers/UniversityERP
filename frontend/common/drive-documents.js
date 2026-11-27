import { API_BASE, apiFetch } from './common.js';

const labels = {admission:'Admission documents',certificate:'Certificates',student_other:'Other student documents',report_card:'Report cards',employment:'Employment documents',qualification:'Qualifications',staff_other:'Other staff documents',fee_receipt:'Fee receipts',learning_material:'Learning materials',circular:'Circulars'};
const parent = location.pathname.toLowerCase().includes('/parent/');
const headers = {'X-ERP-Documents':'1', ...(parent ? {'X-ERP-Audience':'parent'} : {})};
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const documentHeaders = headers;

export async function documentApi(path, options={}) {
    const response = await apiFetch('/drive-documents'+path,{...options,cache:'no-store',headers:{...headers,...options.headers}});
    const payload = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(typeof payload.detail==='string' ? payload.detail : 'Document request failed.');
    return payload;
}

export function documentStyle() {
    if (document.querySelector('link[data-drive-documents]')) return;
    const link=document.createElement('link'); link.rel='stylesheet'; link.href=new URL('./drive-documents.css',import.meta.url).href; link.dataset.driveDocuments='1'; document.head.append(link);
}

async function retryKey(file, metadata, suffix='') {
    const content = new Uint8Array(await file.arrayBuffer());
    const digest=await crypto.subtle.digest('SHA-256',content);
    const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
    const key='erp-document-retry:'+hash+':'+JSON.stringify(metadata)+suffix;
    let id;
    try { id=sessionStorage.getItem(key); } catch { /* Private-mode storage may be unavailable. */ }
    if (!id) {id=crypto.randomUUID();try {sessionStorage.setItem(key,id);} catch { /* The current request still has its key. */ }}
    return id;
}

export async function uploadDocument(file, metadata, {progress=()=>{}, replacement=null, onRequest=()=>{}}={}) {
    const key=await retryKey(file,metadata,replacement ? ':'+replacement.id+':'+replacement.current_version : '');
    return new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();
        let polling;
        const stop=()=>{if(polling)clearInterval(polling);};
        xhr.open('POST',`${API_BASE}/drive-documents/documents${replacement ? '/'+encodeURIComponent(replacement.id)+'/replace' : ''}`);
        xhr.withCredentials=true;
        Object.entries({...headers,'Idempotency-Key':key}).forEach(([k,v])=>xhr.setRequestHeader(k,v));
        xhr.upload.onprogress=event=>progress(event.lengthComputable ? Math.round(event.loaded/event.total*100) : 0,'Sending to server');
        xhr.upload.onload=()=>{progress(0,'Saving privately to Google Drive…');polling=setInterval(async()=>{try{const state=await documentApi('/operations/'+encodeURIComponent(key));if(state.size_bytes){const percent=Math.round(state.uploaded_bytes/state.size_bytes*100);progress(percent,`Saving privately to Drive: ${percent}%`);}}catch{/* The upload response reports any failure. */}},1500);};
        xhr.onerror=()=>{stop();reject(new Error('Upload interrupted. Retry the same file; completed chunks will be reused.'));};
        xhr.onabort=()=>{stop();reject(new Error('Upload interrupted. Retry the same file and metadata. It may already be finishing on the server.'));};
        xhr.onload=()=>{stop();let data={};try{data=JSON.parse(xhr.responseText);}catch{/* sanitized fallback */}
            if(xhr.status>=200&&xhr.status<300)resolve(data);else reject(new Error(typeof data.detail==='string'?data.detail:'Upload failed. Retry the same file.'));};
        const form=new FormData();form.append('file',file);
        if(replacement)form.append('expected_version',replacement.current_version);else form.append('metadata',JSON.stringify(metadata));
        onRequest(xhr);xhr.send(form);
    });
}

let generatedQueue=Promise.resolve();
export function saveGeneratedPdf(blob, filename, metadata) {
    const task=generatedQueue.then(()=>saveGeneratedPdfNow(blob,filename,metadata));
    generatedQueue=task.catch(()=>{});
    return task;
}

async function saveGeneratedPdfNow(blob, filename, metadata) {
    // Existing local export remains independent; Drive failures never undo a saved local PDF.
    const file=new File([blob],filename,{type:'application/pdf'});
    const send=async()=>{const capability=await documentApi('/capabilities');if(!capability.enabled)return {skipped:true};return uploadDocument(file,metadata);};
    try{return await send();}catch(error){
        documentStyle();
        const notice=document.createElement('aside');notice.className='drive-doc-alert';notice.setAttribute('role','alert');
        const text=document.createElement('span');text.textContent='Local PDF is available. Drive copy failed: '+error.message;
        const retry=document.createElement('button');retry.type='button';retry.textContent='Retry Drive copy';
        retry.onclick=async()=>{retry.disabled=true;try{await send();notice.remove();}catch(e){text.textContent='Drive copy failed: '+e.message;retry.disabled=false;}};
        const close=document.createElement('button');close.type='button';close.textContent='Dismiss';close.onclick=()=>notice.remove();
        notice.append(text,retry,close);document.body.append(notice);
        return {error:true};
    }
}

export function attachDocuments({host=null,context=()=>({}),categories=null,title='Google Drive documents',readOnly=false,requireRecord=true,filterYear=false}={}) {
    documentStyle();
    host=typeof host==='string'?document.querySelector(host):host;
    host=host||document.querySelector('main,.page,.container')||document.body;
    const panel=document.createElement('section');panel.className='drive-doc-panel';
    panel.innerHTML=`<header><div><h2>${escape(title)}</h2><p>Private files, protected by your school’s document permissions.</p></div><button type="button" data-refresh>Refresh</button></header><p class="drive-doc-message" role="status">Checking document storage…</p><form class="drive-doc-upload" hidden><label>Document category<select name="category"></select></label><label>File<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx" required></label><details class="drive-doc-context"><summary>Storage context (if not supplied by this screen)</summary><label>Academic year<input name="academic_year" placeholder="2026-2027"></label><label>Class / course<input name="course"></label><label>Section<input name="section"></label><label>Subject<input name="subject"></label><label>Circular category<input name="circular_category" placeholder="General"></label><label>Additional restriction<select name="classification"><option value="">Category default</option><option value="medical">Medical (administrator only)</option></select></label></details><button type="submit">Upload to Drive</button><button type="button" data-cancel hidden>Cancel upload</button><progress max="100" value="0" hidden aria-label="Upload to server progress"></progress></form><div class="drive-doc-list"></div><button type="button" data-more hidden>Load more</button>`;
    host.append(panel);
    const message=panel.querySelector('.drive-doc-message'),form=panel.querySelector('form'),list=panel.querySelector('.drive-doc-list');
    let capability,request,filterKey='',cursor=null;
    const select=form.elements.category;
    const current=()=>{const value={...context(),category:select.value};for(const key of ['academic_year','course','section','subject','circular_category','classification'])if(!value[key]&&form.elements[key]?.value)value[key]=form.elements[key].value;return value;};
    const setMessage=text=>{message.textContent=text;};
    function filters(){const value=context();const params=new URLSearchParams();for(const key of ['record_type','record_id','category','academic_year'])if(value[key]&&(key!=='academic_year'||filterYear))params.set(key,value[key]);return params;}
    async function refresh(more=false) {
        try{
            if(!capability){capability=await documentApi('/capabilities');
                form.hidden=readOnly||['student','parent'].includes(capability.role)||!capability.enabled;
            }
            const ctx=context();
            const typeCategories={student:['admission','certificate','student_other','report_card','fee_receipt'],staff:['employment','qualification','staff_other'],class:['learning_material'],school:['circular']};
            const choices=categories||typeCategories[ctx.record_type]||capability.categories;
            const privateStaffOnly=choices.length>0&&choices.every(key=>['employment','qualification','staff_other'].includes(key));
            form.hidden=readOnly||['student','parent'].includes(capability.role)||!capability.enabled||(privateStaffOnly&&capability.role!=='admin');
            const previous=select.value;
            select.innerHTML=choices.map(key=>`<option value="${escape(key)}">${escape(labels[key]||key)}</option>`).join('');
            if(choices.includes(previous))select.value=previous;
            if(requireRecord&&['student','staff','admission'].includes(ctx.record_type)&&!ctx.record_id){list.replaceChildren();setMessage('Select or save a record first, then refresh to view its documents.');return;}
            const params=filters();if(more&&cursor)params.set('before',cursor);
            const result=await documentApi('/documents?'+params);
            if(!more)list.replaceChildren();
            result.data.forEach(row=>renderRow(row));cursor=result.next_cursor;
            panel.querySelector('[data-more]').hidden=!cursor;
            setMessage(capability.enabled ? `PDF, images and office documents. Maximum ${Math.floor(capability.max_bytes/1048576)} MB. New uploads are drafts until an administrator publishes them.` : 'Drive storage is disconnected. Existing local documents are unchanged. An administrator can connect it in Drive settings.');
            if(!list.children.length)list.textContent='No documents available for this record and your permissions.';
        }catch(error){setMessage(error.message);}
    }
    function action(label,fn){const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=async()=>{button.disabled=true;try{await fn();}catch(e){setMessage(e.message);}finally{button.disabled=false;}};return button;}
    function renderRow(row){
        const item=document.createElement('article');item.className='drive-doc-row';
        const description=document.createElement('div');description.innerHTML=`<strong>${escape(row.filename)}</strong><small>${escape(labels[row.category]||row.category)} · Record ${escape(row.record_id)}${row.academic_year?' · '+escape(row.academic_year):''} · v${row.version} · ${escape(row.state)} · ${Math.ceil(row.size_bytes/1024)} KB${row.status==='pending'?' · Upload pending — retry the original file':''}</small>`;
        const actions=document.createElement('div');actions.className='drive-doc-actions';
        if(row.state==='deleting'&&capability.role==='admin'){
            description.querySelector('small').textContent+=' · Drive cleanup is pending.';
            actions.append(action('Retry deletion cleanup',async()=>{if(!confirm('Retry moving this deleted document’s versions to Drive Trash?'))return;await documentApi('/documents/'+row.id+'/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation:'DELETE',expected_version:row.current_version})});await refresh();}));
            item.append(description,actions);list.append(item);return;
        }
        const url=`${API_BASE}/drive-documents/documents/${encodeURIComponent(row.id)}/content`;
        const suffix=parent?'&audience=parent':'';
        for(const [label,preview] of [['Preview',true],['Download',false]]){
            const a=document.createElement('a');a.textContent=label;a.href=url+'?preview='+preview+suffix;a.target='_blank';a.rel='noopener';actions.append(a);
        }
        if(!['parent','student'].includes(capability.role)){
            actions.append(action('Versions',async()=>{
                const data=await documentApi('/documents/'+row.id+'/versions');
                const history=document.createElement('div');history.className='drive-doc-history';
                data.data.forEach(v=>{const a=document.createElement('a');a.textContent=`Version ${v.version}: ${v.filename} (${v.uploaded_by})`;a.href=url+'?version='+v.version+suffix;a.target='_blank';a.rel='noopener';history.append(a);});item.append(history);
            }));
            if(!readOnly)actions.append(action('Replace',async()=>{
                const input=document.createElement('input');input.type='file';input.accept=form.elements.file.accept;
                input.onchange=async()=>{try{if(input.files[0]){setMessage('Replacing…');await uploadDocument(input.files[0],{}, {replacement:row});await refresh();}}catch(e){setMessage(e.message);}};input.click();
            }));
        }
        if(capability.role==='admin'){
            actions.append(action(row.state==='published'?'Unpublish':'Publish',async()=>{
                if(row.state==='published')await documentApi('/documents/'+row.id+'/draft',{method:'POST'});
                else {
                    let students=[];
                    if(row.record_type!=='student'){const entry=prompt('Student IDs to release this document to (comma separated):');if(entry===null)return;students=entry.split(',').map(s=>s.trim()).filter(Boolean);}
                    if(!confirm('Publish this version to its intended students and linked parents?'))return;
                    await documentApi('/documents/'+row.id+'/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({students,expected_version:row.current_version})});
                }await refresh();
            }));
            actions.append(action('Delete',async()=>{if(!confirm('Delete this document and all its versions from the ERP and move Drive copies to Google Trash?'))return;
                await documentApi('/documents/'+row.id+'/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation:'DELETE',expected_version:row.current_version})});await refresh();}));
            actions.append(action('Access',async()=>{const username=prompt('ERP staff username for explicit document access (blank cancels):');if(!username)return;const permissions=prompt('Permissions: read, replace. Leave blank to revoke access.','read');if(permissions===null)return;
                await documentApi('/documents/'+row.id+'/grants',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,permissions:permissions.split(',').map(s=>s.trim()).filter(Boolean)})});setMessage('Explicit access updated. Sensitive document restrictions still apply.');}));
        }
        item.append(description,actions);list.append(item);
    }
    form.onsubmit=async event=>{
        event.preventDefault();const file=form.elements.file.files[0];if(!file)return;
        if(file.size>capability.max_bytes){setMessage('This file exceeds the configured size limit.');return;}
        const data=current();
        if(!data.record_id&&!['learning_material','circular'].includes(data.category)){setMessage('Select or save a student/staff record first.');return;}
        const progress=form.querySelector('progress'),submit=form.querySelector('[type=submit]'),cancel=form.querySelector('[data-cancel]');
        submit.disabled=true;progress.hidden=false;cancel.hidden=false;
        try{await uploadDocument(file,data,{onRequest:xhr=>request=xhr,progress:(value,stage)=>{progress.value=value;setMessage(stage);}});form.elements.file.value='';await refresh();}
        catch(e){setMessage(e.message);}finally{submit.disabled=false;cancel.hidden=true;progress.hidden=true;request=null;}
    };
    panel.querySelector('[data-refresh]').onclick=()=>refresh();panel.querySelector('[data-more]').onclick=()=>refresh(true);
    panel.querySelector('[data-cancel]').onclick=()=>request?.abort();
    // Changing the owning screen's selection refreshes the context; there is no cached cross-record file list.
    document.addEventListener('change',event=>{if(panel.contains(event.target))return;const next=JSON.stringify(context());if(next!==filterKey){filterKey=next;list.replaceChildren();refresh();}});
    refresh();
    return {panel,refresh};
}

export async function renderPdfBlob(element) {
    const [{default:html2canvas},{jsPDF}]=await Promise.all([import('html2canvas'),import('jspdf')]);
    const canvas=await html2canvas(element,{scale:2,useCORS:true,backgroundColor:'#ffffff'});
    const pdf=new jsPDF({unit:'mm',format:'a4'}),width=190,height=canvas.height*width/canvas.width;
    const image=canvas.toDataURL('image/jpeg',0.94);
    let offset=0;
    do {if(offset)pdf.addPage();pdf.addImage(image,'JPEG',10,10-offset,width,height);offset+=277;}while(offset<height);
    return pdf.output('blob');
}
