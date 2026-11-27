import test from 'node:test';
import assert from 'node:assert/strict';
import {ResourcePool} from './marks-analysis-resources.mjs';
test('concurrent and repeated photo uses share a single request, including missing photos', async () => {
    let calls = 0;
    const pool = new ResourcePool(async key => { calls++; return key === 'missing' ? null : key; });
    assert.deepEqual(await Promise.all([pool.get('one'), pool.get('one'), pool.get('missing')]), ['one','one',null]);
    assert.equal(await pool.get('missing'), null);
    assert.equal(calls, 2);
});
test('photo requests are bounded and errors remain retryable', async () => {
    let active=0, maximum=0, fail=true;
    const pool=new ResourcePool(async key => {
        active++; maximum=Math.max(maximum,active);
        await new Promise(resolve=>setTimeout(resolve,2)); active--;
        if(key==='retry' && fail){fail=false;throw Error('temporary');}
        return key;
    },2);
    await Promise.all(Array.from({length:8},(_,i)=>pool.get(String(i))));
    assert.equal(maximum,2);
    await assert.rejects(pool.get('retry'));
    assert.equal(await pool.get('retry'),'retry');
});
