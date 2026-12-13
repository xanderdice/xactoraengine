import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, normalizePreferences, readPreferences, writePreferences } from '../editor/preferences.js';
test('preferences accept only valid typed values and ignore unknown fields',()=>{
    assert.deepEqual(normalizePreferences({theme:'matrix',speed:15,sensitivity:2,stats:false,grid:false,gameResolution:'360x640',unknown:true}),{...defaults,theme:'matrix',speed:15,sensitivity:2,stats:false,grid:false,gameResolution:'360x640'});
    assert.deepEqual(normalizePreferences({theme:'evil',speed:Infinity,sensitivity:0,stats:'false',gameResolution:'unbounded'}),defaults);
});
test('preferences roundtrip local storage; corrupted and blocked storage are safe',()=>{
    const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
    assert.equal(writePreferences(storage,{theme:'graphite',speed:10,icons:false,cursorVisible:false,gameResolution:'1280x720'}),true);
    assert.deepEqual(readPreferences(storage),{...defaults,theme:'graphite',speed:10,icons:false,cursorVisible:false,gameResolution:'1280x720'});assert.deepEqual([...map.keys()],['xePreferences']);
    for(const k of map.keys())map.set(k,'{broken');
    assert.deepEqual(readPreferences(storage),defaults);
    const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
    assert.deepEqual(readPreferences(blocked),defaults);assert.equal(writePreferences(blocked,defaults),false);
});
