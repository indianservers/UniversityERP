import {showBrowserInsights} from './browser-insights.mjs';
import {installAttendanceGrids} from './attendance-analysis-grids.mjs';
import {attendanceAnalysis as legacy} from './AttendanceAnalysis.js';
import {apiClient, showToast} from './common/common.js';
import {init, use} from 'echarts/core';
import {BarChart, LineChart, PieChart} from 'echarts/charts';
import {GridComponent, TooltipComponent, LegendComponent, TitleComponent, DataZoomComponent, MarkPointComponent} from 'echarts/components';
import {CanvasRenderer} from 'echarts/renderers';
import {PERIODS, percentage, periodStatus, sessionTotals, matchesTransition, aggregateMonths} from './attendance-analysis-domain.mjs';
use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, TitleComponent, DataZoomComponent, MarkPointComponent, CanvasRenderer]);
const echarts = {init};

const $ = id => document.getElementById(id);
const esc = value => legacy.escapeHtml(value ?? '');
const num = value => value == null ? '—' : Number(value).toLocaleString(undefined,{maximumFractionDigits:1});
const pct = value => value == null ? 'No marked data' : `${num(value)}%`;
const state = {view:'overview', result:null, months:[], day:[], date:'', period:0, query:'', status:'', pattern:'', from:1, to:2, page:0, charts:[], request:0, selectedMonth:'', sortAbsent:false};
state.subviews = {overview:'dashboard', period:'matrix', month:'dashboard'};
const chartPalette = ['#7948ff','#c9b7ff','#fb7185','#18b77a'];
const panel = (title, content, cls='') => `<section class="aa-panel ${cls}"><h2>${title}</h2>${content}</section>`;
const chartBox = id => `<div id="${id}" class="aa-chart" role="img" aria-label="${id.replaceAll('-',' ')}"></div>`;
const field = (label, body) => `<label class="field">${label}${body}</label>`;
const empty = text => `<div class="empty">${esc(text)}</div>`;
const badge = (status, label) => `<span class="aa-badge ${status}">${{present:'✓',absent:'×',unmarked:'·',non_working:'–'}[status] || ''} ${esc(label || {present:'Present',absent:'Absent',unmarked:'Not marked / no working record',non_working:'Not applicable'}[status])}</span>`;
const table = (heads, rows, id='') => `<div class="table-wrap"><table ${id ? `id="${id}"` : ''}><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}">${empty('No matching saved attendance records.')}</td></tr>`}</tbody></table></div>`;
const tr = cells => `<tr>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`;
const units = () => legacy.state.attendanceMode === 'period_wise' ? 'period marks' : 'student days';
const model = () => legacy.state.attendanceMode;
const periodOptions = selected => PERIODS.slice(0, Math.max(0,...state.day.map(s=>s.hours))).map((p,i)=>`<option value="${i}" ${i===selected?'selected':''}>P${i+1} (${p})</option>`).join('');
function selectedMonths() {
    const from = $('aa-from').value, to = $('aa-to').value;
    return (state.result?.months || []).filter(m=>(!from || m.key >= from) && (!to || m.key <= to));
}
function studentsInRange() {
    const keys = new Set(selectedMonths().map(m=>m.key));
    return (state.result?.student_rows || []).map(s=>({...s, months:Object.fromEntries(Object.entries(s.months || {}).filter(([key])=>keys.has(key))), absence_details:(s.absence_details || []).filter(d=> keys.has(String(d.date).slice(0,7)) || model()==='month_wise' && selectedMonths().some(m=>m.label===d.label))}));
}
function kpis(items) {
    return `<div class="aa-kpis">${items.map(([label,value,note],i)=>`<div class="aa-kpi tone-${i%5}"><span class="aa-kpi-icon"><i class="icon icon-${['calendar-days','users','chart-no-axes-combined','user-round-x','clock-3'][i%5]}" aria-hidden="true"></i></span><div><span>${label}</span><strong>${value}</strong><small>${note || ''}</small></div></div>`).join('')}</div>`;
}
function makeChart(id, option, onClick) {
    if (!$(id)) return;
    const chart=echarts.init($(id)); state.charts.push(chart);
    chart.setOption({color:chartPalette, textStyle:{fontFamily:'Inter, system-ui, sans-serif',color:'#55546c'}, animationDuration:250, ...option});
    if(onClick) chart.on('click',onClick);
}
function lineOption(labels, values, bar) {
    return {tooltip:{trigger:'axis',valueFormatter:v=>v==null?'No marked data':`${num(v)}%`},grid:{left:48,right:20,top:30,bottom:48},xAxis:{type:'category',data:labels,axisTick:{show:false},axisLine:{lineStyle:{color:'#e5e3ef'}}},yAxis:{type:'value',min:0,max:100,axisLabel:{formatter:'{value}%'},splitLine:{lineStyle:{color:'#eeedf5'}}},series:[{type:bar?'bar':'line',data:values,smooth:0.25,symbolSize:8,barMaxWidth:44,itemStyle:{borderRadius:[6,6,0,0]},areaStyle:bar?undefined:{opacity:0.12},lineStyle:{width:3}}]};
}
function go(view, subsection) {
    if(subsection)state.subviews[view]=subsection;
    state.view=view; state.page=0;
    document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-selected',String(b.dataset.view===view));});
    render();
    if((view==='period' || view==='overview') && model()==='period_wise') loadDay();
}
function dispose() { state.charts.forEach(c=>c.dispose());state.charts=[]; }
function classRows(onlyMonth = false) {
    const groups = new Map();
    for(const row of studentsInRange()) {
        const key=JSON.stringify([row.Course,row.Section]);
        if(!groups.has(key)) groups.set(key,{course:row.Course,section:row.Section,students:[]});
        groups.get(key).students.push(row);
    }
    return [...groups.values()].map(g=>{
        const monthly=aggregateMonths(g.students,onlyMonth ? selectedMonths().filter(m=>m.key===state.selectedMonth) : selectedMonths(),model());
        const present=monthly.reduce((s,m)=>s+m.present,0), absent=monthly.reduce((s,m)=>s+m.absent,0);
        return {...g,present,absent,percent:percentage(present,present+absent),working:monthly.reduce((s,m)=>s+m.working,0),periods:model()==='period_wise' ? [...g.students][0] && Object.values(g.students[0].months).reduce((s,m)=>s+Number(m.working_periods || 0),0):null};
    }).sort((a,b)=>(b.percent ?? -1)-(a.percent ?? -1));
}
function commonCharts() {
    const groups=classRows(state.view==='month');
    makeChart('aa-ranking',{tooltip:{trigger:'axis',valueFormatter:pct},grid:{left:110,right:50,top:12,bottom:20},xAxis:{type:'value',max:100,show:false},dataZoom:groups.length>8?[{type:'inside',yAxisIndex:0,startValue:0,endValue:7,filterMode:'filter'},{type:'slider',yAxisIndex:0,width:8,right:0,startValue:0,endValue:7}]:[],yAxis:{type:'category',inverse:true,data:groups.map(g=>`${g.course} · ${g.section}`),axisLine:{show:false},axisTick:{show:false}},series:[{type:'bar',data:groups.map(g=>g.percent),barMaxWidth:16,showBackground:true,backgroundStyle:{color:'#f0eef8',borderRadius:5},itemStyle:{borderRadius:5},label:{show:true,position:'right',formatter:p=>pct(p.value)}}]},p=>filterClass(groups[p.dataIndex]));
    makeChart('aa-month-chart',{
        ...lineOption(state.months.map(m=>m.label),state.months.map(m=>m.percent)),
        legend:{data:['Attendance %','Present','Absent'],top:0,textStyle:{fontSize:10}},
        tooltip:{trigger:'axis',formatter:params=>{const m=state.months[params[0].dataIndex];return `${esc(m.label)}<br>Attendance: ${pct(m.percent)}<br>Present: ${num(m.present)} ${units()}<br>Absent: ${num(m.absent)} ${units()}<br>Working days: ${num(m.working)}`;}},
        yAxis:[lineOption([],[]).yAxis,{type:'value',splitLine:{show:false},axisLabel:{fontSize:9}}],
        grid:{left:48,right:45,top:40,bottom:40},
        series:[{...lineOption([],[]).series[0],name:'Attendance %',data:state.months.map(m=>m.percent),z:3},{name:'Present',type:'bar',yAxisIndex:1,data:state.months.map(m=>m.eligible?m.present:null),itemStyle:{color:'#c4b0ff',borderRadius:[4,4,0,0]},barMaxWidth:24},{name:'Absent',type:'bar',yAxisIndex:1,data:state.months.map(m=>m.eligible?m.absent:null),itemStyle:{color:'#f4bacb',borderRadius:[4,4,0,0]},barMaxWidth:24}]
    },p=>{state.selectedMonth=state.months[p.dataIndex].key;go('month','dashboard');});
}
function filterClass(group) {
    if(!group)return;
    $('analysis-course').value=group.course;legacy.populateSections();$('analysis-section').value=group.section;
    refresh();
}
function render() {
    dispose();
    if(!state.result)return;
    const students=studentsInRange();
    showBrowserInsights($('aa-workspace'),'attendance',students,model());
    state.months=aggregateMonths(students,selectedMonths(),model());
    const present=state.months.reduce((s,m)=>s+m.present,0), absent=state.months.reduce((s,m)=>s+m.absent,0);
    const working=classRows().reduce((v,g)=>Math.max(v,g.working),0);
    const period=model()==='period_wise';
    if(state.selectedMonth && !selectedMonths().some(m=>m.key===state.selectedMonth))state.selectedMonth='';
    state.date ||= (state.result.daily_rows || []).find(d=>selectedMonths().some(m=>d.On_Date?.startsWith(m.key)))?.On_Date || '';
    const overall=percentage(present,present+absent);
    const oldPanels=[...document.querySelectorAll('.page > section.panel')].slice(1);
    oldPanels.forEach((p,i)=>p.hidden=state.view==='period' || (state.view==='month' && i===0));
    // Retain the established year grid, absence detail expansion, sorting and workbook exports.
    const rangeStudents=students;
    legacy.state.months=selectedMonths();
    legacy.state.rawStudentRows=rangeStudents;legacy.renderStudents(rangeStudents);
    legacy.state.rawDailyRows=(state.result.daily_rows || []).filter(d=>selectedMonths().some(m=>m.key===d.On_Date?.slice(0,7)));
    legacy.renderDaily(legacy.state.rawDailyRows);
    legacy.renderSummary(state.result.summary || []);
    $('overall-stats').hidden=true;
    $('student-grid-units').textContent=period?'Period counts · Monthly cells: present / configured student-periods':'Day counts · Monthly cells: present / eligible student-days';
    $('aa-workspace').innerHTML=`<div class="aa-context"><span class="aa-dot"></span>${period?'Period Wise Daily · Absence-only register':'Direct Monthly · Saved monthly totals'}<span>${esc($('analysis-course').value || 'All classes')} / ${esc($('analysis-section').value || 'All sections')}</span><div class="actions"><button data-export="csv">CSV</button><button data-export="xlsx">Excel</button><button data-export="pdf">PDF</button><button data-export="print">Print</button></div></div>`;
    if(state.view==='period') {renderPeriod();return;}
    $('aa-workspace').insertAdjacentHTML('beforeend',kpis([
        ['Working days',num(working),'Maximum class working days in range'],
        ['Students',num(students.length),'Students returned by the saved register'],
        ['Average attendance',pct(overall),`Weighted by eligible ${units()}`],
        [`Total absent ${units()}`,num(absent),'Separate from unique absent students'],
        [period?'Working sessions':`Below ${state.threshold||75}%`,period?num(Math.max(0,...classRows().map(g=>g.periods || 0))):num(students.filter(s=>{const a=aggregateMonths([s],selectedMonths(),model());return percentage(a.reduce((n,m)=>n+m.present,0),a.reduce((n,m)=>n+m.eligible,0))<(state.threshold||75) && a.some(m=>m.eligible);}).length),period?'Session counts; session duration is not recorded':'Among students with eligible working days']
    ]));
    if(state.view==='month') renderMonth();
    else {
        $('aa-workspace').insertAdjacentHTML('beforeend',`<div class="aa-overview-top">${panel('Overall attendance',chartBox('aa-donut'))}${panel('Daily attendance trend',period?chartBox('aa-daily-chart'):empty('Direct monthly entries do not contain daily attendance.'))}${panel('Classwise attendance ranking',chartBox('aa-ranking'))}</div><div class="aa-overview-bottom">${panel('Period-wise summary',period?chartBox('aa-overview-period-chart')+'<input type="date" id="aa-overview-date" aria-label="Session summary date" value="'+esc(state.date)+'"><button id="aa-open-period">View sessions →</button>':empty('Session analytics are available for Period Wise Daily only.'))}${panel('Monthly comparison',chartBox('aa-month-chart'))}${panel('Attendance calendar',heatmap())}</div>`);
        makeChart('aa-donut',{tooltip:{trigger:'item',formatter:'{b}: {c}'},title:{text:pct(overall),subtext:'Attendance',left:'center',top:'38%',textStyle:{fontSize:26,color:'#18132d'}},series:[{type:'pie',radius:['64%','83%'],label:{show:false},data:[{name:`Present ${units()}`,value:present},{name:`Absent ${units()}`,value:absent}]}]},p=>{if(period){state.status=p.dataIndex===1?'absent':'present';go('period','matrix');}else{legacy.studentMetricFilter=row=>Object.values(row.months || {}).some(m=>Number(p.dataIndex===1?m.absent:m.present)>0);legacy.renderStudents(students);showToast(`Student grid filtered to records with ${p.dataIndex===1?'absent':'present'} days. Analyze to reset.`,'info');document.querySelector('[data-subview="students"]')?.click();$('student-table').scrollIntoView({behavior:'smooth'});}});
        const days=new Map();
        for(const d of legacy.state.rawDailyRows){const v=days.get(d.On_Date)||{eligible:0,absent:0};v.eligible+=Number(d.students || 0)*Number(d.Hours || 0);v.absent+=Number(d.absent_period_marks||0);days.set(d.On_Date,v);}
        const dates=[...days.keys()].sort();
        makeChart('aa-daily-chart',{...lineOption(dates,dates.map(d=>percentage(days.get(d).eligible-days.get(d).absent,days.get(d).eligible))),dataZoom:[{type:'inside'},{type:'slider',height:14,bottom:0}],series:[{...lineOption([],[]).series[0],data:dates.map(d=>percentage(days.get(d).eligible-days.get(d).absent,days.get(d).eligible)),markPoint:{data:[{type:'min',name:'Lowest'},{type:'max',name:'Highest'}],label:{formatter:p=>pct(p.value)}}}]},p=>{state.date=dates[p.dataIndex];go('period','matrix');});
        $('aa-open-period')?.addEventListener('click',()=>{state.date=$('aa-overview-date').value;go('period','matrix');});
        $('aa-overview-date')?.addEventListener('change',e=>{state.date=e.target.value;loadDay();});
    }
    if(state.view==='overview' && period){
        const sessionCount=Math.max(0,...state.day.map(s=>s.hours));
        const totals=Array.from({length:sessionCount},(_,i)=>sessionTotals(state.day,i));
        makeChart('aa-overview-period-chart',lineOption(totals.map((_,i)=>`P${i+1}`),totals.map(t=>t.percent),true),p=>{state.period=p.dataIndex;go('period','matrix');});
    }
    commonCharts();bindWorkspace();
}
function heatmap() {
    if(model()==='month_wise')return empty('Daily dates and holidays are not stored in Direct Monthly records. Select a month to inspect its saved totals.');
    const month=state.selectedMonth || selectedMonths().find(m=>(state.result.daily_rows || []).some(d=>d.On_Date?.startsWith(m.key)))?.key || selectedMonths()[0]?.key;
    if(!month)return empty('Select an academic month.');
    const [year,mo]=month.split('-').map(Number), first=(new Date(year,mo-1,1).getDay()+6)%7;
    const count=new Date(year,mo,0).getDate();
    const daily=state.result.daily_rows || [];
    return `<div class="aa-calendar-heading">${esc(month)} <span>Click a date to inspect</span></div><div class="aa-calendar">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<b>${d}</b>`).join('')}${'<span></span>'.repeat(first)}${Array.from({length:count},(_,i)=>{const date=`${month}-${String(i+1).padStart(2,'0')}`, rows=daily.filter(d=>d.On_Date===date);const eligible=rows.reduce((n,r)=>n+Number(r.students || 0)*Number(r.Hours || 0),0), missed=rows.reduce((n,r)=>n+Number(r.absent_period_marks || 0),0);const p=percentage(eligible-missed,eligible);return `<button data-date="${date}" class="${p==null?'missing':p>=98?'excellent':p>=94?'good':'low'}" title="${date}: ${p==null?'No saved working record; holiday status unavailable':pct(p)}">${i+1}</button>`;}).join('')}</div><div class="aa-legend"><span>🟩 ≥98%</span><span>🟢 94–97.9%</span><span>🟠 &lt;94%</span><span>○ No working record</span></div>`;
}
function monthDetailRow(month) {
    if(state.expandedMonth!==month.key)return '';
    const rows=studentsInRange().map(student=>({student,month:aggregateMonths([student],[month],model())[0]})).filter(r=>r.month.eligible);
    return `<tr class="detail-row"><td colspan="8"><div class="detail-box"><h3>${esc(month.label)} · student breakdown</h3>${table(['Student','Class / section',`Present ${units()}`,`Absent ${units()}`,'Attendance'],rows.slice(0,50).map(r=>tr([esc(r.student.Stud_Name),`${esc(r.student.Course)} · ${esc(r.student.Section)}`,num(r.month.present),num(r.month.absent),pct(r.month.percent)])))}${rows.length>50?'<p>First 50 students. Use the student academic-year grid below for the full paginated breakdown and export.</p>':''}</div></td></tr>`;
}
function renderMonth() {
    const selected=state.months.find(m=>m.key===state.selectedMonth)||state.months.find(m=>m.eligible)||state.months[0];
    state.selectedMonth=selected?.key || '';
    $('aa-workspace').insertAdjacentHTML('beforeend',`<div class="aa-month-top">${panel('Monthly attendance trend',chartBox('aa-month-chart'))}${panel(`${esc(selected?.label || 'Month')} summary`,selected?`<dl class="aa-summary"><dt>Working days</dt><dd>${num(selected.working)}</dd><dt>Students with eligible days</dt><dd>${num(selected.students)}</dd><dt>Present ${units()}</dt><dd>${num(selected.present)}</dd><dt>Absent ${units()}</dt><dd>${num(selected.absent)}</dd><dt>Attendance</dt><dd>${pct(selected.percent)}</dd></dl><p class="aa-muted">${model()==='period_wise'?'Period totals use saved working sessions. The student grid uses these same period totals. Existing day equivalents remain available in monthly details and exports.':'Missing monthly fields cannot be distinguished from saved zero values by the existing register.'}</p>`:empty('No months in range.'))}${panel('Classwise monthly performance',chartBox('aa-ranking'))}</div>${panel('Monthly comparison',table(['Month','Working days','Students',`Present ${units()}`,`Absent ${units()}`,'Attendance','Change','Details'],state.months.map((m,i)=>tr([esc(m.label),num(m.working),num(m.students),num(m.present),num(m.absent),`<span class="percent-pill ${m.percent==null?'none':m.percent>=(state.threshold||75)?'high':'low'}">${pct(m.percent)}</span>`,i&&m.percent!=null&&state.months[i-1].percent!=null?`${num(m.percent-state.months[i-1].percent)} pp`:'—',`<button data-month="${m.key}">${state.expandedMonth===m.key?'Hide details':'View details'}</button>`])+monthDetailRow(m)),'aa-month-table'))}${panel('Selected month attendance calendar',heatmap())}`);
}
async function loadDay() {
    if(model()!=='period_wise')return;
    const id=++state.request;
    const date=state.date || (state.result?.daily_rows || [])[0]?.On_Date || `${selectedMonths()[0]?.key || new Date().toISOString().slice(0,7)}-01`;
    state.date=date;state.day=[];
    $('aa-status').textContent='Loading saved session records…';
    try {
        const params=new URLSearchParams({on_date:date,academic_year:$('analysis-academic-year').value,course:$('analysis-course').value,section:$('analysis-section').value,limit:'5000'});
        const result=await apiClient.get(`/student-attendance/day-students?${params}`);
        if(id!==state.request)return;
        state.day=result.students || [];state.page=0;
        $('aa-status').textContent=state.day.length>=5000?'Showing the first 5,000 students. Narrow the class/section filter for complete results.':'Absence-only attendance loaded. Students are present in every configured period unless an absence is recorded.';
        if(state.quality)$('aa-status').textContent+=' Data quality: '+state.quality;
        if(state.view!=='month')render();
    }catch(error){if(id===state.request){$('aa-status').textContent=`Session records could not be loaded: ${error.message}`;if(state.view!=='month')render();}}
}
function filteredDay() {
    return state.day.filter(s=>[s.Stud_Name,s.Stud_ID,s.AdmnNo,s.Course,s.Section].some(v=>String(v || '').toLowerCase().includes(state.query.toLowerCase())))
        .filter(s=>!state.status || periodStatus(s,state.period)===state.status)
        .filter(s=>matchesTransition(s,state.from,state.to,state.pattern))
        .sort((a,b)=>state.sortAbsent?(b.absent_period_count-a.absent_period_count):String(a.Stud_Name).localeCompare(String(b.Stud_Name)));
}
function renderPeriod() {
    if(model()!=='period_wise'){$('aa-workspace').insertAdjacentHTML('beforeend',panel('Session analysis',empty('Direct Monthly stores day counts only. Select Period Wise Daily in Attendance model to inspect individual sessions.')));bindWorkspace();return;}
    const count=Math.max(0,...state.day.map(s=>s.hours));
    state.period=Math.min(state.period,Math.max(0,count-1));
    const sessions=Array.from({length:count},(_,i)=>sessionTotals(state.day,i));
    const present=sessions.reduce((n,s)=>n+s.present,0), absent=sessions.reduce((n,s)=>n+s.absent,0);
    const valid=sessions.map((s,i)=>({...s,i})).filter(s=>s.percent!=null).sort((a,b)=>b.percent-a.percent);
    $('aa-workspace').insertAdjacentHTML('beforeend',`<div class="aa-session-tools">${field('Date',`<input id="aa-date" type="date" value="${esc(state.date)}">`)}${field('Selected session',`<select id="aa-period">${periodOptions(state.period)}</select>`)}${field('Student search',`<input id="aa-search" type="search" placeholder="Name, student ID or admission no." value="${esc(state.query)}">`)}${field('Status in selected session',`<select id="aa-session-status"><option value="">All statuses</option>${['present','absent','non_working'].map(s=>`<option value="${s}" ${state.status===s?'selected':''}>${esc(s.replace('_',' '))}</option>`).join('')}</select>`)}<button id="aa-day-refresh">Refresh sessions</button></div>${kpis([['Configured sessions',num(count),'Actual configured session count'],['Students included',num(state.day.length),'Present by default unless marked absent'],['Session attendance',pct(percentage(present,present+absent)),'Configured student-periods; absence-only policy'],['Absent period marks',num(absent),`${num(state.day.filter(s=>s.absent_period_count>0).length)} unique students absent`],['Highest / lowest',valid.length?`P${valid[0].i+1} / P${valid.at(-1).i+1}`:'—',valid.length?`${pct(valid[0].percent)} / ${pct(valid.at(-1).percent)}`:'No marked sessions']])}<div class="aa-period-top">${panel(`Session attendance trend · ${esc(state.date)}`,chartBox('aa-period-chart'))}${panel('Session insights',`<div class="aa-insight">${valid.length?`<b>Lowest: P${valid.at(-1).i+1} · ${pct(valid.at(-1).percent)}</b><p>${num(valid.at(-1).absent)} absent period marks in this session.</p>`:'No marked attendance on this date.'}</div><p class="aa-muted">Only absences are marked in this register. Students are present by default in every configured period unless an absence is recorded, matching StudentAttendance. A missing individual or class/date record does not mean unmarked. Late and approved leave are not recorded.</p>`)}</div>${panel('Student session attendance matrix',`<div class="aa-transition">${field('Pattern',`<select id="aa-pattern"><option value="">All students</option><option value="pa">Present → Absent</option><option value="ap">Absent → Present</option><option value="specific">Absent both selected sessions</option><option value="all">Absent all sessions</option><option value="consecutive">Absent consecutive sessions</option></select>`)}${field('From session',`<select id="aa-transition-from">${periodOptions(state.from)}</select>`)}${field('To session',`<select id="aa-transition-to">${periodOptions(state.to)}</select>`)}<label><input id="aa-sort-absent" type="checkbox" ${state.sortAbsent?'checked':''}> Most absent first</label></div><div id="aa-matrix"></div><div class="aa-pager"><button id="aa-prev">← Previous</button><span id="aa-page-label"></span><button id="aa-next">Next →</button></div>`)}${panel('Session-wise absentee list',`<p class="aa-muted">Absent in P${state.period+1} · Current student search and transition filters apply.</p><button id="aa-export-absent">Export absentee report</button><div id="aa-absentees"></div>`)}<details class="aa-panel"><summary>Advanced period analytics & data quality</summary><div id="aa-advanced"></div><p class="aa-muted">Session totals describe the selected date. Recurrence and weekday counts use saved absence detail across the selected month range. No subject, teacher, session duration or holiday mapping is fabricated.</p></details>`);
    $('aa-pattern').value=state.pattern;
    renderAdvanced();
    renderMatrix();
    const option=lineOption(sessions.map((_,i)=>`P${i+1}`),sessions.map(s=>s.percent),true);
    option.tooltip={trigger:'axis',formatter:params=>{const s=sessions[params[0].dataIndex];return `P${params[0].dataIndex+1}<br>Attendance: ${pct(s.percent)}<br>Present: ${s.present}<br>Absent: ${s.absent}`;}};
    option.series[0].data=sessions.map((s,i)=>({value:s.percent,itemStyle:{color:i===state.period?'#fb7185':'#946aff'}}));
    makeChart('aa-period-chart',option,p=>{state.period=p.dataIndex;state.subviews.period='matrix';render();});
    $('aa-advanced').innerHTML=table(['Session','Present','Absent marks','Attendance'],sessions.map((s,i)=>tr([`P${i+1}`,num(s.present),num(s.absent),pct(s.percent)])));
    $('aa-date').addEventListener('change',e=>{state.date=e.target.value;loadDay();});
    $('aa-day-refresh').onclick=loadDay;
    $('aa-period').onchange=e=>{state.period=Number(e.target.value);state.page=0;render();};
    $('aa-search').oninput=e=>{state.query=e.target.value;state.page=0;renderMatrix();};
    $('aa-session-status').onchange=e=>{state.status=e.target.value;state.page=0;renderMatrix();};
    for(const [id,key] of [['aa-pattern','pattern'],['aa-transition-from','from'],['aa-transition-to','to']])$(id).onchange=e=>{state[key]=key==='pattern'?e.target.value:Number(e.target.value);state.page=0;renderMatrix();};
    $('aa-sort-absent').onchange=e=>{state.sortAbsent=e.target.checked;renderMatrix();};
    $('aa-prev').onclick=()=>{state.page=Math.max(0,state.page-1);renderMatrix();};
    $('aa-next').onclick=()=>{state.page++;renderMatrix();};
    $('aa-export-absent').onclick=()=>exportRows(absenteeRows(),'csv','session-absentees');
    bindWorkspace();
}
function renderAdvanced() {
    const history=studentsInRange().flatMap(student=>(student.absence_details || []).filter(d=>d.source==='Period-wise entry').map(d=>({...d,student})));
    const missed=PERIODS.map((period,i)=>({period:`P${i+1}`,details:history.filter(d=>(d.absent_periods || []).includes(period))})).filter(p=>p.details.length);
    const repeat=studentsInRange().map(student=>({student,details:(student.absence_details || []).filter(d=>(d.absent_periods || []).includes(PERIODS[state.period]))})).filter(s=>s.details.length>1).sort((a,b)=>b.details.length-a.details.length);
    const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const byWeekday=weekdays.map((day,i)=>({day,count:history.filter(d=>{const date=new Date(`${d.date}T12:00:00`);return (date.getDay()+6)%7===i;}).reduce((n,d)=>n+(d.absent_periods || []).length,0)}));
    const classMap=new Map();
    for(const student of state.day){const key=`${student.Course} · ${student.Section}`;if(!classMap.has(key))classMap.set(key,[]);classMap.get(key).push(student);}
    const advanced=document.createElement('div');advanced.className='aa-advanced-extra';
    advanced.innerHTML=`<h3>Most frequently missed sessions · selected month range</h3>${table(['Session','Absent student-session occurrences'],missed.map(p=>tr([p.period,num(p.details.length)])))}<h3>Students repeatedly absent in P${state.period+1}</h3>${table(['Student','Class / section','Dates'],repeat.map(r=>tr([esc(r.student.Stud_Name),`${esc(r.student.Course)} · ${esc(r.student.Section)}`,esc(r.details.map(d=>d.date).join(', '))])))}<h3>Absence marks by weekday · selected month range</h3>${table(['Weekday','Absent period marks'],byWeekday.map(w=>tr([w.day,num(w.count)])))}<h3>Class / section comparison · selected session and date</h3>${table(['Class / section','Present','Absent','Attendance'],[...classMap].map(([key,rows])=>{const t=sessionTotals(rows,state.period);return tr([esc(key),num(t.present),num(t.absent),pct(t.percent)]);}))}`;
    $('aa-advanced').after(advanced);
}
function absenteeRows() {
    return filteredDay().filter(s=>periodStatus(s,state.period)==='absent').map(s=>({'Student ID':s.Stud_ID,Name:s.Stud_Name,'Admission number':s.AdmnNo,Class:s.Course,Section:s.Section,Date:state.date,Session:`P${state.period+1}`,Status:'Absent','Other periods':PERIODS.slice(0,s.hours).map((_,i)=>`P${i+1}: ${periodStatus(s,i)}`).join('; ')}));
}
function renderMatrix() {
    if(!$('aa-matrix'))return;
    const rows=filteredDay(), count=Math.max(0,...state.day.map(s=>s.hours)),size=50;
    state.page=Math.min(state.page,Math.max(0,Math.ceil(rows.length/size)-1));
    $('aa-matrix').innerHTML=table(['Student','Student ID','Admission no.','Class',...Array.from({length:count},(_,i)=>`<button data-select-period="${i}" class="${i===state.period?'aa-selected':''}">P${i+1}</button>`),'Absent sessions'],rows.slice(state.page*size,(state.page+1)*size).map(s=>tr([`<button data-student="${esc(s.Stud_ID)}">${esc(s.Stud_Name)}</button>`,esc(s.Stud_ID),esc(s.AdmnNo),`${esc(s.Course)} · ${esc(s.Section)}`,...Array.from({length:count},(_,i)=>`<button class="aa-cell ${i===state.period?'aa-selected':''}" data-student="${esc(s.Stud_ID)}" data-session="${i}" aria-label="${esc(s.Stud_Name)} P${i+1} ${periodStatus(s,i)}">${badge(periodStatus(s,i))}</button>`),num(s.absent_period_count)])),'aa-matrix-table');
    $('aa-page-label').textContent=`${rows.length ? state.page*size+1 : 0}–${Math.min(rows.length,(state.page+1)*size)} of ${rows.length} students`;
    $('aa-prev').disabled=state.page===0;$('aa-next').disabled=(state.page+1)*size>=rows.length;
    $('aa-absentees').innerHTML=table(['Student','Student ID','Admission no.','Class / section','Date','Session','Other sessions','Details'],absenteeRows().slice(0,200).map(r=>tr([esc(r.Name),esc(r['Student ID']),esc(r['Admission number']),`${esc(r.Class)} · ${esc(r.Section)}`,esc(r.Date),badge('absent',r.Session),esc(r['Other periods']),`<button data-student="${esc(r['Student ID'])}">View student</button>`])));
    if(absenteeRows().length>200)$('aa-absentees').insertAdjacentHTML('beforeend','<p>Showing 200 rows. Export includes all matching absentees.</p>');
    bindStudentButtons();
    addColumnTools();
    document.querySelectorAll('[data-select-period]').forEach(b=>b.onclick=()=>{state.period=Number(b.dataset.selectPeriod);render();});
}
function bindStudentButtons() {
    document.querySelectorAll('[data-student]').forEach(b=>b.onclick=()=>openStudent(b.dataset.student,Number(b.dataset.session ?? state.period)));
}
function openStudent(id, session) {
    const s=state.day.find(s=>String(s.Stud_ID)===String(id));if(!s)return;
    let dialog=$('aa-drawer');
    if(!dialog){dialog=document.createElement('dialog');dialog.id='aa-drawer';document.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});}
    const totals=Array.from({length:s.hours},(_,i)=>periodStatus(s,i)),present=totals.filter(s=>s==='present').length,absent=totals.filter(s=>s==='absent').length;
    dialog.innerHTML=`<header><div><small>Student attendance · ${esc(state.date)}</small><h2>${esc(s.Stud_Name)}</h2><p>${esc(s.Course)} · ${esc(s.Section)} · ID ${esc(s.Stud_ID)} · Admission ${esc(s.AdmnNo)}</p></div><button id="aa-close-drawer" aria-label="Close student details">×</button></header><div class="aa-drawer-body"><div class="aa-insight">${`<b>${absent?`Absent in ${totals.map((v,i)=>v==='absent'?`P${i+1}`:'').filter(Boolean).join(', ')}`:'Present in all configured sessions'}</b>`}</div>${kpis([['Configured sessions',num(s.hours),'Present unless marked absent'],['Present / absent',`${present} / ${absent}`,'Session counts'],['Attendance',pct(percentage(present,present+absent)),'Configured sessions; absence-only policy']])}<div class="aa-timeline">${totals.map((v,i)=>`<div class="${i===session?'aa-selected':''}"><b>P${i+1}</b>${badge(v)}</div>`).join('')}</div><div class="actions"><button id="aa-student-prev">← Previous date</button><button id="aa-student-next">Next date →</button><button id="aa-student-export">Export student report</button></div><p class="aa-muted">Roll number, subject and teacher are unavailable in this attendance API. Student ID and admission number are shown as stored.</p></div>`;
    const history=(state.result.student_rows || []).find(r=>String(r.Stud_Id)===String(id))?.absence_details || [];
    dialog.querySelector('.aa-drawer-body').insertAdjacentHTML('beforeend',`<details><summary>Saved absence history in this academic year</summary>${table(['Date','Absent sessions','Day equivalent'],history.map(h=>tr([esc(h.date),esc((h.absent_periods || []).join(', ') || 'Session detail unavailable'),num(h.absent_days)])))}</details>`);
    $('aa-close-drawer').onclick=()=>dialog.close();
    for(const [button,delta] of [['aa-student-prev',-1],['aa-student-next',1]])$(button).onclick=async()=>{const d=new Date(`${state.date}T12:00:00`);d.setDate(d.getDate()+delta);state.date=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;dialog.close();await loadDay();openStudent(id,session);};
    $('aa-student-export').onclick=()=>exportRows(totals.map((status,i)=>({Name:s.Stud_Name,'Student ID':s.Stud_ID,Date:state.date,Session:`P${i+1}`,Status:status})),'csv','student-attendance');
    if(!dialog.open)dialog.showModal();
}
function exportRows(rows,type,name='attendance-analysis') {
    if(rows.length>1000&&!confirm(`Export ${rows.length} matching records?`))return;
    rows=rows.map(row=>({...row,'Analysis class':$('analysis-course').value||'All classes','Analysis section':$('analysis-section').value||'All sections','Academic year':$('analysis-academic-year').value,'Attendance model':model(),'Report units':units(),'Month range':selectedMonths().map(m=>m.label).join(', ')}));
    if(!rows.length){showToast('No matching records to export.','warning');return;}
    if(type==='xlsx'){legacy.writeWorkbook(rows,`${name}.xlsx`,'Attendance');return;}
    // Escape spreadsheet formula prefixes in text fields.
    const safeRows=rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='string' && /^[=+@\-]/.test(v)?`'${v}`:v])));
    const safe=window.XLSX.utils.sheet_to_csv(window.XLSX.utils.json_to_sheet(safeRows));
    const url=URL.createObjectURL(new Blob(['\ufeff',safe],{type:'text/csv;charset=utf-8;'}));
    const a=document.createElement('a');a.href=url;a.download=`${name}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function bindWorkspace() {
    addColumnTools();
    setupSecondaryTabs();
    document.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{state.date=b.dataset.date;go('period','matrix');});
    document.querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{state.selectedMonth=b.dataset.month;state.expandedMonth=state.expandedMonth===b.dataset.month?'':b.dataset.month;render();});
    document.querySelectorAll('[data-export]').forEach(b=>b.onclick=async()=>{
        const type=b.dataset.export;
        if(type==='print'){window.print();return;}
        if(type==='pdf'){
            try {
                const [{jsPDF},{default:autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')]);
                const doc=new jsPDF({orientation:'landscape'});
                const rows=currentExportRows();
                doc.setFontSize(17);doc.text(`Attendance analysis - ${state.view}`,14,17);
                doc.setFontSize(9);doc.text(`${$('analysis-academic-year').value} | ${model()} | ${$('analysis-course').value || 'All classes'} | ${$('analysis-section').value || 'All sections'}`,14,25);
                doc.text(`Units: ${units()} | ${state.view==='period'?state.date:selectedMonths().map(m=>m.label).join(', ')}`,14,31);
                if(rows.length)autoTable(doc,{head:[Object.keys(rows[0])],body:rows.map(r=>Object.values(r).map(v=>v==null?'No marked data':String(v))),startY:38,styles:{fontSize:8},headStyles:{fillColor:[117,69,245]},margin:{left:14,right:14}});
                else doc.text('No matching saved records.',14,42);
                doc.save('attendance-analysis.pdf');
            }catch(e){showToast(`PDF export failed: ${e.message}`,'error');}return;
        }
        const rows=currentExportRows();
        exportRows(rows,type);
    });
}
function setupSecondaryTabs() {
    const workspace=$('aa-workspace');
    const sectionFor=id=>$(id)?.closest('section.panel, section.aa-panel, details.aa-panel');
    const legacySections={classes:sectionFor('summary-grid'),register:sectionFor('daily-table'),students:sectionFor('student-table')};
    const groups=state.view==='overview' ? [
        ['dashboard','Dashboard',workspace.querySelector('.aa-overview-top')],
        ['trends','Trends & calendar',workspace.querySelector('.aa-overview-bottom')],
        ['classes','Class summary',legacySections.classes],
        ['register','Daily register',legacySections.register],
        ['students','Student records',legacySections.students],
    ] : state.view==='period' ? [
        ['matrix','Student matrix',sectionFor('aa-matrix')],
        ['trends','Session trends',workspace.querySelector('.aa-period-top')],
        ['absentees','Absentee list',sectionFor('aa-absentees')],
        ['advanced','Advanced insights',sectionFor('aa-advanced')],
    ] : [
        ['dashboard','Dashboard',workspace.querySelector('.aa-month-top')],
        ['comparison','Monthly comparison',sectionFor('aa-month-table')],
        ['students','Student monthly grid',legacySections.students],
        ['calendar','Attendance calendar',[...workspace.children].find(el=>el.matches('section.aa-panel') && el.querySelector('h2')?.textContent==='Selected month attendance calendar')],
    ];
    const available=groups.filter(([, ,node])=>node);
    if(!available.length)return;
    if(!available.some(([key])=>key===state.subviews[state.view]))state.subviews[state.view]=available[0][0];
    const nav=document.createElement('nav');nav.className='aa-subtabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label',`${state.view} sections`);
    nav.innerHTML=available.map(([key,label])=>`<button type="button" role="tab" id="aa-subtab-${state.view}-${key}" data-subview="${key}" aria-controls="aa-subpanel-${state.view}-${key}">${label}</button>`).join('');
    const anchor=workspace.querySelector(':scope > .aa-kpis') || workspace.querySelector('.aa-context');
    anchor.after(nav);
    const select=key=>{
        state.subviews[state.view]=key;
        for(const [groupKey,,node] of available){
            node.hidden=groupKey!==key;node.id=`aa-subpanel-${state.view}-${groupKey}`;
            node.setAttribute('role','tabpanel');node.setAttribute('aria-labelledby',`aa-subtab-${state.view}-${groupKey}`);
            if(groupKey===key && node.tagName==='DETAILS')node.open=true;
        }
        nav.querySelectorAll('button').forEach(button=>{
            const active=button.dataset.subview===key;
            button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;
        });
        requestAnimationFrame(()=>{state.charts.forEach(chart=>chart.resize());sharedGrids.resizeVisible();});
    };
    nav.querySelectorAll('button').forEach((button,index)=>{
        button.onclick=()=>select(button.dataset.subview);
        button.onkeydown=event=>{
            if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
            event.preventDefault();const buttons=[...nav.querySelectorAll('button')];
            const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowRight'?1:buttons.length-1))%buttons.length;
            select(buttons[next].dataset.subview);buttons[next].focus();
        };
    });
    select(state.subviews[state.view]);
}
function currentExportRows() {
    const sub=state.subviews[state.view];
    const kind={classes:'classes',register:'register',students:'students'}[sub];
    if(kind && sharedGrids) return sharedGrids.exportRecords(kind);
    if(state.subviews[state.view]==='students') return legacy.state.currentStudentRows.map(student=>{
        const stats=legacy.calculateStudentStats(student);
        return {'Student ID':student.Stud_Id,Name:student.Stud_Name,Class:student.Course,Section:student.Section,Present:stats.present,Working:stats.working,Absent:stats.absent,Units:units(),Percentage:stats.working?stats.percent:null,...Object.fromEntries(legacy.state.months.map(month=>[month.label,student.months?.[month.key]?.recorded===false?'Not marked':student.months?.[month.key]?.working?`${student.months[month.key].present} / ${student.months[month.key].working}`:'No eligible record']))};
    });
    return state.view==='period'?filteredDay().map(s=>({'Student ID':s.Stud_ID,Name:s.Stud_Name,Class:s.Course,Section:s.Section,Date:state.date,...Object.fromEntries(PERIODS.slice(0,s.hours).map((_,i)=>[`P${i+1}`,periodStatus(s,i)]))})):state.view==='month'?state.months.map(m=>({Month:m.label,Working:m.working,Students:m.students,Present:m.present,Absent:m.absent,Units:units(),Percentage:m.percent})):classRows().map(g=>({Class:g.course,Section:g.section,Students:g.students.length,Working:g.working,Present:g.present,Absent:g.absent,Units:units(),Percentage:g.percent}));
}
function addColumnTools() {
    const monthly=$('aa-month-table');
    if(monthly && !monthly.dataset.sortable){
        monthly.dataset.sortable='true';
        monthly.querySelectorAll('th').forEach((header,index)=>{
            if(index===7)return;
            const button=document.createElement('button');button.className='sort-btn';button.textContent=header.textContent;header.textContent='';header.append(button);
            button.onclick=()=>{const dir=button.dataset.dir==='asc'?-1:1;button.dataset.dir=dir===1?'asc':'desc';const all=[...monthly.tBodies[0].rows],details=new Map(all.filter(r=>r.classList.contains('detail-row')).map(r=>[r.previousElementSibling,r]));const rows=all.filter(r=>!r.classList.contains('detail-row'));rows.sort((a,b)=>{const av=a.cells[index].textContent,bv=b.cells[index].textContent;const an=Number(av.replaceAll(/[^0-9.\-]/g,'')),bn=Number(bv.replaceAll(/[^0-9.\-]/g,''));return (index===0?av.localeCompare(bv):an-bn)*dir;});monthly.tBodies[0].append(...rows.flatMap(r=>details.has(r)?[r,details.get(r)]:[r]));};
        });
    }
    document.querySelectorAll('#aa-workspace .table-wrap, #summary-grid .table-wrap, #student-table-wrapper').forEach(wrap=>{
        const grid=wrap.querySelector('table');
        if(!grid || grid.classList.contains('aa-shared-grid') || wrap.querySelector('.aa-columns'))return;
        const picker=document.createElement('details');picker.className='aa-columns';
        picker.innerHTML='<summary>Columns</summary><div>'+[...grid.querySelectorAll('thead th')].map((h,i)=>`<label><input type="checkbox" checked data-column="${i}"> ${esc(h.textContent)}</label>`).join('')+'</div>';
        wrap.prepend(picker);
        picker.querySelectorAll('input').forEach(input=>input.onchange=()=>{const index=Number(input.dataset.column);grid.querySelectorAll('tr').forEach(row=>{if(row.children[index])row.children[index].hidden=!input.checked;});});
    });
}
legacy.onStudentsRendered = () => {
    const wrap=$('student-table').closest('.table-wrap');wrap.id='student-table-wrapper';wrap.querySelector('.aa-columns')?.remove();addColumnTools();
    const size=legacy.gridPageSize || 50;
    const rows=legacy.state.currentStudentRows.slice((legacy.studentPage || 0)*size,((legacy.studentPage || 0)+1)*size);
    document.querySelectorAll('#student-table tbody tr:not(.detail-row)').forEach((tr,index)=>{
        const student=rows[index];if(!student)return;
        tr.querySelectorAll('.month-cell').forEach((cell,monthIndex)=>{
            const open=()=>openMonthlyStudent(student,legacy.state.months[monthIndex]);
            cell.onclick=open;cell.onkeydown=e=>{if(e.key==='Enter' || e.key===' '){e.preventDefault();open();}};
        });
    });
};
function openMonthlyStudent(student,month) {
    if(!month)return;
    let dialog=$('aa-month-detail');
    if(!dialog){dialog=document.createElement('dialog');dialog.id='aa-month-detail';dialog.className='aa-month-dialog';document.body.append(dialog);}
    const saved=student.months?.[month.key];
    const totals=aggregateMonths([student],[month],model())[0];
    const details=(student.absence_details || []).filter(d=>String(d.date).startsWith(month.key) || d.label===month.label);
    dialog.innerHTML=`<header><div><small>${esc(month.label)} · ${esc(model())}</small><h2>${esc(student.Stud_Name)}</h2><p>${esc(student.Course)} · ${esc(student.Section)} · ${esc(student.Stud_Id)}</p></div><button id="aa-month-close">Close</button></header><div class="aa-drawer-body">${saved?`<dl class="aa-summary"><dt>Working days</dt><dd>${num(saved.working)}</dd><dt>Present ${units()}</dt><dd>${num(totals.present)}</dd><dt>Absent ${units()}</dt><dd>${num(totals.absent)}</dd><dt>Attendance</dt><dd>${pct(totals.percent)}</dd></dl>`:empty('No record for this month in the selected range.')}${table(['Date / month','Absent days (existing equivalent)','Absent period marks','Source'],details.map(d=>tr([esc(d.date || d.label),num(d.absent_days),num(d.absent_period_marks),esc(d.source)])))}<p class="aa-muted">${model()==='period_wise'?'Percentages use eligible student-periods. Day equivalents retain the existing institutional formula.':'Direct Monthly does not store daily attendance dates.'}</p><button id="aa-month-student-export">Export this student / month</button></div>`;
    $('aa-month-close').onclick=()=>dialog.close();
    $('aa-month-student-export').onclick=()=>exportRows([{Name:student.Stud_Name,'Student ID':student.Stud_Id,Month:month.label,Present:totals.present,Absent:totals.absent,Units:units(),Percentage:totals.percent}],'csv','student-month');
    const trigger=document.activeElement;dialog.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus();},{once:true});dialog.showModal();
}
let refreshing=false;
async function refresh() {
    if(refreshing)return;
    if($('aa-from').value && $('aa-to').value && $('aa-from').value>$('aa-to').value){$('aa-status').textContent='From month must be before To month.';return;}
    refreshing=true;const previous=state.result;
    state.request++;$('load-analysis-btn').disabled=true;$('aa-workspace').setAttribute('aria-busy','true');
    $('aa-status').textContent='Loading saved attendance…';
    try{await legacy.loadAnalysis();}
    catch(e){state.result=previous;if(previous)render();$('aa-status').textContent=`Attendance could not be loaded: ${e.message}. Previous results retained. `;const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=refresh;$('aa-status').append(retry);}
    finally{refreshing=false;$('load-analysis-btn').disabled=false;$('aa-workspace').setAttribute('aria-busy','false');document.dispatchEvent(new Event('analysis-updated'));}
}
legacy.renderSummary = function(rows) {
    if (!state.result) return;
    const query=this.state.filters.summary.toLowerCase();
    const groups=classRows().filter(g=>!legacy.gridPredicate || legacy.gridPredicate('classes',g)).filter(g=>[g.course,g.section,g.working,g.absent].some(v=>String(v).toLowerCase().includes(query)));
    const {key,dir}=this.state.sorts.summary;
    const values={Course:g=>`${g.course} ${g.section}`,working_days:g=>g.working,total_absent_marks:g=>g.absent,Section:g=>g.section,students:g=>g.students.length,periods:g=>g.periods,present:g=>g.present,percent:g=>g.percent ?? -1};
    const getValue=key?.startsWith('month:')?g=>aggregateMonths(g.students,selectedMonths(),model()).find(m=>m.key===key.slice(6))?.percent ?? -1:values[key]||values.Course;
    groups.sort((a,b)=>this.compareValues(getValue(a),getValue(b))*(dir==='desc'?-1:1));
    $('summary-grid').innerHTML=table(['Class','Section','Students','Working days','Working sessions',`Present ${units()}`,`Absent ${units()}`,'Attendance','Details'],groups.map((g,i)=>tr([esc(g.course),esc(g.section),num(g.students.length),num(g.working),num(g.periods),num(g.present),num(g.absent),pct(g.percent),`<button data-class-detail="${i}">View details</button>`])));
    document.querySelectorAll('[data-class-detail]').forEach(b=>b.onclick=()=>{filterClass(groups[Number(b.dataset.classDetail)]);go(model()==='period_wise'?'period':'month');});
    this.onSummaryRendered?.(groups);
};
legacy.onLoaded=result=>{
    state.result=result;
    state.updatedAt=new Date();state.day=[];document.dispatchEvent(new Event('analysis-updated'));
    for(const id of ['aa-from','aa-to']){
        const value=$(id).value;$(id).innerHTML='<option value="">Entire academic year</option>'+result.months.map(m=>`<option value="${m.key}">${esc(m.label)}</option>`).join('');
        if(result.months.some(m=>m.key===value))$(id).value=value;
    }
    if(!result.months.some(m=>m.key===state.selectedMonth))state.selectedMonth='';
    $('aa-status').textContent='Saved records loaded. Period and monthly sources are kept separate.';
    const duplicate=new Set(), warnings=[...(result.data_quality || [])];
    for(const d of result.daily_rows || []){
        const key=JSON.stringify([d.Course,d.Section,d.On_Date]);
        if(duplicate.has(key))warnings.push('Conflicting working records detected.');duplicate.add(key);
        if(Number(d.Hours)<=0 || Number(d.Hours)>12)warnings.push('Invalid configured session count.');
        if(Number(d.absent_period_marks)>Number(d.students)*Number(d.Hours))warnings.push('Absence marks exceed eligible student-periods.');
    }
    state.quality=[...new Set(warnings)].join(' ');
    if(state.quality)$('aa-status').textContent+=' Data quality: '+state.quality;
    render();if(state.view!=='month' && model()==='period_wise')loadDay();
};
const sharedGrids=installAttendanceGrids(legacy,{
    months:()=>legacy.state.months || [],
    units,
    monthsFor:students=>aggregateMonths(students,selectedMonths(),model()),
    allClasses:()=>classRows(),
    selectClassMonth:(group,month)=>{state.selectedMonth=month;filterClass(group);go('month','dashboard');},
    range:()=>selectedMonths().length ? `${selectedMonths()[0].label} – ${selectedMonths().at(-1).label}` : 'No months selected',
    updated:()=>state.updatedAt?.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) || 'Not loaded',
    toast:message=>showToast(message,'info'),
});
document.addEventListener('DOMContentLoaded',()=>{
    document.querySelectorAll('[data-view]').forEach((b,index)=>{
        b.onclick=()=>go(b.dataset.view);
        b.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...document.querySelectorAll('[data-view]')];const next=e.key==='Home'?0:e.key==='End'?2:(index+(e.key==='ArrowRight'?1:2))%3;tabs[next].focus();go(tabs[next].dataset.view);};
    });
    $('aa-filters-toggle').onclick=()=>{const open=document.querySelector('.aa-filter-fields').classList.toggle('aa-filter-open');$('aa-filters-toggle').setAttribute('aria-expanded',String(open));};
    $('aa-model').onchange=e=>{legacy.state.analysisMode=e.target.value;state.request++;state.day=[];state.date='';refresh();};
    for(const id of ['analysis-course','analysis-section','analysis-academic-year','analysis-start-month'])$(id).addEventListener('change',()=>{state.date='';refresh();});
    for(const id of ['aa-from','aa-to'])$(id).onchange=()=>{
        if($('aa-from').value && $('aa-to').value && $('aa-from').value>$('aa-to').value){$('aa-status').textContent='From month must be before To month.';return;}
        state.date='';state.selectedMonth='';render();
        if(state.view!=='month' && model()==='period_wise')loadDay();
    };
    $('load-analysis-btn').replaceWith($('load-analysis-btn').cloneNode(true));$('load-analysis-btn').onclick=refresh;
    window.addEventListener('resize',()=>state.charts.forEach(c=>c.resize()));
});

import {installAnalysisUsability} from './attendance-analysis-usability.mjs';
document.addEventListener('DOMContentLoaded',()=>installAnalysisUsability({state,legacy,render,refresh,currentExportRows,units}));
