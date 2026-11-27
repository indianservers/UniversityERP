// Browser acceptance against the real, isolated QA backend. No financial writes/messages.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const base=process.env.FEE_INTELLIGENCE_UI||'http://127.0.0.1:5173',backend='http://127.0.0.1:8048';
const out=path.resolve('artifacts/fee-intelligence-qa');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch(),checks=[],errors=[],writes=[];let snapshots=0;
 const check=(name,condition)=>{assert(condition,name);checks.push(name);};
 try{
 const context=await browser.newContext({viewport:{width:1672,height:1000},acceptDownloads:true});
 const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));
 check('isolated QA authentication',(await context.request.post(backend+'/api/auth/login',{data:{username:'qa_admin',password:manifest.password}})).ok());
 await context.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');});
 let failureMode=false;
 await context.route('**/api/**',async route=>{const u=new URL(route.request().url());if(u.pathname.includes('fee-intelligence/snapshot')){snapshots++;if(failureMode)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'Acceptance test: snapshot unavailable'})});}if(route.request().method()!=='GET'&&!/auth|logs|telemetry|events/.test(u.pathname))writes.push(u.pathname);u.port='8048';const response=await route.fetch({url:u.toString()});await route.fulfill({response});});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error'&&!message.text().includes('503'))errors.push(message.text());});
 await page.goto(base+'/FeeIntelligence.html');await page.locator('.fi-kpi').first().waitFor();
 const kpis=await page.locator('.fi-kpi strong').allTextContents();check('real current-session demand rendered',kpis[0]==='₹74,53,060.00');
 const initialSnapshots=snapshots;
 await page.locator('[data-action=load-preset]').click();check('load without a preset gives honest feedback',(await page.locator('#fi-toast').textContent()).includes('No saved filter preset'));
 const tabs=[['executive','Executive Command Center'],['revenue','Revenue Intelligence'],['recovery','Collections & Recovery'],['heads','Fee Head Analytics'],['audit','Transactional Audit Grid']];
 for(const [key,label] of tabs){
  await page.getByRole('tab',{name:label,exact:true}).click();if(key==='audit')await page.locator('.ag-row').first().waitFor();
  check(key+' correct heading',await page.locator('#fi-title').textContent()===label);
  check(key+' selected tab state',await page.locator('#fi-tab-'+key).getAttribute('aria-selected')==='true');
  for(let index=0;index<await page.locator('.fi-kpi').count();index++){
   await page.locator('.fi-kpi').nth(index).click();await page.locator('#fi-dialog[open]').waitFor();
   check(key+' KPI '+index+' supporting detail opens',(await page.locator('#fi-dialog-content').textContent()).trim().length>20);
   await page.locator('#fi-dialog [data-action=close-dialog]').click();
  }
  await page.screenshot({path:path.join(out,key+'-desktop.png'),fullPage:true});
 }
 check('tabs reuse one ledger snapshot',snapshots===initialSnapshots);
 // Every new intelligence action opens evidence or actual supporting accounts.
 await page.locator('[data-action=insights]').first().click();
 const evidenceCount=await page.locator('#fi-dialog [data-insight-index]').count();check('expanded intelligence contains actionable findings',evidenceCount>=5);
 for(let index=0;index<evidenceCount;index++){
  await page.locator('#fi-dialog [data-insight-index]').nth(index).click();check('intelligence evidence '+index+' includes rule and period',(await page.locator('#fi-dialog-content').textContent()).includes('as of')&&(await page.locator('#fi-dialog-content').textContent()).includes('Financial source records remain unchanged'));
  await page.locator('#fi-dialog [data-action=close-dialog]').click();await page.locator('[data-action=insights]').first().click();
 }
 const insightDrills=await page.locator('#fi-dialog [data-drill]').evaluateAll(elements=>elements.map(e=>e.dataset.drill));
 for(const drill of insightDrills){await page.locator('#fi-dialog [data-drill="'+drill+'"]').first().click();check(drill+' intelligence opens real source rows',await page.locator('#fi-dialog .fi-table tbody tr').count()>0);await page.locator('#fi-dialog [data-action=close-dialog]').click();await page.locator('[data-action=insights]').first().click();}
 await page.locator('#fi-dialog [data-action=close-dialog]').click();
 await page.getByRole('tab',{name:'Collections & Recovery',exact:true}).click();await page.locator('[data-student]').first().click();
 const studentIDs=await page.locator('#fi-dialog .fi-table tbody tr td:first-child').allTextContents();check('recovery student drilldown deduplicates identities',new Set(studentIDs).size===1);await page.locator('#fi-dialog [data-action=close-dialog]').click();
 await page.locator('.fi-more-filters>summary').click();await page.locator('[name=from]').fill('2026-11-09');await page.locator('[name=to]').fill('2026-11-01');
 const priorScope=await page.locator('#fi-scope-text').textContent();await page.getByRole('button',{name:'Apply Filters',exact:true}).click();check('invalid date range is rejected',(await page.locator('#fi-status').textContent()).includes('on or before'));check('invalid dates retain prior computed scope',await page.locator('#fi-scope-text').textContent()===priorScope);await page.locator('[data-action=reset]').first().click();

 await page.getByRole('tab',{name:'Revenue Intelligence',exact:true}).click();await page.locator('#fi-comparison').scrollIntoViewIfNeeded();
 await page.waitForTimeout(350);const point=await page.locator('#fi-comparison').evaluate(element=>{const chart=Chart.getChart(element),point=chart.getDatasetMeta(0).data[0].getCenterPoint(),rect=element.getBoundingClientRect();return{x:rect.x+point.x,y:rect.y+point.y};});await page.mouse.click(point.x,point.y);await page.locator('#fi-dialog[open]').waitFor();check('chart segment opens supporting records',await page.locator('#fi-dialog[open]').isVisible());await page.locator('#fi-dialog [data-action=close-dialog]').click();
 // Keyboard tabs and group drilldowns.
 await page.locator('#fi-tab-audit').focus();await page.keyboard.press('Home');check('Home keyboard selects first tab',await page.locator('#fi-title').textContent()===tabs[0][1]);
 await page.keyboard.press('ArrowRight');check('ArrowRight changes tab',await page.locator('#fi-title').textContent()===tabs[1][1]);
 await page.locator('[data-group]').first().click();check('segment supporting data visible',await page.locator('#fi-dialog[open] .fi-table tbody tr').count()>0);const supporting=page.waitForEvent('download');await page.locator('[data-action=export-supporting]').click();await (await supporting).saveAs(path.join(out,'supporting.csv'));check('supporting records export',fs.statSync(path.join(out,'supporting.csv')).size>100);await page.locator('[data-apply-group]').click();check('segment applies without request',snapshots===initialSnapshots);
 // Searchable multi-select, dependent filters and saved scope.
 await page.locator('[data-action=reset]').first().click();await page.locator('#course + .fi-select summary').click();
 const options=page.locator('#course + .fi-select [data-multi]');await page.locator('#course + .fi-select [data-option-search]').fill('Class 6');check('dropdown searches options',await options.filter({visible:true}).count()===1);
 await page.locator('#course + .fi-select [data-multi][data-value="Class 6"]').click();
 check('course choice updates dependent sections',await page.locator('#section option').count()>1);
 await page.getByRole('button',{name:'Apply Filters',exact:true}).click();check('scope reflects selected course',(await page.locator('#fi-scope-text').textContent()).includes('students'));
 await page.locator('[data-action=save-preset]').click();await page.locator('[data-action=reset]').first().click();await page.locator('[data-action=load-preset]').click();await page.waitForFunction(()=>document.querySelector('#course').selectedOptions[0]?.value==='Class 6');
 check('saved course restored',await page.locator('#course').inputValue()==='Class 6');
 await page.locator('[data-action=reset]').first().click();
 await page.locator('#fi-search').fill('NO-SUCH-STUDENT-ACCEPTANCE');await page.getByRole('button',{name:'Apply Filters',exact:true}).click();check('empty result never fabricates revenue',(await page.locator('.fi-kpi strong').first().textContent()).includes('0.00'));
 await page.locator('[data-action=reset]').first().click();
 for(const action of ['policy','schedule','insights']){await page.locator('[data-action='+action+']').first().click();check(action+' dialog works',await page.locator('#fi-dialog[open]').isVisible());await page.locator('#fi-dialog [data-action=close-dialog]').click();}
 await page.locator('[data-action=focus-search]').click();check('header search focuses filter',await page.locator('#fi-search').evaluate(e=>document.activeElement===e));
 // Export all three formats and verify they contain real current-scope rows.
 for(const format of ['csv','xlsx','pdf']){
  await page.locator('#fi-export-menu summary').click();const pending=page.waitForEvent('download');await page.locator('[data-export='+format+']').first().click();const dl=await pending;const target=path.join(out,'export.'+format);await dl.saveAs(target);check(format+' downloadable',fs.statSync(target).size>100);
  if(format==='csv'){const csv=fs.readFileSync(target,'utf8');check('CSV contains actual financial policy and scope',csv.includes('fee-ledger-paise-v1')&&csv.includes('2026-27'));check('CSV contains real student data',csv.includes('Class 6'));}
  if(format==='xlsx'){const XLSX=require('../frontend/node_modules/xlsx');const wb=XLSX.readFile(target);check('Excel includes ledger and scope sheets',wb.SheetNames.includes('Ledger')&&wb.SheetNames.includes('Scope & policy'));const rows=XLSX.utils.sheet_to_json(wb.Sheets.Ledger);const sourceAccounts=JSON.parse(fs.readFileSync(path.join(out,'snapshot.json'))).accounts.filter(a=>a.active);check('Excel account count matches real snapshot',rows.length===sourceAccounts.length);check('Excel demand sums exactly to real source ledger',rows.reduce((sum,row)=>sum+Math.round(row['Net demand (INR)']*100),0)===sourceAccounts.reduce((sum,row)=>sum+row.net,0));check('Excel collections sum exactly to real source ledger',rows.reduce((sum,row)=>sum+Math.round(row['Net collected (INR)']*100),0)===sourceAccounts.reduce((sum,row)=>sum+row.paid,0));}
  if(format==='pdf')check('PDF signature valid',fs.readFileSync(target).subarray(0,5).toString()==='%PDF-');
 }
 await page.evaluate(()=>{window.__printed=false;window.print=()=>window.__printed=true;});await page.locator('#fi-export-menu summary').click();await page.locator('[data-action=print]').click();check('Print produces scoped report',await page.evaluate(()=>window.__printed&&document.querySelectorAll('#fi-print-report tbody tr').length>100));
 await page.getByRole('tab',{name:tabs[4][1],exact:true}).click();await page.locator('.ag-row').first().waitFor();
 const gridCount=await page.locator('#fi-grid-count').textContent();check('audit uses transaction lines, not balances',gridCount.startsWith('453 rows'));
 await page.locator('.fi-kpi').first().click();await page.locator('[data-action=open-audit]').click();check('supporting records navigate to audit without reload',await page.locator('#fi-title').textContent()===tabs[4][1]);await page.locator('.ag-row').first().waitFor();
 // Community column filters, visibility and selection.
 await page.locator('[data-action=export-selected]').click();check('empty selection export gives feedback without false success',(await page.locator('#fi-toast').textContent()).includes('Select at least one visible'));await page.locator('[data-action=review-selected]').click();check('empty inspection selection gives feedback',(await page.locator('#fi-toast').textContent()).includes('Select a record'));
 const nameFilter=page.locator('.ag-floating-filter-input input').nth(1);await nameFilter.fill('Aarav');await page.waitForTimeout(600);check('column filter reduces row set',!(await page.locator('#fi-grid-count').textContent()).startsWith('453 rows'));
 await page.locator('[data-action=clear-grid]').click();
 await page.locator('.fi-grid-tools details summary').click();const checkbox=page.locator('[data-column="mobile"]');await checkbox.uncheck();check('column visibility checkbox updates',!await checkbox.isChecked());await checkbox.check();await page.locator('.fi-grid-tools details summary').click();
 await page.locator('.ag-header-cell[role="columnheader"][col-id="amount"]').click();await page.locator('.ag-header-cell[role="columnheader"][col-id="name"]').click({modifiers:['Shift']});check('multiple column sorting available',await page.locator('.ag-header-cell-sorted-asc,.ag-header-cell-sorted-desc').count()>=2);
 await page.locator('[data-action=clear-grid]').click();await page.locator('.ag-selection-checkbox input').first().check();
 const selectedDownload=page.waitForEvent('download');await page.locator('[data-action=export-selected]').click();await (await selectedDownload).saveAs(path.join(out,'selected.csv'));check('selection exports only selected record',fs.readFileSync(path.join(out,'selected.csv'),'utf8').split('\r\n').length===13);
 await page.locator('[data-action=review-selected]').click();check('selection opens inspector',await page.locator('#fi-inspector').isVisible());
 for(const tab of ['timeline','receipts','audit','details']){await page.locator('[data-inspect-tab='+tab+']').click();check('inspector '+tab+' content visible',(await page.locator('#fi-inspector').textContent()).length>100);}
 await page.locator('[data-inspect-tab=receipts]').click();if(await page.locator('[data-receipt]').count()){await page.locator('[data-receipt]').first().click();check('receipt lines open in-place',await page.locator('#fi-dialog[open]').isVisible());await page.locator('#fi-dialog [data-action=close-dialog]').click();}
 const inspectorDownload=page.waitForEvent('download');await page.locator('[data-action=export-inspector]').click();await (await inspectorDownload).saveAs(path.join(out,'inspected.csv'));check('inspected record downloadable',fs.statSync(path.join(out,'inspected.csv')).size>100);
 await page.locator('[data-action=close-inspector]').click();
 for(const view of ['exceptions','refunds','balances','all']){await page.locator('#fi-audit-view').selectOption(view);await page.waitForTimeout(100);check('audit '+view+' mode renders',(await page.locator('#fi-grid-count').textContent()).includes('rows'));}
 // Both original fee structure modes remain available with the same totals.
 await page.locator('[name=structure]').selectOption('AllInOneRow');await page.getByRole('button',{name:'Apply Filters',exact:true}).click();await page.locator('#fi-audit-view').selectOption('balances');await page.waitForTimeout(100);check('multi-head balance pivot is per student',(await page.locator('#fi-grid-count').textContent()).startsWith('202 rows'));
 for(const theme of ['ag-theme-alpine','ag-theme-quartz-dark','ag-theme-alpine-dark','ag-theme-balham-dark','ag-theme-quartz']){await page.locator('#grid-theme').selectOption(theme);check('grid theme '+theme,await page.locator('#fee-grid').evaluate((e,t)=>e.classList.contains(t),theme));}
 // Tablet and phone checks across every tab, including full school names and values.
 for(const width of [768,390,320]){
  await page.setViewportSize({width,height:844});
  for(const [key,label]of tabs){await page.getByRole('tab',{name:label,exact:true}).click();if(key==='audit'){if(width<=600)await page.locator('#fi-audit-mobile .fi-mobile-row').first().waitFor();else await page.locator('.ag-row').first().waitFor();}
   check(`${key} ${width}px no horizontal page overflow`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const fits=await page.locator('.fi-kpi strong').evaluateAll(elements=>elements.every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;}));check(`${key} ${width}px currency text visible`,fits);
   if(width===390)await page.screenshot({path:path.join(out,key+'-mobile.png'),fullPage:true});
  }
 }
 await page.setViewportSize({width:390,height:844});await page.getByRole('tab',{name:tabs[4][1],exact:true}).click();await page.locator('#fi-audit-mobile .fi-mobile-row').first().waitFor();
 await page.locator('[data-action=mobile-next]').click();check('mobile pagination advances',(await page.locator('.fi-mobile-pager').textContent()).includes('2 /'));
 await page.locator('[data-action=mobile-prev]').click();await page.locator('#fi-mobile-sort').selectOption('amount');check('mobile sort selector works',await page.locator('#fi-mobile-sort').inputValue()==='amount');
 await page.locator('[data-mobile-select]').first().check();await page.waitForTimeout(200);check('mobile row selection works',(await page.locator('#fi-grid-count').textContent()).includes('1 selected'));const mobileDownload=page.waitForEvent('download');await page.locator('[data-action=export-selected]').click();await (await mobileDownload).saveAs(path.join(out,'mobile-selected.csv'));check('mobile selected records export',fs.statSync(path.join(out,'mobile-selected.csv')).size>100);await page.locator('#fi-audit-mobile [data-row]').first().click();check('mobile record inspection visible',await page.locator('#fi-inspector').isVisible());await page.keyboard.press('Escape');check('Escape closes inspector',!await page.locator('#fi-inspector').isVisible());
 await page.locator('#fi-filter-toggle').click();check('mobile filters collapse',!await page.locator('#fi-filter-fields').isVisible());await page.locator('[data-action=focus-search]').click();check('mobile header search expands filters',await page.locator('#fi-filter-fields').isVisible());
 // Failed refresh does not replace a good snapshot with false zero values.
 failureMode=true;await page.locator('[data-action=save-preset]').click();await page.locator('[data-action=load-preset]').click();await page.locator('#fi-status[data-kind=error]').waitFor();check('failed preset fetch never announces applied success',!(await page.locator('#fi-toast').textContent()).includes('preset applied'));await page.locator('[data-action=refresh]').first().click();await page.locator('#fi-status[data-kind=error]').waitFor();check('failed refresh explains retained snapshot',(await page.locator('#fi-status').textContent()).includes('previous snapshot remains'));
 const failedPage=await context.newPage();await failedPage.goto(base+'/FeeIntelligence.html');await failedPage.getByText('No financial totals loaded',{exact:true}).waitFor();check('initial API failure shows no fabricated KPIs',await failedPage.locator('.fi-kpi').count()===0);await failedPage.close();
 check('analytics made no financial writes or message sends',writes.length===0);
 check('no browser JavaScript / grid errors',errors.length===0);
 const report={passed:checks.length,failed:0,checks,errors,financialWrites:writes,snapshotRequests:snapshots};fs.writeFileSync(path.join(out,'browser-tests.json'),JSON.stringify(report,null,2));console.log({passed:checks.length,errors,snapshotRequests:snapshots});
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
