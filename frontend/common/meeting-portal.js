import { apiClient, apiFetch } from './common.js';
import { escapeHtml as esc, isOverdue } from '../student-support-domain.js';

export function createMeetingPortal(root, audience) {
    let meetings = [], student = '', generation = 0;
    root.classList.add('meeting-portal');
    root.innerHTML = `<div class="mp-tools"><label>Search meetings<input type="search" data-mp-search placeholder="Title, student or teacher"></label><label>View<select data-mp-view><option value="all">All meetings</option><option value="active">Active</option><option value="archived">Archived history</option><option value="followups">My unfinished follow-ups</option><option value="unacknowledged">Notes to acknowledge</option></select></label><button type="button" data-mp-refresh>Refresh meetings</button></div><p data-mp-status role="status" aria-live="polite"></p><div data-mp-list></div>`;
    const list = root.querySelector('[data-mp-list]');
    const status = root.querySelector('[data-mp-status]');
    const own = r => r.my_response || {version:0};
    const acknowledged = r => own(r).acknowledged_revision === r.notes_revision;
    function notify(text,error=false) { status.textContent=text; status.classList.toggle('mp-error',error); }
    function actionHtml(r,a) {
        return `<article class="mp-action${isOverdue(a) ? ' mp-overdue' : ''}"><strong>${esc(a.text)}</strong><p>${esc(a.owner)} · Due ${esc(a.due_date)} · ${esc(a.status)}</p>${a.can_update ? `<form data-mp-followup="${a.index}"><label>Progress<select name="status">${['open','in_progress','awaiting_parent','completed'].map(s=>`<option value="${s}" ${s===a.status?'selected':''}>${s.replaceAll('_',' ')}</option>`).join('')}</select></label><label>Progress notes / outcome<textarea name="outcome" maxlength="4000">${esc(a.outcome||'')}</textarea></label><button>Save follow-up</button></form>` : `<p>${esc(a.outcome||'')}</p>`}</article>`;
    }
    function render() {
        const search=root.querySelector('[data-mp-search]').value.toLowerCase(),view=root.querySelector('[data-mp-view]').value;
        const visible=meetings.filter(r=>[r.title,r.student_name,r.teacher].join(' ').toLowerCase().includes(search)).filter(r=>view==='all'||(view==='active'?!r.read_only:view==='archived'?r.read_only:view==='unacknowledged'?!r.read_only&&!acknowledged(r):(r.actions||[]).some(a=>a.can_update&&!['completed','cancelled'].includes(a.status))));
        list.innerHTML=visible.map(r=>{
            const my=own(r), disabled=r.read_only?'disabled':'';
            const responses=(r.responses||[]).filter(p=>p.feedback||p.acknowledged_at||p.parent_response);
            return `<article class="mp-meeting" data-meeting-id="${Number(r.id)}"><h3>${esc(r.title)}</h3><p>${esc(r.student_name||r.stud_id)} · ${esc(r.teacher)} · ${esc(String(r.meeting_date).slice(0,10))} ${esc(r.start_time?.slice(0,5)||'')} · ${esc(r.status)}${r.read_only?' · Archived (read-only)':''}</p><p>${esc(r.location||r.mode||'')}</p>${[['Agenda',r.agenda],['Summary',r.parent_summary],['Strengths',r.strengths],['Concerns',r.concerns],['Next review',r.next_review]].filter(([,v])=>v).map(([label,value])=>`<h4>${label}</h4><p>${esc(value)}</p>`).join('')}<p data-mp-ack-status>${acknowledged(r)?'You acknowledged the current notes.':my.acknowledged_at?'Notes changed since your acknowledgement. Please review them again.':'You have not acknowledged these notes.'}</p><button type="button" data-mp-ack ${disabled||acknowledged(r)?'disabled':''}>Acknowledge current notes</button><h4>Shared feedback and acknowledgements</h4><div data-mp-responses>${responses.map(p=>`<div class="mp-response"><strong>${esc(p.audience)} · ${esc(p.username)}</strong><p>${esc(p.feedback||'')}${p.parent_rating?` · Rating ${Number(p.parent_rating)}/5`:''}${p.parent_response?` · ${esc(p.parent_response)}`:''}</p>${p.acknowledged_at?`<p>Acknowledged note revision ${Number(p.acknowledged_revision)} · ${esc(p.acknowledged_at)}</p>`:''}</div>`).join('')||'<p>No feedback submitted yet.</p>'}</div>${r.read_only?'':`<form data-mp-feedback><label>Your feedback (shared with ${audience==='parent'?'the meeting teacher':'the family'})<textarea name="feedback" maxlength="8000" required>${esc(my.feedback||'')}</textarea></label>${audience==='parent'?`<label>Meeting confirmation<select name="parent_response"><option value="no_response">No response</option><option value="confirmed" ${my.parent_response==='confirmed'?'selected':''}>Confirmed</option><option value="declined" ${my.parent_response==='declined'?'selected':''}>Declined</option></select></label><label>Satisfaction rating<select name="parent_rating"><option value="">Not rated</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${my.parent_rating===n?'selected':''}>${n}/5</option>`).join('')}</select></label>`:''}<div class="mp-buttons"><button>Save feedback</button>${my.feedback?'<button type="button" data-mp-delete-feedback>Delete my feedback</button>':''}</div></form>`}<h4>Agreed follow-ups</h4>${(r.actions||[]).map(a=>actionHtml(r,a)).join('')||'<p>No follow-ups assigned.</p>'}</article>`;
        }).join('')||'<p>No meetings match this view.</p>';
    }
    async function load(studId=student) {
        student=studId; const request=++generation; meetings=[]; list.innerHTML='<p>Loading meetings…</p>'; notify('');
        if(audience==='parent'&&!student){list.innerHTML='<p>Select a child to view meetings.</p>';return;}
        try {
            const url=audience==='parent'?`/student-support/parent/students/${encodeURIComponent(student)}`:'/student-support/teacher/records';
            const data=await apiClient.get(url,{fresh:true});
            if(request!==generation)return;
            meetings=data.meetings||[];render();notify(`${meetings.length} meeting / feedback record(s).`);
        } catch(error) {if(request===generation){meetings=[];list.replaceChildren();notify(error.message||'Unable to load meetings. Use Refresh meetings to retry.',true);}}
    }
    async function change(method,url,payload) {
        const response=await apiFetch(url,{method,headers:{'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined});
        const data=await response.json();
        if(!response.ok){const detail=typeof data.detail==='string'?data.detail:method==='PATCH'?'Check the follow-up fields and add an outcome when completing it.':'Check the feedback fields and try again.';throw new Error(detail);}
        return data.meeting;
    }
    function responseVersion(r) {return {notes_revision:r.notes_revision,response_version:own(r).version||0};}
    async function perform(r,button,method,url,payload) {
        const request=generation;button.disabled=true;
        try {
            const updated=await change(method,url,payload);
            if(request!==generation)return;
            meetings=meetings.map(x=>x.id===r.id?updated:x);render();notify('Saved. Your changes are visible to the school team.');
        } catch(error){if(request===generation)notify(error.message,true);}
        finally{button.disabled=false;}
    }
    root.querySelector('[data-mp-search]').oninput=render;
    root.querySelector('[data-mp-view]').onchange=render;
    root.querySelector('[data-mp-refresh]').onclick=()=>load();
    root.addEventListener('submit',event=>{
        const form=event.target;if(!form.matches('[data-mp-feedback],[data-mp-followup]'))return;event.preventDefault();
        const r=meetings.find(r=>r.id===Number(form.closest('[data-meeting-id]').dataset.meetingId));if(!r)return;
        const values=Object.fromEntries(new FormData(form));
        if(form.matches('[data-mp-feedback]')){
            const payload={...responseVersion(r),feedback:values.feedback.trim()};
            if(audience==='parent'){payload.parent_response=values.parent_response;payload.parent_rating=values.parent_rating?Number(values.parent_rating):null;}
            perform(r,form.querySelector('button'),'PUT',`/student-support/${audience}/records/${r.id}/feedback`,payload);
        }else{
            if(values.status==='completed'&&!values.outcome.trim()){notify('Add an outcome before completing this follow-up.',true);return;}
            perform(r,form.querySelector('button'),'PATCH',`/student-support/${audience}/records/${r.id}/actions/${form.dataset.mpFollowup}`,{version:r.version,status:values.status,outcome:values.outcome});
        }
    });
    root.addEventListener('click',event=>{
        const button=event.target.closest('[data-mp-ack],[data-mp-delete-feedback]');if(!button||button.disabled)return;
        const r=meetings.find(r=>r.id===Number(button.closest('[data-meeting-id]').dataset.meetingId));if(!r)return;
        if(button.hasAttribute('data-mp-ack'))perform(r,button,'POST',`/student-support/${audience}/records/${r.id}/acknowledge`,responseVersion(r));
        else if(window.confirm('Delete your feedback? The school audit history will be retained.'))perform(r,button,'DELETE',`/student-support/${audience}/records/${r.id}/feedback?response_version=${own(r).version||0}`);
    });
    return {load};
}
