'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),assert=require('node:assert/strict'),{execFileSync}=require('child_process');
const u=require('../Source/ManagerDesktop/mandi-updater');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'mandi-electron44-files-'));
try{
 const payload=path.join(root,'payload'),key=path.join(root,'key.pem');
 const pair=crypto.generateKeyPairSync('ed25519');fs.writeFileSync(key,pair.privateKey.export({type:'pkcs8',format:'pem'}));
 const required=['MANDI ERP.exe','resources/app.asar','resources/ManagerServer/ManagerServer.exe','resources.pak','icudtl.dat','ffmpeg.dll'];
 for(const f of required){const full=path.join(payload,f);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,'synthetic '+f);}
 function pack(name){const dest=path.join(root,name);execFileSync(process.execPath,[path.join(__dirname,'../scripts/make-mandiupdate.cjs'),payload,'0.6.9','0.6.10',key,dest,'app-full']);return dest;}
 const valid=pack('valid.mandiupdate');assert.equal(u.inspect(valid,'0.6.9',pair.publicKey,'app-full').m.files.length,required.length);
 fs.unlinkSync(path.join(payload,'resources.pak'));
 const incomplete=pack('incomplete.mandiupdate');assert.throws(()=>u.inspect(incomplete,'0.6.9',pair.publicKey,'app-full'),/missing resources\.pak/);
 const truncated=path.join(root,'truncated.mandiupdate');const bytes=fs.readFileSync(valid);
 fs.writeFileSync(truncated,bytes.subarray(0,bytes.length-1));assert.throws(()=>u.inspect(truncated,'0.6.9',pair.publicKey,'app-full'),/manifest byte count/);
 const extra=path.join(root,'extra.mandiupdate');fs.writeFileSync(extra,Buffer.concat([bytes,Buffer.from([0])]));assert.throws(()=>u.inspect(extra,'0.6.9',pair.publicKey,'app-full'),/manifest byte count/);
 console.log('PASS: Electron 44 required-file contract; no obsolete chrome_elf.dll assumption; missing runtime resource rejected. Fixture only.');
}finally{fs.rmSync(root,{recursive:true,force:true});}
