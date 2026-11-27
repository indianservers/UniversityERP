// API calls are intercepted with synthetic fixtures; never writes school data.
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage();let published,feedback;
 await page.addInitScript(()=>localStorage.setItem('erp_offline_sync_enabled','false'));
 await page.route('**/api/**', async route=>{
  const r=route.request(),path=new URL(r.url()).pathname;
  let data={status:'success',data:{}};
  if(path.includes('/auth/')) data={status:'success',role:'admin',username:'qa-admin'};
  if(path==='/api/school/info') data={status:'success',data:{school_name:'SYNTHETIC QA'}};
  if(path==='/api/assignment-tracker/meta')data={role:'faculty',academic_year:'2026-2027',courses:['III'],sections:['A'],sections_by_course:{III:['A']},assignment_statuses:['assigned'],student_statuses:['assigned','submitted','reviewed'],scopes:[]};
  if(path==='/api/assignment-tracker/students')data={students:[]};
  if(path==='/api/assignment-tracker/classwise')data={assignments:[]};
  if(path==='/api/assignment-tracker/studentwise')data={rows:[]};
  if(path==='/api/assignment-tracker'&&r.method()==='POST'){published=r.postDataJSON();data={status:'success',task_count:1,student_count:10,assignment_id:1};}
  await route.fulfill({json:data});
 });
 await page.goto((process.env.BESTSCHOOL_QA_BASE_URL || 'http://127.0.0.1:5173') + '/AssignmentTracker.html');
 await page.waitForFunction(()=>document.querySelector('#assignment-course').options.length>1);
 await page.selectOption('#assignment-course','III');
 await page.selectOption('#assignment-section','A');
 await page.fill('#assignment-subject','Mathematics');
 await page.selectOption('#assignment-work-type','teaching_plan');
 await page.fill('#assignment-teaching-plan','Introduce fractions with paper folding.');
 await page.fill('#assignment-student-notes','Bring coloured paper tomorrow.');
 await page.click('#create-assignment-btn');
 await page.waitForFunction(()=>document.querySelector('#assignment-teaching-plan').value==='');
 assert.equal(published.teaching_plan,'Introduce fractions with paper folding.');
 assert.equal(published.homework_text,'');
 assert.equal(published.student_notes,'Bring coloured paper tomorrow.');
 const parent=await browser.newPage();
 await parent.addInitScript(()=>localStorage.setItem('erp_offline_sync_enabled','false'));
 await parent.route('**/api/**',async route=>{
  const r=route.request(),path=new URL(r.url()).pathname;
  let data={status:'success',data:{},students:[]};
  if(path.includes('/auth/'))data={status:'success',role:'parent',username:'qa-parent'};
  if(path.endsWith('/feedback')){feedback=r.postDataJSON();data={status:'success'};}
  await route.fulfill({json:data});
 });
 await parent.goto((process.env.BESTSCHOOL_QA_BASE_URL || 'http://127.0.0.1:5173') + '/parent/ParentDashboard.html');
 await parent.waitForFunction(()=>!!window.parentManager);
 await parent.evaluate(()=>{
  const root=document.querySelector('#assignmentList');
  root.innerHTML=window.parentManager.renderHomeworkCard({id:7,status:'reviewed',teaching_plan:'Introduce fractions with paper folding.',student_notes:'Bring coloured paper tomorrow.',assignment_date:'2026-11-14'});
  document.querySelectorAll('.panel').forEach(p=>{p.hidden=false;p.style.display='block'});
 });
 assert.match(await parent.locator('#assignmentList').textContent(),/Introduce fractions/);
 await parent.locator('#parent-note-7').fill('Please share another example.');
 await parent.locator('#assignmentList button').filter({hasText:'Save feedback'}).click();
 await parent.waitForFunction(()=>!window.parentManager.homeworkPending?.has(7));
 assert.deepEqual(feedback,{notes:'Please share another example.'});
 console.log('PASS: teacher publishes standalone day plan and notes; parent sees plan and saves feedback on reviewed work');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});

