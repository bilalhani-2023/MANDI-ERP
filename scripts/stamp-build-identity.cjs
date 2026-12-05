'use strict';
const fs=require('fs'),path=require('path'),{digest}=require('../Source/ManagerDesktop/mandi-build-identity');
(async()=>{
 const dir=path.resolve(__dirname,'../Source/ManagerDesktop');
 const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
 const commit=process.env.GITHUB_SHA,build=Number(process.env.GITHUB_RUN_ID);
 if(!/^[a-f0-9]{40}$/.test(commit)||!Number.isSafeInteger(build)||build<1)throw Error('Build provenance required');
 const backendSha256=await digest(path.join(dir,'ManagerServer','ManagerServer.exe'));
 fs.writeFileSync(path.join(dir,'mandi-build-identity.json'),JSON.stringify({format:1,product:'MANDI ERP',shell:pkg.version,backendVersion:pkg.version,commit,build,backendSha256}));
})().catch(e=>{console.error(e);process.exitCode=1;});
