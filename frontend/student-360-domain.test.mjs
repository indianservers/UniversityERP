import test from 'node:test';
import assert from 'node:assert/strict';
import {profileAvailability} from './student-360-domain.mjs';
test('missing attendance and fee rows are unknown, not zero performance or cleared dues',()=>{
 assert.deepEqual(profileAvailability({attendance:{total_days:0},fees_summary:{balance:0}}), {attendanceKnown:false,marksKnown:false,feesKnown:false,feesLoaded:true});
});
test('recorded zero attendance and fully paid fee structure remain genuine values',()=>{
 const state=profileAvailability({attendance:{total_days:10,percentage:0},fee_structures:[{Type:'Tuition',Amount:1000}],fees_summary:{balance:0}},[{total_max:100,student_percentage:0}]);
 assert.equal(state.attendanceKnown,true);assert.equal(state.feesKnown,true);assert.equal(state.marksKnown,true);
});
test('failed sections cannot be mistaken for partially loaded valid summaries',()=>{
 const state=profileAvailability({data_status:{attendance:'unavailable',fees:'unavailable',marks:'unavailable'},attendance:{total_days:10},fee_structures:[{Amount:500}]},[{total_max:100}]);
 assert.deepEqual(state,{attendanceKnown:false,marksKnown:false,feesKnown:false,feesLoaded:false});
});

import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./StudentDetailedView.js',import.meta.url),'utf8');
const context=vm.createContext({profileAvailability,formatCurrency:value=>`Rs. ${Number(value).toFixed(2)}`,getStudentDocFlags:()=>({studentAadhar:true,pen:true,apaar:true})});
for(const [name,next] of [['buildRiskModel','buildStudentSummary'],['buildParentMessages','buildMeetingBrief'],['groupFeePending','toNumber']]){
 vm.runInContext(source.slice(source.indexOf(`    function ${name}(`),source.indexOf(`    function ${next}(`)),context);
}
test('unrecorded attendance and marks do not add risk points',()=>{
 const risk=context.buildRiskModel({attendance:{total_days:0}});
 assert.equal(risk.score,0);assert.equal(risk.attendanceKnown,false);assert.equal(risk.marksKnown,false);
});
test('recorded poor attendance and marks do contribute risk',()=>{
 const risk=context.buildRiskModel({attendance:{total_days:20,percentage:0}},[{total_max:100,student_percentage:0}]);
 assert.equal(risk.score,56);
});
test('parent drafts do not claim clear fees or zero attendance when data is unavailable',()=>{
 const profile={personal:{Stud_Name:'QA'},data_status:{fees:'unavailable'},attendance:{total_days:0}};
 const messages=context.buildParentMessages(profile,[],context.buildRiskModel(profile));
 assert.match(messages.en,/Fee data is unavailable/);assert.doesNotMatch(messages.en,/Fee status is clear|0.0% attendance|average of 0.0/);
 assert.match(messages.te,/అందుబాటులో లేవు/);assert.match(messages.hi,/उपलब्ध नहीं/);
});
test('pending fee details subtract concessions consistently with the summary',()=>{
 const rows=context.groupFeePending([{Type:'Tuition',Amount:1000}],[{Type:'Tuition',Amount_Paid:300}],[{Feetype:'Tuition',Amount:100}]);
 assert.equal(rows[0].pending,600);
});
