'use strict';
// Exercise startup gates with signed ephemeral metadata. Real migration stays covered by exact historical job.
const fs=require('fs').promises,path=require('path'),os=require('os'),crypto=require('crypto'),assert=require('node:assert/strict');
const journal=require('../Source/ManagerDesktop/mandi-state-journal'),startup=require('../Source/ManagerDesktop/mandi-bootstrap-startup');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mandi-bootstrap-startup-'));
 try{
 const root=path.join(dir,'Updates'),resource=path.join(dir,'MandiBootstrap');
 const pair=crypto.generateKeyPairSync('ed25519');
 const from={version:'0.6.9',commit:'a'.repeat(40),backendSha256:'b'.repeat(64)},to={version:'0.6.10',commit:'c'.repeat(40),backendSha256:'d'.repeat(64)};
 const m={format:1,product:'MANDI ERP',kind:'bundled-bootstrap',expires:new Date(Date.now()+600000).toISOString(),from,to};
 const sign=m=>{const raw=Buffer.from(JSON.stringify(m));return {manifest:raw.toString('base64'),signature:crypto.sign(null,raw,pair.privateKey).toString('base64')};};
 journal.write(root,{version:from.version,slot:null,history:[]});
 const opts={root,resource,initial:to.version,identity:to,exclusive:true,publicKey:pair.publicKey,approve:async()=>false};
 const initial=journal.read(root);
 assert.equal((await startup.prepare(opts)).status,'not-configured');
 await fs.mkdir(resource);await fs.writeFile(path.join(resource,'authorization.json'),JSON.stringify(sign(m)));
 assert.equal((await startup.prepare(opts)).status,'declined');
 await assert.rejects(startup.prepare({...opts,exclusive:false}),/Exclusive/);
 await assert.rejects(startup.prepare({...opts,identity:{...to,commit:'e'.repeat(40)}}),/identify this build/);
 await assert.rejects(startup.prepare({...opts,publicKey:crypto.generateKeyPairSync('ed25519').publicKey}),/Untrusted/);
 assert.deepEqual(journal.read(root),initial);
 journal.write(root,{version:to.version,slot:null,history:[{status:'Bootstrap committed',proof:{to}}]});
 assert.equal((await startup.prepare(opts)).status,'already-migrated');
 await fs.writeFile(path.join(resource,'authorization.json'),JSON.stringify(sign({...m,expires:'2000-01-01T00:00:00Z'})));
 assert.equal((await startup.prepare(opts)).status,'already-migrated');
 journal.write(root,{version:'0.6.11',slot:'0.6.11',history:[{status:'Bootstrap committed',proof:{to}}]});
 assert.equal((await startup.prepare(opts)).status,'already-migrated');
 journal.write(root,{version:from.version,slot:null,history:[]});
 await assert.rejects(startup.prepare(opts),/Invalid bootstrap authorization/);
 console.log('PASS startup authorization, decline, mismatched identity, wrong signer and committed retry gates. No installed bootstrap activation tested.');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
