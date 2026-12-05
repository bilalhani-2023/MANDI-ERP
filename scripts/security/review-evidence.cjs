'use strict';
// Run by the independently authorized reviewer on an isolated review workstation, NOT in CI.
// Inputs are explicit, reviewed facts and raw evidence files; this tool does not perform security scans.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),policy=require('./required-gates.json');
const [stage,inputFile,externalKey]=process.argv.slice(2);
if(!externalKey||process.env.GITHUB_ACTIONS==='true')throw Error('Reviewer signing must occur outside CI with separate key');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const root=fs.realpathSync(stage),evidence=path.join(root,'evidence'),keyFile=fs.realpathSync(externalKey);
if(keyFile.startsWith(root+path.sep)||keyFile.startsWith(fs.realpathSync(path.join(__dirname,'../..'))+path.sep))throw Error('Private reviewer key must be outside candidate and repository');
const owner=read(path.join(root,'owner-request.json')),initial=read(path.join(evidence,'SECURITY-REPORT.json')),input=read(inputFile);
const key=crypto.createPrivateKey(fs.readFileSync(keyFile));if(key.asymmetricKeyType!=='ed25519')throw Error('Wrong reviewer key type');
const pub=crypto.createPublicKey(key),fingerprint=crypto.createHash('sha256').update(pub.export({type:'spki',format:'der'})).digest('hex');
if(fingerprint!==owner.reviewerKeySha256||fingerprint===owner.updateKeySha256)throw Error('Reviewer not independently authorized');
for(const k of ['commit','run','candidateSha256','version'])if(input[k]!==initial[k])throw Error('Review input does not identify exact candidate');
if(!input.reviewedBy||!input.candidateSha256||input.decision!=='approved')throw Error('Explicit reviewed decision required');
const receipts={},hashes={};
for(const [id,rule] of Object.entries(policy.automated)){
 const r=input.gates?.[id];if(!r||r.status!=='passed'||!r.details||!Array.isArray(r.evidence)||rule.checks.some(k=>r.checks?.[k]!==true))throw Error('Review incomplete: '+id);
 const names=new Set(r.evidence);for(const name of rule.rawRequired)if(!names.has(name))throw Error('Missing actual raw evidence for '+id);
 const files=[...names].map(name=>{
  if(typeof name!=='string'||name.includes('\\')||name.split('/').some(s=>!s||s==='.'||s==='..')||path.isAbsolute(name))throw Error('Unsafe review path');
  const p=path.join(evidence,name),real=fs.realpathSync(p);
  if(!real.startsWith(fs.realpathSync(evidence)+path.sep)||!fs.lstatSync(p).isFile()||fs.lstatSync(p).isSymbolicLink()||fs.statSync(p).size===0)throw Error('Missing actual raw evidence');
  return {name,sha256:hash(p)};
 });
 receipts[id]={status:'passed',commit:initial.commit,run:initial.run,candidateSha256:initial.candidateSha256,version:initial.version,completedUtc:new Date().toISOString(),checks:r.checks,details:r.details,evidence:files};
}
for(const [id,r] of Object.entries(receipts)){const f=path.join(evidence,policy.automated[id].receipt);fs.writeFileSync(f,JSON.stringify(r,null,2),{flag:'wx'});hashes[id]=hash(f);}
const manifest={decision:'approved',commit:initial.commit,run:initial.run,candidateSha256:initial.candidateSha256,version:initial.version,completedUtc:new Date().toISOString(),reviewedBy:input.reviewedBy,receipts:hashes};
const raw=Buffer.from(JSON.stringify(manifest));
fs.writeFileSync(path.join(evidence,'independent-review-public.pem'),pub.export({type:'spki',format:'pem'}),{flag:'wx'});
fs.writeFileSync(path.join(evidence,'independent-review.signed.json'),JSON.stringify({manifest:raw.toString('base64'),signature:crypto.sign(null,raw,key).toString('base64')}),{flag:'wx'});
console.log('Independent review evidence signed; release still requires automated validation of exact candidate and owner publication approval.');
