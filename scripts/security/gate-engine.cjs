'use strict';
function evaluateGate(policy,context,receipts,review,validateEvidence) {
 const results=[];
 for(const id of policy.required.filter(x=>x!=="SEC-12")){
  const rule=policy.automated[id], r=receipts[id], errors=[];
  if(!r){results.push({id,status:"incomplete",reasons:["Missing actual evidence receipt"]});continue;}
  if(r.status==="failed"){results.push({id,status:"failed",reasons:["Collector reported failure"]});continue;}
  if(r.status!=="passed")errors.push("Collector did not report a completed pass");
  for(const k of ["commit","run","candidateSha256","version"])if(r[k]!==context[k])errors.push("Evidence identity differs: "+k);
  const t=Date.parse(r.completedUtc);
  if(!Number.isFinite(t)||t>context.now+60000||context.now-t>policy.maxEvidenceAgeHours*3600000)errors.push("Evidence absent, stale or future-dated");
  if(!Array.isArray(r.evidence)||r.evidence.length===0)errors.push("No raw evidence");
  else {
   for(const e of r.evidence)if(!validateEvidence(e))errors.push("Missing or modified raw evidence");
   for(const name of rule.rawRequired||[])if(!r.evidence.some(e=>e.name===name))errors.push("Missing mandatory raw evidence: "+name);
  }
  for(const k of rule.checks)if(r.checks?.[k]!==true)errors.push("Unproven mandatory check: "+k);
  if(id==="SEC-01"&&(!r.details?.definitionsVersion||!r.details?.scanEventIds?.includes(1000)||!r.details?.scanEventIds?.includes(1001)))errors.push("Defender scan completion/definition evidence missing");
  if(id==="SEC-07"&&(!Number.isInteger(r.details?.oldPid)||!Number.isInteger(r.details?.newPid)||r.details.oldPid===r.details.newPid||r.details.backendVersion!==context.version))errors.push("Actual restarted process evidence missing");
  if(id==="SEC-10"&&(!Number.isInteger(r.details?.businesses)||r.details.businesses<5))errors.push("Insufficient native synthetic companies");
  if(policy.independentReview.includes(id)&&(!review||review.receipts?.[id]!==context.receiptHashes[id]))errors.push("No separately signed review of exact receipt");
  results.push({id,status:errors.length?"incomplete":"passed",reasons:errors});
 }
 const allowed=results.every(r=>r.status==="passed");
 results.push({id:"SEC-12",status:allowed?"passed":"incomplete",reasons:allowed?[]:["Final report records blocked release"]});
 return {allowed,results};
}
module.exports={evaluateGate};
