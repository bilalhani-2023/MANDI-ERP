from pathlib import Path
from playwright.sync_api import sync_playwright
import os, json, io
from PIL import Image
r=Path(__file__).resolve().parents[1]/'ManagerServer/wwwroot/resources'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':900,'height':700});page.set_default_timeout(4000); errors=[]; page.on('pageerror',lambda e:errors.append(e.stack))
    large=io.BytesIO(); Image.new('RGB',(2400,1800),(160,110,50)).save(large,format='PNG')
    # A real oversized image plus an intentionally hostile global stylesheet.
    page.route('**/inventory-items?*',lambda route:route.fulfill(status=200,content_type='image/png',body=large.getvalue()))
    page.set_content('''<base href="http://127.0.0.1:15994/"><div id="app"><select2 v-model="line.Item" :mandi-context="ctx" :mandi-line="line" :mandi-stock="stock" mandi-stock-mode="owned" mandi-visual="true" multiple="false" autocomplete-url="/lookup" :autocomplete-on-change="noop" placeholder="اختر الصنف"></select2></div>''')
    page.add_style_tag(content='img {width:100vw!important;height:100vh!important;max-width:none!important;}')
    page.add_style_tag(path=str(r/'select2/select2.css'))
    for f in ['jquery/jquery-1-8-2-min.js','vue/vue.js','decimal/decimal.js','select2/select2.js','select2vue/select2vue.js']: page.add_script_tag(path=str(r/f))
    page.evaluate("""$.fn.select2.ajaxDefaults.transport=function(o){if(!o)return {abort(){}};let cancelled=false;setTimeout(()=>{if(cancelled)return;let args=o.data||{};let rows=[{Key:'a',UniqueName:'رز',ItemCode:'100',UnitName:'كغم',MandiImageUrl:'/inventory-items?demo&Image=12345678-1234-1234-1234-123456789abc&Timestamp=1',MandiInventory:true,MandiAvailable:'10',MandiMode:'owned',MandiDate:'2026-12-4'},{Key:'b',UniqueName:'زيت',ItemCode:'200',UnitName:'لتر',MandiInventory:true,MandiAvailable:'0',MandiMode:'owned',MandiDate:'2026-12-4',disabled:args.MandiStock==='true'}];o.success({more:false,results:rows.filter(x=>!args.Term||x.UniqueName.includes(args.Term))});},10);return {abort(){cancelled=true}}};""")
    page.evaluate('''window.app=new Vue({el:'#app',data:{line:{Item:null,Qty:1},other:{Item:{Key:'a',MandiInventory:true,MandiAvailable:'10',MandiMode:'owned',MandiDate:'2026-12-4'},Qty:7},stock:'true'},computed:{ctx(){return this.stock==='true'?mandiCreateContext([this.other,this.line],'Item','owned',null,'2026-12-4'):null}},methods:{noop(){}}})''')
    page.locator('.select2-choice').click(); page.locator('.mandi-pick-card').first.wait_for()
    assert page.locator('.mandi-pick-card').count()==2
    assert page.locator('.mandi-pick-card').filter(has_text='رز').inner_text().find('3 كغم')>=0
    assert page.locator('.select2-result-unselectable').filter(has_text='زيت').count()==1
    assert page.locator('.mandi-pick-placeholder').count()==1
    img=page.locator('.mandi-pick-card img'); page.wait_for_function("document.querySelector('.mandi-pick-card img').naturalWidth===2400"); box=img.bounding_box(); assert box and box['width']<=112.1 and box['height']<=80.1,box
    print('PASS large image constrained by explicit dimensions even with hostile global CSS')
    page.set_viewport_size({'width':360,'height':640}); page.wait_for_timeout(100)
    box=page.locator('.mandi-visual-select').bounding_box(); assert box and box['width']<=360,box
    print('PASS dropdown fits narrow viewport')
    page.set_viewport_size({'width':900,'height':700})
    print('PASS native Select2 visual grid, document-local maximum and zero-stock disabled')
    page.locator('.select2-search input').fill('زيت'); page.wait_for_function("document.querySelectorAll('.mandi-pick-card').length===1 && document.querySelector('.mandi-pick-card').innerText.includes('زيت')")
    print('PASS native search with fixture data')
    page.locator('.select2-search input').fill('رز');page.wait_for_function("document.querySelectorAll('.mandi-pick-card').length===1 && document.querySelector('.mandi-pick-card').innerText.includes('رز')")
    page.locator('.mandi-pick-card').filter(has_text='رز').click()
    assert page.evaluate('app.line.Item.Key')=='a'
    print('PASS tapping card selects actual Vue document item via native change event')
    page.evaluate("app.line.Item=null;app.stock='false'");page.wait_for_timeout(200)
    page.evaluate("$(app.$children[0].$el).select2('open')");page.locator('.mandi-pick-card').filter(has_text='زيت').wait_for()
    page.locator('.mandi-pick-card').filter(has_text='زيت').click();assert page.evaluate('app.line.Item.Key')=='b'
    print('PASS incoming document can select zero stock without a stock context')
    assert not errors,errors
    b.close()
