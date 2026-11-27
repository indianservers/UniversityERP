const assert = require('node:assert/strict');
const { chromium } = require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async () => {
 const browser = await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try {
  for (const scenario of ['success','courses-fail','year-fail','year-timeout']) {
   const context = await browser.newContext();
   const page = await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://**',r=>r.abort());
   await page.route('**/api/**',async r=>{
    const url=r.request().url();
    if(url.includes('/admin/currentAcademicYear')) {
     if(scenario==='year-timeout') return;
     return r.fulfill({status:scenario==='year-fail'?500:200,json:scenario==='year-fail'?{detail:'Unavailable'}:{data:{AcademicYear:'2026-2027'}}});
    }
    if(url.includes('/frmFeesReport/filters/initial')) return r.fulfill({status:scenario==='courses-fail'?500:200,json:scenario==='courses-fail'?{detail:'Unavailable'}:{courses:['Class 1'],academic_years:['2020-2021']}});
    return r.fulfill({json:{role:'admin',status:'success',data:{ready:true},sections:['A']}});
   });
   await page.goto('http://localhost:5197/FeePayment.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>!document.getElementById('fee-locked-year').textContent.includes('Loading'),{},{timeout:20000});
   assert.equal(await page.locator('#sel-year').count(),0);
   if(scenario.startsWith('year-')) {
    assert.match(await page.locator('#fee-locked-year').innerText(),/Unable to load/);
    assert.equal(await page.locator('#sel-course').isDisabled(),true);
   } else {
    assert.equal(await page.locator('#fee-locked-year').innerText(),'2026-2027');
    if(scenario==='success') {
     await page.locator('#sel-course').selectOption('Class 1');
     await page.waitForFunction(()=>document.getElementById('sel-section').options.length===2);
    } else assert.equal(await page.locator('#sel-course').isDisabled(),true);
   }
   assert.deepEqual(errors,[]);
   console.log('PASS',scenario);
   await context.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
