from pathlib import Path
from playwright.sync_api import sync_playwright
import os
r=Path(__file__).resolve().parents[1]/'ManagerServer/wwwroot/resources'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=b.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<div id="app"><mandi-packaging-line :line="line"></mandi-packaging-line></div>')
    for f in ['vue/vue.js','decimal/decimal.js','select2vue/select2vue.js']: page.add_script_tag(path=str(r/f))
    page.evaluate('''window.app=new Vue({el:'#app',data:{line:{Item:{Key:'rice',UnitName:'kg',MandiPackagingUnits:[{MandiUnitName:'bag',MandiFactor:25}]},Qty:1,MandiPackageName:null,MandiPackageFactor:null,MandiPackageQuantity:null,MandiPackageBaseUnit:null,MandiPackageItemKey:null}}})''')
    page.get_by_role('button',name='وحدة التعبئة').click(); page.locator('select').select_option('0'); page.get_by_label('كمية التعبئة').fill('4'); page.get_by_role('button',name='تطبيق',exact=True).click()
    assert page.evaluate('app.line.Qty')==100 and page.evaluate('app.line.MandiPackageFactor')==25; print('PASS real Vue component: 4 x 25 = 100')
    page.evaluate('app.line.Qty=99'); page.wait_for_timeout(100); assert page.locator('[data-mandi-rejected=true]').count()==1; print('PASS stale snapshot flagged')
    page.get_by_role('button',name='إزالة التحويل').click(); assert page.evaluate('app.line.MandiPackageName') is None and page.evaluate('app.line.Qty')==99; print('PASS explicit clear retains base quantity')
    assert not errors,errors; b.close()
