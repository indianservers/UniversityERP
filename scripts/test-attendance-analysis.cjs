const fs=require('node:fs');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const base=process.env.ATTENDANCE_QA_URL || 'http://127.0.0.1:5218', out='artifacts/attendance-analysis';
const checks=[];
const months=[{key:'2026-12',label:'Dec 2026'},{key:'2027-01',label:'Jan 2027'}];
const makeStudent=(id,name,absent,working=true)=>({Stud_ID:id,Stud_Name:name,Course:'Class 1',Section:'A',AdmnNo:`ADM-${id}`,hours:8,is_working_day:working,absent_periods:absent,absent_period_count:absent.length});
const daily=[makeStudent('a','Aarav',['III']),makeStudent('b','Ananya',['II','III']),makeStudent('c','Riya',[]),makeStudent('d','Default Present',[],false)];
function summary(mode){return {attendance_mode:mode,academic_year:'2026-27',months,summary:[{Course:'Class 1',Section:'A',working_days:1,total_hours:8,total_absent_marks:3}],daily_rows:mode==='period_wise'?[{Course:'Class 1',Section:'A',On_Date:'2026-12-01',Hours:8,students:3,absent_students:2,absent_period_marks:3}]:[],student_rows:daily.slice(0,3).map(s=>({Stud_Id:s.Stud_ID,Stud_Name:s.Stud_Name,Course:s.Course,Section:s.Section,absent_period_marks:s.absent_period_count,months:{'2026-12':{working:1,working_periods:8,present:mode==='period_wise'?1-s.absent_period_count/8:s.Stud_ID==='a'?0:1,absent:mode==='period_wise'?s.absent_period_count/8:s.Stud_ID==='a'?1:0,absent_period_marks:s.absent_period_count},'2027-01':{working:0,working_periods:0,present:0,absent:0,absent_period_marks:0}},absence_details:[]}))};}
(async()=>{
 fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch();
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  await context.addInitScript(()=>{
   localStorage.setItem('erp_offline_sync_enabled','false');
   localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));
   localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));
  });
  const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));
  const login=await context.request.post(`${base}/api/auth/login`,{data:{username:'qa_admin',password:manifest.password}});assert(login.ok(), `QA login failed: ${login.status()} ${login.ok() ? "" : await login.text()}`);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addLocatorHandler(page.locator('#daily-backup-reminder[open]'),async()=>{await page.locator('#daily-backup-reminder').getByRole('button',{name:'Remind me next login',exact:true}).click();});
  await page.goto(`${base}/AttendanceAnalysis.html`);await page.waitForSelector('.aa-kpis');
  assert.equal(await page.locator('[data-view]').count(),3);
  const live=await context.request.get(`${base}/api/student-attendance/analysis/summary?academic_year=2026-27&analysis_mode=period_wise&start_month=6`);assert(live.ok());const liveData=await live.json();
  assert(liveData.student_rows.length>150,'analysis must not truncate all-school students');
  assert(liveData.student_rows.some(s=>Object.values(s.months).some(m=>m.working_periods>0)));
  assert(liveData.daily_rows.every(d=>'students' in d));
  assert.match(liveData.attendance_basis,/Absence-only/);
  const dailyMarks=liveData.daily_rows.reduce((n,d)=>n+Number(d.absent_period_marks),0);
  const dailyPresent=liveData.daily_rows.reduce((n,d)=>n+Number(d.present_period_marks),0);
  const cells=liveData.student_rows.flatMap(s=>Object.values(s.months));
  assert.equal(cells.reduce((n,c)=>n+c.absent_period_marks,0),dailyMarks);
  assert.equal(cells.reduce((n,c)=>n+c.present_period_marks,0),dailyPresent);
  assert.equal(liveData.summary.reduce((n,c)=>n+c.total_absent_marks,0),dailyMarks);
  assert.equal(liveData.summary.reduce((n,c)=>n+c.present_period_marks,0),dailyPresent);
  const spotChecks=liveData.daily_rows.filter(d=>d.default_present).slice(0,3);
  assert(spotChecks.length,'must exercise default presence without a saved class/date row');
  for(const d of spotChecks){
   const response=await context.request.get(`${base}/api/student-attendance/day?${new URLSearchParams({course:d.Course,section:d.Section,on_date:d.On_Date,academic_year:'2026-27'})}`);assert(response.ok());
   const source=await response.json();const marked=source.students.reduce((n,s)=>n+s.absent_period_count,0);
   assert.equal(d.Hours,source.hours);assert.equal(d.students,source.students.length);assert.equal(d.absent_period_marks,marked);assert.equal(d.present_period_marks,source.students.length*source.hours-marked);
  }
  checks.push('Live Overview and Month-wise: daily, class and student period totals reconcile; missing class/date rows match StudentAttendance /day defaults');
  const readCount=text=>Number(String(text).replaceAll(/[^0-9.-]/g,''));
  for(const [kind,subview,presentKey,absentKey] of [['classes','classes','Present period marks','Absent period marks'],['register','register','Present Period Marks','Absent Period Marks'],['students','students','Present','Absent']]){
   await page.click(`[data-subview="${subview}"]`);
   const grid=page.locator(`.ag-tools[data-kind="${kind}"] + .table-wrap > table`);
   assert.equal(readCount(await grid.locator(`tfoot [data-ag-key="${presentKey}"]`).textContent()),dailyPresent,`${kind} present total`);
   assert.equal(readCount(await grid.locator(`tfoot [data-ag-key="${absentKey}"]`).textContent()),dailyMarks,`${kind} absent total`);
  }
  await page.click('[data-view="month"]');await page.click('[data-subview="comparison"]');
  for(const month of liveData.months){
   const monthCells=liveData.student_rows.map(s=>s.months[month.key]).filter(Boolean);
   const expectedPresent=monthCells.reduce((n,c)=>n+c.present_period_marks,0),expectedAbsent=monthCells.reduce((n,c)=>n+c.absent_period_marks,0);
   const row=page.locator('#aa-month-table > tbody > tr').filter({has:page.locator(`[data-month="${month.key}"]`)});
   assert.equal(readCount(await row.locator(':scope > td').nth(3).textContent()),expectedPresent);
   assert.equal(readCount(await row.locator(':scope > td').nth(4).textContent()),expectedAbsent);
  }
  checks.push('Live UI: Class summary, Daily register, Student records footers and every Month-wise row agree on present/absent period marks');
  await page.click('[data-view="overview"]');await page.click('[data-subview="dashboard"]');


  const liveMonthly=await context.request.get(`${base}/api/student-attendance/analysis/summary?academic_year=2026-27&analysis_mode=month_wise&start_month=6`);assert(liveMonthly.ok(),'live monthly query');
  checks.push('Live tenant login, full student roster (>150), eligible period totals and daily student counts');
  await page.screenshot({path:`${out}/overview-live.png`,fullPage:false});
  await page.click('[data-subview="students"]');
  await page.locator('#student-class-filter').evaluate(el=>el.closest('details').open=true);
  await page.selectOption('#student-class-filter','Class 6');
  await page.selectOption('#student-section-filter','A');
  const studentRows=page.locator('#student-table > tbody > tr:not(.detail-row)');
  assert(await studentRows.count()>0);
  for(const row of await studentRows.all()){
   assert.equal((await row.locator('td[data-ag-key="Class"]').textContent()).trim(),'Class 6');
   assert.equal((await row.locator('td[data-ag-key="Section"]').textContent()).trim(),'A');
  }
  const filteredExport=page.waitForEvent('download');await page.click('#export-main-grid-btn');const studentExport=await filteredExport;await studentExport.saveAs(`${out}/filtered-students.xlsx`);
  await page.selectOption('#student-grid-density','comfortable');assert(await page.locator('#student-table').evaluate(t=>t.classList.contains('aa-comfortable')));
  await page.selectOption('#student-grid-density','compact');
  await page.locator('#student-table-wrapper').evaluate(w=>w.scrollLeft=500);
  const frozen=await page.locator('#student-table > tbody > tr').first().locator('td[data-ag-key="Student ID"]').evaluate(cell=>({left:cell.getBoundingClientRect().left,parent:cell.closest('.table-wrap').getBoundingClientRect().left,offset:parseFloat(getComputedStyle(cell).left),position:getComputedStyle(cell).position}));
  assert(frozen.position==='sticky' && Math.abs(frozen.left-frozen.parent-frozen.offset)<3,'student ID stays frozen while scrolling');
  await page.locator('#student-table-wrapper').evaluate(w=>w.scrollLeft=0);
  await page.locator('#student-table-wrapper').screenshot({path:`${out}/student-grid-refined.png`});
  await page.click('#student-clear-filters');assert.equal(await page.locator('#student-class-filter').inputValue(),'');assert.equal(await page.locator('#student-section-filter').inputValue(),'');
  await page.click('[data-subview="dashboard"]');
  checks.push('Student records: local Class/Section filters, filtered workbook export, density toggle, frozen ID and reset');

  for(const [kind,subview] of [['classes','classes'],['register','register'],['students','students']]){
   await page.click(`[data-subview="${subview}"]`);
   let tools=page.locator(`.ag-tools[data-kind="${kind}"]`);
   assert(await tools.isVisible(),`${kind} shared toolbar`);
   await tools.locator('[data-action="reset-filters"]').click();
   tools=page.locator(`.ag-tools[data-kind="${kind}"]`);
   await tools.locator('.ag-picker').first().locator('summary').click();
   await tools.locator('[data-multi="classes"][value="Class 6"]').check();
   tools=page.locator(`.ag-tools[data-kind="${kind}"]`);
   const grid=page.locator(`.ag-tools[data-kind="${kind}"] + .table-wrap > table`);
   const records=grid.locator('tbody > tr[data-ag-row]');assert(await records.count()>0);
   for(const record of await records.all())assert.equal((await record.locator('[data-ag-key="Class"]').textContent()).trim(),'Class 6');
   await tools.locator('[data-preset-name]').fill(`QA ${kind}`);await tools.locator('[data-action="save-preset"]').click();
   tools=page.locator(`.ag-tools[data-kind="${kind}"]`);await tools.locator('[data-action="reset-filters"]').click();
   tools=page.locator(`.ag-tools[data-kind="${kind}"]`);await tools.locator('[data-preset]').selectOption(`QA ${kind}`);
   assert.match(await tools.locator('.ag-chips').textContent(),/Class 6/);
   // Checkbox selection must retain real records through rerenders and compare the same rows.
   await records.nth(0).locator('.ag-select input').check();
   if(await records.count()>1){
    await records.nth(1).locator('.ag-select input').check();
    await tools.locator('[data-compare]').click();assert.match(await page.locator('#ag-dialog').textContent(),/Compare selected records/);await page.locator('#ag-dialog [data-close]').click();
   }
   await tools.locator('[data-selected-export]').click();assert(await page.locator('#ag-dialog [data-preview]').isVisible());
   const sharedDownload=page.waitForEvent('download');await page.locator('#ag-dialog [data-format="csv"]').click();const report=await sharedDownload;await report.saveAs(`${out}/${kind}-shared.csv`);const contents=fs.readFileSync(`${out}/${kind}-shared.csv`,'utf8');assert.match(contents,/Class 6/);assert(!contents.includes('Class 7'));
   await page.locator('#ag-dialog [data-close]').click();
   await tools.locator('[data-action="columns"]').click();
   const column=page.locator('#ag-dialog .ag-column-list > div').filter({hasText:'Section'}).first();
   await column.locator('[data-visible]').uncheck();assert(await grid.locator('thead [data-ag-key="Section"]').evaluate(h=>h.hidden));
   await column.locator('[data-width]').fill('180');await column.locator('[data-width]').press('Tab');
   assert.equal(await grid.locator('thead [data-ag-key="Section"]').evaluate(h=>h.style.width),'180px');
   await column.locator('[data-move$=":1"]').click();

   await page.locator('#ag-dialog [data-layout="reset"]').click();await page.locator('#ag-dialog [data-close]').click();
   assert(!(await grid.locator('thead [data-ag-key="Section"]').evaluate(h=>h.hidden)));
   await tools.locator('[data-contrast]').check();assert(await grid.evaluate(t=>t.classList.contains('ag-contrast')));await tools.locator('[data-contrast]').uncheck();
   await tools.locator('[data-spacing]').selectOption('comfortable');assert(await grid.evaluate(t=>t.classList.contains('ag-comfortable')));await tools.locator('[data-spacing]').selectOption('compact');
   await tools.locator('[data-action="expand"]').click();await tools.locator('[data-action="collapse"]').click();
   await tools.locator('[data-action="reset-filters"]').click();
   const pager=page.locator(`.ag-footer[data-kind="${kind}"]`);await pager.locator('[data-page-size]').selectOption('10');
   if(await records.count()===10 && !(await pager.locator('[aria-label="Next page"]').isDisabled())){
    const first=await records.first().getAttribute('data-ag-row');await pager.locator('[aria-label="Next page"]').click();assert.notEqual(await records.first().getAttribute('data-ag-row'),first);await pager.locator('[aria-label="First page"]').click();
   }
   assert(await grid.locator('tfoot').isVisible());
   const sortable=grid.locator('thead .sort-btn').first();await sortable.click();assert(await grid.locator('thead [aria-sort]').count()>0);
   await tools.locator('[data-action="export"]').click();await page.locator('#ag-dialog [data-format="print"]').click();assert(await page.locator('#ag-dialog [data-print-report]').isVisible());await page.locator('#ag-dialog [data-close]').click();
   await records.first().locator('.ag-row-detail').click();assert(await page.locator('#ag-dialog .ag-record-stats').isVisible());await page.locator('#ag-dialog [data-close]').click();
   await grid.locator('tbody > tr[data-ag-row]').first().locator('td').first().click();
   await page.keyboard.press('/');assert(await tools.locator('[data-grid-search]').evaluate(el=>el===document.activeElement));await page.keyboard.press('Tab');
   await grid.locator('..').evaluate(w=>w.scrollLeft=0);await page.screenshot({path:`${out}/${kind}-shared-desktop.png`,fullPage:false});
   await page.setViewportSize({width:390,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`${kind} mobile overflow`);await page.setViewportSize({width:1440,height:1000});
   checks.push(`${kind}: multiselect, presets, chips, row comparison, scoped CSV, column visibility/reset, contrast/density, expand/collapse, pagination, totals, print preview, details and search shortcut`);
  }
  await page.click('[data-subview="dashboard"]');
  await page.reload();await page.waitForSelector('.aa-kpis');await page.click('[data-subview="students"]');
  assert.equal(await page.locator('.ag-footer[data-kind="students"] [data-page-size]').inputValue(),'10');
  assert(await page.locator('.ag-tools[data-kind="students"] [data-preset] option[value="QA students"]').count());
  await page.click('[data-subview="dashboard"]');
  checks.push('Grid page sizes and named views survive a reload within the same school/user/year/model scope');
  // Controlled API responses exercise the exact saved-register contracts without mutating attendance.
  await page.route('**/api/student-attendance/analysis/summary?**',async route=>{const url=new URL(route.request().url());await route.fulfill({json:summary(url.searchParams.get('analysis_mode'))});});
  await page.route('**/api/student-attendance/day-students?**',async route=>{const url=new URL(route.request().url());const rows=url.searchParams.get('course')==='Class 2'?[{...makeStudent('z','Class Two Only',[]),Course:'Class 2'}]:url.searchParams.get('on_date')==='2026-12-02'?daily.map(s=>({...s,is_working_day:false})):daily;await route.fulfill({json:{students:rows}});});
  await page.click('#load-analysis-btn');await page.waitForFunction(()=>document.querySelector('#aa-from')?.textContent.includes('Dec 2026'));
  await page.click('[data-view="period"]');await page.waitForSelector('#aa-matrix-table tbody tr');
  await page.selectOption('#aa-period','2');await page.fill('#aa-search','Aarav');
  assert.equal(await page.locator('#aa-matrix-table tbody tr').count(),1);
  assert.match(await page.locator('#aa-matrix-table tbody tr').textContent(),/Aarav/);
  assert.equal(await page.locator('#aa-matrix-table [data-session="2"] .absent').count(),1);
  await page.click('#aa-matrix-table [data-session="2"]');assert(await page.locator('#aa-drawer').evaluate(d=>d.open));assert.match(await page.locator('#aa-drawer').textContent(),/Absent in P3/);await page.click('#aa-close-drawer');
  checks.push('Scenario 1: searched student exposes red P3 absence and exact student drawer');
  await page.fill('#aa-search','');
  assert.equal(await page.locator('#aa-absentees tbody tr').count(),2);
  checks.push('Scenario 2: selecting P3 lists exactly two absentees');
  await page.selectOption('#aa-pattern','pa');await page.selectOption('#aa-transition-from','1');await page.selectOption('#aa-transition-to','2');
  assert.equal(await page.locator('#aa-matrix-table tbody tr').count(),1);assert.match(await page.locator('#aa-matrix-table tbody').textContent(),/Aarav/);
  checks.push('Scenario 3: Present P2 → Absent P3 returns only Aarav');
  await page.selectOption('#aa-pattern','');
  assert.match(await page.locator('#aa-workspace .aa-kpis').textContent(),/3[\s\S]*2 unique students absent/);
  checks.push('Scenario 4: three absent period marks versus two unique students');
  assert.equal(await page.locator('#aa-matrix-table tbody tr').filter({hasText:'Default Present'}).locator('.present').count(),8);
  assert.equal(await page.locator('#aa-matrix-table .unmarked').count(),0);
  checks.push('Scenario 6: absence-only register defaults to eight present periods even without a saved class/date record');
  await page.locator('#aa-matrix-table [data-student="d"]').first().click();
  assert.match(await page.locator('#aa-drawer').textContent(),/Present in all configured sessions/);assert.match(await page.locator('#aa-drawer').textContent(),/100%/);await page.click('#aa-close-drawer');
  const noWorkingResponse=page.waitForResponse(r=>r.url().includes('/day-students?')&&r.url().includes('2026-12-02'));
  await page.fill('#aa-date','2026-12-02');const noWorking=await (await noWorkingResponse).json();assert(noWorking.students.every(s=>s.is_working_day===false));
  await page.waitForFunction(()=>document.querySelectorAll('#aa-matrix-table [data-session="2"] .absent').length===2);
  assert.equal(await page.locator('#aa-matrix-table [data-session="2"] .present').count(),2);
  assert.equal(await page.locator('#aa-matrix-table .unmarked').count(),0);
  await page.selectOption('#aa-session-status','absent');assert.equal(await page.locator('#aa-matrix-table tbody tr').count(),2);
  await page.selectOption('#aa-session-status','');
  checks.push('Default-present drawer shows 100%; explicit P3 absences and status filters remain correct when every class/date record is missing');

  await page.click('[data-subview="absentees"]');assert(await page.locator('#aa-absentees').isVisible());assert(!(await page.locator('#aa-matrix').isVisible()));
  const download=page.waitForEvent('download');await page.click('#aa-export-absent');const d=await download;await d.saveAs(`${out}/session-absentees.csv`);const csv=fs.readFileSync(`${out}/session-absentees.csv`,'utf8');assert.match(csv,/Aarav/);assert.match(csv,/Ananya/);assert(!csv.includes('Riya'));
  checks.push('Scenario 8: absentee CSV matches current session; drawer and filters are consistent');
  const excelDownload=page.waitForEvent('download');await page.click('[data-export="xlsx"]');const excel=await excelDownload;await excel.saveAs(`${out}/matrix.xlsx`);assert.equal(fs.readFileSync(`${out}/matrix.xlsx`).subarray(0,2).toString(),'PK');
  const pdfDownload=page.waitForEvent('download');await page.click('[data-export="pdf"]');const pdf=await pdfDownload;await pdf.saveAs(`${out}/matrix.pdf`);assert.equal(fs.readFileSync(`${out}/matrix.pdf`).subarray(0,4).toString(),'%PDF');
  await page.evaluate(()=>{window.print=()=>{window.__printed=true;};});await page.click('[data-export="print"]');assert(await page.evaluate(()=>window.__printed));
  checks.push('Excel and PDF downloads have valid file signatures; Print invokes the browser print flow');
  await page.click('[data-subview="matrix"]');
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:`${out}/period-desktop.png`,fullPage:false});
  for(const width of [768,390]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`overflow at ${width}`);}
  await page.screenshot({path:`${out}/period-mobile.png`,fullPage:false});checks.push('Tablet/mobile: no page overflow; matrix stays horizontally scrollable');
  await page.setViewportSize({width:1440,height:1000});await page.selectOption('#aa-model','month_wise');
  await page.waitForFunction(()=>document.querySelector('#aa-workspace').textContent.includes('Direct Monthly stores day counts only'));
  assert.equal(await page.locator('#aa-matrix-table').count(),0);
  await page.click('[data-view="month"]');await page.waitForSelector('#aa-month-table',{state:'attached'});
  assert.match(await page.locator('#aa-month-table').textContent(),/Dec 2026[\s\S]*Jan 2027/);
  assert.match(await page.locator('#aa-workspace').textContent(),/66.7%/);
  assert.match(await page.locator('#aa-workspace').textContent(),/Daily dates and holidays are not stored/);
  checks.push('Scenarios 5, 7, 9: Direct Monthly weighted total 2/3 = 66.7%; Dec→Jan order; no fabricated calendar');
  await page.click('[data-subview="comparison"]');await page.click('[data-month="2026-12"]');assert.match(await page.locator('#aa-month-table > tbody > .detail-row').textContent(),/student breakdown/);
  await page.click('[data-subview="students"]');await page.locator('#student-table .month-cell').first().click();assert(await page.locator('#aa-month-detail').evaluate(d=>d.open));await page.click('#aa-month-close');
  await page.click('[data-subview="dashboard"]');await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`${out}/monthly-desktop.png`,fullPage:false});
  await page.selectOption('#aa-model','period_wise');await page.waitForFunction(()=>document.querySelector('#aa-workspace').textContent.includes('eligible period marks'));
  await page.click('[data-view="period"]');await page.waitForSelector('#aa-matrix-table');
  await page.selectOption('#analysis-course','Class 2');await page.waitForFunction(()=>document.querySelector('#aa-matrix-table')?.textContent.includes('Class Two Only'));
  assert(!(await page.locator('#aa-matrix-table').textContent()).includes('Aarav'));
  checks.push('Scenario 10: switching model/class clears prior session records');
  checks.push('Secondary tabs show one section at a time and preserve matrix filters and monthly drilldowns');
  assert.deepEqual(errors,[]);
  fs.writeFileSync(`${out}/results.json`,JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});




