import test from 'node:test';
import assert from 'node:assert/strict';
import {contactDetails, composeUrl, reportMessage} from './progress-report-sharing.mjs';

const report = {
    school_profile: {school_name:'Test School'},
    student: {stud_id:'S-01', name:'A & B', mobile:'98765 43210', email:'student@example.com', course:'Class 1', section:'A', academic_year:'2026-27'},
    exam_reports:[{exam:'Term 1', student_total:85, total_max:100, student_percentage:85, student_grade:'A', result:'Pass', subjects:[{name:'Maths', student_mark:85, max_mark:100}]}],
};
test('drafts target the saved contact and encode message data', () => {
    assert.equal(contactDetails(report.student).mobile, '+919876543210');
    assert.match(composeUrl('whatsapp', report), /^https:\/\/wa.me\/919876543210\?text=/);
    const email = composeUrl('email', report);
    assert.match(email, /^mailto:student%40example.com\?subject=/);
    assert.match(decodeURIComponent(email), /A & B/);
    assert.match(composeUrl('sms', report), /^sms:\+919876543210\?body=/);
    assert.match(composeUrl('sms', report, true), /^sms:\+919876543210&body=/);
});
test('missing or malformed contacts cannot open a draft', () => {
    for (const student of [{}, {mobile:'123',email:'bad'}, {mobile:'javascript:alert(1)',email:'a@b.com\r\nBcc:other@example.com'}]) {
        assert.equal(composeUrl('email', {...report,student}), '');
        assert.equal(composeUrl('sms', {...report,student}), '');
        assert.equal(composeUrl('whatsapp', {...report,student}), '');
    }
});
test('SMS has real exam totals without attachment or subject details', () => {
    assert.match(reportMessage(report,'sms'), /Term 1: 85\/100 \(85%\)/);
    assert.doesNotMatch(reportMessage(report,'sms'), /Maths/);
    assert.match(reportMessage(report,'email'), /Maths: 85 \/ 100/);
});
test('each message includes only its own student and preserves absent marks', () => {
    const other = {...report, student:{stud_id:'S-02',name:'Other'},exam_reports:[{exam:'Test',subjects:[{name:'Maths',student_mark:'AB',max_mark:100}]}]};
    assert.doesNotMatch(reportMessage(other), /S-01|A & B|student@example/);
    assert.match(reportMessage(other), /Marks unavailable/);
    assert.match(reportMessage(other), /Maths: AB/);
});
