'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {evaluateGate}=require('./gate-engine.cjs'),policy=require('./required-gates.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function safeFile(root,name){
 if(typeof name!=='string'||!name||name.includes('\\')||name.split('/').some(s=>!s||s==='.'||s==='..')||path.isAbsolute(name))throw Error('Unsafe evidence path');
 const p=path.join(root,...name.split('/')),base=fs.realpathSync(root),real=fs.realpathSync(p);
 if(!real.startsWith(base+path.sep)||!fs.lstatSync(p).isFile()||fs.lstatSync(p).isSymbolicLink())throw Error('Unsafe file');
 return p;
}
function hashFile(p){const fd=fs.openSync(p,'r'),h=crypto.createHash('sha256'),buf=Buffer.allocUnsafe(1024*1024);try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null)))h.update(buf.subarray(0,n));return h.digest('hex');}finally{fs.closeSync(fd);}}
function inventory(dir){
 const files=[];
 function walk(d){for(const ent of fs.readdirSync(d,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  const p=path.join(d,ent.name);if(ent.isSymbolicLink())throw Error('Linked payload forbidden');
  if(ent.isDirectory())walk(p);else if(ent.isFile()){const name=path.relative(dir,p).split(path.sep).join('/');if(name==='SECURITY-REPORT.json'||name==='SECURITY-REPORT.md')continue;files.push({name,sha256:hashFile(p),bytes:fs.statSync(p).size});}else throw Error('Unsupported payload entry');
 }}
 walk(dir);return files.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
}
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const [candidate,evidence,requestFile]=process.argv.slice(2);
if(!candidate||!evidence||!requestFile)throw Error('Usage: release-gate candidate-dir evidence-dir approved-request');
fs.mkdirSync(evidence,{recursive:true});
let report={format:1,releaseScope:policy.releaseScope,version:'0.6.11',bootstrap:'0.6.10',commit:process.env.GITHUB_SHA||null,run:process.env.GITHUB_RUN_ID||null,checkedUtc:new Date().toISOString(),decision:'BLOCKED',gates:policy.required.map(id=>({id,status:'incomplete',reasons:['No verified evidence']})),files:[]};
try{
 if(!/^[a-f0-9]{40}$/.test(report.commit||'')||!/^\d+$/.test(report.run||''))throw Error('Missing CI provenance');
 report.actionsUrl='https://github.com/bilalhani-2023/MANDI-ERP/actions/runs/'+report.run;
 const request=read(requestFile);
 if(request.purpose!=='internal-development-only'||request.zeroAdditionalSpend!==true||!request.reviewerKeySha256||!request.updateKeySha256||!request.certificateSha256)throw Error('Owner approval or trust incomplete');
 const files=inventory(candidate);report.files=files;
 for(const name of ['MANDI-ERP-0.6.10-INTERNAL-Setup.exe','MANDI-ERP-0.6.11-INV-01.mandiupdate','development-publisher.cer','mandi-update-public.pem','release-receipt.json','acceptance.json'])if(!files.some(f=>f.name===name))throw Error('Missing final payload '+name);
 const candidateSha256=sha(Buffer.from(JSON.stringify(files)));report.candidateSha256=candidateSha256;
 const ctx={commit:report.commit,run:report.run,candidateSha256,version:report.version,now:Date.now(),receiptHashes:{}};
 const receipt=read(path.join(candidate,'release-receipt.json'));
 if(receipt.mode!=='internal-development-only'||receipt.commit!==ctx.commit||String(receipt.run)!==ctx.run||receipt.updateKeySha256!==request.updateKeySha256||receipt.certificateSha256!==request.certificateSha256)throw Error('Release receipt trust/provenance mismatch');
 for(const f of receipt.files){const p=safeFile(candidate,f.name);if(hashFile(p)!==f.sha256.toLowerCase()||fs.statSync(p).size!==f.bytes)throw Error('Release receipt file mismatch');}
 const key=crypto.createPublicKey(fs.readFileSync(path.join(candidate,'mandi-update-public.pem')));
 if(key.asymmetricKeyType!=='ed25519'||sha(key.export({type:'spki',format:'der'}))!==request.updateKeySha256)throw Error('Wrong update trust');
 const receipts={};for(const [id,rule] of Object.entries(policy.automated)){
  const p=path.join(evidence,rule.receipt);
  if(fs.existsSync(p)){try{receipts[id]=read(p);ctx.receiptHashes[id]=hashFile(p);}catch{}}
 }
 let review=null;
 // Reviewer trust must be separately approved by owner; private reviewer key never enters the build.
 try{
  const pub=crypto.createPublicKey(fs.readFileSync(path.join(evidence,'independent-review-public.pem')));
  if(pub.asymmetricKeyType!=='ed25519'||sha(pub.export({type:'spki',format:'der'}))!==request.reviewerKeySha256||request.reviewerKeySha256===request.updateKeySha256)throw Error('Independent reviewer identity mismatch');
  const e=read(path.join(evidence,'independent-review.signed.json')),raw=Buffer.from(e.manifest,'base64');
  if(!crypto.verify(null,raw,pub,Buffer.from(e.signature,'base64')))throw Error('Untrusted independent review');
  const r=JSON.parse(raw),t=Date.parse(r.completedUtc);
  if(r.commit!==ctx.commit||r.run!==ctx.run||r.candidateSha256!==ctx.candidateSha256||r.version!==ctx.version||!Number.isFinite(t)||t>ctx.now+60000||ctx.now-t>policy.maxEvidenceAgeHours*3600000||r.decision!=='approved')throw Error('Stale or different independent review');
  review=r;report.reviewerKeySha256=request.reviewerKeySha256;
 }catch(e){report.reviewBlocker=e.message;}
 function evidenceOK(e){try{return !!e&&typeof e.sha256==='string'&&/^[a-f0-9]{64}$/.test(e.sha256)&&fs.statSync(safeFile(evidence,e.name)).size>0&&hashFile(safeFile(evidence,e.name))===e.sha256;}catch{return false;}}
 // Independently verify critical raw data, not only reviewer checkboxes.
 const getRaw=name=>read(safeFile(evidence,name));
 function verifyRaw(id,fn){if(!receipts[id])return;try{if(fn()!==true)throw Error('Raw evidence conditions unmet');}catch{receipts[id]={...receipts[id],status:'failed'};}}
 const setupHash=files.find(f=>f.name==='MANDI-ERP-0.6.10-INTERNAL-Setup.exe').sha256;
 const packageHash=files.find(f=>f.name==='MANDI-ERP-0.6.11-INV-01.mandiupdate').sha256;
 verifyRaw('SEC-01',()=>{
  const d=getRaw('defender-raw.json');
  const map=new Map(d.inventory.map(f=>[f.path.replace(/\\/g,'/'),f.sha256]));
  return d.scanCompleted===true&&d.sampleConsent===2&&d.detectionCount===0&&d.badEventCount===0&&!!d.definitionAfter&&Array.isArray(d.eventXml)&&d.eventXml.some(x=>x.includes('<EventID>1000</EventID>'))&&d.eventXml.some(x=>x.includes('<EventID>1001</EventID>'))&&files.every(f=>map.get('delivery/'+f.name)===f.sha256)&&[...map.keys()].some(x=>x.startsWith('installed/')&&x.endsWith('.exe'))&&[...map.keys()].some(x=>x.startsWith('active/')&&x.endsWith('.exe'));
 });
 verifyRaw('SEC-02',()=>{
  const d=getRaw('dependency-audit-summary.json'),n=getRaw('npm-audit.json');
  if(d.npmAndNugetReportedClean!==true||n.metadata?.vulnerabilities?.total!==0||!Number.isInteger(d.projects)||d.projects<1)return false;
  for(let i=1;i<=d.projects;i++){const a=getRaw('nuget-restore-'+i+'.json'),b=getRaw('nuget-audit-'+i+'.json');if(a.exit!==0||!Array.isArray(b.projects)||b.problems?.length)return false;for(const proj of b.projects)for(const f of proj.frameworks||[])for(const dep of [...(f.topLevelPackages||[]),...(f.transitivePackages||[])])if(dep.vulnerabilities?.length)return false;}
  return true;
 });
 verifyRaw('SEC-07',()=>{
  const a=getRaw('acceptance.json'),r=getRaw('activated-window-readiness.json');
  return a.status==='passed-first-internal-update'&&a.shell==='0.6.10'&&a.backend===ctx.version&&a.localImport===true&&a.accountingEqual===true&&a.settingsPreserved===true&&a.shortcutsPreserved===true&&r.rendered===true&&r.httpStatus===200&&r.previousPid!==r.restartedPid&&Number.isInteger(r.backendPid)&&r.backendPid>0&&Array.isArray(r.windowHandles)&&r.windowHandles.length>0&&r.version===ctx.version&&r.previousPid===receipts['SEC-07'].details.oldPid&&r.restartedPid===receipts['SEC-07'].details.newPid;
 });
 verifyRaw('SEC-08',()=>{
  const a=getRaw('authenticode-raw.json'),b=getRaw('signed-package-verification.json');
  return Array.isArray(a.files)&&a.files.length>0&&a.files.every(f=>f.status==='Valid'&&/^[a-f0-9]{64}$/.test(f.certificateSha256))&&a.files.some(f=>f.sha256===setupHash&&f.certificateSha256===request.certificateSha256)&&b.packageSha256===packageHash&&b.version===ctx.version&&b.packageEd25519Valid===true&&b.tamperedRejected===true&&b.unsignedRejected===true&&b.wrongKeyRejected===true&&b.installedSlotVerified===true;
 });
 verifyRaw('SEC-09',()=>{
  const a=getRaw('verify-before-installation.json'),b=getRaw('signed-package-verification.json'),c=getRaw('release-receipt.json');
  return a.installerSignature==='Valid'&&a.installerSha256===setupHash&&a.packageSha256===packageHash&&b.packageSha256===packageHash&&JSON.stringify(c)===JSON.stringify(receipt)&&files.filter(f=>f.name!=='release-receipt.json').every(f=>receipt.files.some(x=>x.name===f.name&&x.sha256.toLowerCase()===f.sha256&&x.bytes===f.bytes));
 });
 verifyRaw('SEC-10',()=>{
  const b=getRaw('native-accounting-before.json'),a=getRaw('native-accounting-after.json'),s=getRaw('settings-hashes.json');
  require('../../Source/ManagerDesktop/mandi-compatibility').compare(b,a);
  return b.businesses.length===receipts['SEC-10'].details.businesses&&b.businesses.length>=5&&typeof s.before==='string'&&s.before===s.after;
 });
 verifyRaw('SEC-11',()=>{
  const r=getRaw('native-recovery.json');
  return r.status==='passed'&&Array.isArray(r.cases)&&r.cases.length>=3;
 });
 const result=evaluateGate(policy,ctx,receipts,review,evidenceOK);
 report.gates=result.results.map(g=>{const r=receipts[g.id];return {...g,evidence:r?.evidence||[],details:r?.details||null,completedUtc:r?.completedUtc||null};});report.decision=result.allowed?'ALLOWED_INTERNAL_ONLY':'BLOCKED';
 report.evidenceReceiptSha256=ctx.receiptHashes;
 // Never move, upload or release candidate files from here; workflow must independently require exit 0.
}catch(e){report.blocker=e.message;}
// Keep internal legacy receipt IDs stable, while exposing the exact owner-approved numbering.
const ownerIds=Array.from({length:12},(_,i)=>'SEC-'+String(i+1).padStart(2,'0'));
const ownerMap={'SEC-08':'SEC-10','SEC-10':'SEC-08'};
report.ownerPolicyGates=ownerIds.map(id=>{
 const internalId=ownerMap[id]||id;
 const g=report.gates.find(x=>x.id===internalId);
 return g?{...g,id,internalGateId:internalId}:{id,internalGateId:internalId,status:'incomplete',reasons:['Missing mandatory gate']};
});
if(report.ownerPolicyGates.some(g=>g.status!=='passed'))report.decision='BLOCKED';
const json=JSON.stringify(report,null,2);
fs.writeFileSync(path.join(evidence,'SECURITY-REPORT.json'),json);
const lines=['# MANDI ERP — Security release report','Decision: '+report.decision,'UTC: '+report.checkedUtc,'Commit: '+report.commit,'Run: '+(report.actionsUrl||report.run),'Candidate SHA-256: '+(report.candidateSha256||'not built'),'',...report.ownerPolicyGates.map(g=>g.id+' — '+g.status+' '+g.reasons.join('; ')),'',...report.files.map(f=>f.sha256+'  '+f.name),report.blocker||'',report.reviewBlocker||''];
fs.writeFileSync(path.join(evidence,'SECURITY-REPORT.md'),lines.join('\n'));
console.log('Security decision: '+report.decision);
if(report.decision!=='ALLOWED_INTERNAL_ONLY')process.exitCode=1;
else{fs.copyFileSync(path.join(evidence,'SECURITY-REPORT.json'),path.join(candidate,'SECURITY-REPORT.json'));fs.copyFileSync(path.join(evidence,'SECURITY-REPORT.md'),path.join(candidate,'SECURITY-REPORT.md'));}
