import test from 'node:test';import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';import {WindField} from '../src/renderer/wind.js';
const close=(a,b,e=1e-9)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<=e,`${v} != ${b[i]}`));
test('Wind default off, atomic settings validation and deterministic gust',()=>{const w=new WindField(new World());w.prepare(1);assert.deepEqual(w.sample([0,0,0]),[0,0,0]);const s=w.configure({enabled:true,velocity:[4,0,-2],gust:.5,period:4});assert.throws(()=>w.configure({period:0}));assert.throws(()=>w.configure({velocity:[Infinity,0,0]}));assert.equal(w.settings,s);assert.deepEqual(w.sample([0,0,0]),[0,0,0]);w.prepare(1);close(w.sample([0,0,0]),[6,0,-3]);w.prepare(3);close(w.sample([0,0,0]),[2,0,-1]);w.prepare(1e9+1);close(w.sample([0,0,0]),[6,0,-3]);});
test('Local wind zones use smooth radius, additive overlap and actant lifecycle',()=>{const world=new World(),w=new WindField(world),parent=world.createActant(),e=world.createActant();parent.addChild(e);parent.transform.setPosition(10,0,0);const c=w.createZone(e,{radius:10,velocity:[4,0,0]});w.configure({enabled:true,velocity:[1,0,0]});w.prepare(0);close(w.sample([10,0,0]),[5,0,0]);close(w.sample([15,0,0]),[3,0,0]);close(w.sample([20,0,0]),[1,0,0]);const b=world.createActant();b.transform.setPosition(10,0,0);w.createZone(b,{radius:10,velocity:[0,2,0]});w.prepare(0);close(w.sample([10,0,0]),[5,2,0]);parent.setEnabled(false);w.prepare(0);close(w.sample([10,0,0]),[1,2,0]);parent.setEnabled(true);c.enabled=false;b.destroy();w.prepare(0);close(w.sample([10,0,0]),[1,0,0]);assert.equal(w.report().zones,0);});
test('Wind spatial turbulence is bounded, deterministic, and rebase invariant',()=>{const world=new World(),w=new WindField(world);world.rebaseOrigin(1e9,-1e9);const e=world.createActant();e.transform.setPosition(8,2,9);w.createZone(e,{radius:12,velocity:[2,0,0]});w.configure({enabled:true,turbulence:3,wavelength:31.5,period:8});w.prepare(2.5);const p=[9,2,9],a=w.sample(p);close(w.sample(p),a);world.rebaseOrigin(64,-128);w.prepare(2.5);close(w.sample([-55,2,137]),a);w.prepare(3);assert.notDeepEqual(w.sample([-55,2,137]),a);w.configure({enabled:false});w.prepare(3);assert.deepEqual(w.sample([-55,2,137]),[0,0,0]);assert.equal(w.report().zones,0);});
test('Wind zone ownership and capacity guard',()=>{const world=new World(),w=new WindField(world);assert.throws(()=>w.createZone(world.root));assert.throws(()=>w.createZone(new World().createActant()));assert.throws(()=>w.createZone(world.createActant(),{radius:0}));for(let i=0;i<64;i++)w.createZone(world.createActant(),{velocity:[1,0,0]});assert.throws(()=>w.createZone(world.createActant()));w.configure({enabled:true});w.prepare(0);assert.equal(w.report().zones,64);assert.deepEqual(w.sample([0,0,0]),[64,0,0]);});

