import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDay,summarize,dailyPayload} from './faculty-attendance-domain.mjs';
const statuses=['Present','Absent','On Leave','Half Day','Holiday','On Duty','Work From Home','Unmarked'];
for(const status of statuses){
 test(`${status}: normalization retains recorded status`,()=>assert.equal(normalizeDay([{attendance_status:status,attendance_source:'manual'}])[0].attendance_status,status));
 test(`${status}: legacy default becomes unmarked`,()=>assert.equal(normalizeDay([{attendance_status:status,attendance_source:'default'}])[0].attendance_status,'Unmarked'));
 test(`${status}: counts reconcile`,()=>{const s=summarize([{attendance_status:status}]);assert.equal(s.present+s.absent+s.leave+s.half+s.holiday+s.unmarked,1)});
 test(`${status}: payload excludes only unmarked`,()=>assert.equal(dailyPayload([{Facultyid:1,attendance_status:status}]).length,status==='Unmarked'?0:1));
 test(`${status}: missing scans never change status`,()=>assert.equal(summarize([{attendance_status:status}]).face,0));
}
test('all default faculty remain unmarked',()=>assert.equal(summarize(normalizeDay(Array.from({length:17},()=>({attendance_source:'default',attendance_status:'Present'})))).present,0));
test('late flag does not double count present',()=>{const s=summarize([{attendance_status:'Present',late_minutes:8}]);assert.equal(s.present,1);assert.equal(s.late,1);assert.equal(s.total,1)});
test('face and absent conflict',()=>assert.equal(summarize([{attendance_status:'Absent',face_scan_count:1}]).review,1));
test('approved leave conflict',()=>assert.equal(summarize([{attendance_status:'Present',leave_conflict:true}]).review,1));
test('empty register has finite percentages',()=>{assert.equal(summarize([]).coverage,0);assert.equal(summarize([]).percentage,0)});
test('one scan across two faculty is 50 percent',()=>assert.equal(summarize([{face_scan_count:2},{face_scan_count:0}]).coverage,50));
test('payload preserves IDs and status',()=>assert.deepEqual(dailyPayload([{Facultyid:'EMP1',attendance_status:'Half Day'}]),[{faculty_id:'EMP1',status:'Half Day'}]));
test('normalization does not mutate response',()=>{const row={attendance_source:'default',attendance_status:'Present'};normalizeDay([row]);assert.equal(row.attendance_status,'Present')});

test('unsaved draft is never counted as confirmed present',()=>{const rows=normalizeDay([{Facultyid:'F1',attendance_status:'Unmarked',attendance_source:'unmarked'}]);rows[0].attendance_status='Present';assert.equal(summarize(rows).present,0);assert.equal(summarize(rows).unmarked,1)});
test('draft absent does not rewrite confirmed counts',()=>{const rows=normalizeDay([{attendance_status:'Present',attendance_source:'manual'}]);rows[0].attendance_status='Absent';assert.equal(summarize(rows).present,1);assert.equal(summarize(rows).absent,0)});
test('pending correction is reviewable',()=>assert.equal(summarize([{attendance_status:'Present',pending_corrections:1}]).review,1));
test('ineligible records are excluded from eligible KPIs',()=>assert.equal(summarize([{attendance_status:'Present',eligible:false}]).total,0));
