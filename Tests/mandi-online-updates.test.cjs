'use strict';
const fs=require('fs'),fsp=fs.promises,path=require('path'),os=require('os'),crypto=require('crypto'),assert=require('node:assert/strict'),{execFileSync}=require('child_process');
const online=require('../Source/ManagerDesktop/mandi-online-updates');
const {MATRIX}=require('../Source/ManagerDesktop/mandi-compatibility');
(async()=>{
 const temp=await fsp.mkdtemp(path.join(os.tmpdir(),'mandi-online-'));
 try{
 const pair=crypto.generateKeyPairSync('ed25519'),key=path.join(temp,'key.pem');await fsp.writeFile(key,pair.privateKey.export({type:'pkcs8',format:'pem'}));
 const payload=path.join(temp,'payload');await fsp.mkdir(payload);await fsp.writeFile(path.join(payload,'ManagerServer.exe'),Buffer.alloc(8192,7));
 const file=path.join(temp,'test.mandiupdate');execFileSync(process.execPath,[path.join(__dirname,'../scripts/make-mandiupdate.cjs'),payload,'0.6.9','0.6.10',key,file]);
 const bytes=await fsp.readFile(file),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
 const release={base:'0.6.9',version:'0.6.10',kind:'backend-full',bytes:bytes.length,sha256,commit:'a'.repeat(40),build:1,notes:'fixture',compatibility:MATRIX};
 const feed={format:1,product:'MANDI ERP',platform:'win-x64',channel:'stable',expires:new Date(Date.now()+60000).toISOString(),releases:[release]};
 const sign=m=>{const raw=Buffer.from(JSON.stringify(m));return Buffer.from(JSON.stringify({manifest:raw.toString('base64'),signature:crypto.sign(null,raw,pair.privateKey).toString('base64')}));};
 const opts={root:'https://updates.example.invalid/mandi/',channel:'stable',current:'0.6.9',publicKey:pair.publicKey};
 assert.throws(()=>online.baseUrl('http://example.invalid/'),/HTTPS/);
 assert.throws(()=>online.baseUrl('https://user:pass@example.invalid/'),/HTTPS/);
 assert.deepEqual(await online.check({...opts,request:async(url,o)=>{assert.equal(url.href,opts.root+'stable/index.json');assert.equal(o.redirect,'error');return new Response(sign(feed));}}),release);
 assert.throws(()=>online.verifyFeed(sign({...feed,channel:'testing'}),opts),/Invalid/);
 assert.throws(()=>online.verifyFeed(sign({...feed,expires:'2000-01-01T00:00:00Z'}),opts),/expired/);
 assert.throws(()=>online.verifyFeed(sign(feed),{...opts,publicKey:crypto.generateKeyPairSync('ed25519').publicKey}),/signature/);
 const cacheDir=path.join(temp,'cache');await fsp.mkdir(cacheDir);
 const dl={...opts,release,cacheDir};
 const part=path.join(cacheDir,sha256+'.mandiupdate.part'),cut=1024;
 // Interrupted short body must remain resumable and never be installed.
 await assert.rejects(online.download({...dl,request:async()=>new Response(bytes.subarray(0,cut))}),/Incomplete/);
 assert.equal((await fsp.stat(part)).size,cut);
 const result=await online.download({...dl,request:async(url,o)=>{assert.equal(o.headers.Range,'bytes='+cut+'-');return new Response(bytes.subarray(cut),{status:206,headers:{'Content-Range':'bytes '+cut+'-'+(bytes.length-1)+'/'+bytes.length}});}});
 assert.deepEqual(await fsp.readFile(result),bytes);
 await fsp.rm(result);await fsp.writeFile(part,bytes.subarray(0,cut));
 await assert.rejects(online.download({...dl,request:async()=>new Response(bytes.subarray(cut),{status:206,headers:{'Content-Range':'bytes 0-1/2'}})}),/resume range/);
 await fsp.rm(part);const damaged=Buffer.from(bytes);damaged[damaged.length-1]^=1;
 await assert.rejects(online.download({...dl,request:async()=>new Response(damaged)}),/SHA256/);
 const out=path.join(temp,'publication');
 execFileSync(process.execPath,[path.join(__dirname,'../scripts/prepare-online-release.cjs'),file,key,out,'stable','0.6.9','a'.repeat(40),'1',feed.expires]);
 const published=await fsp.readFile(path.join(out,'stable','index.json'));
 assert.deepEqual(online.verifyFeed(published,opts)[0],{...release,notes:require('../Source/ManagerDesktop/mandi-updater').inspect(file,'0.6.9',pair.publicKey).m.notes});
 assert.deepEqual(await fsp.readFile(path.join(out,'stable',sha256+'.mandiupdate')),bytes);
 console.log('PASS signed feed, expiry, channel and key checks, incomplete download, Range resume, invalid range and corrupted package. Mock transport; not real HTTPS or installed activation.');
 }finally{await fsp.rm(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
