# Browser fixture: real Chromium rendering of the existing catalog assets, not a server test.
import json, html, statistics, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
assets='Source/ManagerServer/wwwroot/resources/custom/'
out=root/'inv01-evidence';out.mkdir(exist_ok=True)
base='afae364e53aaf1a5f3121f0afc603cbc1af24b71'
def old(name):return subprocess.check_output(['git','show',base+':'+assets+name],cwd=root).decode('utf-8-sig')
def new(name):return (root/assets/name).read_text(encoding='utf-8-sig')
def markup(total,skip,rtl):
    count=min(50,max(0,total-skip)); cards=[]
    for i in range(skip,skip+count):
        name=['أَرُزّ ١٢','Rice 12','زيت نباتي طويل الاسم '*8,'Oil 20'][i%4]
        cat=['الأرز','Oil'][i%2]; stock=[5,0,-2,12][i%4];status='sellable' if stock>0 else 'out';status+=' negative' if stock<0 else '';status+=' missing' if i%3==0 else ''
        e=html.escape
        cards.append(f'<article class="mc-card" data-mandi-card data-search="{e(name)} SKU-{i}" data-category="{cat}" data-status="{status}"><div class="mc-photo mc-placeholder"><small>—</small></div><div class="mc-body"><strong class="mc-name" dir="auto">{e(name)}</strong><div class="mc-meta"><bdi>SKU-{i}</bdi><bdi>kg</bdi><bdi>{cat}</bdi></div><span class="mc-state mc-ok">{status}</span><div class="mc-available"><small>Available</small><b>{stock}</b></div><div class="mc-stock"><a href="#physical">Physical</a><b>{stock}</b></div><div class="mc-stock"><a href="#owned">Owned</a><b>{stock+2}</b></div><div class="mc-actions"><a href="#view">View</a></div></div></article>')
    buttons=lambda attr,vals,fn: ''.join(f'<button data-{attr}="{v}" aria-pressed="{str(v=="").lower()}" onclick="{fn}(this)">{v or "All"}</button>' for v in vals)
    return f'<section id="mandi-catalog" dir="{"rtl" if rtl else "ltr"}" data-total="{total}"><div class="mc-heading"><h2>أصناف المخزون / Inventory</h2></div><div class="mc-layout"><button data-layout-option="grid" onclick="mandiCatalogSetLayout(this.dataset.layoutOption)">Cards</button><button data-layout-option="list" onclick="mandiCatalogSetLayout(this.dataset.layoutOption)">List</button></div><div class="mc-counters">{buttons("status-filter",["","sellable","out","negative","missing"],"mandiCatalogStatus")}</div><div class="mc-tools"><input id="mandi-card-search" oninput="mandiCatalogFilter()"><button onclick="mandiCatalogReset()">Reset</button></div><div class="mc-categories">{buttons("category-filter",["","الأرز","Oil"],"mandiCatalogCategory")}</div><div class="mc-count"><b id="mandi-card-count">{count}</b> / {total}</div><div class="mc-grid" data-layout="grid">{"".join(cards)}</div><p id="mandi-card-empty" {"hidden" if count else ""}>No matches</p></section>'
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch()
    for total in [0,50,404,1000,10000]:
      for skip in sorted({0,max(0,((total-1)//50)*50)}):
       for rtl in [True,False]:
        for version,load in [('before',old),('after',new)]:
          page=browser.new_page(viewport={'width':1440,'height':900})
          page.route('**/*',lambda route:route.abort())
          page.set_content('<meta charset="utf-8"><style>'+load('mandi-catalog-v068.css')+'</style>'+markup(total,skip,rtl)+'<script>'+load('mandi-catalog-v068.js')+';mandiCatalogRestoreLayout();</script>')
          count=min(50,max(0,total-skip))
          assert page.locator('[data-mandi-card]').count()==count
          assert int(page.locator('#mandi-card-count').inner_text())==count
          page.locator('#mandi-card-search').fill('ارز 12')
          assert page.locator('[data-mandi-card]:visible').count()==sum(i%4==0 for i in range(skip,skip+count))
          page.locator('#mandi-card-search').fill('SKU-'+str(skip))
          assert page.locator('[data-mandi-card]:visible').count()>=int(count>0)
          page.locator('#mandi-card-search').fill('')
          page.locator('[data-category-filter="Oil"]').click()
          assert page.locator('[data-mandi-card]:visible').count()==sum(i%2==1 for i in range(skip,skip+count))
          page.evaluate('mandiCatalogReset()')
          page.locator('[data-layout-option="list"]').click()
          assert page.locator('.mc-grid').get_attribute('data-layout')=='list'
          assert page.locator('[data-mandi-card]:visible').count()==count
          page.locator('[data-layout-option="grid"]').click()
          for width in [360,1024,1440]:
            page.set_viewport_size({'width':width,'height':900})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(total,skip,rtl,version,width)
          times=page.evaluate("""()=>{const a=[];for(let i=0;i<100;i++){document.querySelector('#mandi-card-search').value=i%2?'ارز':'';const t=performance.now();mandiCatalogFilter();a.push(performance.now()-t);}return a}""")
          page.evaluate('mandiCatalogReset()')
          if total==404 and skip==0 and rtl:
            page.screenshot(path=str(out/(version+'-cards.png')))
            page.locator('[data-layout-option="list"]').click();page.screenshot(path=str(out/(version+'-list.png')))
          results.append(dict(version=version,total=total,skip=skip,rtl=rtl,rendered=count,medianMs=statistics.median(times),p95Ms=sorted(times)[94]))
          page.close()
    browser.close()
(out/'fixture-performance.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
print(json.dumps(results));print('PASS equivalent browser fixtures; 50-card page slicing simulated, not actual server pagination or permission evidence.')
