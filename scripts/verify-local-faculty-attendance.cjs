// A maintenance-created, short-lived session is supplied through stdin only.
// Existing attendance/leave/payroll data stays read-only throughout this check.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const api='http://127.0.0.1:8001';const frontend='http://127.0.0.1:5218';
 const browser=await chromium.launch();const errors=[],failures=[],checks=[];
 try{
  const context=await browser.newContext({viewport:{width:1672,height:1000}});
  await context.addCookies([{name:'erp_token',value:input.token,url:api}]);
  await context.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));});
  const paths=['/api/auth/verify','/api/faculty-hrm/meta?attendance_scope=true','/api/faculty-hrm/attendance/day?on_date=2026-11-10','/api/faculty-hrm/attendance/periods?on_date=2026-11-10&period_count=8','/api/faculty-hrm/attendance/monthly?academic_year=2026-27&start_month=6','/api/faculty-hrm/attendance/summary?month=2026-11','/api/faculty-hrm/attendance/late-register?month=2026-11','/api/faculty-hrm/attendance/corrections','/api/faculty-hrm/attendance/intelligence?start=2026-11-01&end=2026-11-10','/api/faculty-hrm/attendance/face-health','/api/face-attendance/records?attendance_date=2026-11-10&limit=300'];
  for(const path of paths){const response=await context.request.get(api+path);checks.push({path,status:response.status()});if(!response.ok())failures.push({path,status:response.status(),detail:(await response.text()).slice(0,250)});}
  const page=await context.newPage();page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/api/**',route=>['GET','HEAD','OPTIONS'].includes(route.request().method())?route.continue():route.abort());
  await page.goto(frontend+'/FacultyAttendance.html?apiOrigin='+encodeURIComponent(api));
  await page.waitForFunction(()=>document.querySelector('#attendance-range-status')?.textContent.includes('2026-11-10'),{timeout:20000});
  for(const tab of ['daily','period','monthly','face','biometric','daily']){await page.locator(`[data-tab="${tab}"]`).click();await page.waitForTimeout(250);}
  const kpis=await page.locator('.attendance-kpi h3').allTextContents();
  for(const width of [1672,768,390]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  fs.mkdirSync('artifacts/faculty-attendance',{recursive:true});
  await page.screenshot({path:'artifacts/faculty-attendance/local-existing-data-mobile.png',fullPage:true});
  await page.setViewportSize({width:1672,height:1000});await page.screenshot({path:'artifacts/faculty-attendance/local-existing-data-desktop.png',fullPage:true});
  const result={backend:api,frontend,checks,failures,errors,kpis,read_only:true};
  fs.writeFileSync('artifacts/faculty-attendance/local-existing-data-browser.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
  assert.deepEqual(failures,[]);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
