// Read-only structural gate; does not certify accounting or visual behavior.
const fs=require('node:fs');
const path=require('node:path');
const d=JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/audit/feature-register.json'),'utf8'));
const assert=require('node:assert/strict');
const ids=new Set();
const sha=/^[0-9a-f]{40}$/;
for(const f of d.features){
 assert(!ids.has(f.id),'duplicate '+f.id);ids.add(f.id);
 for(const k of ['id','priority','requirement','acceptance','scope','status','files','implementationCommits','testEvidence','trialPath','remaining','independentApproval','ownerApproval','liveCommit']) assert(Object.hasOwn(f,k),f.id+' missing '+k);
 assert(f.requirement.trim()&&f.acceptance.trim(),f.id+' empty requirement');
 assert(Object.hasOwn(d.statusMeaning,f.status),'unknown status '+f.id);
 for(const c of f.implementationCommits)assert(sha.test(c),'invalid commit '+f.id);
 for(const x of f.testEvidence){assert(sha.test(x.commit)&&x.run&&x.url&&x.coverage&&x.result,'incomplete evidence '+f.id);}
 if(f.status==='approved'){
  assert(!f.remaining.length&&f.files.length&&f.implementationCommits.length&&f.trialPath&&sha.test(f.liveCommit),'missing acceptance evidence '+f.id);
  assert(f.testEvidence.some(x=>x.result==='pass'&&x.commit===f.liveCommit),'no passing acceptance evidence for live commit '+f.id);
  for(const a of [f.independentApproval,f.ownerApproval])assert(a&&a.approved===true&&a.commit===f.liveCommit&&a.reviewer&&a.date&&a.evidence,'missing explicit approval '+f.id);
  assert(f.independentApproval.reviewer!==f.ownerApproval.reviewer,'approvals must be separate '+f.id);
 }
}
for(let n=1;n<=112;n++)assert(ids.has('GF-'+String(n).padStart(3,'0')));
for(let n=1;n<=12;n++)assert(ids.has('CARD-'+String(n).padStart(2,'0')));
for(const n of ['','A','B','C','D','E','F','G'])assert(ids.has('INV-01'+n));
assert(ids.has('COM-01'),'missing approved roadmap entry COM-01');
console.log('PASS register structure: '+ids.size+' records; '+d.features.filter(f=>f.status==='approved').length+' approved. Not a functional test.');

const omega=JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/audit/inventory-omega-v3.json'),'utf8'));
assert.equal(omega.axes.length,32);
const atomKeys=new Set();let nAtoms=0;
for(let n=1;n<=32;n++){
 const id='INV-'+String(n).padStart(2,'0');const axis=omega.axes[n-1];
 assert.equal(axis.id,id);assert(ids.has(id),'missing axis '+id);
 const statements=axis.sourceLines.filter(x=>x.text.trim()&&x.text.trim()!=='---');
 assert.equal(axis.requirements.length,statements.length,'omitted source statement '+id);
 for(let i=0;i<statements.length;i++){
  const q=axis.requirements[i];assert.equal(q.original,statements[i].text.trim());assert.equal(q.sourceLine,statements[i].line);
  assert(!atomKeys.has(q.key),'duplicate atomic key '+q.key);atomKeys.add(q.key);
  if(q.kind==='requirement')nAtoms++;
  for(const k of ['configuration','permissions','validation','approvalRules','testEvidence','remaining','independentApproval','ownerApproval'])assert(Object.hasOwn(q,k),'missing '+q.key+' '+k);
 }
}
assert.equal(nAtoms,omega.atomicRequirementCount);
console.log('PASS OMEGA structural coverage: 32 axes; '+nAtoms+' source statements classified as requirements. Not functional acceptance.');

const integration=d.executionProtocol.unifiedIntegration;
assert(integration&&integration.mandatory===true,'unified integration gate missing');
const requiredPoints=["accounting","items","warehouses","purchasing","sales","production","transfers","stocktaking","reports","settings","permissions","localization","search-filters","notifications","audit","import-export","print-pdf","design-ui","backup-recovery-updates"];
assert.deepEqual(integration.points,requiredPoints,'integration point set changed');
for(const f of d.features){
 assert(f.integration&&f.integration.points,f.id+' integration review missing');
 assert.deepEqual(Object.keys(f.integration.points).sort(),[...requiredPoints].sort(),f.id+' integration coverage incomplete');
 for(const [point,v] of Object.entries(f.integration.points)){
  assert(integration.states.includes(v.state),f.id+' '+point+' invalid state');
  if(v.state!=='unreviewed')assert(typeof v.reason==='string'&&v.reason.trim(),f.id+' '+point+' missing rationale');
  if(v.state==='verified'){
   assert(v.evidenceRun&&sha.test(v.commit),f.id+' '+point+' evidence missing');
   assert(f.testEvidence.some(e=>e.run===v.evidenceRun&&e.commit===v.commit&&e.result==='pass'),f.id+' '+point+' no matching passing evidence');
  }
  if(f.status==='approved'){
   assert(['verified','not-applicable'].includes(v.state),f.id+' '+point+' unresolved integration');
   if(v.state==='verified')assert.equal(v.commit,f.liveCommit,f.id+' '+point+' evidence differs from live commit');
  }
 }
 if(f.status==='approved'){
  for(const child of d.features.filter(x=>(x.parents||[]).includes(f.id)||x.parent===f.id))assert.equal(child.status,'approved',f.id+' unresolved child '+child.id);
  if(f.omega){
   const axis=omega.axes.find(a=>a.id===f.omega.axis);assert(axis,f.id+' missing OMEGA axis');
   for(const atom of axis.requirements.filter(x=>x.kind==='requirement'))assert(atom.status==='approved'&&atom.independentApproval&&atom.ownerApproval&&!atom.remaining.length,f.id+' unresolved atomic requirement '+atom.key);
  }
 }
}
console.log('PASS unified integration structure: '+d.features.length+' features x '+requiredPoints.length+' points; no functional acceptance implied.');
