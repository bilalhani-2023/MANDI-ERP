'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const [dir,base,version,key,out,kind='backend-full']=process.argv.slice(2);
// Local signing: encrypted PKCS#8 password is supplied only through stdin.
const signingKey=crypto.createPrivateKey({key:fs.readFileSync(key),...(process.env.MANDI_LOCAL_ENCRYPTED_KEY==='1'?{passphrase:fs.readFileSync(0,'utf8')}: {})});
if(signingKey.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519 signing key');
const {MATRIX}=require('../Source/ManagerDesktop/mandi-compatibility');
if(!out||!['backend-full','app-full'].includes(kind))throw Error('Usage: node make-mandiupdate.cjs dir base version private-key output [backend-full|app-full]');
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>{const p=path.join(d,e.name);if(e.isSymbolicLink()||(!e.isDirectory()&&!e.isFile()))throw Error('Unsupported payload entry');return e.isDirectory()?walk(p):[p];});}
async function digest(file){const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex');}
function writeAll(fd,buf){let n=0;while(n<buf.length){const wrote=fs.writeSync(fd,buf,n,buf.length-n);if(!wrote)throw Error('Short write');n+=wrote;}}
(async()=>{
 const files=[];
 for(const p of walk(dir).sort())files.push({name:path.relative(dir,p).split(path.sep).join('/'),size:fs.statSync(p).size,sha256:await digest(p)});
 const manifest=Buffer.from(JSON.stringify({format:1,product:'MANDI ERP',platform:'win-x64',kind,base,version,schemaCompatibility:'unchanged',compatibility:MATRIX,notes:kind==='app-full'?'Full application package — activation not yet authorized':'Backend package',files}));
 const envelope=Buffer.from(JSON.stringify({manifest:manifest.toString('base64'),signature:crypto.sign(null,manifest,signingKey).toString('base64')}));
 const header=Buffer.alloc(12);header.write('MANDIUP1');header.writeUInt32LE(envelope.length,8);
 const fd=fs.openSync(out,'wx');let ok=false;
 try{writeAll(fd,header);writeAll(fd,envelope);for(const f of files){const h=crypto.createHash('sha256');let size=0;for await(const chunk of fs.createReadStream(path.join(dir,...f.name.split('/')))){h.update(chunk);size+=chunk.length;writeAll(fd,chunk);}if(size!==f.size||h.digest('hex')!==f.sha256)throw Error('Payload changed during packaging: '+f.name);}fs.fsyncSync(fd);ok=true;}
 finally{fs.closeSync(fd);if(!ok)fs.rmSync(out,{force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
