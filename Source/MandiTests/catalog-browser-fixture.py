# Optional developer test: requires Python Playwright and Chromium; no Manager server.
from pathlib import Path
from playwright.sync_api import sync_playwright
from time import perf_counter
root=Path(__file__).resolve().parents[1]/'ManagerServer/wwwroot/resources/custom'
css=(root/'mandi-catalog-v068.css').read_text(); js=(root/'mandi-catalog-v068.js').read_text()
buttons=''.join(f'<button data-status-filter="{s}" aria-pressed="{str(not s).lower()}" onclick="mandiCatalogStatus(this)">{s}</button>' for s in ['', 'sellable','out','low','missing','inactive'])
cats=''.join(f'<button data-category-filter="{s}" aria-pressed="{str(not s).lower()}" onclick="mandiCatalogCategory(this)">{s}</button>' for s in ['', 'الأرز','أخرى'])
items=[('أَرُزّ ١٢','الأرز','sellable low','5'),('زيت 20','أخرى','out missing','-2'),('أرز ٣٤','الأرز','inactive','8')]
cards=''.join(f'<article class="mc-card" data-mandi-card data-search="{n}" data-category="{c}" data-status="{s}"><div class="mc-photo mc-placeholder">{n}</div><div class="mc-body"><b>{n}</b><div class="mc-available"><b>{q}</b></div></div></article>' for n,c,s,q in items)
html=f'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>{css}</style><section id="mandi-catalog" dir="rtl"><div class="mc-layout"><button data-layout-option="grid" aria-pressed="true" onclick="mandiCatalogSetLayout(this.dataset.layoutOption)">شبكة</button><button data-layout-option="list" aria-pressed="false" onclick="mandiCatalogSetLayout(this.dataset.layoutOption)">قائمة</button></div><div class="mc-counters">{buttons}</div><div class="mc-tools"><input id="mandi-card-search" oninput="mandiCatalogFilter()"><button onclick="mandiCatalogReset()">إعادة ضبط</button></div><div class="mc-categories">{cats}</div><b id="mandi-card-count">3</b><div class="mc-grid" data-layout="grid">{cards}</div><p id="mandi-card-empty" hidden>empty</p></section><script>{js} mandiCatalogRestoreLayout();</script>'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1200,'height':850});page.set_content(html)
    count=lambda n: (page.locator('#mandi-card-count').inner_text()==str(n) and page.locator('[data-mandi-card]:visible').count()==n)
    assert count(3);print('PASS initial 3 cards')
    page.locator('#mandi-card-search').fill('ارز 12');assert count(1);print('PASS Arabic normalization and digits')
    page.locator('#mandi-card-search').fill('');page.locator('[data-status-filter="sellable"]').click();assert count(1);print('PASS inactive excluded from sellable fixture')
    page.locator('[data-status-filter="out"]').click();assert count(1);assert page.locator('[data-mandi-card]:visible').inner_text().find('-2')>=0;print('PASS negative availability displayed')
    page.locator('[data-category-filter="الأرز"]').click();assert count(0) and page.locator('#mandi-card-empty').is_visible();print('PASS combined filter and empty state')
    page.get_by_text('إعادة ضبط').click();assert count(3);print('PASS reset')
    page.set_viewport_size({'width':390,'height':850});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');print('PASS narrow viewport no horizontal overflow')
    page.set_viewport_size({'width':1200,'height':850});assert page.locator('.mc-grid').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length')>=2;print('PASS desktop grid')
    page.locator('[data-layout-option="list"]').click();assert page.locator('.mc-grid').get_attribute('data-layout')=='list' and page.locator('.mc-grid').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==1;print('PASS vertical list layout')
    assert page.locator('[data-mandi-card]').count()==3;print('PASS layout reuses existing cards')
    page.locator('#mandi-card-search').fill('ارز 12');assert count(1);page.locator('[data-layout-option="grid"]').click();assert count(1);print('PASS filter remains active after layout change')
    page.evaluate('''()=>{const data=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)||null}});mandiCatalogSetLayout('list');mandiCatalogSetLayout('grid',false);mandiCatalogRestoreLayout()}''');assert page.locator('.mc-grid').get_attribute('data-layout')=='list' and page.locator('[data-layout-option="list"]').get_attribute('aria-pressed')=='true';print('PASS saved layout restore (storage stub; origin navigation blocked in sandbox)')
    page.set_viewport_size({'width':360,'height':850});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');print('PASS list on narrow viewport')
    page.locator('[data-layout-option="grid"]').click();page.set_viewport_size({'width':1200,'height':850});assert page.locator('.mc-grid').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length')>=2;print('PASS grid restored')
    # Frontend 2050: presentation only; same native cards and stock data.
    page.get_by_text("إعادة ضبط").click();assert count(3)
    page.locator('[data-density-option="compact"]').click()
    assert page.locator('#mandi-catalog').get_attribute('data-density')=='compact'
    assert page.locator('[data-density-option="compact"]').get_attribute('aria-pressed')=='true'
    assert count(3);print('PASS compact density preserves cards and count')
    page.locator('[data-density-option="comfortable"]').click()
    assert page.locator('#mandi-catalog').get_attribute('data-density')=='comfortable';print('PASS comfortable density')
    page.locator('#mandi-card-search').fill('ارز 12');assert count(1)
    page.locator('#mandi-card-search').press('Escape');assert count(3);print('PASS Escape clears search')
    assert page.locator('#mandi-card-count').get_attribute('aria-live')=='polite';print('PASS accessible live count')
    page.evaluate('mandiCatalogRestoreLayout();mandiCatalogRestoreLayout();')
    assert page.locator('.mc-density').count()==1;print('PASS idempotent presentation initialization')
    page.locator('[data-mandi-card]').first.evaluate("e=>e.dataset.search='اختبار 55'")
    page.locator('#mandi-card-search').fill('اختبار 55');assert count(1)
    page.locator('#mandi-card-search').fill('ارز 12');assert count(0);print('PASS search cache invalidated after data change')
    page.locator('[data-mandi-card]').first.evaluate("e=>e.dataset.search='أَرُزّ ١٢'")
    page.get_by_text('إعادة ضبط').click();assert count(3)
    page.evaluate("localStorage.setItem('mandi-catalog-density','compact'); delete document.getElementById('mandi-catalog').dataset.presentationReady; document.querySelector('.mc-density').remove(); mandiCatalogInitPresentation();")
    assert page.locator('#mandi-catalog').get_attribute('data-density')=='compact';print('PASS density restore (storage stub)')
    for width,height in [(1920,1080),(1440,900),(1366,768),(1024,768),(768,1024),(390,844),(360,800)]:
        page.set_viewport_size({'width':width,'height':height})
        for layout in ('grid','list'):
            page.locator(f'[data-layout-option="{layout}"]').click()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(width,layout)
            assert count(3)
    print('PASS compact grid and list: seven viewport sizes')
    page.locator('[data-density-option="comfortable"]').click()
    page.locator('[data-layout-option="grid"]').click()
    page.set_viewport_size({'width':1200,'height':850})
    # Measure filter on actual DOM fixture; not server or full-app performance.
    ms=page.evaluate('''()=>{const grid=document.querySelector('.mc-grid'), first=grid.firstElementChild;for(let i=3;i<50;i++)grid.append(first.cloneNode(true));let times=[];for(let i=0;i<40;i++){document.querySelector('#mandi-card-search').value=i%2?'ارز':'';let t=performance.now();mandiCatalogFilter();times.push(performance.now()-t);}return times.sort((a,b)=>a-b)}''')
    print(f'Fixture filter 50 cards, 40 repetitions: median {ms[20]:.2f} ms; p95 {ms[37]:.2f} ms (JS DOM update only).')
    browser.close()
