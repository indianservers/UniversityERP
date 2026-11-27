const fs=require('node:fs');
const assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json','utf8'));
const tenant=manifest.schools[0].tenant;
assert.equal(tenant.settings.test_only,true);
assert.ok(tenant.database_name.startsWith('qa_'+manifest.run+'_'));
const base='http://school01.localhost:5198';
const pages={
 admin:[['FeePayment','fee-locked-year'],['FeeReports','academicYear-current-display'],['FeeIntelligence','academicYear-current-display'],['FeeMastering','fm-academic-year-current-display'],['HallTickets','ht-academic-year-current-display'],['MasteringGrades','mg-academic-year-current-display'],['ProgressReport','pr-academic-year-current-display'],['StudentAttendance','monthly-academic-year-current-display'],['AttendanceAnalysis','analysis-academic-year-current-display'],['FacultyAttendance','monthly-academic-year-current-display'],['Statistics','stats-academic-year-current-display']],
 cashier:[['FeePayment','fee-locked-year'],['FeeReports','academicYear-current-display'],['FeeMastering','fm-academic-year-current-display']],
 examsmanager:[['HallTickets','ht-academic-year-current-display'],['MasteringGrades','mg-academic-year-current-display'],['ProgressReport','pr-academic-year-current-display']],
 faculty:[['StudentAttendance','monthly-academic-year-current-display'],['AttendanceAnalysis','analysis-academic-year-current-display']],
 staff:[],
};
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--host-resolver-rules=MAP *.localhost 127.0.0.1']});
 const admin=await b.newContext();const created=[];const report=[];
 const apiPages=new WeakMap();
 async function call(context,method,path,data,status=200){
  let page=apiPages.get(context);if(!page){page=await context.newPage();await page.route('https://**',r=>r.abort());await page.route('**/academic-year-probe.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Academic year API checks</title>'}));await page.goto(base+'/academic-year-probe.html',{waitUntil:'domcontentloaded'});apiPages.set(context,page);}
  const r=await page.evaluate(async({method,path,data})=>{const response=await fetch('/api'+path,{method,headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});const body=await response.json();return {status:response.status,body};},{method,path,data});
  assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(r.body));return r.body;
 }
 async function login(c,username){await call(c,'POST','/auth/login',{username,password:manifest.password,school_code:tenant.school_code});}
 try{
  await login(admin,'qa_admin');
  const year=(await call(admin,'GET','/admin/currentAcademicYear')).data.AcademicYear;
  assert.ok(year);
  for(const role of Object.keys(pages)){
   const user='qa_year_'+role+'_'+Date.now();
   let c=admin;
   if(role!=='admin'){
    await call(admin,'POST','/users/admin/create',{username:user,password:manifest.password,role});created.push(user);
    await call(admin,'PUT','/users/admin/'+user+'/access',{pages:pages[role].map(([name])=>name+'.html')});
    c=await b.newContext();await login(c,user);
   }
   assert.equal((await call(c,'GET','/admin/currentAcademicYear')).data.AcademicYear,year);
   if(role!=='admin')await call(c,'POST','/admin/currentAcademicYear',{data:{AcademicYear:year}},403);
   const p=await c.newPage();await p.route('https://**',r=>r.abort());
   await p.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_smart_current_academic_year','1999-2000');});
   for(const [name,id]of pages[role]){
    const errors=[];const handler=e=>errors.push(e.message);p.on('pageerror',handler);
    await p.goto(base+'/'+name+'.html',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(({id,year})=>document.getElementById(id)?.textContent.trim()===year,{id,year},{timeout:20000});
    if(id.endsWith('-current-display')){const input=id.replace('-current-display','');assert.equal(await p.locator('#'+input).isVisible(),false);assert.equal(await p.locator('#'+input).inputValue(),year);}
    assert.deepEqual(errors,[],role+' '+name);
    report.push({role,page:name,year,passed:true});console.log('PASS',role,name,year);p.off('pageerror',handler);
   }
   await p.goto(base+'/index.html',{waitUntil:'domcontentloaded'}).catch(()=>{});
   const helpers=await p.evaluate(async()=>{const m=await import('/common/common.js');const courses=await m.getCoursesCached();return {courses,sections:await m.loadDependentSections(courses[0]),year:await m.getCurrentAcademicYearCached()};});
   assert.equal(helpers.year,year);assert.ok(helpers.courses.length);assert.ok(Array.isArray(helpers.sections));
   report.push({role,check:'current year read, shared course lookup, admin-only write',passed:true});console.log('PASS',role,'privileges and shared lookups');
   if(c!==admin)await c.close();
  }
  const user='qa_year_parent_'+Date.now();await call(admin,'POST','/users/admin/create',{username:user,password:manifest.password,role:'parent'});created.push(user);
  const students=await call(admin,'GET','/parent/admin/students');
  const student=(students.students||students.data||[])[0];assert.ok(student,'QA student required');
  await call(admin,'POST','/parent/assign',{parent_username:user,stud_id:student.Stud_ID||student.stud_id});
  const pc=await b.newContext();await login(pc,user);
  const dashboard=await call(pc,'GET','/parent/students/'+encodeURIComponent(student.Stud_ID||student.stud_id)+'/dashboard');
  assert.equal(dashboard.academic_year||dashboard.data?.academic_year,year);
  const pp=await pc.newPage();await pp.route('https://**',r=>r.abort());await pp.goto(base+'/parent/ParentDashboard.html',{waitUntil:'domcontentloaded'});
  await pp.waitForFunction(year=>document.getElementById('attendanceYearSelect-current-display')?.textContent.trim()===year,year,{timeout:20000});
  assert.equal(await pp.locator('#attendanceYearSelect').isVisible(),false);
  report.push({role:'parent',check:'parent dashboard current year and read-only attendance display',passed:true});console.log('PASS parent dashboard current year');await pc.close();
  const yearRows=(await call(admin,'GET','/admin/settings/academicyears')).data||[];
  let alternate=yearRows.map(row=>row.AcademicYears).find(value=>value&&value!==year);
  const temporaryYear=!alternate;
  if(temporaryYear){alternate='2098-2099';await call(admin,'POST','/admin/settings/academicyears',{data:{AcademicYears:alternate}});}
  if(alternate){
   const probe=await admin.newPage();await probe.route('https://**',r=>r.abort());await probe.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
   try{
    await probe.evaluate(async()=>{const m=await import('/common/common.js');await m.getCurrentAcademicYearCached();});
    await call(admin,'POST','/admin/currentAcademicYear',{data:{AcademicYear:alternate}});
    const changed=await probe.evaluate(async()=>{localStorage.setItem('erp_offline_sync_enabled','true');const m=await import('/common/common.js');return m.getCurrentAcademicYearCached();});
    assert.equal(changed,alternate);report.push({check:'same-tab lookup sees Administration year change with offline sync enabled',passed:true});console.log('PASS Administration year change without stale cache');
   }finally{await call(admin,'POST','/admin/currentAcademicYear',{data:{AcademicYear:year}});if(temporaryYear)await call(admin,'DELETE','/admin/settings/academicyears/'+encodeURIComponent(alternate));}
  }
  fs.mkdirSync('artifacts/academic-year-qa',{recursive:true});fs.writeFileSync('artifacts/academic-year-qa/role-results.json',JSON.stringify(report,null,2));
 }finally{for(const user of created)await call(admin,'DELETE','/users/admin/'+user).catch(e=>console.error('Cleanup failed',user,e.message));await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
