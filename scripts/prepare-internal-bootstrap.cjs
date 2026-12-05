'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {digest}=require('../Source/ManagerDesktop/mandi-build-identity');
(async()=>{
 if(process.env.GITHUB_ACTIONS!=='true')throw Error('CI only');
 const [work,legacy,expectedFingerprint]=process.argv.slice(2),desktop=path.resolve(__dirname,'../Source/ManagerDesktop');
 const meta=JSON.parse(fs.readFileSync(path.join(desktop,'mandi-build-identity.json')));
 if(meta.shell!=='0.6.10')throw Error('Wrong bootstrap version');
 const privateKey=crypto.createPrivateKey(fs.readFileSync(path.join(work,'private.pem')));
 if(privateKey.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519 development signing key');
 const publicKey=crypto.createPublicKey(privateKey);
 const fingerprint=crypto.createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');
 if(expectedFingerprint&&fingerprint!==expectedFingerprint.toLowerCase())throw Error('Development signer differs from owner-approved fingerprint');
 fs.writeFileSync(path.join(desktop,'mandi-update-public.pem'),publicKey.export({type:'spki',format:'pem'}),{flag:'wx'});
 // Local-only channel: never embed localhost, GitHub credentials, or a public URL.
 if(fs.existsSync(path.join(desktop,'mandi-update-channel.json')))throw Error('Unexpected online channel');
 const resource=path.join(desktop,'MandiBootstrap');fs.mkdirSync(resource);
 fs.cpSync(legacy,path.join(resource,'LegacyBackend'),{recursive:true,force:false,errorOnExist:true});
 const old=await digest(path.join(resource,'LegacyBackend','ManagerServer.exe'));
 if(old!=='88b77dab715e329ba82a3c53e9c50ad311aa07fc35a06129427a41f7b0253bdc')throw Error('Historical backend mismatch');
 const m={format:1,product:'MANDI ERP',kind:'bundled-bootstrap',expires:new Date(Date.now()+30*86400000).toISOString(),from:{version:'0.6.9',commit:'d71f79fed32264fc7da4dbb0a564000f99e2b70d',backendSha256:old},to:{version:meta.shell,commit:meta.commit,backendSha256:meta.backendSha256}};
 const raw=Buffer.from(JSON.stringify(m));fs.writeFileSync(path.join(resource,'authorization.json'),JSON.stringify({manifest:raw.toString('base64'),signature:crypto.sign(null,raw,privateKey).toString('base64')}),{flag:'wx'});
 const pkg=JSON.parse(fs.readFileSync(path.join(desktop,'package.json')));
 pkg.build.extraResources.push({from:'MandiBootstrap',to:'MandiBootstrap'});
 fs.writeFileSync(path.join(desktop,'package.json'),JSON.stringify(pkg,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
