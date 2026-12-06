/* Native localization bridge. */
function mandiText(key, fallback) { return (typeof window !== 'undefined' && window.mandiNativeStrings && window.mandiNativeStrings[key]) || fallback; }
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

// Central presentation preference adapter. Only enumerated UI settings are stored.
function mandiCatalogPreferenceKey(root) {
    const scope=root?.dataset.preferenceScope;
    return /^[A-F0-9]{64}$/.test(scope||'') ? 'mandi.ui.catalog.v2.'+scope : null;
}
function mandiCatalogPreferences(root) {
    const defaults={layout:'grid',density:'comfortable',photos:true,metadata:true};
    try { const key=mandiCatalogPreferenceKey(root); if(!key)return defaults;
        const value=JSON.parse(localStorage.getItem(key)||'{}');
        return {layout:value.layout==='list'?'list':'grid',density:value.density==='compact'?'compact':'comfortable',photos:value.photos!==false,metadata:value.metadata!==false};
    } catch (_) {return defaults;}
}
function mandiCatalogSavePreferences(root, patch) {
    try { const key=mandiCatalogPreferenceKey(root);if(key)localStorage.setItem(key,JSON.stringify({...mandiCatalogPreferences(root),...patch})); } catch (_) {}
}
function mandiCatalogContent(root,photos,metadata,remember=true) {
    root.dataset.photos=String(photos);root.dataset.metadata=String(metadata);
    root.querySelectorAll('[data-content-option]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.contentOption==='photos'?photos:metadata)));
    if(remember)mandiCatalogSavePreferences(root,{photos,metadata});
}
function mandiCatalogPreset(root,preset) {
    const values=preset==='stock'?{layout:'grid',density:'compact',photos:false,metadata:true}:preset==='photo'?{layout:'grid',density:'comfortable',photos:true,metadata:false}:{layout:'grid',density:'comfortable',photos:true,metadata:true};
    mandiCatalogSetLayout(values.layout,false);mandiCatalogSetDensity(values.density,false);mandiCatalogContent(root,values.photos,values.metadata,false);
    mandiCatalogSavePreferences(root,values);
}
// Only a presentation preference; no accounting data is stored in the browser.
function mandiCatalogSetLayout(layout, remember = true) {
    if (layout !== 'grid' && layout !== 'list') return;
    var root = document.getElementById('mandi-catalog');
    var grid = root && root.querySelector('.mc-grid');
    if (!grid) return;
    grid.dataset.layout = layout;
    root.querySelectorAll('[data-layout-option]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.layoutOption === layout)));
    if (remember) mandiCatalogSavePreferences(root,{layout});
}
function mandiCatalogRestoreLayout() {
    const root=document.getElementById('mandi-catalog');if(!root)return;
    mandiCatalogSetLayout(mandiCatalogPreferences(root).layout, false);
    mandiCatalogInitPresentation();
}

// Presentation controls are page-local and do not modify inventory or its permissions.
function mandiCatalogSetDensity(density, remember = true) {
    if (density !== 'comfortable' && density !== 'compact') return;
    var root = document.getElementById('mandi-catalog');
    if (!root) return;
    root.dataset.density = density;
    root.querySelectorAll('[data-density-option]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.densityOption === density)));
    if (remember) mandiCatalogSavePreferences(root,{density});
}
// One bounded request at a time per catalog; retries only explicit transient admission responses.
function mandiCatalogLoadThumbnails(root) {
    const queue=[];let running=false;
    const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const observer=new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.isIntersecting){
            observer.unobserve(entry.target);queue.push(entry.target);
        }
        drain();
    },{rootMargin:'160px'});
    async function drain(){
        if(running)return;running=true;
        try{
            while(queue.length&&root.isConnected){
                const img=queue.shift();if(!img.isConnected)continue;
                img.dataset.mediaBusyCount='0';
                const fallback=()=>{img.dataset.mediaState='failed';img.hidden=true;const label=img.parentElement.querySelector('.mc-image-fallback');if(label)label.hidden=false;};
                try{
                    const url=new URL(img.dataset.mandiSrc,document.baseURI);
                    if(url.origin!==location.origin)throw Error('non-local thumbnail');
                    let loaded=false;
                    for(let attempt=0;attempt<5&&root.isConnected;attempt++){
                        const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)});
                        if(response.status===503||response.status===429){
                            img.dataset.mediaBusyCount=String(Number(img.dataset.mediaBusyCount||0)+1);
                            await response.body?.cancel();
                            if(attempt<4){const seconds=Number(response.headers.get('Retry-After'));await pause(Math.max(1000,Math.min(5000,Number.isFinite(seconds)&&seconds>0?seconds*1000:2000)));continue;}
                        }
                        if(!response.ok||!['image/jpeg','image/png'].includes(response.headers.get('content-type'))) {await response.body?.cancel();break;}
                        const blob=await response.blob();if(blob.size>16*1024*1024)break;
                        if(!root.isConnected)break;
                        const objectUrl=URL.createObjectURL(blob);
                        try{img.src=objectUrl;await img.decode();img.dataset.mediaState='loaded';loaded=true;}finally{URL.revokeObjectURL(objectUrl);}
                        break;
                    }
                    if(!loaded&&img.isConnected)fallback();
                }catch(_){if(img.isConnected)fallback();}
            }
        }finally{running=false;if(!root.isConnected)observer.disconnect();}
    }
    root.querySelectorAll('img[data-mandi-src]').forEach(img=>observer.observe(img));
}
function mandiCatalogInitPresentation() {
    var root = document.getElementById('mandi-catalog');
    if (!root || root.dataset.presentationReady === 'true') return;
    root.dataset.presentationReady = 'true';
    root.addEventListener('click',event=>{const card=event.target.closest('[data-mandi-card]');if(!card||event.target.closest('a,button,input,select,textarea'))return;const trigger=card.querySelector('.mc-detail-trigger');if(trigger)mandiCatalogOpenDetails(trigger);});
    root.querySelectorAll('.mc-name,.mc-meta bdi').forEach(el=>{el.title=el.textContent.trim();});
    mandiCatalogLoadThumbnails(root);
    var count = root.querySelector('#mandi-card-count');
    if (count) { count.setAttribute('role','status'); count.setAttribute('aria-live','polite'); count.setAttribute('aria-atomic','true'); }
    var search = root.querySelector('#mandi-card-search');
    if (search) search.addEventListener('keydown', event => {
        if (event.key === 'Escape' && search.value) { event.preventDefault(); search.value = ''; mandiCatalogFilter(); }
    });
    var layout = root.querySelector('.mc-layout');
    if (layout) {
        var group = document.createElement('div'); group.className='mc-density'; group.setAttribute('role','group'); group.setAttribute('aria-label',mandiText("MandiDensity","Density"));
        var label = document.createElement('span'); label.className='mc-density-label'; label.textContent=mandiText("MandiDensity","Density"); group.append(label);
        ([['comfortable',mandiText("MandiComfortable","Comfortable")],['compact',mandiText("MandiCompact","Compact")]]).forEach(([value,title]) => {
            var button = document.createElement('button'); button.type='button'; button.className='mc-link'; button.dataset.densityOption=value; button.textContent=title;
            button.addEventListener('click',() => mandiCatalogSetDensity(value)); group.append(button);
        });
        layout.append(group);
    }
    const preferences=mandiCatalogPreferences(root);
    if(layout){
        const studio=document.createElement('div');studio.className='mc-display-studio';studio.setAttribute('role','group');studio.setAttribute('aria-label',mandiText("MandiCatalogPreset","Display presets"));
        const make=(title,callback)=>{const b=document.createElement('button');b.type='button';b.className='mc-link';b.textContent=title;b.addEventListener('click',callback);studio.append(b);return b;};
        make(mandiText("MandiCatalogStockFocus","Stock focus"),()=>mandiCatalogPreset(root,'stock')).dataset.preset='stock';
        make(mandiText("MandiCatalogPhotoFocus","Photo focus"),()=>mandiCatalogPreset(root,'photo')).dataset.preset='photo';
        make(mandiText("MandiCatalogResetView","Reset view"),()=>mandiCatalogPreset(root,'default')).dataset.preset='default';
        make(mandiText("MandiCatalogShowPhoto","Show photos"),()=>mandiCatalogContent(root,root.dataset.photos!=='true',root.dataset.metadata==='true')).dataset.contentOption='photos';
        make(mandiText("MandiCatalogShowMetadata","Show metadata"),()=>mandiCatalogContent(root,root.dataset.photos==='true',root.dataset.metadata!=='true')).dataset.contentOption='metadata';
        layout.append(studio);
    }
    mandiCatalogSetDensity(preferences.density,false);
    mandiCatalogContent(root,preferences.photos,preferences.metadata,false);
}

