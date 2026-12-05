'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const j=require('../Source/ManagerDesktop/mandi-state-journal');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mandi-journal-repair-'));
try{
 const root=path.join(temp,'Updates'),n=j.names(root),state={version:'0.6.11',slot:'0.6.11',history:[]};
 j.write(root,state);
 assert.throws(()=>j.repair(root),/Exclusive/);
 fs.unlinkSync(n.primary);assert.throws(()=>j.read(root),/Recovery Required/);
 assert.deepEqual(j.repair(root,{exclusive:true}).state,state);
 fs.writeFileSync(n.mirror,'damaged');assert.deepEqual(j.repair(root,{exclusive:true}).state,state);
 assert(fs.readdirSync(root).some(x=>x.startsWith('state.mirror.json.corrupt-')));
 fs.writeFileSync(n.primary,JSON.stringify({...state,version:'0.6.9',slot:null}));
 assert.throws(()=>j.repair(root,{exclusive:true}),/unambiguous/);
 fs.copyFileSync(n.mirror,n.primary);fs.unlinkSync(n.guard);
 assert.throws(()=>j.repair(root,{exclusive:true}),/guard unavailable/);
 console.log('PASS: guarded replica repair, preserved damaged evidence, divergent valid state and missing guard rejected.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
