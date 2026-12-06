// Fail-closed, exact-commit CI admission. No network or credentials in this checker.
const fs=require('node:fs'),assert=require('node:assert/strict');
const required=[442566804,442845324,442530159,442869444];
const allowed=new Set(['p0/combined-acceptance','p0/first-update-internal','preview/live-integration']);
const sha=/^[0-9a-f]{40}$/;
function verify(commit,data){
 if(!sha.test(commit)||!data||!Array.isArray(data.workflow_runs)||data.total_count!==data.workflow_runs.length||data.workflow_runs.length>100)return false;
 for(const id of required){
   const runs=data.workflow_runs.filter(r=>r.workflow_id===id&&r.head_sha===commit&&r.event==='push'&&allowed.has(r.head_branch));
   if(!runs.length||runs.some(r=>!Number.isSafeInteger(r.id)||!Number.isSafeInteger(r.run_attempt)))return false;
   runs.sort((a,b)=>b.id-a.id||b.run_attempt-a.run_attempt);
   if(runs[0].status!=='completed'||runs[0].conclusion!=='success')return false;
 }
 return true;
}
if(process.argv[2]==='--self-test'){
 const commit='a'.repeat(40);
 const sample=()=>({total_count:4,workflow_runs:required.map((workflow_id,i)=>({workflow_id,id:i+100,run_attempt:1,head_sha:commit,event:'push',head_branch:'p0/combined-acceptance',status:'completed',conclusion:'success'}))});
 assert(verify(commit,sample()));
 const preview=sample();for(const r of preview.workflow_runs)r.head_branch='preview/live-integration';assert(verify(commit,preview));
 for(const change of [
  d=>d.workflow_runs.pop(),
  d=>{d.workflow_runs[0].head_sha='b'.repeat(40)},
  d=>{d.workflow_runs[0].event='workflow_dispatch'},
  d=>{d.workflow_runs[0].head_branch='main'},
  d=>{d.workflow_runs[0].conclusion='failure'},
  d=>{d.workflow_runs[0].status='in_progress'},
  d=>{d.total_count=101},
  d=>{d.workflow_runs.push({...d.workflow_runs[0],id:999,conclusion:'cancelled'});d.total_count++},
  d=>{d.workflow_runs.push({...d.workflow_runs[0],run_attempt:2,status:'queued',conclusion:null});d.total_count++},
 ]){const d=sample();change(d);assert(!verify(commit,d));}
 assert(!verify('b'.repeat(40),sample()));
 console.log('PASS exact-commit CI gate: all four workflow IDs; missing, wrong SHA/ref/event, failed, incomplete and superseding runs denied');
}else{
 try{const file=process.argv[3];if(fs.statSync(file).size>4000000)process.exit(1);process.exit(verify(process.argv[2],JSON.parse(fs.readFileSync(file,'utf8')))?0:1)}
 catch{process.exit(1)}
}
