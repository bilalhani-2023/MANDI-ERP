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
module.exports={read,write,names};
