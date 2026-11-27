import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeExam,summarize,rollingAverage,csvCell} from './marks-analysis-domain.mjs';
import {availableTypes} from './marks-analysis-charts.mjs';
const row=(exam,pct,result='Pass',id='1')=>({studentId:id,name:'Student',exam,total:pct,totalMax:100,percentage:pct,result,grade:'A',rank:1,papers:[{name:'Maths',score:pct,max:100,percentage:pct,status:result}]});
test('normalizes different maxima; preserves zero, absent, exempt and blank',()=>{
 const [s]=normalizeExam({students:[{stud_id:'1',subjects:[{name:'A',mark:40,max:50},{name:'B',mark:0,max:100},{name:'C',mark:'AB',max:100},{name:'D',mark:'EX',max:100},{name:'E',mark:null,max:100}]}]},'Exam');
 assert.deepEqual(s.papers.map(p=>p.percentage),[80,0,0,null,null]);
});
test('incomplete and exempt results are excluded from student-exam pass denominator',()=>{
 const a=summarize([row('A',80),row('B',20,'Fail'),row('C',0,'Incomplete'),row('D',0,'Exempt')],['1'],['A','B','C','D']);
 assert.equal(a.passRate,50);assert.equal(a.average,50);assert.equal(a.delta,-60);
});
test('exam order controls improvement and duplicates do not bias aggregate',()=>{
 const a=summarize([row('Final',90),row('First',60),row('Final',90)],['1'],['First','Final']);
 assert.equal(a.delta,30);assert.equal(a.valid.length,2);assert.equal(a.average,75);
});
test('missing previous exam does not invent improvement',()=>{
 assert.equal(summarize([row('A',80)],['1'],['A','B']).delta,null);
});
test('handles ten students without limiting selections',()=>{
 const rows=Array.from({length:10},(_,i)=>row('A',50+i,'Pass',String(i)));
 assert.equal(summarize(rows,rows.map(r=>r.studentId),['A']).students.length,10);
});
test('moving average requires three complete observations',()=>assert.deepEqual(rollingAverage([60,70,80,null,90]),[null,null,70,null,null]));
test('CSV escapes quotes and neutralizes spreadsheet formulas',()=>{assert.equal(csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');assert.equal(csvCell('a,b'),'"a,b"');});
test('chart choices preserve the meaning of ranks and partitions',()=>{
 assert.deepEqual(availableTypes({rank:true}),['bar','horizontal','line','smooth','table']);
 assert.ok(availableTypes({partition:true}).includes('treemap'));
 assert.ok(!availableTypes({}).includes('stacked'));
 assert.ok(availableTypes({counts:true}).includes('stackedArea'));
 assert.ok(availableTypes({distribution:true}).includes('box'));
});
