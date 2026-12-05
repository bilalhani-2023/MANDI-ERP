'use strict';
// Local signed backend releases. The installed Electron shell and its shortcuts never move.
// Production trust is embedded at build time; no user-supplied public keys are accepted.
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const {pipeline}=require('stream/promises');
const {Transform}=require('stream');
const MAX=1024*1024*1024;
const FULL_FILES=['mandi erp.exe','resources/app.asar','resources/managerserver/managerserver.exe','resources.pak','icudtl.dat','ffmpeg.dll'];
function requiredFiles(kind){if(kind==='backend-full')return ['managerserver.exe'];if(kind==='app-full')return FULL_FILES;throw Error('Unsupported package kind');}
const fsp=fs.promises;
const journal=require('./mandi-state-journal');
const compatibility=require('./mandi-compatibility');
const PHASE=Object.freeze({Downloaded:'Downloaded',Verified:'Verified',Staged:'Staged',PendingActivation:'Pending Activation',HealthCheck:'Health Check',Committed:'Committed',Failed:'Failed',RecoveryRequired:'Recovery Required'});
const safeVersion=v=>version(v).join('.')===v;
const version=v=>{if(typeof v!=='string'||!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v))throw Error('Invalid version');return v.split('.').map(Number);};
const greater=(a,b)=>{a=version(a);b=version(b);for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];return false;};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function readState(root,initial){const record=journal.read(root);const s=record?record.state:{version:initial,slot:null,history:[]};version(s.version);if(!safeVersion(s.version)||s.slot!==null&&s.slot!==s.version||!Array.isArray(s.history))throw Error('Invalid active slot');if(s.pending&&(!safeVersion(s.pending.version)||!greater(s.pending.version,s.version)||!Object.values(PHASE).includes(s.pending.phase)))throw Error('Invalid pending state');return s;}
function writeState(root,s){journal.write(root,s);}
function active(root,initial,bundled){const s=readState(root,initial);return s.slot?path.join(root,'versions',s.slot):bundled;}
function key(){const f=path.join(__dirname,'mandi-update-public.pem');if(!fs.existsSync(f))throw Error('No trusted update signing key configured');return fs.readFileSync(f);}
function inspect(file,current,publicKey=key(),kind='backend-full'){
 const required=requiredFiles(kind);
 const fd=fs.openSync(file,'r');try{
 const size=fs.fstatSync(fd).size;if(size<12||size>MAX)throw Error('Invalid package size');
 const h=Buffer.alloc(12);if(fs.readSync(fd,h,0,12,0)!==12||h.subarray(0,8).toString()!=='MANDIUP1')throw Error('Invalid package header');
 const n=h.readUInt32LE(8);if(n<1||n>(kind==='app-full'?2*1024*1024:65536)||12+n>=size)throw Error('Invalid manifest size');
 const bytes=Buffer.alloc(n);if(fs.readSync(fd,bytes,0,n,12)!==n)throw Error('Truncated manifest');
 const envelope=JSON.parse(bytes.toString('utf8')), raw=Buffer.from(envelope.manifest,'base64'),sig=Buffer.from(envelope.signature,'base64');
 if(!crypto.verify(null,raw,publicKey,sig))throw Error('Untrusted signature');
 const m=JSON.parse(raw.toString('utf8'));
 if(m.format!==1||m.product!=='MANDI ERP'||m.platform!=='win-x64'||m.kind!==kind||m.base!==current||!safeVersion(m.version)||!greater(m.version,current)||m.schemaCompatibility!=='unchanged')throw Error('Incompatible release');
 compatibility.validate(m.compatibility);
 if(!Array.isArray(m.files)||m.files.length<1||m.files.length>5000)throw Error('Invalid files');
 let offset=12+n;const seen=new Set();
 for(const f of m.files){
 if(typeof f.name!=='string'||!f.name.split('/').every(x=>(kind==='app-full'?/^[a-zA-Z0-9_. -]+$/:/^[a-zA-Z0-9_.-]+$/).test(x)&&x!=='.'&&x!=='..'&&!x.endsWith('.')&&!x.endsWith(' ')&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x))||f.name.toLowerCase()==='.mandi-signed-manifest.json'||seen.has(f.name.toLowerCase())||!Number.isSafeInteger(f.size)||f.size<0||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Unsafe file manifest');
 seen.add(f.name.toLowerCase());offset+=f.size;
 }
 if(offset!==size)throw Error('Incomplete package: manifest byte count '+offset+' != actual '+size);
 const missing=required.filter(f=>!seen.has(f));if(missing.length)throw Error('Incomplete package: missing '+missing.join(', '));
 return {m,offset:12+n,size,envelope};
 }finally{fs.closeSync(fd);}
}
async function stage(file,root,current,publicKey=key(),kind='backend-full'){
 const info=inspect(file,current,publicKey,kind);fs.mkdirSync(root,{recursive:true});const stat=fs.statfsSync(root);
 if(stat.bavail*stat.bsize<info.size*2+100*1024*1024)throw Error('Insufficient disk space');
 const versions=path.join(root,'versions');fs.mkdirSync(versions,{recursive:true});
 const dest=path.join(versions,info.m.version);if(fs.existsSync(dest))throw Error('Version already staged; review previous attempt');
 const temp=fs.mkdtempSync(path.join(versions,'.stage-'));let offset=info.offset;
 try{
 for(const f of info.m.files){const out=path.join(temp,...f.name.split('/'));fs.mkdirSync(path.dirname(out),{recursive:true});const digest=crypto.createHash('sha256');
 if(f.size===0){fs.writeFileSync(out,'',{flag:'wx'});}else{await pipeline(fs.createReadStream(file,{start:offset,end:offset+f.size-1}),new Transform({transform(chunk,enc,cb){digest.update(chunk);cb(null,chunk);}}),fs.createWriteStream(out,{flags:'wx'}));}
 if(fs.statSync(out).size!==f.size||digest.digest('hex')!==f.sha256)throw Error('File integrity failed: '+f.name);offset+=f.size;
 }
 await fsp.writeFile(path.join(temp,'.mandi-signed-manifest.json'),JSON.stringify(info.envelope),{flag:'wx'});
 fs.renameSync(temp,dest);return {manifest:info.m,dir:dest};
 }catch(e){await fsp.rm(temp,{recursive:true,force:true});throw e;}
}
// Committed state remains the only normal boot target. Pending activation is separate.
function transition(root,s,phase,extra={}){
 if(!s.pending)throw Error('No update transaction');
 const prior=s.pending.phase;
 const allowed={
  Downloaded:['Verified','Failed'],Verified:['Staged','Failed'],Staged:['Pending Activation','Failed'],
  'Pending Activation':['Health Check','Failed'],'Health Check':['Committed','Recovery Required'],
  'Recovery Required':[],Failed:[],Committed:[]
 };
 if(!allowed[prior]?.includes(phase))throw Error('Illegal update transition: '+prior+' -> '+phase);
 s.pending={...s.pending,...extra,phase,at:new Date().toISOString()};
 writeState(root,s);return s;
}
async function walk(dir,relative=''){
 const entries=await fsp.readdir(dir,{withFileTypes:true});const files=[];
 for(const e of entries){const rel=relative?relative+'/'+e.name:e.name;const full=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Links not permitted: '+rel);if(e.isDirectory())files.push(...await walk(full,rel));else if(e.isFile()){const st=await fsp.stat(full);files.push({name:rel,full,size:st.size});}else throw Error('Unsupported filesystem object: '+rel);}
 return files;
}
async function digestFile(file){const h=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))h.update(chunk);return h.digest('hex');}
async function fingerprint(dir){const result={};for(const f of await walk(dir))result[f.name]={size:f.size,sha256:await digestFile(f.full)};return Object.fromEntries(Object.entries(result).sort(([a],[b])=>a.localeCompare(b)));}
async function measure(dir){let total=0;for(const f of await walk(dir))total+=f.size;return total;}
async function checkSpace(root,info,data){const disk=await fsp.statfs(root,{bigint:true});const dataBytes=data?await measure(data):0;const stagedBytes=info.m.files.reduce((n,f)=>n+f.size,0);const required=BigInt(info.size+stagedBytes+2*dataBytes+128*1024*1024);if(disk.bavail*disk.bsize<required)throw Error('Insufficient disk space for package, staged binaries, data copy and reserve');return {dataBytes,stagedBytes,required:required.toString()};}
// Verify every executable slot file against the original signed envelope, not mutable local checksums.
async function verifySlot(dir,expected,publicKey=key(),kind='backend-full'){
 const required=requiredFiles(kind);
 const envelope=JSON.parse(await fsp.readFile(path.join(dir,'.mandi-signed-manifest.json'),'utf8'));
 const raw=Buffer.from(envelope.manifest,'base64'),sig=Buffer.from(envelope.signature,'base64');
 if(!crypto.verify(null,raw,publicKey,sig))throw Error('Active slot signature invalid');
 const m=JSON.parse(raw.toString('utf8'));
 if(m.format!==1||m.product!=='MANDI ERP'||m.platform!=='win-x64'||m.kind!==kind||m.version!==expected||!Array.isArray(m.files))throw Error('Active slot identity invalid');
 compatibility.validate(m.compatibility);
 const actual=await fingerprint(dir);delete actual['.mandi-signed-manifest.json'];
 const present=new Set(Object.keys(actual).map(f=>f.toLowerCase()));
 const missing=required.filter(f=>!present.has(f));if(missing.length)throw Error('Incomplete active slot: missing '+missing.join(', '));
 if(Object.keys(actual).length!==m.files.length)throw Error('Active slot file set changed');
 for(const f of m.files)if(!Object.hasOwn(actual,f.name)||actual[f.name].size!==f.size||actual[f.name].sha256!==f.sha256)throw Error('Active slot integrity failed: '+f.name);
 return m;
}
function finish(root,s,status,error){const p=s.pending;s.history=[...s.history,{version:p.version,date:new Date().toISOString(),status,notes:p.notes||'',...(error?{error}: {})}];s.pending=null;writeState(root,s);return s;}
async function cleanup(root,s){
 // Only recognized numeric version directories may be removed. Never remove active, recovery or pending.
 const dir=path.join(root,'versions');if(!fs.existsSync(dir))return;
 const keep=new Set([s.slot,s.recoverySlot,s.pending?.version].filter(Boolean));
 const list=(await fsp.readdir(dir,{withFileTypes:true})).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&/^\d+\.\d+\.\d+$/.test(e.name));
 for(const e of list)if(!keep.has(e.name))await fsp.rm(path.join(dir,e.name),{recursive:true,force:true});
}
// Call exclusively while holding Electron's application singleton, before spawning any backend.
// A lock from a previous process cannot own the current singleton; never clear a lock mid-update.
async function recover(root,initial,{exclusive=false}={}){
 if(!exclusive)throw Error('Recovery requires exclusive desktop ownership');
 await fsp.mkdir(root,{recursive:true});
 let s;
 try{s=readState(root,initial);}catch(original){
  // Only repair a missing/corrupt replica against the independent guard under the app singleton.
  // Valid divergent replicas and missing guards remain blocked.
  try{journal.repair(root,{exclusive});}catch(repairError){throw Error(original.message+'; '+repairError.message);}
  s=readState(root,initial);
 }
 if(!journal.read(root))writeState(root,s);
 const p=s.pending;
 if(p?.phase===PHASE.HealthCheck){transition(root,s,PHASE.RecoveryRequired,{error:'Interrupted after live startup began; do not downgrade or restore old accounting data'});}
 else if(p&&[PHASE.Downloaded,PHASE.Verified,PHASE.Staged].includes(p.phase)){
  transition(root,s,PHASE.Failed,{error:'Interrupted before activation'});finish(root,s,PHASE.Failed,'Interrupted before activation');
 }
 else if(p?.phase===PHASE.Failed){finish(root,s,PHASE.Failed,p.error||'Interrupted failure handling');}
 // Pending Activation is resumable; Recovery Required deliberately blocks normal boot.
 await fsp.rm(path.join(root,'update.lock'),{force:true});
 const versions=path.join(root,'versions');
 if(fs.existsSync(versions))for(const e of await fsp.readdir(versions,{withFileTypes:true}))if(e.isDirectory()&&!e.isSymbolicLink()&&e.name.startsWith('.stage-'))await fsp.rm(path.join(versions,e.name),{recursive:true,force:true});
 if(s.pending?.phase!==PHASE.RecoveryRequired)await cleanup(root,s);
 return s;
}
async function apply({file,root,initial,publicKey,stop,preflight,restart,data}){
 await fsp.mkdir(root,{recursive:true});
 const lock=path.join(root,'update.lock');let fd;
 try{fd=await fsp.open(lock,'wx');await fd.writeFile(JSON.stringify({pid:process.pid,at:new Date().toISOString()}));}catch(e){if(fd){await fd.close();await fsp.rm(lock,{force:true});}throw Error('Update already running or interrupted; inspect recovery log');}
 let s,candidate;
 try{
 s=readState(root,initial);if(s.pending)throw Error('An update transaction is already pending');
 const info=inspect(file,s.version,publicKey);
 s.pending={version:info.m.version,phase:PHASE.Downloaded,at:new Date().toISOString(),notes:info.m.notes||''};writeState(root,s);
 await checkSpace(root,info,data);
 transition(root,s,PHASE.Verified);
 candidate=await stage(file,root,s.version,publicKey);
 // stage already streams and validates every payload file; boot revalidates the full signed slot.
 transition(root,s,PHASE.Staged);
 await stop();
 const metrics=await preflight(candidate.dir);
 transition(root,s,PHASE.PendingActivation,{preflight:metrics||null});
 await restart(candidate.dir);
 return s;
 }catch(e){
 if(s?.pending&&[PHASE.Downloaded,PHASE.Verified,PHASE.Staged].includes(s.pending.phase)){transition(root,s,PHASE.Failed,{error:e.message});finish(root,s,PHASE.Failed,e.message);if(candidate)await fsp.rm(candidate.dir,{recursive:true,force:true});}
 throw e;
 }finally{await fd.close();await fsp.rm(lock,{force:true});}
}
async function beginActivation(root,initial,bundled,publicKey){
 const s=readState(root,initial);
 if(s.pending?.phase===PHASE.RecoveryRequired||s.pending?.phase===PHASE.HealthCheck)throw Error('Recovery Required: live data may have changed; automatic rollback blocked');
 if(s.pending?.phase===PHASE.PendingActivation){
 const dir=path.join(root,'versions',s.pending.version);
 try{await verifySlot(dir,s.pending.version,publicKey);}catch(e){transition(root,s,PHASE.Failed,{error:e.message});finish(root,s,PHASE.Failed,e.message);throw e;}
 transition(root,s,PHASE.HealthCheck);return {dir,pending:true};
 }
 if(s.slot){const dir=active(root,initial,bundled);await verifySlot(dir,s.version,publicKey);return {dir,pending:false};}
 return {dir:bundled,pending:false};
}
async function commitActivation(root,initial,health){
 const s=readState(root,initial);if(s.pending?.phase!==PHASE.HealthCheck)throw Error('No live health check pending');
 if(!health||health.backend!==true||health.renderer!==true||health.database!==true)throw Error('Incomplete live health evidence');
 // Publish committed version and recovery pointer in ONE atomic state write; never expose intermediate Committed.
 const p=s.pending;s.recoverySlot=s.slot;s.version=p.version;s.slot=p.version;s.history=[...s.history,{version:p.version,date:new Date().toISOString(),status:PHASE.Committed,health,notes:p.notes}];s.pending=null;writeState(root,s);
 try{await cleanup(root,s);}catch(e){console.error('Retention cleanup deferred:',e.message);}
 return s;
}
function failActivation(root,initial,error){const s=readState(root,initial);if(s.pending?.phase===PHASE.HealthCheck)transition(root,s,PHASE.RecoveryRequired,{error:String(error)});return s;}
// Recovery never copies an old backup over live data. The prior executable must prove
// it can read an isolated copy of CURRENT data and produce the recorded preflight outputs.
async function recoverPrevious({root,initial,bundled,publicKey,checkCurrent}){
 const s=readState(root,initial);
 if(s.pending?.phase!==PHASE.RecoveryRequired||!s.pending.preflight?.accounting)throw Error('Recovery proof unavailable; manual review required');
 const dir=active(root,initial,bundled);
 if(s.slot)await verifySlot(dir,s.version,publicKey);
 const proof=await checkCurrent(dir);
 compatibility.compare(s.pending.preflight.accounting,proof);
 const failed=s.pending.version;
 finish(root,s,'Recovered previous executable','Accounting outputs verified; original data not restored');
 try{await cleanup(root,s);}catch(e){console.error(e);}
 return {version:s.version,failed};
}
module.exports={trustedKey:key,requiredFiles,readState,active,inspect,stage,apply,greater,PHASE,recover,beginActivation,commitActivation,failActivation,verifySlot,fingerprint,checkSpace,recoverPrevious};
