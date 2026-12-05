'use strict';
const assert=require('node:assert/strict'),{evaluateGate}=require('../scripts/security/gate-engine.cjs'),p=require('../scripts/security/required-gates.json');
const ctx={commit:'a'.repeat(40),run:'42',candidateSha256:'b'.repeat(64),version:'0.6.11',now:Date.now(),receiptHashes:{}};
const r={},review={receipts:{}};
for(const [id,rule] of Object.entries(p.automated)){
 r[id]={status:'passed',commit:ctx.commit,run:ctx.run,candidateSha256:ctx.candidateSha256,version:ctx.version,completedUtc:new Date(ctx.now).toISOString(),evidence:rule.rawRequired.map(name=>({name,sha256:'c'.repeat(64)})),checks:Object.fromEntries(rule.checks.map(k=>[k,true])),details:{definitionsVersion:'fixture',scanEventIds:[1000,1001],oldPid:1,newPid:2,backendVersion:ctx.version,businesses:8}};
 ctx.receiptHashes[id]='d'.repeat(64);review.receipts[id]='d'.repeat(64);
}
const run=(a=r,b=review,v=()=>true)=>evaluateGate(p,ctx,a,b,v);
assert.equal(run().allowed,true);
assert.equal(run({}).allowed,false);
assert.equal(run(r,null).allowed,false);
assert.equal(run(r,review,()=>false).allowed,false);
for(const id of Object.keys(r)){const missing={...r};delete missing[id];assert.equal(run(missing).allowed,false);for(const k of p.automated[id].checks){const change={...r,[id]:{...r[id],checks:{...r[id].checks,[k]:false}}};assert.equal(run(change).allowed,false);}}
assert.equal(run({...r,'SEC-01':{...r['SEC-01'],candidateSha256:'x'}}).allowed,false);
assert.equal(run({...r,'SEC-11':{...r['SEC-11'],status:'failed'}}).allowed,false);
assert.equal(run({...r,'SEC-07':{...r['SEC-07'],details:{oldPid:1,newPid:1,backendVersion:ctx.version}}}).allowed,false);
assert.equal(run({...r,'SEC-01':{...r['SEC-01'],evidence:[]}}).allowed,false);
assert.equal(run({...r,'SEC-05':{...r['SEC-05'],evidence:[{name:'unrelated.txt',sha256:'c'.repeat(64)}]}}).allowed,false);
console.log('PASS synthetic gate-policy tests only; not release evidence');
