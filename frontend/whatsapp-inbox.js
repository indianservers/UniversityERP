// The inbox uses its own composer so campaign recipient selection cannot change a reply destination.
export function initWhatsAppInbox({apiClient, apiBase, showToast, onStudent}) {
    const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    const state = {rows:[], active:null, messages:[], drafts:new Map(), readMarkers:new Map(), replyTo:null, attachment:null, sending:false, filterStudent:'', query:'', unread:false, request:0, hasMore:false, readTo:0, ready:false};
    const pane=document.createElement('section');pane.className='wa-live-inbox';pane.hidden=true;
    pane.innerHTML=`<aside class="wi-sidebar"><header><div><h2>Parent inbox</h2><p id="wi-total">No unread replies</p></div><button id="wi-close" type="button" aria-label="Back to student workspace">←</button></header><label class="wi-search">Search conversations<input id="wi-search" type="search" placeholder="Parent, student, phone or message"></label><div class="wi-toolbar"><button id="wi-all" class="active" type="button">All</button><button id="wi-unread" type="button">Unread</button><button id="wi-refresh" type="button" aria-label="Refresh inbox">↻</button></div><p id="wi-scope" hidden></p><p id="wi-connection" class="wi-notice">Checking incoming connection…</p><button id="wi-sample" type="button" hidden>Load local sample conversation</button><div id="wi-list" role="group" aria-label="Parent conversations"></div></aside><section class="wi-thread"><header id="wi-header"><div class="wi-avatar">WA</div><div><h2>Select a conversation</h2><p>Parent replies and staff messages appear together here.</p></div></header><div id="wi-students"></div><p id="wi-window" class="wi-notice" hidden></p><button id="wi-older" type="button" hidden>Load earlier messages</button><div id="wi-messages" role="log" aria-label="Conversation history"></div><div id="wi-compose"><div id="wi-quote" hidden></div><div id="wi-file-preview" hidden></div><div class="wi-composer"><label class="wi-attach" title="Attach PDF or image">＋<input id="wi-file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden></label><textarea id="wi-message" rows="2" aria-label="Reply to parent" placeholder="Select a conversation first" disabled></textarea><button id="wi-send" type="button" disabled>Send reply</button></div><p id="wi-status" role="status">Replies always go to the selected parent number.</p></div></section>`;
    document.body.append(pane);
    const el=id=>pane.querySelector('#'+id);
    const toggle=document.createElement('button');toggle.type='button';toggle.className='wa-inbox-toggle';toggle.innerHTML='Inbox <span class="wi-unread-badge" hidden>0</span>';
    document.querySelector('.wa-mode-switch').append(toggle);
    const studentButton=document.createElement('button');studentButton.type='button';studentButton.className='wi-student-inbox-link';studentButton.hidden=true;
    document.querySelector('.thread-top').append(studentButton);
    let selectedStudent='', studentRequest=0, timer;
    const date=value=>new Date(String(value).endsWith('Z')?value:String(value)+'Z').toLocaleString();
    const status=text=>{el('wi-status').textContent=text;};
    const saveDraft=()=>{if(state.active)state.drafts.set(state.active.id,{message:el('wi-message').value,attachment:state.attachment,replyTo:state.replyTo,requestId:state.requestId});};
    function close(){saveDraft();pane.hidden=true;document.body.classList.remove('wa-inbox-active');}
    async function open(studentId=''){
        state.filterStudent=studentId;pane.hidden=false;document.body.classList.add('wa-inbox-active');
        el('wi-scope').hidden=!studentId;el('wi-scope').innerHTML=studentId?'Showing student '+esc(studentId)+' <button type="button" id="wi-clear-scope">Show all parents</button>':'';
        el('wi-clear-scope')?.addEventListener('click',()=>open(''));
        await refresh();
    }
    function renderList(){
        el('wi-list').innerHTML=state.rows.length?state.rows.map(row=>`<button type="button" class="wi-contact ${state.active?.id===row.id?'active':''}" data-conversation="${row.id}"><span class="wi-avatar">${esc((row.display_name || row.phone).slice(0,2).toUpperCase())}</span><span class="wi-contact-copy"><strong>${esc(row.display_name || '+'+row.phone)}</strong><span>${row.students.length?esc(row.students.map(student=>student.name).join(', ')):'Unlinked parent · +'+esc(row.phone)}</span><small>${esc(row.last_body || 'Attachment')}</small></span>${row.unread_count?`<span class="wi-unread-badge">${row.unread_count}</span>`:''}${row.is_local_test?'<small class="wi-local-label">LOCAL</small>':''}</button>`).join(''):'<div class="wi-empty"><strong>No matching conversations</strong><p>Incoming replies will appear here. Adjust your search or unread filter.</p></div>';
        el('wi-list').querySelectorAll('[data-conversation]').forEach(button=>button.onclick=()=>selectConversation(Number(button.dataset.conversation)).catch(error=>status(error.message)));
    }
    async function refresh(){
        const request=++state.request;
        try {
            const result=await apiClient.get('/whatsapp-inbox/conversations?'+new URLSearchParams({q:state.query,unread_only:state.unread,stud_id:state.filterStudent,limit:100}));
            if(request!==state.request)return;
            state.rows=result.conversations;state.ready=true;
            toggle.querySelector('span').textContent=result.total_unread;toggle.querySelector('span').hidden=!result.total_unread;
            el('wi-total').textContent=`${result.total_unread} unread ${result.total_unread===1?'reply':'replies'} · newest 100 conversations`;
            el('wi-connection').textContent=result.live_incoming_configured?'Incoming webhook configured. Delivery still depends on the public server connection.':'Live incoming replies are not connected on this local server.';
            el('wi-sample').hidden=!result.local_test_mode;
            renderList();
            if(selectedStudent)showStudent({stud_id:selectedStudent},true);
        }catch(error){el('wi-connection').textContent=error.message || 'Inbox unavailable. Apply the inbox database migration.';}
    }
    async function selectConversation(id){
        saveDraft();
        const row=state.rows.find(item=>item.id===id);if(!row)return;
        state.active=row;state.messages=[];state.requestId=null;
        const draft=state.drafts.get(id) || {};
        el('wi-message').value=draft.message || '';state.attachment=draft.attachment || null;state.replyTo=draft.replyTo || null;state.requestId=draft.requestId;
        renderComposerExtras();renderList();
        el('wi-header').innerHTML=`<div class="wi-avatar">${esc((row.display_name || 'WA').slice(0,2).toUpperCase())}</div><div><h2>${esc(row.display_name || 'Parent conversation')}</h2><p>+${esc(row.phone)}${row.is_local_test?' · LOCAL SAMPLE':''}</p></div><button type="button" id="wi-link-student">Link student</button>`;
        el('wi-link-student').onclick=linkStudentDialog;
        el('wi-students').innerHTML=row.students.length?row.students.map(student=>`<span class="wi-student-chip"><button type="button" data-open-student="${esc(student.stud_id)}">${esc(student.name)} · ${esc(student.course)} / ${esc(student.section)}</button><button type="button" data-unlink-student="${esc(student.stud_id)}" aria-label="Unlink ${esc(student.name)}">×</button></span>`).join(''):'<span>Unlinked number. Link a student to show this conversation beside their history.</span>';
        el('wi-students').querySelectorAll('[data-open-student]').forEach(button=>button.onclick=()=>{const student=row.students.find(item=>item.stud_id===button.dataset.openStudent);close();onStudent?.(student);});
        el('wi-students').querySelectorAll('[data-unlink-student]').forEach(button=>button.onclick=async()=>{try{await apiClient.delete(`/whatsapp-inbox/conversations/${row.id}/students/${encodeURIComponent(button.dataset.unlinkStudent)}`);await refresh();await selectConversation(row.id);}catch(error){status(error.message);}});
        status(row.is_local_test?'Local sample: replies are stored in this app and are never sent to WhatsApp.':'Enter sends your reply; Shift+Enter starts a new line.');
        await refreshMessages(false,true);
    }
    async function refreshMessages(older=false,scroll=false){
        const active=state.active;if(!active)return;
        const firstLoad=!state.messages.length;
        const box=el('wi-messages'),wasAtBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;
        const before=older?state.messages[0]?.id:0;
        const result=await apiClient.get(`/whatsapp-inbox/conversations/${active.id}/messages?limit=50${before?'&before_id='+before:''}`);
        if(state.active?.id!==active.id)return;
        const oldHeight=el('wi-messages').scrollHeight;
        state.messages=[...new Map([...state.messages,...result.messages].map(message=>[message.id,message])).values()].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)) || a.id-b.id);
        if(older || firstLoad)state.hasMore=result.has_more;state.readTo=Math.max(state.readTo,result.read_up_to_id);
        state.active={...active,...result.conversation};
        renderMessages();el('wi-older').hidden=!state.hasMore;
        const local=Boolean(result.conversation.is_local_test);
        const last=result.conversation.last_inbound_at;
        const windowOpen=last && Date.now()-new Date(String(last)+'Z').getTime()<24*60*60*1000;
        el('wi-message').disabled=false;el('wi-message').placeholder='Reply to +'+active.phone;
        el('wi-send').textContent=local?'Save local reply':'Send reply';state.canReply=local || windowOpen;el('wi-send').disabled=state.sending || !state.canReply;
        el('wi-window').hidden=false;el('wi-window').textContent=local?'LOCAL TEST · Nothing in this conversation is sent to WhatsApp.':windowOpen?'Reply window open · Text, PDF and image replies are available.':'Reply window closed · Use an approved template from the student workspace.';
        if(older)el('wi-messages').scrollTop=el('wi-messages').scrollHeight-oldHeight;
        else if(scroll)el('wi-messages').scrollTop=el('wi-messages').scrollHeight;
        if(!pane.hidden && document.visibilityState==='visible' && (scroll || older || wasAtBottom) && result.read_up_to_id>(state.readMarkers.get(active.id)||0)){
            await apiClient.post(`/whatsapp-inbox/conversations/${active.id}/read`,{through_id:result.read_up_to_id});
            state.readMarkers.set(active.id,result.read_up_to_id);
            await refresh();
        }
    }
    function renderMessages(){
        el('wi-messages').innerHTML=state.messages.length?state.messages.map(message=>`<article class="wi-bubble ${message.direction==='outbound'?'outgoing':'incoming'}"><header>${message.direction==='outbound'?esc(message.actor_username || 'School'):'Parent'}${message.reply_to_id?' · reply':''}</header>${message.reply_to_id?`<blockquote>${esc((state.messages.find(row=>row.provider_message_id===message.reply_to_id)?.body || 'Earlier message').slice(0,140))}</blockquote>`:''}<p>${esc(message.body)}</p>${message.has_attachment?`<button type="button" class="wi-media" data-media="${message.id}">📎 ${esc(message.media_filename || message.message_type+' attachment')} · ${esc(message.media_mime)}</button>`:''}<footer><time>${esc(date(message.created_at))}</time><span>${esc(message.status==='local_only'?'Saved locally · not sent':message.status)}</span>${message.provider_message_id?`<button type="button" data-quote="${message.id}">Reply</button>`:''}</footer>${message.error_message?`<small class="wi-error">${esc(message.error_message)}</small>`:''}</article>`).join(''):'<div class="wi-empty">No messages in this conversation.</div>';
        el('wi-messages').querySelectorAll('[data-media]').forEach(button=>button.onclick=()=>downloadAttachment(Number(button.dataset.media),button));
        el('wi-messages').querySelectorAll('[data-quote]').forEach(button=>button.onclick=()=>{state.replyTo=state.messages.find(message=>message.id===Number(button.dataset.quote));renderComposerExtras();el('wi-message').focus();});
    }
    function renderComposerExtras(){
        el('wi-quote').hidden=!state.replyTo;el('wi-quote').innerHTML=state.replyTo?`Replying to: ${esc(state.replyTo.body.slice(0,120))} <button type="button" id="wi-remove-quote" aria-label="Cancel quoted reply">×</button>`:'';
        el('wi-remove-quote')?.addEventListener('click',()=>{state.replyTo=null;renderComposerExtras();});
        el('wi-file-preview').hidden=!state.attachment;el('wi-file-preview').innerHTML=state.attachment?`${esc(state.attachment.title)} <button type="button" id="wi-remove-file">Remove attachment</button>`:'';
        el('wi-remove-file')?.addEventListener('click',()=>{state.attachment=null;renderComposerExtras();});
    }
    async function send(){
        if(!state.active || state.sending)return;
        const active=state.active,message=el('wi-message').value.trim();
        if(!message && !state.attachment){status('Write a reply or attach a file first.');return;}
        if(state.attachment && message.length>1024){status('Attachment captions must be at most 1024 characters.');return;}
        if(message.length>4096){status('Replies must be at most 4096 characters.');return;}
        state.sending=true;el('wi-send').disabled=true;state.requestId ||= crypto.randomUUID();saveDraft();
        status(active.is_local_test?'Saving local reply…':'Sending reply to +'+active.phone+'…');
        try {
            const result=await apiClient.post(`/whatsapp-inbox/conversations/${active.id}/reply`,{message,attachment:state.attachment,client_request_id:state.requestId,reply_to_id:state.replyTo?.provider_message_id || '',local_only:Boolean(active.is_local_test)});
            if(['accepted','local_only'].includes(result.status)){
                state.drafts.delete(active.id);
                if(state.active?.id===active.id){el('wi-message').value='';state.attachment=null;state.replyTo=null;state.requestId=null;renderComposerExtras();}
                status(result.status==='local_only'?'Reply saved locally. Not sent to WhatsApp.':'Reply accepted by WhatsApp. Delivery/read status will update from webhooks.');
            }else {status(result.error_message || 'Delivery is uncertain. Check history before trying again.');if(result.status==='failed')state.requestId=null;}
            await refreshMessages(false,true);await refresh();
        }catch(error){status(error.message || 'Connection lost. Check history before retrying.');}
        finally{state.sending=false;el('wi-send').disabled=!state.canReply;}
    }
    async function downloadAttachment(id,button){
        button.disabled=true;const original=button.textContent;button.textContent='Downloading…';
        try {
            const response=await fetch(apiBase.replace(/\/$/,'')+`/whatsapp-inbox/messages/${id}/attachment`,{credentials:'include'});
            if(!response.ok){const error=await response.json().catch(()=>({}));throw new Error(error.detail || 'Attachment download failed');}
            const blob=await response.blob(),url=URL.createObjectURL(blob);
            const message=state.messages.find(item=>item.id===id);
            const link=document.createElement('a');link.href=url;link.download=message?.media_filename || 'attachment';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
            status('Attachment downloaded.');
        }catch(error){status(error.message);}
        finally{button.disabled=false;button.textContent=original;}
    }
    async function linkStudentDialog(){
        const dialog=document.createElement('dialog');dialog.className='wi-link-dialog';dialog.innerHTML='<h2>Link this parent to a student</h2><p>The number and conversation stay unchanged. Shared family numbers can link to several children.</p><label>Find student<input type="search" id="wi-student-search" placeholder="Name or admission ID"></label><select id="wi-student-options" size="6" aria-label="Choose student to link"></select><div><button type="button" id="wi-cancel-link">Cancel</button><button type="button" id="wi-save-link">Link selected student</button></div><p id="wi-link-status" role="status"></p>';
        document.body.append(dialog);dialog.showModal();let lookup=0;
        const load=async()=>{const request=++lookup;try{const result=await apiClient.get('/whatsapp-inbox/students?q='+encodeURIComponent(dialog.querySelector('input').value));if(request!==lookup)return;dialog.querySelector('select').innerHTML=result.students.map(student=>`<option value="${esc(student.stud_id)}">${esc(student.name)} · ${esc(student.stud_id)} · ${esc(student.course)} / ${esc(student.section)}</option>`).join('');}catch(error){dialog.querySelector('#wi-link-status').textContent=error.message;}};
        dialog.querySelector('input').oninput=()=>{clearTimeout(timer);timer=setTimeout(load,250);};dialog.querySelector('#wi-cancel-link').onclick=()=>{dialog.close();dialog.remove();};
        dialog.querySelector('#wi-save-link').onclick=async()=>{const id=dialog.querySelector('select').value;if(!id)return;try{await apiClient.post(`/whatsapp-inbox/conversations/${state.active.id}/students`,{stud_ids:[id]});dialog.close();dialog.remove();await refresh();await selectConversation(state.active.id);}catch(error){dialog.querySelector('#wi-link-status').textContent=error.message;}};
        await load();
    }
    toggle.onclick=()=>open().catch(error=>status(error.message));el('wi-close').onclick=close;
    el('wi-search').oninput=()=>{state.query=el('wi-search').value;clearTimeout(timer);timer=setTimeout(refresh,250);};
    el('wi-all').onclick=()=>{state.unread=false;el('wi-all').classList.add('active');el('wi-unread').classList.remove('active');refresh();};
    el('wi-unread').onclick=()=>{state.unread=true;el('wi-unread').classList.add('active');el('wi-all').classList.remove('active');refresh();};
    el('wi-refresh').onclick=async()=>{await refresh();await refreshMessages();};el('wi-older').onclick=()=>refreshMessages(true).catch(error=>status(error.message));el('wi-send').onclick=send;
    el('wi-message').oninput=()=>{state.requestId=null;saveDraft();};el('wi-message').onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!el('wi-send').disabled)send();}};
    el('wi-file').onchange=async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;if(!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024){status('Attach a PDF, PNG, JPEG or WebP file up to 5 MB.');return;}const reader=new FileReader();reader.onload=()=>{state.attachment={title:file.name,mime_type:file.type,data_url:reader.result};renderComposerExtras();saveDraft();};reader.onerror=()=>status('Unable to read the attachment.');reader.readAsDataURL(file);};
    el('wi-sample').onclick=async()=>{state.query='';el('wi-search').value='';state.unread=false;try{await apiClient.post('/whatsapp-inbox/local-test'+(selectedStudent?'?stud_id='+encodeURIComponent(selectedStudent):''),{});await refresh();const sample=state.rows.find(row=>row.is_local_test);if(sample)await selectConversation(sample.id);}catch(error){status(error.message);}};
    studentButton.onclick=()=>open(selectedStudent);
    async function showStudent(contact,force=false){
        const id=contact?.stud_id || contact?.assigned_students?.[0] || '';
        if(id===selectedStudent&&!force)return;selectedStudent=id;studentButton.hidden=!id;if(!id)return;
        const request=++studentRequest;
        try{const result=await apiClient.get('/whatsapp-inbox/conversations?stud_id='+encodeURIComponent(id));if(request!==studentRequest)return;const unread=result.conversations.reduce((sum,row)=>sum+Number(row.unread_count),0);studentButton.textContent=`Parent conversations${unread?' · '+unread+' unread':''}`;}catch{studentButton.textContent='Parent conversations';}
    }
    const poll=setInterval(async()=>{if(document.visibilityState!=='visible')return;await refresh();if(!pane.hidden&&state.active){try{const box=el('wi-messages'),nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;await refreshMessages(false,nearBottom);}catch(error){status(error.message);}}},7000);
    window.addEventListener('pagehide',()=>clearInterval(poll),{once:true});
    refresh();
    return {open,close,showStudent};
}
