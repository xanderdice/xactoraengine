import test from 'node:test';import assert from 'node:assert/strict';
import {half,cubeDirection,bakeCube,diffuseSH,equirectSampler,decodeHDR} from '../src/renderer/environment.js';
import {summarizeTimestamps,GPUProfiler} from '../src/gpu/profiler.js';
test('half precision encodes HDR and clamps overflow',()=>{assert.equal(half(1),0x3c00);assert.equal(half(4),0x4400);assert.equal(half(1/2**24),1);assert.equal(half(1e6),0x7bff);});
test('cube direction and prefiltered constant HDR preserve radiance across all mips',()=>{assert.deepEqual(cubeDirection(0,0,0).map(x=>x||0),[1,0,0]);const levels=bakeCube(()=>[4,2,1],8,16);assert.deepEqual(levels.map(x=>x.size),[8,4,2,1]);for(const l of levels)for(const f of l.faces)for(let i=0;i<f.length;i+=4)assert.deepEqual([...f.slice(i,i+4)],[0x4400,0x4000,0x3c00,0x3c00]);});
test('SH cosine convolution preserves constant HDR radiance',()=>{const s=diffuseSH(()=>[2,1,.5]);assert.ok(Math.abs(s[0]*.2820947918-2)<1e-4);assert.ok(Math.abs(s[4])<.01);});
test('HDR decoder and panorama sampling preserve linear RGB above one',()=>{const header=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 2\n');const b=new Uint8Array(header.length+16);b.set(header);for(let i=0;i<4;i++)b.set([128,64,32,131],header.length+i*4);const d=decodeHDR(b);assert.deepEqual(equirectSampler(d.width,d.height,d.pixels)([1,0,0]),[4,2,1]);assert.throws(()=>decodeHDR(b.slice(0,-1)),/Truncated/);});
test('timestamp intervals are nanoseconds and Hi-Z passes aggregate without inventing GPU time',()=>{const t=summarizeTimestamps(BigUint64Array.from([0n,1000000n,1500000n,2000000n,2100000n,3000000n]),['Hi-Z mip 0','Hi-Z mip 1','HDR opaque']);assert.equal(t.gpuMs,3);assert.equal(t.passes['Hi-Z pyramid'],1.5);assert.equal(t.passes['HDR opaque'],.9);assert.equal(summarizeTimestamps([2n,1n],['bad']).gpuMs,null);});
test('profiler does not allocate when feature is absent or sampling disabled',()=>{const p=new GPUProfiler({features:new Set()},{});p.interval=600;assert.equal(p.begin({},1,0),null);const q=new GPUProfiler({features:new Set(['timestamp-query'])},{});assert.equal(q.begin({},1,0),null);});
test('modern RLE RGBE scanlines decode without truncation',()=>{const header=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 8\n');const row=[2,2,0,8,136,128,136,64,136,32,136,131];const b=new Uint8Array(header.length+row.length*2);b.set(header);b.set(row,header.length);b.set(row,header.length+row.length);const d=decodeHDR(b);assert.equal(d.width,8);assert.deepEqual([...d.pixels.slice(45,48)],[4,2,1]);});

import {WeatherController,EnvironmentManager} from '../src/renderer/environment.js';
import {WindField} from '../src/renderer/wind.js';
import {World} from '../src/core/world.js';
const almost=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} != ${y}`);
test('Weather default off, timed smooth transition, paused clock and stable endpoint',()=>{
 let time=100;const w=new WeatherController(()=>time);assert.equal(w.prepare(time),null);
 w.transitionTo('overcast',{duration:10});assert.equal(w.current.sunScale,1);assert.equal(w.current.fogDensity,0);
 time=102.5;const quarter=w.prepare(time);almost(quarter.sunScale,1-.65*.15625);assert.equal(w.prepare(time),quarter);
 time=105;const mid=w.prepare(time);almost(mid.sunScale,.675);almost(mid.fogDensity,.0015);almost(mid.windScale,1.35);
 time=110;const end=w.prepare(time);assert.equal(end.sunScale,.35);assert.equal(w.progress,1);assert.equal(w.prepare(1000),end);
 w.disable();assert.equal(w.prepare(1001),null);assert.equal(w.current.sunScale,1);
});
test('Weather retarget starts at current interpolation and partial updates retain target fields',()=>{
 const w=new WeatherController();w.transitionTo('overcast',{time:0,duration:10});const mid=w.prepare(5);
 w.transitionTo({sunScale:.9},{time:5,duration:4});assert.equal(w.current,mid);almost(w.prepare(7).sunScale,(mid.sunScale+.9)/2);
 assert.equal(w.prepare(9).fogDensity,.003);assert.equal(w.current.sunScale,.9);
 w.transitionTo('mist',{time:9,duration:0});assert.equal(w.current.fogDensity,.018);assert.equal(w.progress,1);
});
test('Weather configuration validation is atomic and immutable',()=>{
 const w=new WeatherController();w.transitionTo('mist',{time:0,duration:5});w.prepare(2);const state=w.report();
 for(const x of ['unknown',{sunScale:-1},{windScale:5},{fogColor:[1,2]},{fogDensity:NaN},{bad:1}])assert.throws(()=>w.transitionTo(x,{time:3}));
 assert.throws(()=>w.transitionTo('clear',{duration:-1}));assert.deepEqual(w.report(),state);
 const c=[.1,.2,.3];w.transitionTo({fogColor:c},{duration:0});c[0]=1;assert.equal(w.current.fogColor[0],.1);assert.ok(Object.isFrozen(w.current.fogColor));
});
test('Weather scales prepared global/local/turbulent wind consistently and restores base settings',()=>{
 const world=new World(),wind=new WindField(world),zone=world.createActant();wind.createZone(zone,{velocity:[1,2,0],radius:10});
 const base=wind.configure({enabled:true,velocity:[2,0,0],gust:.4,period:6,turbulence:.3});wind.prepare(2);const a=wind.sample([0,0,0]),speed=wind.maxSpeed;
 wind.prepare(2,1.7);const b=wind.sample([0,0,0]);b.forEach((v,i)=>almost(v,a[i]*1.7));almost(wind.maxSpeed,speed*1.7);almost(wind.gpuData[16],1.7);assert.equal(wind.settings,base);
 wind.prepare(2,0);assert.deepEqual(wind.sample([0,0,0]),[0,0,0]);assert.equal(wind.gpuLength,12);assert.equal(wind.maxSpeed,0);
 wind.prepare(2);assert.deepEqual(wind.sample([0,0,0]),a);assert.throws(()=>wind.prepare(2,-1));
});
test('Weather IBL scaling reuses existing uniform and never rebakes a stable cube',()=>{
 const weather=new WeatherController();weather.transitionTo('overcast',{duration:0});let writes=0;
 const env={weather,enabled:true,intensity:2,background:true,dirty:false,size:32,residentSize:32,levels:6,data:new Float32Array(40),allocate(){assert.fail('Unexpected cubemap rebake');},device:{queue:{writeBuffer(){writes++;}}}};
 EnvironmentManager.prototype.prepare.call(env);almost(env.data[36],1.3);assert.equal(env.data[37],5);weather.disable();EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[36],2);assert.equal(writes,2);
});

import {prepareLocalProbes} from '../src/renderer/environment.js';
import {Resources} from '../src/gpu/resources.js';
test('local probes: bounded authored SH and prefiltered cubes, independent channels and atomic validation',()=>{
 const sh=diffuseSH(()=>[2,1,.5]),cube=bakeCube(()=>[4,2,1],4,8),p={center:[10000,0,0],halfExtent:[4,5,6],blendDistance:1,sh,reflection:cube};
 const prepared=prepareLocalProbes([p]);assert.equal(prepared[0].sh[0],sh[0]);assert.notEqual(prepared[0].sh,sh);assert.notEqual(prepared[0].reflection[0].faces[0],cube[0].faces[0]);
 for(const bad of [{...p,center:[0,NaN,0]},{...p,blendDistance:5},{...p,sh:new Float32Array(35)},{...p,reflection:cube.slice(1,2)},{...p,sh:null,reflection:null}])assert.throws(()=>prepareLocalProbes([bad]));assert.throws(()=>prepareLocalProbes(Array(5).fill(p)));
});
test('local reflection allocation shares cube array, respects budget, releases and rebases SH data',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
 const world=new World(),writes=[],uploads=[],device={limits:{maxTextureArrayLayers:24},queue:{writeTexture:(dst,data)=>uploads.push([dst.origin[2],data.length]),writeBuffer:(b,o,d)=>{assert.ok(o+d.byteLength<=b.size);writes.push([o,d.byteLength]);}},createBuffer:({size})=>({size,destroy(){}}),createTexture:d=>({d,createView:v=>v,destroy(){}}),createSampler:()=>({})};
 const r={world,device,resources:new Resources(device)},env=new EnvironmentManager(r);env.size=4;env.enabled=true;env.prepare();const baseline=r.resources.bytes,baseCube=env.bytes;assert.equal(env.view.dimension,'cube-array');
 const p={center:[10000,0,0],halfExtent:[4,4,4],blendDistance:1,sh:diffuseSH(()=>[1,0,0]),reflection:bakeCube(()=>[0,1,0],4,8)};
 env.setProbes([p]);env.prepare();assert.equal(env.data[40],1);assert.equal(env.data[44],10000);assert.equal(env.data[88],1);assert.equal(env.data[89],1);assert.equal(env.bytes,baseCube*2);assert.equal(r.resources.bytes,baseline+baseCube);
 const rev=env.revision;writes.length=0;env.prepare();assert.deepEqual(writes,[[0,160]]);world.rebaseOrigin(10000,0);env.prepare();assert.equal(env.data[44],0);assert.equal(env.revision,rev);
 env.setProbes([]);env.prepare();assert.equal(r.resources.bytes,baseline);assert.equal(env.data[40],0);assert.equal(env.inspectProbes().reflectionBytes,0);
 r.resourcePolicy={plan:{trackedTarget:baseline+baseCube}};env.setProbes([p]);env.prepare();assert.equal(env.inspectProbes().reflectionFallback,1);assert.equal(env.data[88],1);assert.equal(env.data[89],0);assert.equal(r.resources.bytes,baseline);
 env.enabled=false;env.prepare();assert.equal(env.data[40],0);assert.equal(env.inspectProbes().diffuse,0);r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('baked SH probe guard shares lighting context, restores without cube work or idle probe writes',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
 const world=new World(),writes=[],device={queue:{writeTexture(){},writeBuffer:(b,o,d)=>writes.push([o,d.byteLength])},createBuffer:({size})=>({size,destroy(){}}),createTexture:d=>({d,createView:v=>v,destroy(){}}),createSampler:()=>({})};
 const r={world,device,resources:new Resources(device),bakingLights:'autobake',shadows:{strength:1}},env=r.environment=new EnvironmentManager(r);env.enabled=true;env.size=1;env.prepare();
 const sun=world.createActant().addComponent('light',{type:'directional',color:[1,1,1],direction:[0,-1,0],intensity:2});
 const dynamic=world.createActant().addComponent('light',{type:'point',bakeMode:'dynamic',intensity:1});
 const p={center:[0,0,0],halfExtent:[4,4,4],blendDistance:1,sh:diffuseSH(()=>[1,0,0])};
 env.setProbes([p],{baked:true});env.prepare();const baseline=env.data.slice(40),rev=env.revision,bytes=r.resources.bytes;
 assert.equal(env.data[40],1);assert.equal(env.inspectProbes().bakedValid,true);
 writes.length=0;dynamic.intensity=3;env.prepare();assert.deepEqual(writes,[[0,160]]);
 sun.intensity=3;writes.length=0;env.prepare();assert.equal(env.data[40],0);assert.equal(env.inspectProbes().diffuse,0);assert.equal(env.inspectProbes().bakedValid,false);assert.deepEqual(writes,[[160,784],[0,160]]);
 writes.length=0;env.prepare();assert.deepEqual(writes,[[0,160]]);
 sun.intensity=2;env.prepare();assert.deepEqual(env.data.slice(40),baseline);assert.equal(env.inspectProbes().bakedValid,true);
 r.bakingLights='off';env.prepare();assert.equal(env.data[40],0);r.bakingLights='autobake';env.prepare();assert.deepEqual(env.data.slice(40),baseline);
 env.weather.transitionTo('overcast',{duration:0});env.prepare();assert.equal(env.data[40],0);env.weather.disable();env.prepare();assert.deepEqual(env.data.slice(40),baseline);
 assert.throws(()=>env.setProbes([{...p,reflection:bakeCube(()=>[1,1,1],1)}],{baked:true}),/SH only/);assert.equal(env.inspectProbes().bakedValid,true);
 assert.equal(env.revision,rev);assert.equal(r.resources.bytes,bytes);
 env.enabled=false;env.prepare();assert.equal(env.data[40],0);assert.throws(()=>env.setProbes([p],{baked:true}),/Enable environment/);env.enabled=true;env.prepare();assert.deepEqual(env.data.slice(40),baseline);
 env.setProbes([p]);sun.intensity=4;env.prepare();assert.equal(env.data[40],1);assert.equal(env.inspectProbes().bakedValid,undefined);
 env.setProbes([]);env.prepare();assert.equal(env.data[40],0);r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('Wetness uses the existing clock and SH padding without new allocations or writes',()=>{
 let time=0;const weather=new WeatherController(()=>time);weather.transitionTo('wet',{duration:10});time=5;assert.equal(weather.prepare(time).wetness,.5);assert.equal(weather.prepare(time).wetness,.5);
 const before=weather.report();for(const wetness of [-1,2,NaN])assert.throws(()=>weather.transitionTo({wetness}));assert.deepEqual(weather.report(),before);
 weather.transitionTo({wetness:0},{duration:10});time=10;assert.equal(weather.prepare(time).wetness,.25);
 const writes=[],env={weather,enabled:false,background:false,intensity:1,dirty:false,size:1,residentSize:1,levels:1,data:new Float32Array(40),allocate(){assert.fail('Unexpected cube allocation');},device:{queue:{writeBuffer(_buffer,offset,data){writes.push([offset,data.byteLength]);}}}};
 EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[3],.25);assert.equal(env.data[36],0);weather.disable();EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[3],0);assert.deepEqual(writes,[[0,160],[0,160]]);
});

test('Rain intensity shares the weather clock, validates and clears independently of wetness',()=>{
 const w=new WeatherController();w.transitionTo('rain',{time:0,duration:10});assert.equal(w.prepare(5).rain,.5);assert.equal(w.current.wetness,.5);assert.equal(w.prepare(10).rain,1);
 const state=w.report();for(const rain of [-1,2,NaN])assert.throws(()=>w.transitionTo({rain}));assert.deepEqual(w.report(),state);
 w.transitionTo({rain:0},{time:10,duration:2});assert.equal(w.prepare(11).rain,.5);assert.equal(w.prepare(12).rain,0);assert.equal(w.current.wetness,1);w.disable();assert.equal(w.prepare(13),null);
});


test('Standing water follows the existing weather transition and drains independently of rain',()=>{
 const w=new WeatherController();w.transitionTo('rain',{time:0,duration:10});assert.equal(w.prepare(5).puddles,.5);assert.equal(w.prepare(10).puddles,1);
 const state=w.report();for(const puddles of [-1,2,NaN,Infinity])assert.throws(()=>w.transitionTo({puddles}));assert.deepEqual(w.report(),state);
 w.transitionTo({rain:0},{time:10,duration:2});assert.equal(w.prepare(12).rain,0);assert.equal(w.current.puddles,1);assert.equal(w.current.wetness,1);
 w.transitionTo({puddles:0},{time:12,duration:10});assert.equal(w.prepare(17).puddles,.5);assert.equal(w.current.wetness,1);assert.equal(w.prepare(22).puddles,0);
 w.transitionTo('puddles',{time:22,duration:0});assert.equal(w.current.rain,0);assert.equal(w.current.wetness,1);assert.equal(w.current.puddles,1);w.transitionTo('clear',{time:22,duration:0});assert.equal(w.current.puddles,0);
});

test('Standing water uses a second unused SH alpha word and the existing upload',()=>{
 const weather=new WeatherController(),writes=[],env={weather,enabled:false,background:false,intensity:1,dirty:false,size:1,residentSize:1,levels:1,data:new Float32Array(40),allocate(){assert.fail('Unexpected allocation');},device:{queue:{writeBuffer(_buffer,offset,data){writes.push([offset,data.byteLength]);}}}};
 env.data[4]=.125;env.data[5]=.25;env.data[6]=.5;weather.transitionTo('puddles',{duration:0});EnvironmentManager.prototype.prepare.call(env);assert.deepEqual([...env.data.subarray(3,8)],[1,.125,.25,.5,1]);
 weather.disable();EnvironmentManager.prototype.prepare.call(env);assert.deepEqual([...env.data.subarray(3,8)],[0,.125,.25,.5,0]);assert.deepEqual(writes,[[0,160],[0,160]]);
});

test('Snowfall and surface cover transition independently and reuse SH alpha with IBL off',()=>{
 const weather=new WeatherController(),writes=[],env={weather,enabled:false,background:false,intensity:1,dirty:false,size:1,residentSize:1,levels:1,data:new Float32Array(40),allocate(){assert.fail('Unexpected allocation');},device:{queue:{writeBuffer(_b,o,d){writes.push([o,d.byteLength]);}}}};
 weather.transitionTo('snow',{duration:10,time:0});assert.equal(weather.prepare(5).snow,.5);assert.equal(weather.current.snowCover,.5);env.data[8]=.125;EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[11],.5);assert.equal(env.data[8],.125);
 weather.prepare(10);weather.transitionTo({snow:0},{time:10,duration:2});assert.equal(weather.prepare(12).snow,0);assert.equal(weather.current.snowCover,1);
 const saved=weather.report();for(const k of ['snow','snowCover'])for(const v of [-1,2,NaN])assert.throws(()=>weather.transitionTo({[k]:v}));assert.deepEqual(weather.report(),saved);
 weather.transitionTo({snowCover:0},{time:12,duration:10});weather.prepare(17);EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[11],.5);weather.disable();EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[11],0);assert.deepEqual(writes,[[0,160],[0,160],[0,160]]);
});

test('Cloud coverage and bounded drift use the weather clock and existing SH upload',()=>{
 const weather=new WeatherController(),writes=[],env={weather,enabled:false,background:false,intensity:1,dirty:false,size:1,residentSize:1,levels:1,data:new Float32Array(40),allocate(){assert.fail('Unexpected allocation');},device:{queue:{writeBuffer(_b,o,d){writes.push([o,d.byteLength]);}}}};
 weather.transitionTo({clouds:1},{time:0,duration:10});weather.prepare(5);env.data[12]=.125;env.data[16]=.25;EnvironmentManager.prototype.prepare.call(env);almost(env.data[15],.5);almost(env.data[19],.4);assert.equal(env.data[12],.125);assert.equal(env.data[16],.25);
 weather.prepare(3205);EnvironmentManager.prototype.prepare.call(env);almost(env.data[15],1);almost(env.data[19],.4);
 const state=weather.report();for(const clouds of [-1,2,NaN,Infinity])assert.throws(()=>weather.transitionTo({clouds}));assert.deepEqual(weather.report(),state);
 weather.transitionTo('clouds',{duration:0,time:3205});almost(weather.current.clouds,.65);assert.equal(weather.current.sunScale,1);weather.disable();EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[15],0);assert.equal(env.data[19],0);assert.deepEqual(writes,[[0,160],[0,160],[0,160]]);
});

test('Water world phase uses existing SH alpha and bounded origin, preserving RGB and upload size',()=>{
 const world=new World(),weather=new WeatherController(),writes=[],env={r:{world},weather,enabled:false,background:false,intensity:1,dirty:false,size:1,residentSize:1,levels:1,data:new Float32Array(40),allocate(){assert.fail('Unexpected allocation');},device:{queue:{writeBuffer(_b,o,d){writes.push([o,d.byteLength]);}}}};
 env.data[20]=.125;env.data[24]=.25;world.rebaseOrigin(1000003,-2000005);EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[23],1000003%16);assert.equal(env.data[27],-2000005%16);assert.equal(env.data[20],.125);assert.equal(env.data[24],.25);
 world.rebaseOrigin(-1000003,2000005);EnvironmentManager.prototype.prepare.call(env);assert.equal(env.data[23],0);assert.equal(env.data[27],0);assert.deepEqual(writes,[[0,160],[0,160]]);
});

test('GPU profiler exposes completion for the exact asynchronous frame and reports map failure',async()=>{
 const p=new GPUProfiler({features:new Set(['timestamp-query'])},{});globalThis.GPUMapMode={READ:1};
 let finish,unmapped=0;p.read={mapAsync:()=>new Promise(resolve=>finish=resolve),getMappedRange:()=>BigUint64Array.from([0n,2000000n]).buffer,unmap(){unmapped++;}};
 p.submitted({labels:['opaque'],frame:7,now:5,truncated:false});assert.equal(p.pending,true);assert.equal(p.sample,null);finish();await p.completion;
 assert.equal(p.pending,false);assert.equal(p.sample.frame,7);assert.equal(p.sample.gpuMs,2);assert.equal(unmapped,1);
 p.read.mapAsync=()=>Promise.reject(Error('test map failure'));p.submitted({labels:['opaque'],frame:8,now:6});await p.completion;assert.equal(p.pending,false);assert.equal(p.error,'test map failure');assert.equal(p.sample.frame,7);
});

test('IBL profile inheritance and roughness-preserving derivative selection',async()=>{
 const {iblSize,selectIBLCube}=await import('../src/renderer/environment.js');const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');
 const policy=new ResourcePolicy({bytes:0},4);policy.configure('performance');assert.equal(iblSize('global',policy),32);policy.configure('realistic');assert.equal(iblSize('global',policy),128);assert.equal(iblSize('balanced',policy),64);assert.equal(iblSize('manual',policy,32),32);assert.throws(()=>iblSize('manual',policy,48));
 const cube=bakeCube(()=>[4,2,1],8,8);for(const size of [2,4,8]){const result=selectIBLCube(cube,size);assert.deepEqual(result,bakeCube(()=>[4,2,1],size,8));}assert.equal(selectIBLCube(cube,8),cube);
});


test('static daylight scattering is finite, directional and warms the solar path near the horizon',async()=>{
 const {daylightSky,atmosphereFields}=await import('../src/renderer/environment.js');
 const settings=Object.fromEntries(Object.entries(atmosphereFields).map(([k,v])=>[k,v.value]));
 const sample=daylightSky(settings),theta=settings.sunElevation*Math.PI/180;
 const sun=sample([0,Math.sin(theta),Math.cos(theta)]),away=sample([0,Math.sin(theta),-Math.cos(theta)]);
 assert.ok(sun.reduce((n,v)=>n+v,0)>away.reduce((n,v)=>n+v,0));
 const noon=daylightSky({...settings,sunElevation:90})([0,-1,0]);
 const low=daylightSky({...settings,sunElevation:5})([0,-1,0]);
 assert.ok(low[0]/low[2]>noon[0]/noon[2]);
 for(const elevation of [5,35,90])for(const turbidity of [1,8]){
  const sky=daylightSky({...settings,sunElevation:elevation,turbidity});
  for(let i=0;i<6;i++)assert.ok(sky(cubeDirection(i,0,0)).every(v=>Number.isFinite(v)&&v>=0&&v<=65504));
 }
 const {sceneSettings}=await import('../src/core/scene-settings.js');
 assert.equal(sceneSettings().environment.atmosphere.enabled,false);
 assert.throws(()=>sceneSettings({environment:{atmosphere:{sunElevation:0}}}),/Invalid scene setting/);
});

test('atmosphere reuses existing source and bake lifecycle; repeated settings do not invalidate IBL',()=>{
 const r={world:new World(),device:{queue:{writeTexture(){},writeBuffer(){}},createBuffer:()=>({destroy(){}}),createTexture:()=>({createView(){return {};},destroy(){}}),createSampler:()=>({})}};
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};r.resources=new Resources(r.device);
 const env=new EnvironmentManager(r);env.enabled=true;env.size=4;env.prepare();const previous=env.source;
 const revision=env.revision,bytes=r.resources.bytes;
 env.configureAtmosphere({enabled:true});env.prepare();assert.notEqual(env.source,previous);assert.equal(env.source,env.proceduralSource);assert.equal(env.revision,revision+1);assert.equal(r.resources.bytes,bytes);
 const sky=env.source;env.configureAtmosphere({enabled:true});env.prepare();assert.equal(env.source,sky);assert.equal(env.revision,revision+1);
 env.configureAtmosphere({enabled:false});env.prepare();assert.equal(env.source,previous);assert.equal(env.revision,revision+2);
 assert.throws(()=>env.configureAtmosphere({enabled:true,turbidity:99}),/Invalid atmosphere/);assert.equal(env.source,previous);r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('atmosphere processing and appearance are orthogonal; legacy authored skies keep their values',async()=>{
 const {readAtmosphere,atmosphereProcessing,atmosphereVisual}=await import('../src/renderer/environment.js');
 const {sceneSettings}=await import('../src/core/scene-settings.js');
 const normal=readAtmosphere({enabled:true,visualPreset:'normal',qualityPreset:'performance'});
 const cinema=readAtmosphere({...normal,visualPreset:'cinematic'});
 assert.equal(normal.sunSource,'directional');assert.equal(normal.hazeEnabled,true);
 assert.deepEqual(atmosphereProcessing(normal),atmosphereProcessing(cinema));
 assert.ok(atmosphereVisual(cinema).hazeDensity>atmosphereVisual(normal).hazeDensity);
 for(const [qualityPreset,samples,hz] of [['performance',16,.5],['balanced',32,1],['realistic',64,2],['manual',64,1]]){
  const settings=readAtmosphere({...cinema,qualityPreset});assert.deepEqual(atmosphereProcessing(settings),{samples,hz});assert.deepEqual(atmosphereVisual(settings),atmosphereVisual(cinema));
 }
 assert.equal(atmosphereProcessing(readAtmosphere({...normal,qualityPreset:'global'}),{plan:{animationPreset:'performance'}}).samples,16);
 assert.equal(atmosphereProcessing(readAtmosphere({...normal,qualityPreset:'auto'}),{memoryHint:2}).samples,16);
 const old=sceneSettings({environment:{atmosphere:{enabled:true,sunElevation:23,sunAzimuth:-12,turbidity:3,groundAlbedo:.4}}}).environment.atmosphere;
 assert.equal(old.sunSource,'manual');assert.equal(old.visualPreset,'manual');assert.equal(old.qualityPreset,'manual');assert.equal(old.bakeSamples,64);assert.equal(old.hazeEnabled,false);
 assert.equal(old.turbidity,3);assert.equal(old.sunElevation,23);assert.equal(old.groundAlbedo,.4);assert.deepEqual(sceneSettings({environment:{atmosphere:old}}).environment.atmosphere,old);
 for(const patch of [{sunSource:'bad'},{visualPreset:'performance'},{qualityPreset:'cinematic'},{anisotropy:1},{hazeDensity:-1},{updateHz:0},{rayleigh:null},{bakeSamples:12}])assert.throws(()=>readAtmosphere({...normal,...patch}),/Invalid atmosphere/);
});

test('linked atmosphere follows ray direction and radiance, coalesces updates, preserves independent environment sources',()=>{
 const r={world:new World(),device:{queue:{writeTexture(){},writeBuffer(){}},createBuffer:()=>({destroy(){}}),createTexture:()=>({createView(){return {};},destroy(){}}),createSampler:()=>({})}};
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};r.resources=new Resources(r.device);
 const env=new EnvironmentManager(r);env.enabled=true;env.size=4;
 const settings={enabled:true,sunSource:'directional',qualityPreset:'performance',visualPreset:'normal'};
 env.configureAtmosphere(settings);
 const direction=[0,-Math.SQRT1_2,-Math.SQRT1_2],white=[1,1,1];
 env.syncAtmosphereSun(direction,white,1,0);env.prepare();
 const first=env.proceduralSource,revision=env.revision,bytes=r.resources.bytes;
 assert.ok(first([0,Math.SQRT1_2,Math.SQRT1_2]).reduce((a,b)=>a+b)>first([0,Math.SQRT1_2,-Math.SQRT1_2]).reduce((a,b)=>a+b));
 assert.equal(env.atmosphereMedium.density,.002);assert.equal(env.atmosphereMedium.anisotropy,.76);
 env.syncAtmosphereSun([0,-1,0],white,1,100);env.prepare();assert.equal(env.source,first);assert.equal(env.revision,revision);
 env.syncAtmosphereSun([0,-1,0],white,1,2000);env.prepare();assert.notEqual(env.source,first);assert.equal(env.revision,revision+1);assert.equal(r.resources.bytes,bytes);
 const second=env.source;env.syncAtmosphereSun([0,-1,0],white,1,4000);env.prepare();assert.equal(env.source,second);assert.equal(env.revision,revision+1);
 env.configureAtmosphere({...settings,qualityPreset:'realistic'});assert.equal(env.source,second);assert.equal(env.atmosphereMedium.density,.002);
 env.syncAtmosphereSun([0,-1,0],[1,.5,.25],2,5000);const warm=env.source([0,1,0]);const cool=second([0,1,0]);almost(warm[0],2*cool[0]);almost(warm[1],cool[1]);almost(warm[2],.5*cool[2]);
 const independent=()=>[1,2,3];env.source=independent;env.dirty=false;env.syncAtmosphereSun([0,-1,0],white,1,6000);assert.equal(env.source,independent);assert.equal(env.dirty,false);
 env.syncAtmosphereSun(null,null,null,6001);assert.equal(env.atmosphereSun,null);assert.equal(env.source,independent);
 env.configureAtmosphere({...settings,sunSource:'manual',hazeEnabled:false});const manual=env.proceduralSource;env.syncAtmosphereSun(direction,white,10,9000);assert.equal(env.proceduralSource,manual);assert.equal(env.atmosphereMedium,null);
 env.configureAtmosphere({...settings,enabled:false});assert.equal(env.atmosphereMedium,null);r.resources.dispose();assert.equal(r.resources.bytes,0);
});


test('haze and inactive manual parameters preserve the linked sky and IBL revision',()=>{
 const r={world:new World(),device:{queue:{writeTexture(){},writeBuffer(){}},createBuffer:()=>({destroy(){}}),createTexture:()=>({createView(){return {};},destroy(){}}),createSampler:()=>({})}};
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};r.resources=new Resources(r.device);
 const env=new EnvironmentManager(r);env.enabled=true;env.size=4;
 const settings={enabled:true,sunSource:'directional',visualPreset:'normal',qualityPreset:'performance'};
 env.configureAtmosphere(settings);env.syncAtmosphereSun([0,-1,0],[1,.9,.8],2,0);env.prepare();
 const source=env.source,solar=env.atmosphereSun,revision=env.revision,bytes=r.resources.bytes;
 env.configureAtmosphere({...settings,hazeEnabled:false});env.prepare();
 assert.equal(env.atmosphereMedium,null);assert.equal(env.source,source);assert.equal(env.revision,revision);assert.equal(env.atmosphereSun,solar);
 env.configureAtmosphere({...settings,hazeDensity:.7,turbidity:7,sunAzimuth:42});env.prepare();
 assert.equal(env.atmosphereMedium.density,.002);assert.equal(env.source,source);assert.equal(env.revision,revision);assert.equal(env.atmosphereSun,solar);
 env.configureAtmosphere({...settings,visualPreset:'cinematic'});env.prepare();
 assert.notEqual(env.source,source);assert.equal(env.revision,revision+1);assert.equal(env.atmosphereSun,solar);assert.equal(env.atmosphereMedium.density,.006);assert.equal(r.resources.bytes,bytes);
 r.resources.dispose();assert.equal(r.resources.bytes,0);
});
