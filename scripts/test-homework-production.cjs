// Actual bestschool.app logins and APIs. No auth overrides or mocked responses.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'output/homework-live-e2e');
const fixture=JSON.parse(fs.readFileSync(path.join(out,'fixture.json'),'utf8'));
const password=process.env.HOMEWORK_E2E_PASSWORD;assert.ok(password);
const base='https://bestschool.app',report={run:fixture.run,base,started:new Date().toISOString(),method:'Real teacher and parent browser logins; live production APIs and database',checks:[],errors:[],serverErrors:[],assignments:[]};
const ok=name=>{report.checks.push({name,passed:true});console.log('PASS:',name)};
const save=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
(async()=>{
 const browser=await chromium.launch({headless:true});let teacher,parent;
 const pages=[];
 const newPage=async()=>{
  const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata'});
  const p=await context.newPage();pages.push(p);p.setDefaultTimeout(25000);
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',async r=>{if(r.url().includes('/api/')&&r.status()>=500){const item={path:new URL(r.url()).pathname,status:r.status()};report.serverErrors.push(item);try{item.detail=(await r.json()).detail;}catch{}}});
  // Guard against accidental classwide publishing; all requests still reach production.
  await p.route('**/api/assignment-tracker',async route=>{
   const request=route.request();
   if(request.method()==='POST'){
    const data=request.postDataJSON();
    assert.ok(data.title.startsWith(fixture.run));
    assert.deepEqual(data.student_ids,[fixture.student]);
    assert.equal((data.targets||[]).length,0);
   }
   await route.continue();
  });return p;
 };
 const api=async(p,method,url,data,expected=200)=>{
  const r=await p.request.fetch(base+'/api'+url,{method,data});
  const body=await r.json();assert.equal(r.status(),expected,`${method} ${url}: ${JSON.stringify(body).slice(0,400)}`);return body;
 };
 const action=async(p,method,url,click)=>{
  const [r]=await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname==='/api'+url&&r.request().method()===method),click()]);const body=await r.json();
  assert.equal(r.status(),200,JSON.stringify(body));return body;
 };
 const login=async(p,username,isParent=false)=>{
  await p.goto(base+(isParent?'/parent/ParentLogin.html?school_code=BESTSCHOOL':'/Login.html'));
  if(!isParent)await p.locator('#school_code').fill(fixture.school_code);
  await p.locator(isParent?'#p_username':'#username').fill(username);
  await p.locator(isParent?'#p_password':'#password').fill(password);
  const waiting=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login'&&r.request().method()==='POST');
  await p.locator(isParent?'#p_login_btn':'#btnLogin').click();
  const response=await waiting;assert.equal(response.status(),200,await response.text());
  await p.waitForURL(isParent?'**/parent/ParentDashboard.html':'**/index.html');
 };
 const teacherRefresh=async()=>{
  await teacher.locator('[data-tab=homework]').click();
  const body=await action(teacher,'GET','/assignment-tracker/studentwise',()=>teacher.locator('#refresh-all-btn').click());
  await teacher.waitForFunction(rows=>window.assignmentTracker.state.studentwise.length===rows.length && rows.every(r=>window.assignmentTracker.state.studentwise.some(s=>s.id===r.id&&s.parent_notes===r.parent_notes&&s.teacher_feedback===r.teacher_feedback&&s.status===r.status)),body.trackers);
  await teacher.locator('[data-tab=submissions]').click();
 };
 const parentRefresh=async()=>{
  await action(parent,'GET',`/assignment-tracker/parent/student/${fixture.student}`,()=>parent.locator('#refreshCurrentPanel').click());
  await parent.waitForFunction(()=>!document.querySelector('#panelAssignments').classList.contains('is-loading'));
 };
 try{
  teacher=await newPage();await login(teacher,fixture.teacher);
  const staff=await api(teacher,'GET','/auth/verify');assert.equal(staff.role,'faculty');
  await teacher.goto(base+'/AssignmentTracker.html');
  await teacher.waitForFunction(()=>document.querySelector('#assignment-course').options.length>1 && !document.querySelector('[data-tab=homework]').disabled);
  assert.equal(await teacher.locator('#teacher-permissions').isVisible(),false);
  ok('Class teacher signs in with a real faculty login and scoped Homework access');
  const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(d);
  const today=day(new Date()),yesterday=day(new Date(Date.now()-86400000)),due=day(new Date(Date.now()+3*86400000));
  const contents=[
   {date:yesterday,label:'Previous day',homework:'Count objects from 1 to 10.',plan:'Review counting with classroom objects.',note:'Yesterday: practise counting with a guardian.',classwork:'Count ten coloured blocks.'},
   {date:today,label:'Today',homework:'Draw five groups of two objects.',plan:'Understand grouping through drawing and discussion.',note:'Today: discuss equal groups together for five minutes.',classwork:'Draw and compare groups on the board.'}
  ];
  for(const content of contents){
   if(await teacher.locator('#assignment-course').inputValue()!==fixture.course) await action(teacher,'GET','/assignment-tracker/students',()=>teacher.locator('#assignment-course').selectOption(fixture.course));
   if(await teacher.locator('#assignment-section').inputValue()!==fixture.section) await action(teacher,'GET','/assignment-tracker/students',()=>teacher.locator('#assignment-section').selectOption(fixture.section));
   await teacher.waitForFunction(id=>[...document.querySelector('#assignment-students').options].some(o=>o.value===id),fixture.student);
   await teacher.locator('#assignment-students').selectOption([fixture.student]);
   await teacher.locator('#assignment-subject').fill(fixture.subject);
   await teacher.locator('#assignment-title').fill(fixture.run+' '+content.label+' homework');
   await teacher.locator('#assignment-date').fill(content.date);
   await teacher.locator('#assignment-due-date').fill(due);
   await teacher.locator('#assignment-homework').fill(content.homework);
   await teacher.locator('#assignment-classwork').fill(content.classwork);
   await teacher.locator('#assignment-teaching-plan').fill(content.plan);
   await teacher.locator('#assignment-student-notes').fill(content.note);
   await teacher.locator('#assignment-description').fill('PRIVATE STAFF ONLY '+fixture.run);
   await teacher.locator('#assignment-students').selectOption([fixture.student]);
   const created=await action(teacher,'POST','/assignment-tracker',()=>teacher.locator('#create-assignment-btn').click());
   assert.equal(created.student_count,1);assert.equal(created.task_count,1);
   report.assignments.push({...content,id:created.assignment_id});save();
   await teacher.waitForFunction(()=>!document.querySelector('#create-assignment-btn').disabled);
  }
  ok('Teacher publishes homework, classwork, teaching plans and shared notes for two dates, targeted only to the test student');
  await teacher.locator('[data-tab="planner"]').click();
  for(const item of report.assignments){const row=teacher.locator('#classwise-table tbody tr').filter({hasText:item.homework});assert.match(await row.textContent(),new RegExp(item.date));assert.ok((await row.textContent()).includes(item.plan));assert.ok((await row.textContent()).includes(item.note));}
  await teacher.screenshot({path:path.join(out,'teacher-daywise-planner.png'),fullPage:true});
  ok('Teacher Planner shows both days with their matching notes and teaching plans');
  const current=report.assignments[1];
  const teacherRows=(await api(teacher,'GET',`/assignment-tracker/studentwise?assignment_id=${current.id}`)).trackers;
  assert.equal(teacherRows.length,1);const tracker=teacherRows[0];assert.equal(tracker.stud_id,fixture.student);report.tracker_id=tracker.id;
  parent=await newPage();await login(parent,fixture.parent,true);
  assert.equal((await api(parent,'GET','/auth/parent/verify')).role,'parent');
  await parent.locator(`[data-student-id="${fixture.student}"]`).waitFor();
  await parent.locator('[data-tab-id="panelAssignments"]').click();
  await parent.locator(`#parent-note-${tracker.id}`).waitFor();
  for(const item of report.assignments){
   const group=parent.locator('.homework-day').filter({has:parent.locator('.homework-day-head',{hasText:item.date})});
   const text=await group.textContent();assert.ok(text.includes(item.homework));assert.ok(text.includes(item.plan));assert.ok(text.includes(item.note));assert.ok(text.includes(item.classwork));
  }
  const parentRows=(await api(parent,'GET',`/assignment-tracker/parent/student/${fixture.student}`)).assignments;
  assert.equal(parentRows.length,2);assert.ok(parentRows.every(row=>!('description' in row)));
  assert.ok(!(await parent.locator('#assignmentList').textContent()).includes('PRIVATE STAFF ONLY'));
  ok('Parent signs in separately and sees the correct two daywise homework groups, shared notes and teaching plans; staff-only notes stay private');
  const card=()=>parent.locator('.homework-card').filter({has:parent.locator(`#parent-note-${tracker.id}`)});
  await parent.locator(`#parent-note-${tracker.id}`).fill('Parent question: should we draw circles or squares?');
  await action(parent,'PUT',`/assignment-tracker/parent/tracker/${tracker.id}/feedback`,()=>card().getByRole('button',{name:'Save feedback',exact:true}).click());
  let persisted=(await api(parent,'GET',`/assignment-tracker/parent/student/${fixture.student}`)).assignments.find(r=>r.id===tracker.id);
  assert.equal(persisted.parent_notes,'Parent question: should we draw circles or squares?');assert.equal(persisted.status,'assigned');
  ok('Parent saves feedback through the live screen without changing homework status');
  await teacherRefresh();await teacher.locator('[data-tab="submissions"]').click();
  await teacher.locator(`#remarks-${tracker.id}`).waitFor();
  let teacherRow=()=>teacher.locator('#studentwise-table tbody tr').filter({has:teacher.locator(`#remarks-${tracker.id}`)});
  assert.ok((await teacherRow().textContent()).includes('Parent question: should we draw circles or squares?'));
  await teacher.locator(`#remarks-${tracker.id}`).fill('Teacher reply: either shape is fine; keep two objects in each group.');
  await action(teacher,'PUT',`/assignment-tracker/student-status/${tracker.id}`,()=>teacher.locator(`[data-save-tracker="${tracker.id}"]`).click());
  await parentRefresh();assert.ok((await card().textContent()).includes('Teacher reply: either shape is fine; keep two objects in each group.'));
  ok('Teacher reads parent feedback, replies from Submissions, and the parent sees the persisted reply');
  await action(parent,'PUT',`/assignment-tracker/parent/tracker/${tracker.id}/seen`,()=>card().locator('button[onclick*=markHomeworkSeen]').click());
  await parent.waitForFunction(id=>!window.parentManager.homeworkPending?.has(id),tracker.id);
  await parent.locator(`#parent-note-${tracker.id}`).fill('Completed the drawing together.');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB6sAAAAASUVORK5CYII=','base64');
  await parent.locator(`#homework-file-${tracker.id}`).setInputFiles({name:'qa-homework-answer.png',mimeType:'image/png',buffer:png});
  await action(parent,'PUT',`/assignment-tracker/parent/tracker/${tracker.id}/submission`,()=>card().getByRole('button',{name:'Upload Submission',exact:true}).click());
  await parent.waitForFunction(id=>!window.parentManager.homeworkPending?.has(id),tracker.id);
  persisted=(await api(parent,'GET',`/assignment-tracker/parent/student/${fixture.student}`)).assignments.find(r=>r.id===tracker.id);
  assert.equal(persisted.status,'submitted');assert.ok(persisted.parent_seen_at);assert.equal(persisted.submission_attachments[0].size,png.length);
  const download=await parent.request.get(base+persisted.submission_attachments[0].download_url);assert.equal(download.status(),200);assert.deepEqual(await download.body(),png);
  ok('Parent acknowledges homework and submits a file and note; authenticated download returns the exact uploaded file');
  await teacherRefresh();
  assert.ok((await teacherRow().textContent()).includes('Completed the drawing together.'));
  await teacher.locator(`#status-${tracker.id}`).selectOption('reviewed');
  await teacher.locator(`#remarks-${tracker.id}`).fill('Reviewed: excellent grouping. Please continue tomorrow.');
  await action(teacher,'PUT',`/assignment-tracker/student-status/${tracker.id}`,()=>teacher.locator(`[data-save-tracker="${tracker.id}"]`).click());
  await parentRefresh();assert.ok((await card().textContent()).includes('Reviewed: excellent grouping. Please continue tomorrow.'));
  assert.ok(await card().locator('button[onclick*=markHomeworkCompleted][onclick*=submitted]').isDisabled());
  ok('Teacher reviews the submission; parent sees the reviewed status and feedback, with resubmission locked');
  await parent.locator(`#parent-note-${tracker.id}`).fill('Thank you, we will practise tomorrow.');
  await action(parent,'PUT',`/assignment-tracker/parent/tracker/${tracker.id}/feedback`,()=>card().getByRole('button',{name:'Save feedback',exact:true}).click());
  await teacherRefresh();assert.ok((await teacherRow().textContent()).includes('Thank you, we will practise tomorrow.'));
  persisted=(await api(teacher,'GET',`/assignment-tracker/studentwise?assignment_id=${current.id}`)).trackers[0];
  assert.equal(persisted.status,'reviewed');assert.equal(persisted.teacher_feedback,'Reviewed: excellent grouping. Please continue tomorrow.');assert.equal(persisted.submission_history.length,1);
  ok('Two-way feedback remains available after review while preserving teacher feedback, review status and submission history');
  await teacher.screenshot({path:path.join(out,'teacher-parent-feedback.png'),fullPage:true});
  await parent.reload();await parent.locator('[data-tab-id="panelAssignments"]').click();await parent.locator(`#parent-note-${tracker.id}`).waitFor();
  assert.equal(await parent.locator(`#parent-note-${tracker.id}`).inputValue(),'Thank you, we will practise tomorrow.');
  assert.ok((await card().textContent()).includes('Reviewed: excellent grouping. Please continue tomorrow.'));
  await parent.screenshot({path:path.join(out,'parent-daywise-feedback.png'),fullPage:true});
  await parent.setViewportSize({width:390,height:844});await parent.screenshot({path:path.join(out,'parent-mobile.png'),fullPage:true});
  ok('Daywise homework, parent feedback and teacher reply survive a full page reload; desktop and mobile screenshots captured');
  await api(parent,'GET',`/assignment-tracker/parent/student/${fixture.unrelated_student}`,undefined,403);
  await api(parent,'GET','/assignment-tracker/classwise',undefined,401);
  await api(teacher,'POST','/assignment-tracker',{course:fixture.course,section:fixture.section,subject_name:'Unauthorized QA subject',assignment_date:today,due_date:due,title:fixture.run+' rejected unauthorized subject',homework_text:'Must be rejected',student_ids:[fixture.student]},403);
  ok('Access controls reject another child, parent access to staff APIs, and homework outside the teacher subject scope');
  assert.deepEqual(report.errors,[],'Browser JavaScript errors');assert.deepEqual(report.serverErrors.filter(r=>r.path.includes('/assignment-tracker')) ,[],'Homework API server errors');
  ok('No browser JavaScript errors or homework API server errors during the complete live workflow');
  report.findings=report.serverErrors.filter(r=>!r.path.includes('/assignment-tracker'));
  for(const finding of report.findings)console.log('SEPARATE FINDING:',JSON.stringify(finding));
  report.success=true;report.finished=new Date().toISOString();save();
 }catch(error){report.success=false;report.failure=error.stack;save();for(const [i,p]of pages.entries())await p.screenshot({path:path.join(out,`failure-${i}.png`),fullPage:true}).catch(()=>{});throw error;}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
