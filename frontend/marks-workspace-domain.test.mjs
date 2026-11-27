import test from 'node:test';
import assert from 'node:assert/strict';
import { compareMarks, entryChecklist } from './marks-workspace-domain.mjs';

const papers=[{index:1,name:'English'},{index:2,name:'Maths'}];
test('merge preserves local changes and flags only cells changed differently on the server',()=>{
    const baseline=new Map([[1,JSON.stringify({mark1:10,mark2:null})]]);
    const result=compareMarks([{id:1,name:'A',mark1:20,mark2:'AB'}],[{id:1,mark1:15,mark2:null}],baseline,papers);
    assert.equal(result.conflicts.length,1);assert.equal(result.conflicts[0].saved,15);assert.equal(result.changes[0].value,'AB');
});
test('merge retains server edits to untouched local cells and omits identical edits',()=>{
    const baseline=new Map([[1,JSON.stringify({mark1:0,mark2:'EX'})]]);
    assert.deepEqual(compareMarks([{id:1,mark1:0,mark2:50}],[{id:1,mark1:99,mark2:50}],baseline,papers),{changes:[],conflicts:[]});
});
test('removed students cannot silently lose unsaved edits',()=>{
    assert.throws(()=>compareMarks([{id:1,name:'A',mark1:5}],[],new Map([[1,'{"mark1":0}']]),papers),/no longer/);
});
test('checklist distinguishes blank from zero, absent and exempt and blocks missing rules',()=>{
    const rows=[{mark1:0,mark2:'AB',_complete:true,grade:'F',result:'Fail'},{mark1:'EX',mark2:null,_complete:false}];
    const list=entryChecklist(rows,papers,[],2,1);
    assert.equal(list.find(x=>x.label==='Missing marks').count,1);
    assert.equal(list.find(x=>x.label==='Invalid entries').count,2);
    assert.equal(list.find(x=>x.label==='Grade rules configured').count,1);
});
