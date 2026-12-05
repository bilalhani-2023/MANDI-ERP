'use strict';
const fs=require('fs').promises,path=require('path'),os=require('os'),assert=require('node:assert/strict'),id=require('../Source/ManagerDesktop/mandi-build-identity');
(async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mandi-build-id-'));
try{
const exe=path.join(dir,'ManagerServer.exe'),metadataFile=path.join(dir,'metadata.json');await fs.writeFile(exe,'fixture');
const meta={format:1,product:'MANDI ERP',shell:'0.6.10',backendVersion:'0.6.10',build:1,commit:'a'.repeat(40),backendSha256:await id.digest(exe)};
await fs.writeFile(metadataFile,JSON.stringify(meta));
const opts={shell:'0.6.10',bundled:dir,metadataFile};
const stale=await id.inspect({...opts,state:{version:'0.6.9',slot:null}});assert.equal(stale.activeBackend,'0.6.10');assert.equal(stale.journalVersion,'0.6.9');assert.throws(()=>id.assertCanUpdate(stale),/migration required/);
const correct=await id.inspect({...opts,state:{version:'0.6.10',slot:null}});id.assertCanUpdate(correct);
const slot=await id.inspect({...opts,state:{version:'0.6.11',slot:'0.6.11'}});assert.equal(slot.activeBackend,'0.6.11');id.assertCanUpdate(slot);
await fs.appendFile(exe,'tampered');await assert.rejects(id.inspect({...opts,state:{version:'0.6.10',slot:null}}),/identity mismatch/);
console.log('PASS actual bundled file hash, separate shell/journal identity, stale state blocks updates; no journal reset.');
}finally{await fs.rm(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
