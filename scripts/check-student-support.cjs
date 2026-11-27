const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try {
  const page=await browser.newPage(); const errors=[]; let saved=null; let records=[]; let history=[];
  page.on('dialog',dialog=>dialog.accept());
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.log('Browser console:',m.text());});
  await page.route('**/api/**',async route=>{
   const url=new URL(route.request().url()),p=url.pathname,method=route.request().method(); let body={status:'success'};
   if(p.endsWith('/auth/verify'))body={username:'qa',role:'admin'};
   else if(p.endsWith('/admin/setup-readiness'))body={data:{ready:true}};
   else if(p.endsWith('/studentDetailedView/filters'))body={status:'success',courses:['6'],sections:{'6':['A']}};
   else if(p.endsWith('/studentDetailedView/students'))body={status:'success',data:[{Stud_ID:'S1',Stud_Name:'Student One',Course:'6',Section:'A'}]};
   else if(p.includes('/studentDetailedView/profile/'))body={status:'success',data:{personal:{Stud_ID:'S1',Stud_Name:'Student One',Course:'6',Section:'A'},academic:[],attendance:{percentage:90,months:[],monthly_groups:[],absent_dates:[]},marks:[],fees_summary:{},fee_transactions:[],fee_structures:[],complaints:[],parent_engagement:{contacts:[],grievances:[],support_records:records.filter(r=>!r.deleted_at&&!r.archived_at)}}};
   else if(p.includes('/wellbeing/health/'))body={status:'success',data:{profile:{},vaccinations:[],sickroom_visits:[]}};
   else if(p.includes('/marks/student-all-exams'))body={status:'success',data:[]};
   else if(p.endsWith('/grievances/filters'))body={data:{courses:['6'],sections:{'6':['A']},staff:['teacher1']}};
   else if(p.endsWith('/grievances/tickets'))body={tickets:[{id:7,stud_id:'S1',title:'Academic support',description:'Review fractions',status:'open',assigned_to:'teacher1'}]};
   else if(p.includes('/student-support/records')){
    const match=p.match(/records\/(\d+)(?:\/(\w+))?$/),tail=match?.[2];
    let r=records.find(r=>r.id===Number(match?.[1]));
    const audit=action=>history.unshift({id:history.length+1,action,actor:'qa',created_at:'2026-11-06T10:00:00',snapshot:{...r}});
    if(tail==='history')body={history};
    else if(tail==='archive'||tail==='restore'||method==='DELETE'){
      r.version++; if(tail==='archive')r.archived_at='2026-11-06T10:00:00';
      else if(tail==='restore'){r.archived_at=null;r.deleted_at=null;}
      else r.deleted_at='2026-11-06T10:00:00';
      audit(tail==='archive'?'archived':tail==='restore'?'restored':'deleted');body={status:'success',record_id:r.id,version:r.version};
    }else if(method==='POST'||method==='PUT'){
      saved=route.request().postDataJSON(); r={...saved,id:1,version:method==='POST'?1:r.version+1,student_name:'Student One',course:'6',section:'A',archived_at:null,deleted_at:null};
      records=[r];audit(method==='POST'?'created':'updated');body={status:'success',record_id:r.id,version:r.version};
    }else if(match)body={record:r};
    else{
      const scope=url.searchParams.get('scope')||'active';
      body={records:records.filter(r=>scope==='deleted'?r.deleted_at:scope==='archived'?r.archived_at&&!r.deleted_at:!r.archived_at&&!r.deleted_at).filter(r=>!url.searchParams.get('priority')||r.priority===url.searchParams.get('priority'))};
    }
   }
   await route.fulfill({json:body});
  });
  await page.goto('http://127.0.0.1:5179/StudentSupport.html?stud_id=S1&grievance_id=7');
  await page.locator('[name="grievance_id"]').selectOption('7');
  await page.locator('#support-editor [name="title"]').fill('Term review <script>');
  await page.locator('#support-editor [name="teacher"]').fill('teacher1');
  await page.locator('#support-editor [name="start_time"]').fill('09:00');
  await page.locator('#support-editor [name="priority"]').selectOption('high');
  await page.locator('#support-editor [name="parent_response"]').selectOption('confirmed');
  await page.locator('#support-editor [name="attendance"]').selectOption('present');
  await page.locator('#support-editor [name="acknowledged_by"]').fill('Parent One');
  await page.locator('#support-editor [name="acknowledged_on"]').fill('2026-11-06');
  await page.locator('#support-editor [name="parent_rating"]').selectOption('5');
  await page.locator('#support-editor [name="internal_notes"]').fill('PRIVATE STAFF NOTE');
  await page.locator('#support-editor [name="parent_summary"]').fill('Agreed practice plan');
  await page.locator('#support-template').selectOption('academic');
  assert.match(await page.locator('#support-editor [name="agenda"]').inputValue(),/subject performance/);
  await page.locator('#support-add-contact').click();
  await page.locator('[data-contact="notes"]').fill('Parent confirmed appointment');

  await page.locator('#support-editor [name="student_feedback"]').fill('Help with fractions');
  await page.locator('#support-add-action').click();
  await page.locator('[data-field="text"]').fill('Fractions worksheet');
  await page.locator('[data-field="owner"]').fill('teacher1');
  await page.locator('[data-field="due_date"]').fill('2026-01-01');
  await page.locator('#support-save').click();
  await page.waitForFunction(()=>document.getElementById('support-message').textContent.includes('Saved'));
  assert.match(await page.locator('#support-counts').innerText(), /1 overdue actions/);
  await page.locator('#support-filters [name="view"]').selectOption('overdue');
  assert.equal(await page.locator('[data-edit="1"]').count(),1);
  assert.equal(saved.stud_id,'S1');assert.equal(saved.grievance_id,7);assert.equal(saved.actions[0].owner,'teacher1');assert.equal(saved.contacts[0].notes,'Parent confirmed appointment');assert.equal(saved.parent_rating,5);
  assert.equal(await page.locator('#support-records script').count(),0);
  await page.locator('#support-group').selectOption('teacher');
  assert.match(await page.locator('#support-groups').innerText(),/teacher1/);
  await page.locator('[data-edit="1"]').click();
  await page.waitForFunction(()=>document.getElementById('support-editor-title').textContent.includes('Update record'));
  assert.equal(await page.locator('#support-editor [name="student_feedback"]').inputValue(),'Help with fractions');
  await page.locator('.support-contact button').click();
  await page.locator('[data-field="status"]').selectOption('completed');
  await page.locator('#support-save').click();
  await page.waitForFunction(()=>document.getElementById('support-message').textContent.includes('Add an outcome'));
  await page.locator('[data-field="outcome"]').fill('Reviewed worksheet');
  await page.locator('#support-save').click();
  await page.waitForFunction(()=>document.getElementById('support-message').textContent.includes('Saved'));
  assert.equal(saved.actions[0].outcome,'Reviewed worksheet');
  assert.deepEqual(saved.contacts,[]);
  await page.locator('#support-filters [name="view"]').selectOption('all');
  await page.locator('#support-filters [name="priority"]').selectOption('urgent');
  await page.locator('#support-filters button').click();
  await page.waitForFunction(()=>document.getElementById('support-records').textContent.includes('No matching records'));
  await page.locator('#support-filters [name="priority"]').selectOption('high');
  await page.locator('#support-filters button').click();
  await page.locator('[data-summary="1"]').click();
  assert.match(await page.locator('#support-summary-body').innerText(),/Agreed practice plan/);
  assert.doesNotMatch(await page.locator('#support-summary-body').innerText(),/PRIVATE STAFF NOTE/);
  await page.evaluate(()=>{window.print=()=>window.__summaryPrinted=true;});
  await page.locator('#support-print').click();
  assert.equal(await page.evaluate(()=>window.__summaryPrinted),true);
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('main').evaluate(el=>getComputedStyle(el).display),'none');
  assert.equal(await page.locator('#support-history').evaluate(el=>getComputedStyle(el).display),'none');
  assert.equal(await page.locator('#support-print').isVisible(),false);
  await page.emulateMedia({media:'screen'});

  await page.locator('#support-summary form button').click();
  const downloadPromise=page.waitForEvent('download');
  await page.locator('[data-calendar="1"]').click();
  const download=await downloadPromise;
  const calendar=require('node:fs').readFileSync(await download.path(),'utf8');
  assert.match(calendar,/BEGIN:VCALENDAR/);assert.doesNotMatch(calendar,/PRIVATE STAFF NOTE/);
  await page.locator('[data-history="1"]').click();
  await page.locator('#support-history[open]').waitFor();
  assert.match(await page.locator('#support-history-body').innerText(),/updated/);
  await page.locator('#support-history form button').click();
  await page.locator('[data-archive="1"]').click();
  await page.waitForFunction(()=>document.getElementById('support-records').textContent.includes('No matching records'));
  await page.locator('#support-filters [name="scope"]').selectOption('archived');
  await page.locator('#support-filters button').click();
  await page.locator('[data-restore="1"]').click();
  await page.locator('#support-filters [name="scope"]').selectOption('active');
  await page.locator('#support-filters button').click();
  await page.locator('[data-delete="1"]').click();
  await page.waitForFunction(()=>document.getElementById('support-records').textContent.includes('No matching records'));
  await page.locator('#support-filters [name="scope"]').selectOption('deleted');
  await page.locator('#support-filters button').click();
  await page.locator('[data-restore="1"]').click();
  await page.locator('#support-filters [name="scope"]').selectOption('active');
  await page.locator('#support-filters button').click();
  await page.locator('[data-edit="1"]').waitFor();

  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
  await page.setViewportSize({width:1280,height:900});
  await page.goto('http://127.0.0.1:5179/StudentDetailedView.html?stud_id=S1');
  await page.waitForFunction(()=>document.getElementById('parent-support-notes')?.textContent.includes('Help with fractions'));
  assert.match(await page.locator('#parent-support-notes').textContent(),/Reviewed worksheet/);
  assert.match(await page.locator('#parent-meeting-brief').textContent(),/Term review <script>/);
  assert.match(await page.locator('#student-support-link').getAttribute('href'),/stud_id=S1/);
  assert.deepEqual(errors,[]);
  console.log('PASS: browser record/contact CRUD, templates, acknowledgement, filters, parent summary/print, calendar, audit history, archive/trash/restore, mobile layout and Student 360');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
