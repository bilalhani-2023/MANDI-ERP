'use strict';
// Real distinct backend executables and disposable copies of native accounting businesses.
// Process interruption is not a physical power-loss or interrupted-NSIS test.
const assert=require('node:assert/strict'),fs=require('fs').promises,path=require('path'),os=require('os'),crypto=require('crypto'),{spawn}=require('child_process'),{once}=require('events');
const u=require('../Source/ManagerDesktop/mandi-updater'),p=require('../Source/ManagerDesktop/mandi-accounting-probe'),c=require('../Source/ManagerDesktop/mandi-compatibility'),j=require('../Source/ManagerDesktop/mandi-state-journal');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 if(process.env.GITHUB_ACTIONS!=='true')throw Error('CI only');
 const [oldDir,newDir,source,packageFile,keyFile,out]=process.argv.slice(2);
 const publicKey=crypto.createPublicKey(await fs.readFile(keyFile));
 assert.notEqual((await u.fingerprint(oldDir))['ManagerServer.exe'].sha256,(await u.fingerprint(newDir))['ManagerServer.exe'].sha256,'Distinct executables required');
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mandi-delivery-recovery-'));
 let serial=0;
 async function snapshot(dir,data){
  const scratch=path.join(temp,'snap-'+(++serial));await fs.mkdir(scratch);
  try{const copy=path.join(scratch,'copy');await p.copy(dir,data,copy);return await p.snapshot(dir,copy,path.join(scratch,'snapshot.json'));}
  finally{await fs.rm(scratch,{recursive:true,force:true});}
 }
 const cases=[];
 async function scenario(name){
  const root=path.join(temp,name,'Updates'),data=path.join(temp,name,'Data');
  await fs.mkdir(path.dirname(root),{recursive:true});await p.copy(oldDir,source,data);
  await u.recover(root,'0.6.10',{exclusive:true});
  const original=await u.fingerprint(data),before=await snapshot(oldDir,data);
  assert(before.businesses.length>=5);
  const opts={file:packageFile,root,initial:'0.6.10',publicKey,data,stop:async()=>{},restart:async()=>{},preflight:async dir=>{c.compare(before,await snapshot(dir,data));return {baseline:original,accounting:before};}};
  return {root,data,original,before,opts};
 }
 async function unchanged(s){assert.deepEqual(await u.fingerprint(s.data),s.original);c.compare(s.before,await snapshot(oldDir,s.data));}
 try{
  const rejected=await scenario('failed-preflight');
  await assert.rejects(u.apply({...rejected.opts,preflight:async dir=>{
    const modified=path.join(temp,'modified');await p.copy(dir,rejected.data,modified);
    const files=await fs.readdir(path.join(modified,'Businesses'),{withFileTypes:true});
    const file=files.find(x=>x.isFile()&&x.name.endsWith('.manager'));if(!file)throw Error('Fixture business file missing');
    await fs.unlink(path.join(modified,'Businesses',file.name));
    c.compare(rejected.before,await snapshot(dir,modified));
  }}),/Business count changed|Accounting mismatch|Business identity changed/);
  assert.equal(u.readState(rejected.root,'0.6.10').version,'0.6.10');assert.equal(u.readState(rejected.root,'0.6.10').pending,null);
  await unchanged(rejected);cases.push('native accounting mismatch blocks activation; live bytes and outputs unchanged');
  const s=await scenario('interrupted-health');
  await u.apply(s.opts);
  await u.recover(s.root,'0.6.10',{exclusive:true});
  assert.equal(u.readState(s.root,'0.6.10').pending.phase,u.PHASE.PendingActivation);
  const boot=await u.beginActivation(s.root,'0.6.10',oldDir,publicKey);
  assert(boot.pending);
  const child=spawn(path.join(boot.dir,'ManagerServer.exe'),['--urls=http://127.0.0.1:15989','--edition=desktop','--path='+s.data],{cwd:boot.dir,stdio:['pipe','ignore','ignore'],windowsHide:true,env:{...process.env,MANDI_MANAGED_BACKEND:'1',MANDI_DEV_MODE:'0'}});
  const exit=once(child,'exit');
  try{
   let ready=false;
   for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Candidate exited before fault injection');try{const r=await fetch('http://127.0.0.1:15989',{signal:AbortSignal.timeout(1000)});if(r.ok){await r.text();ready=true;break;}}catch{}await sleep(300);}
   assert(ready,'Actual candidate did not start');
  }finally{if(child.exitCode===null)child.kill();await exit;}
  await u.recover(s.root,'0.6.10',{exclusive:true});
  assert.equal(u.readState(s.root,'0.6.10').pending.phase,u.PHASE.RecoveryRequired);
  await assert.rejects(u.beginActivation(s.root,'0.6.10',oldDir,publicKey),/Recovery Required/);
  await unchanged(s);
  // Simulate current accounting changing after candidate activation. Recovery must refuse.
  const changed=path.join(temp,'changed-current');await p.copy(oldDir,s.data,changed);
  const files=await fs.readdir(path.join(changed,'Businesses'),{withFileTypes:true});
  const item=files.find(x=>x.isFile()&&x.name.endsWith('.manager'));assert(item);
  await fs.unlink(path.join(changed,'Businesses',item.name));
  await assert.rejects(u.recoverPrevious({root:s.root,initial:'0.6.10',bundled:oldDir,publicKey,checkCurrent:dir=>snapshot(dir,changed)}),/Business count changed|Accounting mismatch|Business identity changed/);
  assert.equal(u.readState(s.root,'0.6.10').pending.phase,u.PHASE.RecoveryRequired);
  const recovered=await u.recoverPrevious({root:s.root,initial:'0.6.10',bundled:oldDir,publicKey,checkCurrent:dir=>snapshot(dir,s.data)});
  assert.equal(recovered.version,'0.6.10');assert.equal(recovered.failed,'0.6.11');
  await unchanged(s);cases.push('actual candidate process killed after HTTP readiness; recovery blocked on changed native accounting, succeeds with unchanged current data; no data restored');
  // Simulate torn multi-file journal commit: two valid but divergent copies MUST block.
  const n=j.names(s.root),record=j.read(s.root);await fs.writeFile(n.primary,JSON.stringify({...record.state,version:'0.6.11',slot:'0.6.11'}));
  await assert.rejects(u.recover(s.root,'0.6.10',{exclusive:true}),/Recovery Required/);
  await unchanged(s);cases.push('simulated torn journal commit fails closed; no data overwritten');
  await fs.writeFile(out,JSON.stringify({status:'passed',cases,limitations:'Process interruption and simulated torn journal only; no physical power cut, no interrupted NSIS recovery; no production data.'},null,2),{flag:'wx'});
  console.log('PASS '+cases.join('; '));
 }finally{await fs.rm(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
