import test from 'node:test';
import assert from 'node:assert/strict';
import {escapeHtml, isOverdue, buildCalendar, parentSummaryHtml, agendaTemplates} from './student-support-domain.js';
test('untrusted notes are escaped including attribute quotes', () => {
 assert.equal(escapeHtml(`<script a="x">&'</script>`), '&lt;script a=&quot;x&quot;&gt;&amp;&#39;&lt;/script&gt;');
});
test('parent summary excludes private staff notes and contact logs', () => {
 const html=parentSummaryHtml({title:'<Review>',stud_id:'S1',meeting_date:'2026-11-06',teacher:'T1',internal_notes:'SECRET',contacts:[{notes:'PRIVATE'}],parent_summary:'Public summary',actions:[]});
 assert.match(html,/&lt;Review&gt;/); assert.match(html,/Public summary/);
 assert.doesNotMatch(html,/SECRET|PRIVATE/);
});
test('calendar exports escape injected fields and exclude private notes', () => {
 const ics=buildCalendar({id:1,kind:'meeting',title:'Review\nBEGIN:VEVENT',meeting_date:'2026-11-06',start_time:'09:00:00',duration_minutes:30,internal_notes:'SECRET',parent_summary:'Practice, read; improve'},new Date('2026-11-01T00:00:00Z'));
 assert.match(ics,/DTSTART:20261106T090000/); assert.match(ics,/DURATION:PT30M/);
 assert.match(ics,/SUMMARY:Review\\nBEGIN:VEVENT/); assert.doesNotMatch(ics,/SECRET/);
 assert.equal(ics.split('\r\n').filter(l=>l==='BEGIN:VEVENT').length,1);
 assert.throws(()=>buildCalendar({kind:'feedback'}),/start time/);
});
test('calendar folds unicode lines within the iCalendar byte limit', () => {
 const ics=buildCalendar({id:1,kind:'meeting',title:'విద్యార్థి '.repeat(30),meeting_date:'2026-11-06',start_time:'09:00',duration_minutes:15});
 for(const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line,'utf8')<=75);
});
test('templates cover learning, attendance, wellbeing and achievements', () => {
 assert.deepEqual(Object.keys(agendaTemplates),['academic','attendance','wellbeing','appreciation']);
 assert.match(agendaTemplates.academic,/review date/);
});
test('only unfinished actions before today are overdue', () => {
 for (const status of ['open','in_progress','awaiting_parent']) assert.equal(isOverdue({due_date:'2026-11-05',status}, '2026-11-06'),true);
 for (const status of ['completed','cancelled']) assert.equal(isOverdue({due_date:'2026-11-05',status}, '2026-11-06'),false);
 assert.equal(isOverdue({due_date:'2026-11-06',status:'open'}, '2026-11-06'),false);
 assert.equal(isOverdue({status:'open'}, '2026-11-06'),false);
});
