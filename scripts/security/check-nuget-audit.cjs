// NuGet's filtered v1 JSON can omit projects/frameworks when there are no findings.
// Do not accept empty evidence: validate the complete resolved graph separately, require
// strict audit restore and a successful vulnerable-list invocation in the calling workflow.
const fs=require('node:fs'),assert=require('node:assert/strict');
function validate(full,audit){
 assert(full?.version===1&&audit?.version===1,'unsupported NuGet report version');
 for(const report of [full,audit]){
   assert(!report.error&&!report.errors&&(!report.problems||Array.isArray(report.problems)&&report.problems.length===0),'NuGet report contains problems');
 }
 assert(typeof audit.parameters==='string'&&/vulnerable/i.test(audit.parameters)&&/transitive/i.test(audit.parameters),'vulnerability/transitive audit not requested');
 assert(Array.isArray(audit.sources)&&audit.sources.length>0,'no vulnerability source reported');
 assert(Array.isArray(full.projects)&&full.projects.length===1,'missing complete resolved project');
 const project=full.projects[0];
 assert(typeof project.path==='string'&&/ManagerServer\.csproj$/i.test(project.path),'unexpected project');
 assert(Array.isArray(project.frameworks)&&project.frameworks.length>0,'missing resolved frameworks');
 const packages=[];
 for(const f of project.frameworks){
   assert(typeof f.framework==='string'&&f.framework.length>0,'missing framework');
   for(const group of ['topLevelPackages','transitivePackages']){
     const rows=f[group]??[];
     assert(Array.isArray(rows),'invalid graph group');
     for(const row of rows){
       assert(typeof row.id==='string'&&typeof row.resolvedVersion==='string','invalid graph package');
       packages.push(row);
     }
   }
 }
 assert(packages.some(x=>x.id==='StbImageNext')&&packages.some(x=>x.id==='protobuf-net'),'incomplete server dependency graph');
 // In v1 a clean filtered report can omit the projects/frameworks array.
 const affected=audit.projects??[];
 assert(Array.isArray(affected),'invalid filtered projects');
 let findings=0;
 for(const p of affected){
   assert(typeof p.path==='string'&&/ManagerServer\.csproj$/i.test(p.path),'unexpected audited project');
   const frameworks=p.frameworks??[];
   assert(Array.isArray(frameworks),'invalid filtered frameworks');
   for(const f of frameworks)for(const group of ['topLevelPackages','transitivePackages']){
     const rows=f[group]??[];
     assert(Array.isArray(rows),'invalid filtered packages');
     for(const row of rows){
       assert(Array.isArray(row.vulnerabilities)&&row.vulnerabilities.length>0,'unexpected unclassified filtered package');
       findings+=row.vulnerabilities.length;
     }
   }
 }
 assert.equal(findings,0,'known vulnerable dependencies found');
 return packages.length;
}
if(process.argv[2]==='--self-test'){
 const full={version:1,projects:[{path:'ManagerServer.csproj',frameworks:[{framework:'net10.0',topLevelPackages:[{id:'StbImageNext',resolvedVersion:'1'},{id:'protobuf-net',resolvedVersion:'1'}]}]}]};
 const clean={version:1,parameters:'--vulnerable --include-transitive',sources:['https://api.nuget.org/v3/index.json']};
 assert.equal(validate(full,clean),2);
 assert.equal(validate(full,{...clean,projects:[{path:'ManagerServer.csproj'}]}),2);
 for(const report of [{}, {...clean,sources:[]},{...clean,problems:['unavailable']},{...clean,projects:[{path:'ManagerServer.csproj',frameworks:[{topLevelPackages:[{id:'fixture',vulnerabilities:[{severity:'Low'}]}]}]}]}])assert.throws(()=>validate(full,report));
 assert.throws(()=>validate({...full,projects:[]},clean));
 console.log('PASS NuGet audit schema regression: clean filtered report accepted only with complete graph; vulnerable, missing or invalid evidence denied');
}else{
 const full=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),audit=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
 console.log('PASS NuGet strict restore + vulnerability report; resolved packages='+validate(full,audit)+'; no known vulnerabilities reported');
}
