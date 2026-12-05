'use strict';
// Local signed backend releases. The installed Electron shell and its shortcuts never move.
// Production trust is embedded at build time; no user-supplied public keys are accepted.
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const {pipeline}=require('stream/promises');
const {Transform}=require('stream');
const MAX=1024*1024*1024;
const version=v=>{if(typeof v!=='string'||!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v))throw Error('Invalid version');return v.split('.').map(Number);};
const greater=(a,b)=>{a=version(a);b=version(b);for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];return false;};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function readState(root,initial){const file=path.join(root,'state.json');if(!fs.existsSync(file))return {version:initial,slot:null,history:[]};const s=JSON.parse(fs.readFileSync(file,'utf8'));version(s.version);if(s.slot!==null&&s.slot!==s.version)throw Error('Invalid active slot');return s;}
function writeState(root,s){const file=path.join(root,'state.json'),tmp=file+'.tmp';const fd=fs.openSync(tmp,'w');try{fs.writeFileSync(fd,JSON.stringify(s));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(tmp,file);}
function active(root,initial,bundled){const s=readState(root,initial);return s.slot?path.join(root,'versions',s.slot):bundled;}
function key(){const f=path.join(__dirname,'mandi-update-public.pem');if(!fs.existsSync(f))throw Error('No trusted update signing key configured');return fs.readFileSync(f);}
function inspect(file,current,publicKey=key()){
 const fd=fs.openSync(file,'r');try{
 const size=fs.fstatSync(fd).size;if(size<12||size>MAX)throw Error('Invalid package size');
 const h=Buffer.alloc(12);if(fs.readSync(fd,h,0,12,0)!==12||h.subarray(0,8).toString()!=='MANDIUP1')throw Error('Invalid package header');
 const n=h.readUInt32LE(8);if(n<1||n>65536||12+n>=size)throw Error('Invalid manifest size');
 const bytes=Buffer.alloc(n);if(fs.readSync(fd,bytes,0,n,12)!==n)throw Error('Truncated manifest');
 const envelope=JSON.parse(bytes.toString('utf8')), raw=Buffer.from(envelope.manifest,'base64'),sig=Buffer.from(envelope.signature,'base64');
 if(!crypto.verify(null,raw,publicKey,sig))throw Error('Untrusted signature');
 const m=JSON.parse(raw.toString('utf8'));
 if(m.format!==1||m.product!=='MANDI ERP'||m.platform!=='win-x64'||m.kind!=='backend-full'||m.base!==current||!greater(m.version,current)||m.schemaCompatibility!=='unchanged')throw Error('Incompatible release');
 if(!Array.isArray(m.files)||m.files.length<1||m.files.length>5000)throw Error('Invalid files');
 let offset=12+n;const seen=new Set();
 for(const f of m.files){
 if(typeof f.name!=='string'||!f.name.split('/').every(x=>/^[a-zA-Z0-9_.-]+$/.test(x)&&x!=='.'&&x!=='..'&&!x.endsWith('.')&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x))||seen.has(f.name.toLowerCase())||!Number.isSafeInteger(f.size)||f.size<0||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Unsafe file manifest');
 seen.add(f.name.toLowerCase());offset+=f.size;
 }
 if(offset!==size||!seen.has('managerserver.exe'))throw Error('Incomplete package');
 return {m,offset:12+n,size};
 }finally{fs.closeSync(fd);}
}
async function stage(file,root,current,publicKey=key()){
 const info=inspect(file,current,publicKey);fs.mkdirSync(root,{recursive:true});const stat=fs.statfsSync(root);
 if(stat.bavail*stat.bsize<info.size*2+100*1024*1024)throw Error('Insufficient disk space');
 const versions=path.join(root,'versions');fs.mkdirSync(versions,{recursive:true});
 const dest=path.join(versions,info.m.version);if(fs.existsSync(dest))throw Error('Version already staged; review previous attempt');
 const temp=fs.mkdtempSync(path.join(versions,'.stage-'));let offset=info.offset;
 try{
 for(const f of info.m.files){const out=path.join(temp,...f.name.split('/'));fs.mkdirSync(path.dirname(out),{recursive:true});const digest=crypto.createHash('sha256');
 if(f.size===0){fs.writeFileSync(out,'',{flag:'wx'});}else{await pipeline(fs.createReadStream(file,{start:offset,end:offset+f.size-1}),new Transform({transform(chunk,enc,cb){digest.update(chunk);cb(null,chunk);}}),fs.createWriteStream(out,{flags:'wx'}));}
 if(fs.statSync(out).size!==f.size||digest.digest('hex')!==f.sha256)throw Error('File integrity failed: '+f.name);offset+=f.size;
 }
 fs.renameSync(temp,dest);return {manifest:info.m,dir:dest};
 }catch(e){fs.rmSync(temp,{recursive:true,force:true});throw e;}
}
async function apply({file,root,initial,publicKey,stop,preflight,restart}){
 fs.mkdirSync(root,{recursive:true});
 // The Electron single-instance lock is the cross-process lock; this lock prevents concurrent requests.
 const lock=path.join(root,'update.lock');let fd;
 try{fd=fs.openSync(lock,'wx');}catch{throw Error('Update already running or interrupted; inspect recovery log');}
 let candidate,previous,activated=false;
 try{
 previous=readState(root,initial);
 candidate=await stage(file,root,previous.version,publicKey);
 await stop();
 // Test against a disposable copy of the closed accounting data before changing active version.
 await preflight(candidate.dir);
 const next={version:candidate.manifest.version,slot:candidate.manifest.version,history:[...previous.history,{version:candidate.manifest.version,date:new Date().toISOString(),status:'preflight-passed',notes:candidate.manifest.notes||''}]};
 writeState(root,next);activated=true;
 await restart(candidate.dir);
 next.history[next.history.length-1].status='activated';writeState(root,next);
 return next;
 }catch(e){
 // Never restore a data snapshot over live accounting data. Once live startup has been attempted,
 // automatic downgrade is unsafe unless separately proven; preserve the active slot for recovery.
 if(previous&&!activated){previous.history.push({version:candidate?.manifest.version||'unknown',date:new Date().toISOString(),status:'rejected',error:e.message});writeState(root,previous);if(candidate)fs.rmSync(candidate.dir,{recursive:true,force:true});}
 throw e;
 }finally{fs.closeSync(fd);fs.rmSync(lock,{force:true});}
}
module.exports={readState,active,inspect,stage,apply,greater};
