import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('./MasteringGrades.js', import.meta.url), 'utf8').replace(/^import .*\r?\n/, '');
function page() {
    const elements = new Map(), storage = new Map(), posts = [], gets = [], toasts = [];
    const courses = ['I Class', 'II Class'].map(value => ({ value, checked: true }));
    const exams = ['Term 1', 'Term 2'].map(value => ({ value, checked: true }));
    const element = id => {
        if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', textContent: '', style: {}, options: [], focus() { this.focused = true; }, addEventListener() {} });
        const field = elements.get(id);
        if (!Object.getOwnPropertyDescriptor(field,'value').get) {
            let value = field.value;
            Object.defineProperty(field,'value',{get:()=>value,set:next=>{value=String(next);},configurable:true});
        }
        return field;
    };
    const api = { get: async url => { gets.push(url); return url === '/exams/courses' ? { courses: ['I Class','II Class'], academic_years: ['2025-2026'], current_academic_year: '2026-2027' } : url.includes('exams-for-course') ? { exams: ['Term 1','Term 2'] } : { rules: [] }; }, post: async (url,payload) => { posts.push({ url,payload }); } };
    const ctx = vm.createContext({ document: { getElementById: element, addEventListener() {}, querySelectorAll(selector) { const items = selector.includes('course-list') ? courses : exams; return selector.includes(':checked') ? items.filter(item => item.checked) : items; } }, apiClient: api, showToast: (...args) => toasts.push(args), setCurrentAcademicYearField: (el,year) => { el.value=year; el.innerHTML=`<option value="${year}">${year}</option>`; el.options=[{value:year}]; }, getCurrentAcademicYearCached: async () => '2026-2027', sessionStorage: { getItem: key => storage.get(key), setItem: (key,value) => storage.set(key,value) }, URLSearchParams });
    vm.runInContext(source,ctx);
    const run = code => vm.runInContext(code,ctx);
    Object.assign(element('mg-academic-year'), { value:'2026-2027', options:[{value:'2026-2027'}] });
    element('mg-grade').value='A1'; element('mg-min').value='90'; element('mg-max').value='100'; element('mg-remark').value='Outstanding';
    return {element,courses,exams,api,posts,gets,toasts,run,storage};
}
test('current academic year is included even when absent from returned options', async () => {
    const p=page(); await p.run('loadCourses()'); assert.match(p.element('mg-academic-year').innerHTML,/value="2026-2027"/); assert.equal(p.element('mg-academic-year').value,'2026-2027');
});
test('both save actions and subsequent reload use the configured current year',async () => {
    for (const all of [false,true]) {
        const p=page(); await p.run(`saveRule(${all})`);
        assert.equal(p.posts.length,1); assert.equal(p.posts[0].payload.academic_year,'2026-2027'); assert.equal(p.posts[0].url,all?'/grades/upsert-all-courses':'/grades/upsert');
        assert.equal(new URLSearchParams(p.gets.at(-1).split('?')[1]).get('academic_year'),'2026-2027');
        assert.equal(p.element('mg-grade').value,''); assert.equal(p.element('mg-save').disabled,false);
    }
});
test('missing year, label, class, exam and invalid ranges never save',async () => {
    const cases=[p=>p.element('mg-academic-year').value='',p=>p.element('mg-grade').value=' ',p=>p.courses.forEach(c=>c.checked=false),p=>p.exams.forEach(e=>e.checked=false),p=>p.element('mg-min').value='',p=>p.element('mg-min').value='101',p=>p.element('mg-min').value='-1',p=>p.element('mg-max').value='101',p=>p.element('mg-max').value='89'];
    for (const setup of cases) { const p=page();setup(p);await p.run('saveRule()');assert.equal(p.posts.length,0);assert.equal(p.toasts.at(-1)[1],'error'); }
    const p=page();p.element('mg-grade').value='';await p.run('saveRule()');assert.equal(p.toasts.at(-1)[0],'Enter a grade label.');
});
test('failed save retains inputs and re-enables actions; double clicks only post once',async () => {
    const p=page(); let reject, calls=0;
    p.api.post=()=>{ calls++; return new Promise((resolve,rejectPromise)=>{reject=rejectPromise;}); };
    const pending=p.run('saveRule()');await p.run('saveRule()');assert.equal(p.element('mg-save').disabled,true);assert.equal(calls,1);
    reject(new Error('Storage unavailable'));await assert.rejects(pending,/Storage unavailable/);assert.equal(p.element('mg-grade').value,'A1');assert.equal(p.element('mg-save').disabled,false);
});
test('editing a row narrows class and exam before saving',async () => {
    const p=page();p.run("currentRules = [{course:'II Class',exam:'Term 2',grade:'B1',min:70,max:79,remark:'Good'}]");
    await p.run("fillFormFromRule('B1','II Class','Term 2')");await p.run('saveRule()');
    assert.deepEqual(Array.from(p.posts[0].payload.courses),['II Class']);assert.deepEqual(Array.from(p.posts[0].payload.exams),['Term 2']);assert.equal(p.posts[0].payload.min_value,70);
});
test('refresh ignores a saved historical year and restores class and exam selections',async () => {
    const p=page();p.storage.set('mastering-grades-selection',JSON.stringify({year:'2025-2026',courses:['II Class'],exams:['Term 2']}));
    await p.run('restoreSelection()');assert.equal(p.courses[0].checked,false);assert.equal(p.courses[1].checked,true);assert.equal(p.exams[0].checked,false);assert.equal(p.exams[1].checked,true);
    assert.equal(new URLSearchParams(p.gets.at(-1).split('?')[1]).get('academic_year'),'2026-2027');
});
test('reset clears grade fields and retains the chosen year',()=>{const p=page();p.run('resetForm()');for(const id of ['mg-grade','mg-min','mg-max','mg-remark'])assert.equal(p.element(id).value,'');assert.equal(p.element('mg-academic-year').value,'2026-2027');});
test('late grade responses cannot replace the latest selection',async()=>{
    const p=page();const completions=[];p.api.get=()=>new Promise(resolve=>completions.push(resolve));
    const old=p.run('loadRules()');p.element('mg-academic-year').value='2026-2027';const recent=p.run('loadRules()');
    completions[1]({rules:[{grade:'NEW',min:90,max:100}]});await recent;completions[0]({rules:[{grade:'OLD',min:80,max:89}]});await old;
    assert.match(p.element('mg-rules-body').innerHTML,/NEW/);assert.doesNotMatch(p.element('mg-rules-body').innerHTML,/OLD/);
});

test('zero and 100 are valid range boundaries', async()=>{const p=page();p.element('mg-min').value='0';p.element('mg-max').value='100';await p.run('saveRule()');assert.equal(p.posts[0].payload.min_value,0);assert.equal(p.posts[0].payload.max_value,100);});
test('clearing classes clears rules, preview and stored selections',async()=>{const p=page();p.courses.forEach(c=>c.checked=false);await p.run('loadExams()');assert.deepEqual(JSON.parse(p.storage.get('mastering-grades-selection')).courses,[]);assert.match(p.element('mg-rules-body').innerHTML,/No grade rules/);assert.equal(p.element('mg-band-count').textContent,0);});
