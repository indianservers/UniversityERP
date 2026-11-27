// Read-only authenticated integration check. Never mocks API data or writes school records.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const base=process.env.INSIGHTS_QA_URL || 'http://127.0.0.1:5218';
const out=path.resolve('artifacts/browser-insights-live');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch();const report={runs:[]};
 try {
  for(const disabled of [true,false]){
   const context=await browser.newContext({viewport:{width:1440,height:1000}});
   const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));
   assert((await context.request.post(base+'/api/auth/login',{data:{username:'qa_admin',password:manifest.password}})).ok(),'Authenticated QA login');
   await context.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));});
   // Only bypass the insights JS for the control run. All API responses remain real.
   if(disabled)await context.route(/\/browser-insights\.mjs(?:\?|$)/,route=>route.fulfill({contentType:'text/javascript',body:'export function showBrowserInsights(){} export function clearBrowserInsights(){}'}));
   for(const [file,kind] of [['MarksAnalysis.html','academic'],['AttendanceAnalysis.html','attendance']]){
    const page=await context.newPage(),requests=[],errors=[],payloads=[],workers=[];
    page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))requests.push({method:r.method(),path:new URL(r.url()).pathname,query:new URL(r.url()).search});});
    page.on('pageerror',e=>errors.push(e.message));page.on('worker',w=>workers.push(w.url()));
    page.on('response',async r=>{if(r.url().includes('/marks/class-browser')||r.url().includes('/student-attendance/analysis/summary')){try{payloads.push({url:r.url(),data:await r.json()});}catch{}}});
    await page.goto(base+'/'+file);
    if(kind==='academic')await page.waitForFunction(()=>document.querySelector('#ma-updated')?.textContent.includes('Last updated'),{},{timeout:90000});
    else await page.locator('.aa-kpis').first().waitFor({timeout:90000});
    let status=null,model=null,verifiedRecords=0;
    if(!disabled){await page.locator('#browser-insights-'+kind+' [role=status]').filter({hasText:/selected students reviewed/}).waitFor({timeout:90000});status=await page.locator('#browser-insights-'+kind+' [role=status]').innerText();model={state:await page.locator('#browser-insights-'+kind+' .browser-model-status').getAttribute('data-model-state'),text:await page.locator('#browser-insights-'+kind+' .browser-model-status').innerText()};assert.notEqual(model.state,'unavailable',model.text);}
    await page.waitForTimeout(2500);
    if(!disabled && kind==='attendance'){
     const data=payloads.find(p=>p.url.includes('/analysis/summary')).data;
     const expected=data.student_rows.flatMap(s=>{
      const cells=Object.values(s.months || {}),working=cells.reduce((n,c)=>n+Number(c.working_periods||0),0),absent=cells.reduce((n,c)=>n+Number(c.eligible_absent_period_marks??c.absent_period_marks??0),0);
      const percent=working>0?Math.max(0,working-absent)/working*100:null;
      return percent!==null&&percent<75?[{id:s.Stud_Id,percent}]:[];
     });
     const cards=await page.locator('#browser-insights-attendance article').allTextContents();
     for(const row of expected.slice(0,20)){assert.ok(cards.some(t=>t.includes('('+row.id+')')&&t.includes(row.percent.toFixed(1)+'%')),'Attendance warning agrees with stored eligible period counts');verifiedRecords++;}
     assert.ok(verifiedRecords>0);
    }
    if(!disabled && kind==='academic'){
     const selected=await page.locator('#sa-student-grid input:checked').evaluateAll(inputs=>inputs.map(i=>i.dataset.studentId));
     const cards=await page.locator('#browser-insights-academic article').allTextContents();
     const latest=payloads.at(-1).data.students;
     for(const id of selected){const row=latest.find(s=>String(s.stud_id)===id);if(row&&['Pass','Fail'].includes(row.result)&&Number(row.percentage)<50){assert.ok(cards.some(t=>t.includes('('+id+')')&&t.includes(Number(row.percentage).toFixed(1)+'%')),'Academic warning agrees with saved latest exam');verifiedRecords++;}}
     assert.equal(model.state,'trained','Existing class history trains the experimental model');
    }
    const initialRequests=[...requests],start=requests.length;
    if(kind==='academic')await page.click('[data-tab="trends"]');
    else {await page.selectOption('#aa-to',{index:2});}
    if(!disabled)await page.locator('#browser-insights-'+kind+' [role=status]').filter({hasText:/selected students reviewed/}).waitFor({timeout:90000});
    await page.waitForTimeout(2500);
    const rerenderRequests=requests.slice(start);
    if(!disabled){await page.screenshot({path:path.join(out,kind+'.png'),fullPage:true});assert.equal(await page.locator('#browser-insights-'+kind).count(),1);}
    report.runs.push({disabled,kind,status,model,verifiedRecords,initialRequests,rerenderRequests,errors,workers,records:payloads.map(p=>({path:new URL(p.url).pathname,students:(p.data.students || p.data.student_rows || []).length}))});
    console.log(JSON.stringify({disabled,kind,status,model,verifiedRecords,initialAPIRequests:initialRequests.length,rerenderAPIRequests:rerenderRequests.length,errors}));
    assert.deepEqual(errors,[]);
    assert.ok(payloads.length,'Real data responses captured');
    await page.close();
   }
   await context.close();
  }
  for(const kind of ['academic','attendance']){
   const [control,enabled]=report.runs.filter(r=>r.kind===kind);
   const counts=rows=>{const result={};for(const r of rows){const k=r.method+' '+r.path+r.query;result[k]=(result[k]||0)+1;}return result;};
   // Compare data/report endpoints; independent global profile/photo/background work is reported separately.
   const relevant=rows=>rows.filter(r=>/^\/api\/(marks|exams|student-attendance)\//.test(r.path));
   assert.deepEqual(counts(relevant(enabled.initialRequests)),counts(relevant(control.initialRequests)),kind+' initial report request parity');
   assert.deepEqual(counts(relevant(enabled.rerenderRequests)),counts(relevant(control.rerenderRequests)),kind+' rerender request parity');
   assert.deepEqual(counts(enabled.initialRequests),counts(control.initialRequests),kind+' all initial API request parity');
   assert.deepEqual(counts(enabled.rerenderRequests),counts(control.rerenderRequests),kind+' all rerender API request parity');
   report[kind]={reportRequestParity:true};
  }
  report.passed=true;
 }finally{fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
