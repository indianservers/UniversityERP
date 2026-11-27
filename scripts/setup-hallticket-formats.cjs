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
const source=templates.find(t=>t.template_name==='Hall Ticket - Student Details & Timetable');assert(source);
const variants=await page.evaluate(async html=>{const {decodeDocument,encodeDocument}=await import('/certificate-domain.js');const {createHallTicketVariant}=await import('/hall-ticket-design.js');return ['formal','blue','compact','mono'].map(style=>({style,body:encodeDocument(createHallTicketVariant(decodeDocument(html),style),'')}));},source.body_html);
for(const item of variants){
 const names={formal:source.template_name,blue:'Hall Ticket - Blue Academic (12 subjects)',compact:'Hall Ticket - Compact Two per A4',mono:'Hall Ticket - Economy Black & White'};
 const old=templates.find(t=>t.template_name===names[item.style]);
 const payload={template_name:names[item.style],certificate_type:'hall_ticket',page_size:'A4',orientation:['compact','mono'].includes(item.style)?'landscape':'portrait',body_html:item.body,is_active:true,...(old?{expected_revision:old.revision}:{})};
 const r=old?await context.request.put(`http://127.0.0.1:5218/api/admin/templates/certificates/${old.id}`,{data:payload}):await context.request.post('http://127.0.0.1:5218/api/admin/templates/certificates',{data:payload});assert(r.ok(),`Save ${item.style}: ${r.status()}`);
 if(item.style==='formal')template=(await r.json()).data;
}
assert((await context.request.post(`http://127.0.0.1:5218/api/admin/templates/certificates/${template.id}/default`,{data:{}})).ok());
console.log('Default saved; three additional editable designs saved');
await page.reload();
await page.waitForFunction(()=>document.querySelector('#ht-batch-count')?.textContent!=='0',{},{timeout:60000});
if(await page.locator('#daily-backup-reminder [data-dismiss]').isVisible())await page.locator('#daily-backup-reminder [data-dismiss]').click();await page.waitForFunction(()=>document.querySelectorAll('.ht-student-check').length===10);console.log('Hall page loaded');await page.click('#tab-templates');await page.waitForSelector(`[data-studio-id="${template.id}"]`);assert.equal(await page.locator('[data-template]').count(),3);await page.click('#tab-history');await page.click('#btnLoadLatestBatch');await page.waitForFunction(()=>Number(document.querySelector('#ht-ticket-count').textContent)>0);
await page.click('#tab-templates');await page.click(`[data-studio-id="${template.id}"]`);await page.click('#tab-generate');
console.log('Exporting latest generated 10-student batch');
await page.waitForFunction(()=>document.querySelectorAll('#ht-print-tickets .ht-studio-output').length===10,{},{timeout:60000});
await page.selectOption('#ht-export-scope','batch');await page.selectOption('#ht-tickets-per-page','2');await page.waitForFunction(()=>document.querySelector('#ht-print-tickets img')?.naturalWidth>0);
const download=page.waitForEvent('download',{timeout:60000});await page.click('#btnSavePdf');const pdf=await download;await pdf.saveAs('artifacts/HallTickets-Class1-A-TwoPerA4.pdf');assert(fs.statSync('artifacts/HallTickets-Class1-A-TwoPerA4.pdf').size>1000);
console.log('PDF saved: artifacts/HallTickets-Class1-A-TwoPerA4.pdf');
}finally{await browser.close();}})().catch(e=>{console.error(e.stack?.split('Call log:')[0]);process.exitCode=1});



