import {test} from 'node:test';
import assert from 'node:assert/strict';
import {academicWarnings, attendanceWarnings} from './browser-insights-domain.mjs';
const result = (percentage, result='Pass') => ({percentage,result,totalMax:100,exam:String(percentage)});
test('academic warnings respect selected order, genuine zero, and exclude incomplete results', () => {
    const rows = academicWarnings([{id:'1',name:'A',history:[result(80),result(65),result(0,'Fail'),result(99,'Incomplete')]}]);
    assert.equal(rows[0].level,'Priority');
    assert.ok(rows[0].reasons.some(r=>r.includes('three complete')));
    assert.ok(rows[0].reasons.some(r=>r.includes('0.0%')));
    assert.ok(rows[0].reasons.some(r=>r.includes('1 incomplete')));
    assert.deepEqual(academicWarnings([{id:'2',history:[result(80),result(85)]}]),[]);
});
test('missing results are review signals, never failed students', () => {
    const [row] = academicWarnings([{id:'1',history:[result(null,'Incomplete')]}]);
    assert.equal(row.level,'Review');
    assert.ok(row.reasons.some(r=>r.includes('Insufficient')));
});
test('attendance sorts month keys, excludes unrecorded monthly cells and detects drops', () => {
    const [row] = attendanceWarnings([{Stud_Id:1,months:{'2026-08':{working:20,present:10,absent:10},'2026-07':{working:20,present:19,absent:1},'2026-09':{working:20,present:0,absent:20,recorded:false}}}],'month_wise');
    assert.equal(row.level,'Priority');
    assert.ok(row.reasons.some(r=>r.includes('45.0 percentage points')));
    assert.ok(row.reasons.some(r=>r.includes('72.5%')));
});
test('period mode uses eligible period marks rather than day equivalents', () => {
    const row={Stud_Id:1,months:{'2026-06':{working:20,present:20,absent:0,working_periods:100,eligible_absent_period_marks:30}}};
    assert.ok(attendanceWarnings([row],'period_wise')[0].reasons[0].includes('70.0%'));
    assert.deepEqual(attendanceWarnings([row],'month_wise'),[]);
    assert.deepEqual(attendanceWarnings([{months:{}}],'month_wise'),[]);
});
