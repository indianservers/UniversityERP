import {documentApi} from './common/drive-documents.js';
const status=document.getElementById('drive-settings-status');
const message=text=>status.textContent=text;
const formData=form=>Object.fromEntries(new FormData(form));
async function json(path,method,body){return documentApi(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
async function action(fn){try{await fn();}catch(error){message(error.message);}}
function row(host,text,remove){const article=document.createElement('article'),span=document.createElement('span');span.textContent=text;article.append(span);if(remove){const button=document.createElement('button');button.type='button';button.textContent='Revoke';button.onclick=()=>action(remove);article.append(button);}host.append(article);}
async function loadAccess(){const data=await documentApi('/access');for(const key of ['identities','assignments'])document.getElementById('drive-'+key).replaceChildren();
    data.identities.forEach(i=>row(document.getElementById('drive-identities'),`${i.username} — Student: ${i.student_id||'none'} · Staff: ${i.staff_id||'none'}`,async()=>{await json('/access/identity','PUT',{username:i.username,student_id:null,staff_id:null});await loadAccess();}));
    data.assignments.forEach(a=>row(document.getElementById('drive-assignments'),`${a.username}: ${a.academic_year} / ${a.course} / ${a.section} / ${a.subject}`,async()=>{await json('/access/assignment','DELETE',a);await loadAccess();}));
}
async function loadAudit(){const data=await documentApi('/audit');const host=document.getElementById('drive-audit');host.replaceChildren();data.data.forEach(a=>row(host,`${a.created_at} · ${a.actor} · ${a.action} · ${a.document_id||'Integration'}`));}
async function loadBackups(){const result=await documentApi('/backups');const host=document.getElementById('drive-backup-history');host.replaceChildren();for(const item of result.data){const article=document.createElement('article');const text=document.createElement('p');text.textContent=`${item.created_at} · ${item.status} · ${item.message}${item.status==='completed'?' · '+item.table_count+' tables / '+item.row_count+' rows · SHA-256: '+item.sha256:''}`;article.append(text);if(item.status==='completed'&&/^[A-Za-z0-9_-]+$/.test(item.drive_file_id)){const link=document.createElement('a');link.href='https://drive.google.com/file/d/'+encodeURIComponent(item.drive_file_id)+'/view';link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open backup in your Google Drive';article.append(link);}host.append(article);}document.getElementById('drive-backup-status').textContent=result.data.some(x=>['queued','running'].includes(x.status))?'Backup is running. Refresh to check progress.':'Only completed, checksum-verified uploads are shown as completed.';}
async function load(){const cfg=await documentApi('/settings');document.getElementById('drive-admin-settings').hidden=false;message(cfg.configured?'Server OAuth configuration is present.':'Administrator setup required: configure Google Cloud OAuth and the document-token encryption key on the server.');
    document.getElementById('drive-connection-summary').textContent=cfg.connected?`Connected to ${cfg.account_email}. ${cfg.root_id?'Storage folder selected.':'Create or select a storage folder.'}`:`Disconnected${cfg.account_email?' · Previously connected: '+cfg.account_email:''}`;
    document.getElementById('drive-connect').disabled=!cfg.configured;
    document.getElementById('drive-disconnect').disabled=!cfg.connected;
    document.getElementById('drive-check').disabled=!cfg.connected;
    document.getElementById('drive-backup-start').disabled=!cfg.connected;
    document.getElementById('drive-max-mb').value=cfg.max_mb;
    if(cfg.connected){const {data}=await documentApi('/folders');const select=document.getElementById('drive-folder');select.replaceChildren(new Option('Choose a folder',''));data.forEach(f=>select.add(new Option(f.name,f.id)));select.value=cfg.root_id;}
    await loadAccess();await loadAudit();await loadBackups();
}
document.getElementById('drive-connect').onclick=()=>action(async()=>{const data=await documentApi('/oauth/connect',{method:'POST'});location.assign(data.authorization_url);});
document.getElementById('drive-disconnect').onclick=()=>action(async()=>{if(!confirm('Disconnect Google Drive? Stored files will be preserved.'))return;await documentApi('/disconnect',{method:'POST'});await load();message('Disconnected. Drive files and ERP metadata are preserved.');});
document.getElementById('drive-check').onclick=()=>action(async()=>{const result=await documentApi('/settings/check',{method:'POST'});message('Google Drive connection verified. '+(result.root_ready?'Private storage folder is ready.':'Select a storage folder.'));});
document.getElementById('drive-folder-create').onsubmit=event=>{event.preventDefault();action(async()=>{await json('/folders','POST',formData(event.target));await load();message('Private folder created. Select it below and save.');});};
document.getElementById('drive-storage-form').onsubmit=event=>{event.preventDefault();action(async()=>{const data=formData(event.target);data.max_mb=Number(data.max_mb);await json('/settings','PUT',data);message('Storage settings saved.');});};
document.getElementById('drive-identity-form').onsubmit=event=>{event.preventDefault();action(async()=>{await json('/access/identity','PUT',formData(event.target));await loadAccess();message('Login-to-record binding saved.');});};
document.getElementById('drive-assignment-form').onsubmit=event=>{event.preventDefault();action(async()=>{await json('/access/assignment','POST',formData(event.target));await loadAccess();message('Teacher document assignment saved.');});};
document.getElementById('drive-audit-refresh').onclick=()=>action(loadAudit);
document.getElementById('drive-backup-refresh').onclick=()=>action(loadBackups);
document.getElementById('drive-backup-start').onclick=()=>action(async()=>{if(!confirm('Back up this school database to its connected Google Drive account?'))return;const button=document.getElementById('drive-backup-start');button.disabled=true;try{await documentApi('/backups',{method:'POST'});await loadBackups();message('School backup requested. You can leave this page and check its status later.');}finally{button.disabled=false;}});
action(load);
