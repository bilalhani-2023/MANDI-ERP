'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const [dir,base,version,key,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node make-mandiupdate.cjs dir base version private-key output');
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>{const p=path.join(d,e.name);if(e.isSymbolicLink())throw Error('Symlink');return e.isDirectory()?walk(p):[p];});}
const files=walk(dir).sort().map(p=>({name:path.relative(dir,p).split(path.sep).join('/'),size:fs.statSync(p).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}));
const manifest=Buffer.from(JSON.stringify({format:1,product:'MANDI ERP',platform:'win-x64',kind:'backend-full',base,version,schemaCompatibility:'unchanged',compatibility:require('../Source/ManagerDesktop/mandi-compatibility').MATRIX,notes:'Tested backend release',files}));
const envelope=Buffer.from(JSON.stringify({manifest:manifest.toString('base64'),signature:crypto.sign(null,manifest,fs.readFileSync(key)).toString('base64')}));
const header=Buffer.alloc(12);header.write('MANDIUP1');header.writeUInt32LE(envelope.length,8);
const fd=fs.openSync(out,'wx');try{fs.writeFileSync(fd,header);fs.writeFileSync(fd,envelope);for(const f of files)fs.writeFileSync(fd,fs.readFileSync(path.join(dir,f.name)));}finally{fs.closeSync(fd);}
