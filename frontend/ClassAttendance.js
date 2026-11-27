import {installWorkingDayUsability} from './class-attendance-usability.mjs';
import {installEnhancements} from './class-attendance-enhancements.mjs';
import {comparableDay} from './class-attendance-tools.mjs';
import { apiClient, showToast } from './common/common.js';
import { MONTHS, scopeKey, recordKey, dateKey, yearMonths, effectiveDay, calendarTotals, effectiveMonth, monthlyIssue } from './class-attendance-domain.mjs';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const institute = {course:'',section:''};
const icons = {working:'circle-check',holiday:'umbrella',unmarked:'circle'};
const icon = name => `<span data-icon="${name}"></span>`;
const fmt = value => value == null ? '—' : Number(value).toLocaleString('en', {maximumFractionDigits:2});
const state = {tab:'day',academicYear:'',startMonth:6,monthIndex:0,scope:'all',classes:[],selectedClasses:[],sections:{},months:[],days:new Map(),monthly:new Map(),pendingDays:new Map(),pendingMonths:new Map(),originalDays:new Map(),originalMonths:new Map(),checked:new Set(),selectedDate:'',loaded:false,busy:false,canEdit:false,cache:new Map()};
function paintIcons(root=document) {root.querySelectorAll('[data-icon]').forEach(node=>node.style.setProperty('--icon',`url("vendor/icons/lucide/icons/${node.dataset.icon}.svg")`));}
function targets() {
    if(state.scope==='all')return [institute];
    if(state.scope==='selected')return state.selectedClasses.map(course=>({course,section:''}));
    const [type, ci, si] = state.scope.split(':');
    const course=state.classes[Number(ci)];
    return course?[{course,section:type==='s'?(state.sections[course]||[])[Number(si)]||'':''}]:[];
}
const primary = () => targets()[0] || institute;
function scopeLabel() {const scopes=targets();return state.scope==='all'?'All Classes · Institute Default':state.scope==='selected'?`${scopes.length} Selected Classes`:scopes[0]?`${scopes[0].course}${scopes[0].section?' · '+scopes[0].section:''}`:'Choose Classes';}
const dirty = () => state.pendingDays.size + state.pendingMonths.size;
function feedback(message='', error=false) {$('calendar-feedback').hidden=!message;$('calendar-feedback').classList.toggle('error',error);$('calendar-feedback').textContent=message;}
function canWrite() {return state.loaded && state.canEdit && !state.busy && targets().length>0;}
function controls() {
    const write=canWrite();
    document.querySelectorAll('[data-bulk],[data-quick],[data-choose-scope],#copy-previous,#auto-calculate,#apply-day,#restore-defaults,#more-actions').forEach(button=>button.disabled=!write);
    $('save-calendar').disabled=!write || !(state.tab==='day'?state.pendingDays.size:state.pendingMonths.size);
    ['academic-year','apply-scope','calendar-month','selected-classes','previous-month','next-month'].forEach(id=>$(id).disabled=state.busy||!state.loaded);
    $('day-form').querySelectorAll('input,select').forEach(input=>input.disabled=!write);
    document.querySelectorAll('.month-value').forEach(input=>input.disabled=!write);
    document.querySelectorAll('[data-tab]').forEach(button=>button.disabled=state.busy);
    $('selected-class-picker').hidden=state.scope!=='selected';
    $('save-state').textContent=state.busy?'Loading / saving…':!state.loaded?'Calendar unavailable — retry above.':!state.canEdit?'Read-only · administrator access is required to edit.':dirty()?`${state.pendingDays.size} date changes · ${state.pendingMonths.size} monthly changes · Unsaved`:'All changes saved';
    if(targets().length>1)$('save-state').textContent+=` · Preview: ${primary().course}; edits apply to all selected classes.`;
    $('save-state').classList.toggle('dirty',!!dirty());
    $('class-attendance').classList.toggle('ca-loading',state.busy&&!state.loaded);
}
function dialog(title, html, onApply, applyLabel='Apply to Draft') {
    $('dialog-title').textContent=title;$('dialog-body').innerHTML=html;$('dialog-apply').textContent=applyLabel;
    const element=$('action-dialog');element.returnValue='';paintIcons(element);element.showModal();
    $('dialog-apply').disabled=false;
    element.querySelector('form').onchange=null;
    element.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const apply=event.submitter?.value==='apply';
        element.close(apply?'apply':'cancel');
        if(apply)onApply();
    };
}
function populateScopes() {
    $('apply-scope').innerHTML='<option value="all">All Classes (Institute)</option><option value="selected">Selected Classes…</option>'+state.classes.map((course,i)=>`<option value="c:${i}">${esc(course)}</option>`+(state.sections[course]||[]).map((section,j)=>`<option value="s:${i}:${j}">${esc(course)} · ${esc(section)}</option>`).join('')).join('');
    $('selected-classes').innerHTML=state.classes.map(course=>`<option value="${esc(course)}">${esc(course)}</option>`).join('');
}
function fromWorkspace(data) {return {days:new Map(data.days.map(row=>[recordKey(row,row.on_date),row])),monthly:new Map(data.monthly.map(row=>[recordKey(row,row.column),row]))};}
async function fetchYear(year, fresh=false) {
    if(!fresh&&state.cache.has(year))return state.cache.get(year);
    const data=await apiClient.get(`/institute-working-days/workspace?${new URLSearchParams({academic_year:year,start_month:state.startMonth})}`,{fresh:true});
    state.cache.set(year,data);return data;
}
async function loadYear(year) {
    state.busy=true;controls();feedback();
    try {
        const data=await fetchYear(year,true), maps=fromWorkspace(data);
        state.academicYear=year;state.days=maps.days;state.monthly=maps.monthly;state.months=yearMonths(year,state.startMonth);
        state.originalDays=structuredClone(state.days);state.originalMonths=structuredClone(state.monthly);
        state.canEdit=data.can_edit;state.loaded=true;state.checked.clear();
        const today=new Date(),current=state.months.findIndex(m=>m.year===today.getFullYear()&&m.month===today.getMonth()+1);
        state.monthIndex=current<0?0:current;const m=state.months[state.monthIndex];state.selectedDate=dateKey(m.year,m.month,1);
        $('calendar-month').innerHTML=state.months.map((month,i)=>`<option value="${i}">${esc(month.label)}</option>`).join('');
        $('academic-year').value=year;
    } catch(error) {
        feedback(`${error.message || 'Calendar request failed.'} No records were changed. Use Retry to load again.`,true);
        const retry=document.createElement('button');retry.textContent='Retry';retry.addEventListener('click',()=>loadYear(year));$('calendar-feedback').append(retry);
    } finally {state.busy=false;render();}
}
function stageDay(scope,date,row,restore=false) {
    const key=recordKey(scope,date);
    if(restore || (row.status==='unmarked'&&!scope.course))state.days.delete(key);
    else state.days.set(key,{...row,...scope,on_date:date});
    state.pendingDays.set(key,{...scope,...row,on_date:date,restore});
}
function stageMonth(scope,month,row,restore=false) {
    row={working:row.working,holidays:row.holidays??null,hours:row.hours??null,review_note:row.review_note||''};
    const key=recordKey(scope,month.column);
    if(scope.course&&!scope.section){
        for(const [pendingKey,pending] of state.pendingMonths)if(pending.course===scope.course&&pending.section&&pending.column===month.column)state.pendingMonths.delete(pendingKey);
        for(const section of state.sections[scope.course]||[]){
            const sectionScope={course:scope.course,section}, sectionKey=recordKey(sectionScope,month.column);
            if(!restore)state.monthly.set(sectionKey,{...row,...sectionScope,column:month.column,source:'manual'});
        }
        for(const [otherKey,other] of state.monthly)if(other.course===scope.course&&other.section&&other.column===month.column){
            if(restore)state.monthly.delete(otherKey);
            else state.monthly.set(otherKey,{...other,...row,source:'manual'});
        }
    }
    if(restore)state.monthly.delete(key);
    else state.monthly.set(key,{...row,...scope,column:month.column,source:scope.course&&!scope.section?'draft-class':'manual'});
    state.pendingMonths.set(key,{...scope,...row,year:month.year,month:month.month,column:month.column,restore});
}
function summary(scope,annual=false) {
    const months=annual?state.months:[state.months[state.monthIndex]];
    const result={working:0,holidays:0,unmarked:0,hours:0,override:false};
    for(const month of months) {const row=annual?effectiveMonth(state.monthly,state.days,scope,month):calendarTotals(state.days,scope,month);result.working+=row.working;result.holidays+=row.holidays;result.unmarked+=row.unmarked;if(row.hours==null)result.hours=null;else if(result.hours!=null)result.hours+=row.hours;if(annual&&row.manual&&!row.inherited)result.override=true;}
    if(!annual)result.override=[...state.days.values()].some(row=>row.course===scope.course && (row.section||'')===(scope.section||'') && !!row.course && row.on_date.startsWith(dateKey(months[0].year,months[0].month,1).slice(0,7)));
    return result;
}
function renderMetrics() {
    if(!state.months.length)return;
    const total=summary(primary(),state.tab==='month');
    const cards=[['working','calendar-check','Working Days',total.working],['holidays','umbrella','Holidays',total.holidays],['unmarked','calendar-minus','Unmarked',total.unmarked],['classes','layers','Total Classes',state.scope==='all'?state.classes.length:targets().length]];
    $('dashboard-metrics').innerHTML=cards.map(([kind,name,label,value])=>`<div class="ca-metric ${kind}">${icon(name)}<div><small>${label}</small><strong>${fmt(value)}</strong></div></div>`).join('');
    $('dashboard-metrics').title=`${scopeLabel()} · ${state.tab==='month'?'Academic year':'Selected month'}${targets().length>1?' · Metrics show the first selected class; class breakdown below.':''}`;
}
function renderClassSummary(id,annual=false) {
    if(!state.months.length)return;
    const totals=state.classes.map((course,i)=>{
        const scopes=[{course,section:'',value:'c:'+i}];
        (state.sections[course]||[]).forEach((section,j)=>{
            const hasOverrides=annual?[...state.monthly.values()].some(row=>row.course===course&&row.section===section):[...state.days.values()].some(row=>row.course===course&&row.section===section&&row.on_date.startsWith(dateKey(state.months[state.monthIndex].year,state.months[state.monthIndex].month,1).slice(0,7)));
            if(hasOverrides)scopes.push({course,section,value:`s:${i}:${j}`});
        });
        return scopes.map(scope=>{const row=summary(scope,annual);return `<tr><td><button data-summary-scope="${scope.value}">${esc(course)}${scope.section?' · '+esc(scope.section):''}</button><small>${row.override?'Class / section override':scope.section?'Inherited calendar':'Institute base calendar'}</small></td><td>${fmt(row.working)}</td><td>${fmt(row.holidays)}</td><td>${fmt(row.hours)}</td></tr>`;}).join('');
    }).join('');
    const instituteTotal=summary(institute,annual);
    $(id).innerHTML=`<table><thead><tr><th>Class / Course</th><th>Working</th><th>Holidays</th><th>Hours</th></tr></thead><tbody>${totals || '<tr><td colspan="4">No classes configured.</td></tr>'}</tbody><tfoot><tr><td>Institute Default</td><td>${fmt(instituteTotal.working)}</td><td>${fmt(instituteTotal.holidays)}</td><td>${fmt(instituteTotal.hours)}</td></tr></tfoot></table><p class="ca-help">Institute totals are not multiplied by class count. Click a class to edit its calendar.</p>`;
}
function renderCalendar() {
    const month=state.months[state.monthIndex];if(!month)return;
    const scope=primary(), totals=calendarTotals(state.days,scope,month);
    $('month-heading').textContent=month.label;
    $('day-summary-title').textContent=`Monthly Summary · ${month.label}`;
    $('month-summary').innerHTML=`<span class="ca-pill working">Working: ${fmt(totals.working)}</span><span class="ca-pill holiday">Holidays: ${fmt(totals.holidays)}</span><span class="ca-pill">Unmarked: ${fmt(totals.unmarked)}</span><span class="ca-pill">Hours: ${fmt(totals.hours)}</span>`;
    const offset=new Date(month.year,month.month-1,1).getDay();
    $('calendar-grid').innerHTML='<span aria-hidden="true"></span>'.repeat(offset)+Array.from({length:month.max_days},(_,i)=>{
        const date=dateKey(month.year,month.month,i+1),row=effectiveDay(state.days,scope,date),label=row.status==='working'?'Working':row.status==='holiday'?'Holiday':'Unmarked';
        const other=targets().slice(1).some(target=>comparableDay(effectiveDay(state.days,target,date))!==comparableDay(row));
        const detail=row.status==='working'?`${row.hours==null?'Hours not set':fmt(row.hours)+' h'}${row.periods==null?'':' · '+row.periods+' periods'}`:row.note||'';
        const title=`${date}: ${label}. ${detail}${row.override?' · Class override':''}${other?' · Selected classes differ':''}`;
        return `<button type="button" class="ca-day ${row.status} ${date===state.selectedDate?'selected':''}" data-date="${date}" aria-pressed="${date===state.selectedDate}" aria-label="${esc(title)}" title="${esc(title)}"><strong>${i+1}</strong><span class="ca-day-status">${icon(icons[row.status])}${other?'Mixed':label}</span><small>${esc(detail)}</small>${row.override?'<i class="ca-override" aria-label="Class override"></i>':''}</button>`;
    }).join('');
}
function populateEditor() {
    if(!state.selectedDate)return;
    const row=effectiveDay(state.days,primary(),state.selectedDate);
    $('day-date').value=state.selectedDate;
    document.querySelector(`[name="day-status"][value="${row.status}"]`).checked=true;
    $('day-hours').value=row.hours??'';$('day-periods').value=row.periods??'';$('day-note').value=row.note||'';
    $('holiday-type').value=row.holiday_type||'Institute';$('day-start').value=row.start_time||'';$('day-end').value=row.end_time||'';
    $('editor-scope').textContent=scopeLabel();$('day-origin').textContent=row.override?'Class-specific override':primary().course?'Inherited institute calendar':'Institute default';
    $('date-validation').textContent='';toggleStatus();
}
function toggleStatus() {const status=document.querySelector('[name="day-status"]:checked').value;$('working-fields').hidden=status!=='working';$('holiday-fields').hidden=status!=='holiday';$('note-label').textContent=status==='holiday'?'Holiday Name / Description':'Remarks';}
function renderMatrix() {
    if(!state.months.length)return;
    const scope=primary();
    $('matrix-title').textContent=`Month Wise Working Days — ${scopeLabel()}`;
    $('monthly-matrix').innerHTML=state.months.map((month,index)=>{
        const row=effectiveMonth(state.monthly,state.days,scope,month),issue=monthlyIssue(row,month),modified=targets().some(scope=>state.pendingMonths.has(recordKey(scope,month.column)));
        const status=issue?'issue':row.manual||row.unmarked===0?'configured':row.working||row.holidays?'partial':'';
        return `<tr data-month-index="${index}" class="${status} ${modified?'modified':''} ${state.checked.has(index)?'selected':''}"><td><input class="month-select" type="checkbox" data-index="${index}" aria-label="Select ${month.label}" ${state.checked.has(index)?'checked':''}></td><td><span class="month-label">${icon('calendar-days')}${month.label}<i class="ca-dot"></i></span><small class="ca-reconcile">${row.manual?`${esc(row.source==='legacy'?'Existing monthly count':row.inherited?'Inherited monthly override':'Monthly override')}`:'From calendar'}${row.sectionAggregate?' · Section maximum':''}</small><span class="ca-reconcile" data-reconcile="${index}"></span></td><td><input type="number" class="month-value" data-index="${index}" data-field="working" min="0" max="${month.max_days}" step="0.5" value="${row.working}" aria-label="Working days ${month.label}" ${canWrite()?'':'disabled'}></td><td><input type="number" class="month-value" data-index="${index}" data-field="holidays" min="0" max="${month.max_days}" step="0.5" value="${row.holidays}" aria-label="Holidays ${month.label}" ${canWrite()?'':'disabled'}></td><td>${month.max_days}</td><td><input type="number" class="month-value" data-index="${index}" data-field="hours" min="0" max="${month.max_days*24}" step="0.25" value="${row.hours??''}" placeholder="Not set" aria-label="Working hours ${month.label}" ${canWrite()?'':'disabled'}></td><td data-unmarked="${index}">${fmt(row.unmarked)}</td></tr>`;
    }).join('');
    updateMonthlyTotals();
}
function updateMonthlyTotals() {
    if(!state.months.length)return;
    const totals={working:0,holidays:0,days:0,hours:0,unmarked:0};
    state.months.forEach((month,index)=>{
        const row=effectiveMonth(state.monthly,state.days,primary(),month),issue=monthlyIssue(row,month);
        totals.working+=row.working;totals.holidays+=row.holidays;totals.days+=month.max_days;totals.unmarked+=row.unmarked;if(row.hours==null)totals.hours=null;else if(totals.hours!=null)totals.hours+=Number(row.hours);
        const element=document.querySelector(`[data-reconcile="${index}"]`);
        if(element)element.innerHTML=issue?esc(issue):row.manual&&row.difference?`Monthly: ${fmt(row.working)} · Calendar: ${row.calendar.working} · Difference: ${fmt(row.difference)}<br><button data-review="${index}">Review Calendar</button> · <button data-recalculate="${index}">Recalculate</button>`:row.hours==null&&row.calendar.missingHours?`${row.calendar.missingHours} working dates have no hours recorded`:'';
        const unmarked=document.querySelector(`[data-unmarked="${index}"]`);if(unmarked)unmarked.textContent=fmt(row.unmarked);
        const tr=document.querySelector(`tr[data-month-index="${index}"]`);if(tr){tr.classList.toggle('issue',!!issue);tr.querySelectorAll('.month-value').forEach(input=>input.setAttribute('aria-invalid',String(!!issue)));}
    });
    $('matrix-totals').innerHTML=`<tr><td></td><td>Total</td><td>${fmt(totals.working)}</td><td>${fmt(totals.holidays)}</td><td>${totals.days}</td><td>${fmt(totals.hours)}</td><td>${fmt(totals.unmarked)}</td></tr>`;
    $('annual-total').textContent=`Total Working Days: ${fmt(totals.working)}`;
    $('selection-count').textContent=`${state.checked.size} month${state.checked.size===1?'':'s'} selected · ${scopeLabel()}`;
    $('select-all-months').checked=state.checked.size===12;
    $('select-all-months').indeterminate=state.checked.size>0&&state.checked.size<12;
}
function render(options={}) {
    $('day-view').hidden=state.tab!=='day';$('month-view').hidden=state.tab!=='month';$('month-control').hidden=state.tab!=='day';$('auto-calculate').hidden=state.tab!=='month';
    $('copy-label').textContent=state.tab==='day'?'Copy Previous Month':'Copy Previous Year';$('save-label').textContent=state.tab==='day'?'Save Month':'Save Working Days';
    document.querySelectorAll('[data-tab]').forEach(button=>button.setAttribute('aria-selected',String(button.dataset.tab===state.tab)));
    $('calendar-month').value=state.monthIndex;$('apply-scope').value=state.scope;
    $('monthly-scope-label').textContent=scopeLabel();
    document.querySelectorAll('[data-choose-scope]').forEach(button=>button.classList.toggle('active',button.dataset.chooseScope===state.scope));
    if(state.loaded){renderCalendar();if(!options.keepEditor)populateEditor();if(!options.keepMatrix)renderMatrix();else updateMonthlyTotals();renderMetrics();renderClassSummary('day-class-summary');renderClassSummary('month-class-summary',true);}
    controls();paintIcons();
}
function currentDates() {const m=state.months[state.monthIndex];return Array.from({length:m.max_days},(_,i)=>dateKey(m.year,m.month,i+1));}
function markBulk(kind) {
    if(!canWrite())return;
    const dates=currentDates().filter(date=>{const weekday=new Date(date+'T12:00:00').getDay();return kind==='weekdays'?weekday>0&&weekday<6:kind==='weekends'?weekday===0||weekday===6:kind==='sundays'?weekday===0:kind==='alternate'?weekday===6&&[2,4].includes(Math.ceil(Number(date.slice(-2))/7)):true;});
    const status=['weekends','holiday','sundays','alternate'].includes(kind)?'holiday':kind==='clear'?'unmarked':'working';
    const holidays=targets().reduce((sum,scope)=>sum+dates.filter(date=>effectiveDay(state.days,scope,date).status==='holiday').length,0);
    dialog('Apply Calendar Changes',`<p><strong>${dates.length} dates</strong> per scope will become <strong>${status==='working'?'Working Days':status==='holiday'?'Holidays':'Unmarked'}</strong> for ${esc(scopeLabel())}.</p>${status==='working'?'<label>Working Hours (leave blank for not set)<input id="bulk-hours" type="number" min="0" max="24" step="0.25"></label><label>Periods (optional)<input id="bulk-periods" type="number" min="0" max="24" step="1"></label>':''}${holidays?`<p>${holidays} existing holiday entries are affected. Applying will replace their status and details.</p>`:''}<p>These changes remain a draft until saved.</p>`,()=>{
        const hours=status==='working'&&$('bulk-hours').value!==''?Number($('bulk-hours').value):status==='working'?null:0;
        const periods=status==='working'&&$('bulk-periods').value!==''?Number($('bulk-periods').value):status==='working'?null:0;
        for(const scope of targets())for(const date of dates)stageDay(scope,date,{status,hours,periods,note:'',holiday_type:'Institute'});
        render();
    });
}
function weeklyTemplate() {
    const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    dialog('Weekly Template',`<p>Choose working weekdays and their hours. Unchecked weekdays become holidays. Applies to ${currentDates().length} dates per scope; existing manual holidays will be replaced.</p><div class="ca-template-row"><strong>Working</strong><strong>Hours</strong><strong>Periods</strong></div>`+weekdays.map((name,i)=>`<div class="ca-template-row"><label><input type="checkbox" id="template-day-${i}" ${i>0&&i<6?'checked':''}>${name.slice(0,3)}</label><input id="template-hours-${i}" type="number" min="0" max="24" step="0.25" placeholder="Not set" aria-label="${name} hours"><input id="template-periods-${i}" type="number" min="0" max="24" step="1" placeholder="Not set" aria-label="${name} periods"></div>`).join('')+'<label>Saturday rule<select id="saturday-rule"><option value="template">Use Saturday template</option><option value="alternate">Second and fourth Saturdays are holidays</option></select></label><label>Other action<select id="template-mode"><option value="weekly">Apply weekly template</option><option value="hours">Set hours on existing working dates only</option><option value="sundays">Only mark Sundays as holidays</option><option value="alternate">Only mark alternate Saturdays as holidays</option></select></label>',()=>{
        const mode=$('template-mode').value;
        if(mode==='sundays'||mode==='alternate'){setTimeout(()=>markBulk(mode),0);return;}
        for(const scope of targets())for(const date of currentDates()){
            const weekday=new Date(date+'T12:00:00').getDay(),previous=effectiveDay(state.days,scope,date);
            if(mode==='hours'&&previous.status!=='working')continue;
            const alternate=weekday===6&&[2,4].includes(Math.ceil(Number(date.slice(-2))/7))&&$('saturday-rule').value==='alternate';
            const working=mode==='hours'||($('template-day-'+weekday).checked&&!alternate);
            const rawHours=$('template-hours-'+weekday).value,rawPeriods=$('template-periods-'+weekday).value;
            stageDay(scope,date,{status:working?'working':'holiday',hours:working?(rawHours===''?null:Number(rawHours)):0,periods:working?(rawPeriods===''?null:Number(rawPeriods)):0,note:mode==='hours'?previous.note||'':'',holiday_type:'Institute'});
        }
        render();
    });
}
function restoreDays() {if(!primary().course)return feedback('Institute defaults are already selected. Choose a class to restore inherited values.');dialog('Restore Institute Calendar',`<p>Remove ${currentDates().length} date overrides per selected scope and inherit institute values. Student attendance stays unchanged.</p>`,()=>{for(const scope of targets())for(const date of currentDates())stageDay(scope,date,{status:'unmarked'},true);render();});}
function selectedMonths() {return [...state.checked].sort((a,b)=>a-b);}
function quick(kind,only) {
    if(!canWrite())return;
    const indices=only??selectedMonths();
    if(!indices.length)return feedback('Select one or more months in the matrix first.');
    const preview=`${indices.length} selected months · ${esc(scopeLabel())}`;
    if(kind==='reset')return dialog('Reset Unsaved Monthly Changes',`<p>${preview}. Restore the last loaded values for these months.</p>`,()=>{for(const scope of targets())for(const i of indices){const key=recordKey(scope,state.months[i].column),row=state.originalMonths.get(key);if(row)state.monthly.set(key,structuredClone(row));else state.monthly.delete(key);if(scope.course&&!scope.section){for(const [otherKey,other] of state.monthly)if(other.course===scope.course&&other.section&&other.column===state.months[i].column)state.monthly.delete(otherKey);for(const [otherKey,other] of state.originalMonths)if(other.course===scope.course&&other.section&&other.column===state.months[i].column)state.monthly.set(otherKey,structuredClone(other));for(const [pendingKey,pending] of state.pendingMonths)if(pending.course===scope.course&&pending.section&&pending.column===state.months[i].column)state.pendingMonths.delete(pendingKey);}state.pendingMonths.delete(key);}render();});
    let content=`<p>${preview}. Existing monthly values will be replaced after you save.</p>`;
    if(kind==='same')content+='<label>Working Days<input id="same-days" type="number" min="0" max="31" step="0.5" required></label><label>Total Working Hours (optional)<input id="same-hours" type="number" min="0" max="744" step="0.25"></label><p>Holiday counts stay unchanged. No dates will be created.</p>';
    if(kind==='copy')content+='<label>Copy From<select id="source-month">'+state.months.map((m,i)=>`<option value="${i}">${m.label}</option>`).join('')+'</select></label>';
    if(kind==='auto')content+='<p>Use actual date-level working days, holidays and hours. Unmarked dates stay unmarked, and missing hours remain unknown. This explicitly replaces manual monthly overrides.</p>';
    if(kind==='restore')content+='<p>Restore inherited institute / calendar totals. The previous monthly values are retained in the master’s change history.</p>';
    dialog(kind==='auto'?'Calculate From Calendar':kind==='clear'?'Clear Selected Monthly Totals':kind==='restore'?'Restore Institute Monthly Defaults':kind==='copy'?'Copy Month':'Set Same Working Days',content,()=>{
        const changes=[];
        for(const scope of targets())for(const i of indices){const month=state.months[i],old=effectiveMonth(state.monthly,state.days,scope,month);let row;
            if(kind==='same')row={working:Number($('same-days').value),holidays:old.holidays,hours:$('same-hours').value===''?null:Number($('same-hours').value)};
            else if(kind==='copy'){const source=effectiveMonth(state.monthly,state.days,scope,state.months[Number($('source-month').value)]);row={working:source.working,holidays:source.holidays,hours:source.hours};}
            else if(kind==='auto')row=calendarTotals(state.days,scope,month);
            else row={working:0,holidays:0,hours:null};
            const issue=kind==='restore'?'':monthlyIssue(row,month);if(issue)return feedback(`${month.label}: ${issue}`,true);
            changes.push({scope,month,row});
        }
        changes.forEach(({scope,month,row})=>stageMonth(scope,month,row,kind==='restore'));render();
    });
}
function previousYear(year) {const first=Number(year.slice(0,4))-1;return /^\d{4}-\d{2}$/.test(year)?`${first}-${String(first+1).slice(-2)}`:`${first}-${first+1}`;}
async function copyPrevious() {
    if(!canWrite())return;
    const month=state.months[state.monthIndex];
    let year=state.academicYear,index=state.monthIndex-1;
    if(state.tab==='month'||index<0){year=previousYear(year);if(index<0)index=11;}
    state.busy=true;controls();
    try{
        const source=year===state.academicYear?{days:state.days,monthly:state.monthly}:fromWorkspace(await fetchYear(year)),sourceMonths=yearMonths(year,state.startMonth);
        if(state.tab==='day'){
            const previous=sourceMonths[index];
            dialog('Copy Previous Month',`<p>Copy ${esc(previous.label)} date statuses by day number into ${esc(month.label)} for ${esc(scopeLabel())}. Extra dates stay unmarked. Existing holidays will be replaced.</p>`,()=>{
                for(const scope of targets())for(let day=1;day<=month.max_days;day++){const row=day<=previous.max_days?effectiveDay(source.days,scope,dateKey(previous.year,previous.month,day)):{status:'unmarked'};stageDay(scope,dateKey(month.year,month.month,day),{status:row.status,hours:row.hours??null,periods:row.periods??null,note:row.note||'',holiday_type:row.holiday_type||'Institute',start_time:row.start_time||null,end_time:row.end_time||null});}render();
            });
        }else{
            const indices=state.checked.size?selectedMonths():state.months.map((_,i)=>i);
            dialog('Copy Previous Academic Year',`<p>Copy ${indices.length} monthly totals from ${esc(year)} for ${esc(scopeLabel())}. No detailed dates will be created. Existing monthly values will be replaced.</p>`,()=>{
                const changes=[];
                for(const scope of targets())for(const i of indices){const row=effectiveMonth(source.monthly,source.days,scope,sourceMonths[i]);const issue=monthlyIssue(row,state.months[i]);if(issue)return feedback(`${state.months[i].label}: ${issue}`,true);changes.push({scope,month:state.months[i],row});}
                changes.forEach(({scope,month,row})=>stageMonth(scope,month,row));render();
            });
        }
    }catch(error){feedback(error.message,true);}finally{state.busy=false;controls();}
}
async function save() {
    if(!canWrite())return;
    const isDays=state.tab==='day',pending=isDays?state.pendingDays:state.pendingMonths;
    if(!pending.size)return;
    if(!isDays){for(const row of pending.values()){const month=state.months.find(m=>m.column===row.column),issue=row.restore?'':monthlyIssue(row,month);if(issue)return feedback(`${month.label}: ${issue}`,true);}}
    const perform=async()=>{
        state.busy=true;controls();feedback();
        try{
            const byScope=new Map();
            for(const [key,row] of pending){const id=scopeKey(row)+'|'+(isDays&&row.restore?'restore':'save');if(!byScope.has(id))byScope.set(id,{scope:{course:row.course,section:row.section},restore:!!row.restore,rows:[],keys:[]});const {course,section,column,source,calendar,inherited,difference,manual,knownHours,missingHours,unmarked,sectionAggregate,...entry}=row;byScope.get(id).rows.push(entry);byScope.get(id).keys.push(key);}
            const groups=new Map();
            for(const item of byScope.values()){const signature=JSON.stringify([item.restore,item.rows]);if(!groups.has(signature))groups.set(signature,{...item,scopes:[],keys:[]});groups.get(signature).scopes.push(item.scope);groups.get(signature).keys.push(...item.keys);}
            for(const group of groups.values()){
                const payload={academic_year:state.academicYear,start_month:state.startMonth,scopes:group.scopes};
                if(isDays){payload.days=group.rows.map(({restore,...row})=>row);payload.restore=group.restore;}else payload.months=group.rows;
                await apiClient.post('/institute-working-days/workspace/'+(isDays?'days':'months'),payload);
                for(const key of group.keys){const change=pending.get(key);pending.delete(key);const current=(isDays?state.days:state.monthly).get(key),original=isDays?state.originalDays:state.originalMonths;if(current)original.set(key,structuredClone(current));else original.delete(key);if(!isDays&&change.course&&!change.section){for(const [otherKey,other] of original)if(other.course===change.course&&other.section&&other.column===change.column)original.delete(otherKey);for(const [otherKey,other] of state.monthly)if(other.course===change.course&&other.section&&other.column===change.column)original.set(otherKey,structuredClone(other));}}
            }
            state.cache.delete(state.academicYear);showToast(isDays?'Calendar changes saved':'Monthly working days saved','success');
        }catch(error){feedback(`${error.message || 'Save failed'}. Unsaved entries are kept for retry.`,true);}finally{state.busy=false;render();}
    };
    if(!isDays)dialog('Save Working Day Totals',`<p>Save ${pending.size} monthly entries. Class-specific counts use the existing working-day master and may change attendance percentages in reports. Student present-day records will not be changed.</p><p>Manual overrides are retained even when detailed calendar totals differ.</p>`,perform,'Save Working Days');else await perform();
}
// Drafts stay in memory across tabs, months and scopes.
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{state.tab=button.dataset.tab;render();}));
$('apply-scope').addEventListener('change',()=>{state.scope=$('apply-scope').value;render();});
$('selected-classes').addEventListener('change',()=>{state.selectedClasses=[...$('selected-classes').selectedOptions].map(option=>option.value);render();});
$('calendar-month').addEventListener('change',()=>{state.monthIndex=Number($('calendar-month').value);const m=state.months[state.monthIndex];state.selectedDate=dateKey(m.year,m.month,1);render();});
for(const [id,offset] of [['previous-month',-1],['next-month',1]])$(id).addEventListener('click',()=>{state.monthIndex=(state.monthIndex+offset+12)%12;const m=state.months[state.monthIndex];state.selectedDate=dateKey(m.year,m.month,1);render();});
$('academic-year').addEventListener('change',()=>{const year=$('academic-year').value;if(dirty()){ $('academic-year').value=state.academicYear;dialog('Switch Academic Year', '<p>Unsaved daily and monthly drafts will be discarded. Save them first to keep the changes.</p>',()=>{state.pendingDays.clear();state.pendingMonths.clear();loadYear(year);},'Discard and Switch');}else loadYear(year);});
$('calendar-grid').addEventListener('click',event=>{const button=event.target.closest('[data-date]');if(!button)return;state.selectedDate=button.dataset.date;renderCalendar();populateEditor();paintIcons();$('date-editor').classList.add('mobile-open');});
$('calendar-grid').addEventListener('keydown',event=>{const offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];if(!offset)return;const button=event.target.closest('[data-date]');if(!button)return;event.preventDefault();const day=Number(button.dataset.date.slice(-2))+offset,m=state.months[state.monthIndex];if(day<1||day>m.max_days)return;state.selectedDate=dateKey(m.year,m.month,day);renderCalendar();populateEditor();paintIcons();document.querySelector(`[data-date="${state.selectedDate}"]`).focus();});
$('close-editor').addEventListener('click',()=>$('date-editor').classList.remove('mobile-open'));
document.querySelectorAll('[name="day-status"]').forEach(input=>input.addEventListener('change',toggleStatus));
$('day-date').addEventListener('change',()=>{const m=state.months[state.monthIndex];if(!$('day-date').value.startsWith(dateKey(m.year,m.month,1).slice(0,7)))return $('date-validation').textContent='Choose a date in the selected month.';state.selectedDate=$('day-date').value;renderCalendar();populateEditor();paintIcons();});
$('day-form').addEventListener('submit',event=>{
    event.preventDefault();if(!canWrite())return;
    const status=document.querySelector('[name="day-status"]:checked').value,date=$('day-date').value,m=state.months[state.monthIndex];
    if(!date.startsWith(dateKey(m.year,m.month,1).slice(0,7)))return $('date-validation').textContent='Choose a date in the selected month.';
    const hours=status==='working'?($('day-hours').value===''?null:Number($('day-hours').value)):0,periods=status==='working'?($('day-periods').value===''?null:Number($('day-periods').value)):0;
    const start_time=status==='working'?$('day-start').value||null:null,end_time=status==='working'?$('day-end').value||null:null;
    if(start_time&&end_time&&end_time<=start_time)return $('date-validation').textContent='End time must be after start time.';
    const row={status,hours,periods,note:$('day-note').value.trim(),holiday_type:$('holiday-type').value,start_time,end_time};
    const apply=()=>{for(const scope of targets())stageDay(scope,date,row);state.selectedDate=date;render();$('date-editor').classList.remove('mobile-open');};
    if(status==='working'&&targets().some(scope=>effectiveDay(state.days,scope,date).status==='holiday'))dialog('Replace Existing Holiday',`<p>Replace the existing holiday on ${esc(date)} with a working day for ${esc(scopeLabel())}?</p>`,apply);else apply();
});
document.querySelectorAll('[data-bulk]').forEach(button=>button.addEventListener('click',()=>markBulk(button.dataset.bulk)));
$('more-actions').addEventListener('click',weeklyTemplate);$('restore-defaults').addEventListener('click',restoreDays);
$('copy-previous').addEventListener('click',copyPrevious);$('save-calendar').addEventListener('click',save);
$('auto-calculate').addEventListener('click',()=>quick('auto',state.checked.size?selectedMonths():state.months.map((_,i)=>i)));
document.querySelectorAll('[data-quick]').forEach(button=>button.addEventListener('click',()=>quick(button.dataset.quick)));
document.querySelectorAll('[data-choose-scope]').forEach(button=>button.addEventListener('click',()=>{state.scope=button.dataset.chooseScope;render();}));
for(const id of ['day-class-summary','month-class-summary'])$(id).addEventListener('click',event=>{const button=event.target.closest('[data-summary-scope]');if(button){state.scope=button.dataset.summaryScope;render();}});
$('select-all-months').addEventListener('change',()=>{state.checked=$('select-all-months').checked?new Set(state.months.map((_,i)=>i)):new Set();renderMatrix();paintIcons();});
$('monthly-matrix').addEventListener('change',event=>{if(event.target.matches('.month-select')){const index=Number(event.target.dataset.index);if(event.target.checked)state.checked.add(index);else state.checked.delete(index);renderMatrix();paintIcons();}});
$('monthly-matrix').addEventListener('input',event=>{
    const input=event.target;if(!input.matches('.month-value')||!canWrite())return;
    const index=Number(input.dataset.index),month=state.months[index],field=input.dataset.field,value=input.value===''&&field==='hours'?null:Number(input.value);
    for(const scope of targets()){const old=effectiveMonth(state.monthly,state.days,scope,month);const hours=field==='working'&&value>0&&old.working===0&&!old.manual?null:old.hours;stageMonth(scope,month,{working:old.working,holidays:old.holidays,hours,[field]:value});}if(field==='working'){const hoursInput=document.querySelector(`.month-value[data-index="${index}"][data-field="hours"]`);if(hoursInput)hoursInput.value=effectiveMonth(state.monthly,state.days,primary(),month).hours??'';}
    input.closest('tr').classList.add('modified');render({keepMatrix:true,keepEditor:true});
});
$('monthly-matrix').addEventListener('keydown',event=>{if(event.key!=='Enter'||!event.target.matches('.month-value'))return;event.preventDefault();const next=document.querySelector(`.month-value[data-index="${Number(event.target.dataset.index)+1}"][data-field="${event.target.dataset.field}"]`);next?.focus();next?.select();});
$('monthly-matrix').addEventListener('click',event=>{const review=event.target.closest('[data-review]'),calc=event.target.closest('[data-recalculate]');if(review){state.tab='day';state.monthIndex=Number(review.dataset.review);const m=state.months[state.monthIndex];state.selectedDate=dateKey(m.year,m.month,1);render();}if(calc)quick('auto',[Number(calc.dataset.recalculate)]);});
window.addEventListener('beforeunload',event=>{if(dirty()){event.preventDefault();event.returnValue='';}});
async function init(){
    paintIcons();controls();
    try{
        const meta=await apiClient.get('/student-attendance/meta');state.classes=meta.courses||[];state.sections=meta.sections||{};
        state.startMonth=meta.academic_months?.length?MONTHS.indexOf(meta.academic_months[0].column)+1:6;
        if(state.startMonth<1)state.startMonth=6;
        const current=meta.academic_year||`${new Date().getFullYear()}-${String(new Date().getFullYear()+1).slice(-2)}`;
        const years=[...new Set([...(meta.academic_years||[]),current,previousYear(current)])];
        $('academic-year').innerHTML=years.map(year=>`<option value="${esc(year)}">${esc(year)}</option>`).join('');populateScopes();await loadYear(current);
    }catch(error){feedback(`Unable to load institute settings: ${error.message}`,true);const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=init;$('calendar-feedback').append(retry);controls();}
}
const enhancements=installEnhancements({state,$,esc,fmt,targets,primary,scopeLabel,summary,paintIcons,render,controls,loadYear,stageDay,stageMonth,populateEditor,dialog,save,renderMetrics,markBulk,weeklyTemplate,quick,canWrite,feedback,toggleStatus,fetchYear,fromWorkspace,currentDates});
({render,controls,loadYear,stageDay,stageMonth,populateEditor,dialog,save,renderMetrics,markBulk,weeklyTemplate,quick}=enhancements);
installWorkingDayUsability({state,$,esc,targets,scopeLabel});
init();
// Calendar counts and hours never use exponent notation or signed values.
document.addEventListener('beforeinput',event=>{if(event.target.matches('.ca-workspace input[type="number"]')&&event.data!=null&&/[^0-9.]/.test(event.data))event.preventDefault();});
document.addEventListener('paste',event=>{if(event.target.matches('.ca-workspace input[type="number"]')){const text=event.clipboardData?.getData('text');if(text!=null&&!/^\d*(?:\.\d*)?$/.test(text))event.preventDefault();}});
