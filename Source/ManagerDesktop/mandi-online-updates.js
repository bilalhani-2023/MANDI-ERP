'use strict';
// Transport only. The existing updater remains the sole activation authority.
const fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto');
const {Readable,Transform}=require('stream'),{pipeline}=require('stream/promises');
const updater=require('./mandi-updater');
const compat=require('./mandi-compatibility');
const CHANNELS=['stable','testing','development'],MAX=1024*1024*1024;
function baseUrl(value){
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!u.pathname.endsWith('/'))throw Error('Invalid HTTPS distribution root');
 return u;
}
function endpoint(root,relative){const u=new URL(relative,baseUrl(root));if(u.origin!==baseUrl(root).origin||!u.pathname.startsWith(baseUrl(root).pathname))throw Error('Untrusted distribution URL');return u;}
function config(){const file=path.join(__dirname,'mandi-update-channel.json');if(!fs.existsSync(file))return null;const c=JSON.parse(fs.readFileSync(file,'utf8'));return {root:baseUrl(c.root).href};}
function verifyFeed(bytes,{channel,current,publicKey,now=Date.now()}){
 if(!CHANNELS.includes(channel))throw Error('Invalid channel');
 const e=JSON.parse(bytes.toString('utf8')),raw=Buffer.from(e.manifest,'base64');
 if(!crypto.verify(null,raw,publicKey,Buffer.from(e.signature,'base64')))throw Error('Untrusted release index signature');
 const m=JSON.parse(raw.toString('utf8'));
 if(m.format!==1||m.product!=='MANDI ERP'||m.platform!=='win-x64'||m.channel!==channel||!Number.isFinite(Date.parse(m.expires))||Date.parse(m.expires)<=now||!Array.isArray(m.releases)||m.releases.length>50)throw Error('Invalid or expired release index');
 const valid=[];
 for(const r of m.releases){
  if(!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(r.base)||!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(r.version)||!updater.greater(r.version,r.base)||!['backend-full','app-full'].includes(r.kind)||!Number.isSafeInteger(r.bytes)||r.bytes<12||r.bytes>MAX||!/^[a-f0-9]{64}$/.test(r.sha256)||!/^[a-f0-9]{40}$/.test(r.commit)||!Number.isSafeInteger(r.build)||r.build<1||typeof r.notes!=='string'||r.notes.length>8000)throw Error('Invalid signed release entry');
  if(r.base!==current||r.kind!=='backend-full')continue; // Full shell activation deliberately gated.
  compat.validate(r.compatibility);
  valid.push(r);
 }
 return valid.sort((a,b)=>updater.greater(a.version,b.version)?-1:updater.greater(b.version,a.version)?1:0);
}
async function check({root,channel,current,publicKey=updater.trustedKey(),request=fetch}){
 const response=await request(endpoint(root,channel+'/index.json'),{redirect:'error',signal:AbortSignal.timeout(15000),cache:'no-store'});
 if(response.status!==200||!response.body)throw Error('Release index unavailable');
 const chunks=[];let size=0;
 for await(const c of response.body){size+=c.length;if(size>256*1024)throw Error('Release index too large');chunks.push(Buffer.from(c));}
 return verifyFeed(Buffer.concat(chunks),{channel,current,publicKey})[0]||null;
}
async function digest(file){const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex');}
async function length(file){try{return (await fsp.stat(file)).size;}catch(e){if(e.code==='ENOENT')return 0;throw e;}}
async function download({root,channel,release,current,cacheDir,publicKey=updater.trustedKey(),request=fetch,progress=()=>{}}){
 if(!CHANNELS.includes(channel)||release.base!==current||release.kind!=='backend-full'||!updater.greater(release.version,current)||!/^[a-f0-9]{64}$/.test(release.sha256)||!Number.isSafeInteger(release.bytes)||release.bytes<12||release.bytes>MAX)throw Error('Incompatible download');
 await fsp.mkdir(cacheDir,{recursive:true});
 const final=path.join(cacheDir,release.sha256+'.mandiupdate'),part=final+'.part';
 const lock=await fsp.open(final+'.lock','wx');
 try{
  if(await length(final)){
   if(await length(final)===release.bytes&&await digest(final)===release.sha256){const info=updater.inspect(final,current,publicKey);if(info.m.version!==release.version)throw Error('Package version mismatch');return final;}
   await fsp.rm(final,{force:true});
  }
  let offset=await length(part);if(offset>release.bytes){await fsp.rm(part,{force:true});offset=0;}
  const disk=await fsp.statfs(cacheDir,{bigint:true});if(disk.bavail*disk.bsize<BigInt(release.bytes-offset+64*1024*1024))throw Error('Insufficient download space');
  if(offset<release.bytes){
   const url=endpoint(root,channel+'/'+release.sha256+'.mandiupdate');
   const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(180000),headers:{'Accept-Encoding':'identity',...(offset?{Range:'bytes='+offset+'-'}:{})}});
   if(response.headers.get('content-encoding')&&!['identity'].includes(response.headers.get('content-encoding')))throw Error('Encoded package not allowed');
   if(response.status===206&&offset){
    const expected='bytes '+offset+'-'+(release.bytes-1)+'/'+release.bytes;
    if(response.headers.get('content-range')!==expected)throw Error('Invalid resume range');
   }else if(response.status===200){offset=0;}else throw Error('Package unavailable');
   if(!response.body)throw Error('Missing package body');
   const start=offset;let done=start;
   await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,enc,cb){
    done+=chunk.length;if(done>release.bytes)return cb(Error('Package exceeds signed size'));progress(done,release.bytes);cb(null,chunk);
   }}),fs.createWriteStream(part,{flags:start?'a':'w'}));
  }
  if(await length(part)!==release.bytes)throw Error('Incomplete download; resume available');
  if(await digest(part)!==release.sha256){await fsp.rm(part,{force:true});throw Error('Downloaded package SHA256 mismatch');}
  const info=updater.inspect(part,current,publicKey);
  if(info.m.version!==release.version)throw Error('Package version mismatch');
  await fsp.rename(part,final);return final;
 }finally{await lock.close();await fsp.rm(final+'.lock',{force:true});}
}
// Called once under the existing Electron singleton. Interrupted downloads keep .part.
async function recoverDownloads(dir){await fsp.mkdir(dir,{recursive:true});for(const name of await fsp.readdir(dir))if(/^[a-f0-9]{64}\.mandiupdate\.lock$/.test(name))await fsp.rm(path.join(dir,name),{force:true});}
module.exports={CHANNELS,baseUrl,config,verifyFeed,check,download,recoverDownloads};
