import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(apiClient={}){
    const context=vm.createContext({apiClient,showToast(){}});
    const source=fs.readFileSync(new URL('./campus-masters.js',import.meta.url),'utf8').replace(/^import .*?;\r?\n/gm,'').replace(/^export /gm,'');
    vm.runInContext(source+'\nglobalThis.checks={moduleSetupTasks,allMasterRows};',context);
    return context.checks;
}

test('an empty Library exposes the required rack, title and copy steps',()=>{
    const {moduleSetupTasks}=load();
    const tasks=moduleSetupTasks('library',{racks:0,titles:0,copies:0,available:0});
    assert.equal(tasks.filter(task=>task.mandatory).length,3);
    assert.equal(tasks.some(task=>task.complete),false);
});

test('catalog metadata alone does not complete Library setup',()=>{
    const {moduleSetupTasks}=load();
    const tasks=moduleSetupTasks('library',{racks:1,titles:1,copies:0,available:0});
    assert.equal(tasks.filter(task=>task.mandatory&&task.complete).length,2);
});

test('a legacy occupied room without configured beds does not complete Hostel setup',()=>{
    const {moduleSetupTasks}=load();
    const tasks=moduleSetupTasks('hostel',{rooms:[{configured:false,bed_labels:[],blocked_beds:[],students:[{stud_id:'EXISTING'}]}]});
    assert.equal(tasks.some(task=>task.complete),false);
});

test('one configured room and bed complete mandatory Hostel setup',()=>{
    const {moduleSetupTasks}=load();
    const tasks=moduleSetupTasks('hostel',{rooms:[{configured:true,bed_labels:['1'],blocked_beds:[]}]});
    assert.equal(tasks.filter(task=>task.mandatory).every(task=>task.complete),true);
});

test('blocking all beds leaves the important allocation step incomplete',()=>{
    const {moduleSetupTasks}=load();
    const tasks=moduleSetupTasks('hostel',{rooms:[{configured:true,bed_labels:['1'],blocked_beds:['1']}]});
    assert.equal(tasks.find(task=>!task.mandatory).complete,false);
});

test('master dropdown loading retrieves every page and preserves filters',async()=>{
    const requests=[];
    const {allMasterRows}=load({async get(path){requests.push(path);return requests.length===1?{items:[{id:1},{id:2}],total:3}:{items:[{id:3}],total:3};}});
    assert.equal((await allMasterRows('/library/copies?status=Available')).length,3);
    assert.match(requests[0],/status=Available&limit=200&offset=0/);
    assert.match(requests[1],/offset=2/);
});
