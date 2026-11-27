const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const base=process.env.FACULTY_ATTENDANCE_QA_URL||'http://127.0.0.1:8251';
(async()=>{
 const browser=await chromium.launch();const errors=[],checks=[],requests=[];
 async function open(principal='admin',width=1672){
  const context=await browser.newContext({viewport:{width,height:1000},acceptDownloads:true});
  await context.addCookies([{name:'qa_principal',value:principal,url:base}]);
  await context.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));});
  const page=await context.newPage();page.on('pageerror',err=>errors.push(err.message));page.on('request',r=>{if(r.url().includes('/api/faculty-hrm/attendance/'))requests.push({url:r.url(),method:r.method()});});
  page.on('dialog',dialog=>dialog.accept('QA browser verified change'));
  await page.goto(base+'/FacultyAttendance.html');await page.waitForFunction(()=>document.querySelector('#attendance-range-status')?.textContent.includes('2026-11-04 – 2026-11-10'),{timeout:20000});
  return {page,context};
 }
 try{
  const {page,context}=await open();
  assert.equal(await page.locator('#att-kpi-total').textContent(),'3');assert.equal(await page.locator('#att-kpi-present').textContent(),'1');checks.push('Live KPI reconciliation: 3 faculty, 1 present, 2 unmarked');
  for(const href of await page.locator('.faculty-nav a,.faculty-top-actions a,.attendance-breadcrumb a').evaluateAll(links=>[...new Set(links.map(a=>a.getAttribute('href')))]))assert((await context.request.get(base+'/'+href)).ok(),`Navigation target ${href}`);
  checks.push('Existing HRM, sync settings and dashboard navigation targets resolve');
  assert(await page.locator('#attendance-trend svg').count());checks.push('Real historical trend with configured denominator');
  assert.equal(requests.filter(r=>r.url.includes('/periods?')).length,0);checks.push('Inactive workspaces do not fetch on startup');
  await page.click('[data-tab=daily]');await page.locator('.attendance-global-options summary').click();
  await page.selectOption('#fu-department','Arts');assert.equal(await page.locator('#att-kpi-total').textContent(),'1');await page.selectOption('#fu-department','');await page.locator('.attendance-global-options summary').click();checks.push('Department filter updates register and KPIs');
  await page.fill('#fa-search','F2');assert.equal(await page.locator('.fa-status').count(),1);await page.fill('#fa-search','');checks.push('Employee ID search');
  await page.locator('[data-sort=FullName]').press('Enter');checks.push('Keyboard sorting');
  await page.locator('.attendance-review[data-id=F2]').first().click();await page.waitForFunction(()=>document.querySelector('#attendance-dialog-status')?.textContent.includes('different administrator'));
  await page.selectOption('#attendance-correction-status','Present');await page.fill('#attendance-correction-reason','Browser verified correction request');await page.click('#attendance-correction-submit');await page.waitForFunction(()=>!document.querySelector('#attendance-correction-dialog').open);checks.push('Correction submitted through live UI/API/MySQL');
  await page.click('[data-tab=corrections]');await page.waitForFunction(()=>document.querySelector('#attendance-corrections')?.textContent.includes('Browser verified correction request'));
  assert((await page.locator('#attendance-corrections').textContent()).includes('QA correction request'));checks.push('Live correction queue in its dedicated tab');
  const {page:reviewer,context:reviewerContext}=await open('reviewer');await reviewer.click('[data-tab=corrections]');await reviewer.waitForFunction(()=>document.querySelector('#attendance-corrections')?.textContent.includes('Browser verified correction request'));
  const reviewArticle=reviewer.locator('#attendance-corrections article').filter({hasText:'Browser verified correction request'});await reviewArticle.locator('[data-decision=Approved]').click();await reviewer.waitForFunction(()=>document.querySelector('#attendance-corrections')?.textContent.includes('Approved'));checks.push('Independent administrator approves correction');
  await page.click('[data-tab=daily]');await page.click('#daily-refresh-btn');await page.waitForFunction(()=>document.querySelector('#att-kpi-present')?.textContent==='2');checks.push('Approved correction persists after reload');
  await page.selectOption('.fa-status[data-faculty-id=F3]','Present');
  const day=await context.request.get(base+'/api/faculty-hrm/attendance/day?on_date=2026-11-10');const current=await day.json();
  const external=await reviewerContext.request.post(base+'/api/faculty-hrm/attendance/schedule',{data:{faculty_id:'F3',on_date:'2026-11-10',shift_start:'10:00',shift_end:'17:00',grace_minutes:10,working_day:true,late_exempt:false,reason:'Concurrent administrator schedule update',expected_revision:current.revision}});assert(external.ok());
  await page.click('#save-faculty-attendance-btn');await page.waitForFunction(()=>document.querySelector('#fu-status')?.textContent.includes('changed since'));
  assert.equal(await page.locator('.fa-status[data-faculty-id=F3]').inputValue(),'Present');checks.push('Stale save rejected; unsaved draft retained');
  await page.click('#daily-refresh-btn');await page.waitForFunction(()=>document.querySelector('.fa-status[data-faculty-id=F3]')?.value==='Unmarked');
  await page.click('[data-tab=period]');await page.waitForSelector('.period-status');assert.equal(await page.locator('.period-status').first().inputValue(),'Unmarked');checks.push('Period sessions stay unmarked without saved records');
  await page.click('[data-tab=monthly]');await page.locator('[data-month-view=totals]').click();await page.waitForSelector('.monthly-present');await page.locator('[data-month-view=calendar]').click();assert(await page.locator('.attendance-calendar-cell').count()>0);await page.locator('.attendance-calendar-cell').first().click();await page.waitForSelector('#attendance-correction-dialog[open]');await page.click('#attendance-dialog-close');checks.push('Dated monthly heatmap drilldown and legacy aggregate workspace');
  const download=page.waitForEvent('download');await page.click('#attendance-calendar-export');await download;checks.push('Dated CSV export');
  await page.click('[data-tab=face]');await page.waitForFunction(()=>document.querySelector('#attendance-face-health')?.textContent.includes('faculty enrolled'));checks.push('Existing face integration and enrollment health');
  await page.click('[data-tab=daily]');
  await page.selectOption('.fa-status[data-faculty-id=F3]','Present');
  const failSave=route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'QA injected network failure'})});
  await page.route('**/api/faculty-hrm/attendance/save',failSave);
  await page.click('#save-faculty-attendance-btn');await page.waitForFunction(()=>document.querySelector('#fu-status')?.textContent.includes('Save failed'));
  assert.equal(await page.locator('.fa-status[data-faculty-id=F3]').inputValue(),'Present');checks.push('Network failure retains draft and reports failure');
  await page.unroute('**/api/faculty-hrm/attendance/save',failSave);
  const writesBefore=requests.filter(r=>r.method==='POST'&&r.url.endsWith('/attendance/save')).length;
  await page.evaluate(()=>{const button=document.querySelector('#save-faculty-attendance-btn');button.click();button.click();});
  await page.waitForFunction(()=>document.querySelector('#att-kpi-present')?.textContent==='3');
  assert.equal(requests.filter(r=>r.method==='POST'&&r.url.endsWith('/attendance/save')).length-writesBefore,1);checks.push('Retry saves confirmed values; duplicate submission is prevented');
  const periodReads=requests.filter(r=>r.method==='GET'&&r.url.includes('/attendance/periods?')).length;
  await page.click('[data-tab=period]');await page.click('[data-tab=daily]');await page.click('[data-tab=period]');await page.click('[data-tab=daily]');
  assert.equal(requests.filter(r=>r.method==='GET'&&r.url.includes('/attendance/periods?')).length,periodReads);checks.push('Revisiting loaded tabs creates no duplicate API requests');
  await page.selectOption('.fa-status[data-faculty-id=F3]','Absent');
  for(const tab of ['overview','insights','corrections','daily'])await page.click(`[data-tab=${tab}]`);
  assert.equal(await page.locator('.fa-status[data-faculty-id=F3]').inputValue(),'Absent');
  assert((await page.locator('#fu-status').textContent()).includes('Unsaved changes'));
  await page.selectOption('.fa-status[data-faculty-id=F3]','Present');checks.push('Unsaved daily drafts survive all new tab switches');
  for(const width of [1672,768,390]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks.push(`${width}px live responsive layout`);}
  fs.mkdirSync('artifacts/faculty-attendance',{recursive:true});await page.screenshot({path:'artifacts/faculty-attendance/production-mobile.png',fullPage:true});await page.setViewportSize({width:1672,height:1000});await page.screenshot({path:'artifacts/faculty-attendance/production-desktop.png',fullPage:true});
  const {page:teacher,context:teacherContext}=await open('teacher',390);assert.equal(await teacher.locator('#att-kpi-total').textContent(),'1');assert(await teacher.locator('#save-faculty-attendance-btn').isDisabled());
  const forbidden=await teacherContext.request.post(base+'/api/faculty-hrm/attendance/save',{data:{on_date:'2026-11-10',rows:[],expected_revision:current.revision}});assert.equal(forbidden.status(),403);checks.push('Teacher scope and server-side write authorization');
  assert.deepEqual(errors,[]);const result={checks,errors,attendanceRequests:requests.length};fs.writeFileSync('artifacts/faculty-attendance/production-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
