import {apiClient,getSessionUserCached,clearSessionCache,clearOfflineSyncCache} from './common.js';

async function mount(){
    if((await getSessionUserCached())?.role!=='admin')return;
    const admin=/Administration\.html$/i.test(location.pathname);
    let data;
    try{data=await apiClient.get('/sample-data',{fresh:true});}catch{return;}
    if(!data.eligible)return;
    if(!admin&&data.state!=='offered')return;
    const host=document.createElement('section');host.className='sample-data-panel';
    host.innerHTML=`<style>.sample-data-panel{margin:20px auto;padding:24px;max-width:1200px;border:1px solid #c4b5fd;border-radius:16px;background:#faf8ff;color:#25203c}.sample-data-panel h2{font-size:21px;margin:0 0 8px}.sample-data-panel p{margin:10px 0}.sample-data-counts{display:flex;gap:8px;flex-wrap:wrap}.sample-data-counts span{padding:5px 9px;border-radius:8px;background:#ede9fe}.sample-data-panel form{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-top:16px}.sample-data-panel label{display:grid;gap:5px}.sample-data-panel input{padding:10px;border:1px solid #aaa;border-radius:8px}.sample-data-panel button{padding:10px 15px;border:0;border-radius:8px;cursor:pointer}.sample-data-panel button[type=submit]{background:#6d28d9;color:white}.sample-data-panel [role=status]{white-space:pre-wrap}</style><h2>Import sample data?</h2><p data-sample-description></p><div class="sample-data-counts"></div><p>Fictional records are marked SAMPLE. They use the normal module pages and one shared student identity. Nothing is sent to parents, staff or external services.</p><form><label><span data-confirm-label></span><input aria-label="Sample data confirmation" autocomplete="off" required></label><button type="submit"></button><button type="button" data-sample-skip>Skip — start empty</button></form><p role="status"></p>`;
    const anchor=document.getElementById('setupGuide');
    if(anchor)anchor.after(host);else(document.querySelector('main')||document.body).prepend(host);
    const form=host.querySelector('form'),status=host.querySelector('[role=status]');
    const review=document.createElement('button');review.type='button';review.textContent='Review removal';form.append(review);
    review.addEventListener('click',async()=>{
        review.disabled=true;
        try{const preview=await apiClient.get('/sample-data/removal-preview',{fresh:true});status.textContent=`Removal will include ${preview.records} records, including ${preview.related_records} related activity records. Real records and shared settings are retained.`;}
        catch(error){status.textContent=error.message;}finally{review.disabled=false;}
    });
    function render(){
        const active=data.state==='imported',removed=data.state==='removed';
        review.hidden=!active;
        host.querySelector('h2').textContent=active?'Sample data is installed':removed?'Sample data removed':'Import sample data?';
        host.querySelector('[data-sample-description]').textContent=active?`${data.records} tracked sample records are installed. Removal also includes notes, loans and other activity linked only to these samples. Links involving real records stop removal for review.`:`Optional: explore ${data.preview_records} records across your approved modules. Import happens only when you request it. You can remove the samples here later.`;
        if(removed)host.querySelector('[data-sample-description]').textContent=`No sample records remain in the module pages. ${data.recoverable_records||0} removed records are archived here for restore; they are excluded from live lists and reports.`;
        const counts=host.querySelector('.sample-data-counts');counts.replaceChildren();
        for(const [module,count] of Object.entries(data.counts)){const badge=document.createElement('span');badge.textContent=`${module}: ${count}`;counts.append(badge);}
        host.querySelector('[data-confirm-label]').textContent=active?'Type REMOVE SAMPLE DATA to remove the sample batch':removed?'Type RESTORE SAMPLE DATA to restore the sample batch':'Type IMPORT to import sample data';
        form.querySelector('[type=submit]').textContent=active?'Remove sample data':removed?'Restore sample data':'Import sample data';
        form.querySelector('input').placeholder=active?'REMOVE SAMPLE DATA':removed?'RESTORE SAMPLE DATA':'IMPORT';
        host.querySelector('[data-sample-skip]').hidden=active||removed||data.state==='dismissed';form.querySelector('input').value='';
    }
    form.addEventListener('submit',async event=>{
        event.preventDefault();const button=form.querySelector('[type=submit]');if(button.disabled)return;
        const active=data.state==='imported',removed=data.state==='removed',expected=active?'REMOVE SAMPLE DATA':removed?'RESTORE SAMPLE DATA':'IMPORT';
        if(form.querySelector('input').value.trim()!==expected){status.textContent=`Please type ${expected} to confirm.`;return;}
        button.disabled=true;status.textContent=active?'Removing sample records…':'Importing sample records…';
        try{const result=await apiClient.post('/sample-data/'+(active?'remove':removed?'restore':'import'),{confirmation:expected});clearSessionCache();await clearOfflineSyncCache();try{localStorage.setItem('erp-sample-data-cache-change',String(Date.now()));}catch{}data=await apiClient.get('/sample-data',{fresh:true});render();status.textContent=result.message;window.dispatchEvent(new Event('erp-setup-changed'));window.dispatchEvent(new Event('erp-sample-data-changed'));}
        catch(error){status.textContent=error.message||'Unable to update sample data. Please retry.';}finally{button.disabled=false;}
    });
    host.querySelector('[data-sample-skip]').addEventListener('click',async()=>{
        try{await apiClient.post('/sample-data/dismiss',{});if(!admin)host.remove();else{data.state='dismissed';render();status.textContent='Skipped. No sample records were imported.';}}catch(error){status.textContent=error.message;}
    });render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
