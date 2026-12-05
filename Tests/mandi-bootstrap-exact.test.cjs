'use strict';
// Only a disposable Windows Actions runner. Ephemeral test keys never distributed.
const fs=require('fs').promises,path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
const id=require('../Source/ManagerDesktop/mandi-build-identity'),migration=require('../Source/ManagerDesktop/mandi-bootstrap-migration'),journal=require('../Source/ManagerDesktop/mandi-state-journal');
(async()=>{
 if(process.env.GITHUB_ACTIONS!=='true')throw Error('CI only');
 const [root,data,oldBackend,newBackend,out]=process.argv.slice(2);
 const pair=crypto.generateKeyPairSync('ed25519');
 const m={format:1,product:'MANDI ERP',kind:'bundled-bootstrap',expires:new Date(Date.now()+3600000).toISOString(),from:{version:'0.6.9',commit:'d71f79fed32264fc7da4dbb0a564000f99e2b70d',backendSha256:await id.digest(path.join(oldBackend,'ManagerServer.exe'))},to:{version:'0.6.10',commit:process.env.GITHUB_SHA,backendSha256:await id.digest(path.join(newBackend,'ManagerServer.exe'))}};
 const sign=obj=>{const raw=Buffer.from(JSON.stringify(obj));return {manifest:raw.toString('base64'),signature:crypto.sign(null,raw,pair.privateKey).toString('base64')};};
 const opts={root,data,oldBackend,newBackend,envelope:sign(m),publicKey:pair.publicKey,exclusive:true};
 const before=journal.read(root);
 await assert.rejects(migration.migrate({...opts,publicKey:crypto.generateKeyPairSync('ed25519').publicKey}),/Untrusted/);
 await assert.rejects(migration.migrate({...opts,envelope:sign({...m,from:{...m.from,backendSha256:'0'.repeat(64)}})}),/fingerprint mismatch/);
 await assert.rejects(migration.migrate({...opts,exclusive:false}),/Exclusive/);
 assert.deepEqual(journal.read(root),before);
 const proof=await migration.migrate(opts);
 assert(proof.businesses>=5);assert.equal(journal.read(root).state.version,'0.6.10');
 assert.deepEqual(journal.read(root).state.history.slice(0,-1),before.state.history);
 await assert.rejects(migration.migrate(opts),/Unsupported legacy journal/);
 await fs.writeFile(out,JSON.stringify(proof,null,2),{flag:'wx'});
 console.log('PASS exact legacy executable, rejected wrong key/hash, native accounting comparison, guarded journal migration, retained history; CI authorization only');
})().catch(e=>{console.error(e);process.exitCode=1;});
