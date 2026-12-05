'use strict';
// Verify actual HTTPS delivery with the same transport and pinned public key as the application.
// Read-only against server. Temporary package bytes only; no activation, no accounting access.
const fs=require('fs').promises,path=require('path'),os=require('os'),crypto=require('crypto');
const online=require('../Source/ManagerDesktop/mandi-online-updates');
(async()=>{
 const [root,keyFile,expectedKey,expectedPackage]=process.argv.slice(2);
 if(!/^[a-f0-9]{64}$/i.test(expectedKey||'')||!/^[a-f0-9]{64}$/i.test(expectedPackage||''))throw Error('Usage: https-root public-pem approved-key-sha256 approved-package-sha256');
 const key=crypto.createPublicKey(await fs.readFile(keyFile));if(key.asymmetricKeyType!=='ed25519')throw Error('Expected public Ed25519 key');
 if(crypto.createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex')!==expectedKey.toLowerCase())throw Error('Wrong trusted public key');
 const release=await online.check({root,channel:'stable',current:'0.6.10',publicKey:key});
 if(!release||release.version!=='0.6.11'||release.sha256!==expectedPackage.toLowerCase())throw Error('Wrong release');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mandi-prod-endpoint-'));
 try{
  const offset=65536;if(release.bytes<=offset)throw Error('Unexpected package size');
  const url=new URL('stable/'+release.sha256+'.mandiupdate',online.baseUrl(root));
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Range:'bytes=0-'+(offset-1),'Accept-Encoding':'identity'}});
  if(r.status!==206||r.headers.get('content-range')!=='bytes 0-'+(offset-1)+'/'+release.bytes||!r.body)throw Error('Host does not support exact ranges');
  if(r.headers.get('content-encoding')&&!['identity'].includes(r.headers.get('content-encoding')))throw Error('Encoded package not allowed');
  const chunks=[];let count=0;
  for await(const chunk of r.body){count+=chunk.length;if(count>offset)throw Error('Unexpected response size');chunks.push(Buffer.from(chunk));}
  if(count!==offset)throw Error('Incomplete initial range');
  await fs.writeFile(path.join(dir,release.sha256+'.mandiupdate.part'),Buffer.concat(chunks),{flag:'wx'});
  await online.download({root,channel:'stable',release,current:'0.6.10',cacheDir:dir,publicKey:key});
  console.log(JSON.stringify({status:'https-signature-range-package-verified-not-activation',version:release.version,bytes:release.bytes,sha256:release.sha256}));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
