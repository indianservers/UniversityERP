const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root=path.resolve(__dirname,'..'),python=process.env.PYTHON_EXECUTABLE||path.join(root,'.venv/Scripts/python.exe'),stateScript=path.join(__dirname,'class-attendance-qa-state.py');
const base=process.env.REGRESSION_FRONTEND||'http://127.0.0.1:5218',year='2096-97',checks=[];checks.push=(...items)=>{items.forEach(item=>console.log('PASS',item));return Array.prototype.push.apply(checks,items);};
(async()=>{
 const before=JSON.parse(execFileSync(python,[stateScript,'snapshot'],{cwd:root,encoding:'utf8'}));
 const browser=await chromium.launch();let context,clean=false;
 try{
  context=await browser.newContext({viewport:{width:1680,height:1050}});
  await context.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));});
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'artifacts/ten-school-qa/manifest.json')));
  const login=await context.request.post(base+'/api/auth/login',{data:{username:'qa_admin',password:manifest.password}});assert.equal(login.status(),200);
  const api=async(method,url,data)=>{const r=await context.request[method](base+'/api/institute-working-days'+url,data?{data}:{});assert.equal(r.status(),200,(await r.text()).slice(0,500));return r.json();};
  let data=await api('get','/workspace?academic_year='+year);assert.equal(data.days.length+data.monthly.length,0,'Reserved test academic year contains records; refusing changes');
  const older=await api('get','/workspace?academic_year=2095-96');assert.equal(older.days.length+older.monthly.length,0);clean=true;
  const daySave=async(scopes,days,restore=false)=>api('post','/workspace/days',{academic_year:year,scopes,days,restore});
  await daySave([{}],[{on_date:'2096-11-02',status:'working',hours:6,periods:8},{on_date:'2096-11-03',status:'holiday',note:'QA holiday'}]);checks.push('Institute working day and holiday save');
  await daySave([{course:'Class 1'}],[{on_date:'2096-11-03',status:'working',hours:4,periods:5}]);
  await daySave([{course:'Class 2'}],[{on_date:'2096-11-03',status:'working',hours:7,periods:8}]);checks.push('Independent class exceptions and distinct hours');
  await daySave([{}],[{on_date:'2096-11-03',status:'holiday',note:'Institute changed'}]);
  data=await api('get','/workspace?academic_year='+year);assert.equal(data.days.find(d=>d.course==='Class 1'&&d.on_date==='2096-11-03').hours,4);checks.push('Class exception survives institute default edit');
  await daySave([{course:'Class 1'}],[{on_date:'2096-11-04',status:'working',hours:2}]);
  await daySave([{course:'Class 1'}],[{on_date:'2096-11-04',status:'unmarked'}]);
  data=await api('get','/workspace?academic_year='+year);assert.equal(data.days.find(d=>d.course==='Class 1'&&d.on_date==='2096-11-04').status,'unmarked');checks.push('Clear an individual date without marking a holiday');
  const monthsSave=(scopes,months)=>api('post','/workspace/months',{academic_year:year,scopes,months});
  await monthsSave([{course:'Class 6',section:'A'}],[{year:2096,month:7,working:18,holidays:4,hours:90}]);
  await monthsSave([{course:'Class 6'}],[{year:2096,month:7,working:22,holidays:4,hours:110}]);
  data=await api('get','/workspace?academic_year='+year);for(const section of ['A','B'])assert.equal(data.monthly.find(row=>row.course==='Class 6'&&row.section===section&&row.column==='July')?.working,22,`Class-wide save must include missing section ${section}`);checks.push('Class-wide save creates missing sections');
  await monthsSave([{}],[{year:2096,month:8,working:20,holidays:4,hours:100}]);
  await monthsSave([{course:'Class 1'}],[{year:2096,month:8,working:18,holidays:5,hours:90}]);
  await monthsSave([{course:'Class 1'}],[{year:2096,month:8,restore:true}]);
  data=await api('get','/workspace?academic_year='+year);assert.ok(!data.monthly.some(m=>m.course==='Class 1'&&m.column==='August'));checks.push('Restore inherited monthly defaults');
  await monthsSave([{}],[{year:2096,month:8,working:21,holidays:4,hours:105}]);
  const inheritedReport=await context.request.get(base+'/api/student-attendance/monthly?'+new URLSearchParams({course:'Class 1',section:'A',academic_year:year}));assert.equal((await inheritedReport.json()).working_days.August,21);checks.push('Inherited monthly counts remain compatible with existing reports');

  await api('post','/workspace/days',{academic_year:'2095-96',scopes:[{}],days:[{on_date:'2096-02-29',status:'working',hours:4}]});
  const leap=await api('get','/workspace?academic_year=2095-96');assert.ok(leap.days.some(d=>d.on_date==='2096-02-29'));checks.push('Leap February survives save and reload');

  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.addLocatorHandler(page.locator('#daily-backup-reminder[open]'),async()=>page.locator('#daily-backup-reminder').getByRole('button',{name:'Remind me next login',exact:true}).click());
  let failWorkspace=true;await page.route('**/api/institute-working-days/workspace?*',route=>{if(failWorkspace){failWorkspace=false;return route.fulfill({status:503,json:{detail:'Calendar database upgrade is pending. Run the institute calendar migration and retry.'}});}return route.continue();});
  await page.goto(base+'/ClassAttendance.html');await page.locator('#calendar-feedback').getByRole('button',{name:'Retry'}).waitFor();assert.match(await page.locator('#calendar-feedback').innerText(),/database upgrade is pending/);await page.locator('#calendar-feedback').getByRole('button',{name:'Retry'}).click();await page.waitForFunction(()=>/^(All changes saved|Saved )/.test(document.querySelector('#save-state').textContent));checks.push('Useful load failure message and successful inline retry');

  await page.evaluate(year=>{const option=new Option(year,year);document.querySelector('#academic-year').add(option);},year);
  await page.selectOption('#academic-year',year);await page.waitForFunction(()=>document.querySelector('#calendar-month').options[5]?.text==='November 2096');await page.selectOption('#calendar-month','5');
  assert.match(await page.locator('[data-date="2096-11-03"]').getAttribute('class'),/holiday/);
  await page.selectOption('#apply-scope',{label:'Class 1'});assert.match(await page.locator('[data-date="2096-11-03"]').getAttribute('class'),/working/);checks.push('Scope switching loads effective overrides');
  await page.locator('[data-date="2096-11-04"]').click();await page.check('[name="day-status"][value="working"]');await page.fill('#day-hours','3.5');await page.fill('#day-periods','4');await page.click('#apply-day');
  await page.click('#tab-month');await page.click('#tab-day');assert.match(await page.locator('[data-date="2096-11-04"]').innerText(),/3.5 h/);checks.push('Unsaved dates survive tab changes');
  await page.click('#save-calendar');if(await page.locator('#action-dialog[open]').count())await page.click('#dialog-apply');await page.waitForFunction(()=>/^(All changes saved|Saved )/.test(document.querySelector('#save-state').textContent));await page.reload();await page.waitForFunction(()=>/^(All changes saved|Saved )/.test(document.querySelector('#save-state').textContent));
  data=await api('get','/workspace?academic_year='+year);assert.equal(data.days.find(d=>d.course==='Class 1'&&d.on_date==='2096-11-04').hours,3.5);checks.push('Browser save and database reload');
  await page.evaluate(year=>document.querySelector('#academic-year').add(new Option(year,year)),year);await page.selectOption('#academic-year',year);await page.waitForFunction(()=>document.querySelector('#calendar-month').options[5]?.text==='November 2096');await page.selectOption('#calendar-month','5');
  const modalApply=async()=>{await page.locator('#action-dialog[open]').waitFor();await page.click('#dialog-apply');await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
  await page.click('[data-bulk="weekdays"]');await page.fill('#bulk-hours','6');await modalApply();await page.click('[data-bulk="weekends"]');await modalApply();
  assert.equal(await page.locator('.ca-day.unmarked').count(),0);checks.push('Mon–Fri working and weekend holidays');
  await page.click('#more-actions');await page.selectOption('#template-mode','sundays');await modalApply();checks.push('Sundays holiday action');
  await page.click('#more-actions');await page.selectOption('#template-mode','alternate');await modalApply();checks.push('Alternate Saturday holiday action');
  await page.click('#more-actions');await page.fill('#template-hours-1','5');await page.fill('#template-hours-2','6');await modalApply();checks.push('Weekly template with per-weekday hours');
  await page.click('#copy-previous');await page.waitForTimeout(300);await modalApply();checks.push('Copy previous month with explicit overwrite preview');
  await page.click('[data-bulk="weekdays"]');await page.fill('#bulk-hours','6');await modalApply();await page.click('[data-bulk="weekends"]');await modalApply();
  await page.click('#tab-month');assert.equal(await page.locator('#monthly-matrix tr').count(),12);assert.match(await page.locator('#monthly-matrix tr').first().innerText(),/June 2096/);
  const input=page.locator('.month-value[data-index="5"][data-field="working"]');await input.fill('23');await page.locator('.month-value[data-index="5"][data-field="holidays"]').fill('4');await page.locator('.month-value[data-index="5"][data-field="hours"]').fill('120');assert.match(await page.locator('[data-reconcile="5"]').innerText(),/Monthly: 23/);checks.push('Manual month entry and reconciliation');await page.click('#tab-day');await page.click('#tab-month');assert.equal(await page.locator('.month-value[data-index="5"][data-field="working"]').inputValue(),'23');checks.push('Unsaved monthly entries survive tab changes');
  await page.click('#save-calendar');await modalApply();await page.waitForFunction(()=>document.querySelector('#save-state').textContent.includes('· 0 monthly changes')||/^(All changes saved|Saved )/.test(document.querySelector('#save-state').textContent));
  data=await api('get','/workspace?academic_year='+year);assert.equal(data.monthly.find(m=>m.course===''&&m.column==='November').working,23);assert.equal(data.days.filter(d=>!d.course).length,30,'Save All Changes includes the 30 explicitly staged calendar dates; monthly totals add no dates');checks.push('Monthly totals persist without invented day records');
  await page.selectOption('#apply-scope','selected');await page.selectOption('#selected-classes',['Class 1','Class 2']);await page.check('.month-select[data-index="0"]');await page.check('.month-select[data-index="1"]');await page.click('[data-quick="same"]');await page.fill('#same-days','20');await page.fill('#same-hours','100');await modalApply();await page.click('#save-calendar');await modalApply();await page.waitForFunction(()=>document.querySelector('#save-state').textContent.includes('· 0 monthly changes')||/^(All changes saved|Saved )/.test(document.querySelector('#save-state').textContent));data=await api('get','/workspace?academic_year='+year);for(const course of ['Class 1','Class 2'])assert.equal(data.monthly.find(m=>m.course===course&&m.column==='June').working,20);checks.push('Selected-class monthly bulk save');
  await page.selectOption('#apply-scope',{label:'Class 1'});
  const june=()=>page.locator('.month-value[data-index="0"][data-field="working"]');
  await june().fill('21');await page.selectOption('#apply-scope',{label:'Class 1 · A'});await june().fill('19');
  await page.selectOption('#apply-scope',{label:'Class 1'});assert.equal(await june().inputValue(),'19','Class preview must reflect a later section edit');
  await june().fill('23');await page.click('#save-calendar');await modalApply();await page.waitForFunction(()=>document.querySelector('#save-state').textContent.includes('· 0 monthly changes')||/^(All changes saved|Saved )/.test(document.querySelector('#save-state').textContent));
  data=await api('get','/workspace?academic_year='+year);assert.equal(data.monthly.find(m=>m.course==='Class 1'&&m.section==='A'&&m.column==='June').working,23,'Latest whole-class edit must supersede the older section draft');assert.equal(data.monthly.find(m=>m.course==='Class 2'&&m.column==='June').working,20);checks.push('Mixed class/section edits save the latest value without changing other classes');
  await june().fill('24');await page.click('[data-quick="reset"]');await modalApply();assert.equal(await june().inputValue(),'23');checks.push('Class-wise reset restores the last saved section totals');
  await page.selectOption('#apply-scope',{label:'Class 1 · A'});await june().fill('18');await page.selectOption('#apply-scope',{label:'Class 1'});await page.click('[data-quick="reset"]');await modalApply();assert.equal(await june().inputValue(),'23');assert.match(await page.locator('#save-state').innerText(),/0 monthly changes|^Saved /);assert.match(await page.locator('#ca-draft-scope-counts').innerText(),/No unsaved/);checks.push('Whole-class reset clears pending section drafts');

  const menuPage=await context.newPage();await menuPage.addLocatorHandler(menuPage.locator('#daily-backup-reminder[open]'),async()=>menuPage.locator('#daily-backup-reminder').getByRole('button',{name:'Remind me next login',exact:true}).click());await menuPage.goto(base+'/index.html');await menuPage.locator('[data-menu-target="attendance-menu"]').click();const menuIcon=menuPage.locator('a[href="ClassAttendance.html"] .menu-svg');await menuIcon.waitFor({state:'visible'});assert.equal(await menuIcon.locator('use').getAttribute('href'),'/assets/menu/menu-icons.svg#calendar-blank');assert.ok(await menuIcon.evaluate(element=>element.getBBox().width)>0);await menuPage.close();checks.push('Main menu renders the ClassAttendance calendar icon');
  await api('post','/workspace/months',{academic_year:'2095-96',scopes:[{}],months:[{year:2095,month:6,working:18,holidays:4,hours:90}]});
  await page.selectOption('#apply-scope','all');await page.click('#copy-previous');await modalApply();assert.equal(await page.locator('.month-value[data-index="0"][data-field="working"]').inputValue(),'18');checks.push('Copy previous academic year');
  await page.locator('.month-value[data-index="0"][data-field="working"]').fill('40');assert.equal(await page.locator('.month-value[data-index="0"][data-field="working"]').getAttribute('aria-invalid'),'true');checks.push('Inline range validation');
  await page.locator('.month-value[data-index="0"][data-field="working"]').fill('18');
  for(const width of [1680,1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(overflow>2)console.log('Overflow diagnostic',width,await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+2&&getComputedStyle(e).position!=='fixed'&&!e.closest('.ca-table-scroll');}).map(e=>({tag:e.tagName,id:e.id,cls:e.className,right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width})).slice(0,12)));assert.ok(overflow<=2,`overflow ${overflow} at ${width}`);}
  await page.setViewportSize({width:390,height:844});await page.click('#tab-day');await page.locator('.ca-day').first().click();assert.equal(await page.locator('#date-editor').evaluate(e=>getComputedStyle(e).position),'fixed');await page.click('#close-editor');checks.push('Desktop/mobile layout and date editor drawer');
  const invalid=await context.request.post(base+'/api/institute-working-days/workspace/months',{data:{academic_year:year,scopes:[{}],months:[{year:2097,month:2,working:29}]}});assert.equal(invalid.status(),422);checks.push('Server rejects invalid February totals');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({checks,passed:checks.length},null,2));
 } finally {
  await browser.close();if(clean)console.log(execFileSync(python,[stateScript,'cleanup'],{cwd:root,encoding:'utf8'}).trim());
  const after=JSON.parse(execFileSync(python,[stateScript,'snapshot'],{cwd:root,encoding:'utf8'}));assert.deepEqual(after,before,'Existing attendance records changed');console.log('Existing student/faculty records and current working-day reports unchanged.');
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
