# Actual HTTP/browser comparison against two separately published executables.
import hashlib,json,os,shutil,statistics,subprocess,time,urllib.request,base64
import psutil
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
                    # Common functional readiness on both builds, independent of private marker.
                    page.wait_for_function("""() => typeof mandiCatalogFilter==='function' && typeof mandiCatalogSetLayout==='function' && !!document.querySelector('#mandi-card-search') && !!document.querySelector('#mandi-card-count') && !!document.querySelector('.mc-grid[data-layout]')""")
                    if version=='after':page.wait_for_function("document.getElementById('mandi-catalog').dataset.presentationReady==='true'")
                    elapsed=(time.perf_counter()-start)*1000
                    if rep:times.append(elapsed)
                expected=min(50,total)
                assert page.locator('[data-mandi-card]').count()==expected,(version,total,lang)
                assert int(page.locator('#mandi-card-count').inner_text())==expected
                if version=='after':assert page.locator('#mandi-catalog').get_attribute('dir')==('rtl' if lang=='ar' else 'ltr')
                image_bytes=None
                image_cpu_ms=None
                image_rss_delta=None
                image_request_ms=None
                if total:
                    page.locator('#mandi-card-search').fill('SKU-00000')
                    assert page.locator('[data-mandi-card]:visible').count()==1
                    page.locator('#mandi-card-search').fill('')
                    card=page.locator('[data-mandi-card]').filter(has_text='SKU-00000')
                    assert card.locator('.mc-available b').inner_text().strip()=='10'
                    assert card.locator('.mc-stock b').all_inner_texts()==['10','10']
                    photo=urljoin(base,card.locator('img').get_attribute('src'))
                    response=ctx.request.get(photo)
                    assert response.ok and response.headers['content-type'].startswith('image/')
                    image_bytes=len(response.body())
                    assert image_bytes>0
                    if version=='after':
                        original=ctx.request.get(photo.replace('&MandiThumbnail=1',''))
                        assert original.ok and image_bytes<len(original.body()),(image_bytes,len(original.body()))
                    else:assert 'MandiThumbnail' not in photo
                    # Repeat identical image requests sequentially; dispose responses to bound client memory.
                    process=psutil.Process(proc.pid)
                    cpu0=process.cpu_times();rss0=process.memory_info().rss
                    samples=[]
                    for _ in range(20):
                        started=time.perf_counter()
                        r=ctx.request.get(photo)
                        assert r.ok and len(r.body())==image_bytes
                        r.dispose()
                        samples.append((time.perf_counter()-started)*1000)
                    cpu1=process.cpu_times()
                    image_cpu_ms=((cpu1.user+cpu1.system)-(cpu0.user+cpu0.system))*1000
                    image_rss_delta=process.memory_info().rss-rss0
                    image_request_ms=statistics.median(samples)
                    page.locator('[data-category-filter="Oil"]').click()
                    assert page.locator('[data-mandi-card]:visible').count()==expected//2
                    page.evaluate('mandiCatalogReset()')
                filter_times=page.evaluate("""()=>{const a=[];for(let i=0;i<100;i++){document.querySelector('#mandi-card-search').value=i%2?'ارز':'';const t=performance.now();mandiCatalogFilter();a.push(performance.now()-t);}mandiCatalogReset();return a}""")
                backend_rss=psutil.Process(proc.pid).memory_info().rss
                page.locator('[data-layout-option="list"]').click()
                assert page.locator('[data-mandi-card]:visible').count()==expected
                if total==404:
                    page.screenshot(path=str(out/(version+'-'+lang+'-real-list.png')))
                    page.locator('[data-layout-option="grid"]').click()
                    page.screenshot(path=str(out/(version+'-'+lang+'-real-cards.png')))
                if total>50:
                    page.goto(visual,wait_until='domcontentloaded')
                    def codes():
                        page.locator('#mandi-catalog').wait_for()
                        return page.locator('[data-mandi-card]').evaluate_all("(cards)=>cards.map(c=>c.dataset.search)")
                    def nav(icon):
                        # Match native icon markup and Font Awesome SVG replacement.
                        link=page.locator(f'a:has(.fa-{icon}), a:has([data-icon="{icon}"])').first
                        try:
                            link.wait_for(timeout=10000)
                            assert 'disabled' not in (link.get_attribute('class') or '')
                            page.goto(urljoin(base,link.get_attribute('href')),wait_until='domcontentloaded')
                            return codes()
                        except Exception:
                            (out/f'{version}-{total}-{lang}-pagination-failure.html').write_text(page.content(),encoding='utf-8')
                            page.screenshot(path=str(out/f'{version}-{total}-{lang}-pagination-failure.png'))
                            raise
                    first=codes()
                    second=nav('forward')
                    assert len(second)==min(50,total-50) and not set(first).intersection(second)
                    assert nav('backward')==first
                    last=nav('step-forward')
                    assert len(last)==(total%50 or 50) and not set(first).intersection(last)
                    assert nav('step-backward')==first
                    assert page.locator('.mc-grid').get_attribute('data-layout') in ('grid','list')
                page.goto(table,wait_until='domcontentloaded')
                assert page.locator('#mandi-catalog').count()==0
                export=page.locator('#export-textarea')
                assert export.count()==1
                exported=export.input_value()
                # ItemCode is an optional native column (GetItemCode has no [Default]).
                # The default ItemName column is mandatory; codes were already checked in the catalog.
                if total:
                    assert 'أَرُزّ ١٢' in page.locator('body').inner_text(),(version,total,lang,'native item name missing')
                    assert 'أَرُزّ ١٢' in exported,(version,total,lang,'native export item name missing')
                    assert 'Rice 12' in exported,(version,total,lang,'native export second item missing')
                # Export TSV must match across equivalent native views, not just button presence.
                (out/(version+'-'+lang+'-'+str(total)+'-native-export.tsv')).write_text(exported,encoding='utf-8')
                if version=='after':assert exported==(out/('before-'+lang+'-'+str(total)+'-native-export.tsv')).read_text(encoding='utf-8')
                if total==404:
                    page.screenshot(path=str(out/(version+'-'+lang+'-real-accounting-table.png')))
                    if lang=='en':
                        # Real native printing: PDF via Chromium print rendering, with catalog absent.
                        page.emulate_media(media='print')
                        assert page.locator('table.card-table').count()>0
                        pdf=page.pdf(path=str(out/(version+'-native-table-print.pdf')))
                        assert pdf.startswith(b'%PDF') and len(pdf)>1000
                        page.emulate_media(media='screen')
                        # Native batch-view navigation without mutating business records.
                        batch=page.get_by_text('Batch Operations',exact=True)
                        batch.click()
                        batch_view=page.get_by_role('link',name='Batch View',exact=True)
                        batch_view.click()
                        assert page.locator('#mandi-catalog').count()==0
                        assert page.get_by_text('Batch View',exact=True).count()>0
                        page.goto(table)
                        # Category management must remain reachable from actual catalog.
                        page.goto(visual)
                        category=page.locator('a.mc-settings').filter(has_text='Manage inventory categories' if version=='after' else 'إدارة تصنيفات المخزون')
                        assert category.count()==1
                        category.click()
                        assert page.locator('#mandi-catalog').count()==0
                        assert 'Oil' in page.locator('body').inner_text()
                        page.goto(table)
                results.append(dict(version=version,total=total,lang=lang,medianNavigationMs=statistics.median(times),samplesMs=times,filterMedianMs=statistics.median(filter_times),filterP95Ms=sorted(filter_times)[94],backendRssBytes=backend_rss,primaryImagePayloadBytes=image_bytes,image20RequestsCpuMs=image_cpu_ms,image20RequestsRssDeltaBytes=image_rss_delta,imageRequestMedianMs=image_request_ms))
                (out/'real-server-performance.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
                ctx.close()
        except Exception:
            if 'page' in locals() and not page.is_closed():
                (out/f'{version}-{total}-{lang}-acceptance-failure.html').write_text(page.content(),encoding='utf-8')
                page.screenshot(path=str(out/f'{version}-{total}-{lang}-acceptance-failure.png'))
            raise
        finally:
            proc.terminate()
            try:proc.wait(timeout=20)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
            log.close()
        assert logical_files(data)==initial,'Business file bytes changed during read-only browsing'
    browser.close()
print(json.dumps(results))
print('PASS real server browser comparison; synthetic business files byte-identical, native TSV compared. Restricted-user HTTP suite is separate; printing and batch mutation acceptance still pending.')
