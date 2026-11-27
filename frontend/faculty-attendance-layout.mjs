// Move existing controls into focused panels; keep their IDs, drafts and handlers.
export function installAttendanceLayout() {
 const $=selector=>document.querySelector(selector);
 const workspace=$('.faculty-attendance-workspace'),tabs=$('.faculty-tabs-header');
 tabs.insertAdjacentHTML('afterbegin','<button class="faculty-tab-link" type="button" data-tab="overview"><i class="ph ph-squares-four"></i> Overview</button>');
 tabs.insertAdjacentHTML('beforeend','<button class="faculty-tab-link" type="button" data-tab="insights"><i class="ph ph-chart-line-up"></i> Insights</button><button class="faculty-tab-link" type="button" data-tab="corrections"><i class="ph ph-check-square"></i> Corrections</button>');
 tabs.classList.add('attendance-primary-tabs');
 tabs.setAttribute('aria-label','Faculty attendance workspaces');
 workspace.before(tabs);

 const panel=(name,title)=>{
  const section=document.createElement('section');section.className='faculty-tab-content';section.dataset.panel=name;
  section.innerHTML=`<div class="attendance-panel-heading"><h2>${title}</h2></div>`;workspace.append(section);return section;
 };
 const overview=panel('overview','Attendance overview');
 overview.querySelector('.attendance-panel-heading').insertAdjacentHTML('beforeend','<button type="button" class="faculty-button secondary" data-open-attendance="daily">Open daily register <i class="ph ph-arrow-right"></i></button>');
 overview.append($('.attendance-kpi-grid'),$('.attendance-intelligence'));
 const insights=panel('insights','Attendance insights');
 const insightContent=$('.attendance-insights');insightContent.open=true;insights.append(insightContent);
 const corrections=panel('corrections','Corrections & payroll reconciliation');
 corrections.append($('.attendance-review-queue'));

 const globalFilters=document.createElement('details');globalFilters.className='attendance-global-options';
 globalFilters.innerHTML='<summary><i class="ph ph-funnel"></i> Filters <small>Academic year, dates, staff and source</small></summary>';
 tabs.after(globalFilters);globalFilters.append($('.attendance-smart-filters'));
 const filterBar=$('.attendance-smart-filters');
 for(const id of ['fu-department','fu-designation','fu-filter'])filterBar.insertBefore($('#'+id).closest('label'),$('#attendance-apply'));
 const tools=document.createElement('details');tools.className='attendance-register-options';
 tools.innerHTML='<summary><i class="ph ph-sliders-horizontal"></i> Register options <small>Filters, layout, undo and save reason</small></summary>';
 const clarity=$('.faculty-clarity'),status=$('#fu-status'),legend=$('.attendance-legend');
 clarity.before(tools);tools.append(clarity);
 status.classList.add('attendance-draft-status');tools.before(status);
 $('.fu-controls').append($('.attendance-reason-field'));
 $('#attendance-save-reason').classList.add('faculty-input');

 // The monthly calendar and editable aggregate register are distinct views.
 const monthly=$('[data-panel="monthly"]'),calendar=$('.attendance-month-detail');
 const totals=document.createElement('div');totals.className='attendance-monthly-totals';
 [...monthly.children].filter(child=>child!==calendar).forEach(child=>totals.append(child));
 monthly.append(totals);
 monthly.insertAdjacentHTML('afterbegin','<div class="attendance-month-switch" role="tablist" aria-label="Monthly attendance views"><button type="button" role="tab" data-month-view="calendar" aria-controls="attendance-calendar-view">Calendar</button><button type="button" role="tab" data-month-view="totals" aria-controls="attendance-totals-view">Monthly totals</button></div>');
 calendar.id='attendance-calendar-view';totals.id='attendance-totals-view';
 for(const node of [calendar,totals])node.setAttribute('role','tabpanel');
 const monthButtons=[...monthly.querySelectorAll('[data-month-view]')];
 const switchMonth=view=>{
  calendar.hidden=view!=='calendar';totals.hidden=view!=='totals';
  monthButtons.forEach(button=>{const selected=button.dataset.monthView===view;button.classList.toggle('active',selected);button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;});
 };
 monthButtons.forEach((button,index)=>{
  button.onclick=()=>switchMonth(button.dataset.monthView);
  button.onkeydown=event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?1:1-index;monthButtons[next].click();monthButtons[next].focus();}};
 });
 switchMonth('calendar');

 document.querySelectorAll('[data-open-attendance]').forEach(button=>button.onclick=()=>document.querySelector(`[data-tab="${button.dataset.openAttendance}"]`).click());
 function activate(tab) {
  workspace.dataset.view=tab;
  const register=['daily','period','monthly'].includes(tab);
  tools.hidden=!register;status.hidden=!register;legend.hidden=!register;
  // Filters and local scroll positions stay intact while switching panels.
 }
 document.querySelectorAll('.faculty-tab-link').forEach(button=>button.classList.toggle('active',button.dataset.tab==='overview'));
 document.querySelectorAll('.faculty-tab-content').forEach(section=>section.classList.toggle('active',section.dataset.panel==='overview'));
 activate('overview');
 return {activate};
}
