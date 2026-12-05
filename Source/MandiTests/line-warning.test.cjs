const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '../ManagerServer/wwwroot/resources');
const context = vm.createContext({Vue:{component(){}}});
vm.runInContext(fs.readFileSync(path.join(root,'decimal/decimal.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(root,'select2vue/select2vue.js'),'utf8'),context);
const summaries = context.mandiStockSummaries;
const item = (key,stock,extra={})=>({Key:key,UniqueName:key,MandiAvailable:stock,...extra});
const a=item('لحم',10), b=item('رز',100);
const line=(x,Qty,field='Item')=>({[field]:x,Qty});
const A={Key:'11111111-1111-1111-1111-111111111111',Name:'الرئيسي'};
const B={Key:'22222222-2222-2222-2222-222222222222',UniqueName:'الفرعي'};
const local=item('لحم',5,{MandiLocation:A.Key,MandiMode:'physical'});
let count=0;
function test(name,fn){fn();count++; console.log('PASS '+name);}
function run(lines,field='Item',loc=null,mode='owned'){return summaries(lines,field,loc,mode);}
function check(row,expected){for(const e of expected) assert.ok(row.balance.includes(e),row.balance+' missing '+e);}
function short(row,n){assert.match(row.warning,/الكمية غير كافية/);check(row,['العجز: '+n]);}
function ok(row){assert.equal(row.warning,'');}
test('exact stock',()=>{let [r]=run([line(a,10)]);ok(r);check(r,['الرصيد المملوك: 10','إجمالي المطلوب: 10','الرصيد المتوقع: 0']);});
test('single line oversell',()=>short(run([line(a,11)])[0],1));
test('both repeated rows show total 11 and deficit 1',()=>{let r=run([line(a,10),line(a,1)]);r.forEach(x=>{short(x,1);check(x,['إجمالي المطلوب: 11','الرصيد المتوقع: -1']);});assert.equal(r[0].balance,r[1].balance);});
test('other item remains valid',()=>{let r=run([line(a,11),line(b,20)]);short(r[0],1);ok(r[1]);check(r[1],['الرصيد المتوقع: 80']);});
test('repeated exact',()=>{let r=run([line(a,6),line(a,4)]);r.forEach(x=>{ok(x);check(x,['إجمالي المطلوب: 10','الرصيد المتوقع: 0']);});});
test('quantity edit clears warning',()=>{let l=[line(a,10),line(a,1)];short(run(l)[0],1);l[0].Qty=9;run(l).forEach(ok);});
test('deleting line clears warning',()=>{let l=[line(a,10),line(a,1)];l.splice(1,1);ok(run(l)[0]);});
test('reordering does not change group balance',()=>{let l=[line(a,6),line(a,5)];let s=run(l)[0].balance;l.reverse();assert.equal(run(l)[0].balance,s);});
test('changing selected item clears old group',()=>{let l=[line(a,10),line(a,1)];l[1].Item=b;run(l).forEach(ok);});
test('zero quantity',()=>{let [r]=run([line(a,0)]);ok(r);check(r,['إجمالي المطلوب: 0','الرصيد المتوقع: 10']);});
test('zero stock',()=>short(run([line(item('دجاج',0),1)])[0],1));
test('decimal exact',()=>{let x=item('زيت','1.2');run([line(x,'0.7'),line(x,'0.5')]).forEach(r=>{ok(r);check(r,['الرصيد المتوقع: 0']);});});
test('decimal shortage',()=>{let x=item('زيت','1.2');short(run([line(x,'0.7'),line(x,'0.6')])[1],'0.1');});
test('unknown stock not shown as zero or green',()=>{let [r]=run([line({Key:'x'},1)]);ok(r);assert.equal(r.balance,'');});
test('missing stock on repeated item still contributes qty',()=>{let r=run([line(a,10),line({Key:a.Key},1)]);r.forEach(x=>short(x,1));});
test('differing snapshots use lower balance',()=>{let r=run([line(a,6),line(item(a.Key,8),3)]);r.forEach(x=>{short(x,1);check(x,['الرصيد المملوك: 8']);});});
test('case-insensitive GUID grouping',()=>{let r=run([line(item('ABC',10),10),line(item('abc',10),1)]);r.forEach(x=>short(x,1));});
test('transfer source exact',()=>{let [r]=run([line(local,5)],'Item',A,'physical');ok(r);check(r,['المخزن: الرئيسي','رصيد المخزن: 5','الرصيد المتوقع: 0']);});
test('transfer source shortage',()=>short(run([line(local,6)],'Item',A,'physical')[0],1));
test('delivery note source shortage',()=>short(run([line(local,7)],'Item',A,'physical')[0],2));
test('warehouse change never reuses old quantity',()=>{let [r]=run([line(local,1)],'Item',B,'physical');assert.match(r.warning,/تغير المخزن/);assert.equal(r.balance,'');});
test('warehouse re-selection uses new scope',()=>{let [r]=run([line(item('لحم',20,{MandiLocation:B.Key,MandiMode:'physical'}),6)],'Item',B,'physical');ok(r);check(r,['المخزن: الفرعي','الرصيد المتوقع: 14']);});
test('mixed stale snapshots do not overstate',()=>{let r=run([line(local,1),line(item('لحم',20,{MandiLocation:B.Key,MandiMode:'physical'}),1)],'Item',B,'physical');r.forEach(x=>{assert.match(x.warning,/تغير المخزن/);assert.equal(x.balance,'');});});
test('production ingredients grouped',()=>short(run([line(local,3,'BillOfMaterials'),line(local,3,'BillOfMaterials')],'BillOfMaterials',A,'physical')[1],1));
test('write off grouped',()=>short(run([line(local,3,'InventoryItem'),line(local,3,'InventoryItem')],'InventoryItem',A,'physical')[0],1));
test('sales with delivery uses combined scope',()=>{let [r]=run([line(item('لحم',5,{MandiMode:'sales-physical',MandiLocation:A.Key}),6)],'Item',A,'sales-physical');short(r,1);check(r,['حد البيع والتسليم: 5','المخزن: الرئيسي']);});
test('sales mode switch invalidates old snapshot',()=>{let [r]=run([line(a,1)],'Item',A,'sales-physical');assert.match(r.warning,/نوع العملية/);assert.equal(r.balance,'');});
test('unassigned location displayed explicitly',()=>{let x=item('لحم',5,{MandiLocation:context.mandiLocationKey(null),MandiMode:'physical'});let [r]=run([line(x,1)],'Item',null,'physical');ok(r);check(r,['بدون موقع محدد']);});
test('invalid decimal warning',()=>{let [r]=run([line(a,'bad')]);assert.match(r.warning,/تعذر احتساب/);assert.equal(r.balance,'');});
test('empty and sparse input safe',()=>{assert.equal(run(null).length,0);let r=run([null,{},line(a,2)]);assert.equal(r.length,3);ok(r[2]);});
test('negative quantity does not offset positive demand',()=>{let r=run([line(a,11),line(a,-1)]);short(r[0],1);});
// Exercise actual Vue computed-property invalidation, not just calls to the arithmetic helper.
const Vue=require(path.join(root,'vue/vue.js'));
test('Vue computed updates on qty, add, remove, and warehouse change',()=>{
 const vm2=new Vue({data:{Lines:[line(local,4)],location:A},computed:{rows(){return run(this.Lines,'Item',this.location,'physical');}}});
 ok(vm2.rows[0]); vm2.Lines.push(line(local,2));short(vm2.rows[0],1);vm2.Lines[0].Qty=3;ok(vm2.rows[0]);vm2.Lines.splice(1,1);check(vm2.rows[0],['الرصيد المتوقع: 2']);vm2.location=B;assert.match(vm2.rows[0].warning,/تغير المخزن/);vm2.$destroy();
});
console.log(count+' tests passed');
