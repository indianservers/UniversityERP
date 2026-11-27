const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const config={courses:['I','II'],motherTongue:['TELUGU','HINDI'],category:['SC','General'],subCategoryByCategory:{SC:['SC-A','SC-B'],General:[]},medium:['ENGLISH','TELUGU'],firstLanguage:['TELUGU','HINDI'],secondLanguage:['HINDI','TELUGU'],nationality:['INDIAN'],religion:['HINDU'],seatType:['NEW ADMIN','REGULAR'],exams:['WEEKEND EXAMINATIONS'],batches:['Morning','Evening'],setupReadiness:{ready:true}};
let testBrowser;
(async()=>{
 const browser=testBrowser=await chromium.launch(); let passed=0;
 const check=(condition,label)=>{assert.ok(condition,label);passed++;};
 const context=await browser.newContext({viewport:{width:1672,height:1000}});
 const page=await context.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 let saveRequests=[],issueRequests=[],saveMode='fail',issueMode='success',historyMode='empty',configFail=false;
 const requests=[];
 await context.route('**/api/**',async route=>{
  const request=route.request(),u=new URL(request.url()),p=u.pathname.replace('/api','');requests.push(p);let status=200,data={status:'success',data:{}};
  if(p==='/auth/verify')data={role:'admin',username:'test-admin'};
  else if(p==='/admin/currentAcademicYear')data={data:{AcademicYear:'2026-2027'}};
  else if(p==='/admin/setup-readiness')data={data:{ready:true}};
  else if(p==='/addStudent/config'){if(configFail){status=500;data={detail:'Configuration unavailable'};}else data={data:config};}
  else if(p==='/studentDetailedView/filters')data={sections:{I:['A','B'],II:['C']}};
  else if(p==='/school/info')data={data:{school_name:'GOWTHAM EDUCATIONAL INSTITUTIONS'}};
  else if(p==='/drive-documents/capabilities')data={enabled:true,role:'admin',categories:['admission','student_other'],max_bytes:5242880};
  else if(p==='/drive-documents/documents')data={data:[],next_cursor:null};
  else if(p==='/student-certificates')data={certificates:historyMode==='empty'?[]:[{certificate_id:'SC-2026-0001',issued_at:'2026-11-12T10:00:00',status:'issued'}]};
  else if(p==='/student-certificates/issue'){
   issueRequests.push(request.postDataJSON());await new Promise(r=>setTimeout(r,250));
   if(issueMode==='fail'){status=404;data={detail:'Student not found'};}
   else if(issueRequests.slice(0,-1).some(previous=>previous.request_id===request.postDataJSON().request_id))data={reused:true,certificate_id:'SC-2026-0001'};
   else data={certificate_id:'SC-2026-0001',message:'Certificate ID created',certificate:{certificate_id:'SC-2026-0001',stud_id:'000123',stud_name:'Test Student'}};
  }
  else if(p==='/addStudent/save'){
   saveRequests.push(request.postDataJSON());await new Promise(r=>setTimeout(r,250));
   if(saveMode==='network'){await route.abort('failed');return;}
   if(saveMode==='fail'){status=500;data={detail:'Test save failure'};}
   else if(saveMode==='duplicate'){status=409;data={detail:'Student ID already exists'};}
  }
  await route.fulfill({status,json:data});
 });
 await page.goto('http://127.0.0.1:5173/addStudent.html');
 await page.waitForSelector('#addStudentForm',{state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#cw-school-name').textContent.includes('GOWTHAM'));
 check(await page.locator('.erp-breadcrumbs').count()===1,'single breadcrumb');
 check((await page.locator('#cw-school-name').textContent()).includes('GOWTHAM'),'dynamic institution');
 check((await page.locator('.student-ux-meta').textContent()).includes('2026-2027'),'dynamic year');
 check(/\d{4}-\d{2}-\d{2}/.test(await page.locator('.student-ux-meta').textContent()),'dynamic date');
 check(await page.locator('[role=tab]').count()===5,'five tabs');
 check(await page.locator('[role=tabpanel]').count()===5,'five panels');
 check(await page.locator('#StudentPhoto').count()===1,'single photo storage control');
 check(await page.locator('#tab-personal #StudentPhoto').count()===1,'photo moved to personal');
 check(await page.locator('form form').count()===0,'Drive form stays outside student form');
 check(await page.locator('.erp-compact-index__toggle').isVisible(),'existing permission-filtered menu');
 check(await page.locator('#Studdobst').inputValue()==='','no invented birth date');
 check((await page.locator('#Studdojst').inputValue()).length===10,'joining date default retained');
 const original=execFileSync('git',['show','HEAD:frontend/addStudent.html'],{encoding:'utf8'});
 const originalIds=[...original.matchAll(/\b(?:id)="([^"]+)"/g)].map(m=>m[1]);
 for(const id of originalIds){check(await page.locator(`[id="${id}"]`).count()===1,`preserved unique original ID: ${id}`);}
 const requiredBefore=[...original.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"[^>]*\brequired/g)].map(m=>m[1]).sort();
 const requiredNow=await page.locator('#addStudentForm [required]').evaluateAll(els=>els.map(el=>el.id).sort());
 check(JSON.stringify(requiredNow)===JSON.stringify(requiredBefore),'required business fields unchanged');
 await page.locator('#StudName').fill('Test Student');await page.locator('#StudSecondName').fill('Middle');await page.locator('#StudSurName').fill('Surname');
 await page.locator('#StudId').fill('000123');await page.locator('#StudAdmno').fill('000456');
 for(const [id,value] of [['APAAR_Number','000000123456'],['PEN','00000123456'],['Student_Aadhar_Number','012345678901']])await page.locator('#'+id).fill(value);
 await page.locator('#StudCourse').selectOption('II');await page.waitForFunction(()=>document.querySelector('#StudSection').value==='C');
 check(await page.locator('#StudSection').inputValue()==='C','dependent sections');
 await page.locator('#StudCourse').selectOption('I');await page.waitForFunction(()=>document.querySelector('#StudSection').value==='A');
 await page.locator('#StudSection').selectOption('B');
 await page.locator('#Studbloodgroup').selectOption('O+');
 await page.locator('#Studidtmarks1').fill('Mark one');await page.locator('#Studidmarks2').fill('Mark two');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=','base64');
 await page.locator('#StudentPhoto').setInputFiles({name:'student.png',mimeType:'image/png',buffer:png});
 check(await page.locator('#studentPhotoPreview').isVisible(),'photo preview');
 await page.locator('#StudentPhoto').setInputFiles({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(2*1024*1024+1)});
 check((await page.locator('#photoError').textContent()).includes('2 MB'),'oversized photo rejected');
 check(await page.locator('#StudentPhoto').evaluate(el=>el.files.length)===0,'oversized photo excluded from payload');
 await page.locator('#StudentPhoto').setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from('invalid')});
 check((await page.locator('#photoError').textContent()).includes('JPG'),'unsupported type rejected');
 await page.locator('#StudentPhoto').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:png});
 check(await page.locator('#photoError').textContent()==='','photo replacement clears error');
 await page.locator('[data-target=tab-family]').click();
 await page.locator('#StudFatherName').fill('Test Father');await page.locator('#StudMotherName').fill('Test Mother');
 await page.locator('#StudAnnIncome').fill('125000.50');
 check(await page.locator('#insightParents').textContent()==='Complete','parent insight updates');
 check(await page.locator('#insightIncome').textContent()==='125000.50','income insight updates');
 await page.locator('#Studcategory').selectOption('General');
 check(await page.locator('#Studsubcategory').inputValue()==='','empty dependent category');
 await page.locator('#Studcategory').selectOption('SC');
 check(await page.locator('#Studsubcategory option').count()===2,'subcategory dependency');
 await page.locator('#Studsubcategory').selectOption('SC-B');
 await page.locator('#Studmothertongue').selectOption('HINDI');
 check(await page.locator('#insightTongue').textContent()==='HINDI','mother tongue insight updates');
 check(await page.locator('#insightCategory').textContent()==='SC','category insight updates');
 await page.locator('[data-target=tab-contact]').click();
 for(const id of ['Studresdorno','StudresStreet','Studrescity','Studresdist','StudOffdorno','StudOffStreet','StudOffcity','StudOffdist','Studemrgname','Studemrgphysician']) await page.locator('#'+id).fill('Test '+id);
 for(const id of ['StudMobile','Studresphonenumber','StudOffphonenumber','Studemrgnamenumber','Studemrgphysiciannumber']) {await page.locator('#'+id).fill('+91 98765 43210');check(await page.locator('#'+id).getAttribute('type')==='tel',id+' mobile keyboard');}
 await page.locator('#Studemail').fill('bad-email');
 await page.locator('[data-target=tab-academic]').click();await page.locator('#btnSaveStudent').click();
 await page.waitForFunction(()=>document.querySelector('#tab-contact').classList.contains('active'));
 check(await page.locator('#Studemail').evaluate(el=>!el.validity.valid),'invalid email rejected');
 check(await page.locator('#Studemail-validation').textContent()!=='','inline email error');
 check(await page.locator('#Studemail').evaluate(el=>el===document.activeElement),'invalid hidden field revealed and focused');
 check(saveRequests.length===0,'invalid form never saved');
 await page.locator('#Studemail').fill('test@example.com');
 await page.locator('[data-target=tab-academic]').click();
 check(await page.locator('.qualification-empty').isVisible(),'qualification empty state');
 await page.locator('#StudHostler').check();await page.locator('#Studprivate').check();
 await page.locator('#StudprevInstituteName').fill('Previous School');await page.locator('#StudPrevInstitueclassstudied').fill('UKG');
 await page.locator('#btnAddAcademic').click();
 check(await page.locator('#academicTbody tr').count()===1,'qualification added');
 check(!await page.locator('.qualification-empty').isVisible(),'qualification empty state hidden');
 for(const [cl,v] of [['qual','UKG'],['board','State Board'],['year','2025'],['marks','95'],['class','95%']])await page.locator('.acad-'+cl).fill(v);
 await page.locator('.acad-marks').fill('96');
 check(await page.locator('.acad-marks').inputValue()==='96','qualification edited');
 page.once('dialog',dialog=>dialog.dismiss());await page.locator('.btn-row-remove').click();
 check(await page.locator('#academicTbody tr').count()===1,'qualification removal cancellation');
 await page.locator('#btnAddAcademic').click();await page.locator('#academicTbody tr:last-child .btn-row-remove').click();
 check(await page.locator('#academicTbody tr').count()===1,'empty qualification removed');
 await page.locator('#StudRemarks').fill('Keep these remarks on failure');
 await page.locator('[data-target=tab-personal]').click();
 check(await page.locator('#StudName').inputValue()==='Test Student','tab navigation retains data');
 await page.locator('#Studdobst').fill('2099-01-01');await page.locator('#btnSaveStudent').click();
 check(await page.locator('#Studdobst').evaluate(el=>el.validity.rangeOverflow),'future birth date rejected');
 await page.locator('#Studdobst').fill('2018-06-12');
 await page.locator('[data-target=tab-personal]').focus();await page.keyboard.press('ArrowRight');
 check(await page.locator('[data-target=tab-family]').getAttribute('aria-selected')==='true','arrow key navigation');
 await page.keyboard.press('End');check(await page.locator('[data-target=tab-certificates]').getAttribute('aria-selected')==='true','End key navigation');
 await page.keyboard.press('Home');check(await page.locator('[data-target=tab-personal]').getAttribute('aria-selected')==='true','Home key navigation');
 await page.locator('#btnSaveStudent').click();
 await page.evaluate(()=>document.querySelector('#addStudentForm').dispatchEvent(new Event('submit',{cancelable:true})));
 await page.waitForFunction(()=>document.querySelector('#statusMsg').textContent.includes('Test save failure'));
 check(saveRequests.length===1,'repeated submission blocked');
 const payload=saveRequests[0];
 check(payload.StudId==='000123'&&payload.StudAdmno==='000456','student identity leading zeros');
 check(payload.APAAR_Number==='000000123456'&&payload.PEN==='00000123456','APAAR and PEN leading zeros');
 check(payload.Student_Aadhar_Number==='012345678901','Aadhaar leading zeros');
 check(payload.StudAnnIncome===125000.5,'numeric income payload');
 check(payload.StudHostler===1&&payload.Studprivate===1,'checkbox payload mappings');
 check(payload.Studsubcategory==='SC-B','dependent category payload');
 check(payload.AcademicDetails[0].TotalMarks==='96'&&payload.AcademicDetails[0].Qualification==='UKG','qualification payload');
 check(payload.PhotoBase64.startsWith('data:image/png;base64,'),'existing base64 photo payload');
 const source=execFileSync('git',['show','HEAD:frontend/addStudent.js'],{encoding:'utf8'});
 const oldPayload=source.slice(source.indexOf('const payload = {'),source.indexOf('await apiClient.post(admissionLeadId'));
 const keys=[...oldPayload.matchAll(/\b([A-Za-z][A-Za-z0-9_]*)\s*:/g)].map(m=>m[1]);
 check(keys.every(key=>Object.hasOwn(payload,key))&&Object.keys(payload).length===keys.length,'save contract unchanged');
 check(await page.locator('#StudName').inputValue()==='Test Student','failure preserves personal fields');
 check(!await page.locator('#btnSaveStudent').isDisabled(),'save enabled after failure');
 saveMode='duplicate';await page.locator('[data-target=tab-academic]').click();await page.locator('#btnSaveStudent').click();
 await page.waitForSelector('#duplicate-student-warning:not(.hidden)');
 check(await page.locator('#tab-personal').isVisible(),'duplicate identity shows personal tab');
 check(await page.locator('#StudId').evaluate(el=>el===document.activeElement),'duplicate identity focus');
 await page.locator('#StudId').fill('000124');
 check(!await page.locator('#duplicate-student-warning').isVisible(),'duplicate warning clears on correction');
 page.once('dialog',dialog=>dialog.dismiss());await page.locator('#btnResetStudent').click();
 check(await page.locator('#StudName').inputValue()==='Test Student','reset confirmation preserves values when cancelled');
 await page.locator('[data-target=tab-certificates]').click();await page.waitForFunction(()=>document.querySelector('#certificateStatus').textContent==='No certificates issued');
 check(await page.locator('#certificateCount').textContent()==='0','actual empty certificate history');
 await page.locator('#certReason').fill('Scholarship');
 // LAN deployments may serve HTTP without randomUUID; cryptographic fallback remains available.
 await page.evaluate(()=>{crypto.randomUUID=undefined;});
 await page.locator('#btnIssueCertificate').click();await page.evaluate(()=>document.querySelector('#btnIssueCertificate').click());
 await page.waitForFunction(()=>document.querySelector('#certIssueResult').textContent.includes('SC-2026-0001'));
 check(issueRequests.length===1,'certificate repeated click blocked');
 check(issueRequests[0].stud_id==='000124'&&issueRequests[0].reason==='Scholarship','certificate existing contract');
 check(issueRequests[0].request_id.length>=16,'existing server idempotency key');
 await page.locator('#btnIssueCertificate').click();await page.waitForTimeout(350);
 check(issueRequests.length===2&&issueRequests[0].request_id===issueRequests[1].request_id,'same request reuses ID for safe retry');
 check(await page.locator('#btnPrintStudyCertificate').isVisible(),'study certificate print retained after idempotent retry');
 const popupPromise=page.waitForEvent('popup');await page.locator('#btnPrintStudyCertificate').click();const popup=await popupPromise;
 await popup.waitForLoadState();check((await popup.locator('body').textContent()).includes('Test Student'),'study certificate populated from server snapshot');await popup.close();
 historyMode='issued';await page.locator('#refreshCertificateActivity').click();await page.waitForFunction(()=>document.querySelector('#certificateCount').textContent==='1');
 check(await page.locator('#certificateStatus').textContent()==='issued','actual certificate status');
 check(await page.locator('#certificateLast').textContent()!=='—','actual certificate date');
 issueMode='fail';await page.locator('#certReason').fill('Another reason');await page.locator('#btnIssueCertificate').click();await page.waitForTimeout(350);
 check(!await page.locator('#btnIssueCertificate').isDisabled(),'issuance failure unlocks button');
 check(await page.locator('#registration-documents .drive-doc-panel').count()===1,'single Drive integration');
 check(await page.locator('#registration-documents .drive-doc-upload').isVisible(),'Drive upload capability retained');
 await page.locator('#registration-documents [data-refresh]').click();
 check(requests.includes('/drive-documents/documents'),'Drive retrieval retained');
 const configCalls=requests.filter(p=>p==='/addStudent/config').length;
 fs.mkdirSync('artifacts/student-registration',{recursive:true});
 for(const width of [1672,1024,768,390,320]){
  await page.setViewportSize({width,height:950});
  for(const tab of ['personal','family','contact','academic','certificates']){
   await page.locator(`[data-target=tab-${tab}]`).click();await page.waitForTimeout(200);
   check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${width}px ${tab}: no page overflow`);
   check(await page.locator('#btnSaveStudent').isVisible(),`${width}px ${tab}: save accessible`);
   if(width===1672||width===390)await page.screenshot({path:`artifacts/student-registration/${tab}-${width}.png`,fullPage:true,style:'#toast-container { visibility: hidden; }'});
  }
 }
 check(requests.filter(p=>p==='/addStudent/config').length===configCalls,'tab changes do not reload config');
 await page.setViewportSize({width:1672,height:950});
 await page.evaluate(()=>document.body.className='student-registration theme-ocean');
 check(await page.locator('#StudName').evaluate(el=>getComputedStyle(el).color!=='rgb(23, 32, 51)'),'theme variable integration');
 await page.screenshot({path:'artifacts/student-registration/theme-ocean.png',fullPage:true});
 check(errors.length===0,'no JavaScript page errors: '+errors.join(', '));
 // Search continues to use the existing results route.
 await page.locator('#student-global-search-input').fill('000123');
 page.once('dialog',dialog=>dialog.accept());await page.locator('#student-global-search-btn').click();
 await page.waitForURL('**/SearchStudent.html?q=000123');check(true,'search preserves existing route');
 // A successful create still uses the original endpoint and clears unload protection.
 saveMode='network';
 const success=await context.newPage();await success.goto('http://127.0.0.1:5173/addStudent.html');
 await success.waitForSelector('#addStudentForm',{state:'visible'});
 for(const [id,v] of [['StudName','Success Test'],['StudId','000999'],['StudAdmno','000888']])await success.locator('#'+id).fill(v);
 await success.locator('#btnSaveStudent').click();await success.waitForFunction(()=>document.querySelector('#statusMsg').textContent.includes('Saved locally'));
 check(await success.locator('#StudName').inputValue()==='Success Test','network failure retains data');
 check((await success.locator('#statusMsg').textContent()).includes('awaiting database sync'),'offline queue provides accurate pending feedback');
 check(await success.locator('#btnSaveStudent').isDisabled(),'offline queue blocks duplicate submission');
 saveMode='success';
 await success.evaluate(async()=>{const {flushOfflineWriteQueue}=await import('/common/common.js');await flushOfflineWriteQueue({force:true});});
 await success.waitForFunction(()=>document.querySelector('#statusMsg').textContent==='Student saved successfully.');
 check(await success.locator('#btnSaveStudent').isDisabled(),'successful save remains locked until navigation');
 check(saveRequests.at(-1).StudId==='000999','successful queued create uses existing save contract');
 // A fresh online create still reports success directly.
 await success.goto('http://127.0.0.1:5173/addStudent.html');await success.waitForSelector('#addStudentForm',{state:'visible'});
 for(const [id,v] of [['StudName','Online Test'],['StudId','001000'],['StudAdmno','000889']])await success.locator('#'+id).fill(v);
 await success.locator('#btnSaveStudent').click();await success.waitForFunction(()=>document.querySelector('#statusMsg').textContent==='Student saved successfully.');
 check(saveRequests.at(-1).StudId==='001000','online create uses existing save endpoint');
 let unloadDialog=false;success.on('dialog',async dialog=>{unloadDialog=true;await dialog.accept();});
 await success.goto('http://127.0.0.1:5173/addStudent.html');check(!unloadDialog,'saved form clears unsaved-change warning');
 await context.close();
 // Separate setup-blocker regression; no backend mutations are made.
 config.setupReadiness={ready:false,can_add_students:false,missing:['Configure classes']};
 const blocked=await browser.newPage();await blocked.route('**/api/**',async route=>{
  const p=new URL(route.request().url()).pathname;let data={data:{},status:'success'};
  if(p.endsWith('/auth/verify'))data={role:'admin'};
  else if(p.endsWith('/addStudent/config'))data={data:config};
  else if(p.endsWith('/admin/currentAcademicYear'))data={data:{AcademicYear:'2026-2027'}};
  else if(p.endsWith('/admin/setup-readiness'))data={data:{ready:true}};
  else if(p.endsWith('/studentDetailedView/filters'))data={sections:{I:['A']}};
  else if(p.endsWith('/drive-documents/capabilities'))data={enabled:false,role:'parent'};
  await route.fulfill({json:data});
 });await blocked.goto('http://127.0.0.1:5173/addStudent.html');await blocked.waitForSelector('.student-setup-blocker');
 check(await blocked.locator('#btnSaveStudent').isDisabled(),'setup blocker save permission preserved');
 check(!await blocked.locator('.drive-doc-upload').isVisible(),'Drive role permission preserved');
 await browser.close();
 fs.writeFileSync('artifacts/student-registration/check-results.json',JSON.stringify({passed,pageErrors:errors,saveRequests:saveRequests.length,issueRequests:issueRequests.length,mode:'Mocked APIs; no live database writes'},null,2));
 console.log(`${passed} registration checks passed. Mocked APIs; no live database writes.`);
})().catch(async e=>{console.error(e);await testBrowser?.close();process.exitCode=1});
