'use strict';
const fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto');
async function digest(file){const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex');}
async function inspect({shell,bundled,state,metadataFile=path.join(__dirname,'mandi-build-identity.json')}){
 const metadata=JSON.parse(await fsp.readFile(metadataFile,'utf8'));
 if(metadata.format!==1||metadata.product!=='MANDI ERP'||metadata.shell!==shell||!Number.isSafeInteger(metadata.build)||metadata.build<1||!/^[a-f0-9]{40}$/.test(metadata.commit)||!/^[a-f0-9]{64}$/.test(metadata.backendSha256))throw Error('Invalid bundled build identity');
 const actual=await digest(path.join(bundled,'ManagerServer.exe'));
 if(actual!==metadata.backendSha256)throw Error('Bundled backend identity mismatch');
 const mismatch=!state.slot&&state.version!==shell;
 return {shell,bundledBackend:metadata.backendVersion,backendSha256:actual,commit:metadata.commit,build:metadata.build,journalVersion:state.version,activeBackend:state.slot?state.version:metadata.backendVersion,updateBlocked:mismatch,reason:mismatch?'Bundled installation differs from committed journal; verified bootstrap migration required':null};
}
function assertCanUpdate(identity){if(identity.updateBlocked)throw Error(identity.reason);}
module.exports={digest,inspect,assertCanUpdate};
