import {apiClient, showToast} from './common/common.js';
import {installMonthlyTools} from './monthly-attendance-tools.mjs';
/** Enhances the existing attendance controller without changing its API contracts. */
export function enhanceAttendance(app) {
    const $ = id => document.getElementById(id);
    const esc = value => app.escapeHtml(value ?? '');
    const clone = value => JSON.parse(JSON.stringify(value));
    let periodBaseline = '{}', monthlyBaseline = [], periodHistory = [], monthlyHistory = [];
    let periodDirty = false, monthlyDirty = false, selected = new Set();
    let periodPage=0;const pageSize=25;
    app.getPagedStudents=function(){const rows=this.getVisibleStudents();periodPage=Math.min(periodPage,Math.max(0,Math.ceil(rows.length/pageSize)-1));return rows.slice(periodPage*pageSize,(periodPage+1)*pageSize);};
    let monthlyReady = false;
    let monthlyRedo = [], monthlyTools, savingMonthly = false, lastMonthlySave = '';
    const scopeValues = new Map();
    const monthlyInputs = () => [...document.querySelectorAll('.month-input')].sort((a,b)=>`${a.dataset.studId || ''}|${a.dataset.month}`.localeCompare(`${b.dataset.studId || ''}|${b.dataset.month}`));
    const monthlyValues = () => monthlyInputs().map(input => input.value);
    const monthlyIsDirty = () => monthlyReady && JSON.stringify(monthlyValues()) !== JSON.stringify(monthlyBaseline);
    const periodIsDirty = () => JSON.stringify(app.state.studentPeriodsMap) !== periodBaseline;
    function dirtyStatus() {
        periodDirty = periodIsDirty(); monthlyDirty = monthlyIsDirty();
        $('period-edit-status').textContent = periodDirty ? '● Unsaved changes' : 'All changes saved';
        $('period-edit-status').classList.toggle('dirty', periodDirty);
        if (!$('monthly-grid-body').querySelector('[aria-invalid="true"]')) $('monthly-feedback').textContent = monthlyDirty ? '● Unsaved changes · Save Monthly Present Days to keep your edits.' : '';
    }
    function rememberPeriod() { periodHistory.push(clone(app.state.studentPeriodsMap)); if (periodHistory.length > 30) periodHistory.shift(); }
    function rememberMonthly() { const values=monthlyValues(); if(JSON.stringify(monthlyHistory.at(-1))!==JSON.stringify(values)) monthlyHistory.push(values); if (monthlyHistory.length > 30) monthlyHistory.shift(); monthlyRedo=[]; }
    function restoreMonthly(values) { monthlyInputs().forEach((input, index) => { input.value = values[index] ?? input.value; }); monthlyAnalytics(); dirtyStatus(); }
    function wrap(name, after) { const original = app[name]; app[name] = function(...args) { const result = original.apply(this,args); if (result?.then) return result.then(value => { after?.(...args); return value; }); after?.(...args); return result; }; }
    const kpis = (id, labels, icons) => `<div class="attendance-kpis" id="${id}">${labels.map((label,i) => `<div class="attendance-kpi"><i class="ph ph-${icons[i]}" aria-hidden="true"></i><div><span>${label}</span><strong data-kpi="${i}">—</strong><small></small></div></div>`).join('')}</div>`;
    function setKpis(id, values) { values.forEach((value,i) => { const el = $(id)?.querySelector(`[data-kpi="${i}"]`); if(el) el.textContent=value; }); }
    const rate = value => value == null ? '—' : `${value.toFixed(1)}%`;
    function lineChart(points, labels) {
        const valid = points.map((value,i) => ({value,i})).filter(p => p.value != null);
        if (!valid.length) return '<div class="chart-empty">No recorded attendance available for this range.</div>';
        const x = i => 25 + i * 390 / Math.max(1, points.length-1), y = v => 132 - v * 1.1;
        return `<svg viewBox="0 0 440 160" role="img" aria-label="Attendance percentages by month">${[0,25,50,75,100].map(v=>`<line x1="25" x2="420" y1="${y(v)}" y2="${y(v)}" stroke="#e9edf5"/><text x="0" y="${y(v)+3}" fill="#8793a7" font-size="9">${v}%</text>`).join('')}<polyline class="trend-line" points="${valid.map(p=>`${x(p.i)},${y(p.value)}`).join(' ')}"/>${valid.map(p=>`<circle cx="${x(p.i)}" cy="${y(p.value)}" r="3.6" fill="white" stroke="#1764f5" stroke-width="2"><title>${esc(labels[p.i])}: ${rate(p.value)}</title></circle>`).join('')}</svg><div class="chart-labels">${labels.map(label=>`<span>${esc(label)}</span>`).join('')}</div>`;
    }
    function periodAnalytics() {
        const students=app.state.students, n=students.length, periods=app.getAvailablePeriods().length;
        const counts=students.map(s=>(app.state.studentPeriodsMap[s.Stud_ID] || []).length);
        const absent=counts.filter(v=>v>0).length, full=counts.filter(v=>v===periods).length, partial=absent-full;
        const marks=counts.reduce((a,b)=>a+b,0);
        setKpis('period-kpis',[n ? (app.state.isWorkingDay ? 'Yes' : 'No') : '—',absent,marks,n,n ? rate(100*(n*periods-marks)/(n*periods)) : '—']);
        if ($('full-day-total')) $('full-day-total').textContent=full;
        if ($('partial-day-total')) $('partial-day-total').textContent=partial;
        if (n) $('class-absents-total').textContent=absent;
        const present=n-absent;
        $('period-distribution').innerHTML=n ? `<div class="donut-layout"><div class="donut" style="background:conic-gradient(#04a658 0 ${present/n*100}%,#ff4c6e ${present/n*100}% ${(present+full)/n*100}%,#ffc44f ${(present+full)/n*100}% 100%)"><div class="donut-center"><strong>${n}</strong><span>Students</span></div></div><div class="donut-legend"><span>🟢 Present <b>${present}</b></span><span>🔴 Full-day absent <b>${full}</b></span><span>🟡 Partial-day absent <b>${partial}</b></span></div></div>` : '<div class="chart-empty">Load a class day to see attendance distribution.</div>';
        dirtyStatus();
    }
    function monthlyAnalytics() {
        const threshold=Number($('attendance-threshold')?.value || 75);
        const months=app.state.monthlyMonths || [], students=app.state.monthlyStudents || [];
        const inputs=monthlyInputs(), workings=inputs.filter(i=>i.classList.contains('working'));
        const working=Object.fromEntries(workings.map(i=>[i.dataset.month,Number(i.value)]));
        const monthNumber = column => ['January','February','March','April','May','June','July','August','September','October','November','December'].indexOf(column);
        const now=new Date(), current=new Date(now.getFullYear(),now.getMonth(),1);
        const eligible=months.filter(m=>Number(working[m.column])>0 && new Date(m.year,monthNumber(m.column),1)<=current);
        const denominator=eligible.reduce((sum,m)=>sum+working[m.column],0);
        const totals=new Map(students.map(s=>[String(s.Stud_ID),{student:s,present:0}]));
        let invalid=false;const inputIndex=new Map(inputs.map((input,index)=>[input,index]));
        for (const input of inputs) {
            const isWorking=input.classList.contains('working');
            const max=isWorking ? Number(input.dataset.maxDays) : Number(working[input.dataset.month] || 0);
            input.max=String(max);
            const value=Number(input.value), ok=input.value!=='' && Number.isFinite(value) && value>=0 && value<=max && (Number.isInteger(value*2) || !isWorking && input.dataset.savedValue!==undefined && value===Number(input.dataset.savedValue));
            input.setAttribute('aria-invalid', String(!ok)); input.title=ok ? '' : `Enter 0 to ${max}, in half-day increments.`;
            invalid ||= !ok;
            const idx=inputIndex.get(input);input.classList.toggle('modified',monthlyReady && input.value!==monthlyBaseline[idx]);
            if(!isWorking) {
                const percentage=max>0 ? value/max*100 : null;
                input.classList.toggle('low',percentage!=null&&percentage<threshold);input.classList.toggle('mid',percentage!=null&&percentage>=threshold&&percentage<Math.max(90,threshold));
                if(eligible.some(m=>m.column===input.dataset.month)) { const record=totals.get(input.dataset.studId); if(record) record.present+=Number.isFinite(value)?value:0; }
            }
        }
        const records=[...totals.values()].map(r=>({...r,percentage:denominator>0?r.present/denominator*100:null}));
        const valid=records.filter(r=>r.percentage!=null), average=valid.length ? valid.reduce((sum,r)=>sum+r.percentage,0)/valid.length:null;
        const low=valid.filter(r=>r.percentage<threshold).sort((a,b)=>a.percentage-b.percentage);
        setKpis('monthly-kpis',[students.length,rate(average),denominator,low.length,$('monthly-academic-year').value || '—']);
        for(const row of $('monthly-grid-body').rows) {
            const input=row.querySelector('.student-month-input');
            const record=input ? totals.get(input.dataset.studId) : null;
            const total=record?.present ?? denominator, percentage=record&&denominator?total/denominator*100:null;
            row.querySelector('.total-present')?.remove();row.querySelector('.total-rate')?.remove();
            row.dataset.percentage=percentage==null?'':String(percentage);
            row.insertAdjacentHTML('beforeend',`<td class="total-present"><strong>${Number(total.toFixed(2))}</strong></td><td class="total-rate"><span class="rate ${percentage!=null&&percentage<threshold?'low':percentage!=null&&percentage<Math.max(90,threshold)?'mid':''}">${rate(percentage)}</span></td>`);
        }
        const ranked=[...valid].sort((a,b)=>b.percentage-a.percentage);
        $('class-trend').innerHTML=ranked.length ? [['Highest Attendance',ranked[0].student.Stud_Name,ranked[0].percentage],['Lowest Attendance',ranked.at(-1).student.Stud_Name,ranked.at(-1).percentage],['Class Average','Recorded months only',average]].map(([label,name,value])=>`<div class="trend-stat"><div><span>${label}</span><small>${esc(name)}</small></div><strong>${rate(value)}</strong></div>`).join('') : '<div class="chart-empty">Load recorded monthly attendance to see class performance.</div>';
        const monthRates=months.map(m=>{if(!eligible.includes(m)||!students.length)return null;const values=inputs.filter(i=>i.classList.contains('student-month-input')&&i.dataset.month===m.column);return values.reduce((s,i)=>s+Number(i.value||0),0)/(working[m.column]*students.length)*100;});
        $('monthly-trend').innerHTML=lineChart(monthRates,months.map(m=>(m.label || m.column).split(' ')[0]));
        $('low-students').innerHTML=low.length ? low.map(r=>`<div class="low-student"><span>${esc(r.student.Stud_Name)} <small>(${esc(r.student.Stud_ID)})</small></span><span class="rate low">${rate(r.percentage)}</span><b>${r.present}<small> Present days</small></b></div>`).join('') : '<div class="chart-empty">No students below the threshold in recorded months.</div>';
        $('monthly-heatmap').innerHTML=months.map((m,i)=>`<div class="heatmap-cell ${monthRates[i]==null?'unrecorded':monthRates[i]<threshold?'low':monthRates[i]<Math.max(90,threshold)?'mid':''}" title="${esc(m.label)}: ${monthRates[i]==null?'Unrecorded or future month':rate(monthRates[i])}">${esc(m.label || m.column)}<strong>${rate(monthRates[i])}</strong></div>`).join('');
        $('monthly-feedback').textContent=invalid?'Some cells are invalid. Present days must be between 0 and working days; half days are supported.':'';
        $('save-monthly-attendance-btn').disabled=invalid;
        dirtyStatus();
        monthlyTools?.update({ready:monthlyReady,baseline:monthlyBaseline,inputs,undo:monthlyHistory.length,redo:monthlyRedo.length,saving:savingMonthly,lastSave:lastMonthlySave,threshold});
    }
    function filterMonthly() {
        const search=$('monthly-search').value.toLowerCase().trim(), sort=$('monthly-sort').value;
        const body=$('monthly-grid-body');const rows=[...body.rows].filter(r=>r.querySelector('.student-month-input'));
        rows.sort((a,b)=>sort==='attendance'?Number(a.querySelector('.total-present')?.textContent)-Number(b.querySelector('.total-present')?.textContent):(sort==='id'?a.cells[0].textContent:a.cells[1].textContent).localeCompare(sort==='id'?b.cells[0].textContent:b.cells[1].textContent,undefined,{numeric:true}));
        rows.forEach(r=>{r.hidden=!r.textContent.toLowerCase().includes(search)||($('monthly-low-only')?.checked&&(r.dataset.percentage===''||Number(r.dataset.percentage)>=Number($('attendance-threshold').value)));body.appendChild(r);});
        monthlyTools?.count();
    }
    const init=app.init;
    app.init=async function() {
        $('period-wise-panel').insertAdjacentHTML('afterend',kpis('period-kpis',['Working Day','Absent Students','Period Absences','Total Students','Attendance Percentage'],['calendar-check','users','stack','users-three','chart-donut']));
        $('period-kpis').setAttribute('data-period-section','');$('period-kpis').setAttribute('data-period-entry-section','');
        $('monthly-status').insertAdjacentHTML('afterend',kpis('monthly-kpis',['Total Students','Average Attendance','Total Working Days','Below Threshold','Academic Year'],['users-three','target','calendar-blank','warning','graduation-cap']));
        $('month-wise-panel').insertAdjacentHTML('beforeend',`<div class="attendance-insights"><section class="panel"><h3>Class Trend (Monthly)</h3><p>Overall attendance performance for this class.</p><div id="class-trend"></div></section><section class="panel"><h3>Monthly Attendance Trend</h3><p>Class average · recorded academic-year months</p><div id="monthly-trend"></div></section><section class="panel"><h3>Low-Attendance Students</h3><label>Threshold <input id="attendance-threshold" type="number" min="1" max="100" value="75" style="width:52px"> %</label><div id="low-students" class="low-students"></div></section></div><section class="panel heatmap-panel"><h3>Attendance Heatmap (Class Average %)</h3><p class="helper">Green ≥ 90% · Amber 75–89.9% · Red &lt; 75% · Unrecorded months are excluded.</p><div id="monthly-heatmap" class="heatmap-cells"></div></section>`);
        const last=document.querySelector('.attendance-workspace > section:last-of-type');
        last.insertAdjacentHTML('afterend',`<div class="attendance-insights" data-period-section data-period-entry-section><section class="panel"><h3>Attendance Distribution (Today)</h3><p>Present, full-day and partial-day absence</p><div id="period-distribution"></div></section><section class="panel"><h3>Attendance Trend</h3><p>Recorded days in the selected month · class average</p><div id="period-trend"><div class="chart-empty">Load a class day to see the recorded attendance trend.</div></div></section><section class="panel"><h3>Marking Guide</h3><div class="trend-stat"><span>✓ Green period</span><b>Present</b></div><div class="trend-stat"><span>× Red period</span><b>Absent</b></div><p style="margin-top:12px">Checked boxes save an absence. Partial-day status is calculated from absent periods. Late attendance is not supported by the current records.</p></section></div>`);
        const lower=document.createElement('div');lower.className='attendance-lower';lower.setAttribute('data-period-section','');lower.setAttribute('data-period-entry-section','');last.before(lower);lower.appendChild(last);const insights=lower.nextElementSibling; if(insights?.classList.contains('attendance-insights')){insights.querySelector('.panel:last-child')?.remove();lower.appendChild(insights);}
        document.querySelector('.summary-grid').insertAdjacentHTML('beforeend','<div class="summary-box"><span>Full-Day Absentees</span><strong id="full-day-total">0</strong></div><div class="summary-box"><span>Partial-Day Absentees</span><strong id="partial-day-total">0</strong></div>');
        $('student-grid').insertAdjacentHTML('afterend','<div class="attendance-pagination"><span id="period-page-info"></span><button class="btn secondary" id="period-prev" type="button">‹ Previous</button><button class="btn secondary" id="period-next" type="button">Next ›</button></div><div id="mobile-period-list" class="mobile-period-list"></div>');
        document.querySelector('.topbar').appendChild(document.querySelector('.attendance-tabs'));
        document.querySelectorAll('.attendance-tab').forEach(b=>{b.setAttribute('role','tab');b.setAttribute('aria-controls',b.dataset.tab==='period'?'period-wise-panel':'month-wise-panel');});
        // Capture scope changes before existing listeners can clear unsaved attendance.
        for(const id of ['att-course','att-section','att-date','att-hours','monthly-course','monthly-section','monthly-academic-year','monthly-start-month']) {
            const el=$(id);el.addEventListener('focus',()=>scopeValues.set(id,el.value));
            el.addEventListener('change',event=>{if(id.endsWith('section')&&scopeValues.get(id)===el.value){event.stopImmediatePropagation();return;}const dirty=id.startsWith('monthly')?monthlyIsDirty():periodIsDirty();if(dirty&&!confirm('Discard unsaved attendance changes for this selection?')){el.value=scopeValues.get(id)??el.value;event.stopImmediatePropagation();return;}scopeValues.set(id,el.value);if(id.startsWith('monthly')){monthlyReady=false;monthlyDirty=false;}else{periodBaseline='{}';periodDirty=false;periodHistory=[];}},true);
        }
        window.addEventListener('beforeunload',event=>{if(periodIsDirty()||monthlyIsDirty()){event.preventDefault();event.returnValue='';}});
        $('period-prev').onclick=()=>{periodPage=Math.max(0,periodPage-1);app.renderStudents();};$('period-next').onclick=()=>{periodPage++;app.renderStudents();};
        $('bulk-present').onclick=()=>bulk(false);$('bulk-absent').onclick=()=>bulk(true);
        $('period-undo').onclick=()=>{if(!periodHistory.length)return;app.state.studentPeriodsMap=periodHistory.pop();app.renderStudents();app.updateStatusPills();};
        $('period-reset').onclick=()=>{if(!periodIsDirty()||!confirm('Discard all unsaved period attendance changes?'))return;rememberPeriod();app.state.studentPeriodsMap=JSON.parse(periodBaseline);app.renderStudents();app.updateStatusPills();};
        monthlyTools=installMonthlyTools(app,{remember:rememberMonthly,refresh:monthlyAnalytics,filter:filterMonthly,undo:()=>{if(monthlyHistory.length){monthlyRedo.push(monthlyValues());restoreMonthly(monthlyHistory.pop());}},redo:()=>{if(monthlyRedo.length){monthlyHistory.push(monthlyValues());restoreMonthly(monthlyRedo.pop());}}});
        $('monthly-search').oninput=filterMonthly;$('monthly-sort').onchange=filterMonthly;
        $('attendance-threshold').oninput=()=>{if($('attendance-threshold').checkValidity()){monthlyAnalytics();filterMonthly();}};
        await init.call(this);for(const id of ['att-course','att-section','att-date','att-hours','monthly-course','monthly-section','monthly-academic-year','monthly-start-month'])scopeValues.set(id,$(id).value);periodAnalytics();monthlyAnalytics();
    };
    function bulk(absent) {
        const students=(selected.size?app.getVisibleStudents():app.getPagedStudents()).filter(s=>!selected.size||selected.has(String(s.Stud_ID)));
        if(!students.length)return;
        if(!confirm(`Mark ${students.length} students ${absent?'absent':'present'} for ${$('bulk-period').selectedOptions[0].textContent}?`))return;
        rememberPeriod(); const periods=$('bulk-period').value==='all'?app.getAvailablePeriods():[$('bulk-period').value];
        students.forEach(s=>periods.forEach(p=>app.setStudentPeriodValue(s.Stud_ID,p,absent)));app.renderStudents();app.updateStatusPills();
    }
    const setTab=app.setActiveTab;app.setActiveTab=function(tab){setTab.call(this,tab);const monthly=tab==='month';document.querySelector('.title h1').textContent=monthly?'Monthly Attendance':'Daily Attendance';document.querySelector('.title p').textContent=monthly?'Mark and manage student attendance for the academic year, month by month.':'Mark and manage student attendance period-wise for the selected class and date.';$('mode-breadcrumb').textContent=monthly?'Monthly Attendance':'Daily Attendance';document.querySelectorAll('.attendance-tab').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));};
    for(const name of ['toggleStudentPeriod','toggleVisiblePeriod']) {const original=app[name];app[name]=function(...args){if(name==='toggleVisiblePeriod'&&!confirm('Apply this period marking to all visible students?')){this.renderStudents();return;}rememberPeriod();return original.apply(this,args);};}
    wrap('renderStudents',()=>{
        const previous=$('bulk-period').value;$('bulk-period').innerHTML='<option value="all">All Periods</option>'+app.getAvailablePeriods().map(p=>`<option value="${p}">Period ${p}</option>`).join('');$('bulk-period').value=previous||'all';
        for(const row of $('student-grid-body').rows){const period=row.querySelector('.student-period-check');if(!period)continue;const id=period.dataset.studId;row.cells[0].insertAdjacentHTML('afterbegin',`<input class="row-select" type="checkbox" aria-label="Select ${esc(row.cells[0].textContent)}" ${selected.has(id)?'checked':''}>`);row.querySelector('.row-select').onchange=e=>e.target.checked?selected.add(id):selected.delete(id);row.cells[0].ondblclick=()=>{rememberPeriod();const all=(app.state.studentPeriodsMap[id]||[]).length===app.getAvailablePeriods().length;app.getAvailablePeriods().forEach(p=>app.setStudentPeriodValue(id,p,!all));app.renderStudents();app.updateStatusPills();};row.cells[0].title='Double-click to toggle all periods for this student';}
        const count=app.getVisibleStudents().length;$('period-page-info').textContent=count?`${periodPage*pageSize+1}–${Math.min((periodPage+1)*pageSize,count)} of ${count} students`: 'No students loaded';$('period-prev').disabled=periodPage===0;$('period-next').disabled=(periodPage+1)*pageSize>=count;
        const mobile=$('mobile-period-list');
        if(mobile){mobile.innerHTML=app.getPagedStudents().map(s=>{const absent=app.state.studentPeriodsMap[s.Stud_ID]||[];return `<details class="mobile-student"><summary><strong>${esc(s.Stud_Name)}</strong><span class="student-status ${absent.length?'partial':''}">${absent.length?`${absent.length} absent periods`:'Present'}</span></summary><p>${esc(s.Stud_ID)} · ${esc(s.AdmnNo)} · Section ${esc(s.Section)} · ${esc(s.MobileNumber)}</p><div class="mobile-periods">${app.getAvailablePeriods().map(p=>`<label>Period ${p}<input type="checkbox" class="mobile-period-check student-period-check" data-id="${esc(s.Stud_ID)}" data-p="${p}" ${absent.includes(p)?'checked':''}></label>`).join('')}</div></details>`;}).join('');mobile.querySelectorAll('.mobile-period-check').forEach(input=>input.onchange=()=>{const expanded=[...mobile.querySelectorAll('details')].map(d=>d.open);app.toggleStudentPeriod(input.dataset.id,input.dataset.p,input.checked);mobile.querySelectorAll('details').forEach((d,i)=>d.open=expanded[i]);});}
        periodAnalytics();
    });
    wrap('updateStatusPills',periodAnalytics);wrap('updateAbsenteeSummary',()=>{if($('period-distribution'))periodAnalytics();});
    const visible=app.getVisibleStudents;app.getVisibleStudents=function(){let rows=visible.call(this);if($('student-filter').value==='partial')rows=rows.filter(s=>{const n=(this.state.studentPeriodsMap[s.Stud_ID]||[]).length;return n>0&&n<this.getAvailablePeriods().length;});if($('student-sort').value==='attendance')rows.sort((a,b)=>(this.state.studentPeriodsMap[b.Stud_ID]||[]).length-(this.state.studentPeriodsMap[a.Stud_ID]||[]).length);return rows;};
    const loadDay=app.loadDay;app.loadDay=async function(){if(periodIsDirty()&&!confirm('Reload and discard unsaved period attendance?'))return;await loadDay.call(this);periodBaseline=JSON.stringify(this.state.studentPeriodsMap);periodHistory=[];selected.clear();periodAnalytics();const scope=this.getPeriodScope();const params=new URLSearchParams({year:$('att-date').value.slice(0,4),month:$('att-date').value.slice(5,7),course:scope.course,section:scope.section,academic_year:scope.academicYear});try{const result=await fetchCalendar(params);$('period-trend').innerHTML=result;}catch{$('period-trend').innerHTML='<div class="chart-empty">Attendance trend unavailable.</div>';}};
    async function fetchCalendar(params){ // Reuse existing calendar endpoint; no inferred data for unsaved days.
        const result=await apiClient.get(`/student-attendance/calendar?${params}`);
        const days=(result.days||[]).filter(d=>d.is_working_day && d.date <= $('att-date').value).slice(-7);
        const summaries=await Promise.all(days.map(d=>{const query=new URLSearchParams({on_date:d.date,course:params.get('course'),section:params.get('section'),academic_year:params.get('academic_year')});return apiClient.get(`/student-attendance/day-students?${query}`);}));
        const rates=summaries.map(result=>{const students=(result.students||[]).filter(s=>s.is_working_day), total=students.reduce((sum,s)=>sum+Number(s.hours||0),0), marks=students.reduce((sum,s)=>sum+Number(s.absent_period_count||0),0);return total?100*(total-marks)/total:null;});
        return lineChart(rates,days.map(d=>d.date.slice(-2)));
    }
    // Save reloads must not trigger the discard prompt after a successful POST.
    const saveDay=app.saveAttendance;app.saveAttendance=async function(){const baseline=periodBaseline;periodBaseline=JSON.stringify(this.state.studentPeriodsMap);try{const result=await saveDay.call(this);if(result?.queued){periodBaseline=baseline;dirtyStatus();}return result;}catch(error){periodBaseline=baseline;dirtyStatus();throw error;}};
    const loadMonthly=app.loadMonthlyAttendance;app.loadMonthlyAttendance=async function(){if(monthlyIsDirty()&&!confirm('Reload and discard unsaved monthly attendance?'))return;await loadMonthly.call(this);monthlyBaseline=monthlyValues();monthlyReady=!!this.state.monthlyStudents.length;monthlyHistory=[];monthlyRedo=[];monthlyAnalytics();monthlyTools?.render();};
    const renderMonthly=app.renderMonthlyGrid;app.renderMonthlyGrid=function(){renderMonthly.call(this);$('monthly-grid-head').querySelector('tr')?.insertAdjacentHTML('beforeend','<th>Total Present</th><th>% Attendance</th>');for(const input of monthlyInputs()){input.onfocus=()=>{input.select();monthlyTools?.focus(input);};input.addEventListener('beforeinput',event=>{if(!event.defaultPrevented)rememberMonthly();});input.oninput=()=>{monthlyAnalytics();filterMonthly();};input.onkeydown=event=>{if(!['ArrowUp','ArrowDown','Enter'].includes(event.key))return;event.preventDefault();const row=input.closest('tr'),cell=input.closest('td'),rows=[...$('monthly-grid-body').rows].filter(row=>!row.hidden),r=rows.indexOf(row),c=cell.cellIndex;const nr=r+(event.key==='ArrowUp'?-1:['ArrowDown','Enter'].includes(event.key)?1:0),nc=c+(event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0);rows[nr]?.cells[nc]?.querySelector('input')?.focus();};}monthlyAnalytics();monthlyTools?.render();};
    // Preserve decimals while editing and report invalid values instead of silently clamping them.
    app.normalizeMonthlyInput=function(input){return Number(input.value);};app.normalizeAllMonthlyInputs=function(){};app.enforceStudentMonthlyLimits=function(){monthlyAnalytics();};app.validateStudentMonthlyLimits=function(){monthlyAnalytics();const invalid=$('monthly-grid-body').querySelector('[aria-invalid="true"]');if(invalid){invalid.focus();return false;}return true;};
    app.copyWorkingDaysToEmptyStudents=function(){monthlyTools?.preview('working');};
    const saveMonthly=app.saveMonthlyAttendance;app.saveMonthlyAttendance=async function(){if(savingMonthly||!monthlyReady||!this.validateStudentMonthlyLimits())return;const previous=monthlyBaseline;monthlyBaseline=monthlyValues();savingMonthly=true;monthlyAnalytics();try{const result=await saveMonthly.call(this);if(result?.queued){monthlyBaseline=previous;}else{lastMonthlySave=new Date().toLocaleString();}return result;}catch(error){monthlyBaseline=previous;dirtyStatus();throw error;}finally{savingMonthly=false;monthlyAnalytics();}};
    wrap('clearMonthlyGrid',()=>{monthlyReady=false;monthlyBaseline=[];monthlyHistory=[];monthlyRedo=[];lastMonthlySave='';monthlyTools?.clear();if($('monthly-kpis'))monthlyAnalytics();});
    let instituteRows=null, scopeRequest=0;
    const renderAbsentees=app.renderAbsenteesGrid;
    app.renderAbsenteesGrid=function(){
        if(this.state.summaryView!=='institute'||!instituteRows){renderAbsentees.call(this);return;}
        const search=$('student-search').value.toLowerCase().trim();
        const rows=instituteRows.filter(r=>[r.Stud_Name,r.Stud_ID,r.AdmnNo,r.MobileNumber].join(' ').toLowerCase().includes(search));
        $('absentees-table-body').innerHTML=rows.map(r=>`<tr><td>${esc(r.Stud_ID)}</td><td>${esc(r.Stud_Name)}<small> · ${esc(r.Course)}</small></td><td>${esc(r.Section)}</td><td>${esc(r.AdmnNo)}</td><td>${esc(r.MobileNumber)}</td><td><span class="absent-status-badge">${esc(r.status)}</span></td><td>${esc((r.absent_periods||[]).join(', '))}</td></tr>`).join('');
        $('absentees-empty').style.display=rows.length?'none':'block';$('absentees-empty').textContent='No saved institute absentees found for this date.';
    };
    const summary=app.setSummaryView;
    app.setSummaryView=async function(view){summary.call(this,view);if(view!=='institute'){this.renderAbsenteesGrid();return;}const request=++scopeRequest;$('absentees-empty').style.display='block';$('absentees-empty').textContent='Loading saved institute absentees…';const params=new URLSearchParams({on_date:$('att-date').value,academic_year:this.state.academicYear});const result=await apiClient.get(`/student-attendance/share-absentees?${params}`);if(request!==scopeRequest)return;instituteRows=(result.groups||[]).flatMap(g=>g.students||[]);this.renderAbsenteesGrid();};
    const exportRows=app.getCurrentAbsentRows;
    app.getCurrentAbsentRows=function(){if(this.state.summaryView!=='institute'||!instituteRows)return exportRows.call(this);return instituteRows.map(r=>({'Student ID':r.Stud_ID,'Student Name':r.Stud_Name,'Class':r.Course,'Section':r.Section,'Admission No':r.AdmnNo,'Mobile':r.MobileNumber,'Status':r.status,'Absent Periods':(r.absent_periods||[]).join(', ')}));};
    wrap('clearStudents',()=>{instituteRows=null;scopeRequest++;selected.clear();periodPage=0;});
    // Event handlers surface API failures without losing the editor's draft.
    for(const name of ['init','loadDay','saveAttendance','loadMonthlyAttendance','saveMonthlyAttendance','setSummaryView','loadCalendarDashboard','loadCalendarDayStudents']){const method=app[name];app[name]=async function(...args){try{return await method.apply(this,args);}catch(error){const message=error.message||'Attendance request failed. Please retry.';if(![...document.querySelectorAll('#toast-container .toast.error')].some(toast=>toast.textContent===message))showToast(message,'error');}};}

}