/* INV-01E — preview already-authorized native card content, no extra data API. */
function mandiCatalogOpenDetails(button) {
    const root=button.closest('#mandi-catalog'), card=button.closest('[data-mandi-card]');
    if(!root||!card||typeof HTMLDialogElement==='undefined')return;
    let panel=root.querySelector('.mc-detail-panel');
    if(!panel){
        panel=document.createElement('dialog');panel.className='mc-detail-panel';
        const head=document.createElement('div');head.className='mc-detail-head';
        const title=document.createElement('strong');title.textContent=mandiText("MandiItemDetails","Item details");
        const close=document.createElement('button');close.type='button';close.className='mc-link';close.textContent=mandiText("MandiClose","Close");close.addEventListener('click',()=>panel.close());
        title.id='mandi-catalog-detail-title';panel.setAttribute('aria-labelledby',title.id);
        head.append(title,close);const content=document.createElement('div');content.className='mc-detail-content';
        panel.append(head,content);root.append(panel);
    }
    const content=panel.querySelector('.mc-detail-content');content.replaceChildren();
    // Do not copy hidden financial values into new unprotected elements.
    // Clone native markup including observer classes and authorized links.
    const body=card.querySelector('.mc-body').cloneNode(true);
    body.querySelectorAll('.mc-detail-trigger').forEach(e=>e.remove());
    // No duplicate network image request; show existing native item link for gallery.
    content.append(body);
    if(!panel.open){
        panel.addEventListener('close',()=>{if(button.isConnected)button.focus();},{once:true});
        panel.showModal();
        panel.querySelector('.mc-detail-head button')?.focus();
    }
}
