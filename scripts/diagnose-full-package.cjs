'use strict';
// Diagnostic evidence only: does not authorize any package or replace the updater checks.
const fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto');
const {requiredFiles}=require('../Source/ManagerDesktop/mandi-updater');
const ORIGINAL=['mandi erp.exe','resources/app.asar','resources/managerserver/managerserver.exe','chrome_elf.dll','icudtl.dat'];
async function inventory(dir,relative=''){
 const result=[];
 for(const entry of await fsp.readdir(dir,{withFileTypes:true})){
  const name=relative?relative+'/'+entry.name:entry.name;
  const full=path.join(dir,entry.name);
  if(entry.isSymbolicLink())throw Error('Unexpected symlink: '+name);
  if(entry.isDirectory())result.push(...await inventory(full,name));
  else if(entry.isFile())result.push({name,size:(await fsp.stat(full)).size});
  else throw Error('Unexpected payload entry: '+name);
 }
 return result.sort((a,b)=>a.name.localeCompare(b.name));
}
function missing(files,required){const names=new Set(files.map(f=>f.name.toLowerCase()));return required.filter(f=>!names.has(f));}
async function record(dir,output,{bundle,publicKey}={}){
 const files=await inventory(dir);
 const report={actualFileCount:files.length,actualPayloadBytes:files.reduce((n,f)=>n+f.size,0),originalRequired:ORIGINAL,missingOriginal:missing(files,ORIGINAL),currentRequired:requiredFiles('app-full'),missingCurrent:missing(files,requiredFiles('app-full')),files};
 if(bundle){
  const fd=await fsp.open(bundle,'r');
  try{
   const h=Buffer.alloc(12);
   const headerRead=await fd.read(h,0,h.length,0);
   if(headerRead.bytesRead!==12||h.subarray(0,8).toString()!=='MANDIUP1')throw Error('Invalid diagnostic package header');
   const envelopeBytes=h.readUInt32LE(8);
   if(envelopeBytes<1||envelopeBytes>2*1024*1024)throw Error('Invalid diagnostic manifest size');
   const env=Buffer.alloc(envelopeBytes);
   if((await fd.read(env,0,env.length,12)).bytesRead!==env.length)throw Error('Short diagnostic manifest');
   const e=JSON.parse(env),raw=Buffer.from(e.manifest,'base64');
   const signatureVerified=crypto.verify(null,raw,publicKey,Buffer.from(e.signature,'base64'));
   if(!signatureVerified)throw Error('Diagnostic signature invalid');
   const m=JSON.parse(raw),manifestPayloadBytes=m.files.reduce((n,f)=>n+f.size,0);
   const actualPackageBytes=(await fd.stat()).size;
   const map=new Map(files.map(f=>[f.name,f.size]));
   const signedNames=new Set(m.files.map(f=>f.name));
   report.package={signatureVerified,headerBytes:12,envelopeBytes,manifestPayloadBytes,expectedPackageBytes:12+envelopeBytes+manifestPayloadBytes,actualPackageBytes,byteDifference:actualPackageBytes-(12+envelopeBytes+manifestPayloadBytes),missingOriginal:missing(m.files,ORIGINAL),missingCurrent:missing(m.files,report.currentRequired),manifestOnly:m.files.filter(f=>!map.has(f.name)).map(f=>f.name),sourceOnly:files.filter(f=>!signedNames.has(f.name)).map(f=>f.name),sizeMismatches:m.files.filter(f=>map.has(f.name)&&map.get(f.name)!==f.size).map(f=>({name:f.name,manifest:f.size,actual:map.get(f.name)}))};
  }finally{await fd.close();}
 }
 await fsp.mkdir(path.dirname(output),{recursive:true});
 await fsp.writeFile(output,JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,files:undefined}));
 return report;
}
module.exports={record};
if(require.main===module)record(path.resolve(process.argv[2]),path.resolve(process.argv[3])).catch(e=>{console.error(e);process.exitCode=1;});
