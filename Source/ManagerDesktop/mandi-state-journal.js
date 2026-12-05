'use strict';
// Redundant journal + independent guard. Fail closed on incomplete writes; never silently load a stale mirror.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function atomic(file,bytes){
 const temp=file+'.tmp';const fd=fs.openSync(temp,'w');
 try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 fs.renameSync(temp,file);
}
function names(root){return {primary:path.join(root,'state.json'),mirror:path.join(root,'state.mirror.json'),guard:root+'.guard.json'};}
function read(root){
 const n=names(root);const found=Object.values(n).map(f=>fs.existsSync(f));
 if(!found.some(Boolean)){
  const residue=fs.existsSync(root)?fs.readdirSync(root).filter(e=>e!=='update.lock'):[];
  if(residue.length||fs.existsSync(n.guard+'.tmp'))throw Error('Recovery Required: update journal missing with existing update evidence');
  return null;
 }
 if(!found.every(Boolean))throw Error('Recovery Required: incomplete update journal');
 try{
  const a=fs.readFileSync(n.primary),b=fs.readFileSync(n.mirror),g=JSON.parse(fs.readFileSync(n.guard,'utf8'));
  if(!a.equals(b)||g.sha256!==digest(a)||!Number.isSafeInteger(g.generation)||g.generation<1)throw Error('Journal replicas disagree');
  return {state:JSON.parse(a.toString('utf8')),generation:g.generation};
 }catch(e){throw Error('Recovery Required: invalid update journal: '+e.message);}
}
function write(root,state){
 fs.mkdirSync(root,{recursive:true});const previous=read(root);const n=names(root);
 const bytes=Buffer.from(JSON.stringify(state));
 atomic(n.primary,bytes);atomic(n.mirror,bytes);
 atomic(n.guard,JSON.stringify({generation:(previous?.generation||0)+1,sha256:digest(bytes)}));
}
// Explicit repair only under exclusive ownership. The independent guard must identify
// an intact committed replica. Never choose a newer or divergent valid JSON by timestamp.
function repair(root,{exclusive=false}={}){
 if(!exclusive)throw Error('Exclusive ownership required for journal repair');
 const n=names(root);let guard;
 try{guard=JSON.parse(fs.readFileSync(n.guard,'utf8'));}catch{throw Error('Recovery Required: guard unavailable');}
 if(!Number.isSafeInteger(guard.generation)||guard.generation<1||!/^([a-f0-9]{64})$/.test(guard.sha256))throw Error('Recovery Required: invalid guard');
 const records=[n.primary,n.mirror].map(file=>{try{const bytes=fs.readFileSync(file);let valid=false;try{JSON.parse(bytes.toString('utf8'));valid=true;}catch{}return {file,bytes,valid,match:valid&&digest(bytes)===guard.sha256};}catch(e){if(e.code!=='ENOENT')throw e;return {file,valid:false,match:false};}});
 const good=records.find(r=>r.match);
 if(!good||records.some(r=>r.valid&&!r.match))throw Error('Recovery Required: no unambiguous guarded replica');
 const bad=records.find(r=>!r.match);
 if(bad){
  if(bad.bytes)fs.writeFileSync(bad.file+'.corrupt-'+crypto.randomUUID(),bad.bytes,{flag:'wx'});
  atomic(bad.file,good.bytes);
 }
 return read(root);
}
module.exports={read,write,names,repair};
