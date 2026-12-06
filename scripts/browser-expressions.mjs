import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Script, runInNewContext} from 'node:vm';
import {pathToFileURL} from 'node:url';

export const browserQuery = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
export const browserQueryAll = selector => 'document.querySelectorAll(' + JSON.stringify(selector) + ')';
export const visibleThumbnailExpression = '(()=>{const images=Array.from(' + browserQueryAll('#mandi-catalog .mc-photo img[data-mandi-src]') + ').filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0&&r.width>0&&r.height>0});return {count:images.length,loaded:images.filter(i=>i.dataset.mediaState==="loaded"&&i.complete&&i.naturalWidth>0).length,maxBusy:Math.max(0,...images.map(i=>Number(i.dataset.mediaBusyCount||0))),failed:images.filter(i=>i.dataset.mediaState==="failed").length};})()';
export function assertBrowserExpression(expression, label = 'browser expression') {
    assert.equal(typeof expression, 'string', label);
    try { new Script(expression, {filename: label}); }
    catch (error) { throw new SyntaxError(label + ': ' + error.message); }
    return expression;
}
// Check direct browser expression generators offline, without launching Chrome.
// Unknown generator variables fail closed: add an explicit synthetic sample.
const quotes = "'" + '"' + String.fromCharCode(96);
function quotedEnd(source, start) {
    const quote = source[start];
    for (let i = start + 1; i < source.length; i++) {
        if (source[i] === '\\') i++;
        else if (source[i] === quote) return i + 1;
    }
    throw new SyntaxError('Unterminated literal in browser test source');
}
function firstArgument(source, start) {
    const stack = [];
    for (let i = start; i < source.length; i++) {
        const c = source[i];
        if (quotes.includes(c)) { i = quotedEnd(source, i) - 1; continue; }
        if ('([{'.includes(c)) stack.push(c);
        else if (')]}'.includes(c)) { if (!stack.length) return source.slice(start, i).trim(); stack.pop(); }
        else if (c === ',' && !stack.length) return source.slice(start, i).trim();
    }
    throw new SyntaxError('Unterminated browser test call');
}
export function browserCallArguments(source) {
    const calls = [];
    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (quotes.includes(c)) { i = quotedEnd(source, i) - 1; continue; }
        if (source.startsWith('//', i)) { const e = source.indexOf('\n', i); i = e < 0 ? source.length : e; continue; }
        if (source.startsWith('/*', i)) { const e = source.indexOf('*/', i + 2); if (e < 0) throw Error('Unterminated comment'); i = e + 1; continue; }
        if (i && /[\w$.]/.test(source[i - 1])) continue;
        const m = /^(?:evalPage|click)\s*\(/.exec(source.slice(i));
        if (!m) continue;
        calls.push({line: source.slice(0, i).split('\n').length, argument: firstArgument(source, i + m[0].length)});
        i += m[0].length - 1;
    }
    return calls;
}
function samples() {
    return {
        expression: 'document.body', selector: '[data-title="a\\b"]', code: 'ar', before: 1, index: 0,
        uploadSelector: '#mandi-item-profile form[enctype="multipart/form-data"]',
        secondarySelector: '#mandi-item-profile details a[target=_blank] img', type: 'image/jpeg',
        categorySelector: '[data-server-category="1"]', selectedCategorySelector: '[data-server-category="1"][aria-current=true]',
        visibleThumbnailExpression, browserQuery, browserQueryAll,
        label: (a,b) => 'Array.from(' + browserQueryAll(a) + ').find(x=>x.textContent.trim().includes(' + JSON.stringify(b) + '))'
    };
}
export function checkBrowserSource(source) {
    const calls = browserCallArguments(source);
    assert(calls.length > 0, 'No browser expressions checked');
    for (const {line, argument} of calls) {
        const expression = runInNewContext('(' + argument + ')', samples(), {timeout:100, contextCodeGeneration:{strings:false,wasm:false}});
        assertBrowserExpression(expression, 'browser call at line ' + line);
    }
    return calls.length;
}
export function selfTest() {
    const selector = '[data-server-category="1"][aria-current=true]';
    assertBrowserExpression(browserQuery(selector)+'.href');
    assertBrowserExpression('!!'+browserQuery(selector));
    assertBrowserExpression(visibleThumbnailExpression);
    const invalid = 'document.querySelector("[data-server-category="1"]").href';
    assert.throws(() => assertBrowserExpression(invalid), SyntaxError);
    assert.equal(checkBrowserSource('evalPage(browserQuery(categorySelector)+".href"); click(label("a", "x"), "test");'), 2);
    assert.throws(() => checkBrowserSource('evalPage('+JSON.stringify(invalid)+');'), SyntaxError);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    selfTest();
    if (process.argv[2]) console.log('PASS '+checkBrowserSource(fs.readFileSync(process.argv[2], 'utf8'))+' generated browser expressions');
    else console.log('PASS browser expression regression self-test');
}
