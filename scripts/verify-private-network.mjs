// Run only against the existing disposable synthetic fixture restarted in native server mode.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const base='http://127.0.0.1:15995';
assert(process.env.MANDI_CI_NETWORK==='1'&&process.env.MANDI_CI_NETWORK_PASSWORD&&process.env.MANDI_RESTART_EVIDENCE,'synthetic CI only');
const secret=process.env.MANDI_CI_NETWORK_PASSWORD;
const e=JSON.parse(fs.readFileSync(process.env.MANDI_RESTART_EVIDENCE,'utf8'));
const local=value=>{const u=new URL(value);assert.equal(u.origin,base,'loopback only');return u.href};
const admin='Basic '+Buffer.from('administrator:'+secret).toString('base64');
const viewer='Basic '+Buffer.from('p0-ci-viewer:'+secret).toString('base64');
async function get(url,authorization){
 return fetch(local(url),{headers:authorization?{Authorization:authorization}:{},redirect:'manual',signal:AbortSignal.timeout(10000)});
}
const denied=r=>[302,401,403].includes(r.status);
for(const header of [undefined,'Basic','Basic !!!','Basic '+Buffer.from('no-colon').toString('base64'),'Basic '+Buffer.from('administrator:wrong').toString('base64')]){
 const r=await get(e.images[0].url,header);
 assert(denied(r),'unauthenticated/malformed credential must not return image: '+r.status);
 assert(!(r.headers.get('content-type')??'').startsWith('image/'));
}
for(const image of e.images){
 for(const auth of [admin,viewer]){
   const r=await get(image.url,auth);
   assert.equal(r.status,200,'authenticated image read after process restart');
   assert.match(r.headers.get('content-type')??'',/^image\//);
   assert.equal(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),image.sha256,'persisted image changed after restart');
 }
}
async function attempt(auth){
 const body=new FormData();body.append('action','add');body.append('photo',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')],{type:'image/png'}),'synthetic.png');
 return fetch(local(e.uploadUrl),{method:'POST',body,headers:{Authorization:auth,Origin:base},redirect:'manual',signal:AbortSignal.timeout(10000)});
}
assert.equal((await attempt(viewer)).status,403,'restricted viewer cannot modify images');
assert.equal((await attempt(admin)).status,302,'authenticated administrator can upload');
const r=await get(e.itemUrl,admin);
assert.equal(r.status,200);
const html=await r.text();
assert(html.includes('mandi-item-profile'),'authenticated item page after restart');
console.log('PASS actual server-mode network authorization: anonymous and malformed credentials denied; authorized image hashes survive restart; restricted upload denied; administrator upload succeeds');
