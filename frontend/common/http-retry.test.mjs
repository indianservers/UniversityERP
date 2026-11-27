import test from 'node:test';
import assert from 'node:assert/strict';
import {retryReadResponse} from './http-retry.mjs';
const response=(status,after='')=>({status,headers:{get:()=>after}});
test('busy school retries with Retry-After; successful sign-in is retained',async()=>{
    let requests=0;const waits=[];
    const result=await retryReadResponse(async()=>++requests===1?response(429,'5'):response(200),{wait:async ms=>waits.push(ms)});
    assert.equal(result.status,200);assert.equal(requests,2);assert.deepEqual(waits,[5000]);
});
test('invalid credentials and forbidden access are never retried',async()=>{
    for(const status of [401,403]){let requests=0;assert.equal((await retryReadResponse(async()=>{requests++;return response(status);})).status,status);assert.equal(requests,1);}
});
test('persistent throttling is bounded, without converting it to invalid credentials',async()=>{
    let requests=0;const result=await retryReadResponse(async()=>{requests++;return response(429);},{wait:async()=>{}});
    assert.equal(result.status,429);assert.equal(requests,3);
});
test('obsolete reads stop during retry backoff',async()=>{
    const controller=new AbortController();let requests=0;
    await assert.rejects(retryReadResponse(async()=>{requests++;controller.abort();return response(503);},{signal:controller.signal}));
    assert.equal(requests,1);
});
