# Actual HTTP/browser comparison against two separately published executables.
import hashlib,json,os,shutil,statistics,subprocess,time,urllib.request
from pathlib import Path
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
out=root/'inv01-evidence';out.mkdir(exist_ok=True)
scratch=Path(os.environ['RUNNER_TEMP'])/'inv01-real-browser'
scratch.mkdir()
fixture=Path(os.environ['INV01_FIXTURE'])
def logical_files(folder):
    return sorted((p.relative_to(folder).as_posix(),hashlib.sha256(p.read_bytes()).hexdigest()) for p in folder.rglob('*.manager'))
def wait_http(url,proc):
    for _ in range(100):
        if proc.poll() is not None:raise RuntimeError('Backend exited')
        try:
            with urllib.request.urlopen(url,timeout=2) as r:
                if r.status==200:return
        except OSError:pass
        time.sleep(.5)
    raise RuntimeError('Backend timeout')
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch()
    for version,exe in [('before',Path(os.environ['INV01_BASE_EXE'])),('after',root/'candidate/ManagerServer.exe')]:
        data=scratch/version;shutil.copytree(fixture,data)
        initial=logical_files(data)
        base='http://127.0.0.1:15987'
        log=(out/(version+'-server.log')).open('wb')
        proc=subprocess.Popen([str(exe),'--path='+str(data),'--urls='+base,'--edition=desktop'],stdout=log,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL)
        try:
            wait_http(base,proc)
            for total in [0,50,404,1000,10000]:
              for lang in ['ar','en']:
                ctx=browser.new_context(viewport={'width':1440,'height':900})
                ctx.add_cookies([{'name':'language','value':lang,'url':base}])
                # Only loopback is permitted; no network assets or CDN.
                ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
                page=ctx.new_page()
                page.goto(base,wait_until='domcontentloaded')
                page.get_by_role('link',name='INV01-'+str(total),exact=True).click()
                tab=page.locator('#tabInventoryItems')
                tab.wait_for(timeout=60000)
                table=urljoin(base,tab.get_attribute('href'))
                visual=table+('&' if '?' in table else '?')+'MandiCards=1'
                times=[]
                for rep in range(4):
                    start=time.perf_counter()
                    page.goto(visual,wait_until='domcontentloaded',timeout=90000)
                    page.locator('#mandi-catalog').wait_for(timeout=60000)
                    page.wait_for_function("document.getElementById('mandi-catalog').dataset.presentationReady==='true'")
                    elapsed=(time.perf_counter()-start)*1000
                    if rep:times.append(elapsed)
                expected=min(50,total)
                assert page.locator('[data-mandi-card]').count()==expected,(version,total,lang)
                assert int(page.locator('#mandi-card-count').inner_text())==expected
                if version=='after':assert page.locator('#mandi-catalog').get_attribute('dir')==('rtl' if lang=='ar' else 'ltr')
                if total:
                    page.locator('#mandi-card-search').fill('SKU-00000')
                    assert page.locator('[data-mandi-card]:visible').count()==1
                    page.locator('#mandi-card-search').fill('')
                    card=page.locator('[data-mandi-card]').filter(has_text='SKU-00000')
                    assert card.locator('.mc-available b').inner_text().strip()=='10'
                    page.locator('[data-category-filter="Oil"]').click()
                    assert page.locator('[data-mandi-card]:visible').count()==expected//2
                    page.evaluate('mandiCatalogReset()')
                page.locator('[data-layout-option="list"]').click()
                assert page.locator('[data-mandi-card]:visible').count()==expected
                if total==404:
                    page.screenshot(path=str(out/(version+'-'+lang+'-real-list.png')))
                    page.locator('[data-layout-option="grid"]').click()
                    page.screenshot(path=str(out/(version+'-'+lang+'-real-cards.png')))
                if total>50:
                    page.goto(visual,wait_until='domcontentloaded')
                    next_link=page.locator('a:has(i.fa-step-forward)').first
                    next_url=urljoin(base,next_link.get_attribute('href'))
                    page.goto(next_url,wait_until='domcontentloaded')
                    assert page.locator('[data-mandi-card]').count()==(total%50 or 50)
                page.goto(table,wait_until='domcontentloaded')
                assert page.locator('#mandi-catalog').count()==0
                if total==404:page.screenshot(path=str(out/(version+'-'+lang+'-real-accounting-table.png')))
                results.append(dict(version=version,total=total,lang=lang,medianNavigationMs=statistics.median(times),samplesMs=times))
                (out/'real-server-performance.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
                ctx.close()
        finally:
            proc.terminate()
            try:proc.wait(timeout=20)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
            log.close()
        assert logical_files(data)==initial,'Business file bytes changed during read-only browsing'
    browser.close()
print(json.dumps(results))
print('PASS real server browser comparison; synthetic business files byte-identical. Admin desktop only; no restricted-user or report/export acceptance.')
