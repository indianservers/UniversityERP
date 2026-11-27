import test from 'node:test';
import assert from 'node:assert/strict';
import {weightedPercentage, cohortRows, reportCsv, pdfZip} from './progress-workspace-domain.mjs';

test('combined percentages use applicable marks rather than average percentages', () => {
    assert.equal(weightedPercentage([{student_total:10,total_max:10},{student_total:10,total_max:100}]), 20/110*100);
    assert.equal(weightedPercentage([{student_total:1,total_max:0}]), 0);
});
test('cohort status distinguishes incomplete, failed and passing reports', () => {
    const result = cohortRows(['Incomplete','Fail','Pass'].map(result => ({student:{stud_id:result},exam_reports:[{student_total:40,total_max:100,result}]})));
    assert.deepEqual(result.map(row=>row.status), ['Incomplete','Needs improvement','Pass']);
    assert.equal(cohortRows([{student:{}}])[0].status, 'No marks');
});
test('CSV preserves absent/zero marks and escapes spreadsheet formulas', () => {
    const text=reportCsv([{student:{name:'=1+1',stud_id:'S1'},exam_reports:[{exam:'Exam',subjects:[{name:'Maths',student_mark:'AB',max_mark:100,status:'Absent'},{name:'Science',student_mark:0,max_mark:100,status:'Fail'}]}]}]);
    assert.match(text, /"'=1\+1"/);
    assert.match(text, /"AB"/);
    assert.match(text, /"0"/);
});
test('ZIP stores separate original PDF blobs with a central directory', async () => {
    const zip=await pdfZip([{name:'Student_1.pdf',blob:new Blob(['%PDF-1.4\nStudent one'])},{name:'Student_2.pdf',blob:new Blob(['%PDF-1.4\nStudent two'])}]);
    const bytes=new Uint8Array(await zip.arrayBuffer());
    const view=new DataView(bytes.buffer);
    assert.equal(view.getUint32(0,true),0x04034b50);
    assert.equal(view.getUint32(bytes.length-22,true),0x06054b50);
    assert.equal(view.getUint16(bytes.length-12,true),2);
    assert.match(new TextDecoder().decode(bytes), /Student_1.pdf/);
    assert.match(new TextDecoder().decode(bytes), /Student_2.pdf/);
});
