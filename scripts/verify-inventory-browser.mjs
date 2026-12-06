// Drive the installed Chrome via local DevTools, no external service or JS package.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const resources=Object.fromEntries(['ar','en'].map(lang=>[lang,JSON.parse(fs.readFileSync('Source/ManagerServer/Assets/Translations/'+lang+'.json','utf8')).strings]));
const nativeTabs=Object.fromEntries([...fs.readFileSync('Source/ManagerServer/Helpers/TabsExtensions.cs','utf8').matchAll(/collection\.(\w+)\s*=\s*new Item\(\)\s*\{\s*DisplayName\s*=\s*Strings\.(\w+)/g)].map(m=>['tab'+m[1],m[2]]));
nativeTabs.tabMandiMeasurementUnits='MandiMeasurementUnits';
const base='http://127.0.0.1:15995';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=30000){
 const end=Date.now()+ms;let last;
 while(Date.now()<end){try{const x=await fn();if(x)return x;}catch(e){last=e;}await delay(200);}
 throw Error(label+(last?' : '+last.message:''));
}
const target=await until(async()=>{const r=await fetch('http://127.0.0.1:19222/json/list');return (await r.json()).find(x=>x.type==='page');},'Chrome local target');
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
let id=0;const pending=new Map();
ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const [resolve,reject,timer]=pending.get(x.id);pending.delete(x.id);clearTimeout(timer);x.error?reject(Error(x.error.message)):resolve(x.result);}});
function call(method,params={}){return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout '+method));},20000);pending.set(n,[resolve,reject,timer]);ws.send(JSON.stringify({id:n,method,params}));});}
async function evalPage(expression){const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.text);return result.result.value;}
async function navigate(url){await call('Page.navigate',{url});await until(()=>evalPage('document.readyState==="complete" && location.href!== "about:blank"'),'page loaded');}
async function click(expression,label){await until(()=>evalPage('Boolean('+expression+')'),label);await evalPage('('+expression+').click();true');}
const label=(a,b)=>'Array.from(document.querySelectorAll('+JSON.stringify(a)+')).find(x=>x.textContent.trim().includes('+JSON.stringify(b)+'))';
try{
 await call('Page.enable');await call('Runtime.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await navigate(base+'/');
 await click(label('a','MANDI-DEMO-100'),'synthetic company link');
 await until(()=>evalPage('Boolean(document.querySelector("#tabInventoryItems"))'),'inventory sidebar');
 await click('document.querySelector("#tabInventoryItems")','inventory native tab');
 await until(()=>evalPage('Boolean(document.querySelector("#tabMandiMeasurementUnits"))'),'measurement sidebar');
 async function switchLanguage(code,title){
   // Actual native SwitchLanguage button with htmx and response cookie.
   if(await evalPage('document.documentElement.lang')!==code){
     const selector='button[title="'+title+'"][hx-post]';
     await click('document.querySelector('+JSON.stringify(selector)+')','native language button '+code);
     await until(()=>evalPage('document.documentElement.lang==='+JSON.stringify(code)+' && document.readyState==="complete"'),'language switch '+code);
   }
   assert.equal(await evalPage('document.documentElement.dir'),code==='ar'?'rtl':'ltr');
 }
 async function checkSidebar(lang){
   const tabs=await evalPage('Array.from(document.querySelectorAll("#sidebar a[id^=tab]")).filter(e=>e.getClientRects().length).map(e=>({id:e.id,label:e.querySelector("span.whitespace-nowrap")?.textContent.trim(),url:e.getAttribute("href")}))');
   for(const tab of tabs){assert(nativeTabs[tab.id], 'Unregistered visible navigation: '+tab.id);assert.equal(tab.label,resources[lang][nativeTabs[tab.id]],lang+' '+tab.id);}
   assert.deepEqual(tabs.map(t=>t.id).sort(),Object.keys(nativeTabs).sort(),'all registered modules must render in all-tabs fixture');
   return tabs;
 }
 await switchLanguage('ar','Arabic');const arTabs=await checkSidebar('ar');
 await switchLanguage('en','English');await checkSidebar('en');
 await switchLanguage('ar','Arabic');await checkSidebar('ar');
 console.log('PASS browser AR/EN/AR every registered sidebar label: '+arTabs.length);
 await switchLanguage('en','English');
 assert.match(await evalPage('document.querySelector("#tabMandiMeasurementUnits").textContent'),/Measurement Units/);
 await click('document.querySelector("#tabMandiMeasurementUnits")','unit registry');
 await until(()=>evalPage('document.body.innerText.includes("Measurement Units Register")'),'English registry');
 assert.match(await evalPage('document.querySelector("#tabMandiMeasurementUnits").innerText'),/0/);
 await switchLanguage('ar','Arabic');
 await until(()=>evalPage('document.body.innerText.includes("سجل وحدات القياس")'),'Arabic registry');
 assert.match(await evalPage('document.querySelector("#tabMandiMeasurementUnits").textContent'),/وحدات القياس/);
 console.log('PASS browser native language switching EN/AR, registry and zero counter');
 await switchLanguage('en','English');
 await click('document.querySelector("#tabInventoryItems")','native item list');
 await click(label('a','Visual catalog'),'native visual catalog link');
 await until(()=>evalPage('Boolean(document.querySelector("#mandi-catalog [data-mandi-card]"))'),'catalog renders');
 const names=await evalPage('Array.from(document.querySelectorAll(".mc-name")).map(e=>e.textContent)');
 assert(names.length>0&&names.some(x=>/[\u0600-\u06ff]/.test(x)),'fixture item names');
 assert.match(await evalPage('document.querySelector("#mandi-catalog").innerText'),/Available to sell/);
 await switchLanguage('ar','Arabic');
 await until(()=>evalPage('Boolean(document.querySelector("#mandi-catalog [data-mandi-card]"))'),'Arabic catalog');
 assert.match(await evalPage('document.querySelector("#mandi-catalog").innerText'),/المتاح للبيع/);
 assert.deepEqual(await evalPage('Array.from(document.querySelectorAll(".mc-name")).map(e=>e.textContent)'),names,'business names unchanged after language switch');
 console.log('PASS browser inventory card labels and original item names preserved');
 // Viewport widths represent available CSS width; not a claim of real browser zoom.
 for(const [width,height] of [[1366,768],[1920,1080],[2560,1440],[1093,614]]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   await delay(250);
   const metrics=await evalPage('(()=>{const cards=[...document.querySelectorAll("#mandi-catalog [data-mandi-card]")];return {count:cards.length,overflow:cards.filter(c=>c.scrollWidth>c.clientWidth+2).length,zero:cards.filter(c=>c.getBoundingClientRect().width===0).length}})()');
   assert(metrics.count>0&&metrics.zero===0&&metrics.overflow===0,JSON.stringify(metrics)+' viewport '+width);
   console.log('PASS browser viewport '+width+'x'+height+' '+JSON.stringify(metrics));
 }
 // Exercise the actual gallery upload URL over loopback HTTP from Chrome, not a direct handler.
 // The browser workflow uses disposable synthetic fixtures; never run this against business data.
 const itemUrl=await evalPage('Array.from(document.querySelectorAll("#mandi-catalog [data-mandi-card]")).find(c=>c.querySelector("img")&&c.querySelector(".mc-actions a"))?.querySelector(".mc-actions a").href');
 assert(itemUrl&&new URL(itemUrl).origin===base,'synthetic item route');
 await navigate(itemUrl);
 const uploadSelector='#mandi-item-profile form[enctype="multipart/form-data"]';
 await until(()=>evalPage('Boolean(document.querySelector('+JSON.stringify(uploadSelector)+'))'),'real gallery form');
 const before=await evalPage('document.querySelectorAll("#mandi-item-profile details a[target=_blank] img").length');
 const upload=await evalPage(`(async()=>{
   const form=document.querySelector(${JSON.stringify(uploadSelector)});
   const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=900;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#315d75';ctx.fillRect(0,0,1200,900);
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
   if(!jpeg)throw Error('synthetic JPEG generation failed');
   const data=new FormData(form);data.delete('photo');data.append('photo',jpeg,'synthetic-upload.jpg');
   const start=performance.now();
   const response=await fetch(form.action,{method:'POST',body:data,signal:AbortSignal.timeout(15000)});
   return {status:response.status,redirected:response.redirected,url:response.url,ms:performance.now()-start};
 })()`);
 assert.equal(upload.status,200,JSON.stringify(upload));
 assert(upload.redirected&&new URL(upload.url).origin===base,'successful upload must redirect to the item');
 await navigate(upload.url);
 await until(()=>evalPage('document.querySelectorAll("#mandi-item-profile details a[target=_blank] img").length==='+ (before+1)),'persisted gallery thumbnail after upload and refresh');
 const readback=await evalPage(`(async()=>{
   const images=[...document.querySelectorAll('#mandi-item-profile details a[target=_blank] img')];
   const checks=await Promise.all(images.map(async image=>{
     const r=await fetch(image.src,{signal:AbortSignal.timeout(10000)});
     return r.ok&&r.headers.get('content-type')?.startsWith('image/')&&(await r.arrayBuffer()).byteLength>0;
   }));
   const primary=document.querySelector('#mandi-item-profile .mi-photo img');
   if(!primary)return false;
   const r=await fetch(primary.src,{signal:AbortSignal.timeout(10000)});
   return checks.every(Boolean)&&r.ok&&r.headers.get('content-type')?.startsWith('image/')&&(await r.arrayBuffer()).byteLength>0;
 })()`);
 assert.equal(readback,true,'primary and gallery images must remain readable after upload');
 await click('document.querySelector("#tabInventoryItems")','inventory responsive after upload');
 await until(()=>evalPage('document.readyState==="complete" && Boolean(document.querySelector("#tabInventoryItems"))'),'inventory navigation after upload');
 console.log('PASS real browser HTTP JPEG multipart upload, persisted thumbnail, primary readback and inventory navigation; upload_ms='+Math.round(upload.ms));
 await switchLanguage('en','English');
 console.log('PASS synthetic running browser EN/AR/EN. Not Codespaces verification or complete visual acceptance.');
}finally{ws.close();}
