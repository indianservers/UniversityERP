// Full HTTP/browser/MySQL test. Uses only the existing, explicitly marked local QA tenant.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root,'artifacts/ten-school-qa/manifest.json'),'utf8'));
const tenant = manifest.schools[0].tenant;
assert.equal(tenant.settings.test_only,true);
assert.ok(tenant.database_name.startsWith('qa_'+manifest.run+'_'));
const base = 'http://school01.localhost:5180';
const tag = 'PM'+Date.now();
const report = {started:new Date().toISOString(),transport:'Real browser → production frontend → HTTP API → QA MySQL; no API mocks or auth overrides',tenant:tenant.tenant_id,run:tag,checks:[],errors:[]};
const out = path.join(root,'artifacts/student-support-live-e2e');
fs.mkdirSync(out,{recursive:true});
function passed(name) {report.checks.push({name,passed:true}); console.log('PASS:',name);}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--host-resolver-rules=MAP *.localhost 127.0.0.1']});
 const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata'});
 const page=await context.newPage();
 context.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));
 page.on('pageerror',e=>report.errors.push(e.message));
 const serverErrors=[];
 context.on('response',r=>{if(r.url().includes('/api/')&&r.status()>=500)serverErrors.push({path:new URL(r.url()).pathname,status:r.status()});});
 let recordId, feedbackId, student;
 async function api(method,route,data,expected=200) {
  const result=await page.evaluate(async({route,method,data})=>{
    const response=await fetch(route,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
    const text=await response.text();let body;try{body=JSON.parse(text);}catch{body={text};}
    return {status:response.status,body};
  },{route,method,data});
  const body=result.body;
  assert.equal(result.status,expected,`${method} ${route}: ${JSON.stringify(body).slice(0,600)}`);
  return body;
 }
 async function save(method) {
  const response=page.waitForResponse(r=>r.url().includes('/api/student-support/records')&&r.request().method()===method);
  await page.locator('#support-save').click();
  const res=await response; const body=await res.json();
  assert.equal(res.status(),200,JSON.stringify(body));
  await page.waitForFunction(()=>document.getElementById('support-message').textContent.includes('Saved')&&!document.getElementById('support-save').disabled);
  return body;
 }
 async function openRecord(id) {
  await page.locator(`[data-edit="${id}"]`).click();
  await page.waitForFunction(()=>document.getElementById('support-editor-title').textContent.includes('Update record'));
 }
 async function applyScope(scope) {
  await page.locator('#support-filters [name="scope"]').selectOption(scope);
  const response=page.waitForResponse(r=>r.url().includes('/api/student-support/records?')&&r.request().method()==='GET');
  await page.locator('#support-filters button').click(); await response;
 }
 async function lifecycle(action,id) {
  const response=page.waitForResponse(r=>r.url().includes(`/api/student-support/records/${id}`)&&r.request().method()===(action==='delete'?'DELETE':'POST'));
  if(action==='delete') page.once('dialog',d=>d.accept());
  await page.locator(`[data-${action}="${id}"]`).click();
  const res=await response;const data=await res.json();assert.equal(res.status(),200,JSON.stringify(data));
  await page.waitForFunction(()=>document.getElementById('support-message').textContent.includes('Record'));
  return data;
 }
 async function profileContains(id,expected) {
  const data=await api('GET',`/api/studentDetailedView/profile/${student}?academic_year=2026-27`);
  assert.equal(data.data.parent_engagement.support_records.some(r=>r.id===id),expected);
 }
 try {
  await page.goto(base+'/Login.html');
  await page.locator('#username').fill('qa_admin');
  await page.locator('#school_code').fill(tenant.school_code);
  await page.locator('#password').fill(manifest.password);
  const login=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');
  await page.locator('#btnLogin').click();assert.equal((await login).status(),200);
  await page.waitForURL('**/index.html');
  assert.equal((await api('GET','/api/auth/verify')).role,'admin');passed('Real admin login and session cookie');
  assert.equal((await api('GET','/api/admin/setup-readiness')).data.ready,true);
  const meta=(await api('GET','/api/wellbeing/grievances/filters')).data;
  const course=meta.courses.find(c=>(meta.sections[c]||[]).length),section=meta.sections[course][0];
  assert.ok(course&&section,'QA school requires a configured class and section');
  const schema=(await (await fetch('http://127.0.0.1:8000/openapi.json')).json()).components.schemas.StudentPayload;
  const payload=Object.fromEntries(schema.required.map(k=>[k,['integer','number'].includes(schema.properties[k].type)?0:schema.properties[k].type==='array'?[]:'']));
  student=tag+'A';
  Object.assign(payload,{StudId:student,StudAdmno:'ADM-'+tag,StudName:'Parent Meeting QA విద్యార్థి',StudCourse:course,StudSection:section,StudSex:'Male',Studdobst:'2014-06-01',Studdojst:'2026-06-01',Studrating:3,StudSeatType:'Regular',Batch:'2026-27',AcademicDetails:[]});
  assert.equal((await api('POST','/api/addStudent/save',payload)).success,true);
  const other=tag+'B';
  assert.equal((await api('POST','/api/addStudent/save',{...payload,StudId:other,StudAdmno:'ADM-'+tag+'B',StudName:'Second QA student'})).success,true);
  const grievance=await api('POST','/api/wellbeing/grievances/tickets',{stud_id:student,title:tag+' Academic concern',description:'Synthetic QA concern',category:'academic',assigned_to:'qa_admin'});
  passed('Student and linked grievance created through real APIs');
  await page.goto(`${base}/StudentSupport.html?stud_id=${student}&grievance_id=${grievance.ticket_id}`);
  await page.locator('#support-editor [name="grievance_id"]').selectOption(String(grievance.ticket_id));
  const f=name=>page.locator(`#support-editor [name="${name}"]`);
  await f('title').fill(tag+' Review <script>'); await f('teacher').fill(tag+' Teacher');
  await f('meeting_date').fill('2026-11-10');await f('start_time').fill('10:15');await f('duration_minutes').fill('30');
  await f('priority').selectOption('high');await f('parent_response').selectOption('confirmed');await f('attendance').selectOption('present');
  await f('acknowledged_by').fill('QA Parent');await f('acknowledged_on').fill('2026-11-06');await f('parent_rating').selectOption('5');
  await f('parent_summary').fill('Parent and teacher agreed a reading practice plan.');await f('internal_notes').fill('PRIVATE QA STAFF NOTE');
  await f('student_feedback').fill('Please help me practise reading.');await page.locator('#support-template').selectOption('academic');
  await page.locator('#support-add-contact').click();await page.locator('[data-contact="notes"]').fill('QA parent confirmed appointment');
  await page.locator('#support-add-action').click();await page.locator('[data-field="owner_role"]').selectOption('parent');await page.locator('[data-field="text"]').fill('Read for 15 minutes daily');
  await page.locator('[data-field="owner"]').fill('QA Parent');await page.locator('[data-field="due_date"]').fill('2026-11-05');
  const created=await save('POST');recordId=created.record_id;
  let record=(await api('GET',`/api/student-support/records/${recordId}`)).record;
  assert.equal(record.stud_id,student);assert.equal(record.grievance_id,grievance.ticket_id);assert.equal(record.contacts.length,1);assert.equal(record.parent_rating,5);assert.equal(record.actions[0].owner_role,'parent');
  assert.equal(await page.locator('#support-records script').count(),0);passed('CREATE meeting in browser and READ persisted fields from MySQL');
  await page.reload();await page.locator(`[data-edit="${recordId}"]`).waitFor();passed('Meeting survives full browser reload');
  let conflict={...record,stud_id:other,grievance_id:null,start_time:'10:20'};
  await api('POST','/api/student-support/records',conflict,409);
  await api('POST','/api/student-support/records',{...record,stud_id:other},400);passed('Overlapping slots and cross-student grievance links rejected');
  const initialVersion=record.version;
  await openRecord(recordId);await f('title').fill(tag+' Updated review');
  await page.locator('[data-contact="notes"]').fill('Updated QA contact log');await page.locator('[data-field="status"]').selectOption('completed');
  await page.locator('#support-save').click();await page.waitForFunction(()=>document.getElementById('support-message').textContent.includes('Add an outcome'));
  await page.locator('[data-field="outcome"]').fill('Reading exercise reviewed successfully');
  await save('PUT');
  record=(await api('GET',`/api/student-support/records/${recordId}`)).record;
  assert.equal(record.title,tag+' Updated review');assert.equal(record.contacts[0].notes,'Updated QA contact log');assert.equal(record.actions[0].outcome,'Reading exercise reviewed successfully');
  await api('PUT',`/api/student-support/records/${recordId}`,{...record,version:initialVersion},409);
  passed('UPDATE meeting, contact, and follow-up; incomplete outcomes and stale writes rejected');
  await openRecord(recordId);await page.locator('.support-contact button').click();await save('PUT');
  assert.deepEqual((await api('GET',`/api/student-support/records/${recordId}`)).record.contacts,[]);passed('DELETE nested contact attempt persists');
  feedbackId=(await api('POST','/api/student-support/records',{stud_id:student,teacher:tag+' Teacher',kind:'feedback',title:tag+' Individual feedback',meeting_date:'2026-11-06',student_feedback:'Individual QA feedback',grievance_id:grievance.ticket_id})).record_id;
  const found=await api('GET',`/api/student-support/records?stud_id=${student}&q=${tag}&priority=high&status=scheduled&date_from=2026-11-10&date_to=2026-11-10`);
  assert.equal(found.records.length,1);passed('Individual feedback and combined search/date/priority/status filters');
  await page.locator(`[data-summary="${recordId}"]`).click();
  assert.doesNotMatch(await page.locator('#support-summary-body').textContent(),/PRIVATE QA STAFF NOTE/);
  await page.emulateMedia({media:'print'});assert.equal(await page.locator('main').evaluate(e=>getComputedStyle(e).display),'none');await page.emulateMedia({media:'screen'});
  await page.locator('#support-summary form button').click();
  const downloaded=page.waitForEvent('download');await page.locator(`[data-calendar="${recordId}"]`).click();
  const calendar=fs.readFileSync(await(await downloaded).path(),'utf8');assert.match(calendar,/DTSTART:20261110T101500/);assert.doesNotMatch(calendar,/PRIVATE QA STAFF NOTE/);passed('Parent print summary and calendar exclude staff notes');
  const profile=await context.newPage();
  async function openProfile() {
   await profile.goto(`${base}/StudentDetailedView.html?stud_id=${student}`);
   await profile.waitForFunction(()=>document.getElementById('snap-name')?.textContent.includes('Parent Meeting QA'));
  }
  await openProfile();await profile.waitForFunction(t=>document.getElementById('parent-support-notes').textContent.includes(t),tag+' Updated review');
  assert.match(await profile.locator('#parent-support-notes').textContent(),/Individual QA feedback|Reading exercise reviewed successfully/);
  assert.match(await profile.locator('#student-support-link').getAttribute('href'),new RegExp(student));
  await profile.screenshot({path:path.join(out,'student-360.png'),fullPage:true});passed('Student 360 renders meeting notes, feedback, outcomes and linked workspace');
  await lifecycle('archive',recordId);await profileContains(recordId,true);
  await applyScope('archived');await page.locator(`[data-restore="${recordId}"]`).waitFor();
  await openProfile();await profile.waitForFunction(()=>document.getElementById('parent-support-notes').textContent.includes('Archived'));passed('ARCHIVE hides active listing and preserves Student 360 history');
  await lifecycle('restore',recordId);await applyScope('active');await page.locator(`[data-delete="${recordId}"]`).waitFor();
  await lifecycle('delete',recordId);await profileContains(recordId,false);
  await openProfile();await profile.waitForFunction(()=>document.getElementById('parent-support-notes').textContent.includes('Individual QA feedback'));
  assert.doesNotMatch(await profile.locator('#parent-support-notes').textContent(),new RegExp(tag+' Updated review'));passed('DELETE moves meeting to trash and removes it from Student 360');
  await applyScope('deleted');await page.locator(`[data-restore="${recordId}"]`).waitFor();await lifecycle('restore',recordId);await profileContains(recordId,true);
  await applyScope('active');await page.locator(`[data-edit="${recordId}"]`).waitFor();
  const history=(await api('GET',`/api/student-support/records/${recordId}/history`)).history;
  for(const action of ['created','updated','archived','deleted','restored'])assert.ok(history.some(h=>h.action===action));passed('RESTORE recovers meeting and preserves complete audit trail');
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:path.join(out,'meeting-mobile.png'),fullPage:true});passed('Mobile layout has no horizontal overflow');
  const anonymous=await browser.newContext();assert.equal((await anonymous.request.get('http://127.0.0.1:5180/api/student-support/records',{headers:{Host:'school01.localhost'}})).status(),401);await anonymous.close();
  assert.deepEqual(serverErrors,[]);assert.deepEqual(report.errors,[]);passed('Unauthenticated access denied; no browser exceptions or API server errors');
  report.fixture={student,otherStudent:other,recordId,feedbackId,grievanceId:grievance.ticket_id};report.passed=true;
 } catch(e){report.passed=false;report.failure=String(e.stack).replace(/erp_token=[^\s]+/g,'erp_token=[redacted]');await page.screenshot({path:path.join(out,'failure.png'),fullPage:true}).catch(()=>{});throw e;}
 finally{report.finished=new Date().toISOString();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
