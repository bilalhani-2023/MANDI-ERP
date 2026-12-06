const assert=require('node:assert/strict'),fs=require('node:fs');
const css=fs.readFileSync('Source/ManagerServer/wwwroot/resources/custom/mandi-design-system.css','utf8');
function token(k){const m=css.match(new RegExp('--mandi-'+k+':(#(?:[0-9a-f]{6}));','i'));assert(m,k);return m[1]}
function lum(c){const a=c.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]}
for(const [fg,bg] of [['on-brand','brand-800'],['on-gold','gold-soft'],['settings-ink','surface'],['settings-icon','surface'],['brand-950','surface']]){
 const a=lum(token(fg)),b=lum(token(bg)),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 assert(ratio>=4.5,fg+' '+bg+' '+ratio);console.log('PASS UI-03 '+fg+'/'+bg+' contrast '+ratio.toFixed(2)+':1')
}
console.log('Token contrast only; actual browser computed styles and visual/print checks remain required.');
