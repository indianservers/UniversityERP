const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch();const errors=[],failures=[],checks=[];
 try{
  const page=await browser.newPage({viewport:{width:1672,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{if(response.status()>=400&&response.url().includes('/api/')&&!response.url().includes('/attendance/save'))failures.push({path:new URL(response.url()).pathname,status:response.status()});});
  await page.goto('http://faculty-review.localhost:8002/review');
  await page.waitForFunction(()=>document.querySelector('#att-kpi-total')?.textContent==='8');
  await page.locator('[data-tab=daily]').click();
  assert.equal(await page.locator('.fa-status').count(),8);
  assert(await page.locator('.fa-status').evaluateAll(inputs=>inputs.every(input=>input.disabled)));
  assert(await page.locator('#save-faculty-attendance-btn').isDisabled());checks.push('Eight existing faculty are visible; daily editing is disabled');
  for(const tab of ['period','monthly','face','biometric','insights','corrections','daily']){
   await page.locator(`[data-tab="${tab}"]`).click();
   const selector={period:'.period-status',monthly:'#attendance-calendar-view',face:'#attendance-face-health',biometric:'#fa-late-body',insights:'#attendance-insights',corrections:'#attendance-corrections',daily:'.fa-status'}[tab];
   await page.waitForSelector(selector);checks.push(tab+' workspace opened');
  }
  const blocked=await page.evaluate(async()=>{const response=await fetch('/api/faculty-hrm/attendance/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({on_date:'2026-11-10',rows:[]})});return {status:response.status,body:await response.json()};});
  assert.equal(blocked.status,403);assert(blocked.body.detail.includes('Read-only review'));checks.push('Server rejects attendance writes before the controller runs');
  for(const width of [1672,768,390]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks.push(width+'px has no page overflow');}
  fs.mkdirSync('artifacts/faculty-attendance',{recursive:true});
  await page.screenshot({path:'artifacts/faculty-attendance/populated-review-mobile.png',fullPage:true});
  await page.setViewportSize({width:1672,height:1000});await page.screenshot({path:'artifacts/faculty-attendance/populated-review-desktop.png',fullPage:true});
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  const result={url:'http://faculty-review.localhost:8002/review',school:'Local Approval Regression Academy',existing_faculty:8,read_only:true,checks,errors,failures};
  fs.writeFileSync('artifacts/faculty-attendance/populated-review-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
