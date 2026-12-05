'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const dest=path.resolve(__dirname,'../Source/ManagerDesktop/mandi-update-public.pem');
const pem=process.env.MANDI_UPDATE_PUBLIC_KEY;
if(!pem){if(fs.existsSync(dest))throw Error('Unexpected existing public key file');console.log('No production public key configured; update import disabled');process.exit(0);}
if(pem.includes('PRIVATE KEY')||!pem.trim().startsWith('-----BEGIN PUBLIC KEY-----'))throw Error('Only a public PEM is accepted');
const key=crypto.createPublicKey(pem);if(key.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519 public key');
fs.writeFileSync(dest,key.export({type:'spki',format:'pem'}),{flag:'wx'});
