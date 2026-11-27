const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch(),errors=[],checks=[],heights={};
 try{
  const page=await browser.newPage({viewport:{width:1672,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://faculty-review.localhost:8002/review');
  await page.waitForFunction(()=>document.querySelector('#att-kpi-total')?.textContent==='8');
  const active=()=>page.locator('.faculty-tab-content:visible').evaluateAll(nodes=>nodes.map(node=>node.dataset.panel));
  assert.deepEqual(await active(),['overview']);assert.equal(await page.locator('.attendance-primary-tabs [role=tab]').count(),8);
  assert.equal(await page.locator('.attendance-global-options').getAttribute('open'),null);
  heights.desktopOverview=await page.evaluate(()=>document.documentElement.scrollHeight);assert(heights.desktopOverview<1700);
  checks.push('Compact overview opens by default; only one of eight panels is visible');
  await page.locator('[data-tab=daily]').click();assert.deepEqual(await active(),['daily']);
  assert.equal(await page.locator('.fa-status').count(),8);assert(await page.locator('#save-faculty-attendance-btn').isDisabled());
  await page.locator('.attendance-global-options summary').click();
  await page.selectOption('#fu-department',{index:1});const selected=await page.locator('#fu-department').inputValue();
  await page.locator('.attendance-global-options summary').click();
  await page.locator('[data-tab=period]').click();await page.waitForSelector('.period-status');assert.deepEqual(await active(),['period']);
  assert.equal(await page.locator('#fu-department').inputValue(),selected);checks.push('Register filters survive switching tabs without a reload');
  await page.locator('[data-tab=monthly]').click();await page.waitForSelector('#attendance-calendar-view');
  assert(!await page.locator('.monthly-present').first().isVisible());
  await page.locator('[data-month-view=totals]').click();await page.waitForSelector('.monthly-present');
  await page.locator('[data-month-view=calendar]').click();assert(!await page.locator('.monthly-present').first().isVisible());
  checks.push('Calendar and monthly totals are separate sub-tabs');
  for(const tab of ['face','biometric','insights','corrections']){
   await page.locator(`[data-tab=${tab}]`).click();assert.deepEqual(await active(),[tab]);
  }
  assert(await page.locator('#attendance-corrections').isVisible());
  await page.locator('[data-tab=biometric]').click();assert(!await page.locator('#attendance-corrections').isVisible());
  checks.push('Face, biometric, insights and corrections each have a dedicated panel');
  await page.locator('[data-tab=overview]').click();await page.locator('[data-tone=total]').click();
  assert.deepEqual(await active(),['daily']);checks.push('KPI drilldown opens the daily register');
  for(const width of [768,390]){
   await page.setViewportSize({width,height:1000});
   for(const tab of ['overview','daily']){
    await page.locator(`[data-tab=${tab}]`).click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    heights[width+'-'+tab]=await page.evaluate(()=>document.documentElement.scrollHeight);
   }
  }
  await page.locator('[data-tab=overview]').click();await page.screenshot({path:'artifacts/faculty-attendance/tabbed-overview-mobile.png',fullPage:true});
  await page.setViewportSize({width:1672,height:1000});await page.screenshot({path:'artifacts/faculty-attendance/tabbed-overview-desktop.png',fullPage:true});
  await page.locator('[data-tab=daily]').click();await page.screenshot({path:'artifacts/faculty-attendance/tabbed-daily-desktop.png',fullPage:true});
  assert.deepEqual(errors,[]);const result={checks,errors,heights};
  fs.writeFileSync('artifacts/faculty-attendance/tabbed-layout-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
