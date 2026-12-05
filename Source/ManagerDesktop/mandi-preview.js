'use strict';
const fs=require('fs'),path=require('path');
const enabled=require('./package.json').mandiPreview===true;
function safeDir(dir){
 if(fs.existsSync(dir)){const st=fs.lstatSync(dir);if(st.isSymbolicLink()||!st.isDirectory())throw Error('Unsafe preview directory');}
 else fs.mkdirSync(dir);
 return dir;
}
function root(){
 if(!enabled||!process.env.LOCALAPPDATA||!path.isAbsolute(process.env.LOCALAPPDATA))throw Error('Preview requires local Windows profile');
 return safeDir(path.join(process.env.LOCALAPPDATA,'MANDI ERP Preview'));
}
function profile(){return safeDir(path.join(root(),'Profile'));}
function data(){
 const base=root(),dir=path.join(base,'Data');
 if(!fs.existsSync(dir)){
  const fixture=path.join(process.resourcesPath,'PreviewFixture');
  if(!fs.existsSync(path.join(fixture,'Businesses')))throw Error('Preview fixture unavailable');
  const stage=fs.mkdtempSync(path.join(base,'seed-'));
  try{fs.cpSync(fixture,stage,{recursive:true,force:false,errorOnExist:true});fs.renameSync(stage,dir);}
  finally{fs.rmSync(stage,{recursive:true,force:true});}
 }
 safeDir(dir);
 function check(p){for(const e of fs.readdirSync(p,{withFileTypes:true})){
   const q=path.join(p,e.name),st=fs.lstatSync(q);
   if(st.isSymbolicLink()||(!st.isDirectory()&&!st.isFile())||(st.isFile()&&st.nlink>1))throw Error('Unsafe linked preview data');
   if(st.isDirectory())check(q);
 }}
 check(dir);return dir;
}
module.exports={enabled,profile,data};
