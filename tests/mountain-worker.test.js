import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import {tileHeights,terrainGeometry,terrainSurface,TILE,SAMPLES} from '../editor/audits/mountain.js';
import {makeHeightfield,rayHeightfield} from '../src/physics/heightfield.js';
import {sceneName,restoreSettings,sceneSearch,installTabs} from '../editor/audits/scene-tabs.js';
import {cookTriangleMeshAsync} from '../src/physics/mesh-cook-async.js';
import {auditMeshWorker} from '../editor/audits/mesh-worker-audit.js';
test('scene tabs resolve only supported scenes',()=>{assert.equal(sceneName('?scene=mountain'),'mountain');assert.equal(sceneName('?scene=character'),'character');assert.equal(sceneName('?scene=lighting'),'lighting');assert.equal(sceneName('?scene=unknown'),'city');});
test('terrain tiles share identical edges and visual heightfield samples',()=>{const a=tileHeights(-1,0),b=tileHeights(0,0),g=terrainGeometry(0,0);for(let z=0;z<SAMPLES;z++){assert.equal(a[z*SAMPLES+SAMPLES-1],b[z*SAMPLES]);for(let x=0;x<SAMPLES;x++)assert.equal(g.vertices[(z*SAMPLES+x)*8+1],b[z*SAMPLES+x]);}assert.equal(g.indices.length,6*(SAMPLES-1)**2);assert.ok(g.vertices.every(Number.isFinite));});
test('terrain visual interpolation matches physical raycasts',()=>{const a=makeHeightfield(0,0,TILE,{width:SAMPLES,depth:SAMPLES,heights:tileHeights(0,0)});for(const [x,z] of [[.1,.1],[2.8,3.7],[63.9,63.9],[20,40]]){const y=terrainSurface(x,z),h=rayHeightfield([x,500,z],[0,-1,0],a,1000);assert.ok(Math.abs(500-h.distance-y)<1e-5);}});
test('actual worker BVH matches synchronous data and streams asynchronously',async()=>{globalThis.Worker=BrowserWorkerAdapter;try{const a=await auditMeshWorker();assert.equal(a.equal,true);assert.equal(a.triangles,4160);assert.equal(a.streamedBytes,a.bytes);assert.equal(a.afterReleaseBytes,0);}finally{delete globalThis.Worker;}});
test('worker job aborts without detaching caller arrays',async()=>{const ac=new AbortController(),p=new Float32Array([0,0,0,0,0,1,1,0,0]),i=new Uint16Array([0,1,2]),job=cookTriangleMeshAsync(p,i,{signal:ac.signal,workerFactory:()=>new BrowserWorkerAdapter(new URL('../src/physics/mesh-cook-worker.js',import.meta.url))});ac.abort();await assert.rejects(job,{name:'AbortError'});assert.equal(p.length,9);assert.equal(i.length,3);});

test('explicit lighting query overrides survive saved scene settings',()=>{
 const fields={shadowFilter:{type:'select-one',tagName:'SELECT',value:'pcss',dispatchEvent(){}},aoMode:{type:'select-one',tagName:'SELECT',value:'horizon',dispatchEvent(){}},aoStrength:{type:'range',value:'1',dispatchEvent(){}}};
 const root={querySelector:id=>fields[id.slice(1)]};restoreSettings(root,{shadowFilter:'pcf',aoMode:'ssao',aoStrength:'.5'},new Set(['shadowFilter','aoMode']));
 assert.equal(fields.shadowFilter.value,'pcss');assert.equal(fields.aoMode.value,'horizon');assert.equal(fields.aoStrength.value,'.5');
});

test('scene switches retain explicit global test settings, not scene-specific overrides',()=>{const q=new URLSearchParams(sceneSearch('?scene=city&lightmaps=1&lightmapFormat=rgba16float&hud=0&fps=0&shadowCascades=3','lighting'));assert.equal(q.get('scene'),'lighting');assert.equal(q.get('lightmaps'),'1');assert.equal(q.get('lightmapFormat'),'rgba16float');assert.equal(q.get('hud'),'0');assert.equal(q.get('fps'),'0');assert.equal(q.has('shadowCascades'),false);});

test('explicit lightmap preview cannot be silently disabled by a saved zero strength',()=>{
 const field={type:'range',value:'1',dispatchEvent(){}},root={querySelector:id=>id==='#lightmapIntensity'?field:null,querySelectorAll:()=>[]};
 const oldLocation=globalThis.location,oldStorage=globalThis.sessionStorage;globalThis.location={search:'?scene=city&lightmaps=1'};globalThis.sessionStorage={getItem:()=>JSON.stringify({lightmapIntensity:'0'})};
 try{assert.equal(installTabs('city',root).restore(),true);assert.equal(field.value,'1');globalThis.location.search='?scene=city';assert.equal(installTabs('city',root).restore(),true);assert.equal(field.value,'0');assert.equal(new URLSearchParams(sceneSearch('?scene=city&lightmapStrength=.5','lighting')).get('lightmapStrength'),'.5');}finally{if(oldLocation===undefined)delete globalThis.location;else globalThis.location=oldLocation;if(oldStorage===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=oldStorage;}
});
