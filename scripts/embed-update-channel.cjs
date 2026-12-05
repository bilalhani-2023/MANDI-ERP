'use strict';
const fs=require('fs'),path=require('path');
const {baseUrl}=require('../Source/ManagerDesktop/mandi-online-updates');
const dest=path.resolve(__dirname,'../Source/ManagerDesktop/mandi-update-channel.json');
const root=process.env.MANDI_UPDATE_DISTRIBUTION_ROOT;
if(!root){if(fs.existsSync(dest))throw Error('Unexpected channel configuration');console.log('Online distribution not configured');process.exit(0);}
if(!fs.existsSync(path.resolve(__dirname,'../Source/ManagerDesktop/mandi-update-public.pem')))throw Error('Online channel requires embedded trusted public key');
fs.writeFileSync(dest,JSON.stringify({root:baseUrl(root).href}),{flag:'wx'});
