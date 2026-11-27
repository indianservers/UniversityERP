import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { compareDrafts } from './coe-draft.js';

test('combines independent edits and treats a scored zero and an omission as distinct', () => {
    const base = {scores:{A:'1',B:'0',C:'4.00'},comments:'Before'};
    const local = {scores:{A:'0',B:'0',C:'4'},comments:'Before'};
    const saved = {scores:{A:'0',B:'2',C:'4'},not_attempted:['A'],comments:'Updated'};
    const comparison = compareDrafts(base,local,saved,[{label:'A'},{label:'B'},{label:'C'}]);
    assert.equal(comparison.conflicts.length,1);
    const [conflict] = comparison.conflicts;
    assert.equal(conflict.label,'Question A');
    assert.deepEqual(comparison.resolve(new Map([[conflict,'local']])),{
        scores:{A:'0',B:'2',C:'4'},not_attempted:[],comments:'Updated',annotations:[],
    });
    assert.deepEqual(comparison.resolve(new Map([[conflict,'server']])).not_attempted,['A']);
});
