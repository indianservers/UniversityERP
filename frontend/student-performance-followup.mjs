import {goalProgress} from './student-performance-domain.mjs';

export async function performanceScope(studentId, year) {
    const legacy=`StudentPerformance:${studentId}:${year}`;
    if(legacy.length<=60)return legacy;
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${studentId}\0${year}`));
    return 'SP:'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('').slice(0,48);
}

// All persistence goes through the existing workflow tasks and communication queue.
export function createFollowup({api,toast,getContext,render,esc,pct,fmt,table,card}) {
    const $=id=>document.getElementById(id);
    let tasks=[],loadedScope='',failure='',busy=false;
    const current=()=>getContext();
    const goal=()=>tasks.find(t=>t.performance_plan?.kind==='goal'&&t.Status!=='Cancelled');
    const dateToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const datePlus=days=>new Date(new Date().getTime()+days*86400000).toISOString().slice(0,10);
    const payload=t=>({faculty_id:t.FacultyID||null,task_type:t.TaskType||'General',task_title:t.TaskTitle,owner_name:t.OwnerName||'',due_date:t.DueDate||null,priority:t.Priority||'Normal',status:t.Status||'Open',source:t.Source,notes:t.Notes||'',performance_plan:t.performance_plan||null});
    function reset(){tasks=[];loadedScope='';failure='';busy=false;document.querySelector('#sp-parent-dialog')?.remove();}
    async function load({redraw=true}={}) {
        const ctx=current();if(!ctx?.data||!ctx.scope)return;
        try {const response=await api(`/faculty-hrm/workflow/board?source=${encodeURIComponent(ctx.scope)}`);if(current().scope!==ctx.scope)return;tasks=(response.tasks||[]).filter(t=>t.Source===ctx.scope);loadedScope=ctx.scope;failure='';}
        catch(error){if(current().scope!==ctx.scope)return;tasks=[];failure=error.message;loadedScope=ctx.scope;}
        if(redraw&&current().data)render();
    }
    const options=(values,selected)=>values.map(v=>`<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
    function html() {
        const {data,exams}=current();const task=goal(),plan=task?.performance_plan,progress=plan?goalProgress(plan,data.exams):null;
        const today=dateToday(),open=tasks.filter(t=>!['Done','Cancelled'].includes(t.Status));
        const counts=`<div class="sp-followup-counts"><span>Completed <strong>${tasks.filter(t=>t.Status==='Done').length}</strong></span><span>Pending <strong>${open.length}</strong></span><span>Overdue <strong>${open.filter(t=>t.DueDate&&String(t.DueDate).slice(0,10)<today).length}</strong></span><span>Upcoming reviews <strong>${open.filter(t=>t.performance_plan?.review_date>=today&&t.performance_plan.review_date<=datePlus(14)).length}</strong></span></div>`;
        const subjects=data.subjects.map(s=>`<label>${esc(s.name)} target (%)<input type="number" data-subject-target="${esc(s.name)}" min="0" max="100" step="0.1" value="${plan?.subject_targets?.[s.name]??''}" placeholder="Optional"></label>`).join('');
        const form=`<form id="sp-goal-form"><div class="sp-plan-fields"><label>Overall target (%)<input id="sp-goal" name="overall_target" type="number" min="0" max="100" step="0.1" value="${plan?.overall_target??90}" required></label><label>Baseline exam<select name="baseline_exam">${options(exams,plan?.baseline_exam||data.exams[0]?.name)}</select></label><label>Target exam<select name="target_exam" required>${options(exams,plan?.target_exam||data.exams.at(-1)?.name)}</select></label><label>Responsible teacher<input name="owner" maxlength="120" value="${esc(task?.OwnerName||'')}" required></label><label>Start date<input name="start_date" type="date" value="${plan?.start_date||today}" required></label><label>Target date<input name="target_date" type="date" value="${plan?.target_date||datePlus(28)}" required></label><label>Next review<input name="review_date" type="date" value="${plan?.review_date||datePlus(14)}" required></label><label>Review frequency<select name="frequency">${options(['Weekly','Fortnightly','Monthly'],plan?.review_frequency||'Weekly')}</select></label>${subjects}</div><label>Plan notes<textarea name="notes" maxlength="500">${esc(task?.Notes||'')}</textarea></label><label>Completion evidence<textarea name="evidence" maxlength="2000">${esc(plan?.evidence||'')}</textarea></label><button type="submit">${task?'Save goal changes':'Save academic goal'}</button></form>`;
        const roadmap=plan?`<div class="sp-roadmap"><span>Baseline<strong>${pct(progress.baseline)}</strong>${esc(plan.baseline_exam)}</span><span>Review<strong>${pct((Number(progress.baseline)+plan.overall_target)/2)}</strong>${esc(plan.review_date)}</span><span>Target<strong>${pct(plan.overall_target)}</strong>${esc(plan.target_exam)}</span></div><p>Target result: <strong>${pct(progress.target)}</strong> · ${progress.achieved===null?'Awaiting complete target-exam marks':progress.achieved?'Goal achieved':'Below target'} · Before → after: ${fmt(progress.delta)} pp</p>${table(['Subject','Target','Target-exam actual','Achievement'],progress.subjects.map(s=>[esc(s.name),pct(s.goal),pct(s.value),s.achieved===null?'Awaiting marks':s.achieved?'Achieved':'In progress']))}<p class="sp-note">Before/after comparison describes recorded outcomes; it does not establish that an intervention caused a change.</p>`:'<p class="sp-note">Save a goal to persist its baseline, subject targets, target exam, teacher, dates and review schedule.</p>';
        const taskForm=`<form id="sp-task-form"><label>Action<input name="title" maxlength="130" required placeholder="Subject revision or teacher review"></label><label>Responsible person<input name="owner" maxlength="120" required></label><label>Start date<input name="start" type="date" value="${today}" required></label><label>Due / review date<input name="due" type="date" required></label><label>Priority<select name="priority"><option>Normal</option><option>High</option><option>Urgent</option><option>Low</option></select></label><label>Notes<textarea name="notes" maxlength="500" required></textarea></label><label>Completion evidence<textarea name="evidence" maxlength="2000"></textarea></label><button type="submit">Create intervention</button></form>`;
        const tracking=counts+`<button type="button" id="sp-load-tasks">Refresh shared tasks</button><p role="status">${esc(failure||(!loadedScope?'Loading saved plans…':''))}</p>`+(tasks.length?table(['Action','Owner','Due','Priority','Status','Notes / evidence','Edit'],tasks.map((t,i)=>[esc(t.TaskTitle),esc(t.OwnerName),esc(t.DueDate),esc(t.Priority),`<select data-task-index="${i}" aria-label="Status for ${esc(t.TaskTitle)}">${options(['Open','In Progress','Waiting','Done','Cancelled'],t.Status)}</select>`,esc([t.Notes,t.performance_plan?.evidence].filter(Boolean).join(' · ')),`<button data-edit-task="${i}" type="button">Edit</button>`])):'No tasks recorded for this student/session.');
        return card('Academic goal & improvement roadmap',roadmap+form,'sp-span-two')+card('Create intervention · shared workflow',taskForm+`<p class="sp-note">Goal and task data are saved in existing Faculty HR workflow records.</p>`)+card('Intervention tracking',tracking,'sp-full')+card('Parent communication',`<p>Review the selected student's recorded results and plan with their registered parent contact.</p><button type="button" id="sp-parent-preview">Review parent message</button><p class="sp-note">Admin permission and explicit confirmation are required. Delivery uses the existing communication queue.</p>`,'sp-full');
    }
    async function saveTask(body,id) {return api(`/faculty-hrm/workflow/tasks${id?'/'+id:''}`,{method:id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    function bind() {
        if(loadedScope!==current().scope&&!busy){busy=true;load().finally(()=>busy=false);}
        $('sp-load-tasks').onclick=()=>load();
        $('sp-goal-form').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type=submit]'),fields=new FormData(form),ctx=current(),existing=goal();button.disabled=true;
            try {
                const baseline=ctx.data.exams.find(e=>e.name===fields.get('baseline_exam'));
                const subject_targets=Object.fromEntries([...form.querySelectorAll('[data-subject-target]')].filter(i=>i.value!=='').map(i=>[i.dataset.subjectTarget,Number(i.value)]));
                const plan={version:1,kind:'goal',student_id:String(ctx.student.Stud_ID),academic_year:ctx.year,course:ctx.course,section:ctx.section,overall_target:Number(fields.get('overall_target')),subject_targets,baseline_exam:fields.get('baseline_exam'),baseline_score:baseline?.score??null,target_exam:fields.get('target_exam'),start_date:fields.get('start_date'),target_date:fields.get('target_date'),review_date:fields.get('review_date'),review_frequency:fields.get('frequency'),evidence:fields.get('evidence')};
                await saveTask({task_title:`Academic goal: ${ctx.student.Stud_Name}`.slice(0,180),owner_name:fields.get('owner'),due_date:plan.target_date,priority:existing?.Priority||'Normal',status:existing?.Status||'Open',source:ctx.scope,notes:fields.get('notes'),task_type:'General',performance_plan:plan},existing?.id);
                if(ctx.scope===current().scope){toast('Academic goal saved.');await load();}
            }catch(error){toast(error.message,true);}finally{button.disabled=false;}
        };
        $('sp-task-form').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,fields=new FormData(form),ctx=current(),button=form.querySelector('button');button.disabled=true;
            try {
                const saved=goal()?.performance_plan;
                const plan={version:1,kind:'intervention',student_id:String(ctx.student.Stud_ID),academic_year:ctx.year,course:ctx.course,section:ctx.section,overall_target:saved?.overall_target??90,subject_targets:saved?.subject_targets||{},baseline_exam:saved?.baseline_exam||ctx.data.exams[0].name,baseline_score:saved?.baseline_score??ctx.data.exams[0].score,target_exam:saved?.target_exam||ctx.data.exams.at(-1).name,start_date:fields.get('start'),target_date:fields.get('due'),review_date:fields.get('due'),review_frequency:'Weekly',evidence:fields.get('evidence')};
                await saveTask({task_title:fields.get('title'),owner_name:fields.get('owner'),due_date:fields.get('due'),priority:fields.get('priority'),notes:fields.get('notes'),task_type:'General',status:'Open',source:ctx.scope,performance_plan:plan});
                if(ctx.scope===current().scope){toast('Intervention saved.');await load();}
            }catch(error){toast(error.message,true);}finally{button.disabled=false;}
        };
        document.querySelectorAll('[data-task-index]').forEach(select=>select.onchange=async()=>{const ctx=current(),task=tasks[Number(select.dataset.taskIndex)];select.disabled=true;try{await saveTask({...payload(task),status:select.value},task.id);if(ctx.scope===current().scope){toast('Intervention status saved.');await load();}}catch(error){toast(error.message,true);select.value=task.Status;}finally{select.disabled=false;}});
        document.querySelectorAll('[data-edit-task]').forEach(button=>button.onclick=()=>editTask(tasks[Number(button.dataset.editTask)]));
        $('sp-parent-preview').onclick=parentPreview;
    }
    function editTask(task) {
        const ctx=current(),dialog=document.createElement('dialog');dialog.className='sp-dialog';dialog.innerHTML=`<form><h3>Edit ${esc(task.TaskTitle)}</h3><label>Owner<input name="owner" maxlength="120" value="${esc(task.OwnerName)}" required></label><label>Due date<input name="due" type="date" value="${esc(task.DueDate)}" required></label><label>Priority<select name="priority">${options(['Low','Normal','High','Urgent'],task.Priority)}</select></label><label>Notes<textarea name="notes" maxlength="500">${esc(task.Notes)}</textarea></label><label>Completion evidence<textarea name="evidence" maxlength="2000">${esc(task.performance_plan?.evidence||'')}</textarea></label><div><button type="button" data-close>Cancel</button><button type="submit">Save task changes</button></div></form>`;
        document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type=submit]'),fields=new FormData(e.currentTarget);button.disabled=true;try{const body={...payload(task),owner_name:fields.get('owner'),due_date:fields.get('due'),priority:fields.get('priority'),notes:fields.get('notes')};if(body.performance_plan)body.performance_plan={...body.performance_plan,target_date:body.due_date,review_date:body.performance_plan.review_date>body.due_date?body.due_date:body.performance_plan.review_date,evidence:fields.get('evidence')};await saveTask(body,task.id);dialog.close();if(ctx.scope===current().scope)await load();}catch(error){toast(error.message,true);}finally{button.disabled=false;}};
    }
    async function parentPreview() {
        const ctx=current(),exam=ctx.data.exams.at(-1);if(!exam)return;
        try {
            const preview=await api('/mega-communication/preview/exam-results?'+new URLSearchParams({course:ctx.course,section:ctx.section,academic_year:ctx.year,exam:exam.name,audience:'parent',stud_id:ctx.student.Stud_ID}));
            if(current().scope!==ctx.scope)return;
            const row=(preview.rows||[]).find(r=>String(r.Stud_ID)===String(ctx.student.Stud_ID)),contacts=row?.parent_contacts||[];
            if(!contacts.length){toast('No registered parent contact is available.',true);return;}
            const plan=goal()?.performance_plan;
            const message=[`Academic performance summary: ${ctx.student.Stud_Name}`,`Academic year: ${ctx.year}. Selected exams: ${ctx.data.exams.map(e=>e.name).join(', ')}.`,...ctx.data.exams.map(e=>`${e.name}: ${pct(e.score)}${e.incomplete?' (partial recorded marks)':''}`),`Change: ${fmt(ctx.data.delta)} percentage points.`,plan?`Goal: ${plan.overall_target}% in ${plan.target_exam}; review ${plan.review_date}.`:'',...tasks.filter(t=>t.performance_plan?.kind!=='goal').map(t=>`${t.TaskTitle}: ${t.Status}; due ${t.DueDate||'not set'}.`)].filter(Boolean).join('\n');
            const dialog=document.createElement('dialog');dialog.id='sp-parent-dialog';dialog.className='sp-dialog';dialog.innerHTML=`<form><h3>Review parent performance message</h3><p>Student: <strong>${esc(ctx.student.Stud_Name)}</strong> · ${esc(ctx.year)}</p><label>Registered contact<select name="contact">${contacts.map((c,i)=>`<option value="${i}">${esc(c.recipient_name)} · ${esc(c.mobile_number||c.parent_username||c.email||'No delivery address')}</option>`).join('')}</select></label><label>Delivery channel<select name="channel"><option value="portal">Parent portal</option><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select></label><label>Message<textarea name="message" maxlength="10000" rows="12" required>${esc(message)}</textarea></label><label class="sp-check"><input name="confirmed" type="checkbox" required> I confirm this recipient, channel and message for delivery.</label><p role="status" id="sp-send-status"></p><div><button type="button" data-close>Cancel</button><button type="submit">Confirm and queue for delivery</button></div></form>`;
            document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
            dialog.querySelector('form').onsubmit=async e=>{
                e.preventDefault();if(current().scope!==ctx.scope){dialog.close();return;}const form=e.currentTarget,fields=new FormData(form),button=form.querySelector('[type=submit]'),contact=contacts[Number(fields.get('contact'))],channel=fields.get('channel');
                const address=channel==='email'?contact.email:channel==='portal'?contact.parent_username:contact.mobile_number;
                if(!address){dialog.querySelector('#sp-send-status').textContent='This registered contact has no address for the selected channel.';return;}
                button.disabled=true;try{const result=await api('/mega-communication/queue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true,academic_year:ctx.year,campaign_type:'exam_results',audience:'parent',channel,delivery_channels:[channel],subject:'Student academic performance & action plan',message:fields.get('message'),status:'waiting',workspace_mode:'student_performance',source_type:'student_performance',source_ref:ctx.scope,recipients:[{stud_id:String(ctx.student.Stud_ID),stud_name:ctx.student.Stud_Name,course:ctx.course,section:ctx.section,exam_name:exam.name,recipient_name:contact.recipient_name,recipient_role:'parent',parent_username:contact.parent_username||'',mobile_number:contact.mobile_number||'',email:contact.email||'',message:fields.get('message')}]})});toast(`Queued ${result.created_count} parent message. Delivery status is available in Communication Center.`);dialog.close();}
                catch(error){dialog.querySelector('#sp-send-status').textContent=`Not confirmed as queued: ${error.message}. Check Communication Center before retrying.`;/* Avoid blind retries after an ambiguous network failure. */}
            };
        }catch(error){toast(`Parent communication unavailable: ${error.message}`,true);}
    }
    const snapshot=()=>tasks;
    return {html,bind,load,reset,snapshot};
}
