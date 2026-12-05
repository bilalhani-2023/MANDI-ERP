const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.join(__dirname,'../ManagerServer/wwwroot/resources');
let handler, focused=false, alertCount=0, rejected=null;
const c=vm.createContext({Vue:{component(){}},document:{addEventListener(n,f){assert.equal(n,'htmx:configRequest');handler=f},querySelector(){return rejected},getElementById(){return null}},window:{alert(){alertCount++}},app:{$data:{Qty:1}}});
for(const f of ['decimal/decimal.js','select2vue/select2vue.js','htmx-extensions/form.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),c);
let count=0;async function test(name,f){await f();count++;console.log('PASS '+name)}
const key='febb4049-dcdb-4c7a-a395-4b71da72a85b';
const A={Key:'a'}, date='2026-12-4';
const item=(k,n)=>({Key:k,UniqueName:k,MandiInventory:true,MandiAvailable:String(n),MandiMode:'physical',MandiLocation:'a',MandiDate:date});
const line=(k,n,q)=>({BillOfMaterials:item(k,n),Qty:q});
const model=(lines,qty=100)=>({Qty:qty,FinishedInventoryItem:{Key:'out'},BillOfMaterials:lines,InventoryLocation:A,Date:date,ExpenseItems:[{Amount:200}]});
(async()=>{
await test('rejected quantity cancels actual HTMX request before serialization',async()=>{rejected={focus(){focused=true}};let data=new Map([[key,'{}']]), canceled=false;await handler({detail:{formData:data},preventDefault(){canceled=true}});assert.equal(canceled,true);assert.equal(focused,true);assert.equal(alertCount,1);assert.equal(data.get(key),'{}')});
await test('corrected quantity permits existing serialization',async()=>{rejected=null;let data=new Map([[key,'{}']]);await handler({detail:{formData:data},preventDefault(){throw Error('unexpected cancellation')}});assert.equal(data.get(key),'{"Qty":1}')});
await test('non-form HTMX request unchanged',async()=>{rejected={focus(){throw Error('unexpected focus')}};await handler({detail:{formData:new Map()},preventDefault(){throw Error('unexpected cancellation')}});rejected=null});
await test('lower repeated stock snapshot remains authoritative for local maximum',()=>{let a={Item:item('x',5),Qty:4},b={Item:null,Qty:0};let ctx=c.mandiCreateContext([a,b],'Item','physical',A,date);assert.equal(ctx.limit(item('x',10),b).max,'1')});
await test('scale 100 to 250 with 20 and 10 ingredients; no source mutations',()=>{let m=model([line('a',100,20),line('b',100,10)]), before=JSON.stringify(m);let p=c.mandiProductionPreview(m,'250');assert.equal(p.output,250);assert.equal(p.changes[0].to,'50');assert.equal(p.changes[1].to,'25');assert.equal(JSON.stringify(m),before)});
await test('reject combined repeated ingredient shortage',()=>assert.throws(()=>c.mandiProductionPreview(model([line('a',25,10),line('a',25,10)]),200),/الرصيد غير كاف/));
await test('exact combined ingredient allocation accepted',()=>{let p=c.mandiProductionPreview(model([line('a',40,10),line('a',40,10)]),200);assert.equal(p.changes[1].to,'20')});
await test('invalid output rejected',()=>{for(let q of [0,-1,'NaN','Infinity','foo'])assert.throws(()=>c.mandiProductionPreview(model([line('a',100,20)]),q))});
await test('rounding explicitly to six decimal places',()=>{let p=c.mandiProductionPreview(model([line('a',100,1)],3),1);assert.equal(p.changes[0].to,'0.333333')});
await test('stale warehouse data blocks preview',()=>{let m=model([line('a',100,20)]);m.InventoryLocation={Key:'b'};assert.throws(()=>c.mandiProductionPreview(m,200),/أعد اختيار/)});
await test('missing snapshot blocks preview',()=>{let m=model([{BillOfMaterials:{Key:'a'},Qty:10}]);assert.throws(()=>c.mandiProductionPreview(m,200),/أعد اختيار/)});
await test('self-consumption blocks preview',()=>assert.throws(()=>c.mandiProductionPreview(model([line('out',100,20)]),200),/المنتج النهائي نفسه/));
await test('empty materials blocked',()=>assert.throws(()=>c.mandiProductionPreview(model([]),200),/أضف مواد/));
await test('invalid zero ingredient blocked',()=>assert.throws(()=>c.mandiProductionPreview(model([line('a',100,0)]),200),/أكبر من صفر/));
console.log(count+' V066 tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
