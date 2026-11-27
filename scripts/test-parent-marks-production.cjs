// Real parent login against the production website; no mocked responses.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'output/parent-marks-fix/retest');
const fixture=JSON.parse(fs.readFileSync(path.join(out,'fixture.json'),'utf8'));
const report={run:fixture.run,base:'https://bestschool.app',started:new Date().toISOString(),checks:[],errors:[],serverErrors:[],marksResponses:[]};
const ok=name=>{report.checks.push({name,passed:true});console.log('PASS:',name)};
const save=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
(async()=>{
 const browser=await chromium.launch({headless:true});let page;
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata'});
  page=await context.newPage();page.setDefaultTimeout(30000);
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('response',r=>{if(r.url().includes('/api/')&&r.status()>=500)report.serverErrors.push({path:new URL(r.url()).pathname,status:r.status()});if(new URL(r.url()).pathname.endsWith('/marks-analysis'))report.marksResponses.push({status:r.status(),path:new URL(r.url()).pathname})});
  const api=async(route,expected=200)=>{const response=await page.request.get(report.base+'/api'+route);const body=await response.json();assert.equal(response.status(),expected,JSON.stringify(body));return body};
  await page.goto(report.base+'/parent/ParentLogin.html?school_code=BESTSCHOOL');
  await page.locator('#p_username').fill(fixture.parent);
  await page.locator('#p_password').fill(process.env.HOMEWORK_E2E_PASSWORD);
  const [login]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login'&&r.request().method()==='POST'),page.locator('#p_login_btn').click()]);
  assert.equal(login.status(),200);await page.waitForURL('**/parent/ParentDashboard.html');
  assert.equal((await api('/auth/parent/verify')).role,'parent');
  await page.waitForFunction(()=>document.querySelector('.marks-hero') && document.querySelector('.dashboard-card').getAttribute('aria-busy')!=='true');
  await page.locator('[data-tab-id=panelMarks]').click();
  ok('Parent signs in through the production login screen and opens Student Marks Analysis');
  const url=`/parent/students/${fixture.student}/marks-analysis?academic_year=${encodeURIComponent(fixture.academic_year)}`;
  let data=await api(url);
  assert.equal(data.status,'success');assert.equal(data.student.Stud_ID,fixture.student);assert.equal(data.analysis.has_marks,true);
  assert.equal(data.exams.length,fixture.expected.length);assert.equal(data.analysis.summary.exam_count,fixture.expected.length);
  for(const expected of fixture.expected){const exam=data.exams.find(row=>row.exam===expected.exam);assert.ok(exam);assert.equal(Number(exam.student_total),Number(expected.total));assert.equal(Number(exam.total_max),Number(expected.maximum));assert.equal(Number(exam.student_percentage),Number(expected.percentage));}
  report.published_results=data.exams.map(row=>({exam:row.exam,total:row.student_total,maximum:row.total_max,percentage:row.student_percentage}));
  ok('Authenticated marks-analysis API returns HTTP 200 with the published exam totals and percentages');
  assert.ok((await page.locator('#marksAnalysisContent').textContent()).includes('Exams Published'));
  await page.locator('#marksTrendChart').waitFor();
  await page.screenshot({path:path.join(out,'parent-marks-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(out,'parent-marks-mobile.png'),fullPage:true});await page.setViewportSize({width:1440,height:1000});
  ok('Marks summary, exam trend and subject charts render in the parent screen; desktop/mobile screenshots captured');
  const [refresh]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/marks-analysis')&&r.request().method()==='GET'),page.locator('[data-refresh-panel=panelMarks]').click()]);assert.equal(refresh.status(),200);
  await page.reload();await page.locator(`[data-student-id="${fixture.student}"]`).waitFor();
  const reloaded=await api(url);assert.equal(reloaded.analysis.has_marks,true);
  await page.locator('[data-tab-id=panelMarks]').click();
  await page.waitForFunction(()=>document.querySelector('.marks-hero'),null,{timeout:90000});
  ok('Marks analysis still returns HTTP 200 after Refresh and a full page reload');
  await api(`/parent/students/${fixture.unrelated_student}/marks-analysis`,403);
  const outsider=await browser.newContext();assert.equal((await outsider.request.get(report.base+'/api'+url)).status(),401);await outsider.close();
  ok('Another child is denied and anonymous marks-analysis requests still require authentication');
  const audit=JSON.parse(execFileSync(path.join(root,'.venv/Scripts/python.exe'),[path.join(root,'scripts/test-parent-marks-production.py'),'--clear-marks'],{cwd:root,env:process.env,encoding:'utf8'}));
  assert.ok(audit.audit_entries.length>=2);assert.ok(audit.audit_entries.every(row=>row.action==='view_marks_analysis'&&row.stud_id===fixture.student));
  fs.writeFileSync(path.join(out,'audit-verification.json'),JSON.stringify(audit,null,2));
  ok('Successful marks-analysis views persist in Parent_Access_Audit with the correct student and action');
  const [empty]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/marks-analysis')&&r.request().method()==='GET'),page.locator('[data-refresh-panel=panelMarks]').click()]);
  assert.equal(empty.status(),200);data=await empty.json();assert.equal(data.analysis.has_marks,false);assert.deepEqual(data.exams,[]);
  await page.waitForFunction(()=>document.querySelector('#marksAnalysisContent').textContent.includes('No marks have been published for this child yet.'));
  await page.screenshot({path:path.join(out,'parent-no-marks.png'),fullPage:true});
  ok('A student with no published marks receives HTTP 200 and the proper empty state');
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.serverErrors,[]);assert.ok(report.marksResponses.length>=3);assert.ok(report.marksResponses.every(r=>r.status===200));
  ok('No browser JavaScript errors or HTTP 500 responses during the parent marks retest');
  report.success=true;report.finished=new Date().toISOString();save();
 }catch(error){report.success=false;report.failure=error.stack;save();if(page)await page.screenshot({path:path.join(out,'failure.png'),fullPage:true}).catch(()=>{});throw error;}
 finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
