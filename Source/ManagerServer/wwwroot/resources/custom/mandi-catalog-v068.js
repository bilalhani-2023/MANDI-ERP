/* Page-local visual catalog only. Native Manager remains authoritative. */
function mandiCatalogNormalize(value) {
    return String(value || '').normalize('NFKC').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/\s+/g,' ').trim();
}
// Cache normalized search text, not balances. Invalidate on source text changes.
var mandiCatalogSearchCache = new WeakMap();
function mandiCatalogFilter() {
    var root=document.getElementById('mandi-catalog'); if(!root)return;
    var search=mandiCatalogNormalize(root.querySelector('#mandi-card-search').value), words=search.split(' ').filter(Boolean);
    var category=root.querySelector('[data-category-filter][aria-pressed="true"]')?.dataset.categoryFilter || '';
    var status=root.querySelector('[data-status-filter][aria-pressed="true"]')?.dataset.statusFilter || '';
    var count=0;
    root.querySelectorAll('[data-mandi-card]').forEach(function(card){
        var source = card.dataset.search || "";
        var cached = mandiCatalogSearchCache.get(card);
        if (!cached || cached.source !== source) {
            cached = {source:source, normalized:mandiCatalogNormalize(source)};
            mandiCatalogSearchCache.set(card,cached);
        }
        var normalized=cached.normalized;
        var show=words.every(w=>normalized.includes(w))&&(!category||card.dataset.category===category)&&(!status||card.dataset.status.split(' ').includes(status));
        if (card.hidden === show) card.hidden=!show; if(show)count++;
    });
    var output = root.querySelector('#mandi-card-count');
    if (output.textContent !== String(count)) output.textContent=String(count);
    root.querySelector('#mandi-card-empty').hidden=count!==0;
}
function mandiCatalogSelect(button,attribute) {
    var root=button.closest('#mandi-catalog'); if(!root)return;
    root.querySelectorAll('['+attribute+']').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    mandiCatalogFilter();
}
function mandiCatalogStatus(button){mandiCatalogSelect(button,'data-status-filter');}
function mandiCatalogCategory(button){mandiCatalogSelect(button,'data-category-filter');}
function mandiCatalogReset(){
    var root=document.getElementById('mandi-catalog'); if(!root)return;
    root.querySelector('#mandi-card-search').value='';
    root.querySelectorAll('[data-status-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.statusFilter==='')));
    root.querySelectorAll('[data-category-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.categoryFilter==='')));
    mandiCatalogFilter();
}

// Only a presentation preference; no accounting data is stored in the browser.
function mandiCatalogSetLayout(layout, remember = true) {
    if (layout !== 'grid' && layout !== 'list') return;
    var root = document.getElementById('mandi-catalog');
    var grid = root && root.querySelector('.mc-grid');
    if (!grid) return;
    grid.dataset.layout = layout;
    root.querySelectorAll('[data-layout-option]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.layoutOption === layout)));
    if (remember) { try { localStorage.setItem('mandi-catalog-layout', layout); } catch (_) {} }
}
function mandiCatalogRestoreLayout() {
    var layout = 'grid';
    try { if (localStorage.getItem('mandi-catalog-layout') === 'list') layout = 'list'; } catch (_) {}
    mandiCatalogSetLayout(layout, false);
    mandiCatalogInitPresentation();
}

// Presentation controls are page-local and do not modify inventory or its permissions.
function mandiCatalogSetDensity(density, remember = true) {
    if (density !== 'comfortable' && density !== 'compact') return;
    var root = document.getElementById('mandi-catalog');
    if (!root) return;
    root.dataset.density = density;
    root.querySelectorAll('[data-density-option]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.densityOption === density)));
    if (remember) { try { localStorage.setItem('mandi-catalog-density', density); } catch (_) {} }
}
function mandiCatalogInitPresentation() {
    var root = document.getElementById('mandi-catalog');
    if (!root || root.dataset.presentationReady === 'true') return;
    root.dataset.presentationReady = 'true';
    root.querySelectorAll('.mc-photo img').forEach(img=>{
        const fallback=()=>{img.hidden=true;const label=img.parentElement.querySelector('.mc-image-fallback');if(label)label.hidden=false;};
        img.addEventListener('error',fallback,{once:true});
        if(img.complete&&!img.naturalWidth)fallback();
    });
    var count = root.querySelector('#mandi-card-count');
    if (count) { count.setAttribute('role','status'); count.setAttribute('aria-live','polite'); count.setAttribute('aria-atomic','true'); }
    var search = root.querySelector('#mandi-card-search');
    if (search) search.addEventListener('keydown', event => {
        if (event.key === 'Escape' && search.value) { event.preventDefault(); search.value = ''; mandiCatalogFilter(); }
    });
    var layout = root.querySelector('.mc-layout');
    if (layout) {
        var group = document.createElement('div'); group.className='mc-density'; group.setAttribute('role','group'); group.setAttribute('aria-label',root.dir==='rtl'?'كثافة العرض':'Density');
        var label = document.createElement('span'); label.className='mc-density-label'; label.textContent=root.dir==='rtl'?'كثافة العرض':'Density'; group.append(label);
        (root.dir==='rtl'?[['comfortable','مريح'],['compact','مضغوط']]:[['comfortable','Comfortable'],['compact','Compact']]).forEach(([value,title]) => {
            var button = document.createElement('button'); button.type='button'; button.className='mc-link'; button.dataset.densityOption=value; button.textContent=title;
            button.addEventListener('click',() => mandiCatalogSetDensity(value)); group.append(button);
        });
        layout.append(group);
    }
    var density='comfortable';
    try { if (localStorage.getItem('mandi-catalog-density') === 'compact') density='compact'; } catch (_) {}
    mandiCatalogSetDensity(density,false);
}
