import assert from 'node:assert/strict';
import test from 'node:test';
import {
    normalizeMark,
    calculateRow,
    importPreview,
} from './marks-entry-domain.js';
const papers = [
    { index: 1, name: 'Hindi', max: 100, pass: 35 },
    { index: 2, name: 'English', max: 50, pass: 20 },
];
const rules = [
    { Grade: 'A', Min: 80, Max: 100 },
    { Grade: 'B', Min: 0, Max: 79.9 },
];
test('weighted totals, grade boundary and subject failure', () => {
    assert.deepEqual(calculateRow({ mark1: 80, mark2: 40 }, papers, rules), {
        total: 120,
        total_max: 150,
        percentage: 80,
        grade: 'A',
        result: 'Pass',
        _complete: true,
    });
    assert.equal(
        calculateRow({ mark1: 100, mark2: 19 }, papers, rules).result,
        'Fail',
    );
});
test('missing, zero, absent and exempt are distinct', () => {
    assert.equal(
        calculateRow({ mark1: null, mark2: 40 }, papers, rules).result,
        'Incomplete',
    );
    assert.equal(
        calculateRow({ mark1: 0, mark2: 40 }, papers, rules).result,
        'Fail',
    );
    assert.equal(
        calculateRow({ mark1: 'AB', mark2: 40 }, papers, rules).result,
        'Fail',
    );
    assert.equal(
        calculateRow({ mark1: 'EX', mark2: 40 }, papers, rules).percentage,
        80,
    );
    assert.equal(
        calculateRow({ mark1: 'EX', mark2: 'EX' }, papers, rules).result,
        'Exempt',
    );
});
test('validation refuses invalid values but accepts legitimate zero and states', () => {
    for (const v of [-1, 101, 'abc', Infinity, '1e2'])
        assert.throws(() => normalizeMark(v, 100));
    assert.equal(normalizeMark('', 100), null);
    assert.equal(normalizeMark('0', 100), 0);
    assert.equal(normalizeMark('ab', 100), 'AB');
    assert.equal(normalizeMark('ex', 100), 'EX');
});
test('Excel import maps IDs and subjects, detects duplicates and out of bounds', () => {
    const rows = [{ id: 1, stud_id: '001', name: 'A' }];
    const good = importPreview(
        [
            ['Student ID', 'English', 'Hindi'],
            ['001', 40, 80],
        ],
        rows,
        papers,
    );
    assert.equal(good.errors.length, 0);
    assert.deepEqual(
        good.changes.map((c) => c.value),
        [40, 80],
    );
    const bad = importPreview(
        [
            ['Student ID', 'English'],
            ['001', 80],
            ['001', 20],
            ['unknown', 20],
        ],
        rows,
        papers,
    );
    assert.equal(bad.errors.length, 3);
    assert.throws(
        () => importPreview([['Student ID', 'Hindi', 'Hindi']], rows, papers),
        /Duplicate subject/,
    );
});
