const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root = path.resolve(__dirname, '../frontend');
const profile = {faculty_id:'QA-1',first_name:'Test',last_name:'Teacher',active:true,department:'Science',designation:'Teacher',teaching_nonteaching:'Teaching',education_background:[],academic_data:{skills:[{name:'Lab safety',level:'Advanced',years:3}],credentials:[{name:'Teaching license',issuer:'Board',issue_date:'2020-01-01',expiry_date:'2020-12-31',url:'https://issuer.example/verify'}],experience_records:[{organization:'Previous School',designation:'Science Teacher',start_date:'2020-01-01',current:true}]}};
const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/faculty-academic.css"><style>.ph{display:inline-block;width:20px;height:20px}</style><body class="faculty-academic"><select id="fm-status-filter"><option value="all">All</option></select><select id="fm-department-filter"><option value=""></option></select><div id="academic-workspace"></div><script type="module">import {mountAcademicWorkspace} from '/faculty-academic.js';const p=${JSON.stringify(profile)};const state={faculty:[{Facultyid:p.faculty_id,FullName:'Test Teacher',Active:true,department:'Science'}],selectedId:p.faculty_id,currentProfile:p};window.edits=[];const workspace=mountAcademicWorkspace({state,rows:()=>state.faculty,action:()=>{},filter:()=>workspace.render(),select:async()=>{},edit:tab=>window.edits.push(tab)});workspace.render();</script>`;
const server = http.createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
 if(req.url==='/common/common.js'){res.setHeader('Content-Type','text/javascript');return res.end('export const getSchoolProfileCached=async()=>({school_name:"QA School"});');}
 const name = path.basename(req.url.split('?')[0]);
 if(!['faculty-academic.js','faculty-academic.css','faculty-profile-model.mjs','faculty-readiness.mjs'].includes(name)){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(path.join(root,name)));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));console.log('Starting browser');const browser=await chromium.launch({timeout:20000});console.log('Browser started');
 try {
 const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(15000);await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:'domcontentloaded',timeout:20000});console.log('Fixture loaded');
 await page.locator('.ac-readiness').waitFor();assert.match(await page.locator('.ac-readiness').innerText(),/Add an emergency contact/);
 await page.getByRole('button',{name:'Add contact',exact:true}).click();assert.equal(await page.evaluate(()=>window.edits.at(-1)),'tab-emergency');
 await page.locator('[data-tab="Experience"]').click();assert.match(await page.locator('.ac-content').innerText(),/Previous School/);assert.match(await page.locator('.ac-content').innerText(),/Present/);
 await page.getByRole('button',{name:'Edit Experience',exact:true}).click();assert.equal(await page.evaluate(()=>window.edits.at(-1)),'tab-experience');
 await page.locator('[data-tab="Certificates"]').click();assert.match(await page.locator('.ac-content').innerText(),/Expired/);assert.equal(await page.locator('.ac-verify').getAttribute('href'),'https://issuer.example/verify');
 await page.locator('[data-tab="Specialization & Skills"]').click();assert.match(await page.locator('.ac-content').innerText(),/Lab safety.*Advanced.*3 years/);
 await page.locator('[data-do="reset"]').click();assert.equal(await page.locator('#ac-status').inputValue(),'all');
 await page.locator('[data-tab="Overview"]').click();
 fs.mkdirSync('artifacts/faculty-improvements',{recursive:true});
 for(const width of [1440,390]){await page.setViewportSize({width,height:1000});assert((await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1);await page.screenshot({path:`artifacts/faculty-improvements/${width}.png`,fullPage:true});}
 assert.deepEqual(errors,[]);console.log('PASS: follow-up actions, experience, credentials, skills, reset, desktop/mobile layout and no browser errors (fixture data)');
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
