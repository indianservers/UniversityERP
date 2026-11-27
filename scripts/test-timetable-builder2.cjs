const {chromium}=require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const base='http://127.0.0.1:5219',manifest=JSON.parse(fs.readFileSync('artifacts/ten-school-qa/manifest.json'));assert(manifest.schools[0].tenant.settings.test_only);
 let original;
 const api=async(method,url,data)=>{const r=await context.request[method](base+'/api/timetable-builder-v2'+url,{data});assert.equal(r.status(),200,await r.text());return r.json();};
 try {
 const login=await context.request.post(base+'/api/auth/login',{data:{username:'qa_admin',password:manifest.password,school_code:'QA01'}});assert.equal(login.status(),200);
 original=(await api('get','/state')).state;
 const live=await api('get','/live-data');console.log('LIVE records:',Object.fromEntries(Object.entries(live).map(([k,v])=>[k,v.length])));
 const state={classes:[{id:'qa-c',name:'QA Timetable',section:'A',periods:5,size:20}],rooms:[{id:'qa-r',name:'QA Room',type:'classroom',capacity:30}],subjects:[{id:'qa-s',name:'Math',type:'theory',priority:'core',min:2,max:2,perDay:1,blockSize:1}],teachers:[{id:'qa-t',name:'QA Faculty',maxDay:2,expertise:['qa-s'],unavailable:[{day:'Monday',period:0}]}],mappings:[{id:'qa-m',classId:'qa-c',subjectId:'qa-s',teacherId:'qa-t',roomId:'qa-r',primary:true}],scheduleDays:['Monday','Tuesday','Wednesday'].map((label,i)=>({id:'day-'+i,label,active:true})),constraints:{breakPeriods:[3],maxFacultyConsecutive:2,defaultLabBlock:2,avoidLabFirstPeriod:true,avoidLabLastPeriod:true,avoidClassGaps:true,optimizerMode:'optimized',optimizerPasses:30},currentStep:7,generationClassIds:['qa-c'],timetable:{},savedTimetables:{},variants:[]};
 await api('put','/state',{state});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/common/common.js',route=>route.fulfill({contentType:'text/javascript',body:`export function showToast(m,t){document.body.dataset.toast=m;document.body.dataset.toastType=t;} async function call(method,url,data){const r=await fetch('/api'+url,{method,headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});if(!r.ok)throw new Error(await r.text());return r.json();} export const apiClient={get:u=>call('GET',u),put:(u,d)=>call('PUT',u,d),post:(u,d)=>call('POST',u,d),delete:u=>call('DELETE',u)};`}));
 await page.goto(base+'/TimetableBuilder2.html');await page.locator('#class-select option[value="qa-c"]').waitFor({state:'attached'});
 await page.fill('#variant-count','3');await page.click('#auto-btn');await page.waitForFunction(()=>document.querySelector('#variant-status').textContent.startsWith('Saved 3'));
 let saved=(await api('get','/state')).state;assert.equal(saved.variants.length,3);assert.equal(new Set(saved.variants.map(v=>JSON.stringify(v.timetable))).size,3);
 for(const v of saved.variants){const slots=Object.entries(v.timetable['qa-c']).flatMap(([day,row])=>row.map((s,p)=>({s,day,p})).filter(x=>x.s));assert.equal(slots.length,2);assert.equal(new Set(slots.map(x=>x.day)).size,2);assert(slots.every(x=>x.p!==2&&!(x.day==='Monday'&&x.p===0)));}
 await page.selectOption('#variant-select',saved.variants[0].id);await page.click('#save-generated-btn');await page.waitForFunction(()=>document.body.dataset.toast?.startsWith('Generated timetable saved'));
 saved=(await api('get','/state')).state;for (const [day,row] of Object.entries(saved.variants[0].timetable['qa-c'])) for(let i=0;i<row.length;i++) assert.deepEqual(saved.savedTimetables['qa-c'].week[day]?.[i]||null,row[i]||null);
 await page.reload();await page.waitForFunction(()=>document.querySelector('#variant-select').options.length===4);await page.fill('#variant-count','2');await page.click('#auto-btn');await page.waitForFunction(()=>document.querySelector('#variant-status').textContent.startsWith('Saved 2'));assert.equal((await api('get','/state')).state.variants.length,5);
 // An impossible weekly requirement cannot create or publish an invalid variant.
 saved=(await api('get','/state')).state;saved.subjects[0].min=20;saved.subjects[0].max=20;await api('put','/state',{state:saved});await page.reload();await page.locator('#class-select option[value="qa-c"]').waitFor({state:'attached'});await page.click('#auto-btn');await page.waitForFunction(()=>document.querySelector('#variant-status').textContent.startsWith('Saved 0'));assert.equal((await api('get','/state')).state.variants.length,5);
 await page.click('#save-generated-btn');await page.waitForFunction(()=>document.body.dataset.toast?.startsWith('Cannot save:'));
 // Lab blocks must respect whole-block daily and consecutive limits.
 const lab=structuredClone(state);lab.classes[0].periods=8;lab.rooms[0].type='lab';lab.subjects[0]={...lab.subjects[0],type:'lab',min:3,max:3,perDay:2,blockSize:3};lab.teachers[0].maxDay=4;lab.constraints.maxFacultyConsecutive=3;
 await api('put','/state',{state:lab});await page.reload();await page.locator('#class-select option[value="qa-c"]').waitFor({state:'attached'});await page.click('#auto-btn');await page.waitForFunction(()=>document.querySelector('#variant-status').textContent.startsWith('Saved 0'));
 lab.subjects[0].perDay=3;lab.constraints.maxFacultyConsecutive=2;await api('put','/state',{state:lab});await page.reload();await page.locator('#class-select option[value="qa-c"]').waitFor({state:'attached'});await page.click('#auto-btn');await page.waitForFunction(()=>document.querySelector('#variant-status').textContent.startsWith('Saved 0'));
 lab.constraints.maxFacultyConsecutive=3;await api('put','/state',{state:lab});await page.reload();await page.locator('#class-select option[value="qa-c"]').waitFor({state:'attached'});await page.click('#auto-btn');await page.waitForFunction(()=>document.querySelector('#variant-status').textContent.startsWith('Saved 1'));
 const labVariant=(await api('get','/state')).state.variants[0];const labSlots=Object.values(labVariant.timetable['qa-c']).flat().filter(Boolean);assert.equal(labSlots.length,3);
 await page.click('#load-live-btn');await page.waitForFunction(()=>document.body.dataset.toast?.startsWith('Current school classes'));
 const imported=(await api('get','/state')).state;assert.equal(imported.classes.length,live.classes.length+1);
 await page.click('#load-live-btn');await page.waitForTimeout(500);assert.equal((await api('get','/state')).state.classes.length,imported.classes.length);
 await page.screenshot({path:'artifacts/timetable-builder2-browser.png',fullPage:true});assert.deepEqual(errors,[]);
 const fullPage=await context.newPage();await fullPage.goto(base+'/TimetableBuilder2.html');await fullPage.locator('#class-select option[value="qa-c"]').waitFor({state:'attached'});assert(fullPage.url().includes('TimetableBuilder2.html'));console.log('PASS: page loads with real common/auth module');await fullPage.close();
 console.log('PASS: lab daily/consecutive caps, complete lab blocks, idempotent live import; live school data; 3 distinct valid variants; selection; DB save; reload; 2 additional variants; impossible constraints rejected; no browser errors');
 } finally {if(original) await api('put','/state',{state:original});await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
