import {test} from 'node:test';
import assert from 'node:assert/strict';
import {periodStatus,sessionTotals,matchesTransition,aggregateMonths,percentage,studentTotals} from './attendance-analysis-domain.mjs';
const student=(id,absent=[],working=true)=>({Stud_ID:id,hours:8,is_working_day:working,absent_periods:absent});
test('P3 absence remains explicit after two present sessions',()=>{
    const row=student('a',['III']);
    assert.deepEqual([0,1,2,3].map(i=>periodStatus(row,i)),['present','present','absent','present']);
    assert.equal(matchesTransition(row,1,2,'pa'),true);
    assert.equal(matchesTransition(student('b',['II','III']),1,2,'pa'),false);
    assert.equal(matchesTransition(student('c'),1,2,'pa'),false);
});
test('absence-only register defaults to present without a saved working record',()=>{
    const rows=[student('a',['II','III']),student('b',['III']),student('c',[],false)];
    assert.deepEqual(sessionTotals(rows,2),{present:1,absent:2,unmarked:0,percent:1/3*100});
    assert.equal(sessionTotals(rows,1).absent+sessionTotals(rows,2).absent,3);
    assert.equal(rows.filter(r=>r.absent_periods.length).length,2);
    assert.equal(periodStatus(rows[2],0),'present');
    assert.equal(periodStatus(student('d',['III'],false),2),'absent');
    assert.deepEqual(Array.from({length:8},(_,i)=>periodStatus(rows[2],i)),Array(8).fill('present'));
    assert.equal(sessionTotals([rows[2]],0).percent,100);
    assert.equal(periodStatus({hours:8},0),'present');
    assert.equal(periodStatus({hours:0},0),'non_working');
    assert.equal(matchesTransition(student('d',['III'],false),1,2,'pa'),true);
    assert.equal(periodStatus({...rows[0],hours:2},2),'non_working');
    assert.equal(percentage(0,0),null);
});
test('consecutive, all absent and reverse transitions use actual configured periods',()=>{
    assert.equal(matchesTransition(student('a',['II','III']),1,2,'consecutive'),true);
    assert.equal(matchesTransition(student('a',['III']),2,3,'ap'),true);
    assert.equal(matchesTransition({...student('a',['I','II']),hours:2},0,1,'all'),true);
    assert.equal(matchesTransition(student('a',['I','III']),0,2,'consecutive'),false);
});
test('period and monthly denominators do not mix, including December to January',()=>{
    const months=[{key:'2026-12'},{key:'2027-01'}];
    const students=[{months:{'2026-12':{working:2,working_periods:12,present:1.5,absent:.5,absent_period_marks:3},'2027-01':{working:1,working_periods:8,present:1,absent:0,absent_period_marks:0}}}];
    const p=aggregateMonths(students,months,'period_wise');
    assert.equal(p[0].eligible,12);assert.equal(p[0].present,9);assert.equal(p[0].percent,75);
    const m=aggregateMonths(students,months,'month_wise');assert.equal(m[0].eligible,2);assert.equal(m[0].present,1.5);
    assert.equal(p[1].key,'2027-01');assert.equal(p[1].percent,100);
});
test('non-working absence records and missing monthly counts cannot enter eligible percentages',()=>{
    const months=[{key:'2026-12'}];
    const rows=[{months:{'2026-12':{working:1,working_periods:8,present:0,absent:1,absent_period_marks:10,eligible_absent_period_marks:1,recorded:false}}}];
    assert.equal(aggregateMonths(rows,months,'period_wise')[0].percent,87.5);
    assert.equal(aggregateMonths(rows,months,'month_wise')[0].percent,null);
});
test('student records and monthly charts use the same weighted period totals',()=>{
    const months=[{key:'2026-12'},{key:'2027-01'}];
    const row={months:{'2026-12':{working:2,working_periods:12,present:1.37,absent:.63,absent_period_marks:3},'2027-01':{working:1,working_periods:3,present:1,absent:0,absent_period_marks:0}}};
    const totals=studentTotals(row,'period_wise');
    const chart=aggregateMonths([row],months,'period_wise');
    assert.equal(totals.working,15);assert.equal(totals.present,12);assert.equal(totals.absent,3);assert.equal(totals.percent,80);
    assert.equal(totals.present,chart.reduce((n,m)=>n+m.present,0));
    assert.equal(totals.working,chart.reduce((n,m)=>n+m.eligible,0));
    assert.equal(totals.daysWorking,3);assert.equal(totals.daysPresent,2.37);
});
test('no absence marks means full presence in all period summaries even without a recorded flag',()=>{
    const row={months:{'2026-12':{working:3,working_periods:24,recorded:false,present:3,absent:0}}};
    assert.equal(studentTotals(row,'period_wise').present,24);
    assert.equal(studentTotals(row,'period_wise').percent,100);
    assert.equal(aggregateMonths([row],[{key:'2026-12'}],'period_wise')[0].percent,100);
    assert.equal(studentTotals(row,'month_wise').percent,null);
});
