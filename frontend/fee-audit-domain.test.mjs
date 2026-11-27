import test from 'node:test';
import assert from 'node:assert/strict';
import { changeRows, escapeHtml, payload, trendDelta, periodBounds } from './fee-audit-domain.mjs';

test('historical transaction columns map to update fields without inventing old values', () => {
    const rows = changeRows(JSON.stringify({ before: { Amount_Paid: 400, Type: 'Tuition' }, after: { amount_paid: 500, fee_type: 'Tuition', details: 'Revised' } }));
    assert.equal(rows[0].changed, true);
    assert.equal(rows[0].before, 400);
    assert.equal(rows[1].changed, false);
    assert.equal(rows[2].available, false);
    assert.equal(rows[2].before, undefined);
    assert.deepEqual(changeRows('{invalid JSON'), []);
    assert.deepEqual(changeRows('{"amount":500}'), []);
    assert.deepEqual(changeRows('null'), []);
    assert.deepEqual(changeRows('[]'), []);
});
test('untrusted remarks and payload stay text', () => {
    assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    assert.deepEqual(payload(null), {});
});
test('previous period comparison handles missing and zero baselines honestly', () => {
    assert.match(trendDelta(10,0,true), /No events/);
    assert.equal(trendDelta(10,5,true), '+100.0% vs previous period');
    assert.match(trendDelta(0,5,false), /bounded date range/);
});
test('chart calendar ranges handle leap years and year boundaries without timezone drift', () => {
    assert.deepEqual(periodBounds('2024-02-01','monthly'), ['2024-02-01','2024-02-29']);
    assert.deepEqual(periodBounds('2026-12-28','weekly'), ['2026-12-28','2027-01-03']);
    assert.deepEqual(periodBounds('2026-11-09','daily'), ['2026-11-09','2026-11-09']);
});
