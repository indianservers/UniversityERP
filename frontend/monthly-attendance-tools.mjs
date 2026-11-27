import {bindAttendanceNumber, isAttendanceNumberText} from './common/attendance-number.mjs';

export function installMonthlyTools(app, actions) {
    const $=id=>document.getElementById(id), esc=value=>app.escapeHtml(String(value??''));
    let pending=[], selected=new Set();
    const disabledScopes=new Map();
    const panel=$('month-wise-panel'), grid=$('monthly-grid');
    const measureHeader=()=>grid.style.setProperty('--monthly-header-height',`${$('monthly-grid-head').getBoundingClientRect().height}px`);
    const headerObserver=new ResizeObserver(measureHeader);
    headerObserver.observe($('monthly-grid-head'));
    const toolbar=panel.querySelector('.toolbar');
    toolbar.classList.add('monthly-save-bar');
    toolbar.insertAdjacentHTML('beforeend','<span id="monthly-save-status" role="status" aria-live="polite"></span>');
    const save=$('save-monthly-attendance-btn');
    save.setAttribute('aria-describedby','monthly-save-status monthly-feedback');
    const copy=$('copy-working-days-btn') || [...toolbar.querySelectorAll('button')].find(b=>b.textContent.includes('Copy'));
    if(copy) copy.textContent='Replace all present days with working days…';
    $('monthly-undo').onclick=actions.undo;
    $('monthly-undo').insertAdjacentHTML('afterend','<button id="monthly-redo" class="btn secondary" type="button">Redo</button>');
    $('monthly-redo').onclick=actions.redo;
    $('monthly-feedback').insertAdjacentHTML('afterend',`<div class="monthly-controls">
      <label><input type="checkbox" id="monthly-low-only"> Below threshold only</label>
      <label><input type="checkbox" id="monthly-future"> Show future months</label>
      <label><input type="checkbox" id="monthly-secondary" checked> Show ID, section and admission no.</label>
      <button class="btn secondary" id="monthly-bulk-open" type="button">Fill selected students / months…</button>
      <button class="btn secondary" id="monthly-first-error" type="button" hidden>Go to first error</button>
      <span id="monthly-visible-count"></span>
    </div><div class="monthly-legend" id="monthly-color-legend"></div>
    <div id="monthly-cell-help" role="status" aria-live="polite">Select a cell to see its allowed range. Tab moves across; Enter moves down.</div>`);
    $('monthly-low-only').onchange=()=>{actions.filter();count();};
    $('monthly-search').addEventListener('input',()=>queueMicrotask(count));
    $('monthly-future').onchange=decorate;
    $('monthly-secondary').onchange=()=>{panel.classList.toggle('hide-monthly-secondary',!$('monthly-secondary').checked);};
    $('monthly-first-error').onclick=()=>{
        const input=grid.querySelector('[aria-invalid="true"]');
        if(!input)return;
        $('monthly-future').checked=true;decorate();
        $('monthly-low-only').checked=false;$('monthly-search').value='';actions.filter();
        input.scrollIntoView({block:'center',inline:'center'});input.focus();
    };
    const card=$('monthly-kpis').children[3];
    card.setAttribute('role','button');card.tabIndex=0;card.setAttribute('aria-controls','monthly-grid');
    const toggleLow=()=>{$('monthly-low-only').checked=!$('monthly-low-only').checked;actions.filter();count();};
    card.onclick=toggleLow;card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleLow();}};
    panel.insertAdjacentHTML('beforeend',`<dialog id="monthly-bulk-dialog" aria-labelledby="monthly-bulk-title">
      <form method="dialog"><div class="bulk-dialog-heading"><h2 id="monthly-bulk-title">Fill monthly attendance</h2><button class="btn secondary" value="cancel" aria-label="Close bulk editor">Close</button></div></form>
      <p>Choose students and months, then review every replacement before applying. Changes remain unsaved until you save attendance.</p>
      <div id="monthly-bulk-fields"><div class="bulk-options"><label>Fill with <select id="monthly-fill-mode"><option value="value">A number</option><option value="working">Each month’s working days</option></select></label><label>Present days <input id="monthly-fill-value" type="text" inputmode="decimal" value="1.5"></label></div>
      <div class="bulk-picker-grid"><fieldset><legend>Students</legend><button class="btn secondary" id="monthly-select-visible" type="button">Select visible students</button><div id="monthly-student-options"></div></fieldset><fieldset><legend>Months</legend><div id="monthly-month-options"></div></fieldset></div></div>
      <p id="monthly-bulk-message" role="status"></p><div id="monthly-bulk-preview" class="bulk-preview"></div>
      <div class="bulk-dialog-actions"><button class="btn secondary" id="monthly-preview" type="button">Preview replacements</button><button class="btn primary" id="monthly-apply" type="button" disabled>Apply replacements</button></div>
    </dialog>`);
    const dialog=$('monthly-bulk-dialog');
    bindAttendanceNumber($('monthly-fill-value'));
    $('monthly-bulk-open').onclick=()=>open(false);
    $('monthly-select-visible').onclick=()=>{
        const visible=new Set([...grid.querySelectorAll('tbody tr')].filter(r=>!r.hidden).map(r=>r.querySelector('.student-month-input')?.dataset.studId));
        dialog.querySelectorAll('[data-bulk-student]').forEach(i=>{i.checked=visible.has(i.value);});invalidatePreview();
    };
    dialog.addEventListener('input',invalidatePreview);
    $('monthly-fill-mode').onchange=()=>{$('monthly-fill-value').disabled=$('monthly-fill-mode').value==='working';invalidatePreview();};
    $('monthly-preview').onclick=buildPreview;
    $('monthly-apply').onclick=()=>{
        if(!pending.length)return;
        actions.remember();pending.forEach(({input,value})=>{input.value=String(value);});
        pending=[];dialog.close();actions.refresh();actions.filter();
    };
    function invalidatePreview(){pending=[];$('monthly-apply').disabled=true;$('monthly-bulk-preview').replaceChildren();$('monthly-bulk-message').textContent='Preview replacements to continue.';}
    function open(all){
        selected=new Set(all?(app.state.monthlyStudents||[]).map(s=>String(s.Stud_ID)):[...grid.querySelectorAll('.monthly-row-select:checked')].map(i=>i.value));
        $('monthly-student-options').innerHTML=(app.state.monthlyStudents||[]).map(s=>`<label><input type="checkbox" data-bulk-student value="${esc(s.Stud_ID)}" ${selected.has(String(s.Stud_ID))?'checked':''}> ${esc(s.Stud_Name)} <small>${esc(s.Stud_ID)}</small></label>`).join('');
        $('monthly-month-options').innerHTML=(app.state.monthlyMonths||[]).map(m=>`<label><input type="checkbox" data-bulk-month value="${esc(m.column)}" ${all?'checked':''}> ${esc(m.label)}</label>`).join('');
        $('monthly-fill-mode').value=all?'working':'value';$('monthly-fill-value').disabled=all;
        invalidatePreview();dialog.showModal();if(all)buildPreview();
    }
    function buildPreview(){
        invalidatePreview();
        const students=new Set([...dialog.querySelectorAll('[data-bulk-student]:checked')].map(i=>i.value));
        const months=new Set([...dialog.querySelectorAll('[data-bulk-month]:checked')].map(i=>i.value));
        const working=$('monthly-fill-mode').value==='working', text=$('monthly-fill-value').value;
        if(!students.size||!months.size){$('monthly-bulk-message').textContent='Select at least one student and one month.';return;}
        if(!working&&(!isAttendanceNumberText(text)||text===''||!Number.isFinite(Number(text))||!Number.isInteger(Number(text)*2))){$('monthly-bulk-message').textContent='Enter a non-negative number in half-day increments, such as 1 or 1.5.';return;}
        const candidates=[...grid.querySelectorAll('.student-month-input')].filter(i=>students.has(i.dataset.studId)&&months.has(i.dataset.month));
        for(const input of candidates){
            const value=working?Number(grid.querySelector(`.working[data-month="${input.dataset.month}"]`).value):Number(text);
            if(!Number.isFinite(value)||value<0||value>Number(input.max)||!Number.isInteger(value*2)){
                $('monthly-bulk-message').textContent=`Cannot apply: ${input.getAttribute('aria-label')} allows 0–${input.max} in half-day increments.`;pending=[];return;
            }
            if(input.value!==String(value))pending.push({input,value});
        }
        $('monthly-bulk-message').textContent=`${students.size} students · ${months.size} months · ${pending.length} cells will change. Existing values will be replaced.`;
        $('monthly-bulk-preview').innerHTML=pending.map(({input,value})=>`<div><span>${esc(input.getAttribute('aria-label'))}</span><strong>${esc(input.value||'Empty')} → ${value}</strong></div>`).join('');
        $('monthly-apply').disabled=!pending.length;
    }
    function count(){const rows=[...grid.querySelectorAll('tbody tr')].filter(r=>r.querySelector('.student-month-input'));$('monthly-visible-count').textContent=`${rows.filter(r=>!r.hidden).length} of ${rows.length} students shown`;card.setAttribute('aria-pressed',String($('monthly-low-only').checked));}
    function decorate(){
        const now=new Date(), months=app.state.monthlyMonths||[], names=['January','February','March','April','May','June','July','August','September','October','November','December'];
        for(const [index,month] of months.entries()){
            const number=names.indexOf(month.column), future=new Date(month.year,number,1)>new Date(now.getFullYear(),now.getMonth(),1), current=month.year===now.getFullYear()&&number===now.getMonth();
            for(const row of grid.querySelectorAll('tr')){const cell=row.cells[index+4];if(!cell)continue;cell.classList.toggle('future-month',future);cell.classList.toggle('current-month',current);cell.hidden=future&&!$('monthly-future').checked;if(cell.tagName==='TH')cell.title=current?'Current month':future?'Future month · excluded from recorded attendance':'Recorded month';}
        }
    }
    function focus(input){
        grid.querySelectorAll('.active-row,.active-month').forEach(e=>e.classList.remove('active-row','active-month'));
        const cell=input.closest('td');input.closest('tr').classList.add('active-row');
        grid.querySelectorAll('tr').forEach(row=>row.cells[cell.cellIndex]?.classList.add('active-month'));
        $('monthly-cell-help').textContent=`${input.getAttribute('aria-label')}: enter 0–${input.max} in half-day increments (1 or 1.5).`;
    }
    function render(){
        grid.querySelectorAll('tbody tr').forEach(row=>{
            const input=row.querySelector('.student-month-input');if(!input||row.querySelector('.monthly-row-select'))return;
            row.cells[1].insertAdjacentHTML('afterbegin',`<input class="monthly-row-select" type="checkbox" value="${esc(input.dataset.studId)}" aria-label="Select ${esc(row.cells[1].textContent.trim())} for bulk fill"> `);
        });decorate();measureHeader();actions.filter();count();
    }
    function update(state){
        for(const id of ['monthly-course','monthly-section','monthly-academic-year','monthly-start-month']){
            const field=$(id);
            if(state.saving){if(!disabledScopes.has(field))disabledScopes.set(field,field.disabled);field.disabled=true;}
            else if(disabledScopes.has(field)){field.disabled=disabledScopes.get(field);disabledScopes.delete(field);}
        }
        const invalid=state.inputs.filter(i=>i.getAttribute('aria-invalid')==='true');
        const changes=state.ready?state.inputs.filter((i,n)=>i.value!==state.baseline[n]).length:0;
        for(const [n,input] of state.inputs.entries()){
            input.disabled=state.saving;
            const id=`monthly-error-${n}`, cell=input.closest('td');let error=cell.querySelector('.monthly-cell-error');
            if(input.getAttribute('aria-invalid')==='true'){
                if(!error){error=document.createElement('small');error.className='monthly-cell-error';cell.appendChild(error);}error.id=id;error.textContent=`Use 0–${input.max}, steps of 0.5`;input.setAttribute('aria-describedby',`${id} monthly-cell-help`);
            }else{error?.remove();input.setAttribute('aria-describedby','monthly-cell-help');}
            input.title=`${input.getAttribute('aria-label')}: 0–${input.max}, steps of 0.5`;
        }
        $('monthly-feedback').textContent=invalid.length?`${invalid.length} invalid ${invalid.length===1?'cell':'cells'}. Correct highlighted values before saving.`:changes?`${changes} Unsaved ${changes===1?'change':'changes'}.`:state.ready?'All changes saved.':'';
        $('monthly-first-error').hidden=!invalid.length;
        save.disabled=!state.ready||!!invalid.length||state.saving;
        $('load-monthly-attendance-btn').disabled=state.saving;
        save.textContent=state.saving?'Saving…':'Save monthly attendance';
        $('monthly-save-status').textContent=(state.saving?'Saving attendance…':!state.ready?'Load attendance to enable saving.':invalid.length?`Save unavailable: ${invalid.length} invalid cells.`:changes?`${changes} unsaved changes`:'All changes saved')+(state.lastSave?` · Last saved ${state.lastSave}`:'');
        $('monthly-undo').disabled=!state.undo||state.saving;$('monthly-redo').disabled=!state.redo||state.saving;
        $('monthly-bulk-open').disabled=!state.ready||state.saving;if(copy)copy.disabled=!state.ready||state.saving;
        $('monthly-color-legend').textContent=`Below ${state.threshold}%: low · ${state.threshold<90?`${state.threshold}–90%: watch · `:''}≥ ${Math.max(90,state.threshold)}%: on track · Blue underline: edited · Gray: future / unrecorded. Recorded zero days remain 0.`;
        const heatmapHelp=panel.querySelector('.heatmap-panel .helper');if(heatmapHelp)heatmapHelp.textContent=$('monthly-color-legend').textContent;
        card.setAttribute('aria-label',`Filter students below ${state.threshold}% attendance`);
        count();
    }
    return {update,render,focus,count,preview:()=>open(true),clear:()=>{selected.clear();pending=[];dialog.close();}};
}
