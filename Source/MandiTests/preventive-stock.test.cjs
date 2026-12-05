const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.join(__dirname,'../ManagerServer/wwwroot/resources');
const components={}; const c=vm.createContext({Vue:{component(n,v){components[n]=v;}}});
vm.runInContext(fs.readFileSync(path.join(root,'decimal/decimal.js'),'utf8'),c);
vm.runInContext(fs.readFileSync(path.join(root,'select2vue/select2vue.js'),'utf8'),c);
const date='2026-12-4', A={Key:'a'},B={Key:'b'};
const item=(k,n,loc=A)=>({Key:k,UniqueName:k,MandiInventory:true,MandiAvailable:String(n),MandiMode:'physical',MandiLocation:loc.Key,MandiDate:date});
const x=item('x',10),y=item('y',20),zero=item('z',0), service={Key:'service'};
const row=(Item,Qty)=>({Item,Qty}); const context=(lines,location=A,d=date)=>c.mandiCreateContext(lines,'Item','physical',location,d);
let count=0;const test=(name,f)=>{f(); count++;console.log('PASS '+name)};
const max=(ctx,i,l)=>ctx.limit(i,l).max;
test('zero disabled; 10 can be selected',()=>{let l=row(null,null),ctx=context([l]);assert.equal(ctx.canSelect(zero,l),false);assert.equal(ctx.canSelect(x,l),true)});
test('11 rejected before assigning; 10 accepted',()=>{let l=row(x,1),ctx=context([l]);assert.equal(c.mandiQtyAllowed(11,ctx.limit(x,l)),false);assert.equal(c.mandiQtyAllowed(10,ctx.limit(x,l)),true)});
test('first line exhausted: subsequent selection denied',()=>{let l=row(null,null),ctx=context([row(x,10),l]);assert.equal(max(ctx,x,l),'0');assert.equal(ctx.canSelect(x,l),false);assert.equal(ctx.canSelect(y,l),true)});
test('reduce from 10 to 7 restores 3; 4 rejected',()=>{let l=row(null,null),a=row(x,10),lines=[a,l];a.Qty=7;let ctx=context(lines);assert.equal(max(ctx,x,l),'3');assert.equal(ctx.canSelect(x,l),true);assert.equal(c.mandiQtyAllowed(4,ctx.limit(x,l)),false);assert.equal(c.mandiQtyAllowed(3,ctx.limit(x,l)),true)});
test('delete line restores quantity',()=>{let l=row(null,null),lines=[row(x,10),l];lines.shift();assert.equal(max(context(lines),x,l),'10')});
test('replace item restores old item',()=>{let a=row(x,10),l=row(null,null);a.Item=y;assert.equal(max(context([a,l]),x,l),'10')});
test('warehouse scope change fails closed for old snapshot',()=>{let l=row(null,null),ctx=context([l],B);assert.equal(ctx.canSelect(x,l),false);assert.equal(max(ctx,item('x',5,B),l),'5')});
test('date change fails closed for old snapshot',()=>{let l=row(null,null),ctx=context([l],A,'2026-12-3');assert.equal(ctx.canSelect(x,l),false);assert.equal(ctx.limit(x,l).kind,'unknown')});
test('date normalized',()=>{assert.equal(c.mandiDateKey('2026-12-04'),date)});
test('exact decimals',()=>{let a=row(item('d','0.3'),'0.1'),l=row(null,null),ctx=context([a,l]);assert.equal(max(ctx,a.Item,l),'0.2');assert.equal(c.mandiQtyAllowed('0.2001',ctx.limit(a.Item,l)),false)});
test('current line excluded from other allocation',()=>{let a=row(x,7),b=row(x,3),ctx=context([a,b]);assert.equal(max(ctx,x,a),'7');assert.equal(max(ctx,x,b),'3')});
test('copy cannot exceed stock',()=>{let a=row(x,6);assert.equal(context([a]).canCopy(a),false);a.Qty=5;assert.equal(context([a]).canCopy(a),true)});
test('non-inventory line unchanged',()=>{let a=row(service,999),ctx=context([a]);assert.equal(ctx.canSelect(service,a),true);assert.equal(c.mandiQtyAllowed(9999,ctx.limit(service,a)),true);assert.equal(ctx.canCopy(a),true)});
test('negative qty cannot offset positive demand',()=>{let l=row(null,null);assert.equal(max(context([row(x,10),row(x,-1),l]),x,l),'0');assert.equal(c.mandiQtyAllowed(-1,context([l]).limit(x,l)),false)});
test('invalid numeric allocation fails closed',()=>{let l=row(null,null);assert.equal(context([row(x,'bad'),l]).canSelect(x,l),false)});
test('missing inventory snapshot fails closed if identified',()=>{let l=row(null,null);assert.equal(context([l]).canSelect({Key:'x',MandiInventory:true},l),false)});
test('actual Vue computed context invalidates after input and deletion',()=>{const Vue=require(path.join(root,'vue/vue.js'));let app=new Vue({data:{lines:[row(x,10),row(null,null)]},computed:{ctx(){return context(this.lines)}}});assert.equal(app.ctx.canSelect(x,app.lines[1]),false);app.lines[0].Qty=7;assert.equal(max(app.ctx,x,app.lines[1]),'3');app.lines.shift();assert.equal(max(app.ctx,x,app.lines[0]),'10');app.$destroy()});
// Exercise the actual registered component callbacks with a lightweight jQuery stand-in, not a browser.
function fakeElement(){return {value:'',events:{},store:{},selected:null,opts:null,style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},hasAttribute(k){return k in this.attrs},removeAttribute(k){delete this.attrs[k]}};}
c.$=el=>{let o={select2(a,b){if(typeof a==='object')el.opts=a;else if(a==='data'){if(arguments.length===1)return el.selected;el.selected=b;}return o},trigger(){return o},on(n,fn){el.events[n]=fn;return o},data(k,v){if(arguments.length===1)return el.store[k];el.store[k]=v;return o},removeData(k){delete el.store[k];return o},length:1,closest(){return o},parent(){return o},append(){return o},css(){return o},text(){return o},remove(){return o},val(v){if(arguments.length===0)return el.value;el.value=v;return o},addClass(){return o},removeClass(){return o}};return o};
test('actual select2 callback marks exhausted disabled and cancels selecting event',()=>{let l=row(null,null), el=fakeElement(),ctx=context([row(x,10),l]);const obj={$el:el,value:null,mandiContext:ctx,mandiLine:l,mandiStock:'true',autocompleteOnChange(){},$emit(){throw Error('must not emit')}};components.select2.mounted.call(obj);let result=el.opts.ajax.results({results:[{...x},{...y}]},1);assert.equal(result.results[0].disabled,true);assert.equal(result.results[1].disabled,false);let canceled=false;el.events['select2-selecting'].call(el,{object:x,preventDefault(){canceled=true}});assert.equal(canceled,true);el.selected=x;el.events.change.call(el);assert.equal(el.selected,null)});
test('actual quantity input restores last valid quantity and blocks saving until corrected',()=>{let l=row(x,1),el=fakeElement(),ctx=context([row(x,7),l]),emitted=[];c.Mexp=function(){this.eval=Number};c.decimalSeparator='.';let obj={$el:el,value:1,nullable:'true',decimalSeparator:'.',groupSeparator:',',mandiContext:ctx,mandiLine:l,$emit(_,v){emitted.push(v)}};el.style={};components['input-decimal'].mounted.call(obj);el.value='4';el.events.input.call(el);assert.equal(el.value,'1');assert.equal(el.attrs['data-mandi-rejected'],'true');assert.equal(obj.number,1);assert.equal(emitted.length,0);el.value='3';el.events.input.call(el);assert.equal(emitted[0],3);assert.equal(el.hasAttribute('data-mandi-rejected'),false)});
function quantityFixture(mode, stock, first, qty, separator='.') {
    let i={...item('sale',stock), MandiMode:mode};
    let l=row(i,qty), lines=first==null?[l]:[row(i,first),l], el=fakeElement(), emitted=[];
    c.Mexp=function(){this.eval=Number}; c.decimalSeparator=separator;
    let obj={$el:el,value:qty,nullable:'true',decimalSeparator:separator,groupSeparator:separator==='.'?',':'.',mandiContext:c.mandiCreateContext(lines,'Item',mode,A,date),mandiLine:l,$emit(_,v){emitted.push(v);l.Qty=v;}};
    components['input-decimal'].mounted.call(obj);
    return {el,l,obj,emitted,enter(v){el.value=v;el.events.input.call(el);}};
}
for(const mode of ['owned','sales-physical']) {
    test(mode+' sale: 11 rejected visibly, 10 accepted, no silent commit',()=>{let f=quantityFixture(mode,10,null,1);f.enter('11');assert.equal(f.el.value,'1');assert.equal(f.l.Qty,1);assert.equal(f.emitted.length,0);assert.equal(f.el.attrs['data-mandi-rejected'],'true');f.enter('10');assert.equal(f.el.value,'10');assert.equal(f.l.Qty,10);assert.equal(f.el.hasAttribute('data-mandi-rejected'),false);});
    test(mode+' sale: repeated 7+4 rejected, 7+3 accepted',()=>{let f=quantityFixture(mode,10,7,1);f.enter('4');assert.equal(f.el.value,'1');assert.equal(f.emitted.length,0);f.enter('3');assert.equal(f.l.Qty,3);});
}
test('decimal quantity restores localized previous value',()=>{let f=quantityFixture('owned','2.5',null,1.5,',');f.enter('2,6');assert.equal(f.el.value,'1,5');assert.equal(f.emitted.length,0);f.enter('2,5');assert.equal(f.l.Qty,2.5);});
test('old quantity no longer valid is not shown as accepted',()=>{let f=quantityFixture('owned',10,9,2);f.enter('3');assert.equal(f.el.value,'');assert.equal(f.el.attrs['data-mandi-rejected'],'true');assert.equal(f.emitted.length,0);f.enter('1');assert.equal(f.l.Qty,1);});
test('rapid edits in same context cannot inflate line maximum',()=>{let f=quantityFixture('owned',10,null,1);f.enter('10');f.enter('11');assert.equal(f.el.value,'10');assert.equal(f.l.Qty,10);assert.deepEqual(f.emitted,[10]);assert.equal(f.el.attrs['data-mandi-rejected'],'true');});
test('quantity input uses latest root allocation even before child prop refresh',()=>{let f=quantityFixture('owned',10,1,1);f.obj.$root={mandiContext:c.mandiCreateContext([row(f.l.Item,9),f.l],'Item','owned',A,date)};f.enter('2');assert.equal(f.el.value,'1');assert.equal(f.emitted.length,0);f.enter('1');assert.equal(f.emitted[0],1);});
console.log(count+' preventive tests passed');
const samples=[];let lines=Array.from({length:1000},(_,i)=>row(item('i'+(i%100),1000),1));for(let i=0;i<40;i++){let t=performance.now();let ctx=context(lines);for(let j=0;j<10;j++)ctx.limit(lines[j].Item,lines[j]);samples.push(performance.now()-t)}samples.sort((a,b)=>a-b);console.log('Local helper benchmark (1000 lines, 100 items, 10 lookups, 40 repetitions): median '+samples[20].toFixed(2)+' ms; p95 '+samples[37].toFixed(2)+' ms. Not a server or Windows benchmark.');
