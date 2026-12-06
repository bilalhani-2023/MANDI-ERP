const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const root='Source/ManagerServer/';
const read=p=>fs.readFileSync(root+p,'utf8');
const ar=JSON.parse(read('Assets/Translations/ar.json')).strings;
const en=JSON.parse(read('Assets/Translations/en.json')).strings;
const strings=read('Globalization/Strings.cs');
const keys=[...strings.matchAll(/public static string (Mandi\w+) => Get\(nameof\(\1\)\)/g)].map(m=>m[1]);
assert(keys.length>=200,'native Mandi localization properties missing');
assert.equal(new Set(keys).size,keys.length,'duplicate native resource keys');
for(const k of keys){assert(typeof en[k]==='string'&&en[k].trim(),k+' English missing');assert(typeof ar[k]==='string'&&/[\u0600-\u06ff]/.test(ar[k]),k+' Arabic missing');assert(!/[\u0600-\u06ff]/.test(en[k]),k+' English contains Arabic');const placeholders=s=>[...s.matchAll(/\{(\d+)(?::[^}]+)?\}/g)].map(m=>m[1]).sort();assert.deepEqual(placeholders(ar[k]),placeholders(en[k]),k+' formatting arguments differ');}
const audited=[
'Model/MandiMeasurementUnit.cs','Model/MandiInventoryCategory.cs','Model/InventoryItem.cs',
'Core/MandiItemMetadata.cs','Core/MandiCategoryRules.cs','Core/MandiLinePackaging.cs','Core/MandiInventoryGuard.cs','Core/MandiCommitmentGuard.cs','Core/MandiGalleryStorage.cs','Core/MandiProductionNumber.cs',
'ApplicationData/Businesses/Businesses.cs',
'HttpHandlers/Businesses/Business/Settings/MandiMeasurementUnits/MandiMeasurementUnits.cs',
'HttpHandlers/Businesses/Business/Settings/MandiMeasurementUnits/MandiMeasurementUnitForm.cs',
'HttpHandlers/Businesses/Business/Settings/MandiInventoryCategories/MandiInventoryCategories.cs',
'HttpHandlers/Businesses/Business/Settings/MandiInventoryCategories/MandiInventoryCategoryForm.cs',
'HttpHandlers/Businesses/Business/InventoryItems/MandiInventoryPhoto.cs',
'HttpHandlers/Businesses/Business/NakedVueForm.cs'];
for(const p of audited)assert(!/[\u0600-\u06ff]/.test(read(p)),p+' unexpected Arabic literal');
const exceptions={
'HttpHandlers/Businesses/Business/InventoryItems/InventoryItems.cs':['x.Name == "التصنيف"','normalized.Replace','\.Replace(\'أ\''],
'HttpHandlers/Businesses/Business/InventoryItems/InventoryItemForm.cs':['var units = new[]'],
'wwwroot/resources/custom/mandi-catalog-v068.js':['normalize(\'NFKC\')'],
'wwwroot/resources/select2vue/select2vue.js':['charCodeAt(0)-0x660']
};
for(const [p,allowed] of Object.entries(exceptions))for(const line of read(p).split('\n').filter(x=>/[\u0600-\u06ff]/.test(x)))assert(allowed.some(x=>line.includes(x)),p+' untranslated literal: '+line.trim());
for(const p of ['wwwroot/resources/custom/mandi-catalog-v068.js','wwwroot/resources/select2vue/select2vue.js']){
 const js=read(p),fn=js.match(/function mandiText\(key, fallback\) \{[^\n]+\}/);assert(fn,p+' resource bridge missing');
 const clientKeys=[...js.matchAll(/mandiText\("(Mandi\w+)"/g)].map(m=>m[1]);
 for(const k of clientKeys){assert(keys.includes(k),k+' missing native property');assert(strings.includes('[nameof('+k+')] = '+k),k+' missing browser export');}
 for(const resources of [ar,en]){const ctx={window:{mandiNativeStrings:resources}};vm.runInNewContext(fn[0],ctx);for(const k of clientKeys)assert.equal(ctx.mandiText(k,'fallback'),resources[k]);}
}
console.log('PASS GF-111 native AR/EN resource keys '+keys.length+'; targeted source scan; browser resource resolution in JS VM. Actual browser switching remains required.');

// All native resource properties and registered navigation, not only Mandi-prefixed keys.
const nativeKeys=[...strings.matchAll(/public static string (\w+)\s*=>\s*Get\(nameof\(\1\)\)/g)].map(m=>m[1]);
for(const k of nativeKeys){assert(typeof ar[k]==='string'&&ar[k].trim(),k+' Arabic resource missing');assert(typeof en[k]==='string'&&en[k].trim(),k+' English resource missing');assert.notEqual(ar[k],en[k],k+' identical language fallback; review native resource');}
const registrations=[...read('Helpers/TabsExtensions.cs').matchAll(/collection\.(\w+)\s*=\s*new Item\(\)\s*\{\s*DisplayName\s*=\s*Strings\.(\w+)/g)];
const registeredCount=[...read('Helpers/TabsExtensions.cs').matchAll(/collection\.\w+\s*=\s*new Item\(/g)].length;
assert.equal(registrations.length,registeredCount,'Navigation registration missing native label');
for(const [,id,key] of registrations){assert(nativeKeys.includes(key),id+' missing native property');assert(/[\u0600-\u06ff]/.test(ar[key]),id+' missing Arabic label');}
console.log('PASS native resource coverage '+nativeKeys.length+'; discovered navigation '+registrations.length);
