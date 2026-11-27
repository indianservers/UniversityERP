import { compareMarks, entryChecklist } from './marks-workspace-domain.mjs';

export function initMarksWorkspace(api) {
    const { $, state, escape: esc, client, dirtyRows, refresh, focusCell, dialog, toast, applyChanges, loadMarks, marksOf, normalizeMark } = api;
    const userKey = `marks-workspace-v1:${location.host}:${api.user.username}`;
    const draftKey = () => `${userKey}:draft:${JSON.stringify(state.context)}`;
    let focusedSubject = 'all', compact = false, draftTimer, previousGrid, previousSubject, previousPinned;
    const bar = document.createElement('section');
    bar.className = 'mm-enhanced-tools';
    bar.setAttribute('aria-label', 'Entry assistance');
    bar.innerHTML = `<button id="mm-next-missing" class="btn btn-secondary">Next missing / invalid</button>
        <label>Subject <select id="mm-subject-focus"><option value="all">All subjects</option></select></label>
        <button id="mm-errors" class="btn btn-secondary">Validation errors (0)</button>
        <button id="mm-template" class="btn btn-secondary">Excel template</button>
        <button id="mm-fullscreen" class="btn btn-secondary" aria-pressed="false">Fullscreen</button>
        <button id="mm-density" class="btn btn-secondary" aria-pressed="false">Compact rows</button>
        <button id="mm-corrections" class="btn btn-secondary">Correction requests</button>
        <span id="mm-draft-status" role="status"></span>`;
    $('mm-grid').parentElement.insertBefore(bar, $('mm-tools'));
    const saveStatus = document.createElement('span');saveStatus.id='mm-save-near';saveStatus.setAttribute('role','status');$('mm-save').after(saveStatus);
    const mobileNav = document.createElement('div');mobileNav.className='mm-mobile-nav';
    mobileNav.innerHTML='<button id="mm-mobile-prev" class="btn btn-secondary">← Previous student</button><button id="mm-mobile-next" class="btn btn-secondary">Next student →</button>';
    $('mm-mobile-card').after(mobileNav);
    const nextActions=document.createElement('div');nextActions.id='mm-next-actions';nextActions.hidden=true;nextActions.className='mm-enhanced-tools';
    nextActions.innerHTML='<b>Saved. Next:</b><button id="mm-next-review" class="btn btn-secondary">Review marks</button><a id="mm-next-analysis" class="btn btn-secondary">Marks Analysis</a><a id="mm-next-report" class="btn btn-secondary">Progress Reports</a>';
    $('mm-save-result').after(nextActions);
    const format=value=>value==null?'Missing':String(value);
    function workbook(rows, name, extras) {
        const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Marks');
        if(extras)XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(extras),'Instructions');
        XLSX.writeFile(wb,name.replace(/[<>:"/\\|?*]/g,'_'));
    }
    function persist() {
        if(!state.context || state.workflow.status!=='draft')return;
        const changes=dirtyRows().map(row=>({id:row.id,marks:marksOf(row,state.papers),baseline:JSON.parse(state.baseline.get(row.id)||'{}')}));
        try {
            if(changes.length||state.errors.size) {
                localStorage.setItem(draftKey(),JSON.stringify({savedAt:Date.now(),changes,errors:[...state.errors]}));
                $('mm-draft-status').textContent='Recovery draft saved on this device';
            } else {localStorage.removeItem(draftKey());$('mm-draft-status').textContent='';}
        } catch {$('mm-draft-status').textContent='Recovery unavailable: browser storage is full or disabled';}
    }
    function nextMissing() {
        const candidates=[];
        state.rows.filter(api.matches).forEach(row=>state.papers.filter(p=>focusedSubject==='all'||String(p.index)===focusedSubject).forEach(p=>{
            const field=`mark${p.index}`;
            if(state.errors.has(`${row.id}:${field}`)||row[field]==null||row[field]==='')candidates.push({id:row.id,field});
        }));
        if(!candidates.length)return toast('No missing or invalid marks in the current view.');
        const current=candidates.findIndex(c=>c.id===state.focus?.id&&c.field===state.focus?.field);
        const next=candidates[(current+1)%candidates.length];focusCell(next.id,next.field);
    }
    function errorsDialog() {
        const errors=[...state.errors].map(([key,value])=>{const [id,field]=key.split(':');const row=state.rows.find(r=>String(r.id)===id);return {row,field,...value};});
        dialog('Validation errors', errors.length?'<p>Select an error to focus its cell.</p><div id="mm-error-links"></div>':'<p>No invalid entries. Use Next missing / invalid to find blank marks.</p>');
        errors.forEach(error=>{const button=document.createElement('button');button.className='btn btn-secondary mm-error-link';button.textContent=`${error.row?.name} · ${state.papers.find(p=>`mark${p.index}`===error.field)?.name}: ${error.message}`;button.onclick=()=>{$('mm-dialog').close();state.query='';state.filter='all';$('mm-search').value='';$('mm-filter').value='all';focusedSubject='all';$('mm-subject-focus').value='all';applyView();refresh();focusCell(error.row.id,error.field);};$('mm-error-links').append(button);});
    }
    function applyView() {
        const pinSummaries=innerWidth>1100;
        if(previousGrid!==api.grid()||previousPinned!==pinSummaries){api.grid()?.setColumnsPinned(['total','percentage','grade','result'],pinSummaries?'right':null);previousPinned=pinSummaries;}
        if(previousGrid!==api.grid() || previousSubject!==focusedSubject) {
            api.grid()?.setColumnsVisible(state.papers.map(p=>`mark${p.index}`),true);
            if(focusedSubject!=='all')api.grid()?.setColumnsVisible(state.papers.filter(p=>String(p.index)!==focusedSubject).map(p=>`mark${p.index}`),false);
            previousGrid=api.grid();previousSubject=focusedSubject;
        }
        document.querySelectorAll('#mm-mobile-card label:has(.mm-score)').forEach(label=>{label.hidden=focusedSubject!=='all'&&label.querySelector('input').dataset.field!==`mark${focusedSubject}`;});
    }
    function update() {
        $('mm-errors').textContent=`Validation errors (${state.errors.size})`;
        $('mm-save-near').textContent=state.busy?'Saving…':state.errors.size?'Fix invalid marks':dirtyRows().length?'Unsaved changes':$('mm-last-saved').textContent==='Not saved yet'?'':`Saved ${$('mm-last-saved').textContent}`;
        $('mm-next-actions').hidden=!state.context||!!dirtyRows().length||!!state.errors.size||state.busy||!state.justSaved;
        document.querySelectorAll('.mm-subject-completion').forEach(el=>{const field=`mark${el.dataset.paper}`;el.textContent=`${state.rows.filter(row=>row[field]!=null&&row[field]!==''&&!state.errors.has(`${row.id}:${field}`)).length}/${state.rows.length} entered`;});
        const visible=state.rows.filter(api.matches),index=visible.findIndex(r=>String(r.id)===$('mm-mobile-student').value);
        $('mm-mobile-prev').disabled=index<=0;$('mm-mobile-next').disabled=index<0||index>=visible.length-1;
        applyView();
    }
    function navigateStudent(delta) {
        const rows=state.rows.filter(api.matches),index=rows.findIndex(r=>String(r.id)===$('mm-mobile-student').value),next=rows[index+delta];if(!next)return;
        $('mm-mobile-student').value=String(next.id);document.activeElement?.blur();api.renderMobile();applyView();
        const papers=state.papers.filter(p=>focusedSubject==='all'||String(p.index)===focusedSubject),paper=papers.find(p=>next[`mark${p.index}`]==null)||papers[0];
        if(paper)focusCell(next.id,`mark${paper.index}`);update();
    }
    async function recover() {
        let saved;try{saved=JSON.parse(localStorage.getItem(draftKey()));}catch{return;}
        if(!saved||!Array.isArray(saved.changes)||state.workflow.status!=='draft')return;
        const rows=saved.changes.map(item=>({...state.rows.find(row=>String(row.id)===String(item.id)),...item.marks,id:item.id}));
        const base=new Map(saved.changes.map(item=>[item.id,JSON.stringify(item.baseline)]));
        let compared;try{compared=compareMarks(rows,state.rows,base,state.papers);}catch(error){toast(error.message,true);return;}
        dialog('Recover unsaved draft',`<p>A device draft from ${esc(new Date(saved.savedAt).toLocaleString())} contains ${compared.changes.length} recoverable edits, ${compared.conflicts.length} conflicts and ${(saved.errors||[]).length} invalid entries. Nothing will be sent until you save.</p>`,[
            {label:'Review recovery',primary:true,run:()=>mergeDialog(compared,async changes=>{
                const wasAuto=state.auto;state.auto=false;applyChanges(changes);state.auto=wasAuto;
                for(const [key,error] of saved.errors||[]){const [id,field]=key.split(':');if(state.rows.some(row=>String(row.id)===id)&&state.papers.some(p=>`mark${p.index}`===field))state.errors.set(key,error);}
                refresh();persist();$('mm-dialog').close();toast('Draft restored. Review and save your changes.');
            })},
            {label:'Discard device draft',run:()=>{localStorage.removeItem(draftKey());$('mm-dialog').close();}},
        ]);
    }
    function mergeDialog(compared, accept) {
        dialog('Compare local and saved marks',`<p>${compared.changes.length} edits can be kept automatically. Choose a value for each conflict.</p><div class="mm-preview-scroll"><table><thead><tr><th>Student / Subject</th><th>Original</th><th>Your edit</th><th>Saved now</th><th>Keep</th></tr></thead><tbody>${compared.conflicts.map((c,i)=>`<tr><td>${esc(c.student)} · ${esc(c.subject)}</td><td>${esc(format(c.before))}</td><td>${esc(format(c.value))}</td><td>${esc(format(c.saved))}</td><td><select id="mm-conflict-${i}" aria-label="Keep value for ${esc(c.student)} ${esc(c.subject)}"><option value="">Choose…</option><option value="local">Your edit</option><option value="server">Saved value</option></select></td></tr>`).join('')}</tbody></table></div>`,[
            {label:'Apply reviewed choices',primary:true,run:async()=>{
                if(compared.conflicts.some((_,i)=>!$(`mm-conflict-${i}`).value))return toast('Choose a value for every conflict.',true);
                const changes=[...compared.changes,...compared.conflicts.filter((_,i)=>$(`mm-conflict-${i}`).value==='local')];
                try{await accept(changes);}catch(error){toast(error.message,true);}
            }},
        ]);
    }
    async function resolveConflict() {
        try {
            const scope=JSON.stringify(state.context),data=await client.get(`/marks/list?${new URLSearchParams(state.context)}`);
            if(scope!==JSON.stringify(state.context))return toast('Marksheet selection changed. Retry comparison.',true);
            if(data.workflow.status!=='draft')return toast('This marksheet is no longer draft. Export your edits before reloading.',true);
            const compared=compareMarks(state.rows,data.marks,state.baseline,state.papers);
            mergeDialog(compared,async changes=>{
                // Adopt the reviewed server snapshot as baseline; the next save still checks its versions.
                state.rows=data.marks;state.workflow=data.workflow;state.baseline=new Map(state.rows.map(row=>[row.id,JSON.stringify(marksOf(row,state.papers))]));state.undo=[];state.redo=[];state.errors.clear();
                const wasAuto=state.auto;state.auto=false;applyChanges(changes);state.auto=wasAuto;api.buildGrid();refresh();persist();$('mm-dialog').close();toast('Comparison applied. Review and save.');
            });
        } catch(error){toast(error.message,true);}
    }
    async function corrections() {
        if(!state.context)return toast('Load a marksheet first.',true);
        const scope={...state.context};
        try {
            const result=await client.get(`/marks/corrections?${new URLSearchParams(scope)}`);
            if(JSON.stringify(scope)!==JSON.stringify(state.context))return;
            dialog('Correction requests',`<p>Request a specific correction to a locked marksheet. An administrator reviews and applies it without reopening the sheet.</p>${state.workflow.status==='locked'?'<button id="mm-new-correction" class="btn btn-primary">New correction request</button>':''}<div id="mm-correction-list"></div>`);
            for(const item of result.requests){const card=document.createElement('article');card.className='mm-correction-item';card.innerHTML=`<b>#${item.id} · ${esc(item.student)} · ${esc(item.subject)}</b><p>${esc(format(item.old_value))} → ${esc(format(item.new_value))} · ${esc(item.status)}</p><p>${esc(item.reason)}</p><small>${esc(item.requested_by)} · ${esc(item.created_at)}${item.decision_reason?' · Decision: '+esc(item.decision_reason):''}</small>`;
                if(state.canApprove&&item.status==='pending')for(const action of ['approve','reject']){const button=document.createElement('button');button.className='btn btn-secondary';button.textContent=action==='approve'?'Review & approve':'Reject';button.onclick=()=>decision(item,action,scope);card.append(button);}$('mm-correction-list').append(card);}
            if(!result.requests.length)$('mm-correction-list').textContent='No correction requests for this marksheet.';
            if($('mm-new-correction'))$('mm-new-correction').onclick=()=>newCorrection(scope);
        }catch(error){toast(error.message,true);}
    }
    function newCorrection(scope) {
        dialog('Request a mark correction',`<label>Student<select id="mm-correction-student">${state.rows.map(row=>`<option value="${row.id}">${esc(row.stud_id)} · ${esc(row.name)}</option>`).join('')}</select></label><label>Subject<select id="mm-correction-paper">${state.papers.map(p=>`<option value="${p.index}">${esc(p.name)} (max ${p.max})</option>`).join('')}</select></label><p id="mm-correction-current"></p><label>Proposed mark<input id="mm-correction-value" placeholder="Number, AB, EX or blank"></label><label>Reason<textarea id="mm-correction-reason" maxlength="1000" required></textarea></label>`,[{label:'Submit request',primary:true,run:async()=>{
            const row=state.rows.find(r=>String(r.id)===$('mm-correction-student').value),paper=state.papers.find(p=>String(p.index)===$('mm-correction-paper').value);
            try{const value=normalizeMark($('mm-correction-value').value,paper.max),reason=$('mm-correction-reason').value.trim();if(reason.length<5)throw Error('Give a reason of at least 5 characters.');await client.post('/marks/corrections',{...scope,marks_id:row.id,paper_index:paper.index,value,reason,version:row.version});toast('Correction requested. Marks remain locked.');await corrections();}catch(error){toast(error.message,true);}
        }}]);
        const current=()=>{const row=state.rows.find(r=>String(r.id)===$('mm-correction-student').value);$('mm-correction-current').textContent=`Current mark: ${format(row[`mark${$('mm-correction-paper').value}`])}`;};$('mm-correction-student').onchange=current;$('mm-correction-paper').onchange=current;current();
    }
    function decision(item,action,scope) {
        dialog(action==='approve'?'Approve correction':'Reject correction',`<p>${esc(item.student)} · ${esc(item.subject)}: ${esc(format(item.old_value))} → ${esc(format(item.new_value))}</p><p>Request: ${esc(item.reason)}</p><label>Decision note<textarea id="mm-correction-decision" maxlength="1000"></textarea></label>`,[{label:action==='approve'?'Approve & apply correction':'Reject request',primary:true,run:async()=>{try{const note=$('mm-correction-decision').value.trim();if(note.length<5)throw Error('Enter a decision note of at least 5 characters.');await client.post(`/marks/corrections/${item.id}/decision`,{action,reason:note});$('mm-dialog').close();if(JSON.stringify(scope)===JSON.stringify(state.context))await loadMarks(true);toast(action==='approve'?'Correction applied. Marksheet remains locked.':'Request rejected.');}catch(error){toast(error.message,true);}}}]);
    }
    $('mm-next-missing').onclick=nextMissing;$('mm-errors').onclick=errorsDialog;$('mm-corrections').onclick=corrections;
    $('mm-subject-focus').onchange=()=>{focusedSubject=$('mm-subject-focus').value;applyView();};
    $('mm-density').onclick=()=>{compact=!compact;document.body.classList.toggle('mm-compact',compact);api.grid()?.setGridOption('rowHeight',compact?42:60);api.grid()?.resetRowHeights();$('mm-density').setAttribute('aria-pressed',String(compact));$('mm-density').textContent=compact?'Comfortable rows':'Compact rows';};
    $('mm-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Fullscreen is unavailable in this browser.',true);}};
    document.addEventListener('fullscreenchange',()=>{$('mm-fullscreen').setAttribute('aria-pressed',String(!!document.fullscreenElement));$('mm-fullscreen').textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';document.body.classList.toggle('mm-fullscreen',!!document.fullscreenElement);});
    $('mm-template').onclick=()=>{if(!state.context)return toast('Load a marksheet first.',true);workbook(state.rows.map(row=>({'Student ID':row.stud_id,'Student Name':row.name,...Object.fromEntries(state.papers.map(p=>[p.name,'']))})),`Marks_Template_${state.context.course}_${state.context.exam}.xlsx`,state.papers.map(p=>({Subject:p.name,Maximum:p.max,Pass:p.pass,Instructions:'Enter numeric marks, AB (absent), EX (exempt). Blank cells clear existing marks on import.'})));};
    $('mm-mobile-prev').onclick=()=>navigateStudent(-1);$('mm-mobile-next').onclick=()=>navigateStudent(1);$('mm-next-review').onclick=()=>$('mm-review').click();
    $('mm-mobile-student').addEventListener('change',()=>{applyView();update();});
    window.addEventListener('beforeunload',persist);document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
    return {
        refresh:update, persist, papers:()=>state.papers.filter(p=>focusedSubject==='all'||String(p.index)===focusedSubject), discardDraft(){clearTimeout(draftTimer);try{localStorage.removeItem(draftKey());}catch{}}, scheduleDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(persist,250);}, resolveConflict,
        importErrors(errors){workbook(errors.map((error,index)=>({'Error':index+1,'Correction needed':error})),'Marks_Import_Errors.xlsx');},
        checklist(){return entryChecklist(state.rows,state.papers,state.rules,state.errors.size,dirtyRows().length);},
        remember(){try{localStorage.setItem(`${userKey}:selection`,JSON.stringify({...api.context(),academic_year:state.year}));}catch{}},
        selection(){try{return JSON.parse(localStorage.getItem(`${userKey}:selection`));}catch{return null;}},
        async loaded(){focusedSubject='all';$('mm-subject-focus').innerHTML='<option value="all">All subjects</option>'+state.papers.map(p=>`<option value="${p.index}">${esc(p.name)}</option>`).join('');api.grid()?.setGridOption('rowHeight',compact?42:60);update();await recover();},
        saved(){state.justSaved=true;persist();const params=new URLSearchParams(state.context);$('mm-next-analysis').href=`MarksAnalysis.html?${params}`;$('mm-next-report').href=`ProgressReport.html?${params}`;update();},
    };
}
