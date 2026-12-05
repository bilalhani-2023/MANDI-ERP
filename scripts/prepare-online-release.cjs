'use strict';
// Offline release preparation only. Never uploads, never reads a key from the repository.
const fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto');
const updater=require('../Source/ManagerDesktop/mandi-updater');
const online=require('../Source/ManagerDesktop/mandi-online-updates');
const {digest}=require('../Source/ManagerDesktop/mandi-build-identity');
(async()=>{
 const [packageFile,keyFile,outDir,channel,base,commit,buildText,expires]=process.argv.slice(2);
 if(!expires||!online.CHANNELS.includes(channel)||!/^[a-f0-9]{40}$/.test(commit)||!Number.isSafeInteger(Number(buildText))||Number(buildText)<1||Date.parse(expires)<=Date.now()||Date.parse(expires)>Date.now()+30*86400000)throw Error('Usage: package external-private-key new-output-dir channel base commit build expires (max 30 days)');
 const root=fs.realpathSync(path.resolve(__dirname,'..')),keyPath=fs.realpathSync(keyFile);
 const rel=path.relative(root,keyPath);
 if(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel))throw Error('Signing key must be outside repository');
 const privateKey=crypto.createPrivateKey(await fsp.readFile(keyPath));if(privateKey.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519 key');
 const publicKey=crypto.createPublicKey(privateKey);
 const info=updater.inspect(packageFile,base,publicKey);
 const sha256=await digest(packageFile);
 const release={base,version:info.m.version,kind:info.m.kind,bytes:info.size,sha256,commit,build:Number(buildText),notes:info.m.notes||'',compatibility:info.m.compatibility};
 const index={format:1,product:'MANDI ERP',platform:'win-x64',channel,expires,releases:[release]};
 const raw=Buffer.from(JSON.stringify(index)),signed=Buffer.from(JSON.stringify({manifest:raw.toString('base64'),signature:crypto.sign(null,raw,privateKey).toString('base64')}));
 online.verifyFeed(signed,{channel,current:base,publicKey});
 await fsp.mkdir(outDir,{recursive:false});const dir=path.join(outDir,channel);await fsp.mkdir(dir);
 const target=path.join(dir,sha256+'.mandiupdate');
 await fsp.copyFile(packageFile,target,fs.constants.COPYFILE_EXCL);
 if(await digest(target)!==sha256)throw Error('Package changed during preparation');
 await fsp.writeFile(path.join(dir,'index.json'),signed,{flag:'wx'});
 console.log(JSON.stringify({channel,version:release.version,sha256,bytes:release.bytes,publicKeyFingerprint:crypto.createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex')}));
})().catch(e=>{console.error(e);process.exitCode=1;});
