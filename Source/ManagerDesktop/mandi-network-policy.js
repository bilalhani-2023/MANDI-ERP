'use strict';
// Renderer-only defense in depth. OS-level and backend egress are independently gated.
function allowedRendererUrl(value,port=15986){
 try{
  const u=new URL(value);
  if(['file:','data:','about:','devtools:'].includes(u.protocol))return true;
  if(u.protocol==='blob:')return allowedRendererUrl(u.pathname,port);
  return ['http:','ws:'].includes(u.protocol)&&u.hostname==='127.0.0.1'&&u.port===String(port)&&!u.username&&!u.password;
 }catch{return false;}
}
const enabled=()=>require('./package.json').mandiInternalDevelopment===true;
function install(session,port){if(!enabled())return;session.webRequest.onBeforeRequest({urls:['<all_urls>']},(details,callback)=>callback({cancel:!allowedRendererUrl(details.url,port)}));}
module.exports={allowedRendererUrl,enabled,install};
