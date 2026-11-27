import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recentStudentActivity} from './student-recent-activity.mjs';
test('groups receipt fee heads and uses Amount_Paid, including zero', () => {
 const rows = [
 {ID:1,Fee_Reciept_No:17,On_Date:'2026-11-13',Type:'Tuition',Amount_Paid:'1000',Payment_Mode:'UPI'},
 {ID:2,Fee_Reciept_No:17,On_Date:'2026-11-13',Type:'Transport',Amount_Paid:250,Payment_Mode:'UPI'},
 {ID:3,Fee_Reciept_No:18,On_Date:'2026-11-14',Type:'Library',Amount_Paid:0}];
 const result=recentStudentActivity({fee_transactions:[...rows, rows[0]]});
 assert.equal(result.length,2);
 assert.match(result[0].detail,/Receipt 18/);
 assert.match(result[0].detail,/₹0/);
 assert.match(result[1].detail,/₹1,250/);
 assert.match(result[1].detail,/Tuition/);
 assert.match(result[1].detail,/Transport/);
 assert.match(result[1].detail,/UPI/);
});
test('sorts fee payments and messages together; does not invent missing amounts', () => {
 const result=recentStudentActivity({fee_transactions:[{On_Date:'2026-11-13'}],parent_engagement:{queue_messages:[{created_at:'2026-11-14 09:00',subject:'New message'}]}});
 assert.equal(result[0].title,'New message');
 assert.match(result[1].detail,/Amount not recorded/);
});
