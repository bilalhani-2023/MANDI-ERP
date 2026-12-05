'use strict';
const assert=require('node:assert/strict'),fs=require('fs').promises,path=require('path'),os=require('os');
const probe=require('../Source/ManagerDesktop/mandi-accounting-probe');
const compat=require('../Source/ManagerDesktop/mandi-compatibility');
(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mandi-real-accounting-'));
 const backend=path.resolve(__dirname,'../Source/ManagerDesktop/ManagerServer');
 const fixture=process.env.MANDI_CI_FIXTURE;
 if(!fixture)throw Error('Missing exported accounting fixture');
 try{
 const a=path.join(root,'before'),b=path.join(root,'after');
 await probe.copy(backend,fixture,a);await probe.copy(backend,fixture,b);
 const before=await probe.snapshot(backend,a,path.join(root,'before.json'));
 const after=await probe.snapshot(backend,b,path.join(root,'after.json'));
 assert(before.businesses.length>=5);assert(before.businesses.some(x=>x.ledger.length>0&&x.inventory.length>0));
 assert(compat.compare(before,after));
 const changed=structuredClone(after);changed.businesses[0].documents.push('different movement');
 assert.throws(()=>compat.compare(before,changed),/Accounting mismatch/);
 console.log('PASS real published executable reads synthetic SQLite accounting businesses; semantic snapshots agree; comparator rejects changed document list. Same executable in both probes, not installed update acceptance.');
 }finally{await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
