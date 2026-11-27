import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Load the actual page controller without its network/bootstrap dependency.
function controller() {
    const fields=new Map();
    const node=id=>{
        if(!fields.has(id))fields.set(id,{
            value:'',textContent:'',disabled:false,_html:'',
            get innerHTML(){return this._html;},
            set innerHTML(html){this._html=html;this.value='';},
            get options(){return [...this._html.matchAll(/<option value="([^"]*)"/g)].map(match=>({value:match[1]}));},
        });
        return fields.get(id);
    };
    const context=vm.createContext({
        document:{getElementById:node,addEventListener(){},querySelectorAll(){return [];},querySelector(){return null;}},
        window:{},location:{hash:'#dashboard'},console,
        renderHostelPresentation(){},apiClient:{},showToast(){},getTodayIsoDate:()=> '2026-11-06',
    });
    let source=fs.readFileSync(new URL('./HostelManagement.js',import.meta.url),'utf8').replace(/^import .*?;\r?\n/gm,'');
    source=source.replace('const pendingActions = new Map();',`
        const events=[];
        hostelManagement.updateMaintenance=async function(id,status){
            events.push('start:'+id+':'+status);
            await Promise.resolve();
            events.push('end:'+id+':'+status);
        };
        hostelManagement.saveInventory=async function(){events.push('save');await Promise.resolve();};
        globalThis.testEvents=events;
        const pendingActions = new Map();
    `);
    vm.runInContext(source+'\nglobalThis.testState=state;',context);
    return {app:context.window.hostelManagement,state:context.testState,events:context.testEvents,node,api:context.apiClient,document:context.document};
}

test('active register includes records beyond the recent 300 and preserves student names',async()=>{
    const {app,state,api,document}=controller();
    document.querySelector=()=>({dataset:{hostelTab:'attendance'}});
    state.filterStudents=[{Stud_ID:'QA1',Stud_Name:'Student One'}];
    state.operations.attendance=Array.from({length:300},(_,id)=>({id}));
    const offsets=[];
    api.get=async path=>{
        const offset=Number(path.split('offset=')[1]);offsets.push(offset);
        return {items:Array.from({length:offset?1:500},(_,i)=>({id:offset+i,stud_id:'QA1'})),total:501};
    };
    app.renderAllViews=()=>{};
    await app.loadActiveRegisterHistory();
    assert.deepEqual(offsets,[0,500]);
    assert.equal(state.operations.attendance.length,501);
    assert.equal(state.operations.attendance[500].student_name,'Student One');
    await app.loadActiveRegisterHistory();assert.equal(offsets.length,2);
});

test('old register response cannot overwrite refreshed operations',async()=>{
    const {app,state,api,document}=controller();
    document.querySelector=()=>({dataset:{hostelTab:'attendance'}});
    let resolve;api.get=()=>new Promise(done=>{resolve=done;});app.renderAllViews=()=>{};
    const pending=app.loadActiveRegisterHistory();
    state.historyGeneration++;state.operations.attendance=[{id:'fresh'}];state.registerHistory={};
    resolve({items:[{id:'stale'}],total:1});await pending;
    assert.equal(state.operations.attendance[0].id,'fresh');
    assert.equal(state.registerHistory.attendance,undefined);
});

test('student choices survive refresh and disappear only when no longer active',()=>{
    const {app,state,node}=controller();
    state.rooms=[{students:[{Stud_ID:'QA1',Stud_Name:'Student One'}]}];
    node('hostel-outpass-student').value='QA1';
    app.populateHostellerSelects();
    assert.equal(node('hostel-outpass-student').value,'QA1');
    state.rooms=[{students:[]}];
    app.populateHostellerSelects();
    assert.equal(node('hostel-outpass-student').value,'');
});

test('background student refresh does not navigate away from the current tab',()=>{
    const {app,state,node}=controller();
    state.students=[{Stud_ID:'QA1'}];node('hostel-student-filter').value='QA1';
    const selected=[];app.renderStudents=()=>{};app.previewStudent=id=>selected.push(id);
    app.applyStudentSelectionFilter();assert.deepEqual(selected,[]);
    app.applyStudentSelectionFilter(true);assert.deepEqual(selected,['QA1']);
});

test('rapid maintenance transitions are processed sequentially rather than dropped',async()=>{
    const {app,events}=controller();
    await Promise.all([app.updateMaintenance(7,'Open'),app.updateMaintenance(7,'In Progress'),app.updateMaintenance(7,'Resolved')]);
    assert.deepEqual([...events],['start:7:Open','end:7:Open','start:7:In Progress','end:7:In Progress','start:7:Resolved','end:7:Resolved']);
});

test('a repeated save while pending creates just one record',async()=>{
    const {app,events,node}=controller();
    await Promise.all([app.saveInventory(),app.saveInventory()]);
    assert.deepEqual([...events],['save']);assert.equal(node('hostel-inventory-save').disabled,false);
});

test('reset clears the fee reference along with the selected profile',()=>{
    const {app,node}=controller();node('hostel-fee-plan').value='OLD';node('hostel-stud-id').value='QA1';
    app.resetForm();assert.equal(node('hostel-fee-plan').value,'');assert.equal(node('hostel-stud-id').value,'');
});

test('directory preview selects the student without opening allocation',()=>{
    const {app,state}=controller();
    state.students=[{Stud_ID:'QA1',FatherName:'Parent',MotherName:'Mother'}];
    app.activateTab=()=>assert.fail('Preview must stay in the directory');
    app.previewStudent('QA1');
    assert.equal(state.previewStudentId,'QA1');
    app.previewStudent('missing');
    assert.equal(state.previewStudentId,'QA1');
});
