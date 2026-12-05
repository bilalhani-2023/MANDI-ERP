const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const c=vm.createContext({Vue:{component(){}}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../ManagerServer/wwwroot/resources/select2vue/select2vue.js'),'utf8'),c);
const base='/inventory-items?abc123&Image=12345678-1234-1234-1234-123456789abc&Timestamp=12345';
for (const [value,expected] of [[base,true],['https://example.org'+base,false],['//example.org'+base,false],['/sales-invoices?abc&Image=12345678-1234-1234-1234-123456789abc&Timestamp=1',false],['javascript:alert(1)',false],[null,false],['/inventory-items?abc&Image=x&Timestamp=1',false]]){assert.equal(c.mandiIsInventoryImageUrl(value),expected);console.log('PASS image address '+JSON.stringify(value));}
console.log('7 image URL checks passed (not browser or server authorization tests).');
