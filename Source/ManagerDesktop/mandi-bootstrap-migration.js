'use strict';
// Narrow explicit bootstrap migration for a clean bundled installation.
// No database rollback, no guessed version, no journal reset or automatic trust enrollment.
const fs=require('fs').promises,path=require('path'),crypto=require('crypto');
const journal=require('./mandi-state-journal'),updater=require('./mandi-updater');
const accounting=require('./mandi-accounting-probe'),compat=require('./mandi-compatibility');
const {digest}=require('./mandi-build-identity');
function verify(envelope,publicKey,{allowExpired=false}={}){
 const raw=Buffer.from(envelope.manifest,'base64');
 if(!crypto.verify(null,raw,publicKey,Buffer.from(envelope.signature,'base64')))throw Error('Untrusted bootstrap migration authorization');
 const m=JSON.parse(raw.toString('utf8'));
 if(m.format!==1||m.product!=='MANDI ERP'||m.kind!=='bundled-bootstrap'||!updater.greater(m.to.version,m.from.version)||!Number.isFinite(Date.parse(m.expires))||(!allowExpired&&Date.parse(m.expires)<=Date.now()))throw Error('Invalid bootstrap authorization');
 for(const b of [m.from,m.to])if(!/^[a-f0-9]{64}$/.test(b.backendSha256)||!/^[a-f0-9]{40}$/.test(b.commit))throw Error('Missing exact build fingerprint');
 return m;
}
async function migrate({root,data,oldBackend,newBackend,envelope,publicKey,exclusive=false}){
 if(!exclusive)throw Error('Exclusive stopped application required');
 const m=verify(envelope,publicKey);
 const record=journal.read(root);if(!record)throw Error('Existing guarded journal required');
 const s=updater.readState(root,m.from.version);
 if(s.version!==m.from.version||s.slot!==null||s.pending||s.recoverySlot||s.history.some(h=>h.status===updater.PHASE.Committed||h.status==='Bootstrap committed'))throw Error('Unsupported legacy journal; preserve current state for review');
 if(await digest(path.join(oldBackend,'ManagerServer.exe'))!==m.from.backendSha256||await digest(path.join(newBackend,'ManagerServer.exe'))!==m.to.backendSha256)throw Error('Bootstrap executable fingerprint mismatch');
 const initial=await updater.fingerprint(data);
 const temp=await fs.mkdtemp(path.join(root,'bootstrap-proof-'));
 try{
  await accounting.copy(oldBackend,data,path.join(temp,'before'));
  await accounting.copy(oldBackend,path.join(temp,'before'),path.join(temp,'after'));
  if(JSON.stringify(initial)!==JSON.stringify(await updater.fingerprint(path.join(temp,'before')))||JSON.stringify(initial)!==JSON.stringify(await updater.fingerprint(path.join(temp,'after'))))throw Error('Bootstrap copy integrity mismatch');
  const before=await accounting.snapshot(oldBackend,path.join(temp,'before'),path.join(temp,'before.json'));
  const after=await accounting.snapshot(newBackend,path.join(temp,'after'),path.join(temp,'after.json'));
  compat.compare(before,after);
  if(JSON.stringify(initial)!==JSON.stringify(await updater.fingerprint(data)))throw Error('Live data changed during bootstrap proof');
  const latest=journal.read(root);if(latest.generation!==record.generation||JSON.stringify(latest.state)!==JSON.stringify(record.state))throw Error('Update journal changed during bootstrap proof');
  const proof={from:m.from,to:m.to,businesses:before.businesses.length,logicalAccountingEqual:true};
  const next={...s,version:m.to.version,history:[...s.history,{version:m.to.version,date:new Date().toISOString(),status:'Bootstrap committed',notes:'Verified bundled bootstrap; no accounting data restored',proof}]};
  journal.write(root,next);
  return proof;
 }finally{await fs.rm(temp,{recursive:true,force:true});}
}
module.exports={verify,migrate};
