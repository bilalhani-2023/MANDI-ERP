# Real server-mode authorization using native Basic authentication and persisted restricted users.
import base64,json,os,shutil,subprocess,time,urllib.request
from pathlib import Path
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
out=root/'inv01-evidence';out.mkdir(exist_ok=True)
data=Path(os.environ['RUNNER_TEMP'])/'inv01-restricted-server'
shutil.copytree(os.environ['INV01_FIXTURE'],data)
base='http://127.0.0.1:15988'
password='inv01-ci-only-password'
def auth(user):return {'Authorization':'Basic '+base64.b64encode((user+':'+password).encode()).decode()}
log=(out/'restricted-server.log').open('wb')
proc=subprocess.Popen([str(root/'candidate/ManagerServer.exe'),'--path='+str(data),'--urls='+base],stdout=log,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL)
evidence=[]
try:
    for _ in range(100):
        if proc.poll() is not None:raise RuntimeError('Server exited')
        try:
            with urllib.request.urlopen(urllib.request.Request(base,headers=auth('inv-admin')),timeout=2) as r:
                if r.status==200:break
        except OSError:pass
        time.sleep(.5)
    else:raise RuntimeError('Server timeout')
    with sync_playwright() as p:
        browser=p.chromium.launch()
        admin=browser.new_context(extra_http_headers=auth('inv-admin'))
        admin.add_cookies([{'name':'language','value':'en','url':base}])
        page=admin.new_page()
        urls={}
        for total in [50,404]:
            page.goto(base)
            page.get_by_role('link',name='INV01-'+str(total),exact=True).click()
            tab=page.locator('#tabInventoryItems');tab.wait_for(timeout=60000)
            table=urljoin(base,tab.get_attribute('href'))
            visual=table+('&' if '?' in table else '?')+'MandiCards=1'
            page.goto(visual)
            page.locator('#mandi-catalog').wait_for()
            photo=urljoin(base,page.locator('[data-mandi-card] img').first.get_attribute('src'))
            category=urljoin(base,page.locator('[data-mandi-category-management]').get_attribute('href'))
            fields=urljoin(base,page.locator('[data-mandi-category-fields]').get_attribute('href'))
            assert page.locator('.mc-actions a').count()>0
            assert admin.request.get(photo).ok
            original=photo.replace('&MandiThumbnail=1','')
            assert original!=photo and admin.request.get(original).ok
            urls[total]=dict(table=table,visual=visual,photo=photo,original=original,category=category,fields=fields)
        reader=browser.new_context(extra_http_headers=auth('inv-reader'))
        reader.add_cookies([{'name':'language','value':'en','url':base}])
        rp=reader.new_page();rp.goto(urls[50]['visual'])
        assert rp.locator('[data-mandi-card]').count()==50
        assert rp.locator('.mc-actions a').filter(has_text='Edit').count()==0
        assert rp.locator('[data-mandi-category-management], [data-mandi-category-fields]').count()==0
        assert reader.request.get(urls[50]['photo']).ok
        assert reader.request.get(urls[50]['original']).ok
        denied=browser.new_context(extra_http_headers=auth('inv-denied'))
        for role,ctx,targets in [('denied',denied,[50,404]),('reader',reader,[404])]:
            for total in targets:
                for name in ['table','visual','photo','original']:
                    response=ctx.request.get(urls[total][name])
                    if name in ('photo','original'):
                        assert response.status in (401,403,404),(role,total,name,response.status)
                        assert not response.headers.get('content-type','').startswith('image/')
                    else:
                        body=response.text()
                        assert response.status in (401,403,404) or 'not authorised' in body.lower() or 'not authorized' in body.lower(),(role,total,name,response.status)
                        assert 'SKU-00000' not in body and 'data-mandi-card data-search' not in body
                    evidence.append(dict(role=role,business=total,endpoint=name,status=response.status))
        for name in ['category','fields']:
            response=reader.request.get(urls[50][name])
            assert response.status in (401,403,404) or 'not authorised' in response.text().lower() or 'not authorized' in response.text().lower()
            evidence.append(dict(role='reader',business=50,endpoint=name,status=response.status))
        denied.close();reader.close();admin.close();browser.close()
    (out/'restricted-server-results.json').write_text(json.dumps(evidence,indent=2),encoding='utf-8')
    print('PASS restricted-user native server mode: inventory visibility, image authorization, business isolation, category links, view-only edit visibility. No mutating POST or batch permission claim.')
finally:
    proc.terminate()
    try:proc.wait(timeout=20)
    except subprocess.TimeoutExpired:proc.kill();proc.wait()
    log.close()
