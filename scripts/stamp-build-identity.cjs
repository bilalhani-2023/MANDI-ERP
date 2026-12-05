'use strict';
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process'),{digest}=require('../Source/ManagerDesktop/mandi-build-identity');
(async()=>{
 const dir=path.resolve(__dirname,'../Source/ManagerDesktop');
 const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
 const commit=process.env.GITHUB_SHA,build=Number(process.env.GITHUB_RUN_ID);
 if(!/^[a-f0-9]{40}$/.test(commit)||!Number.isSafeInteger(build)||build<1)throw Error('Build provenance required');
 const backend=path.join(dir,'ManagerServer','ManagerServer.exe');
 const productVersion=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','[Diagnostics.FileVersionInfo]::GetVersionInfo($env:MANDI_STAMP_EXE).ProductVersion'],{encoding:'utf8',env:{...process.env,MANDI_STAMP_EXE:backend}}).trim();
 if(productVersion.split('+')[0]!==pkg.version)throw Error('Published backend version differs from shell: '+productVersion);
 const backendSha256=await digest(backend);
 fs.writeFileSync(path.join(dir,'mandi-build-identity.json'),JSON.stringify({format:1,product:'MANDI ERP',shell:pkg.version,backendVersion:productVersion.split('+')[0],commit,build,backendSha256}));
})().catch(e=>{console.error(e);process.exitCode=1;});
