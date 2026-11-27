import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMobile,reviewRecipients,selectedContacts,futureSchedule} from './communication-core.mjs';
test('normalizes Indian local and international numbers',()=>{assert.equal(normalizeMobile('9618222220'),'919618222220');assert.equal(normalizeMobile('+91 96182 22220'),'919618222220');assert.equal(normalizeMobile('00919618222220'),'919618222220');assert.equal(normalizeMobile('abc9618222220'),'');assert.equal(normalizeMobile(''),'');});
test('chat has only active recipient; broadcasts start empty',()=>{const rows=[{id:'a'},{id:'b'}];assert.deepEqual(selectedContacts(rows,new Set(),'broadcast','a'),[]);assert.deepEqual(selectedContacts(rows,new Set(['a','b']),'chat','b'),[{id:'b'}]);});
test('review excludes invalid numbers and unresolved financial fields',()=>{const r=reviewRecipients([{mobile_number:'bad',message:'Hello'},{mobile_number:'9618222220',message:'Due [Fee data unavailable]'}]);assert.equal(r.recipients.length,0);assert.equal(r.excluded.length,2);});
test('shared numbers are explicit; deduplication is optional',()=>{const rows=[{mobile_number:'9618222220',message:'Student A'},{mobile_number:'+919618222220',message:'Student B'}];assert.equal(reviewRecipients(rows).shared,1);assert.equal(reviewRecipients(rows,{deduplicate:true}).recipients.length,1);});
test('schedule rejects past time and preserves timezone',()=>{assert.throws(()=>futureSchedule('2020-01-01',Date.now()));assert.equal(futureSchedule('2030-01-01T10:00:00+05:30',0),'2030-01-01T04:30:00.000Z');});

test('unresolved subject blocks a reviewed message',()=>{const result=reviewRecipients([{mobile_number:'+919618222220',subject:'{{exam_name}}',message:'Exam notice'}]);assert.equal(result.recipients.length,0);});

test('deduplication preserves text and PDF parts for the same student',()=>{const rows=[{stud_id:'A',mobile_number:'+919618222220',message:'Text report',delivery_part:'text'},{stud_id:'A',mobile_number:'+919618222220',message:'PDF report',delivery_part:'pdf'}];const result=reviewRecipients(rows,{deduplicate:true});assert.equal(result.recipients.length,2);assert.equal(result.shared,0);});
