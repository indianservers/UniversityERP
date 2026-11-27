import { apiClient } from './common/common.js';
import { buildModel, safeCsv } from './attendance-intelligence-domain.mjs';
import { money, percent, exactRupees } from './fee-intelligence-model.mjs';
import { approvedRows, buildIntelligence, dailyAttendance, esc, mean, number, pct, severity } from './academic-intelligence-domain.mjs';
const $ = selector => document.querySelector(selector);
const form = $('#ai3d-filters');
const state = { request:0, meta:null, cache:new Map(), roster:[], results:new Map(), examOrder:[], mode:'overall', model:null, filters:null, camera:{x:-12,y:-22,zoom:1,panX:0,panY:0}, flat:false, selected:null, errors:[], loading:false };
const query = values => new URLSearchParams(Object.entries(values).filter(([,value])=>value !== '' && value != null));
const urlFor = (page, extra={}) => `${page}?${query({academic_year:state.filters?.year,course:state.filters?.course,section:state.filters?.section,...extra})}`;
const empty = (title,copy='',link='') => `<div class="ai3d-empty"><i class="ph ph-chart-line"></i><strong>${esc(title)}</strong><p>${esc(copy)}</p>${link?`<a class="text-link" href="${link}">Open source module ↗</a>`:''}</div>`;
function options(element,values,first,selected='') {
    element.innerHTML=(first!=null?`<option value="">${esc(first)}</option>`:'')+values.map(value=>`<option value="${esc(value)}">${esc(value)}</option>`).join('');
    if([...element.options].some(option=>option.value===selected)) element.value=selected;
}
function readFilters() { return Object.fromEntries(new FormData(form)); }
function dates(mode='period_wise') {
    const today=new Date(),from=new Date(today);from.setDate(from.getDate()-29);
    const key=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    if(mode==='month_wise'){from.setDate(1);today.setMonth(today.getMonth()+1,0);}
    return {from:key(from),to:key(today)};
}
function validate(filters) {
    if(!filters.year) throw Error('Choose an academic year.');
    if(!filters.from || !filters.to || filters.from>filters.to) throw Error('Choose a valid date range.');
    if(filters.mode==='month_wise') {
        const end=new Date(filters.to+'T12:00:00');
        if(!filters.from.endsWith('-01') || end.getDate()!==new Date(end.getFullYear(),end.getMonth()+1,0).getDate()) throw Error('Monthly day totals require whole-month boundaries. Individual dates are not stored for this mode.');
    }
}
function get(endpoint) {
    if(!state.cache.has(endpoint)) state.cache.set(endpoint,apiClient.get(endpoint).catch(error=>{state.cache.delete(endpoint);throw error;}));
    return state.cache.get(endpoint);
}
async function pool(items, work, count=4) {
    const result=new Array(items.length);let next=0;
    await Promise.all(Array.from({length:Math.min(count,items.length)},async()=>{while(next<items.length){const index=next++;result[index]=await work(items[index],index);}}));
    return result;
}
function status(message) { $('#ai3d-scope').textContent=message; }
function errorPanel(messages) {
    const host=$('#ai3d-errors');host.hidden=!messages.length;
    host.innerHTML=messages.length?`<strong>Some signals are unavailable.</strong> ${messages.map(esc).join(' · ')} <button class="ai3d-button" type="button" data-retry>Retry</button>`:'';
}
function setBusy(value) {
    state.loading=value; form.setAttribute('aria-busy',String(value));
    form.querySelectorAll('button').forEach(button=>button.disabled=value);
    $('#ai3d-load-exams').disabled=value;
}
async function metadata(year='') {
    const [meta, examMeta] = await Promise.allSettled([get('/student-attendance/intelligence/meta'+(year?'?'+query({academic_year:year}):'')),get('/exams/courses')]);
    if(examMeta.status==='rejected') throw Error('Enrollment and exam metadata are unavailable for this account.');
    const base=examMeta.value;
    state.meta=meta.status==='fulfilled'?meta.value:{academic_year:base.current_academic_year,academic_years:base.academic_years,courses:base.courses,sections:{},attendance_mode:'period_wise'};
    state.meta.courses=base.courses || state.meta.courses || [];
    const selectedYear=year||state.meta.academic_year||base.current_academic_year;
    options(form.elements.year,[...new Set([selectedYear,...(base.academic_years||[]),...(state.meta.academic_years||[])].filter(Boolean))],null,selectedYear);
    options(form.elements.course,state.meta.courses,'All classes',form.elements.course.value);
    form.elements.mode.value=state.meta.attendance_mode||'period_wise';
    await cascadeSections();
}
async function cascadeSections() {
    const course=form.elements.course.value,previous=form.elements.section.value;
    let sections=state.meta?.sections?.[course]||[];
    if(course&&!sections.length) {try {sections=(await get('/exams/sections?'+query({course}))).sections||[];}catch{sections=[];}}
    options(form.elements.section,sections,'All sections',previous);form.elements.section.disabled=!course;
}
async function load({fresh=false}={}) {
    if(state.loading) return;
    const filters=readFilters();
    try {validate(filters);}catch(error){errorPanel([error.message]);return;}
    const request=++state.request;
    setBusy(true);state.errors=[];errorPanel([]);status('Loading authorized operational signals…');state.model=null;
    for(const id of ['ai3d-performance-cards','ai3d-attendance-summary','ai3d-explorer-selection','ai3d-operations']) $('#'+id).replaceChildren();
    $('#ai3d-kpis').innerHTML=Array.from({length:6},()=>'<div class="ai3d-card skeleton" aria-label="Loading metric"></div>').join('');
    for(const id of ['ai3d-scene','ai3d-heatmap','ai3d-growth','ai3d-attendance-stream','ai3d-section-orbit','ai3d-insights']) $('#'+id).innerHTML='<div class="skeleton" aria-label="Loading analytics"></div>';
    if(fresh) state.cache.clear();
    try {
        state.filters=filters;state.selected=null;
        const courses=filters.course?[filters.course]:state.meta.courses,year=filters.year;
        const examLists=await pool(courses,async course=>{
            try {return {course,exams:(await get('/marks/exams-for-course?'+query({course,academic_year:year}))).exams||[]};}
            catch {state.errors.push(`Exam catalog unavailable: ${course}`);return {course,exams:[]};}
        });
        const allExams=[...new Set(examLists.flatMap(row=>row.exams))],previousOrder=state.examOrder.filter(exam=>allExams.includes(exam));
        state.examOrder=previousOrder.length?previousOrder:allExams.slice(0,1);state.pendingExams=null;
        options($('#ai3d-exams'),allExams,null);[...$('#ai3d-exams').options].forEach(option=>option.selected=state.examOrder.includes(option.value));state.examLists=examLists;
        const selectedExam=state.examOrder.at(-1)||'';
        const rosterPromise=pool(courses,async course=>{
            const exam=examLists.find(row=>row.course===course)?.exams.includes(selectedExam)?selectedExam:'';
            try {return {course,browser:await get('/marks/class-browser?'+new URLSearchParams({course,exam,academic_year:year})),exam};}
            catch{state.errors.push(`Active roster unavailable: ${course}`);return {course,browser:{students:[]},exam};}
        });
        const [browsers,att,fees,dashboard]=await Promise.allSettled([rosterPromise,get('/student-attendance/intelligence/snapshot?'+query({academic_year:year,course:filters.course,section:filters.section,analysis_mode:filters.mode,from_date:filters.from,to_date:filters.to})),get('/fee-intelligence/snapshot?'+query({academic_year:year})),get('/stats/dashboard')]);
        if(request!==state.request)return;
        state.roster=(browsers.status==='fulfilled'?browsers.value:[]).flatMap(item=>(item.browser.students||[]).map(row=>({...row,course:item.course,section:row.section||''})));
        state.rosterUnavailable=state.errors.some(message=>message.startsWith('Active roster'));
        state.attSnapshot=att.status==='fulfilled'?att.value:null;
        state.attendance=state.attSnapshot?buildModel(state.attSnapshot,{from_date:filters.from,to_date:filters.to},state.attSnapshot.thresholds):null;
        if(att.status==='rejected')state.errors.push('Attendance is unavailable or outside your permission scope.');
        state.feeSnapshot=fees.status==='fulfilled'?fees.value:null;if(fees.status==='rejected')state.errors.push('Fee data is unavailable or restricted.');
        state.dashboard=dashboard.status==='fulfilled'?(dashboard.value.data||{}):null;
        await loadExamResults(request);if(request!==state.request)return;render();
        status(`${year} · ${filters.course||'All classes'} · ${filters.section||'All sections'} · ${filters.from}–${filters.to} · ${filters.mode==='period_wise'?'Saved periods':'Monthly day totals'} · Updated ${new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST`);errorPanel(state.errors);
    }catch(error){errorPanel([error.message||'Unable to load intelligence.']);status('Intelligence unavailable. Retry to reconnect.');document.querySelectorAll('.skeleton').forEach(node=>{node.className='ai3d-empty';node.textContent='Data unavailable. Retry to load.';});}
    finally{if(request===state.request)setBusy(false);}
}
async function loadExamResults(request=state.request) {
    const pending=state.examOrder.flatMap(exam=>state.examLists.filter(row=>row.exams.includes(exam)).map(row=>({course:row.course,exam})));
    const data=await pool(pending,async({course,exam})=>{
        try {const response=await get('/marks/class-browser?'+query({course,exam,academic_year:state.filters.year}));return {exam,rows:approvedRows(response).map(row=>({...row,course}))};}
        catch{return {exam,rows:[],failed:course};}
    });
    if(request!==state.request)return;state.results=new Map(state.examOrder.map(exam=>[exam,[]]));
    for(const item of data){state.results.get(item.exam).push(...item.rows);if(item.failed)state.errors.push(`Reviewed results unavailable: ${item.failed} / ${item.exam}`);}
}
function render() {
    state.model=buildIntelligence({roster:state.roster,attendance:state.attendance,accounts:state.feeSnapshot?.accounts??null,transactions:state.feeSnapshot?.transactions||[],results:state.results,examOrder:state.examOrder,filters:state.filters});
    renderKpis();renderExplorer();renderHeatmap();renderGrowth();renderAttendance();renderConstellation();renderInsights();renderOperations();
    $('#ai3d-attendance-link').href=urlFor('AttendanceIntelligence.html');$('#ai3d-2d-link').href=urlFor('AIAcademicIntelligence.html');
}
function metricCard(label,value,detail,icon,page,tone,title) {
    return `<a class="ai3d-card kpi ${tone}" href="${urlFor(page)}" title="${esc(title)}"><i class="ph ph-${icon}"></i><div><span>${label}</span><strong>${value}</strong><small>${esc(detail)}</small></div><i class="ph ph-arrow-up-right kpi-arrow"></i></a>`;
}
function renderKpis() {
    const m=state.model,missing=state.rosterUnavailable;
    $('#ai3d-kpis').innerHTML=[
        metricCard('Total Students',missing?'—':number(m.students.length),'Current active roster','users-three','ClasswiseView.html','blue','Current placement only; historical enrollment snapshots are unavailable. Class and section filters apply.'),
        metricCard('Attendance Rate',pct(m.attendance?.percent),m.attendance?`${number(m.attendance.working)} student-${m.attendance.period?'period':'day'} observations`:'No authorized register data','calendar-check','AttendanceIntelligence.html','green','Shared Attendance Intelligence calculation; only usable saved observations. Unmarked entries do not count as absence.'),
        metricCard('Avg. Exam Score',pct(m.average),m.selected?`${m.selected} · ${m.marks.length} reviewed results`:'Select an assessment','chart-line-up','MarksAnalysis.html','purple','Mean of complete approved/locked student percentages using source exam maximum marks; no invented assessment weighting.'),
        metricCard('Fee Collection',m.fees?money(m.fees.paid):'—',m.fees?`${pct(m.fees.collectionPct)} of full-session net demand`:'Unavailable or restricted','coins','FeeIntelligence.html','amber','Shared Fee Intelligence ledger: net receipts after refunds, integer paise; active fee accounts. Balances remain full-session.'),
        metricCard('Male / Female',missing?'—':`${number(m.males)} / ${number(m.females)}`,`${number(m.students.length-m.males-m.females)} other / unrecorded`,'users','ClasswiseView.html','pink','Recorded gender on the active roster. Other and missing values remain separate.'),
        metricCard('Needs Attention',m.attendance?.eligible?.length||m.marks.length?number(m.risks.size):'—',`Attendance below ${state.attSnapshot?.thresholds?.watch??90}% or failing reviewed result`,'warning','StudentSupport.html','red','Unique IDs across source-configured attendance watchlist and failed subjects in the selected reviewed assessment. Missing data is not zero risk.'),
    ].join('');
}
function aggregates() {
    const map=new Map();
    for(const group of state.model.groups){if(!map.has(group.course))map.set(group.course,{course:group.course,section:'',total:0,sections:[],students:[]});const row=map.get(group.course);row.total+=group.total;row.sections.push(group);row.students.push(...group.students);}
    for(const row of map.values()){
        const observations=state.attendance?.classes.filter(item=>item.course===row.course)||[];
        row.attendance=percent(observations.reduce((n,item)=>n+item.present,0),observations.reduce((n,item)=>n+item.working,0));
        row.performance=mean(state.model.marks.filter(item=>item.course===row.course));
        const accounts=state.model.feeAccounts?.filter(item=>item.course===row.course);
        row.feePercent=accounts?.length?percent(accounts.reduce((n,item)=>n+item.paid,0),accounts.reduce((n,item)=>n+item.net,0)):null;
    }
    return [...map.values()];
}
function metricValue(row,metric=state.mode) {return metric==='fees'?row.fees?.collectionPct??row.feePercent??null:metric==='attendance'?row.attendance:metric==='performance'?row.performance:row.total;}
function metricText(row,metric=state.mode) {return ['fees','attendance','performance'].includes(metric)?pct(metricValue(row,metric)):number(row.total);}
function renderExplorer() {
    if(!state.model)return;const course=state.selected?.course,rows=course?state.model.groups.filter(group=>group.course===course):aggregates();
    $('#ai3d-explorer-scope').textContent=course?`${course} · Select a section for student intelligence`:'Select a class to explore its sections';
    const scene=$('#ai3d-scene');scene.classList.toggle('flat',state.flat);$('#ai3d-viewport').classList.toggle('flat-view',state.flat);
    const max=Math.max(...rows.map(row=>row.total),1);
    scene.innerHTML=rows.length?rows.map((row,index)=>`<button type="button" class="class-structure" data-inspect="${esc(row.course)}" data-section="${esc(row.section||'')}" data-exact-section="${Boolean(course)}" style="--level:${index};--strength:${Math.max(.35,row.total/max)}" title="${esc(row.course)} ${esc(row.section||'')} · ${metricText(row)} ${state.mode}"><span class="structure-roof"><i class="ph ph-${course?'users-three':'buildings'}"></i></span><span class="structure-front"><b>${esc(course?row.section||'Unassigned':row.course)}</b><strong>${metricText(row)}</strong><small>${['overall','classes'].includes(state.mode)?'students':state.mode==='fees'?'net demand collected':state.mode==='attendance'?'saved attendance':'reviewed exam average'}</small></span><span class="structure-side" aria-hidden="true"></span></button>`).join(''):empty('No active roster available','Check class setup and account access.');
    scene.style.setProperty('--levels',rows.length);applyCamera();
    $('#ai3d-explorer-selection').innerHTML=course?`<button type="button" class="ai3d-button" data-institution>← All classes</button><button type="button" class="ai3d-button primary" data-inspect="${esc(course)}" data-section="">Inspect ${esc(course)}</button>`:`<span>${aggregates().length} classes · ${state.model.groups.length} sections · ${number(state.model.students.length)} current students</span>`;
}
function applyCamera(){const c=state.camera;$('#ai3d-scene').style.transform=state.flat?'none':`translate(${c.panX}px,${c.panY}px) rotateX(${c.x}deg) rotateY(${c.y}deg) scale(${c.zoom})`;}
function camera(action) {
    const c=state.camera;if(action==='reset')state.camera={x:-12,y:-22,zoom:1,panX:0,panY:0};else if(action==='left')c.y-=12;else if(action==='right')c.y+=12;else if(action==='up')c.panY-=15;else if(action==='down')c.panY+=15;else c.zoom=Math.max(.4,Math.min(2,c.zoom+(action==='in'?.1:-.1)));applyCamera();
}
function renderHeatmap() {
    if(!state.model)return;const groups=state.model.groups,metric=$('#ai3d-heat-metric').value;
    const sections=[...new Set(groups.map(row=>row.section))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));let courses=aggregates();
    if($('#ai3d-sort').value==='strength')courses.sort((a,b)=>b.total-a.total);
    $('#ai3d-heatmap').innerHTML=groups.length?`<table class="heatmap"><caption class="sr-only">Class and section ${esc(metric)}. Select a cell to inspect.</caption><thead><tr><th scope="col">Class</th>${sections.map(section=>`<th scope="col">${esc(section||'Unassigned')}</th>`).join('')}</tr></thead><tbody>${courses.map(course=>`<tr><th scope="row">${esc(course.course)}</th>${sections.map(section=>{
        const row=groups.find(item=>item.course===course.course&&item.section===section);if(!row)return '<td class="no-section" aria-label="Section does not exist">—</td>';
        const value=metric==='strength'?row.total:metricValue(row,metric),thresholds=metric==='attendance'?state.attSnapshot?.thresholds:{regular:85,watch:75,critical:60};
        return `<td><button type="button" class="heat-cell ${metric==='strength'?'strength':severity(value,thresholds)}" title="${esc(course.course)} ${esc(section)} · ${esc(metric)}: ${metric==='strength'?number(value):pct(value)}. ${metric==='fees'?'Full-session paid/net demand.':metric==='performance'?esc(state.model.selected||'No exam')+'; complete approved/locked results.':'Saved eligible observations.'}" data-inspect="${esc(course.course)}" data-section="${esc(section)}" data-exact-section="true">${metric==='strength'?number(value):pct(value)}</button></td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`:empty('No class / section records','Actual configured groups appear here.');
    $('#ai3d-heat-legend').textContent=metric==='strength'?'Student counts · current active roster':metric==='attendance'?`Green ≥ ${state.attSnapshot?.thresholds?.regular??95}% · Watch ≥ ${state.attSnapshot?.thresholds?.watch??90}% · At risk ≥ ${state.attSnapshot?.thresholds?.critical??75}% · Red below · — unavailable`:'Green ≥85% · Yellow ≥75% · Orange ≥60% · Red <60% · — unavailable. Display bands are not institutional targets.';
}
function lineChart(rows,color='#6d3eff',target=null,kind='growth') {
    if(!rows.some(row=>row.value!=null))return empty('No comparable observations','Usable saved records are required.');
    const w=600,h=230,pad=35,step=rows.length>1?(w-2*pad)/(rows.length-1):0;
    const points=rows.map((row,index)=>({...row,x:pad+index*step,y:h-pad-(Math.max(0,Math.min(100,row.value??0))/100)*(h-2*pad)}));
    let drawing=false;const d=points.map(point=>{if(point.value==null){drawing=false;return '';}const text=`${drawing?'L':'M'} ${point.x} ${point.y}`;drawing=true;return text;}).join(' ');
    return `<div class="chart-wrap"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${kind==='growth'?'Reviewed academic performance':'Saved attendance'} percentage chart">${[0,25,50,75,100].map(value=>{const y=h-pad-value/100*(h-2*pad);return `<line x1="${pad}" y1="${y}" x2="${w-pad}" y2="${y}" class="chart-grid"/><text x="4" y="${y+4}" class="chart-label">${value}%</text>`;}).join('')}${target!=null?`<line x1="${pad}" x2="${w-pad}" y1="${h-pad-target/100*(h-2*pad)}" y2="${h-pad-target/100*(h-2*pad)}" stroke="#f59e0b" stroke-dasharray="5 5"><title>User reference target ${target}%</title></line>`:''}<path d="${d}" fill="none" stroke="${color}" stroke-width="3"/>${points.filter(point=>point.value!=null).map(point=>`<circle cx="${point.x}" cy="${point.y}" r="5" fill="${color}"><title>${esc(point.label)}: ${pct(point.value)} · ${number(point.count)} ${kind==='growth'?'matched students':'student observations'}</title></circle>`).join('')}</svg></div><div class="chart-points">${rows.map((row,index)=>`<button class="ai3d-button" type="button" data-chart="${kind}" data-index="${index}">${esc(row.label)}<strong>${pct(row.value)}</strong></button>`).join('')}</div>`;
}
function renderGrowth() {
    if(!state.model)return;const rows=state.model.growth,select=$('#ai3d-baseline'),prior=select.value;options(select,state.examOrder,null,prior);
    $('#ai3d-exam-order').textContent=state.examOrder.length?`Comparison order: ${state.examOrder.join(' → ')}. Only complete approved/locked marks; not a public-release claim.`:'Select assessments to compare.';
    const target=Number($('#ai3d-target').value),baseline=rows.find(row=>row.label===select.value),last=rows.at(-1),difference=rows.length>1&&last?.label!==baseline?.label&&last?.value!=null&&baseline?.value!=null?last.value-baseline.value:null;
    $('#ai3d-growth').innerHTML=rows.length?lineChart(rows,'#7040ff',target):empty('Choose an assessment','No reviewed results have been loaded.',urlFor('MarksAnalysis.html'));
    $('#ai3d-performance-cards').innerHTML=`<div class="mini-metrics"><div><span>Change from baseline</span><strong>${difference==null?'—':`${difference>=0?'+':''}${difference.toFixed(1)} pp`}</strong></div><div><span>Matched cohort</span><strong>${number(last?.count||0)}</strong></div><div><span>Reference target</span><strong>${pct(target)}</strong></div></div><p class="panel-note">Same-student cohort across selected exams; choose comparison order because assessment dates are not supplied. No weighted cross-exam composite.</p><details class="course-results"><summary>Class exam summaries</summary>${aggregates().map(row=>{const marks=state.model.marks.filter(mark=>mark.course===row.course);return `<a class="course-result" href="${urlFor('MarksAnalysis.html',{course:row.course,exam:state.model.selected})}"><strong>${esc(row.course)}</strong><span>${marks.length} reviewed · Average ${pct(mean(marks))} · Pass ${pct(percent(marks.filter(mark=>mark.result==='Pass').length,marks.length))}</span></a>`;}).join('')}</details>`;
}
function renderAttendance() {
    const model=state.attendance;state.daily=dailyAttendance(model);
    $('#ai3d-attendance-stream').innerHTML=state.daily.length?lineChart(state.daily,'#06b68b',null,'attendance'):empty('No usable saved attendance','Unmarked registers and unavailable observations are excluded.',urlFor('AttendanceIntelligence.html'));
    $('#ai3d-attendance-summary').innerHTML=model?`<div><span>Eligible student-${model.period?'periods':'days'}</span><strong>${number(model.working)}</strong></div><div><span>Average attendance</span><strong>${pct(model.percent)}</strong></div><div><span>Absent ${model.period?'periods':'days'}</span><strong>${number(model.absent)}</strong></div><div><span>Repeated absence</span><strong>${model.period?number(model.repeated.length):'—'}</strong></div>`:'';
}
function renderConstellation() {
    const rows=state.model.groups,total=state.model.students.length;
    $('#ai3d-section-orbit').innerHTML=rows.length?`<div class="constellation-center"><strong>${number(total)}</strong><span>Students</span></div><div class="constellation-nodes">${rows.map((row,index)=>`<button type="button" data-inspect="${esc(row.course)}" data-section="${esc(row.section)}" data-exact-section="true" class="constellation-node" style="--node-size:${Math.min(104,64+Math.sqrt(row.total/Math.max(total,1))*60)}px;--hue:${195+(index*37)%130}" title="${esc(row.course)} ${esc(row.section||'Unassigned')}: ${number(row.total)} students, ${pct(percent(row.total,total))}"><span>${esc(row.course)} · ${esc(row.section||'Unassigned')}</span><strong>${number(row.total)}</strong><small>${pct(percent(row.total,total))}</small></button>`).join('')}</div>`:empty('No section constellation yet','Active class/section groups are required.');
}
function renderInsights() {
    const m=state.model,items=[],threshold=state.attSnapshot?.thresholds?.watch??90;
    if(m.attendance?.atRisk.length)items.push({kind:'warning',icon:'warning',title:'Attendance follow-up',copy:`${m.attendance.atRisk.length} students are below the configured ${threshold}% watch threshold. ${m.attendance.critical.length} are critical.`,page:'AttendanceIntelligence.html'});
    const first=m.growth[0],last=m.growth.at(-1);
    if(m.growth.length>1&&first?.value!=null&&last?.value!=null){const change=last.value-first.value;items.push({kind:change>=0?'good':'warning',icon:'chart-line-up',title:'Reviewed performance comparison',copy:`${change>=0?'+':''}${change.toFixed(1)} percentage points from ${first.label} to ${last.label}, for ${last.count} matched students in your chosen comparison order.`,page:'MarksAnalysis.html'});}
    if(m.students.length>m.marks.length)items.push({kind:'info',icon:'clipboard-text',title:'Reviewed result coverage',copy:`${m.students.length-m.marks.length} current students have no complete approved/locked result in this assessment scope. This includes missing, unreviewed, or unavailable results.`,page:'MasteringMarks.html'});
    if(m.marks.some(row=>row.result==='Fail'))items.push({kind:'warning',icon:'book-open',title:'Academic support',copy:`${m.marks.filter(row=>row.result==='Fail').length} complete reviewed results contain failed subjects in ${m.selected}.`,page:'MarksAnalysis.html'});
    if(m.fees?.outstanding>0)items.push({kind:'amber',icon:'coins',title:'Fee collection gap',copy:`${money(m.fees.outstanding)} outstanding across scoped active fee accounts. A balance alone does not establish overdue status.`,page:'FeeIntelligence.html'});
    if(state.feeSnapshot)items.push({kind:'good',icon:'receipt',title:'Recorded cash flow',copy:`${money(m.periodPaid)} net receipts in ${state.filters.from}–${state.filters.to}. Session collections: ${money(m.fees.paid)}.`,page:'FeeIntelligence.html'});
    if(!m.marks.length)items.push({kind:'info',icon:'clipboard-text',title:'Reviewed marks needed',copy:'No complete approved/locked result is available for the selected assessment and scope. Draft and unreviewed marks are excluded.',page:'MasteringMarks.html'});
    const unknown=m.students.length-m.males-m.females;
    if(unknown)items.push({kind:'info',icon:'users',title:'Enrollment data quality',copy:`${unknown} students have other or unrecorded gender values. They remain in the student total.`,page:'ClasswiseView.html'});
    for(const issue of (state.attSnapshot?.data_quality||[]).slice(0,2))items.push({kind:'info',icon:'info',title:'Attendance coverage note',copy:issue,page:'AttendanceIntelligence.html'});
    $('#ai3d-insights').innerHTML=items.length?items.map(item=>`<a class="insight ${item.kind}" href="${urlFor(item.page)}"><i class="ph ph-${item.icon}"></i><div><h3>${item.title}</h3><p>${esc(item.copy)}</p><small>${esc(state.filters.year)} · ${esc(state.filters.course||'All classes')} · ${esc(state.filters.section||'All sections')}</small></div><i class="ph ph-caret-right"></i></a>`).join(''):empty('No supported alerts in this scope','Load authorized records to inspect explainable signals.');
}
function renderOperations(){const d=state.dashboard;$('#ai3d-operations').innerHTML=d?`<div class="mini-metrics"><div><span>Hostlers · institution</span><strong>${number(d.total_hostlers??0)}</strong></div><div><span>Open tickets · institution</span><strong>${number(d.open_tickets??0)}</strong></div><div><span>Unread notices · institution</span><strong>${number(d.unread_notices??0)}</strong></div></div><p class="panel-note">Legacy dashboard counters are institution-wide and do not follow analytical filters.</p>`:empty('Institution counters unavailable');}
function openDetails(course,section='',chart=null,exactSection=false) {
    const m=state.model;if(!m)return;
    const groups=m.groups.filter(row=>(!course||row.course===course)&&((!section&&!exactSection)||row.section===section)),students=groups.flatMap(group=>group.students),ids=new Set(students.map(row=>String(row.stud_id)));
    const att=state.attendance?.students.filter(row=>(!course||row.Course===course)&&((!section&&!exactSection)||row.Section===section))||[],marks=m.marks.filter(row=>ids.has(String(row.stud_id)));
    const gender=students.reduce((acc,row)=>{const key=row.gender||'Unrecorded';acc[key]=(acc[key]||0)+1;return acc;},{}),accounts=m.feeAccounts?.filter(row=>(!course||row.course===course)&&((!section&&!exactSection)||row.section===section));
    const metrics=[['Students',number(students.length)],['Attendance',pct(percent(att.reduce((n,row)=>n+row.present,0),att.reduce((n,row)=>n+row.working,0)))],['Reviewed exam average',pct(mean(marks))],['Needs attendance / exam attention',number(students.filter(row=>m.risks.has(String(row.stud_id))).length)]];
    $('#ai3d-drawer-title').textContent=chart?.title||`${course||'Institution'}${section?' · '+section:exactSection?' · Unassigned':''}`;
    $('#ai3d-drawer-content').innerHTML=`${chart?`<p class="detail-context">${esc(chart.copy)}</p>`:''}<p class="panel-note">${esc(state.filters.year)} · Current active placement · ${esc(state.filters.from)}–${esc(state.filters.to)}</p><div class="mini-metrics">${metrics.map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><p>Recorded gender: ${Object.entries(gender).map(([key,value])=>`${esc(key)} ${number(value)}`).join(' · ')||'Unavailable'}</p>${accounts?`<p>Full-session collected: <strong>${money(accounts.reduce((n,row)=>n+row.paid,0))}</strong> · Outstanding: <strong>${money(accounts.reduce((n,row)=>n+row.outstanding,0))}</strong></p>`:'<p>Fee details unavailable or restricted.</p>'}<h3>Sections</h3><div class="detail-actions">${groups.map(group=>`<button class="ai3d-button" type="button" data-inspect="${esc(group.course)}" data-section="${esc(group.section)}" data-exact-section="true">${esc(group.section||'Unassigned')} · ${number(group.total)} students</button>`).join('')}</div><h3>Exam-wise comparison</h3>${state.examOrder.map(exam=>`<p>${esc(exam)}: <strong>${pct(mean((state.results.get(exam)||[]).filter(row=>ids.has(String(row.stud_id)))))}</strong> · complete reviewed results</p>`).join('')||'<p>No assessments selected.</p>'}<h3>Student intelligence</h3><div class="student-table"><table><thead><tr><th>Student</th><th>Attendance</th><th>Reviewed exam</th><th>Follow-up</th></tr></thead><tbody>${students.map(student=>{const a=att.find(row=>String(row.id)===String(student.stud_id)),mark=marks.find(row=>String(row.stud_id)===String(student.stud_id));return `<tr><td><a href="${urlFor('StudentDetailedView.html',{stud_id:student.stud_id,course:student.course,section:student.section})}">${esc(student.name||student.stud_id)}</a></td><td>${pct(a?.percent)}</td><td>${pct(mark?.percentage)}</td><td>${m.risks.has(String(student.stud_id))?'Review source records':'No supported alert'}</td></tr>`;}).join('')}</tbody></table></div><div class="detail-actions"><a class="ai3d-button primary" href="${urlFor('ClasswiseView.html',{course,section})}">Class roster ↗</a><a class="ai3d-button" href="${urlFor('MarksAnalysis.html',{course,section,exam:m.selected})}">Marks analysis ↗</a><a class="ai3d-button" href="${urlFor('AttendanceIntelligence.html',{course,section})}">Attendance ↗</a>${accounts?`<a class="ai3d-button" href="${urlFor('FeeIntelligence.html',{course,section})}">Fee intelligence ↗</a>`:''}</div>`;
    const dialog=$('#ai3d-drawer');if(!dialog.open)dialog.showModal();
}
function inspect(course,section,exactSection=false) {state.selected={course,section};renderExplorer();openDetails(course,section,null,exactSection);}
function exportData(){
    if(!state.model){status('Load intelligence before exporting.');return;}
    const rows=state.model.groups.map(group=>({academic_year:state.filters.year,from:state.filters.from,to:state.filters.to,roster_basis:'Current active placement',course:group.course,section:group.section,students:group.total,males:group.males,females:group.females,attendance_mode:state.filters.mode,attendance_pct:group.attendance,exam:state.model.selected||'',reviewed_exam_pct:group.performance,session_collected_rupees:group.fees?exactRupees(group.fees.paid):'',session_outstanding_rupees:group.fees?exactRupees(group.fees.outstanding):'',attention:group.risks}));
    if(!rows.length){status('No scoped records to export.');return;}
    const blob=new Blob(['\ufeff'+safeCsv(rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`academic-intelligence-${state.filters.year}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function init(){
    form.addEventListener('submit',event=>{event.preventDefault();load();});
    $('#ai3d-refresh').addEventListener('click',()=>load({fresh:true}));form.elements.course.addEventListener('change',cascadeSections);form.elements.year.addEventListener('change',()=>{state.examOrder=[];});
    $('#ai3d-reset').addEventListener('click',()=>{form.elements.year.value=state.meta.academic_year;form.elements.course.value='';options(form.elements.section,[],'All sections');form.elements.section.disabled=true;form.elements.mode.value=state.meta.attendance_mode||'period_wise';const range=dates(form.elements.mode.value);form.elements.from.value=range.from;form.elements.to.value=range.to;state.examOrder=[];state.selected=null;load();});
    $('#ai3d-export').addEventListener('click',exportData);
    $('#ai3d-heat-metric').addEventListener('change',renderHeatmap);$('#ai3d-sort').addEventListener('change',renderHeatmap);
    $('#ai3d-target').addEventListener('change',()=>{const el=$('#ai3d-target');el.value=String(Math.max(0,Math.min(100,Number(el.value)||0)));if(state.model)renderGrowth();});$('#ai3d-baseline').addEventListener('change',renderGrowth);
    $('#ai3d-exams').addEventListener('change',()=>{const chosen=[...$('#ai3d-exams').selectedOptions].map(option=>option.value);state.pendingExams=[...state.examOrder.filter(exam=>chosen.includes(exam)),...chosen.filter(exam=>!state.examOrder.includes(exam))];$('#ai3d-exam-order').textContent='Pending comparison order: '+state.pendingExams.join(' → ');});
    $('#ai3d-load-exams').addEventListener('click',async()=>{if(!state.filters||state.loading)return;state.examOrder=state.pendingExams||state.examOrder;state.pendingExams=null;setBusy(true);try{await loadExamResults();render();errorPanel(state.errors);}catch(error){errorPanel([error.message]);}finally{setBusy(false);}});
    $('#ai3d-range').addEventListener('change',()=>{const value=$('#ai3d-range').value;if(value==='custom')return;const end=new Date(),start=new Date(end);if(value==='month')start.setDate(1);else start.setDate(end.getDate()-Number(value)+1);if(form.elements.mode.value==='month_wise'){start.setDate(1);end.setMonth(end.getMonth()+1,0);}const key=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;form.elements.from.value=key(start);form.elements.to.value=key(end);load();});
    document.addEventListener('click',event=>{
        const button=event.target.closest('[data-mode],[data-camera],[data-inspect],[data-institution],[data-retry],[data-chart]');if(!button)return;
        if(button.hasAttribute('data-mode')){state.mode=button.dataset.mode;$('#ai3d-modes').querySelectorAll('button').forEach(node=>node.setAttribute('aria-pressed',String(node===button)));renderExplorer();}
        else if(button.hasAttribute('data-camera'))camera(button.dataset.camera);
        else if(button.hasAttribute('data-institution')){state.selected=null;renderExplorer();}
        else if(button.hasAttribute('data-retry')){if(!state.meta)initMetadata();else load({fresh:true});}
        else if(button.hasAttribute('data-chart')){const rows=button.dataset.chart==='growth'?state.model.growth:state.daily,row=rows[Number(button.dataset.index)];if(row){const course=state.filters.course||null;openDetails(course,state.filters.section,{title:row.label,copy:`${pct(row.value)} · ${number(row.count)} ${button.dataset.chart==='growth'?'matched students':'eligible student observations'}. ${button.dataset.chart==='growth'?'Same-student reviewed result comparison.':'Absent observations: '+number(row.absent)}.`});}}
        else inspect(button.dataset.inspect,button.dataset.section||'',button.dataset.exactSection==='true');
    });
    $('#ai3d-fallback').addEventListener('click',()=>{state.flat=!state.flat;$('#ai3d-fallback').setAttribute('aria-pressed',String(state.flat));$('#ai3d-fallback').textContent=state.flat?'3D explorer':'2D list';renderExplorer();});
    $('#ai3d-drawer-close').addEventListener('click',()=>$('#ai3d-drawer').close());
    const viewport=$('#ai3d-viewport');let drag=null;
    viewport.addEventListener('pointerdown',event=>{if(event.target.closest('button')||state.flat)return;drag={id:event.pointerId,x:event.clientX,y:event.clientY,shift:event.shiftKey};viewport.setPointerCapture(event.pointerId);});
    viewport.addEventListener('pointermove',event=>{if(!drag)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y,c=state.camera;if(drag.shift){c.panX+=dx;c.panY+=dy;}else{c.y+=dx*.35;c.x=Math.max(-65,Math.min(35,c.x-dy*.25));}drag.x=event.clientX;drag.y=event.clientY;applyCamera();});
    const stop=()=>{drag=null;};viewport.addEventListener('pointerup',stop);viewport.addEventListener('pointercancel',stop);
    viewport.addEventListener('keydown',event=>{if(event.target!==viewport)return;const action={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down','+':'in','=':'in','-':'out',Home:'reset'}[event.key];if(action){event.preventDefault();camera(action);}});
    window.addEventListener('pagehide',()=>{state.request++;state.cache.clear();stop();});
    await initMetadata();
}
async function initMetadata(){
    try{
        await metadata();const params=new URLSearchParams(location.search);for(const key of ['year','course']){const value=params.get(key==='year'?'academic_year':key);if(value&&[...form.elements[key].options].some(option=>option.value===value))form.elements[key].value=value;}
        await cascadeSections();const section=params.get('section');if(section&&[...form.elements.section.options].some(option=>option.value===section))form.elements.section.value=section;
        const range=dates(form.elements.mode.value);form.elements.from.value=range.from;form.elements.to.value=range.to;
        state.flat=!CSS.supports('transform-style','preserve-3d')||navigator.hardwareConcurrency<=2;$('#ai3d-fallback').setAttribute('aria-pressed',String(state.flat));$('#ai3d-fallback').textContent=state.flat?'3D explorer':'2D list';
        await load();
    }catch(error){state.meta=null;errorPanel([error.message]);status('Unable to load dashboard configuration.');}
}
window.ai3d={load,state};
document.addEventListener('DOMContentLoaded',init);
