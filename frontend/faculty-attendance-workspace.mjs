import {installAttendanceLayout} from './faculty-attendance-layout.mjs';
// Production controls for the existing five attendance workspaces.
export function installAttendanceWorkspace(ctx) {
 const {state,apiClient,showToast,escapeHtml:e}=ctx,$=id=>document.getElementById(id);
 let analytics=null,timer,sequence=0,busy=false,dialogFaculty=null,dialogDay=null,dialogRevision=null;
 const fail=error=>showToast(error.message||'Attendance request failed. Draft retained.','error');
 const json=value=>typeof value==='string'?JSON.parse(value):value;
 const ymd=date=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(date);
 const range=days=>{const end=$('fa-date').value||ymd(new Date());const first=new Date(end+'T12:00:00+05:30');first.setDate(first.getDate()-(days-1));return [ymd(first),end];};
 document.querySelector('.attendance-kpi-grid').insertAdjacentHTML('beforebegin',`<section class="attendance-smart-filters" aria-label="Attendance filters">
  <label>Academic year<input id="attendance-year" placeholder="2026-27" aria-label="Academic year"></label>
  <label>Staff category<select id="attendance-category"><option value="">All staff</option></select></label>
  <label>Attendance source<select id="attendance-source"><option value="">All sources</option><option value="manual">Manual daily</option><option value="face">Applied face evidence</option><option value="period">Period-derived</option><option value="correction">Approved correction</option><option value="approved_leave">Approved leave</option><option value="calendar">Calendar</option><option value="unmarked">Unmarked</option></select></label>
  <label>From<input id="attendance-from" type="date"></label><label>To<input id="attendance-to" type="date"></label>
  <button type="button" id="attendance-apply" class="faculty-button primary">Apply filters</button><button type="button" id="attendance-reset" class="faculty-button secondary">Reset filters</button>
  <label class="attendance-reason-field">Save / correction reason<input id="attendance-save-reason" maxlength="500" placeholder="Required for corrections and backdated marks"></label>
  <p id="attendance-range-status" role="status">Daily KPIs use the selected daily date. Trends and calendar use this date range.</p>
  <small id="attendance-live-state">Daily view refreshes every 30 seconds while visible; automatic refresh pauses for drafts.</small>
 </section>`);
 document.querySelector('.attendance-intelligence').insertAdjacentHTML('afterend','<details class="attendance-insights"><summary>Attendance insights & department trends</summary><div id="attendance-insights"></div><div id="attendance-departments"></div></details>');
 document.querySelector('[data-panel="daily"] .faculty-table-wrap').insertAdjacentHTML('afterend',`<div class="attendance-pagination"><button type="button" id="attendance-prev">Previous</button><span id="attendance-page-info"></span><button type="button" id="attendance-next">Next</button><label>Rows<select id="attendance-page-size"><option>25</option><option>50</option><option>100</option></select></label><small>Click a column to sort; Shift-click adds a sort column.</small></div>`);
 const dailyTable=document.querySelector('[data-panel="daily"] .faculty-table');dailyTable.classList.add('attendance-daily-register');
 const columnChoices=[...dailyTable.querySelectorAll('thead th')].map((th,index)=>({index:index+1,label:th.textContent.trim()})).filter(c=>c.index>1&&c.index!==3);
 const style=document.createElement('style');style.textContent=columnChoices.map(c=>`.attendance-hide-col-${c.index} .attendance-daily-register tr>:nth-child(${c.index}){display:none!important}`).join('');document.head.append(style);
 let hidden=[];try{hidden=JSON.parse(localStorage.getItem('faculty-attendance-hidden-columns')||'[]');}catch{}
 document.querySelector('.attendance-pagination').insertAdjacentHTML('beforeend',`<details class="attendance-column-menu"><summary>Columns</summary><div>${columnChoices.map(c=>`<label><input type="checkbox" data-column="${c.index}" ${hidden.includes(c.index)?'':'checked'}> ${e(c.label)}</label>`).join('')}</div></details>`);
 columnChoices.forEach(c=>document.body.classList.toggle('attendance-hide-col-'+c.index,hidden.includes(c.index)));
 document.querySelectorAll('[data-column]').forEach(input=>input.onchange=()=>{document.body.classList.toggle('attendance-hide-col-'+input.dataset.column,!input.checked);try{localStorage.setItem('faculty-attendance-hidden-columns',JSON.stringify([...document.querySelectorAll('[data-column]:not(:checked)')].map(c=>Number(c.dataset.column))));}catch{}});
 document.querySelector('[data-panel="monthly"]').insertAdjacentHTML('afterbegin',`<section class="attendance-month-detail"><h3>Dated attendance calendar</h3><p>Actual day records and approved leave. Click a cell to review or request a correction. Aggregate monthly totals remain separate below.</p><label>Calendar month<input id="attendance-calendar-month" type="month"></label><button type="button" id="attendance-calendar-load">Load calendar month</button><button type="button" id="attendance-calendar-export">Export dated CSV</button><div id="attendance-calendar" class="faculty-table-wrap"></div><p id="attendance-calendar-note"></p></section>`);
 document.querySelector('[data-panel="biometric"]').insertAdjacentHTML('afterbegin',`<section class="attendance-review-queue"><div class="faculty-section-head"><h3>Corrections & payroll reconciliation</h3><button type="button" id="attendance-corrections-refresh">Refresh corrections</button></div><div id="attendance-corrections" role="status">Load this view to review requests.</div></section>`);
 document.querySelector('[data-panel="face"]').insertAdjacentHTML('afterbegin',`<section class="attendance-face-health"><h3>Enrollment & device health</h3><div id="attendance-face-health">Load face attendance to inspect integration status.</div><a href="FaceAttendanceSyncSettings.html">Open authorized face enrollment, scan review and sync settings</a> · <a href="FaceAttendanceViewer.html">Review unrecognized scans and face sync audit</a></section>`);
 document.body.insertAdjacentHTML('beforeend',`<dialog id="attendance-correction-dialog" aria-labelledby="attendance-correction-title"><form id="attendance-correction-form"><div class="attendance-dialog-head"><h2 id="attendance-correction-title">Review attendance</h2><button type="button" id="attendance-dialog-close" aria-label="Close">×</button></div><p id="attendance-correction-original"></p><div class="attendance-dialog-fields"><label>Status<select id="attendance-correction-status"></select></label><label>Corrected in time<input id="attendance-correction-in" type="time" step="1"></label><label>Corrected out time<input id="attendance-correction-out" type="time" step="1"></label><label>Remarks<input id="attendance-correction-remarks" maxlength="300"></label><label class="attendance-wide">Reason<textarea id="attendance-correction-reason" required minlength="3" maxlength="500"></textarea></label></div><button type="submit" id="attendance-correction-submit" class="faculty-button primary">Request correction</button><p id="attendance-dialog-status" role="status"></p><details id="attendance-schedule-details"><summary>Authorized schedule / late permission</summary><label>Shift start<input id="attendance-shift-start" type="time"></label><label>Shift end<input id="attendance-shift-end" type="time"></label><label>Grace minutes<input id="attendance-shift-grace" type="number" min="0" max="240"></label><label><input id="attendance-shift-exempt" type="checkbox"> Approved late exemption</label><label>Working day<select id="attendance-shift-working"><option value="">Use institution calendar</option><option value="true">Working</option><option value="false">Non-working</option></select></label><button type="button" id="attendance-shift-save">Save dated schedule exception</button></details><h3>Correction history</h3><div id="attendance-dialog-history"></div></form></dialog>`);
 const layout=installAttendanceLayout();
 const dialog=$('attendance-correction-dialog');
 document.querySelectorAll('.faculty-tab-link').forEach((button,index,all)=>{
  const tab=button.dataset.tab,panel=document.querySelector(`[data-panel="${tab}"]`);
  button.id='attendance-tab-'+tab;button.setAttribute('role','tab');button.setAttribute('aria-controls','attendance-panel-'+tab);
  panel.id='attendance-panel-'+tab;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);
  button.addEventListener('keydown',event=>{let target;if(event.key==='ArrowRight')target=(index+1)%all.length;if(event.key==='ArrowLeft')target=(index+all.length-1)%all.length;if(event.key==='Home')target=0;if(event.key==='End')target=all.length-1;if(target!==undefined){event.preventDefault();all[target].focus();all[target].click();}});
 });
 $('attendance-dialog-close').onclick=()=>{if(!busy)dialog.close();};
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 const buttonsDisabled=value=>{busy=value;dialog.querySelectorAll('button').forEach(b=>b.disabled=value);};
 async function review(fid,onDate=$('fa-date').value){
  if(busy)return;
  dialogFaculty=String(fid);dialogDay=onDate;
  $('attendance-dialog-status').textContent='Loading original attendance…';dialog.showModal();
  try{
   const data=onDate===$('fa-date').value?{rows:state.faculty,revision:state.revisions.daily}:await apiClient.get(`/faculty-hrm/attendance/day?on_date=${encodeURIComponent(onDate)}`);
   const row=data.rows.find(r=>String(r.Facultyid)===String(fid));if(!row)throw Error('Faculty is outside this attendance scope');
   dialogRevision=data.revision;
   $('attendance-correction-title').textContent=`${row.FullName} · ${onDate}`;
   $('attendance-correction-original').textContent=`Original: ${row.confirmed_status??row.attendance_status} · In ${row.first_punch||'Unknown'} · Out ${row.last_punch||'Unknown'} · ${row.pending_corrections||0} pending corrections. Raw device punches are retained.`;
   $('attendance-correction-status').innerHTML=['Unmarked',...state.statuses].map(s=>`<option ${s===row.attendance_status?'selected':''}>${e(s)}</option>`).join('');
   $('attendance-correction-in').value=row.first_punch||'';$('attendance-correction-out').value=row.last_punch||'';
   $('attendance-correction-reason').value='';$('attendance-correction-remarks').value=row.remarks||'';
   $('attendance-shift-start').value=(row.scheduled_start||'').slice(11,16)||'09:00';$('attendance-shift-end').value=(row.scheduled_end||'').slice(11,16)||'16:00';$('attendance-shift-grace').value=row.grace_minutes??15;
   $('attendance-shift-exempt').checked=!!row.late_exempt;$('attendance-shift-working').value='';$('attendance-schedule-details').hidden=!state.canMark;
   const history=await apiClient.get(`/faculty-hrm/attendance/corrections?faculty_id=${encodeURIComponent(fid)}&on_date=${encodeURIComponent(onDate)}`);
   $('attendance-dialog-history').innerHTML=history.rows.length?history.rows.map(r=>{const old=json(r.OriginalJSON),next=json(r.ProposedJSON);return `<article><strong>#${r.id} · ${e(r.Status)}</strong><p>${e(old.status)} → ${e(next.status)} · ${e(r.Reason)}</p><small>${e(r.RequestedBy)} · ${e(r.CreatedOn)} UTC${r.DecidedBy?` · ${e(r.Status)} by ${e(r.DecidedBy)}: ${e(r.DecisionReason)}`:''}</small></article>`;}).join(''):'No correction requests for this faculty/date.';
   $('attendance-dialog-status').textContent='A different administrator reviews saved-record corrections.';
  }catch(error){$('attendance-dialog-status').textContent=error.message;dialogRevision=null;}
 }
 $('attendance-correction-form').onsubmit=async event=>{
  event.preventDefault();if(busy||!dialogRevision)return;buttonsDisabled(true);
  try{
   const result=await apiClient.post('/faculty-hrm/attendance/corrections',{faculty_id:dialogFaculty,on_date:dialogDay,status:$('attendance-correction-status').value,in_time:$('attendance-correction-in').value||null,out_time:$('attendance-correction-out').value||null,remarks:$('attendance-correction-remarks').value,reason:$('attendance-correction-reason').value.trim(),client_key:crypto.randomUUID(),expected_revision:dialogRevision});
   if(result.queued){$('attendance-dialog-status').textContent='Queued offline; not yet submitted or saved.';return;}
   showToast(`Correction #${result.id} submitted for approval.`,'success');dialog.close();if(!ctx.facultyUsability()?.dirty('daily'))await ctx.loadDay();await refresh();
  }catch(error){$('attendance-dialog-status').textContent=error.message;}finally{buttonsDisabled(false);}
 };
 $('attendance-shift-save').onclick=async()=>{
  if(busy||!dialogRevision)return;const reason=$('attendance-correction-reason').value.trim();if(reason.length<3){$('attendance-dialog-status').textContent='Enter a reason for the schedule exception.';return;}
  buttonsDisabled(true);
  try{const result=await apiClient.post('/faculty-hrm/attendance/schedule',{faculty_id:dialogFaculty,on_date:dialogDay,shift_start:$('attendance-shift-start').value,shift_end:$('attendance-shift-end').value,grace_minutes:Number($('attendance-shift-grace').value),late_exempt:$('attendance-shift-exempt').checked,working_day:$('attendance-shift-working').value===''?null:$('attendance-shift-working').value==='true',reason,expected_revision:dialogRevision});if(!result.queued){showToast('Schedule exception saved and audited.','success');dialog.close();await ctx.loadDay();await refresh();}}catch(error){$('attendance-dialog-status').textContent=error.message;}finally{buttonsDisabled(false);}
 };
 document.addEventListener('click',event=>{const button=event.target.closest('.attendance-review');if(button)review(button.dataset.id,button.dataset.date||$('fa-date').value).catch(fail);});
 $('fa-body').addEventListener('change',event=>{if(event.target.matches('.attendance-row-select')){if(event.target.checked)state.selected.add(event.target.dataset.id);else state.selected.delete(event.target.dataset.id);}});
 $('attendance-select-page').onchange=event=>{$('fa-body').querySelectorAll('.attendance-row-select').forEach(input=>{input.checked=event.target.checked;if(input.checked)state.selected.add(input.dataset.id);else state.selected.delete(input.dataset.id);});};
 $('attendance-prev').onclick=()=>{state.page=Math.max(1,state.page-1);ctx.renderAttendanceRows();};$('attendance-next').onclick=()=>{state.page++;ctx.renderAttendanceRows();};
 $('attendance-page-size').onchange=()=>{state.pageSize=Number($('attendance-page-size').value);state.page=1;ctx.renderAttendanceRows();};
 document.querySelectorAll('[data-panel="daily"] [data-sort]').forEach(th=>{
  th.tabIndex=0;th.setAttribute('role','button');th.title='Sort; Shift-click for multiple columns';
  const sort=event=>{const prior=state.sort.find(r=>r.key===th.dataset.sort),direction=prior?-prior.direction:1;if(!event.shiftKey)state.sort=[];state.sort=state.sort.filter(r=>r.key!==th.dataset.sort);state.sort.push({key:th.dataset.sort,direction});th.setAttribute('aria-sort',direction===1?'ascending':'descending');ctx.renderAttendanceRows();};
  th.onclick=sort;th.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();sort(event);}};
 });
 const kpiLabels={total:'All eligible faculty',present:'Confirmed present, on duty or work from home',absent:'Confirmed absent only',face:'Faculty with recorded face scans; scan evidence does not assert verified identity',late:'Valid check-in exceeds effective shift start plus grace; overlaps daily status',review:'Leave or face/status conflicts, duplicate punches or pending corrections'};
 document.querySelectorAll('.attendance-kpi').forEach(card=>{
  const kind=card.dataset.tone;card.tabIndex=0;card.setAttribute('role','button');card.title=kpiLabels[kind];
  const drill=()=>{document.querySelector('[data-tab="daily"]').click();state.filters.kpi=kind==='total'?'':kind==='present'?'present':kind==='absent'?'Absent':kind;state.page=1;ctx.renderAttendanceRows();$('fa-body').closest('.faculty-table-wrap').scrollIntoView({block:'nearest',behavior:'smooth'});};
  card.onclick=drill;card.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();drill();}};
 });
 async function refresh(){
  const request=++sequence;const start=$('attendance-from').value,end=$('attendance-to').value;if(!start||!end)return;
  const params=new URLSearchParams({start,end,department:$('fu-department').value,designation:$('fu-designation').value,category:state.filters.category||'',source:state.filters.source||'',status:$('fu-filter').value,search:$('fa-search').value});
  $('attendance-range-status').textContent='Loading attendance intelligence…';
  try{
   const data=await apiClient.get('/faculty-hrm/attendance/intelligence?'+params);if(request!==sequence)return;analytics=data;renderAnalytics();
   $('attendance-range-status').textContent=`${start} – ${end} · Daily KPIs: ${$('fa-date').value} · ${data.calendar_note}`;
  }catch(error){if(request===sequence){$('attendance-range-status').textContent='Unable to load intelligence. Previous view retained; use Apply filters to retry. '+error.message;throw error;}}
 }
 const scheduleRefresh=()=>{clearTimeout(timer);timer=setTimeout(()=>refresh().catch(fail),300);};
 function renderAnalytics(){
  const points=analytics.trend.filter(d=>d.percentage!==null);
  const svg=$('attendance-trend');
  if(points.length){
   const all=analytics.trend;const x=d=>20+(all.indexOf(d)/(Math.max(1,all.length-1)))*360,y=d=>110-d.percentage;
   // Separate paths at unknown/non-working dates; never interpolate missing data.
   const segments=[];let segment=[];for(const day of all){if(day.percentage===null){if(segment.length)segments.push(segment);segment=[];}else segment.push(day);}if(segment.length)segments.push(segment);
   svg.innerHTML=`<svg viewBox="0 0 410 140" role="img" aria-label="Attendance trend. ${points.map(d=>`${d.on_date}: ${d.percentage}%`).join('; ')}"><path d="M20 10V110H390" fill="none" stroke="#dbe5f5"/>${[0,50,100].map(n=>`<text x="0" y="${115-n}" font-size="8" fill="#63718c">${n}</text>`).join('')}${segments.map(part=>`<polyline points="${part.map(d=>`${x(d)},${y(d)}`).join(' ')}" fill="none" stroke="#1764ff" stroke-width="2.5"/>`).join('')}${points.map(d=>`<circle cx="${x(d)}" cy="${y(d)}" r="3" fill="#fff" stroke="#1764ff"><title>${e(d.on_date)}: ${d.percentage}% · ${d.present}/${d.eligible} eligible day equivalents</title></circle>`).join('')}<text x="20" y="135" font-size="9">${e(all[0].on_date)}</text><text x="325" y="135" font-size="9">${e(all.at(-1).on_date)}</text></svg>`;
  }else svg.innerHTML='<p>No configured working-day denominator in this range. Configure the institution calendar or dated work schedule to calculate percentages.</p>';
  $('attendance-evidence').innerHTML=analytics.activity.length?analytics.activity.slice(0,5).map(r=>`<li><i class="ph ph-check-circle"></i><div><strong>${e(r.Action.replace('attendance_','').replaceAll('_',' '))}</strong><small>${e(r.FacultyID)} · ${e(r.Actor)} · ${e(r.CreatedOn)} ${e(r.time_zone||'UTC')}</small><small>${e(r.Reason)}</small></div></li>`).join(''):'<li>No recorded attendance activity in this filtered range.</li>';
  $('attendance-insights').innerHTML=(analytics.insights||[]).slice(0,12).map(item=>`<button type="button" data-insight-id="${e(item.faculty_id)}" data-insight-date="${e(item.dates[0])}"><strong>${e(item.kind)} · ${e(item.name)}</strong><small>${e(item.evidence)} · ${e(item.dates.join(', '))}</small></button>`).join('')||'<p>No supported exceptions found in the filtered range.</p>';
  $('attendance-insights').querySelectorAll('[data-insight-id]').forEach(button=>button.onclick=()=>review(button.dataset.insightId,button.dataset.insightDate));
  $('attendance-departments').innerHTML=(analytics.departments||[]).map(dept=>`<div><strong>${e(dept.name)}</strong><progress max="100" value="${dept.percentage??0}"></progress><small>${dept.percentage===null?'Calendar unknown':dept.percentage+'%'} · ${dept.present_days}/${dept.eligible_days} eligible day equivalents</small></div>`).join('');
  const dates=[...new Set(analytics.cells.map(c=>c.on_date))];
  $('attendance-calendar').innerHTML=`<table class="faculty-table"><thead><tr><th>Faculty</th>${dates.map(d=>`<th title="${e(d)}">${d.slice(8)}</th>`).join('')}<th>Working</th><th>Present</th><th>Absent</th><th>Leave</th><th>Half day</th><th>Late</th><th>%</th></tr></thead><tbody>${analytics.summary.map(r=>{const own=analytics.cells.filter(c=>c.faculty_id===r.faculty_id);return `<tr><th>${e(r.name)}</th>${dates.map(d=>{const c=own.find(c=>c.on_date===d);return `<td>${c?`<button type="button" class="attendance-calendar-cell status-${c.status.toLowerCase().replaceAll(' ','-')}" data-id="${e(r.faculty_id)}" data-date="${d}" title="${e(c.status)} · ${e(c.source)} · ${c.working_day===null?'Calendar unknown':c.working_day?'Working day':'Non-working day'}">${e({'Present':'P','Absent':'A','Unmarked':'—','Holiday':'H','On Leave':'L','Half Day':'½','On Duty':'OD','Work From Home':'WFH'}[c.status]||c.status)}${c.pending||c.leave_conflict?' •':''}</button>`:'—'}</td>`;}).join('')}<td>${r.working_days}</td><td>${r.present_days}</td><td>${r.counts.Absent}</td><td>${r.counts['On Leave']}</td><td>${r.counts['Half Day']}</td><td>${r.late_days}</td><td>${r.percentage===null?'Unknown':r.percentage+'%'}</td></tr>`;}).join('')}</tbody></table>`;
  $('attendance-calendar-note').textContent=analytics.calendar_note+' Calendar uses the range filters above. No payable days are inferred.';
  $('attendance-calendar').querySelectorAll('[data-date]').forEach(button=>button.onclick=()=>review(button.dataset.id,button.dataset.date));
 }
 const trendHead=$('attendance-trend').closest('article').querySelector('h3');trendHead.insertAdjacentHTML('afterend','<div class="attendance-trend-ranges"><button type="button" data-days="7">7 days</button><button type="button" data-days="30">30 days</button><button type="button" data-days="month">This month</button></div>');
 document.querySelectorAll('[data-days]').forEach(button=>button.onclick=()=>{const dates=button.dataset.days==='month'?[$('fa-date').value.slice(0,7)+'-01',$('fa-date').value]:range(Number(button.dataset.days));[$('attendance-from').value,$('attendance-to').value]=dates;refresh().catch(fail);});
 $('attendance-apply').onclick=async()=>{
  const previousYear=$('monthly-academic-year').value;const year=$('attendance-year').value.trim();if(year){const match=year.match(/^(\d{4})-(\d{2}|\d{4})$/);if(!match||Number(match[2])!==(match[2].length===2?(Number(match[1])+1)%100:Number(match[1])+1)){showToast('Enter consecutive academic years, for example 2026-27.','error');return;}$('monthly-academic-year').value=year;const startMonth=Number($('monthly-start-month').value||6),start=`${match[1]}-${String(startMonth).padStart(2,'0')}-01`,endDate=new Date(Number(match[1])+1,startMonth-1,0),end=ymd(endDate);if($('attendance-from').value<start||$('attendance-to').value>end){$('attendance-from').value=start;$('attendance-to').value=end;}}
  if(year&&year!==previousYear){state.loaded.delete('monthly');await ctx.loadMonthlyAttendance();if(state.monthlyScope!==`${year}|${$('monthly-start-month').value}`)$('monthly-academic-year').value=previousYear;}
  state.filters.source=$('attendance-source').value;state.filters.category=$('attendance-category').value;state.filters.kpi='';state.page=1;ctx.renderAttendanceRows();ctx.renderPeriodGrid();ctx.renderMonthlyGrid();refresh().catch(fail);
 };
 $('attendance-reset').onclick=()=>{state.filters={};['attendance-source','attendance-category','fu-department','fu-designation','fu-filter','fa-search'].forEach(id=>$(id).value='');[$('attendance-from').value,$('attendance-to').value]=range(7);state.page=1;ctx.renderAttendanceRows();refresh().catch(fail);};
 ['fu-department','fu-designation','fu-filter','fa-search'].forEach(id=>$(id).addEventListener(id==='fa-search'?'input':'change',scheduleRefresh));
 $('fa-date').addEventListener('change',()=>{[$('attendance-from').value,$('attendance-to').value]=range(7);state.page=1;state.selected.clear();scheduleRefresh();});
 $('attendance-calendar-load').onclick=()=>{const month=$('attendance-calendar-month').value;if(!month)return;const [year,m]=month.split('-').map(Number);$('attendance-from').value=month+'-01';$('attendance-to').value=month+'-'+String(new Date(year,m,0).getDate()).padStart(2,'0');refresh().catch(fail);};
 $('attendance-calendar-export').onclick=()=>{if(!analytics)return;const quote=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';const rows=[['Faculty','Name','Date','Status','Source','Working day'],...analytics.cells.map(c=>[c.faculty_id,c.name,c.on_date,c.status,c.source,c.working_day===null?'Unknown':c.working_day])];const url=URL.createObjectURL(new Blob([rows.map(row=>row.map(quote).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='faculty-dated-attendance.csv';link.click();URL.revokeObjectURL(url);};
 async function loadCorrections(){
  const data=await apiClient.get('/faculty-hrm/attendance/corrections');
  $('attendance-corrections').innerHTML=data.rows.length?data.rows.map(r=>{const old=json(r.OriginalJSON),next=json(r.ProposedJSON);return `<article><div><strong>#${r.id} · ${e(r.FacultyID)} · ${e(r.OnDate)} · ${e(r.Status)}</strong><p>${e(old.status)} → ${e(next.status)} · ${e(r.Reason)}</p><small>Requested by ${e(r.RequestedBy)} · ${e(r.CreatedOn)} UTC${r.DecidedBy?' · Reviewed by '+e(r.DecidedBy):''}</small>${r.PayrollReview?`<p class="attendance-warning">${r.PayrollResolvedOn?'Payroll reconciliation: '+e(r.PayrollResolution):'Payroll reconciliation required. Finalized salary records are unchanged.'}</p>`:''}</div><div>${r.Status==='Pending'&&state.canMark&&r.RequestedBy!==state.user?.username?`<button type="button" data-decision="Approved" data-id="${r.id}" data-revision="${r.Revision}">Approve</button><button type="button" data-decision="Rejected" data-id="${r.id}" data-revision="${r.Revision}">Reject</button>`:''}${r.Status==='Approved'&&r.PayrollReview&&!r.PayrollResolvedOn&&state.canMark?`<button type="button" data-payroll="${r.id}" data-revision="${r.Revision}">Record payroll reconciliation</button>`:''}</div></article>`;}).join(''):'No attendance correction requests.';
  $('attendance-corrections').querySelectorAll('[data-decision],[data-payroll]').forEach(button=>button.onclick=async()=>{
   const reason=prompt(button.dataset.payroll?'Record the payroll reconciliation reference and outcome. Salary records are unchanged.':'Enter your review decision reason. A different administrator must review the request.');if(!reason?.trim())return;button.disabled=true;
   try{const endpoint=button.dataset.payroll?`/faculty-hrm/attendance/corrections/${button.dataset.payroll}/payroll-review`:`/faculty-hrm/attendance/corrections/${button.dataset.id}/decision`;const payload={expected_revision:Number(button.dataset.revision),reason:reason.trim()};if(button.dataset.decision)payload.status=button.dataset.decision;const result=await apiClient.post(endpoint,payload);if(!result.queued){showToast(result.message,'success');await loadCorrections();await ctx.loadDay();await refresh();}}catch(error){fail(error);}finally{button.disabled=false;}
  });
 }
 $('attendance-corrections-refresh').onclick=()=>loadCorrections().catch(fail);
 async function faceHealth(){
  const data=await apiClient.get('/faculty-hrm/attendance/face-health');
  $('attendance-face-health').innerHTML=`<p>${data.enrolled} of ${data.total} faculty enrolled · Enrollment data ${data.available?'available':'unavailable'}</p><div>${data.devices.map(d=>`<span>${e(d.name)} · ${e(d.health)} · ${d.pending} pending · ${d.failed} failed logs</span>`).join('')||'No device health records available.'}</div>`;
 }
 async function activate(tab){
  layout.activate(tab);
  document.querySelectorAll('.faculty-tab-link').forEach(button=>button.setAttribute('aria-selected',String(button.dataset.tab===tab)));
  if(!state.loaded.has(tab)){
   state.loaded.add(tab);
   try{if(tab==='period')await ctx.loadPeriodAttendance();if(tab==='monthly')await ctx.loadMonthlyAttendance();if(tab==='face')await Promise.all([ctx.loadFaceAttendance(),faceHealth()]);if(tab==='biometric')await Promise.all([ctx.loadSummary(),ctx.loadLateRegister()]);if(tab==='corrections')await loadCorrections();}catch(error){state.loaded.delete(tab);throw error;}
  }
 }
 async function start(){
  document.querySelectorAll('.faculty-tab-link').forEach(button=>button.setAttribute('aria-selected',String(button.classList.contains('active'))));
  $('attendance-year').value=$('monthly-academic-year').value;[$('attendance-from').value,$('attendance-to').value]=range(7);$('attendance-calendar-month').value=$('fa-date').value.slice(0,7);
  $('attendance-category').innerHTML='<option value="">All staff</option>'+[...new Set(state.faculty.map(f=>f.Teaching_Nonteaching).filter(Boolean))].map(c=>`<option>${e(c)}</option>`).join('');
  ctx.renderAttendanceRows();await refresh();
  const poll=setInterval(async()=>{
   if(document.visibilityState!=='visible'||!state.initialized||state.loadingDepth||ctx.facultyUsability()?.dirty('daily')||!document.querySelector('[data-panel="daily"]').classList.contains('active')||$('fa-date').value!==ymd(new Date()))return;
   const before=state.revisions.daily;
   await ctx.loadDay();
   if(before!==state.revisions.daily)refresh().catch(error=>{$('attendance-live-state').textContent='Live refresh failed; previous intelligence retained. '+error.message;});
  },30000);
  window.addEventListener('pagehide',()=>clearInterval(poll),{once:true});
 }
 return {start,refresh,activate,review};
}
