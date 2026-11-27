import test from 'node:test';
import assert from 'node:assert/strict';
import {feeDate,todaysFeeSummary} from './fee-summary.mjs';
test('today totals include legacy and ISO fee dates',()=>{
    const data=[{On_Date:'07-11-2026',Amount_Paid:500,Fee_Reciept_No:null},{On_Date:'2026-11-07 10:00:00',Amount_Paid:'250',Fee_Reciept_No:4},{On_Date:'07/11/2026',Amount_Paid:100,Fee_Reciept_No:4},{On_Date:'2026-11-06',Amount_Paid:900,Fee_Reciept_No:5}];
    assert.deepEqual(todaysFeeSummary(data,'2026-11-07'),{collected:850,receipts:1});
});
test('invalid dates and amounts do not break totals',()=>{
    assert.equal(feeDate('not a date'),'');
    assert.deepEqual(todaysFeeSummary([{On_Date:'2026-11-07',Amount_Paid:'bad',Fee_Reciept_No:''}],'2026-11-07'),{collected:0,receipts:0});
});
