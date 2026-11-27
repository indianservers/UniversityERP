const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:1536,height:1000}}),errors=[],calls=[],tasks=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE:',e.message)});page.on('console',m=>{if(m.type()==='error')console.error('CONSOLE:',m.text())});
  await page.route('**/api/**',async route=>{
   const req=route.request(),u=new URL(req.url());calls.push(u.pathname+u.search);
   let data={status:'success',role:'admin',username:'qa',user:{role:'admin',username:'qa'}};
   if(u.pathname.endsWith('/exams/courses'))data={courses:['X'],academic_years:['2026-27','2025-26'],current_academic_year:'2026-27'};
   else if(u.pathname.endsWith('/exams/sections'))data={sections:['A']};
   else if(u.pathname.endsWith('/exams/students'))data={students:[{Stud_ID:'1',Stud_Name:'Fixture Student',Gender:'Female',Father_Name:'Parent'},{Stud_ID:'2',Stud_Name:'Second Student'}]};
   else if(u.pathname.endsWith('/exams/list'))data={exams:['FA-I','FA-II','SA-I','FA-III','SA-II'].map(Exam=>({Exam}))};
   else if(u.pathname.endsWith('/marks/student-analysis')){const i=['FA-I','FA-II','SA-I','FA-III','SA-II'].indexOf(u.searchParams.get('exam'));data={papers:[{name:'Maths',mark:30+i*3,max:50,grade:'B',status:'Pass'},{name:'English',mark:35+i,max:50,status:'Pass'},{name:'Missing',mark:null,max:100,status:'Missing'}],grade:'B'};}
   else if(u.pathname.endsWith('/marks/class-browser'))data={students:[{stud_id:'1',section:'A',result:'Pass',subjects:[{name:'Maths',mark:40,max:50,status:'Pass'},{name:'English',mark:40,max:50,status:'Pass'}]}]};
   else if(u.pathname.endsWith('/mega-communication/preview/exam-results'))data={rows:[{Stud_ID:'1',parent_contacts:[{recipient_name:'Fixture Parent',parent_username:'parent_1',mobile_number:'0000000000'}]}]};
   else if(u.pathname.endsWith('/mega-communication/queue'))data={created_count:1,queue_ids:[100]};
   else if(u.pathname.endsWith('/workflow/board'))data={tasks};
   else if(u.pathname.includes('/workflow/tasks')){const p=req.postDataJSON();if(req.method()==='POST')tasks.push({id:1,TaskTitle:p.task_title,OwnerName:p.owner_name,DueDate:p.due_date,Priority:p.priority,Status:p.status,Source:p.source,Notes:p.notes,TaskType:p.task_type,performance_plan:p.performance_plan});else tasks[0].Status=p.status;data={task_id:1,status:'success'};}
   await route.fulfill({json:data});
  });
  await page.goto(process.env.STUDENT_PERFORMANCE_URL||'http://127.0.0.1:5241/StudentPerformance.html');
  await page.selectOption('#sp-course','X');await page.selectOption('#sp-section','A');
  await page.locator('#sp-student-grid .ag-row').first().click();
  await page.locator('#sp-exam input').first().check();await page.locator('.btn-analyze').click();
  await page.waitForSelector('[data-tab="6"]');assert.match(await page.locator('#sp-workspace').innerText(),/65.0%/);
  assert.equal(await page.locator('#sp-selection').getAttribute('open'),null);
  await page.click('[data-tab="5"]');assert.match(await page.locator('#sp-workspace').innerText(),/Insufficient comparable/);
  await page.locator('#sp-selection').evaluate(e=>e.open=true);await page.locator('#sp-exam input').nth(1).check();await page.locator('.btn-analyze').click();await page.waitForFunction(()=>document.querySelector('#sp-context').textContent.includes('2 selected'));
  await page.locator('#sp-selection').evaluate(e=>e.open=true);await page.getByRole('button',{name:'Select All',exact:true}).click();await page.locator('.btn-analyze').click();await page.waitForFunction(()=>document.querySelector('#sp-context').textContent.includes('5 selected'));
  for(let i=0;i<7;i++){await page.click(`[data-tab="${i}"]`);assert.ok((await page.locator('#sp-workspace').innerText()).length>100);}
  await page.waitForTimeout(100);await page.locator('#sp-task-form [name=title]').fill('Maths revision');await page.locator('#sp-task-form [name=owner]').fill('Teacher');await page.locator('[name=due]').fill('2026-11-20');await page.locator('#sp-task-form [name=notes]').fill('Target 90%; review after next assessment');await page.getByRole('button',{name:'Create intervention',exact:true}).click();await page.waitForSelector('[data-task-index]');await page.selectOption('[data-task-index]','Done');await page.waitForFunction(()=>document.querySelector('[data-task-index]')?.value==='Done'&&!document.querySelector('[data-task-index]').disabled);assert.equal(tasks[0].Status,'Done');
  const sendsBefore=calls.filter(c=>c.includes('/mega-communication/queue')).length;await page.click('#sp-parent-preview');await page.waitForSelector('#sp-parent-dialog[open]');await page.locator('#sp-parent-dialog [data-close]').click();assert.equal(calls.filter(c=>c.includes('/mega-communication/queue')).length,sendsBefore);await page.click('#sp-parent-preview');await page.locator('#sp-parent-dialog [name=confirmed]').check();await page.locator('#sp-parent-dialog [type=submit]').click();await page.waitForSelector('#sp-parent-dialog',{state:'detached'});assert.equal(calls.filter(c=>c.includes('/mega-communication/queue')).length,sendsBefore+1);
  await page.click('[data-tab="1"]');assert.match(await page.locator('#sp-workspace').innerText(),/Maths/);
  // Verify the existing PDF assembler receives selected-exam marks, without writing a large PDF in CI.
  await page.evaluate(()=>{window.pdfCaptured='';window.html2pdf=()=>({set(){return this},from(el){window.pdfCaptured=el.innerText;return this},save(){return Promise.resolve()}})});
  await page.evaluate(()=>window.performanceEngine.exportDetailedPdf());assert.match(await page.evaluate(()=>window.pdfCaptured),/FA-I/);assert.match(await page.evaluate(()=>window.pdfCaptured),/SA-II/);
  await page.evaluate(()=>{window.html2pdf=()=>{throw new Error('Fixture PDF failure')};});await page.evaluate(()=>performanceEngine.exportDetailedPdf());assert.match(await page.locator('#toast').innerText(),/Fixture PDF failure/);
  const download=page.waitForEvent('download');await page.click('#sp-csv');assert.match((await download).suggestedFilename(),/\.csv$/);
  await page.locator('#sp-selection').evaluate(e=>e.open=true);await page.getByRole('button',{name:'Remove FA-II',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#sp-context').textContent.includes('4 selected'));
  await page.click('[data-tab="0"]');mkdirSync('artifacts',{recursive:true});await page.evaluate(()=>{scrollTo(0,0);document.getElementById('toast').style.transform='translateX(200%)'});await page.waitForTimeout(600);await page.screenshot({path:'artifacts/student-performance-desktop.png',fullPage:true});
  for(const width of [768,390]){await page.setViewportSize({width,height:900});await page.screenshot({path:`artifacts/student-performance-${width}.png`,fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`overflow ${width}`);}
  await page.setViewportSize({width:1536,height:1000});
  await page.evaluate(()=>document.body.classList.add('theme-light'));await page.click('[data-tab="2"]');await page.selectOption('#sp-subject','English');assert.match(await page.locator('#sp-workspace').innerText(),/English/);
  await page.evaluate(()=>document.body.classList.remove('theme-light'));await page.evaluate(()=>document.body.classList.add('dark-theme'));await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(600);await page.screenshot({path:'artifacts/student-performance-dark.png',fullPage:true});
  await page.click('#sp-next');assert.equal(await page.locator('#analytics-content').isVisible(),false);assert.match(await page.locator('#sp-profile-name').innerText(),/Second Student/);
  await page.locator('#sp-selection').evaluate(e=>e.open=true);await page.getByRole('button',{name:'Clear',exact:true}).click();await page.locator('.btn-analyze').click();assert.equal(await page.locator('#analytics-content').isVisible(),false);
  await page.selectOption('#sp-year','2025-26');await page.waitForTimeout(150);assert.ok(calls.some(c=>c.includes('/exams/list')&&c.includes('2025-26')));
  assert.equal(calls.some(c=>c.includes('student-all-exams')),false,'no duplicated unselected-history calls');
  assert.deepEqual(errors,[]);console.log('PASS: 1/2/5 exams, select all/remove/clear, seven tabs, student/year changes, shared task create/update, CSV, PDF assembler, mobile/tablet, themes, no browser errors (fixture API).');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
