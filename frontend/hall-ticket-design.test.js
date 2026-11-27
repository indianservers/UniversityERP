import test from 'node:test';
import assert from 'node:assert/strict';
import { createHallTicketDesign, hallTicketData, isHallTicketTemplate } from './hall-ticket-design.js';
import { validateDocument, encodeDocument, decodeDocument } from './certificate-domain.js';
test('hall ticket designs use the existing document format without selecting certificates',()=>{
  assert(isHallTicketTemplate({certificate_type:'hall_ticket'}));
  assert(isHallTicketTemplate({certificateType:'Hall Ticket'}));
  assert(!isHallTicketTemplate({certificate_type:'study_certificate'}));
  const design=createHallTicketDesign();
  assert.deepEqual(validateDocument(design),[]);
  assert.deepEqual(decodeDocument(encodeDocument(design,'')),design);
});
test('actual ticket snapshots take precedence over current batch masters',()=>{
  const values=hallTicketData({stud_id:'S1',stud_name:'Student <name>',hall_ticket_no:'HT10',seat_no:'010',exam_name:'Original exam',photo_base64:'data:image/png;base64,abc',subjects:[{subject:'Maths',date:'2026-11-10',time_from:'09:30',time_to:'12:30'}],instructions:['Bring ID']},{exam_name:'Changed exam',subjects:[{subject:'Different subject'}]},{school_name:'School',address_line1:'Address'});
  assert.equal(values.name,'Student <name>');assert.equal(values.exam_name,'Original exam');assert.equal(values.hall_ticket_number,'HT10');assert.equal(values.seat_number,'010');assert.equal(values.student_photo,'data:image/png;base64,abc');assert.match(values.exam_timetable,/Maths/);assert.doesNotMatch(values.exam_timetable,/Different/);assert.equal(values.instructions,'Bring ID');
});
import { createTwoTableHallTicketDesign } from './hall-ticket-design.js';
test('two-table variant preserves timetable, photo, QR and instructions',()=>{
 const source=createHallTicketDesign(),before=structuredClone(source),design=createTwoTableHallTicketDesign(source);
 assert.deepEqual(source,before);
 for(const token of ['{{student_photo}}','{{qr_code}}','Instructions\n{{instructions}}','{{subject_a}}'])assert.deepEqual(design.pages[0].objects.find(o=>o.text===token),source.pages[0].objects.find(o=>o.text===token));
 assert.equal(design.pages[0].objects.filter(o=>o.label?.startsWith('Student details row')).length,14);
 assert.deepEqual(validateDocument(design),[]);
});
import { createHallTicketVariant } from './hall-ticket-design.js';
test('new variants fit twelve editable subject rows and keep blank rows free of unresolved tokens',()=>{
 const source=createTwoTableHallTicketDesign(createHallTicketDesign());
 for(const style of ['formal','blue','compact','mono']){
  const doc=createHallTicketVariant(source,style);
  assert.equal(doc.hallSubjectCapacity,12);
  assert.deepEqual(validateDocument(doc),[]);
  assert(doc.pages[0].objects.some(o=>o.text==='{{subject_l}}'));
  for(const o of doc.pages[0].objects){assert(o.left>=0 && o.top>=0);if(o.type==='Rect')assert(o.left+o.width<doc.width && o.top+o.height<doc.height);}
  if(style==='compact'||style==='mono'){assert(doc.width>doc.height);assert.equal(doc.recommendedTicketsPerPage,2);}
 }
});
import { layoutHallTimetableRows } from './hall-ticket-design.js';
test('merged timetables contain exactly the scheduled rows without changing saved capacity',()=>{
 for(const style of ['formal','compact']){
 const doc=createHallTicketVariant(createTwoTableHallTicketDesign(createHallTicketDesign()),style), original=structuredClone(doc);
 for(const count of [0,1,6,9,12]){
  const objects=layoutHallTimetableRows(doc.pages[0].objects,count,doc);
  const rectangles=objects.filter(o=>/^Timetable row /.test(o.label || ''));
  assert.equal(rectangles.length,(count+1)*4);
  assert(!objects.some(o=>Number(o.label?.match(/^Timetable (?:row|cell) (\d+) /)?.[1])>count));
  const bottom=Math.max(...rectangles.map(o=>o.top+o.height));
  assert(bottom<(style==='compact'?695:890));
 }
 assert.deepEqual(doc,original);
 assert.throws(()=>layoutHallTimetableRows(doc.pages[0].objects,13,doc),/up to 12/);
 }
});
