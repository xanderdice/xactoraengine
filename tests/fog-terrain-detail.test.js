import test from 'node:test';import assert from 'node:assert/strict';
import {fogUniform,fogAmount,fogPreset,CAMERA_BYTES} from '../src/renderer/fog.js';
import {terrainDetail} from '../editor/public/audits/terrain-detail.js';
import {rgbaMipChain} from '../src/gpu/textures.js';
import {renderWGSL,sceneWGSL} from '../src/renderer/shaders.js';
import {skyWGSL} from '../src/renderer/environment.js';
const config=(mode,extra={})=>fogUniform({...fogPreset(mode),enabled:true,...extra},100,[.1,.2,.3,1],false);
test('native fog global and dense are monotone, off and intensity zero do nothing',()=>{for(const mode of ['global','dense']){const f=config(mode);assert.equal(fogAmount(0,0,f.color,f.params),0);assert.ok(fogAmount(50,50,f.color,f.params)>fogAmount(10,10,f.color,f.params));}const f=config('dense',{intensity:0});assert.equal(fogAmount(100,100,f.color,f.params),0);assert.equal(f.params[0],0);});
test('distance fog ends at camera-relative clip and uses clear color when sky absent',()=>{let f=config('distance',{start:.4,end:.8});assert.deepEqual(f.color.slice(0,3),[.1,.2,.3]);assert.equal(fogAmount(50,30,f.color,f.params),0);assert.equal(fogAmount(90,80,f.color,f.params),1);assert.equal(fogAmount(70,60,f.color,f.params),.5);let g=fogUniform({...fogPreset('distance'),enabled:true},500,[0,0,0,1],true);assert.equal(g.params[1],325);assert.equal(g.params[2],485);});
test('fog camera layouts use one consistent expanded struct',()=>{assert.equal(CAMERA_BYTES,2384);for(const s of [sceneWGSL,renderWGSL,skyWGSL])assert.match(s,/fogParams:vec4f/);assert.match(renderWGSL,/textureSampleLevel\(environmentMap/);});
test('terrain detail is deterministic, nonflat, normalized, with complete mip chains',()=>{const a=terrainDetail(128),b=terrainDetail(128);assert.deepEqual(a.albedo,b.albedo);assert.deepEqual(a.normal,b.normal);assert.ok(new Set(a.albedo.filter((_,i)=>i%4===0)).size>40);for(let i=0;i<a.normal.length;i+=4){const n=[...a.normal.subarray(i,i+3)].map(x=>x/127.5-1);assert.ok(Math.abs(Math.hypot(...n)-1)<.015);}const m=rgbaMipChain(a.size,a.size,a.normal,{colorSpace:'linear',normal:true});assert.equal(m.levels.length,8);assert.equal(m.levels.at(-1).data.length,4);});

test('atmospheric haze shares exponential extinction without becoming a second authored fog mode',()=>{
 const f=fogUniform({enabled:true,mode:'atmosphere',density:.006,color:[.3,.4,.5],intensity:1},100,[0,0,0,1],true);
 assert.equal(f.params[0],4);assert.equal(f.color[3],.006);assert.ok(Math.abs(fogAmount(100,100,f.color,f.params)-(1-Math.exp(-.6)))<1e-9);
});
