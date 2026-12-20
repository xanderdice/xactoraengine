import test from 'node:test';
import assert from 'node:assert/strict';
import {scriptSuggestions,scriptSignature,scriptTokens,bracketPairs,textDiagnostic} from '../editor/public/script-editor.js';
const suggest=(source,explicit=false)=>scriptSuggestions(source,source.length,{explicit}).items;
const names=source=>suggest(source).map(x=>x.name);
test('script intelligence uses the Worker API and actual method signatures',()=>{
    assert.deepEqual(names('this.engine.'),['animation','audio','camera','clock','createActant','input','physics','root','scenes','time','world']);
    assert.ok(!names('this.engine.').includes('renderer'));
    assert.ok(names('this.actant.').includes('transform'));
    assert.equal(suggest('this.actant.transform.setSc')[0].signature,'setScale(x, y = x, z = x)');
    assert.equal(suggest('this.engine.physics.raycast')[0].signature,'raycast(origin, direction, options)');
    assert.ok(names('this.engine.scenes.instantiatePrefab("id").transform.').includes('setPosition'));
    assert.ok(names('this.actant.findByTag("player")[0].transform.').includes('rotation'));
    assert.ok(names('this.actant.getComponent("rigidbody")?.').includes('mass'));
});
test('local aliases, prefix replacement, typo suggestions and lexical exclusions',()=>{
    assert.ok(names('const t = this.actant.transform;\nt.').includes('moveAt'));
    assert.ok(names('let a=this.engine; const b=a.physics; b.').includes('jump'));
    assert.deepEqual(names('const t=this.actant; { const t=42; t.'),[]);
    const typo=suggest('this.actant.transform.setPostion');assert.equal(typo[0].name,'setPosition');assert.equal(typo[0].correction,true);
    const source='this.actant.transform.setPosition';const partial=scriptSuggestions(source,source.length-5);
    assert.equal(source.slice(partial.start,partial.end),'setPosition');
    assert.deepEqual(names('// this.actant.'),[]);assert.deepEqual(names('const msg="this.actant.'),[]);
    assert.deepEqual(names('/* this.engine. */'),[]);assert.deepEqual(names('unknown.'),[]);
    assert.ok(suggest('onInit',true).some(x=>x.name==='onInitialize'));
    assert.deepEqual(names(' '.repeat(65537)+'this.engine.'),[]);
    assert.equal(scriptTokens('"<img src=x>"').at(0).kind,'string');
});
test('signature help counts nested arguments, preserves defaults and optional chains',()=>{
    for(const [source,expected] of [
        ['this.actant.transform.setScale(1, ',{signature:'setScale(x, y = x, z = x)',argument:1}],
        ['this.engine.physics.raycast([1,2,3], [0,1,0], ',{signature:'raycast(origin, direction, options)',argument:2}],
        ['const t=this.actant.transform; t?.setPosition(0, Math.max(1,2), ',{signature:'setPosition(x, y, z)',argument:2}],
        ['this.actant.transform.setPosition(1,2,3);',null]
    ])assert.deepEqual(scriptSignature(source,source.length),expected);
});


test('nested delimiter pairs exclude strings, comments and common regular expressions',()=>{
    const source='const r = /[{}]/g; const x = { a: [call("}")] }; // {]';
    const tokens=scriptTokens(source),{pairs,levels,unmatched}=bracketPairs(tokens);
    assert.equal(unmatched.length,0);assert.equal(pairs.size,6);
    const start=source.indexOf('{ a:');assert.equal(pairs.get(start),source.lastIndexOf('}'));assert.equal(levels.get(start),0);
    assert.equal(levels.get(source.indexOf('[call')),1);assert.equal(levels.get(source.indexOf('("}"')),2);
    assert.equal(bracketPairs(scriptTokens('{ [ }')).unmatched.length,3);
    assert.equal(bracketPairs(scriptTokens('{"quoted": "[}"}','JSON'),'JSON').pairs.size,2);
});
test('JSON validation locates parser errors; HTML/CSS validate structure without execution',()=>{
    assert.deepEqual(textDiagnostic('{"x": [1, true, null]}','JSON'),{ok:true});
    const json=textDiagnostic('{\n "x": [1,2],\n}','JSON');assert.equal(json.ok,false);assert.equal(json.line,3);
    assert.deepEqual(textDiagnostic('<!doctype html><ul><li>a<li>b</ul><img src="a>b"><script>if (a < b) throw 1;</script>','HTML'),{ok:true});
    const html=textDiagnostic('<div>\n<span>\n</div>','HTML');assert.equal(html.ok,false);assert.equal(html.line,3);
    assert.equal(textDiagnostic('<div title="unclosed>','HTML').ok,false);
    assert.equal(textDiagnostic('<div title=></div>','HTML').ok,false);
    assert.equal(textDiagnostic('<!-- incomplete','HTML').ok,false);
    const source='<section><b>word</b></section>',tags=scriptTokens(source,'HTML');assert.equal(bracketPairs(tags,'HTML').pairs.get(0),source.indexOf('</section>'));
    assert.deepEqual(textDiagnostic('@media (min-width: 300px) { .a { --theme: { value }; color: red; background: url(https://example.test/a.png); } }','CSS'),{ok:true});
    const css=textDiagnostic('.a {\n color red;\n}','CSS');assert.equal(css.ok,false);assert.equal(css.line,2);
    assert.equal(textDiagnostic('.a { color: ; }','CSS').ok,false);
    assert.equal(textDiagnostic('.a { color: red;','CSS').ok,false);
    assert.equal(textDiagnostic('.a { color: wrong; }','CSS',undefined,(name,value)=>name==='color'&&['initial','red'].includes(value)).ok,false);
});


test('Markdown and plain text do not interpret prose delimiters as code',()=>{
    for(const language of ['Markdown','Texto']){assert.deepEqual(scriptTokens('# Notes \n[unclosed {',language),[]);assert.deepEqual(textDiagnostic('# Notes [ {',language),{ok:true});}
});
