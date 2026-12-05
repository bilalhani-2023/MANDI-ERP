'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
const u=require('../Source/ManagerDesktop/mandi-updater');
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mandi-update-test-'));
 try{
 const root=path.join(temp,'updates'),dir=path.join(temp,'payload');fs.mkdirSync(dir);
 const keys=crypto.generateKeyPairSync('ed25519'),key=path.join(temp,'private.pem');fs.writeFileSync(key,keys.privateKey.export({type:'pkcs8',format:'pem'}));
 const make=(base,v)=>{fs.writeFileSync(path.join(dir,'ManagerServer.exe'),v);const f=path.join(temp,v+'.mandiupdate');execFileSync(process.execPath,[path.join(__dirname,'../scripts/make-mandiupdate.cjs'),dir,base,v,key,f]);return f;};
 const opts={root,initial:'0.6.9',publicKey:keys.publicKey,stop:async()=>{},preflight:async()=>{},restart:async()=>{}};
 const a=make('0.6.9','0.6.10'),b=make('0.6.10','0.6.11');
 await u.apply({...opts,file:a});assert.equal(u.readState(root,'0.6.9').version,'0.6.9');
 assert.equal(u.readState(root,'0.6.9').pending.phase,u.PHASE.PendingActivation);
 fs.writeFileSync(path.join(root,'update.lock'),'stale');
 await u.recover(root,'0.6.9',{exclusive:true});assert(!fs.existsSync(path.join(root,'update.lock')));
 await u.beginActivation(root,'0.6.9',dir,keys.publicKey);
 await assert.rejects(u.commitActivation(root,'0.6.9',{backend:true}),/Incomplete/);
 const health={backend:true,renderer:true,database:true};
 await u.commitActivation(root,'0.6.9',health);assert.equal(u.readState(root,'0.6.9').version,'0.6.10');
 await u.apply({...opts,file:b});await u.beginActivation(root,'0.6.9',dir,keys.publicKey);
 await u.commitActivation(root,'0.6.9',health);assert.equal(u.readState(root,'0.6.9').version,'0.6.11');
 await assert.rejects(u.apply({...opts,file:a}),/Incompatible/);
 const c=make('0.6.11','0.6.12');await assert.rejects(u.apply({...opts,file:c,preflight:async()=>{throw Error('failed preflight');}}),/failed preflight/);
 assert.equal(u.readState(root,'0.6.9').version,'0.6.11');
 const corrupted=fs.readFileSync(c);corrupted[corrupted.length-1]^=1;fs.writeFileSync(c,corrupted);
 await assert.rejects(u.apply({...opts,file:c}),/integrity/);
 assert.throws(()=>u.inspect(b,'0.6.10',crypto.generateKeyPairSync('ed25519').publicKey),/signature/);
 const d=make('0.6.11','0.6.13');
 await u.apply({...opts,file:d});await u.beginActivation(root,'0.6.9',dir,keys.publicKey);
 await u.recover(root,'0.6.9',{exclusive:true});
 assert.equal(u.readState(root,'0.6.9').pending.phase,u.PHASE.RecoveryRequired);
 await assert.rejects(u.beginActivation(root,'0.6.9',dir,keys.publicKey),/Recovery Required/);
 const active=path.join(root,'versions','0.6.11');fs.appendFileSync(path.join(active,'ManagerServer.exe'),'tamper');
 await assert.rejects(u.verifySlot(active,'0.6.11',keys.publicKey),/integrity/);
 console.log('Two signed fixture updates, incompatible release, corrupt payload, untrusted signature, failed preflight: PASS. Fixtures are not real accounting binaries.');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
