'use strict';
// Compare output of actual installed backend with canonical logical accounting snapshot.
// The probe itself works on a disposable copy; no write to the live fixture database.
const fs=require('fs').promises,path=require('path'),assert=require('node:assert/strict'),os=require('os');
const probe=require('../Source/ManagerDesktop/mandi-accounting-probe');
const compatibility=require('../Source/ManagerDesktop/mandi-compatibility');
(async()=>{
 const [backend,source,output,baseline]=process.argv.slice(2);
 if(!backend||!source||!output)throw Error('Arguments: backend source output [baseline]');
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mandi-installed-snapshot-'));
 try{
  const copy=path.join(temp,'data');
  await probe.copy(backend,source,copy);
  const result=await probe.snapshot(backend,copy,path.join(temp,'snapshot.json'));
  assert(result.businesses.length>=5,'Missing synthetic accounting businesses');
  assert(result.businesses.some(x=>x.ledger.length>0&&x.inventory.length>0),'Missing accounting or inventory fixture');
  if(baseline)compatibility.compare(JSON.parse(await fs.readFile(baseline,'utf8')),result);
  await fs.writeFile(output,JSON.stringify(result,null,2),{flag:'wx'});
  console.log('PASS: installed native accounting comparison, '+result.businesses.length+' businesses');
 }finally{await fs.rm(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
