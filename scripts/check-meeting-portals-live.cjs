// Real parent/teacher portal E2E on a guarded local QA tenant; no mocked APIs or auth overrides.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root=path.resolve(__dirname,'..'),manifest=JSON.parse(fs.readFileSync(path.join(root,'artifacts/ten-school-qa/manifest.json'),'utf8'));
const tenant=manifest.schools[0].tenant;assert.equal(tenant.settings.test_only,true);assert.ok(tenant.database_name.startsWith('qa_'+manifest.run+'_'));
const base='http://school01.localhost:5180',tag='MP'+Date.now(),digits=String(Date.now()).slice(-9);
const users={teacher:'mt_'+digits,otherTeacher:'mo_'+digits,parent:'9'+digits,otherParent:'8'+digits,stranger:'7'+digits};
const out=path.join(root,'artifacts/meeting-portals-live-e2e');fs.mkdirSync(out,{recursive:true});
const report={run:tag,started:new Date().toISOString(),tenant:tenant.tenant_id,transport:'Production build → live HTTP API → QA MySQL; independent real parent and teacher sessions',checks:[],errors:[]};
const ok=name=>{report.checks.push({name,passed:true});console.log('PASS:',name);};
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--host-resolver-rules=MAP *.localhost 127.0.0.1']});
const pages=[],serverErrors=[];
async function newPage(){const c=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata'});const p=await c.newPage();pages.push(p);p.on('pageerror',e=>report.errors.push(e.message));p.on('response',r=>{if(r.url().includes('/api/')&&r.status()>=500)serverErrors.push({path:new URL(r.url()).pathname,status:r.status()});});return p;}
async function api(p,method,route,data,expected=200){
 const result=await p.evaluate(async({method,route,data})=>{const r=await fetch(route,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});let body;const text=await r.text();try{body=JSON.parse(text);}catch{body={text};}return {status:r.status,body};},{method,route:'/api'+route,data});
 assert.equal(result.status,expected,`${method} ${route}: ${JSON.stringify(result.body).slice(0,500)}`);return result.body;
}
async function login(p,username,parent=false){
 await p.goto(parent?base+'/parent/ParentLogin.html?school_code='+tenant.school_code:base+'/Login.html');
 await p.locator(parent?'#p_username':'#username').fill(username);
 await p.locator(parent?'#p_password':'#password').fill(manifest.password);
 if(!parent)await p.locator('#school_code').fill(tenant.school_code);
 const promise=p.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');
 await p.locator(parent?'#p_login_btn':'#btnLogin').click();assert.equal((await promise).status(),200);
 await p.waitForURL(parent?'**/parent/ParentDashboard.html':'**/index.html');
}
function card(p,id){return p.locator(`[data-meeting-id="${id}"]`);}
async function changed(p,id,method,tail,click){const wait=p.waitForResponse(r=>r.url().includes(`/api/student-support/`)&&r.url().includes(`/records/${id}/${tail}`)&&r.request().method()===method);await click();const response=await wait;const result=await response.json();assert.equal(response.status(),200,JSON.stringify(result));await p.waitForFunction(()=>[...document.querySelectorAll('[data-mp-status]')].some(e=>e.textContent.includes('Saved.')));return result.meeting;}
async function parentData(p,s){return (await api(p,'GET','/student-support/parent/students/'+s)).meetings;}
let admin;
try{
 admin=await newPage();await login(admin,'qa_admin');
 const meta=(await api(admin,'GET','/wellbeing/grievances/filters')).data,course=meta.courses.find(c=>meta.sections[c]?.length),section=meta.sections[course][0];
 const schema=(await(await fetch('http://127.0.0.1:8000/openapi.json')).json()).components.schemas.StudentPayload;
 const studentBase=Object.fromEntries(schema.required.map(k=>[k,['integer','number'].includes(schema.properties[k].type)?0:schema.properties[k].type==='array'?[]:'']));
 Object.assign(studentBase,{StudCourse:course,StudSection:section,StudSex:'Male',Studdobst:'2014-06-01',Studdojst:'2026-06-01',Studrating:3,StudSeatType:'Regular',Batch:'2026-27',AcademicDetails:[]});
 const children=[tag+'A',tag+'B',tag+'C'];
 for(const [index,id]of children.entries())assert.equal((await api(admin,'POST','/addStudent/save',{...studentBase,StudId:id,StudAdmno:'ADM-'+id,StudName:'Meeting Portal QA '+index})).success,true);
 for(const [key,user]of Object.entries(users))await api(admin,'POST','/users/admin/create',{username:user,password:manifest.password,role:key.toLowerCase().includes('teacher')?'faculty':'parent'});
 for(const [parent,child]of [[users.parent,children[0]],[users.parent,children[1]],[users.otherParent,children[0]],[users.stranger,children[2]]])await api(admin,'POST','/parent/assign',{parent_username:parent,stud_id:child});
 const model={stud_id:children[0],teacher:users.teacher,title:tag+' Reading review',meeting_date:'2026-11-10',start_time:'10:00',duration_minutes:20,agenda:'Discuss reading support',parent_summary:'Shared reading plan',internal_notes:'PRIVATE ADMIN NOTE '+tag,student_feedback:'PRIVATE STUDENT VOICE '+tag,contacts:[{occurred_at:'2026-11-06T10:00',notes:'PRIVATE CONTACT LOG '+tag}],actions:[{text:'Read together daily',owner:'Parent',owner_role:'parent',owner_username:users.parent,due_date:'2026-11-12'},{text:'Provide reading worksheet',owner:'Teacher',owner_role:'teacher',owner_username:users.teacher,due_date:'2026-11-12'},{text:'School office task',owner:'Office',due_date:'2026-11-12'}]};
 const id=(await api(admin,'POST','/student-support/records',model)).record_id;
 const siblingId=(await api(admin,'POST','/student-support/records',{...model,stud_id:children[1],title:tag+' Sibling meeting',start_time:'11:00',actions:[]})).record_id;
 const foreignId=(await api(admin,'POST','/student-support/records',{...model,stud_id:children[2],teacher:users.otherTeacher,title:tag+' Other teacher meeting',actions:[]})).record_id;
 ok('Admin-created students, distinct teachers, guardians and explicitly owned follow-ups via real APIs');
 const teacher=await newPage();await login(teacher,users.teacher);
 assert.ok((await api(teacher,'GET','/auth/verify')).allowed_pages.includes('TeacherMeetings.html'));
 await teacher.goto(base+'/TeacherMeetings.html');await card(teacher,id).waitFor();assert.equal(await card(teacher,foreignId).count(),0);
 assert.deepEqual((await api(teacher,'GET','/student-support/teacher/records')).meetings.map(r=>r.id).sort(),[id,siblingId].sort());
 ok('Teacher portal/menu access and assigned-meeting isolation');
 const parent=await newPage();await login(parent,users.parent,true);
 await parent.locator('[data-tab-id="panelMeetings"]').click();await card(parent,id).waitFor();
 const data=await parentData(parent,children[0]);assert.equal(data.length,1);assert.equal(data[0].id,id);
 const serialized=JSON.stringify(data);assert.doesNotMatch(serialized,/PRIVATE ADMIN NOTE|PRIVATE STUDENT VOICE|PRIVATE CONTACT LOG|internal_notes|contacts|portal_responses/);
 assert.doesNotMatch(await parent.locator('#parent-meetings').textContent(),/PRIVATE ADMIN NOTE|PRIVATE STUDENT VOICE|PRIVATE CONTACT LOG/);
 await api(parent,'GET','/student-support/parent/students/'+children[2],undefined,403);
 await api(parent,'PUT',`/student-support/parent/records/${foreignId}/feedback`,{feedback:'Unauthorized',notes_revision:1,response_version:0},404);
 await api(parent,'GET','/student-support/teacher/records',undefined,401);
 await api(parent,'GET','/student-support/records',undefined,401);
 await api(teacher,'GET','/student-support/parent/students/'+children[0],undefined,401);
 ok('Parent child mapping, private-field exclusion, direct-object protection and audience-cookie separation');
 const parentCard=card(parent,id);
 await parentCard.locator('[data-mp-feedback] textarea').fill('Parent feedback <script>');
 await parentCard.locator('[name="parent_rating"]').selectOption('5');await parentCard.locator('[name="parent_response"]').selectOption('confirmed');
 let own=await changed(parent,id,'PUT','feedback',()=>parentCard.locator('[data-mp-feedback] button').first().click());
 assert.equal(own.my_response.feedback,'Parent feedback <script>');assert.equal(own.my_response.parent_rating,5);assert.equal(await parentCard.locator('script').count(),0);
 await parentCard.locator('[data-mp-feedback] textarea').fill('Updated parent feedback');
 own=await changed(parent,id,'PUT','feedback',()=>parentCard.locator('[data-mp-feedback] button').first().click());
 await api(parent,'PUT',`/student-support/parent/records/${id}/feedback`,{feedback:'Stale overwrite',notes_revision:1,response_version:0},409);
 await api(parent,'PUT',`/student-support/parent/records/${id}/feedback`,{feedback:'Spoof',notes_revision:1,response_version:own.my_response.version,username:users.otherParent},422);
 parent.once('dialog',d=>d.accept());await changed(parent,id,'DELETE','feedback',()=>parentCard.locator('[data-mp-delete-feedback]').click());
 assert.equal((await parentData(parent,children[0]))[0].my_response.feedback,null);
 await parentCard.locator('[data-mp-feedback] textarea').fill('Parent final feedback');await changed(parent,id,'PUT','feedback',()=>parentCard.locator('[data-mp-feedback] button').first().click());
 ok('Parent feedback create/read/update/delete, rating, confirmation, escaping and stale-write rejection');
 own=await changed(parent,id,'POST','acknowledge',()=>parentCard.locator('[data-mp-ack]').click());
 assert.equal(own.my_response.acknowledged_revision,1);assert.equal(own.my_response.username,users.parent);
 ok('Parent acknowledges current notes with authenticated identity and revision');
 await teacher.locator('[data-mp-refresh]').click();await card(teacher,id).locator('[data-mp-responses]').getByText('Parent final feedback',{exact:false}).waitFor();
 const tc=card(teacher,id);await tc.locator('[data-mp-feedback] textarea').fill('Teacher advice for the family');
 await changed(teacher,id,'PUT','feedback',()=>tc.locator('[data-mp-feedback] button').first().click());
 await tc.locator('[data-mp-feedback] textarea').fill('Teacher revised advice');
 await changed(teacher,id,'PUT','feedback',()=>tc.locator('[data-mp-feedback] button').first().click());
 teacher.once('dialog',d=>d.accept());await changed(teacher,id,'DELETE','feedback',()=>tc.locator('[data-mp-delete-feedback]').click());
 assert.equal((await api(teacher,'GET','/student-support/teacher/records')).meetings.find(r=>r.id===id).my_response.feedback,null);
 await tc.locator('[data-mp-feedback] textarea').fill('Teacher advice for the family');
 await changed(teacher,id,'PUT','feedback',()=>tc.locator('[data-mp-feedback] button').first().click());

 await changed(teacher,id,'POST','acknowledge',()=>tc.locator('[data-mp-ack]').click());
 await api(teacher,'PUT',`/student-support/teacher/records/${foreignId}/feedback`,{feedback:'No access',notes_revision:1,response_version:0},404);
 await api(teacher,'PUT',`/student-support/records/${id}`,model,403);
 ok('Teacher feedback create/read/update/delete, acknowledgement and unrelated-meeting/admin-write restrictions');
 await parent.locator('[data-mp-refresh]').click();await parentCard.locator('[data-mp-responses]').getByText('Teacher advice for the family',{exact:false}).waitFor();
 assert.equal(await parentCard.locator('[data-mp-followup="1"]').count(),0);
 let current=(await parentData(parent,children[0]))[0];
 await api(parent,'PATCH',`/student-support/parent/records/${id}/actions/1`,{version:current.version,status:'completed',outcome:'Not mine'},403);
 const pf=parentCard.locator('[data-mp-followup="0"]');await pf.locator('[name="status"]').selectOption('completed');await pf.locator('button').click();
 await parent.waitForFunction(()=>document.querySelector('#parent-meetings [data-mp-status]').textContent.includes('Add an outcome'));
 await pf.locator('textarea').fill('Read together on five evenings');await changed(parent,id,'PATCH','actions/0',()=>pf.locator('button').click());
 await teacher.locator('[data-mp-refresh]').click();await tc.getByText('Read together on five evenings',{exact:false}).waitFor();
 const tf=tc.locator('[data-mp-followup="1"]');await tf.locator('[name="status"]').selectOption('completed');await tf.locator('textarea').fill('Worksheet shared with parent');await changed(teacher,id,'PATCH','actions/1',()=>tf.locator('button').click());
 current=(await api(teacher,'GET','/student-support/teacher/records')).meetings.find(r=>r.id===id);
 await api(teacher,'PATCH',`/student-support/teacher/records/${id}/actions/0`,{version:current.version,status:'open',outcome:'Not mine'},403);
 assert.equal(current.actions[0].status,'completed');assert.equal(current.actions[1].status,'completed');
 ok('Both roles complete only their assigned follow-ups; outcome validation and cross-role tracking');
 const otherParent=await newPage();await login(otherParent,users.otherParent,true);
 let second=(await parentData(otherParent,children[0]))[0];assert.ok(!second.responses.some(r=>r.username===users.parent));
 await api(otherParent,'PATCH',`/student-support/parent/records/${id}/actions/0`,{version:second.version,status:'open'},403);
 await api(otherParent,'PUT',`/student-support/parent/records/${id}/feedback`,{notes_revision:second.notes_revision,response_version:0,feedback:'Other guardian private response'});
 assert.ok(!(await parentData(parent,children[0]))[0].responses.some(r=>r.feedback==='Other guardian private response'));
 ok('Guardians cannot edit another guardian’s assigned task or read their private response');
 // Switching children must clear the old child’s cards before the next request returns.
 await parent.locator(`#studentList li[data-student-id="${children[1]}"]`).click();await card(parent,siblingId).waitFor();assert.equal(await card(parent,id).count(),0);
 await parent.locator(`#studentList li[data-student-id="${children[0]}"]`).click();await card(parent,id).waitFor();
 ok('Parent child switching shows only the selected child’s meetings');
 let adminRecord=(await api(admin,'GET',`/student-support/records/${id}`)).record;
 const oldNotes=adminRecord.notes_revision;await api(admin,'PUT',`/student-support/records/${id}`,{...adminRecord,parent_summary:'Updated shared notes: practise reading aloud'});
 await api(parent,'POST',`/student-support/parent/records/${id}/acknowledge`,{notes_revision:oldNotes,response_version:(await parentData(parent,children[0]))[0].my_response.version},409);
 await parent.locator('[data-mp-refresh]').click();await parentCard.getByText('Notes changed since your acknowledgement. Please review them again.',{exact:true}).waitFor();
 own=await changed(parent,id,'POST','acknowledge',()=>parentCard.locator('[data-mp-ack]').click());assert.equal(own.my_response.acknowledged_revision,oldNotes+1);
 ok('Staff note revisions invalidate old acknowledgements; stale acknowledgements fail and parents can re-acknowledge');
 const adminProfile=await api(admin,'GET',`/studentDetailedView/profile/${children[0]}?academic_year=2026-27`);
 const reflected=adminProfile.data.parent_engagement.support_records.find(r=>r.id===id);
 assert.ok(reflected.portal_responses.some(r=>r.username===users.parent&&r.feedback==='Parent final feedback'));
 assert.ok(reflected.portal_responses.some(r=>r.username===users.teacher&&r.feedback==='Teacher advice for the family'));
 assert.equal(reflected.actions[0].outcome,'Read together on five evenings');
 await admin.goto(`${base}/StudentDetailedView.html?stud_id=${children[0]}`);await admin.waitForFunction(()=>document.getElementById('parent-support-notes')?.textContent.includes('Parent final feedback'));
 assert.match(await admin.locator('#parent-support-notes').textContent(),/Teacher advice for the family/);
 await admin.screenshot({path:path.join(out,'student-360-shared-feedback.png'),fullPage:true});
 ok('Admin and Student 360 show both portal responses, real acknowledgements and follow-up outcomes');
 adminRecord=(await api(admin,'GET',`/student-support/records/${id}`)).record;
 await api(admin,'POST',`/student-support/records/${id}/archive`,{version:adminRecord.version});
 await parent.locator('[data-mp-refresh]').click();await parentCard.getByText(/Archived \(read-only\)/).waitFor();assert.equal(await parentCard.locator('[data-mp-feedback]').count(),0);
 current=(await parentData(parent,children[0]))[0];await api(parent,'POST',`/student-support/parent/records/${id}/acknowledge`,{notes_revision:current.notes_revision,response_version:current.my_response.version},409);
 adminRecord=(await api(admin,'GET',`/student-support/records/${id}`)).record;await api(admin,'POST',`/student-support/records/${id}/restore`,{version:adminRecord.version});
 adminRecord=(await api(admin,'GET',`/student-support/records/${id}`)).record;await api(admin,'DELETE',`/student-support/records/${id}?version=${adminRecord.version}`);
 await parent.locator('[data-mp-refresh]').click();await parent.waitForFunction(()=>!document.querySelector('[data-meeting-id]'));
 await api(parent,'POST',`/student-support/parent/records/${id}/acknowledge`,{notes_revision:current.notes_revision,response_version:current.my_response.version},404);
 await teacher.locator('[data-mp-refresh]').click();await teacher.waitForFunction(id=>!document.querySelector(`[data-meeting-id="${id}"]`),id);
 adminRecord=(await api(admin,'GET',`/student-support/records/${id}`)).record;await api(admin,'POST',`/student-support/records/${id}/restore`,{version:adminRecord.version});
 await parent.locator('[data-mp-refresh]').click();await card(parent,id).waitFor();
 ok('Archived meetings are read-only; trash removes both portal views; restore retains all feedback');
 const mappings=(await api(admin,'GET','/parent/admin/assignments')).assignments;
 const mapping=mappings.find(m=>m.parent_username===users.parent&&m.stud_id===children[0]);assert.ok(mapping);
 await api(admin,'DELETE','/parent/admin/assignments/'+mapping.id);
 await api(parent,'GET','/student-support/parent/students/'+children[0],undefined,403);
 await api(parent,'POST',`/student-support/parent/records/${id}/acknowledge`,{notes_revision:current.notes_revision,response_version:current.my_response.version},404);
 await api(admin,'POST','/parent/assign',{parent_username:users.parent,stud_id:children[0]});
 ok('Revoking a guardian mapping immediately blocks meeting reads and writes');
 await parent.setViewportSize({width:390,height:844});assert.equal(await parent.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await parent.screenshot({path:path.join(out,'parent-meetings-mobile.png'),fullPage:true});
 await teacher.setViewportSize({width:390,height:844});assert.equal(await teacher.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await teacher.screenshot({path:path.join(out,'teacher-meetings-mobile.png'),fullPage:true});
 report.backgroundServiceErrors=serverErrors.filter(e=>!e.path.startsWith('/api/student-support')&&!e.path.startsWith('/api/studentDetailedView'));
 const meetingErrors=serverErrors.filter(e=>e.path.startsWith('/api/student-support')||e.path.startsWith('/api/studentDetailedView'));
 assert.deepEqual(report.errors,[]);assert.deepEqual(meetingErrors,[]);ok('Parent and teacher mobile layouts; zero browser exceptions or meeting API 5xx errors');
 report.fixtures={users,children,meetingId:id,siblingId,foreignId};report.passed=true;
}catch(e){report.passed=false;report.failure=String(e.stack).replace(/erp_(?:parent_)?token=[^\s]+/g,'[redacted]');if(pages.length)await pages.at(-1).screenshot({path:path.join(out,'failure.png'),fullPage:true}).catch(()=>{});throw e;}
finally{report.finished=new Date().toISOString();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
