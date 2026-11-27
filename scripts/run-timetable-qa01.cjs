const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
const base='http://127.0.0.1:5219',dir='artifacts/timetable-qa01';fs.mkdirSync(dir,{recursive:true});
const manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));assert(manifest.schools[0].tenant.settings.test_only);
const browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1560,height:1100}});
const api=async(method,path,data)=>{const r=await context.request[method](base+'/api/timetable-builder-v2'+path,{data});assert.equal(r.status(),200,await r.text());return r.json();};
try{
let r=await context.request.post(base+'/api/auth/login',{data:{username:'qa_admin',password:manifest.password,school_code:'QA01'}});assert.equal(r.status(),200);
let state=(await api('get','/state')).state;fs.writeFileSync(dir+'/workspace-before.json',JSON.stringify(state,null,2));
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));});
await page.addLocatorHandler(page.locator('#daily-backup-reminder[open]'),()=>page.getByRole('button',{name:'Remind me next login',exact:true}).click());
await page.goto(base+'/TimetableBuilder2.html');await page.locator('#load-live-btn').waitFor();
let ack=page.waitForResponse(r=>r.url().endsWith('/timetable-builder-v2/state')&&r.request().method()==='PUT');await page.click('#load-live-btn');assert.equal((await ack).status(),200);
state=(await api('get','/state')).state;
const selected=state.classes.filter(c=>c.name==='Class 6'&&['A','B'].includes(c.section));assert.equal(selected.length,2);
const teachers=state.teachers.filter(t=>t.id.startsWith('live-faculty-')).slice(0,2);assert.equal(teachers.length,2);
const room={id:'qa01-variant-room',name:'QA Variant Classroom',type:'classroom',capacity:60};
if(!state.rooms.some(r=>r.id===room.id))state.rooms.push(room);
for(const [i,name] of ['QA Mathematics','QA Science'].entries()){
 const subject={id:'qa01-variant-subject-'+i,name,type:'theory',priority:i?'flexible':'core',min:3,max:3,perDay:1,blockSize:1};
 if(!state.subjects.some(s=>s.id===subject.id))state.subjects.push(subject);
 if(!teachers[i].expertise.includes(subject.name))teachers[i].expertise.push(subject.name);
 for(const cls of selected){const mapping={id:'qa01-variant-map-'+cls.id+'-'+i,classId:cls.id,subjectId:subject.id,teacherId:teachers[i].id,roomId:room.id,primary:true};if(!state.mappings.some(m=>m.id===mapping.id))state.mappings.push(mapping);}
}
state.generationClassIds=selected.map(c=>c.id);state.currentStep=7;await api('put','/state',{state});
await page.reload();await page.locator('#class-select option[value="'+selected[0].id+'"]').waitFor({state:'attached'});await page.selectOption('#class-select',selected[0].id);
await page.fill('#variant-count','3');await page.click('#auto-btn');await page.waitForFunction(()=>/^Saved \d/.test(document.querySelector('#variant-status').textContent),{timeout:60000});
let after=(await api('get','/state')).state;let variants=after.variants.filter(v=>v.classIds.includes(selected[0].id));assert(variants.length>=3,await page.locator('#variant-status').innerText());
const chosen=variants.at(-1);await page.selectOption('#variant-select',chosen.id);
ack=page.waitForResponse(r=>r.url().endsWith('/timetable-builder-v2/state')&&r.request().method()==='PUT');await page.click('#save-generated-btn');assert.equal((await ack).status(),200);
after=(await api('get','/state')).state;
for(const cls of selected){const expected=chosen.timetable[cls.id];for(const [day,row]of Object.entries(expected))for(let p=0;p<row.length;p++)assert.deepEqual(after.savedTimetables[cls.id].week[day]?.[p]||null,row[p]||null);assert.equal(Object.values(expected).flat().filter(Boolean).length,6);}
await page.reload();await page.locator('#variant-select option[value="'+chosen.id+'"]').waitFor({state:'attached'});await page.selectOption('#class-select',selected[0].id);await page.selectOption('#variant-select',chosen.id);
assert((await page.locator('#grid').innerText()).includes('QA Mathematics'));
await page.screenshot({path:dir+'/saved-and-reloaded.png',fullPage:true});assert.deepEqual(errors,[]);
const result={school:'QA01',repairVerified:JSON.parse(fs.readFileSync('artifacts/timetable-qa01-repair.json')).verification_passed,importedClasses:after.classes.filter(c=>c.id.startsWith('live-class-')).length,importedFaculty:teachers.length,classes:selected.map(c=>c.name+' '+c.section),generatedVariants:variants.length,savedClasses:selected.length,reloadVerified:true,browserErrors:errors,selectedVariant:chosen.id};
fs.writeFileSync(dir+'/result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
