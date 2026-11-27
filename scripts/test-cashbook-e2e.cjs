const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const origin=process.env.REGRESSION_FRONTEND||'http://127.0.0.1:5218', api=process.env.REGRESSION_BACKEND||'http://127.0.0.1:8016';
const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));
assert(manifest.schools[0].tenant.settings.test_only && manifest.schools[0].tenant.database_name.startsWith('qa_'));
const tag='CB-E2E-'+Date.now(),day='2098-01-02', prior='2098-01-01';
const errors=[],evidence=[],created=[];let activePage;let dropCreate=false,dropAttachment=false,failedId;
async function json(ctx,method,path,data,status=200){const r=await ctx.request[method](api+'/api/cashbook'+path,{data});assert.equal(r.status(),status,`${method} ${path}: ${await r.text()}`);evidence.push({method,path,status:r.status()});return r.json();}
async function reason(page,text='Cashbook E2E verification'){const dialog=page.getByRole('dialog').last();await dialog.waitFor();await dialog.locator('input[name="text"]').fill(text);await dialog.getByRole('button',{name:'Confirm',exact:true}).click();}
async function load(page){const response=page.waitForResponse(r=>r.url().includes('/cashbook/entries?')&&r.url().includes('page_size=20')&&!r.url().includes('state=pending'));await page.click('#cb-load');await response;await page.waitForTimeout(150);}
(async()=>{const browser=await chromium.launch();const ctx=await browser.newContext({viewport:{width:1536,height:1000}});let controls,startingBalance;
try{
 const login=await ctx.request.post(api+'/api/auth/login',{data:{username:'qa_admin',password:manifest.password}});assert.equal(login.status(),200,await login.text());
 controls=await json(ctx,'get','/controls');assert(!controls.closed_through,'QA must start with an open accounting period');
 const cashier=await browser.newContext();const cashierLogin=await cashier.request.post(api+'/api/auth/login',{data:{username:'ic_cashier',password:manifest.password}});assert.equal(cashierLogin.status(),200,await cashierLogin.text());
 // Void pending fixtures from interrupted runs; never delete accounting history.
 const interrupted=await json(ctx,'get','/entries?q=CB-E2E-&export_all=true');for(const r of interrupted.entries.filter(r=>!['void','reversed','reversal'].includes(r.state)))await json(ctx,'post',`/entries/${r.id}/reverse`,{reason:'Interrupted cashbook E2E fixture cleanup'});
 startingBalance=(await json(ctx,'get','/entries?page_size=1')).summary.closing_balance;
 await json(ctx,'put','/controls',{expense_limit:'100',reason:tag});
 // Real persisted rows across three pages, plus prior-period activity.
 for(let i=0;i<24;i++){const row=await json(ctx,'post','/entries',{entry_type:'income',entry_date:i===0?prior:day,entry_time:`09:${String(i).padStart(2,'0')}`,amount:i===0?'50.00':'1.00',category:tag,payment_mode:i%3===0?'Cash':i%3===1?'UPI':'Bank',reference_no:tag+'-'+i});created.push(row.id);}
 const retry={entry_type:'income',entry_date:day,entry_time:'09:50',amount:'0.10',category:tag,payment_mode:'Cash',request_key:crypto.randomUUID()};
 const attempts=await Promise.all([json(ctx,'post','/entries',retry),json(ctx,'post','/entries',retry)]);assert.equal(attempts[0].id,attempts[1].id);created.push(attempts[0].id);
 await json(ctx,'post','/entries',{...retry,amount:'0.20'},409);
 const pend=[];for(let i=0;i<2;i++){const r=await json(cashier,'post','/entries',{entry_type:'expense',entry_date:day,entry_time:'10:00',amount:'110.00',category:tag,payment_mode:i?'Bank':'Cash',remarks:'Approval E2E'});assert.equal(r.state,'pending');created.push(r.id);pend.push(r.id);}
 await json(cashier,'post','/close',{closing_date:day,counted_cash:'0',reason:tag},403);
 await json(ctx,'post','/close',{closing_date:day,counted_cash:'0',reason:tag},409);
 const defaultPage=await json(ctx,'get','/entries');assert(defaultPage.entries.length<=50);assert.equal(defaultPage.pagination.page_size,50);
 const p1=await json(ctx,'get',`/entries?from_date=${day}&to_date=${day}&q=${tag}&page_size=20&page=1`);
 const p2=await json(ctx,'get',`/entries?from_date=${day}&to_date=${day}&q=${tag}&page_size=20&page=2`);
 assert.equal(p1.entries.length,20);assert.equal(p2.entries.length,6);assert.equal(p1.pagination.total,26);assert.deepEqual(p1.summary,p2.summary);assert(!p1.entries.some(r=>p2.entries.some(s=>s.id===r.id)));
 const all=await json(ctx,'get',`/entries?from_date=${day}&to_date=${day}&q=${tag}&export_all=true`);assert.equal(all.entries.length,26);assert.deepEqual([...p1.entries,...p2.entries].map(r=>[r.id,r.running_balance]),all.entries.map(r=>[r.id,r.running_balance]));
 const completeLedger=await json(ctx,'get',`/entries?to_date=${day}&export_all=true`);
 let cents=0;const modes=new Map();for(const row of [...completeLedger.entries].reverse()){
   if(!['pending','void'].includes(row.state)){const delta=Math.round(Number(row.amount)*100)*(row.entry_type==='income'?1:-1);cents+=delta;const mode=row.payment_mode==='Bank Transfer'?'Bank':row.payment_mode;modes.set(mode,(modes.get(mode)||0)+delta);}
   assert.equal(Math.round(Number(row.running_balance)*100),cents,`running balance ${row.id}`);
 }
 assert.equal(Math.round(Number(completeLedger.summary.closing_balance)*100),cents);
 for(const account of completeLedger.summary.account_balances)assert.equal(Math.round(Number(account.closing_balance)*100),modes.get(account.payment_mode)||0);
 const empty=await json(ctx,'get',`/entries?q=${tag}-missing&page_size=20&page=999`);assert.equal(empty.entries.length,0);assert.equal(empty.pagination.page,1);
 await json(ctx,'get','/entries?page_size=201' ,undefined,422);await json(ctx,'get','/entries?page=0',undefined,422);
 const page=await ctx.newPage();activePage=page;page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{const request=route.request();const response=await route.fetch({url:request.url().replace(origin,api)});if(dropCreate&&request.method()==='POST'&&request.url().endsWith('/cashbook/entries')){dropCreate=false;failedId=(await response.json()).id;created.push(failedId);return route.abort('connectionreset');}if(dropAttachment&&request.method()==='PUT'&&request.url().endsWith('/attachment')){dropAttachment=false;return route.abort('connectionreset');}await route.fulfill({response});});
 await page.goto(origin+'/Cashbook.html');await page.waitForSelector('#tab-entry');await page.waitForTimeout(1200);await page.locator('#daily-backup-reminder [data-dismiss]').click({timeout:1500}).catch(()=>{});
 await page.fill('#cb-from',day);await page.fill('#cb-to',day);await page.fill('#cb-search',tag);await load(page);
 console.log('API pagination and idempotency passed');await page.click('#tab-transactions');await page.waitForFunction(()=>document.querySelector('#cb-page').textContent.includes('26 entries'));assert.equal(await page.locator('#cb-body tr').count(),20);
 await page.click('#cb-next');await page.waitForFunction(()=>document.querySelector('#cb-page').textContent.includes('Page 2'));assert.equal(await page.locator('#cb-body tr').count(),6);
 await page.selectOption('#cb-local-mode','Bank');await page.waitForFunction(()=>document.querySelector('#cb-page').textContent.includes('Page 1'));await page.waitForTimeout(250);for(const tr of await page.locator('#cb-body tr').all())assert.equal((await tr.locator('td').nth(6).textContent()).trim(),'Bank');await page.selectOption('#cb-local-mode','');await page.waitForFunction(()=>document.querySelector('#cb-page').textContent.includes('26 entries'));
 console.log('Browser pagination passed');
 // Create from the entry form with a real PNG attachment.
 await page.click('#tab-entry');await page.fill('#cb-date',day);await page.fill('#cb-time','11:00');await page.fill('#cb-category',tag);await page.fill('#cb-amount','12.34');await page.fill('#cb-ref',tag+'-UI');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=','base64');
 await page.setInputFiles('#ops-bill',{name:'cashbook-test.png',mimeType:'image/png',buffer:png});
 const savedResponse=page.waitForResponse(r=>r.url().endsWith('/cashbook/entries')&&r.request().method()==='POST');await page.click('#cb-save');const saved=await(await savedResponse).json();created.push(saved.id);
 await page.waitForFunction(()=>document.querySelector('#cb-entry-id').value===''&&document.querySelector('#cb-amount').value==='');
 const attachment=await ctx.request.get(api+`/api/cashbook/entries/${saved.id}/attachment`);assert(attachment.ok());assert.deepEqual(await attachment.body(),png);
 await page.click('#tab-transactions');await page.locator(`[data-action="view"][data-id="${saved.id}"]`).click();await page.getByRole('button',{name:'Preview bill',exact:true}).click();await page.locator('.cb-bill-preview img').waitFor();await page.getByRole('button',{name:'Close preview',exact:true}).click();
 const billDownload=page.waitForEvent('download');await page.locator('#cb-detail-actions [data-context="download"]').click();const bill=await billDownload;assert((await fs.promises.readFile(await bill.path())).equals(png));
 await page.locator('#cb-detail-actions [data-context="history"]').click();await page.getByRole('dialog',{name:'Operation details',exact:true}).waitFor();await page.getByRole('dialog',{name:'Operation details',exact:true}).getByRole('button',{name:'Close',exact:true}).click();await page.click('#cb-close-detail');
 console.log('Entry, bill preview/download and history passed');
 // Edit and cancel with persisted audit history.
 await page.locator(`[data-action="edit"][data-id="${saved.id}"]`).click();assert(await page.locator('#panel-entry').isVisible());await page.fill('#cb-amount','13.34');await page.click('#cb-save');await reason(page,'E2E correction');await page.waitForFunction(()=>document.querySelector('#cb-entry-id').value==='');
 assert.equal(Number((await json(ctx,'get',`/entries/${saved.id}`)).entry.amount),13.34);
 await page.click('#tab-transactions');await page.locator(`[data-action="edit"][data-id="${saved.id}"]`).click();await page.click('#cb-cancel-edit');assert.equal(await page.inputValue('#cb-entry-id'),'');
 // Approval queue must contain pending rows even when they are off the register page.
 await page.click('#tab-approvals');await page.locator(`[data-approve="${pend[0]}"]`).waitFor();await page.locator(`[data-approve="${pend[0]}"]`).click();await reason(page,'E2E approve');await page.waitForFunction(id=>!document.querySelector(`[data-approve="${id}"]`),pend[0]);
 await page.locator(`[data-reject="${pend[1]}"]`).click();await reason(page,'E2E reject');await page.waitForFunction(id=>!document.querySelector(`[data-reject="${id}"]`),pend[1]);
 assert.equal((await json(ctx,'get',`/entries?state=pending&q=${tag}&page_size=20`)).pagination.total,0);
 await json(cashier,'post',`/entries/${pend[0]}/approve`,{reason:'cashier forbidden'},403);
 console.log('Edits and approval/rejection passed');
 // CSV and printing must include the entire filtered result, even on page 2.
 await page.click('#tab-transactions');await page.click('#cb-next');await page.waitForFunction(()=>document.querySelector('#cb-page').textContent.includes('Page 2'));
 const download=page.waitForEvent('download');await page.click('#cb-export');const csv=await download;const text=await fs.promises.readFile(await csv.path(),'utf8');const full=await json(ctx,'get',`/entries?from_date=${day}&to_date=${day}&q=${tag}&export_all=true`);assert.equal(text.trim().split(/\r?\n/).length,full.entries.length+1);await csv.saveAs('artifacts/cashbook-e2e.csv');
 await page.evaluate(()=>window.print=()=>{window.__cashbookPrinted=true;});await page.click('#cb-print-top');await page.waitForFunction(()=>window.__cashbookPrinted);assert.equal(await page.locator('#cb-print-sheet tbody tr').count(),full.entries.filter(r=>!['pending','void'].includes(r.state)).length);
 await page.emulateMedia({media:'print'});await page.pdf({path:'artifacts/cashbook-e2e.pdf'});await page.emulateMedia({media:'screen'});assert(fs.statSync('artifacts/cashbook-e2e.pdf').size>1000);
 console.log('Multi-page CSV and PDF passed');
 // A lost response after commit must retain the form and retry the same request.
 await page.click('#tab-entry');await page.fill('#cb-date',day);await page.fill('#cb-category',tag);await page.fill('#cb-amount','2.50');await page.fill('#cb-ref',tag+'-retry');dropCreate=true;
 await page.click('#cb-save');await page.waitForFunction(()=>!document.querySelector('#cb-save').disabled);assert.equal(await page.inputValue('#cb-amount'),'2.50');assert(failedId);
 await page.click('#cb-save');await page.waitForFunction(()=>document.querySelector('#cb-amount').value==='');
 const retried=await json(ctx,'get',`/entries?q=${tag}-retry&export_all=true`);assert.equal(retried.entries.length,1);assert.equal(retried.entries[0].id,failedId);
 // A failed bill response must retry the attachment without creating/correcting the ledger entry.
 await page.fill('#cb-date',day);await page.fill('#cb-category',tag);await page.fill('#cb-amount','3.50');await page.fill('#cb-ref',tag+'-bill-retry');await page.setInputFiles('#ops-bill',{name:'retry.png',mimeType:'image/png',buffer:png});dropAttachment=true;
 const billSaved=page.waitForResponse(r=>r.url().endsWith('/cashbook/entries')&&r.request().method()==='POST');await page.click('#cb-save');const billId=(await(await billSaved).json()).id;created.push(billId);
 await page.waitForFunction(()=>!document.querySelector('#cb-save').disabled&&document.querySelector('#cb-entry-id').value!=='');assert(await page.locator('#cb-edit-chip').isVisible());
 await page.click('#cb-save');await page.waitForFunction(()=>document.querySelector('#cb-amount').value==='');
 const billHistory=await json(ctx,'get',`/entries/${billId}/history`);assert.equal(billHistory.history.filter(r=>r.action==='create').length,1);assert.equal(billHistory.history.filter(r=>r.action==='update').length,0);
 await json(ctx,'put',`/entries/${billId}/attachment`,{name:'spoof.png',data:Buffer.from('%PDF-1.4 fake').toString('base64')},400);
 console.log('Lost-response and attachment retry recovery passed');
 // Reconcile through a closing date that differs from the report range.
 await page.click('#tab-settings');await page.fill('#ops-close-date',prior);await page.locator('#ops-close-date').dispatchEvent('change');await page.waitForFunction(()=>document.querySelector('#cb-reconciliation').textContent.includes('2098-01-01')&&!document.querySelector('#cb-reconciliation').textContent.includes('Loading'));
 const expected=(await json(ctx,'get',`/entries?to_date=${prior}&page_size=1`)).summary.account_balances.find(a=>a.payment_mode==='Cash')?.closing_balance||0;
 await page.fill('#ops-counted',String(Number(expected)+2));assert((await page.locator('#cb-reconciliation').textContent()).includes('2.00'));
 await page.fill('#ops-close-reason',tag+' discrepancy');const closing=page.waitForResponse(r=>r.url().endsWith('/cashbook/close'));await page.locator('#ops-close-form').getByRole('button',{name:'Close period (admin)',exact:true}).click();await reason(page,'E2E confirm close');const closed=await(await closing).json();assert.equal(Number(closed.difference),2);
 await page.getByRole('dialog',{name:'Operation details',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
 await json(ctx,'post','/entries',{entry_type:'income',entry_date:prior,amount:'1',category:tag},409);
 await json(cashier,'post','/reopen',{reason:'not authorized'},403);
 const reopened=page.waitForResponse(r=>r.url().endsWith('/cashbook/reopen'));await page.click('#ops-reopen');await reason(page,'E2E reopen');assert((await reopened).ok());
 const history=await json(ctx,'get','/controls');assert(history.closings.some(r=>r.closing_date===prior&&Number(r.counted_cash)-Number(r.expected_cash)===2));assert.equal(history.closed_through,'');
 await page.click('#tab-entry');await page.fill('#cb-date',day);await page.fill('#cb-category',tag);await page.fill('#cb-amount','0');const before=created.length;await page.click('#cb-save');assert.equal(created.length,before);
 for(const width of [1536,768,390]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width);await page.screenshot({path:`artifacts/cashbook-final-${width}.png`,fullPage:true});}
 assert.deepEqual(errors,[]);console.log('PASS real API + browser: pagination, filters, balances, concurrent retries, entry with bill, preview/download, edit/cancel, approve/reject, audit, full CSV/PDF, date-correct reconciliation, discrepancy closing, locked-period rejection, authorized reopen, responsive layouts');
 await cashier.close();
}catch(error){if(activePage){await activePage.screenshot({path:'artifacts/cashbook-e2e-failure.png',fullPage:true}).catch(()=>{});console.error('UI state',await activePage.locator('#cb-page').textContent().catch(()=>''));}throw error;}finally{
 // Financial cleanup uses audited reversals, preserving all evidence.
 if(controls){await json(ctx,'post','/reopen',{reason:tag+' cleanup'}).catch(console.error);for(const id of created){const r=await json(ctx,'get',`/entries/${id}`).catch(()=>null);if(r&&!['void','reversed','reversal'].includes(r.entry.state))await json(ctx,'post',`/entries/${id}/reverse`,{reason:tag+' fixture reversal'}).catch(()=>{});}await json(ctx,'put','/controls',{expense_limit:controls.expense_limit,reason:tag+' restore threshold'}).catch(console.error);}
 if(startingBalance!==undefined){const finalBalance=(await json(ctx,'get','/entries?page_size=1')).summary.closing_balance;assert.equal(Number(finalBalance),Number(startingBalance),'Fixture reversals must restore the original ledger balance');}
 fs.writeFileSync('artifacts/cashbook-e2e-evidence.json',JSON.stringify({tag,checks:evidence.length,requests:evidence,errors},null,2));await browser.close();
}
})().catch(e=>{console.error(e);process.exitCode=1;});