import {windStrength,WIND_WORDS} from '../src/renderer/wind.js';
import {materialBatch,canOcclude} from '../src/renderer/material-policy.js';
import {lodFlags} from '../src/renderer/mobility.js';
import {Renderer} from '../src/renderer/renderer.js';
import {renderWGSL,shadowWGSL,maskedShadowWGSL,windDeformationWGSL} from '../src/renderer/shaders.js';
import {CAMERA_BYTES,CAMERA_BASE_BYTES} from '../src/renderer/fog.js';
test('Wind receivers share a batch across strengths, retain impostor eligibility but never certify as static occluders',()=>{
 const world=new World(),w=new WindField(world),mesh={id:1,radius:1},material={id:2,alphaMode:'opaque'};
 const a=world.createActant(),b=world.createActant(),c=world.createActant();const render=e=>e.addComponent('render',{mesh,material,occluder:false});const ra=render(a),rb=render(b),rc=render(c);
 w.createReceiver(a,{maxDisplacement:.2});w.createReceiver(b,{maxDisplacement:2});assert.equal(materialBatch(ra).key,materialBatch(rb).key);assert.notEqual(materialBatch(ra).key,materialBatch(rc).key);assert.equal(lodFlags(ra),0);
 a.updateComponent('render',{occluder:true});assert.equal(canOcclude(ra),false);a.setComponentEnabled('wind',false);assert.equal(canOcclude(ra),true);assert.equal(windStrength(ra),0);assert.throws(()=>w.createReceiver(c,{maxDisplacement:5}));
});
test('Wind receiver instance data expands GPU culling sphere and does not stream matrices each frame',()=>{
 const world=new World(),w=new WindField(world),e=world.createActant();e.transform.setScale(2,2,2);const mesh={radius:1},material={alphaMode:'opaque'};const c=e.addComponent('render',{mesh,material,occluder:true});w.createReceiver(e,{maxDisplacement:.5});
 const b={items:[c],versions:new Float64Array([-1]),data:new Float32Array(28),mesh,wind:true,castShadows:true,instances:{}};const writes=[];const r={batches:new Map([[1,b]]),device:{queue:{writeBuffer(...a){writes.push(a);}}},stats:{},casterRevision:0,occluderRevision:0};
 Renderer.prototype.updateInstances.call(r);assert.equal(b.data[23],2.5);assert.equal(b.data[25],-.5);assert.equal(r.stats.windInstanceUploadBytes,112);assert.equal(r.occluderRevision,0);w.configure({enabled:true,velocity:[5,0,1],gust:1});w.prepare(1);Renderer.prototype.updateInstances.call(r);assert.equal(writes.length,1);assert.equal(r.stats.windInstanceUploadBytes,0);
});
test('GPU wind snapshot uses bounded zone count, stable revisions and common field data',()=>{
 const world=new World(),w=new WindField(world);assert.equal(CAMERA_BYTES,CAMERA_BASE_BYTES+WIND_WORDS*4);w.configure({enabled:true,velocity:[4,0,0]});w.prepare(0);const rev=w.gpuRevision;assert.equal(w.gpuLength,12);w.prepare(2);assert.equal(w.gpuRevision,rev);
 const z=world.createActant();z.transform.setPosition(8,1,2);w.createZone(z,{radius:9,velocity:[-4,2,1]});w.prepare(2);assert.equal(w.gpuLength,20);assert.deepEqual([...w.gpuData.subarray(12,20)],[8,1,2,9,-4,2,1,0]);assert.equal(w.gpuData[8],1);assert.ok(w.gpuRevision>rev);w.configure({enabled:false});w.prepare(2);assert.equal(w.gpuLength,12);assert.deepEqual([...w.gpuData.subarray(0,12)],Array(12).fill(0));
});
test('Main and both shadow vertex passes share the bounded wind deformation',()=>{
 for(const shader of [renderWGSL,shadowWGSL,maskedShadowWGSL]){assert.ok(shader.includes(windDeformationWGSL));assert.match(shader,/windBend\(inst,/);}
 assert.match(renderWGSL,/override USE_WIND:bool=false/);assert.match(windDeformationWGSL,/smoothstep\(2.0,8.0,pixels\)/);assert.match(windDeformationWGSL,/limit\*h\*h\*fade/);
});

import {effectLOD,effectLODFade,windLODFlag,windBatchBounds,windBatchMayDeform} from '../src/renderer/wind.js';
test('Wind LOD policies: automatic screen proxy, explicit distance fade, opt-out and packed occlusion flag',()=>{
 assert.equal(effectLOD(),'auto');assert.equal(effectLOD(false),false);for(const x of [true,0,-1,NaN,Infinity,'off'])assert.throws(()=>effectLOD(x));
 assert.equal(effectLODFade(100,75,1,1),1);assert.equal(effectLODFade(100,87.5,1,1),.5);assert.equal(effectLODFade(100,100,1,1),0);assert.equal(effectLODFade(false,1e9,1,1),1);
 assert.equal(effectLODFade('auto',51,1,100),0);assert.equal(effectLODFade('auto',11,1,100),1);
 const world=new World(),w=new WindField(world),e=world.createActant(),r=e.addComponent('render',{mesh:{},material:{}});w.createReceiver(e,{windLOD:60});
 assert.equal(windLODFlag(r,1),-62);r.occlusionCull=false;assert.equal(windLODFlag(r,1),62);e.updateComponent('wind',{windLOD:false});assert.equal(windLODFlag(r,1),2);assert.equal(windLODFlag(r,0),1);
 assert.match(windDeformationWGSL,/if\(fade<=0.0\)\{return vec3f\(0.0\);\}/);assert.match(windDeformationWGSL,/abs\(inst.flags.z\)/);
});
test('Wind batch LOD bypass is conservative for mixed policies and reentry',()=>{
 const d=new Float32Array(56);d.set([100,0,0,1,0,-.3,-22],20);d.set([120,0,0,2,0,-.3,-1],48);
 const b=windBatchBounds(d,2,28);assert.equal(b.radius,2);assert.equal(b.cutoff,20);
 assert.equal(windBatchMayDeform(b,[0,0,0],50),false);assert.equal(windBatchMayDeform(b,[90,0,0],50),true);
 assert.equal(windBatchMayDeform(b,[0,0,0],200),true);d[54]=-2;assert.equal(windBatchMayDeform(windBatchBounds(d,2,28),[0,0,0],50),true);
});
test('Wind maximum speed is a conservative bound for combined local and global field',()=>{
 const world=new World(),w=new WindField(world),e=world.createActant();w.createZone(e,{velocity:[3,4,0],radius:10});w.configure({enabled:true,velocity:[0,0,4],gust:.5,period:4,turbulence:2});w.prepare(1);assert.equal(w.maxSpeed,13);
 for(let i=-10;i<=10;i++)assert.ok(Math.hypot(...w.sample([i,0,0]))<=w.maxSpeed+1e-9);w.configure({enabled:false});w.prepare(0);assert.equal(w.maxSpeed,0);
});

import {windBatchOnlyImpostors} from '../src/renderer/wind.js';
import {lodSelectionWGSL} from '../src/renderer/lod-policy.js';
import {LODManager} from '../src/renderer/lod.js';
test('Impostor-only wind bypass is conservative in projected, distance and mixed LOD policies',()=>{
 const camera=new Float32Array(84);camera[11]=-1;
 const data=new Float32Array(56);data.set([0,0,-100,2,0,-.5,-2],20);data.set([2,0,-110,3,0,-.5,-2],48);
 const params=new ArrayBuffer(32),f=new Float32Array(params),u=new Uint32Array(params);f.set([100,24,0,0,500]);u[6]=3;u[7]=1;
 const b={items:[{},{}],impostorEligible:2,windBounds:windBatchBounds(data,2,28),lod:{spec:{impostor:true},data:params}};
 assert.equal(windBatchOnlyImpostors(b,camera),true); // includes explicit windLOD:false
 b.impostorEligible=1;assert.equal(windBatchOnlyImpostors(b,camera),false);b.impostorEligible=2;
 camera[11]=1;assert.equal(windBatchOnlyImpostors(b,camera),false);camera[11]=-1;
 f[4]=1000;assert.equal(windBatchOnlyImpostors(b,camera),false);f[4]=500;
 u[7]=7;f.set([30,90]);assert.equal(windBatchOnlyImpostors(b,camera),true);f[1]=100;assert.equal(windBatchOnlyImpostors(b,camera),false);
 u[7]=3;f.set([30,24]);assert.equal(windBatchOnlyImpostors(b,camera),true);
 data[50]=-2;b.windBounds=windBatchBounds(data,2,28);assert.equal(windBatchOnlyImpostors(b,camera),false);
 b.lod=null;assert.equal(windBatchOnlyImpostors(b,camera),false);
});
test('Final impostor draw switches to the rigid pipeline, mixed batch retains wind on mesh levels',()=>{
 const rigid={},events=[],mesh={vertex:{},index:{},indexFormat:'uint16'},group={};
 const b={windActive:true,lod:{spec:{meshes:[mesh,mesh,mesh],impostor:true,impostorGroup:group},groups:[{},{},{}],args:{}}};
 const pass={setPipeline(p){events.push(p)},setBindGroup(i,g){if(i===1)events.push(g)},setVertexBuffer(){},setIndexBuffer(){},drawIndexedIndirect(_,offset){events.push(offset)}};
 const lod=new LODManager({pipeline:rigid});assert.equal(lod.draw(pass,b),true);assert.deepEqual(events,[0,24,rigid,group,48]);
 assert.ok(shadowWGSL.includes(lodSelectionWGSL));assert.match(shadowWGSL,/selectInstanceLOD\(inst,depth,camera.eye.xyz,shadowLOD\)!=shadowLOD.levels-1u/);
 assert.match(renderWGSL,/if\(USE_WIND && material.maps.x>=0.0\)/);
});
test('Opaque wind receivers opt out of impostors only by normal render rules, masks still mesh only',()=>{
 const world=new World(),w=new WindField(world),e=world.createActant(),r=e.addComponent('render',{mesh:{},material:{alphaMode:'opaque'}});w.createReceiver(e,{windLOD:false});
 assert.equal(lodFlags(r),0);e.updateComponent('render',{impostor:false});assert.equal(lodFlags(r),2);e.updateComponent('render',{impostor:true,lod:false});assert.equal(lodFlags(r),1);e.updateComponent('render',{lod:true,material:{alphaMode:'mask'}});assert.equal(lodFlags(r),2);
});

test('instance packing resolves occlusion and wind once and preserves sparse upload ranges',()=>{
 const world=new World(),mesh={radius:1},material={alphaMode:'opaque'},items=[],entities=[];let windReads=0;
 for(let i=0;i<5;i++){
  const e=world.createActant(),get=e.getComponent.bind(e);e.getComponent=type=>{if(type==='wind')windReads++;return get(type);};entities.push(e);
  items.push(e.addComponent('render',{mesh,material,occluder:i!==2,color:[.25,.5,.75,1]}));
 }
 const b={items,mesh,material,capacity:5,versions:new Float64Array(5).fill(-1),data:new Float32Array(140),instances:{},castShadows:true};
 const writes=[],r={batches:new Map([[1,b]]),device:{queue:{writeBuffer(buffer,offset,data,start,count){assert.equal(buffer,b.instances);writes.push([offset,start,count]);}}},stats:{},casterRevision:0,occluderRevision:0};
 const update=()=>Renderer.prototype.updateInstances.call(r);
 update();assert.equal(windReads,5);assert.deepEqual(writes,[[0,0,140]]);assert.equal(r.stats.instanceUploadBytes,560);
 windReads=0;writes.length=0;update();assert.equal(windReads,0);assert.deepEqual(writes,[]);
 items[1].color=null;for(const i of [1,2,4])entities[i].transform.setPosition(i,1,0);
 update();assert.equal(windReads,3);assert.deepEqual(writes,[[112,28,56],[448,112,28]]);assert.equal(r.stats.instanceUploadBytes,336);
 assert.deepEqual([...b.data.slice(44,48)],[1,1,1,1]);assert.equal(b.data[28+25],1);assert.equal(b.data[56+25],0);assert.equal(r.occluderRevision,2);assert.equal(r.casterRevision,2);
});
