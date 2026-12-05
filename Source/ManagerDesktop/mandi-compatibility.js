'use strict';
// This policy describes a narrowly supported transition, not arbitrary backward compatibility.
// Actual SQLite schema and accounting outputs must also match when running both engines.
const MATRIX=Object.freeze({shell:require('./package.json').version,electron:'44.5.1',backendProtocol:1,snapshotProtocol:1,schemaProfile:'manager-sqlite-protobuf-v1'});
function validate(c){if(!c||Object.keys(MATRIX).some(k=>c[k]!==MATRIX[k]))throw Error('Unsupported shell/backend/database compatibility contract');}
function validateRuntime(shell,electron){if(shell!==MATRIX.shell||electron!==MATRIX.electron)throw Error('Unsupported Electron shell/runtime');}
function compare(before,after){
 if(before.protocol!==MATRIX.snapshotProtocol||after.protocol!==MATRIX.snapshotProtocol||before.schemaProfile!==MATRIX.schemaProfile||after.schemaProfile!==MATRIX.schemaProfile)throw Error('Unknown accounting snapshot protocol');
 if(!Array.isArray(before.businesses)||!Array.isArray(after.businesses))throw Error('Invalid accounting snapshot');
 const fields=['schema','documents','audit','ledger','trialBalance','receivables','payables','inventory','profitAndLoss','balanceSheet'];
 if(before.businesses.length!==after.businesses.length)throw Error('Business count changed');
 for(let i=0;i<before.businesses.length;i++){
 const a=before.businesses[i],b=after.businesses[i];if(a.id!==b.id)throw Error('Business identity changed');
 for(const f of fields){if(!Array.isArray(a[f])||!Array.isArray(b[f])||JSON.stringify(a[f])!==JSON.stringify(b[f]))throw Error('Accounting mismatch: '+a.id+' / '+f);}
 }
 return true;
}
module.exports={MATRIX,validate,validateRuntime,compare};
