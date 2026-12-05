'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),fsp=fs.promises,os=require('os'),path=require('path'),crypto=require('crypto'),{execFile}=require('child_process'),{promisify}=require('util'),{performance}=require('perf_hooks');
const run=promisify(execFile);
const u=require('../Source/ManagerDesktop/mandi-updater');
const diagnostic=require('../scripts/diagnose-full-package.cjs');
(async()=>{
 const temp=await fsp.mkdtemp(path.join(os.tmpdir(),'mandi-full-app-'));
 try{
 const dir=path.resolve(__dirname,'../Source/ManagerDesktop/dist/win-unpacked');
 const key=path.join(temp,'ephemeral-private.pem'),bundle=path.join(temp,'test.mandiupdate'),root=path.join(temp,'full-stage');
 const pair=crypto.generateKeyPairSync('ed25519');await fsp.writeFile(key,pair.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});
 let t=performance.now();
 await run(process.execPath,[path.join(__dirname,'../scripts/make-mandiupdate.cjs'),dir,'0.6.9','0.6.10',key,bundle,'app-full'],{timeout:180000});
 const packagingMs=Math.round(performance.now()-t);
 const report=await diagnostic.record(dir,path.resolve('evidence/full-package-inventory.json'),{bundle,publicKey:pair.publicKey});
 assert.equal(report.package.byteDifference,0,'Package byte count mismatch');
 assert.deepEqual(report.package.sourceOnly,[],'Files omitted from signed manifest');
 assert.deepEqual(report.package.manifestOnly,[],'Files unexpectedly added to signed manifest');
 assert.deepEqual(report.package.sizeMismatches,[],'File sizes differ from source');
 assert.throws(()=>u.inspect(bundle,'0.6.9',pair.publicKey),/Incompatible/); // never accepted by backend-only apply
 assert.throws(()=>u.inspect(bundle,'0.6.9',crypto.generateKeyPairSync('ed25519').publicKey,'app-full'),/signature/);
 t=performance.now();
 const staged=await u.stage(bundle,root,'0.6.9',pair.publicKey,'app-full');
 const stagingMs=Math.round(performance.now()-t);
 t=performance.now();await u.verifySlot(staged.dir,'0.6.10',pair.publicKey,'app-full');
 const verificationMs=Math.round(performance.now()-t);
 const probe=path.join(temp,'probe.json');
 t=performance.now();
 await run(path.join(staged.dir,'MANDI ERP.exe'),['--mandi-ci-probe'],{timeout:180000,windowsHide:true,env:{...process.env,MANDI_CI_PROBE_FILE:probe}});
 const startupMs=Math.round(performance.now()-t);
 const result=JSON.parse(await fsp.readFile(probe,'utf8'));
 assert.equal(result.version,'0.6.9'); // same built shell in this packaging test, NOT a new executable release
 assert.equal(result.port,15986);assert(result.windowCreated);
 assert.equal(result.dataPath,path.join(process.env.LOCALAPPDATA,'MANDI ERP Data','Data'));
 assert.equal(await fsp.readFile(path.join(result.dataPath,'ci-data-marker.txt'),'utf8').then(x=>x.trim()),'synthetic data');
 assert.equal(await fsp.readFile(path.join(result.profile,'ci-settings-marker.txt'),'utf8').then(x=>x.trim()),'synthetic settings');
 await fsp.appendFile(path.join(staged.dir,'resources','app.asar'),Buffer.from([0]));
 await assert.rejects(u.verifySlot(staged.dir,'0.6.10',pair.publicKey,'app-full'),/integrity/);
 const evidence={status:'full-package-staging-and-launch-only',packageBytes:(await fsp.stat(bundle)).size,packagingMs,stagingMs,verificationMs,startupMs,testProcessRssBytes:process.memoryUsage().rss,limitations:'Same shell version, no installed activation, no actual update or rollback, no network isolation, no production signing.'};
 await fsp.mkdir(path.resolve('evidence'),{recursive:true});await fsp.writeFile(path.resolve('evidence/full-package-staging.json'),JSON.stringify(evidence,null,2));
 console.log(JSON.stringify(evidence));
 }finally{await fsp.rm(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
