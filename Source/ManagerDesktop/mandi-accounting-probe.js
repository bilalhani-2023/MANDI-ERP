'use strict';
const fs=require('fs').promises,path=require('path'),{execFile}=require('child_process'),{promisify}=require('util');
const run=promisify(execFile);
async function command(dir,data,arg){await run(path.join(dir,'ManagerServer.exe'),['--path='+data,arg],{windowsHide:true,timeout:180000,maxBuffer:1024*1024,env:{...process.env,MANDI_DEV_MODE:'0',MANDI_MANAGED_BACKEND:'0'}});}
async function copy(dir,data,destination){await command(dir,data,'--mandi-copy-data='+destination);}
async function snapshot(dir,data,out){await command(dir,data,'--mandi-accounting-snapshot='+out);return JSON.parse(await fs.readFile(out,'utf8'));}
module.exports={copy,snapshot};
