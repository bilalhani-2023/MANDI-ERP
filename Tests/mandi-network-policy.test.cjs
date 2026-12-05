'use strict';
const assert=require('node:assert/strict'),{allowedRendererUrl:a}=require('../Source/ManagerDesktop/mandi-network-policy');
const allowed=['http://127.0.0.1:15986/','ws://127.0.0.1:15986/','file:///app/tab-bar.html','data:text/plain,test','about:blank','blob:http://127.0.0.1:15986/abc'];
const blocked=['https://example.com/','http://127.0.0.1:80/','http://192.168.1.1/','https://127.0.0.1:15986/','http://127.0.0.1.example.com:15986/','http://user:pass@127.0.0.1:15986/','blob:https://example.com/abc','mailto:example@example.com','not-a-url'];
for(const v of allowed)assert.equal(a(v),true,v);for(const v of blocked)assert.equal(a(v),false,v);
console.log('PASS local renderer URL policy fixtures; not OS egress evidence');
