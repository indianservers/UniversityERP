import assert from 'node:assert/strict';
import test from 'node:test';
import { attendanceAnalysis, attendanceTrends } from './college-attendance-analysis.js';

const registration = {
    enrolment_id: 1, subject_id: 10, lab_batch_id: 5, minimum_percent: '75.00',
    duty_leave_counts: true, calculation_scope: 'aggregate', eligibility: 'eligible',
};
const sessions = [
    { id: 1, subject_id: 10, session_date: '2026-11-02', status: 'held' },
    { id: 2, subject_id: 10, session_date: '2026-11-03', status: 'held', lab_batch_id: 5 },
    { id: 3, subject_id: 20, session_date: '2026-11-03', status: 'held' },
    { id: 4, subject_id: 10, session_date: '2026-11-04', status: 'cancelled' },
    { id: 5, subject_id: 10, session_date: '2026-11-05', status: 'scheduled' },
    { id: 6, subject_id: 10, session_date: '2026-11-09', status: 'scheduled', lab_batch_id: 5 },
    { id: 7, subject_id: 10, session_date: '2026-11-09', status: 'scheduled', lab_batch_id: 6 },
    { id: 8, subject_id: 10, session_date: '2026-11-10', status: 'scheduled' },
    { id: 9, subject_id: 20, session_date: '2026-11-10', status: 'held' },
];
const marks = [[1, 'duty_leave'], [2, 'absent'], [3, 'present'], [5, 'present'], [9, 'present']]
    .map(([session_id, status]) => ({ session_id, status, enrolment_id: 1 }));

test('student window, cutoff eligibility and future lab sessions use separate scopes', () => {
    const [row] = attendanceAnalysis([registration, { ...registration, subject_id: 20 }], { sessions, marks },
        { from: '2026-11-03', to: '2026-11-05', cutoff: '2026-11-09', today: '2026-11-06' });
    assert.deepEqual(row.window.map(item => item.id), [2, 4, 5]);
    assert.equal(row.held, 1);
    assert.equal(row.percent, 0);
    assert.equal(row.cutoffTotals.percent, 50);
    assert.equal(row.eligibilityPercent, 200 / 3);
    assert.equal(row.eligibility, 'shortage');
    assert.equal(row.missed, 1);
    assert.equal(row.needed, 2);
    assert.equal(row.remaining, 1);
});

test('weekly comparisons count shared sessions once per group and honor duty leave policy', () => {
    const rows = attendanceAnalysis([registration, { ...registration, enrolment_id: 2, duty_leave_counts: false }], {
        sessions, marks: [...marks, ...marks.map(mark => ({ ...mark, enrolment_id: 2 }))],
    }, { today: '2026-11-06' });
    const [week] = attendanceTrends(rows, () => 'Section A');
    assert.equal(week.week, '2026-11-02');
    assert.equal(week.sessions.size, 2);
    assert.equal(week.marks, 4);
    assert.equal(week.attended, 1);
});

test('full attendance cannot be recovered after an absence and saved decisions apply to previews', () => {
    const [row] = attendanceAnalysis([{ ...registration, minimum_percent: 100, decision: 'condoned' }],
        { sessions, marks }, { cutoff: '2026-11-09', today: '2026-11-06' });
    assert.equal(row.needed, Infinity);
    assert.equal(row.eligibility, 'condoned');
});


test('scheduled sections are counted only for members of their roster', () => {
    const [row] = attendanceAnalysis([{ ...registration, section: 'A' }], {
        sessions: [
            { id: 1, subject_id: 10, session_date: '2026-11-09', status: 'scheduled', target_section: 'A' },
            { id: 2, subject_id: 10, session_date: '2026-11-09', status: 'scheduled', target_section: 'B' },
        ],
        marks: [],
    }, { today: '2026-11-08' });
    assert.deepEqual(row.window.map(session => session.id), [1]);
    assert.equal(row.remaining, 1);
});
