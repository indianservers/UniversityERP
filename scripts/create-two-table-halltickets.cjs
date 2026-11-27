const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{const browser=await chromium.launch();try{
const context=await browser.newContext({viewport:{width:1600,height:1000}});
const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));
const login=await context.request.post('http://127.0.0.1:5218/api/auth/login',{data:{username:'qa_admin',password:manifest.password}});assert(login.ok(),`QA login ${login.status()}`);
await context.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
const templates=(await (await context.request.get('http://127.0.0.1:5218/api/admin/templates/certificates')).json()).data;
let template=templates.find(t=>t.certificate_type==='hall_ticket' && t.is_active);assert(template,'No active maker template');
await page.goto('http://127.0.0.1:5218/HallTickets.html');
const body=await page.evaluate(async html=>{const {decodeDocument,encodeDocument}=await import('/certificate-domain.js');const {createTwoTableHallTicketDesign}=await import('/hall-ticket-design.js');return encodeDocument(createTwoTableHallTicketDesign(decodeDocument(html)),'');},template.body_html);
const saved=await context.request.post('http://127.0.0.1:5218/api/admin/templates/certificates',{data:{template_name:'Hall Ticket - Student Details & Timetable',certificate_type:'hall_ticket',page_size:template.page_size,orientation:template.orientation,body_html:body,is_active:true}});assert(saved.ok(),`Save two-table template ${saved.status()}`);template=(await saved.json()).data;
console.log('Saved editable two-table template',template.id);
await page.reload();
await page.waitForFunction(()=>document.querySelector('#ht-batch-count')?.textContent!=='0',{},{timeout:60000});
if(await page.locator('#daily-backup-reminder [data-dismiss]').isVisible())await page.locator('#daily-backup-reminder [data-dismiss]').click();await page.waitForFunction(()=>document.querySelectorAll('.ht-student-check').length===10);console.log('Hall page loaded');await page.click('#tab-templates');await page.waitForSelector(`[data-studio-id="${template.id}"]`);assert.equal(await page.locator('[data-template]').count(),3);await page.click('#tab-history');await page.click('#btnLoadLatestBatch');await page.waitForFunction(()=>Number(document.querySelector('#ht-ticket-count').textContent)>0);
await page.click('#tab-templates');await page.click(`[data-studio-id="${template.id}"]`);await page.click('#tab-generate');
console.log('Exporting latest generated 10-student batch');
await page.waitForFunction(()=>document.querySelectorAll('#ht-print-tickets .ht-studio-output').length===10,{},{timeout:60000});
await page.selectOption('#ht-export-scope','batch');
const download=page.waitForEvent('download',{timeout:60000});await page.click('#btnSavePdf');const pdf=await download;await pdf.saveAs('artifacts/HallTickets-Class1-A-TwoTables.pdf');assert(fs.statSync('artifacts/HallTickets-Class1-A-TwoTables.pdf').size>1000);
console.log('PDF saved: artifacts/HallTickets-Class1-A-TwoTables.pdf');
}finally{await browser.close();}})().catch(e=>{console.error(e.stack?.split('Call log:')[0]);process.exitCode=1});



