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
async function evalPage(expression){const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails){const d=result.exceptionDetails;throw Error([d.exception?.className,d.exception?.description||d.exception?.value||d.text,'line '+(d.lineNumber+1)+':'+(d.columnNumber+1)].filter(Boolean).join(' | '));}return result.result.value;}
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
 const detailAccess=await evalPage(`(()=>{const trigger=document.querySelector('#mandi-catalog .mc-detail-trigger');if(!trigger)return false;trigger.focus();trigger.click();const panel=document.querySelector('#mandi-catalog .mc-detail-panel');if(!panel||!panel.open)return false;const title=document.getElementById(panel.getAttribute('aria-labelledby'));const close=panel.querySelector('.mc-detail-head button');const valid=!!title&&!!title.textContent.trim()&&document.activeElement===close;close.click();return valid&&!panel.open;})()`);
 assert(detailAccess,'accessible item detail dialog');
 await until(()=>evalPage('document.activeElement?.classList.contains("mc-detail-trigger")===true'),'detail focus restoration');
 console.log('PASS detail dialog accessible name, close control and restored trigger focus');
 const studio=await evalPage(`(()=>{const root=document.querySelector('#mandi-catalog');const key=mandiCatalogPreferenceKey(root);if(!key)return false;root.querySelector('[data-preset=stock]').click();const stock=root.dataset.density==='compact'&&root.dataset.photos==='false'&&getComputedStyle(root.querySelector('.mc-photo')).display==='none';const isolated=document.createElement('div');isolated.dataset.preferenceScope='A'.repeat(64);const other=mandiCatalogPreferences(isolated);return stock&&other.photos===true&&JSON.parse(localStorage.getItem(key)).density==='compact'&&root.querySelector('.mc-reserved')!==null;})()`);
 assert(studio,'scoped display presets and native reservation field');
 await call('Page.reload');await until(()=>evalPage('document.querySelector("#mandi-catalog")?.dataset.presentationReady==="true"'),'persisted catalog');
 assert.equal(await evalPage('document.querySelector("#mandi-catalog").dataset.photos'),'false');
 await evalPage('document.querySelector("[data-preset=default]").click();true');
 const sortedUrl=await evalPage('document.querySelector("[data-server-sort=code-desc]").href');
 await navigate(sortedUrl);await until(()=>evalPage('!!document.querySelector("[data-server-sort=code-desc][aria-current=true]")'),'server sort state');
 const codes=await evalPage('Array.from(document.querySelectorAll(".mc-card .mc-meta bdi:first-child")).map(e=>e.textContent)');
 assert.deepEqual(codes,[...codes].sort().reverse(),'server code descending');
 const categoryUrl=await evalPage('document.querySelector("[data-server-category=\"1\"]").href');
 await navigate(categoryUrl);await until(()=>evalPage('!!document.querySelector("[data-server-category=\"1\"][aria-current=true]")'),'server category state');
 assert.equal(await evalPage('new Set(Array.from(document.querySelectorAll("[data-mandi-card]")).map(c=>c.dataset.category)).size'),1);
 await navigate(sortedUrl);await until(()=>evalPage('!!document.querySelector("[data-server-sort=code-desc][aria-current=true]")'),'restore unfiltered catalog');
 if(process.env.MANDI_BROWSER_SCREENSHOTS){
   fs.mkdirSync(process.env.MANDI_BROWSER_SCREENSHOTS,{recursive:true});
   await until(()=>evalPage('Array.from(document.querySelectorAll(".mc-photo img[data-mandi-src]")).filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&r.width>0}).every(i=>i.dataset.mediaState==="loaded")'),'Arabic visible thumbnails',90000);
   const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   fs.writeFileSync(process.env.MANDI_BROWSER_SCREENSHOTS+'/catalog-ar.png',Buffer.from(shot.data,'base64'));
   await switchLanguage('en','English');
   await until(()=>evalPage('!!document.querySelector("#mandi-catalog [data-mandi-card]")'),'English screenshot catalog');
   await until(()=>evalPage('Array.from(document.querySelectorAll(".mc-photo img[data-mandi-src]")).filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&r.width>0}).every(i=>i.dataset.mediaState==="loaded")'),'English visible thumbnails',90000);
   const enShot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   fs.writeFileSync(process.env.MANDI_BROWSER_SCREENSHOTS+'/catalog-en.png',Buffer.from(enShot.data,'base64'));
   await switchLanguage('ar','Arabic');
   await until(()=>evalPage('!!document.querySelector("#mandi-catalog [data-mandi-card]")'),'Arabic catalog restored');
 }
 console.log('PASS PM-015 scoped preferences, presets, server sorting and category filtering');
 await until(()=>evalPage('Array.from(document.querySelectorAll(".mc-photo img[data-mandi-src]")).filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&r.width>0}).every(i=>i.dataset.mediaState==="loaded")'),'visible thumbnails loaded without permanent busy fallback',90000);
 console.log('PASS PM-016 visible thumbnail recovery');
 // Viewport widths represent available CSS width; not a claim of real browser zoom.
 for(const [width,height] of [[1366,768],[1920,1080],[2560,1440],[1093,614]]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   await delay(250);
   const metrics=await evalPage('(()=>{const cards=[...document.querySelectorAll("#mandi-catalog [data-mandi-card]")];return {count:cards.length,overflow:cards.filter(c=>c.scrollWidth>c.clientWidth+2).length,zero:cards.filter(c=>c.getBoundingClientRect().width===0).length}})()');
   assert(metrics.count>0&&metrics.zero===0&&metrics.overflow===0,JSON.stringify(metrics)+' viewport '+width);
   console.log('PASS browser viewport '+width+'x'+height+' '+JSON.stringify(metrics));
 }
 // Test actual HTTP requests in disposable synthetic fixtures, never in owner data.
 const itemUrl=await evalPage('Array.from(document.querySelectorAll("#mandi-catalog [data-mandi-card]")).find(c=>c.querySelector("img")&&c.querySelector(".mc-actions a"))?.querySelector(".mc-actions a").href');
 assert(itemUrl&&new URL(itemUrl).origin===base,'synthetic item route');
 await navigate(itemUrl);
 const uploadSelector='#mandi-item-profile form[enctype="multipart/form-data"]';
 const secondarySelector='#mandi-item-profile details a[target=_blank] img';
 await until(()=>evalPage('Boolean(document.querySelector('+JSON.stringify(uploadSelector)+'))'),'real gallery form');
 const before=await evalPage('document.querySelectorAll('+JSON.stringify(secondarySelector)+').length');
 const originalPrimary=await evalPage(`(async()=>{
   const img=document.querySelector('#mandi-item-profile .mi-photo img');
   if(!img)throw Error('expected existing primary in synthetic fixture');
   const r=await fetch(img.src,{signal:AbortSignal.timeout(10000)});
   if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))throw Error('primary read failed '+r.status);
   return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())));
 })()`);
 async function uploadImage(type){
   return await evalPage(`(async()=>{
     const form=document.querySelector(${JSON.stringify(uploadSelector)});
     // HTMLFormElement.action is shadowed by the native hidden input named "action".
     // Resolve the actual HTML attribute, and refuse any cross-origin destination.
     const raw=form.getAttribute('action');
     if(!raw)throw Error('gallery form missing action attribute');
     const url=new URL(raw,document.baseURI);
     if(url.origin!==location.origin)throw Error('non-local gallery endpoint');
     const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=900;
     const ctx=canvas.getContext('2d');ctx.fillStyle='#315d75';ctx.fillRect(0,0,1200,900);
     const type=${JSON.stringify(type)};
     const blob=type==='malformed'?new Blob(['invalid-image'],{type:'image/jpeg'}):await new Promise(resolve=>canvas.toBlob(resolve,type,0.9));
     if(!blob)throw Error('synthetic image generation failed');
     const data=new FormData(form);
     if(data.get('action')!=='add')throw Error('unexpected gallery operation');
     data.delete('photo');data.append('photo',blob,type==='image/png'?'synthetic.png':'synthetic.jpg');
     const inventory=document.querySelector('#tabInventoryItems')?.href;
     const sales=document.querySelector('#tabSalesInvoices')?.href;
     if(!inventory||!sales)throw Error('expected synthetic navigation routes');
     const started=performance.now();
     const request=fetch(url,{method:'POST',body:data,signal:AbortSignal.timeout(15000)});
     const probes=Promise.all([inventory,sales].map(async href=>{
       const t=performance.now(),r=await fetch(href,{signal:AbortSignal.timeout(10000)});
       const html=await r.text(),doc=new DOMParser().parseFromString(html,'text/html');
       return {status:r.status,hasSidebar:!!doc.querySelector('#sidebar'),ms:Math.round(performance.now()-t)};
     }));
     const response=await request;
     const html=await response.text();
     const doc=new DOMParser().parseFromString(html,'text/html');
     return {status:response.status,redirected:response.redirected,url:response.url,profile:!!doc.querySelector('#mandi-item-profile'),count:doc.querySelectorAll(${JSON.stringify(secondarySelector)}).length,contentType:response.headers.get('content-type'),errorText:response.ok?'':html,ms:Math.round(performance.now()-started),probes:await probes};
   })()`);
 }
 for(const [index,type] of ['image/jpeg','image/png'].entries()){
   const upload=await uploadImage(type);
   console.log('MEDIA HTTP '+type+' '+JSON.stringify(upload));
   assert.equal(upload.status,200,JSON.stringify(upload));
   assert(upload.redirected&&new URL(upload.url).origin===base&&upload.profile,'upload must redirect to actual item profile');
   assert.equal(upload.count,before+index+1,'persisted gallery count in actual HTTP response');
   assert(upload.probes.every(p=>p.status===200&&p.hasSidebar),'inventory and sales must respond during upload');
   await navigate(upload.url);
   await until(()=>evalPage('document.querySelectorAll('+JSON.stringify(secondarySelector)+').length==='+ (before+index+1)),'gallery after reload');
 }
 const invalid=await uploadImage('malformed');
 console.log('MEDIA HTTP malformed '+JSON.stringify(invalid));
 assert.equal(invalid.status,400,'malformed upload must be a client validation error in Debug and Release');
 assert.match(invalid.contentType??'',/^text\/plain\b/,'validation response must be plain text');
 assert.equal(invalid.errorText,resources.ar.MandiInvalidImage,'localized validation message, no diagnostic stack or HTML');
 assert(invalid.probes.every(p=>p.status===200&&p.hasSidebar),'invalid image must not interrupt unrelated navigation');
 await navigate(itemUrl);
 await until(()=>evalPage('document.querySelectorAll('+JSON.stringify(secondarySelector)+').length==='+(before+2)),'rejected upload leaves gallery intact');
 const readback=await evalPage(`(async()=>{
   const images=[...document.querySelectorAll(${JSON.stringify(secondarySelector)})];
   const checks=await Promise.all(images.map(async image=>{
     const r=await fetch(image.src,{signal:AbortSignal.timeout(10000)});
     return r.ok&&r.headers.get('content-type')?.startsWith('image/')&&(await r.arrayBuffer()).byteLength>0;
   }));
   const primary=document.querySelector('#mandi-item-profile .mi-photo img');
   if(!primary)return null;
   const r=await fetch(primary.src,{signal:AbortSignal.timeout(10000)});
   if(!checks.every(Boolean)||!r.ok||!r.headers.get('content-type')?.startsWith('image/'))return null;
   return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())));
 })()`);
 assert.deepEqual(readback,originalPrimary,'previous primary unchanged and new gallery images readable');
 if(process.env.MANDI_RESTART_EVIDENCE){
   const evidence=await evalPage(`(async()=>{
     const urls=[document.querySelector('#mandi-item-profile .mi-photo img').src,...Array.from(document.querySelectorAll(${JSON.stringify(secondarySelector)}),e=>e.src)];
     const images=await Promise.all(urls.map(async url=>{
       const r=await fetch(url,{signal:AbortSignal.timeout(10000)});
       if(!r.ok)throw Error('image read before restart '+r.status);
       return {url,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('')};
     }));
     return {itemUrl:location.href,uploadUrl:new URL(document.querySelector(${JSON.stringify(uploadSelector)}).getAttribute('action'),document.baseURI).href,images};
   })()`);
   fs.writeFileSync(process.env.MANDI_RESTART_EVIDENCE,JSON.stringify(evidence),{mode:0o600,flag:'wx'});
 }
 await click('document.querySelector("#tabInventoryItems")','inventory responsive after uploads');
 await until(()=>evalPage('document.readyState==="complete" && Boolean(document.querySelector("#tabInventoryItems"))'),'inventory navigation after uploads');
 console.log('PASS actual browser HTTP consecutive JPEG/PNG, malformed rejection, unchanged primary, gallery persistence and concurrent navigation probes');
 await switchLanguage('en','English');
 console.log('PASS synthetic running browser EN/AR/EN. Not Codespaces verification or complete visual acceptance.');
}finally{ws.close();}
