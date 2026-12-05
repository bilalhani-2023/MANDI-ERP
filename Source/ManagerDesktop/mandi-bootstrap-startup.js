'use strict';
// The bootstrap bundle is an OPTIONAL build-time resource, not a user-selectable file.
// Production packaging must authenticate the complete installer out of band, since legacy 0.6.9 has no trust root.
// Call before spawning a backend, with the existing Electron singleton held.
const fs=require('fs'),fsp=fs.promises,path=require('path');
const updater=require('./mandi-updater'),migration=require('./mandi-bootstrap-migration');
async function prepare({root,data,bundled,initial,identity,resource,approve,exclusive=false,publicKey}){
 const authorization=path.join(resource,'authorization.json');
 if(!fs.existsSync(authorization))return {status:'not-configured'};
 if(!exclusive)throw Error('Exclusive bootstrap startup required');
 const key=publicKey||updater.trustedKey();
 const envelope=JSON.parse(await fsp.readFile(authorization,'utf8'));
 // Expiry gates NEW migration, never offline boot after a previously committed migration.
 const m=migration.verify(envelope,key,{allowExpired:true});
 if(m.to.version!==initial||m.to.commit!==identity.commit||m.to.backendSha256!==identity.backendSha256)throw Error('Bootstrap authorization does not identify this build');
 const s=updater.readState(root,initial);
 if((s.version===m.to.version||updater.greater(s.version,m.to.version))&&s.history.some(h=>h.status==='Bootstrap committed'&&h.proof?.to?.version===m.to.version&&h.proof?.to?.commit===m.to.commit&&h.proof?.to?.backendSha256===m.to.backendSha256))return {status:'already-migrated'};
 migration.verify(envelope,key);
 if(s.version!==m.from.version||s.slot||s.pending||s.recoverySlot)throw Error('Unsupported bootstrap state; do not reset journal');
 if(!await approve(m))return {status:'declined'};
 const proof=await migration.migrate({root,data,oldBackend:path.join(resource,'LegacyBackend'),newBackend:bundled,envelope,publicKey:key,exclusive});
 return {status:'migrated',proof};
}
module.exports={prepare};
