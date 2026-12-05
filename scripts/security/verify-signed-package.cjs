'use strict';
const fs=require('fs'),fsp=fs.promises,path=require('path'),os=require('os'),crypto=require('crypto'),assert=require('node:assert/strict');
const u=require('../../Source/ManagerDesktop/mandi-updater'),{digest}=require('../../Source/ManagerDesktop/mandi-build-identity');
(async()=>{
 const [file,publicPem,out]=process.argv.slice(2);
 const key=crypto.createPublicKey(await fsp.readFile(publicPem));
 if(key.asymmetricKeyType!=='ed25519')throw Error('Unexpected key type');
 const info=u.inspect(file,'0.6.10',key);assert.equal(info.m.version,'0.6.11');
 const root=await fsp.mkdtemp(path.join(os.tmpdir(),'mandi-security-package-'));
 try{
  const result=await u.stage(file,path.join(root,'exact'),'0.6.10',key);
  await u.verifySlot(result.dir,'0.6.11',key);
  const alternate=crypto.generateKeyPairSync('ed25519').publicKey;
  assert.throws(()=>u.inspect(file,'0.6.10',alternate),/Untrusted signature/);
  const changed=path.join(root,'changed.mandiupdate');await fsp.copyFile(file,changed,fs.constants.COPYFILE_EXCL);
  const fd=fs.openSync(changed,'r+');try{const b=Buffer.alloc(1);fs.readSync(fd,b,0,1,info.size-1);b[0]^=1;fs.writeSync(fd,b,0,1,info.size-1);}finally{fs.closeSync(fd);}
  await assert.rejects(u.stage(changed,path.join(root,'changed-stage'),'0.6.10',key),/File integrity failed/);
  await fsp.unlink(changed);
  // Same signed manifest with its signature removed/replaced by zero bytes; reject before staging.
  await fsp.copyFile(file,changed,fs.constants.COPYFILE_EXCL);
  const envelope={manifest:info.envelope.manifest,signature:Buffer.alloc(Buffer.from(info.envelope.signature,'base64').length).toString('base64')};
  const encoded=Buffer.from(JSON.stringify(envelope));assert.equal(encoded.length,info.offset-12);
  const fd2=fs.openSync(changed,'r+');try{fs.writeSync(fd2,encoded,0,encoded.length,12);}finally{fs.closeSync(fd2);}
  assert.throws(()=>u.inspect(changed,'0.6.10',key),/Untrusted signature/);
  await fsp.writeFile(out,JSON.stringify({packageSha256:await digest(file),base:'0.6.10',version:info.m.version,files:info.m.files,packageEd25519Valid:true,tamperedRejected:true,unsignedRejected:true,wrongKeyRejected:true,installedSlotVerified:true,scope:'Verified staging slot in isolated temporary directory; installed runtime separately verified'},null,2),{flag:'wx'});
 }finally{await fsp.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
