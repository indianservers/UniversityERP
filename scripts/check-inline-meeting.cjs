// API calls are intercepted with synthetic fixtures; never writes school data.
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1440,height:1000}}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('erp_offline_sync_enabled','false'));
 let saved, fail=false;
 await page.route('**/api/**',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.pathname==='/api/student-support/records'){
   if(fail)return route.fulfill({status:500,json:{detail:'Please retry'}});
   saved=req.postDataJSON();return route.fulfill({json:{status:'success',record_id:123,version:1}});
  }
  if(u.pathname==='/api/search/students')return route.fulfill({json:{status:'success',data:[]}});
  if(req.method()!=='GET')return route.fulfill({status:204});
  const response=await page.request.get('http://127.0.0.1:5188'+u.pathname+u.search);
  await route.fulfill({response});
 });
 await page.goto((process.env.BESTSCHOOL_QA_BASE_URL || 'http://127.0.0.1:5173') + '/StudentDetailedView.html?stud_id=QA360');
 await page.locator('#sw-meeting-editor summary').waitFor();
 await page.locator('#sw-meeting-editor summary').click();
 await page.locator('#sw-meeting-form [name=teacher]').fill('qa-admin');
 await page.locator('#sw-meeting-form [name=parent_summary]').fill('Practice fractions together each day.');
 const url=page.url();
 await page.locator('#sw-meeting-form button').click();
 await page.waitForFunction(()=>document.querySelector('#sw-meeting-status').textContent.includes('saved'));
 assert.equal(page.url(),url);
 assert.equal(saved.stud_id,'QA360');
 assert.equal(saved.parent_summary,'Practice fractions together each day.');
 assert.equal(await page.locator('.sw-saved-meeting').count(),1);
 fail=true;
 await page.locator('#sw-meeting-form [name=parent_summary]').fill('Preserve this draft on error');
 await page.locator('#sw-meeting-form button').click();
 await page.waitForFunction(()=>document.querySelector('#sw-meeting-status').textContent.includes('retry'));
 assert.equal(await page.locator('#sw-meeting-form [name=parent_summary]').inputValue(),'Preserve this draft on error');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log('PASS: inline meeting save, same page, student identity, visible saved notes, failed-save draft preservation, mobile overflow, no JS errors');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
