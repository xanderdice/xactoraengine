import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bakePlanar,bakeMeshUV2,boxBakeGeometry} from '../tools/lightmap-baker.js';
import {decodeBakedFloor,floorLightmapSettings} from '../editor/audits/baked-floor.js';
import {BAKE_SCENES,cityBuildings,seededCityRandom,floorUV2} from '../editor/audits/bake-layout.js';
import {boxGeometry} from '../src/renderer/geometry.js';
const sun={direction:[-1,-1,0],color:[1,1,1],intensity:3},wall={pos:[-1,1,0],scale:[.2,2,3],color:[.8,0,0,1]};
const bake=(boxes,overrides={})=>bakePlanar({geometry:boxBakeGeometry(boxes),center:[0,0,0],size:[1,1],width:4,samples:256,sun,sky:()=>[0,0,0],...overrides});
test('unoccluded constant sky integrates to pi radiance, direct sunlight is never baked',()=>{const r=bake([],{sky:()=>[.2,.4,.8]});assert.equal(r.hitRays,0);assert.equal(r.bounceRays,0);for(let i=0;i<r.rgb.length;i++)assert.ok(Math.abs(r.rgb[i]-Math.PI*[.2,.4,.8][i%3])<1e-6);assert.ok(r.bounce.every(x=>x===0));});
test('red wall reflects actual solar energy, black wall absorbs, blocker prevents the bounce',()=>{const red=bake([wall]),black=bake([{...wall,color:[0,0,0,1]}]);assert.ok(red.bounceRays>0);assert.ok(red.rgb.some(x=>x>0));assert.ok(red.rgb.every((x,i)=>i%3===0||x===0));assert.ok(black.rgb.every(x=>x===0));const blocked=bake([wall,{pos:[0,3,0],scale:[8,.2,8],color:[0,0,0,1]}]);assert.ok(blocked.rgb.reduce((a,b)=>a+b,0)<red.rgb.reduce((a,b)=>a+b,0)*.1);assert.deepEqual(bake([wall]).rgb,red.rgb);});
test('opaque geometry reduces sky irradiance',()=>{const open=bake([],{sky:()=>[1,1,1]}),covered=bake([{pos:[0,.5,0],scale:[3,.1,3],color:[0,0,0,1]}],{sky:()=>[1,1,1]});assert.ok(covered.hitRays>0);assert.ok(covered.rgb.every((v,i)=>v<open.rgb[i]));});
test('bake layout deterministic and matches top UV coordinates',()=>{const rand=seededCityRandom(),a=[...cityBuildings(rand)],b=[...cityBuildings()];assert.equal(a.length,2552);assert.deepEqual(a,b);const g=floorUV2(boxGeometry());for(let i=8;i<12;i++)assert.deepEqual([...g.uv2.slice(i*2,i*2+2)],[...g.vertices.slice(i*8+6,i*8+8)]);});
test('shipped atlases decode, finite and nonuniform, bad payload rejected',async()=>{for(const [name,c] of Object.entries(BAKE_SCENES)){const bytes=await readFile(new URL(`../editor/audits/assets/${name}-irradiance.bin`,import.meta.url)),buf=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),d=decodeBakedFloor(buf,c.resolution);assert.ok(d.rgb.some((v,i)=>i>3&&v!==d.rgb[i%3]));assert.throws(()=>decodeBakedFloor(buf.slice(0,-1),c.resolution));new DataView(buf).setFloat32(8,NaN,true);assert.throws(()=>decodeBakedFloor(buf,c.resolution));}});
test('demo bake toggles, falls back when lighting changes and releases its owned assets',async()=>{
 const {installBakedFloor}=await import('../editor/audits/baked-floor.js'),bytes=await readFile(new URL('../editor/audits/assets/lighting-irradiance.bin',import.meta.url));
 const oldFetch=globalThis.fetch;globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
 const released=[],materials=new Set(),meshes=new Set(),r={materials,meshes,resources:{release:x=>released.push(x)},createMesh(g){const m={vertex:{},index:{},uv2:{},g};meshes.add(m);return m;},createLightmap(){return {};},async createLightmappedMaterial(o){const m={buffer:{},o,intensity:o.lightmap.intensity,blend:o.lightmap.blend};materials.add(m);return m;},setLightmapIntensity(m,v){m.intensity=v;},setLightmapBlend(m,v){m.blend=v;},releaseTexture:t=>released.push(t)};
 const mesh={},material={},preview={checked:true},strength={value:'1'},message={},actant={current:{mesh,material},updateComponent(_,v){this.current=v;}};let compatible=true;
 try{const b=installBakedFloor({renderer:r,actant,mesh,material,options:{roughness:.85},scene:'lighting',config:BAKE_SCENES.lighting,preview,strength,compatible:()=>compatible,message});await b.apply();assert.equal(b.report().active,true);const first=actant.current.material;assert.equal(first.intensity,1);assert.equal(first.blend,.8);strength.value='0';strength.oninput();assert.equal(actant.current.material,material);assert.equal(b.report().active,false);strength.value='.5';strength.oninput();assert.equal(actant.current.material,first);assert.equal(first.blend,.4);strength.value='2';strength.oninput();assert.equal(first.blend,.8);assert.equal(first.intensity,2);compatible=false;b.sync();assert.equal(actant.current.material,material);assert.equal(b.report().prepared,true);compatible=true;b.sync();assert.equal(actant.current.material,first);preview.checked=false;await b.apply();assert.equal(actant.current.material,material);assert.equal(materials.size,0);assert.equal(meshes.size,0);assert.equal(released.length,5);}finally{globalThis.fetch=oldFetch;}
});


test('demo GI slider zero is ambient, normal blends rather than adds, high boosts only bake',()=>{
 assert.deepEqual(floorLightmapSettings(0),{intensity:1,blend:0});assert.deepEqual(floorLightmapSettings(.5),{intensity:1,blend:.4});assert.deepEqual(floorLightmapSettings(1),{intensity:1,blend:.8});assert.deepEqual(floorLightmapSettings(2),{intensity:2,blend:.8});assert.throws(()=>floorLightmapSettings(NaN));
});
test('secondary visible sky reflects from colored surfaces without sun, respects blockers and albedo',()=>{
 const settings={sky:()=>[1,1,1],sun:{...sun,intensity:0},skyBounce:true},red=bake([wall],settings),black=bake([{...wall,color:[0,0,0,1]}],settings),old=bake([wall],{...settings,skyBounce:false});
 assert.ok(old.bounce.every(v=>v===0));assert.ok(red.skyBounceVisible>0);assert.ok(red.rgb.some((v,i)=>i%3===0&&v>old.rgb[i]));assert.ok(red.bounce.every((v,i)=>i%3===0||v===0));assert.ok(black.bounce.every(v=>v===0));assert.deepEqual(red.rgb,bake([wall],settings).rgb);
 const covered=bake([wall,{pos:[0,3,0],scale:[8,.2,8],color:[0,0,0,1]}],settings);assert.ok(covered.bounce.reduce((a,b)=>a+b,0)<red.bounce.reduce((a,b)=>a+b,0));
});

test('atlas packer: deterministic independent chart placement, edge dilation and bounded admission',async()=>{
 const {packLightmapAtlas}=await import('../tools/lightmap-baker.js');const red={width:2,height:2,rgb:new Float32Array([1,0,0,2,0,0,3,0,0,4,0,0])},green={width:1,height:2,rgb:new Float32Array([0,1,0,0,2,0])};
 const a=packLightmapAtlas([red,green],{width:8,height:4});assert.deepEqual(a,packLightmapAtlas([red,green],{width:8,height:4}));assert.equal(a.gpuBytes,256);assert.equal(a.usedTexels,28);assert.deepEqual(a.placements.map(p=>p.rect),[[.25,.5,.125,.25],[.125,.5,.625,.25]]);
 const texel=(x,y)=>[...a.rgb.slice((y*8+x)*3,(y*8+x)*3+3)];assert.deepEqual(texel(0,0),[1,0,0]);assert.deepEqual(texel(3,3),[4,0,0]);assert.deepEqual(texel(4,0),[0,1,0]);assert.deepEqual(texel(6,3),[0,2,0]);assert.throws(()=>packLightmapAtlas([red,green],{width:4,height:4}),/full/);assert.throws(()=>packLightmapAtlas([red],{width:4,maxBytes:10}),/budget/);
});

test('paused scene audit temporarily enables a disabled bake, compares HDR and releases temporary assets',async()=>{
 const {installBakedFloor}=await import('../editor/audits/baked-floor.js'),bytes=await readFile(new URL('../editor/audits/assets/lighting-irradiance.bin',import.meta.url));
 const oldFetch=globalThis.fetch;globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
 const mesh={},material={},preview={checked:false},strength={value:'2'},message={},actant={current:{mesh,material},updateComponent(_,v){this.current=v;}};
 const materials=new Set(),meshes=new Set(),released=[];
 const r={bakingLights:'autobake',materials,meshes,resources:{release:x=>released.push(x)},createMesh(){const m={vertex:{},index:{},uv2:{}};meshes.add(m);return m;},createLightmap(){return {bytes:32768};},async createLightmappedMaterial(){const m={buffer:{}};materials.add(m);return m;},setLightmapIntensity(){},setLightmapBlend(){},releaseTexture:t=>released.push(t),device:{pushErrorScope(){},async popErrorScope(){return null;},queue:{async onSubmittedWorkDone(){}}},stats:{drawCalls:1,dispatches:1},render(){},async readHDR(){return Uint16Array.of(actant.current.material===material?1:2,0,0,1);}};
 try{const b=installBakedFloor({renderer:r,actant,mesh,material,options:{},scene:'lighting',config:BAKE_SCENES.lighting,preview,strength,compatible:()=>true,message});
 const result=await b.compare({});assert.equal(result.temporary,true);assert.equal(result.changedPixels,1);assert.equal(result.restoreChannels,0);assert.equal(result.state.active,true);assert.equal(result.restoredState.requested,false);assert.equal(result.restoredState.prepared,false);assert.equal(strength.value,'2');assert.equal(actant.current.material,material);assert.equal(meshes.size,0);assert.equal(materials.size,0);assert.equal(released.length,5);
 r.bakingLights='off';assert.ok((await b.compare({})).skipped);assert.equal(materials.size,0);
 }finally{globalThis.fetch=oldFetch;}
});


test('shipped irradiance atlases pass RGB9E5 error budget without expanding GPU payload',async()=>{
 const {packLightmapRGB9E5}=await import('../src/gpu/textures.js');
 for(const [name,c] of Object.entries(BAKE_SCENES)){
  const bytes=await readFile(new URL(`../editor/audits/assets/${name}-irradiance.bin`,import.meta.url)),{rgb}=decodeBakedFloor(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),c.resolution);
  const packed=packLightmapRGB9E5(rgb);assert.ok(packed);assert.equal(packed.byteLength,c.resolution**2*4);
  const view=new DataView(packed.buffer);for(let i=0;i<rgb.length;i+=3){const v=view.getUint32(i/3*4,true),step=2**((v>>>27)-24);for(let k=0;k<3;k++)assert.ok(Math.abs(((v>>>(k*9))&511)*step-rgb[i+k])<=Math.max(.0005,rgb[i+k]*.01));}
 }
});

test('opt-in direct irradiance adds actual static sun visibility, legacy indirect unchanged',()=>{
 const open=bake([],{includeDirect:true}),old=bake([]),blocked=bake([{pos:[0,1,0],scale:[8,.1,8],color:[0,0,0,1]}],{includeDirect:true});
 assert.equal(open.directVisible,16);assert.equal(blocked.directVisible,0);assert.ok(blocked.direct.every(v=>v===0));assert.equal(old.direct,undefined);
 for(let i=0;i<open.rgb.length;i++){assert.ok(Math.abs(open.direct[i]-3/Math.sqrt(2))<1e-6);assert.equal(open.rgb[i],open.direct[i]);}
 const below=bake([],{includeDirect:true,sun:{...sun,direction:[0,1,0]}});assert.equal(below.directVisible,0);
});

test('offline local probe uses shared static ray visibility and independent SH/reflection payloads',async()=>{
 const {bakeLocalProbe}=await import('../tools/lightmap-baker.js');const settings={center:[0,0,0],halfExtent:[2,2,2],blendDistance:1,sun:{...sun,intensity:0},sky:()=>[2,1,.5],shSamples:256,reflectionSize:2,reflectionSamples:4};
 const open=bakeLocalProbe({...settings,geometry:boxBakeGeometry([])});assert.ok(Math.abs(open.sh[0]*.2820947918-2)<1e-4);assert.deepEqual([...open.reflection[0].faces[0].slice(0,4)],[0x4000,0x3c00,0x3800,0x3c00]);
 const covered=bakeLocalProbe({...settings,geometry:boxBakeGeometry([{pos:[0,1,0],scale:[20,.1,20],color:[0,0,0,1]}])});assert.ok(covered.sh[0]<open.sh[0]);assert.deepEqual([...covered.reflection[0].faces[2].slice(0,3)],[0,0,0]);
 const shOnly=bakeLocalProbe({...settings,geometry:boxBakeGeometry([]),includeReflection:false});assert.ok(shOnly.sh);assert.equal(shOnly.reflection,undefined);
});


test('oriented planar charts bake walls and ceilings with correct cosine and visibility',()=>{
 const geometry=boxBakeGeometry([]),axes=[[0,0,1],[0,-1,0]],sun={direction:[-1,0,0],color:[1,.5,.25],intensity:2};
 const settings={geometry,center:[0,0,0],size:[2,2],width:4,samples:64,axes,sun,sky:()=>[0,0,0],includeDirect:true};
 const wall=bakePlanar(settings);assert.equal(wall.directVisible,16);for(let i=0;i<wall.rgb.length;i++)assert.equal(wall.rgb[i],[2,1,.5][i%3]);
 const reverse=bakePlanar({...settings,axes:[[0,0,1],[0,1,0]]});assert.equal(reverse.directVisible,0);assert.ok(reverse.rgb.every(v=>v===0));
 const blocker=bakePlanar({...settings,geometry:boxBakeGeometry([{pos:[1,0,0],scale:[.2,5,5],color:[0,0,0,1]}])});assert.equal(blocker.directVisible,0);assert.ok(blocker.rgb.every(v=>v===0));
 const ceiling=bakePlanar({...settings,axes:[[1,0,0],[0,0,1]],sun:{...sun,direction:[0,1,0]}});assert.equal(ceiling.directVisible,16);
 assert.throws(()=>bakePlanar({...settings,axes:[[1,0,0],[1,0,0]]}),/orthogonal/);
 const floorSettings={...settings,sun:{...sun,direction:[0,-1,0]},sky:()=>[.1,.2,.3]};assert.deepEqual(bakePlanar({...floorSettings,axes:[[1,0,0],[0,0,-1]]}).rgb,bakePlanar({...floorSettings,axes:null}).rgb);
});

test('oriented wall receives actual red diffuse bounce from sunlit floor',()=>{
 const geometry=boxBakeGeometry([{pos:[2,-1,0],scale:[4,.2,6],color:[1,0,0,1]}]);
 const settings={geometry,center:[0,0,0],size:[1,1],width:4,samples:256,axes:[[0,0,1],[0,-1,0]],sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true};
 const b=bakePlanar(settings);assert.equal(b.directVisible,0);assert.ok(b.bounceRays>0);assert.ok(b.rgb.some(v=>v>0));assert.ok(b.rgb.every((v,i)=>i%3===0||v===0));
});

// Two joined quads, one flat, one rising at 45 degrees; independent
// vertex normals along the shared edge. Their UV2 islands share an edge.
const foldedReceiver=()=>{const vertices=[],uv2=[],indices=[];for(let f=0;f<2;f++){const n=f?[-Math.SQRT1_2,Math.SQRT1_2,0]:[0,1,0],x=f*2-2;for(const [dx,z,v] of [[0,-2,1],[0,2,0],[2,2,0],[2,-2,1]]){vertices.push(x+dx,f?dx:0,z,...n,(x+dx+2)/4,v);uv2.push((x+dx+2)/4,v);}indices.push(f*4,f*4+1,f*4+2,f*4,f*4+2,f*4+3);}return {vertices:Float32Array.from(vertices),uv2:Float32Array.from(uv2),indices:Uint16Array.from(indices)};};
const meshBake=(receiver=foldedReceiver(),settings={})=>bakeMeshUV2({receiver,geometry:boxBakeGeometry([]),width:8,samples:8,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true,...settings});
test('UV2 folded mesh rasterizes shared edges once and uses local receiving normals',()=>{const r=meshBake();assert.equal(r.coveredTexels,64);assert.equal(r.emptyTriangles,0);assert.equal(r.directVisible,64);for(let i=0;i<64;i++)for(let c=0;c<3;c++)assert.ok(Math.abs(r.rgb[i*3+c]-(i%8<4?2:Math.SQRT2))<1e-6);assert.deepEqual(meshBake(),r);const sky=meshBake(undefined,{includeDirect:false,sky:()=>[1,2,3]});for(let i=0;i<sky.rgb.length;i++)assert.ok(Math.abs(sky.rgb[i]-Math.PI*(i%3+1))<1e-6);});
test('UV2 receiver validates sampled overlaps, UV bounds, winding and degenerate charts',()=>{const g=foldedReceiver();assert.throws(()=>meshBake({...g,indices:Uint16Array.from([...g.indices,...g.indices.subarray(0,3)])}),/Overlapping/);const bad=g.uv2.slice();bad[0]=-1;assert.throws(()=>meshBake({...g,uv2:bad}),/Invalid/);assert.throws(()=>meshBake({...g,uv2:new Float32Array(g.uv2.length)}),/Degenerate/);const reversed=g.indices.slice();[reversed[0],reversed[1]]=[reversed[1],reversed[0]];assert.throws(()=>meshBake({...g,indices:reversed}),/opposes/);});
test('UV2 padding expands only into unused texels and blockers change baked visibility',()=>{const g=foldedReceiver();for(let i=0;i<g.uv2.length;i++)g.uv2[i]=g.uv2[i]*.5+.25;const r=meshBake(g,{padding:0}),p=meshBake(g,{padding:1});assert.equal(r.coveredTexels,16);assert.equal(p.paddedTexels,16);for(let y=2;y<6;y++)for(let x=2;x<6;x++){const j=(y*8+x)*3;assert.deepEqual(p.rgb.slice(j,j+3),r.rgb.slice(j,j+3));}assert.equal(p.rgb[0],0);const b=meshBake(undefined,{geometry:boxBakeGeometry([{pos:[0,4,0],scale:[10,.2,10],color:[0,0,0,1]}])});assert.equal(b.directVisible,0);assert.ok(b.rgb.every(v=>v===0));});
test('UV2 mesh receives actual colored diffuse bounce from static geometry',()=>{
 const geometry=boxBakeGeometry([{pos:[-3,1,0],scale:[.2,2,6],color:[1,0,0,1]}]);
 const options={geometry,includeDirect:false,samples:128,sun:{direction:[-1,-1,0],color:[1,1,1],intensity:3}};
 const red=meshBake(undefined,options),black=meshBake(undefined,{...options,geometry:boxBakeGeometry([{pos:[-3,1,0],scale:[.2,2,6],color:[0,0,0,1]}])});
 assert.ok(red.bounceRays>0);assert.ok(red.rgb.some(v=>v>0));assert.ok(red.rgb.every((v,i)=>i%3===0||v===0));assert.ok(black.rgb.every(v=>v===0));
});

test('bounded face radiosity adds diffuse interreflection, preserves single bounce and black absorption',()=>{
 const floor={pos:[2,-1,0],scale:[4,.2,6],color:[1,0,0,1]},reflector={pos:[3,1,0],scale:[.2,4,6],color:[.8,.8,.8,1]};
 const settings={geometry:boxBakeGeometry([floor,reflector]),center:[0,0,0],size:[1,1],width:4,samples:256,axes:[[0,0,1],[0,-1,0]],sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true,radiositySamples:128};
 const one=bakePlanar(settings),two=bakePlanar({...settings,bounces:2}),four=bakePlanar({...settings,bounces:4});
 assert.deepEqual(one,bakePlanar({...settings,bounces:1}));assert.equal(four.radiosityRays,24*128);assert.equal(two.radiosityRays,four.radiosityRays);assert.equal(four.directVisible,0);
 assert.ok(two.rgb.some((v,i)=>v>one.rgb[i]));assert.ok(two.rgb.every((v,i)=>v>=one.rgb[i]));assert.ok(four.rgb.every((v,i)=>v>=two.rgb[i]&&(i%3===0||v===0)));assert.deepEqual(four,bakePlanar({...settings,bounces:4}));
 assert.deepEqual(bakePlanar({...settings,geometry:boxBakeGeometry([floor,{...reflector,color:[0,0,0,1]}]),bounces:4}).rgb,one.rgb);
 assert.throws(()=>bakePlanar({...settings,bounces:5}),/Radiosity|radiosity/);assert.throws(()=>bakePlanar({...settings,radiositySamples:0}),/radiosity/);assert.throws(()=>bakePlanar({...settings,bounces:2,radiositySamples:256,geometry:{indices:new Uint32Array(8193*3)}}),/work budget/);
});
test('UV2 shares optional radiosity transport and leaves direct visibility intact',()=>{
 const geometry=boxBakeGeometry([{pos:[-3,1,0],scale:[.2,2,6],color:[1,0,0,1]},{pos:[1,-1,0],scale:[7,.2,7],color:[.8,.8,.8,1]}]);
 const options={geometry,samples:64,radiositySamples:64,sun:{direction:[-1,-1,0],color:[1,1,1],intensity:3}};
 const one=meshBake(undefined,options),four=meshBake(undefined,{...options,bounces:4});assert.equal(four.coveredTexels,one.coveredTexels);assert.deepEqual(four.direct,one.direct);assert.ok(four.rgb.every((v,i)=>Number.isFinite(v)&&v>=one.rgb[i]));assert.equal(four.radiosityRays,24*64);
});

test('automatic UV2 charts preserve every source triangle and UV0, box needs no seam duplication',async()=>{
 const {generateLightmapUV2,bakeAutomaticUV2}=await import('../tools/lightmap-baker.js');
 const g=boxGeometry(),layout={width:64,texelsPerUnit:8},a=generateLightmapUV2(g,layout);
 assert.equal(a.charts,6);assert.equal(a.generatedVertices,24);assert.equal(a.geometryBytes,1032);assert.deepEqual(a,generateLightmapUV2(g,layout));
 for(let i=0;i<g.indices.length;i++)assert.deepEqual(a.geometry.vertices.slice(a.geometry.indices[i]*8,a.geometry.indices[i]*8+8),g.vertices.slice(g.indices[i]*8,g.indices[i]*8+8));
 assert.equal(g.uv2,undefined);assert.ok(a.geometry.uv2.every(v=>v>0&&v<1));
 const b=bakeAutomaticUV2({receiver:g,layout,geometry:boxBakeGeometry([]),sun:{direction:[0,0,-1],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true,samples:4});
 assert.equal(b.bake.coveredTexels,384);assert.equal(b.bake.emptyTriangles,0);assert.equal(b.bake.directVisible,64);assert.ok(b.bake.rgb.some(x=>x===2));
});
test('automatic UV2 joins coplanar adjacent faces but splits only vertices crossing chart seams',async()=>{
 const {generateLightmapUV2}=await import('../tools/lightmap-baker.js');
 const g={vertices:Float32Array.from([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[1,0,1]].flatMap(p=>[...p,0,0,1,p[0],p[1]])),indices:new Uint16Array([0,1,2,0,2,3,2,1,4]),radius:2};
 const a=generateLightmapUV2(g,{width:64,texelsPerUnit:8});assert.equal(a.charts,2);assert.equal(a.generatedVertices,7);
 assert.equal(a.geometry.indices[0],a.geometry.indices[3]);assert.equal(a.geometry.indices[2],a.geometry.indices[4]);assert.notEqual(a.geometry.indices[2],a.geometry.indices[6]);
 for(let i=0;i<g.indices.length;i++)assert.deepEqual(a.geometry.vertices.slice(a.geometry.indices[i]*8,a.geometry.indices[i]*8+8),g.vertices.slice(g.indices[i]*8,g.indices[i]*8+8));
});
test('automatic UV2 refuses insufficient atlas, geometry budget and degenerate inputs',async()=>{
 const {generateLightmapUV2,bakeAutomaticUV2}=await import('../tools/lightmap-baker.js');const g=boxGeometry();
 assert.throws(()=>generateLightmapUV2(g,{width:8,texelsPerUnit:8}),/atlas/);
 assert.throws(()=>generateLightmapUV2(g,{maxGeometryBytes:900}),/budget/);
 assert.throws(()=>generateLightmapUV2({...g,indices:new Uint16Array([0,0,1])}),/Invalid direction/);
 assert.throws(()=>generateLightmapUV2(g,{padding:1}),/settings/);
 const thin={vertices:Float32Array.from([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[.0001,0,0]].flatMap(p=>[...p,0,0,1,p[0],p[1]])),indices:new Uint16Array([0,4,3,4,2,3,4,1,2]),radius:2};
 assert.throws(()=>bakeAutomaticUV2({receiver:thin,layout:{width:32,texelsPerUnit:4},geometry:boxBakeGeometry([]),sun,sky:()=>[0,0,0],samples:1}),/unsampled triangles/);
});

const atlasPlane=()=>({vertices:new Float32Array([-2,0,-2,0,1,0,0,1,-2,0,2,0,1,0,0,0,2,0,2,0,1,0,1,0,2,0,-2,0,1,0,1,1]),indices:new Uint16Array([0,1,2,0,2,3]),uv2:new Float32Array([0,1,0,0,1,0,1,1]),radius:3});
const atlasSettings=()=>({geometry:boxBakeGeometry([{pos:[3,1,0],scale:[5,.2,5],color:[0,0,0,1]}]),sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true,samples:4,bounces:2,radiositySamples:8});
test('receiver atlas shares one geometry and radiosity solve across independently lit instances',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),settings=atlasSettings(),receivers=[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}];
 const page=bakeReceiverAtlas({...settings,receivers,width:32,height:16,tileWidth:8,padding:2,outerPadding:2,maxAtlasOverhead:3});
 assert.equal(page.uniqueMeshes,1);assert.equal(page.generatedMeshes,0);assert.equal(page.items[0].geometry,g);assert.equal(page.items[1].geometry,g);assert.equal(page.bake.coveredTexels,128);assert.equal(page.bake.directVisible,64);
 let separateRays=0;for(const item of page.items){const vertices=g.vertices.slice();for(let i=0;i<vertices.length;i+=8)for(let k=0;k<3;k++)vertices[i+k]+=item.translation[k];const single=bakeMeshUV2({...settings,receiver:{...g,vertices},width:8,padding:0});separateRays+=single.radiosityRays;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){const a=((item.y+y)*page.width+item.x+x)*3,b=(y*8+x)*3;assert.deepEqual(page.bake.rgb.slice(a,a+3),single.rgb.slice(b,b+3));}
 }
 assert.equal(page.bake.radiosityRays*2,separateRays);assert.deepEqual(page,bakeReceiverAtlas({...settings,receivers,width:32,height:16,tileWidth:8,padding:2,outerPadding:2,maxAtlasOverhead:3}));
});
test('receiver atlas generates UV2 only once per source mesh and preserves original geometry',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=boxGeometry(),settings={...atlasSettings(),geometry:boxBakeGeometry([]),bounces:1};
 const p=bakeReceiverAtlas({...settings,receivers:[{mesh:g},{mesh:g,translation:[3,0,0]}],width:128,height:64,tileWidth:48,padding:2,outerPadding:2,maxAtlasOverhead:1,texelsPerUnit:4});
 assert.equal(p.generatedMeshes,1);assert.equal(p.uniqueMeshes,1);assert.equal(p.items[0].geometry,p.items[1].geometry);assert.equal(p.bake.coveredTexels,192);assert.equal(p.bake.emptyTriangles,0);assert.equal(g.uv2,undefined);
});
test('receiver atlas rejects capacity, malformed UV2, translations and aggregate geometry overflow',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),s={...atlasSettings(),receivers:[{mesh:g},{mesh:g}],width:32,height:16,tileWidth:8,padding:2,outerPadding:2,maxAtlasOverhead:7};
 assert.throws(()=>bakeReceiverAtlas({...s,width:16}),/capacity/);assert.throws(()=>bakeReceiverAtlas({...s,maxGeometryBytes:100}),/budget/);
 assert.throws(()=>bakeReceiverAtlas({...s,receivers:[{mesh:g,translation:[NaN,0,0]}]}),/translation/);
 assert.throws(()=>bakeReceiverAtlas({...s,receivers:[{mesh:{...g,uv2:new Float32Array(2)}}]}),/UV2 mesh/);
 assert.throws(()=>bakeReceiverAtlas({...s,receivers:[{mesh:{...g,uv2:new Float32Array(8)}}]}),/Degenerate UV2/);
});

test('automatic receiver atlas minimizes page area and preserves independently baked texels',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),settings=atlasSettings(),receivers=[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}];
 const params={...settings,receivers,tileWidth:8,padding:2},old=bakeReceiverAtlas({...params,width:32,height:16,outerPadding:2,maxAtlasOverhead:3}),page=bakeReceiverAtlas(params);
 assert.equal(page.width*page.height,128);assert.equal(page.usedTexels,128);assert.equal(page.bake.coveredTexels,128);assert.equal(page.bake.directVisible,64);assert.equal(page.bake.radiosityRays,old.bake.radiosityRays);
 for(let i=0;i<2;i++)for(let y=0;y<8;y++)for(let x=0;x<8;x++){const a=page.items[i],b=old.items[i],u=((a.y+y)*page.width+a.x+x)*3,v=((b.y+y)*old.width+b.x+x)*3;assert.deepEqual(page.bake.rgb.slice(u,u+3),old.bake.rgb.slice(v,v+3));}
 assert.throws(()=>bakeReceiverAtlas({...params,tileWidth:4096}),/capacity/);
});
test('receiver atlas accepts affine world matrices, shares geometry and transforms normals by inverse transpose',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),settings={...atlasSettings(),geometry:boxBakeGeometry([]),bounces:1};
 // x'=2x+y+3, y'=x+2y, z'=z/2; the original +Y normal
 // becomes (-1,2,0)/sqrt(5), not the transformed +Y column.
 const m=new Float32Array([2,1,0,0,1,2,0,0,0,0,.5,0,3,0,0,1]);
 const page=bakeReceiverAtlas({...settings,receivers:[{mesh:g},{mesh:g,matrix:m}],tileWidth:8,padding:2});
 assert.equal(page.uniqueMeshes,1);assert.equal(page.items[0].geometry,page.items[1].geometry);assert.deepEqual(page.items[1].matrix,m);assert.notEqual(page.items[1].matrix,m);assert.equal(page.bake.coveredTexels,128);assert.equal(page.bake.directVisible,128);
 const a=page.items[0],b=page.items[1],sample=t=>page.bake.direct[((t.y+3)*page.width+t.x+3)*3];
 assert.ok(Math.abs(sample(b)/sample(a)-2/Math.sqrt(5))<1e-6);
 assert.throws(()=>bakeReceiverAtlas({...settings,receivers:[{mesh:g,matrix:m,translation:[0,0,0]}],tileWidth:8,padding:2}),/matrix or translation/);
 for(const [i,v] of [[0,-2],[15,0],[3,1],[0,NaN]]){const bad=m.slice();bad[i]=v;assert.throws(()=>bakeReceiverAtlas({...settings,receivers:[{mesh:g,matrix:bad}],tileWidth:8,padding:2}),/matrix/);}
});

test('compact page preserves varying irradiance at receiver texel centers',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),settings={...atlasSettings(),geometry:boxBakeGeometry([{pos:[-3,1,-.4],scale:[.7,.2,1.5],color:[0,0,0,1]}]),bounces:1,samples:4};
 const params={...settings,receivers:[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}],tileWidth:8,padding:2};
 const page=bakeReceiverAtlas(params),old=bakeReceiverAtlas({...params,width:32,height:16,outerPadding:2,maxAtlasOverhead:3});
 assert.ok(page.bake.directVisible>64&&page.bake.directVisible<128);
 for(let i=0;i<2;i++)for(let y=0;y<8;y++)for(let x=0;x<8;x++){const a=page.items[i],b=old.items[i],u=((a.y+y)*page.width+a.x+x)*3,v=((b.y+y)*old.width+b.x+x)*3;assert.deepEqual(page.bake.rgb.slice(u,u+3),old.bake.rgb.slice(v,v+3));}
});


test('receiver atlas admission defaults to zero additional texture bytes and rejects waste before baking',async()=>{
 const {planReceiverAtlas,bakeReceiverAtlas}=await import('../tools/lightmap-baker.js');
 const tight=planReceiverAtlas({count:2,tileWidth:8});assert.equal(tight.accepted,true);assert.equal(tight.sharedAtlasBytes,1024);assert.equal(tight.overhead,0);
 assert.equal(planReceiverAtlas({count:3,tileWidth:8}).sharedAtlasBytes,1536);
 const padded=planReceiverAtlas({count:2,tileWidth:8,outerPadding:2});assert.equal(padded.accepted,false);assert.equal(padded.reason,'overhead');assert.equal(padded.sharedAtlasBytes,2304);
 assert.equal(planReceiverAtlas({count:2,tileWidth:8,maxAtlasBytes:1023}).reason,'budget');
 assert.equal(planReceiverAtlas({count:2,tileWidth:8,width:32,height:16,maxAtlasOverhead:3}).accepted,true);
 assert.throws(()=>bakeReceiverAtlas({receivers:[{},{}],tileWidth:8,width:32,height:16}),/overhead/);
});
test('tight adjacent receivers isolate dilation and match every independently baked texel including empty space',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),settings=atlasSettings();
 // Each UV2 chart occupies the left half of its tile, leaving a hole next to the other receiver.
 for(let i=0;i<g.uv2.length;i+=2)g.uv2[i]*=.5;
 const receivers=[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}],page=bakeReceiverAtlas({...settings,receivers,width:16,height:8,tileWidth:8,padding:2});
 assert.equal(page.plan.overhead,0);assert.equal(page.bake.coveredTexels,64);
 for(const t of page.items){const vertices=g.vertices.slice();for(let i=0;i<vertices.length;i+=8)for(let k=0;k<3;k++)vertices[i+k]+=t.translation[k];const single=bakeMeshUV2({...settings,receiver:{...g,vertices},width:8,padding:2});
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){const a=((t.y+y)*page.width+t.x+x)*3,b=(y*8+x)*3;for(const key of ['rgb','bounce','direct'])assert.deepEqual(page.bake[key].slice(a,a+3),single[key].slice(b,b+3));}
 }
});

test('static directional mask keeps indirect irradiance separate and shares the existing ray visibility',()=>{
 const settings={sun:{direction:[0,-1,0],color:[1,.5,.25],intensity:2},sky:()=>[.2,.3,.4],samples:16};
 const boxes=[{pos:[.35,1,0],scale:[.6,.1,2],color:[0,0,0,1]}];
 const indirect=bake(boxes,settings),mask=bake(boxes,{...settings,shadowMask:true}),total=bake(boxes,{...settings,includeDirect:true});
 assert.deepEqual(mask.rgb,indirect.rgb);assert.deepEqual(mask.bounce,indirect.bounce);assert.equal(mask.direct,undefined);
 assert.ok(mask.directVisible>0&&mask.directVisible<16);assert.equal(mask.directVisible,total.directVisible);
 for(let i=0;i<16;i++)for(let c=0;c<3;c++)assert.equal(total.direct[i*3+c],mask.shadowMask[i]*settings.sun.color[c]*2);
 assert.throws(()=>bake(boxes,{...settings,shadowMask:true,includeDirect:true}),/indirect-only/);
 assert.equal(indirect.shadowMask,undefined);
});
test('shared shadow masks preserve per-receiver isolation through UV2 dilation',async()=>{
 const {bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane();
 for(let i=0;i<g.uv2.length;i+=2)g.uv2[i]*=.5;
 const settings={...atlasSettings(),includeDirect:false,shadowMask:true},receivers=[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}];
 const page=bakeReceiverAtlas({...settings,receivers,width:16,height:8,tileWidth:8,padding:2});
 assert.equal(page.plan.overhead,0);assert.equal(page.bake.directVisible,32);
 for(const t of page.items){const vertices=g.vertices.slice();for(let i=0;i<vertices.length;i+=8)for(let k=0;k<3;k++)vertices[i+k]+=t.translation[k];const single=bakeMeshUV2({...settings,receiver:{...g,vertices},width:8,padding:2});
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){const a=(t.y+y)*page.width+t.x+x,b=y*8+x;assert.equal(page.bake.shadowMask[a],single.shadowMask[b]);assert.deepEqual(page.bake.rgb.slice(a*3,a*3+3),single.rgb.slice(b*3,b*3+3));}
 }
});

test('rigid transport reuses shared affine position conversion and keeps only positions, indices and diffuse albedo',async()=>{
 const {meshBakeGeometry}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),matrix=new Float32Array([2,1,0,0,1,2,0,0,0,0,.5,0,3,4,5,1]),before=g.vertices.slice();
 const t=meshBakeGeometry([{mesh:g,translation:[-3,2,1],color:[.5,.25,1]},{mesh:g,matrix,color:[0,1,0]}]);
 assert.equal(t.positions.length,24);assert.deepEqual([...t.indices],[0,1,2,0,2,3,4,5,6,4,6,7]);
 for(let j=0;j<4;j++){const [x,y,z]=g.vertices.subarray(j*8,j*8+3);assert.deepEqual([...t.positions.subarray(j*3,j*3+3)],[x-3,y+2,z+1]);assert.deepEqual([...t.positions.subarray(12+j*3,15+j*3)],[2*x+y+3,x+2*y+4,.5*z+5]);}
 assert.deepEqual([...t.colors],[.5,.25,1,.5,.25,1,0,1,0,0,1,0]);assert.deepEqual(g.vertices,before);
 assert.throws(()=>meshBakeGeometry([{mesh:g,color:[1,1,1]}],{maxBytes:95}),/budget/);assert.throws(()=>meshBakeGeometry([{mesh:g,color:[1,1,1]}],{maxTriangles:1}),/mesh/);
 assert.throws(()=>meshBakeGeometry([{mesh:g,color:[-1,0,1]}]),/albedo/);assert.throws(()=>meshBakeGeometry([{mesh:g,matrix,translation:[0,0,0],color:[1,1,1]}]),/matrix or translation/);
 const bad=matrix.slice();bad[0]=-2;assert.throws(()=>meshBakeGeometry([{mesh:g,matrix:bad,color:[1,1,1]}]),/matrix/);
 assert.deepEqual(meshBakeGeometry([]),{positions:new Float32Array(),indices:new Uint32Array(),colors:new Float32Array()});
});

test('static GLB transport decodes hierarchy and authored UV2 once per primitive; produces exact lit and blocked atlas tiles',async()=>{
 const {prepareStaticGLBTransport,bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),input=await readFile(new URL('../editor/audits/assets/bake-transport.glb',import.meta.url)),a=prepareStaticGLBTransport(input);
 assert.equal(a.uniqueMeshes,2);assert.equal(a.sourceBytes,344);assert.equal(a.transportBytes,288);assert.equal(a.triangles,6);
 assert.deepEqual(a.surfaces.map(t=>[t.node,t.material,...t.matrix.subarray(12,15)]),[[1,0,3,0,0],[2,0,-3,0,0],[3,1,-3,1,0]]);
 assert.equal(a.surfaces[0].mesh,a.surfaces[1].mesh);assert.ok(a.surfaces.every(s=>s.mesh.uv2.length===8));
 const page=bakeReceiverAtlas({receivers:a.surfaces.slice(0,2),geometry:a.geometry,tileWidth:8,padding:2,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],samples:4,includeDirect:true});
 assert.equal(page.bake.coveredTexels,128);assert.equal(page.bake.directVisible,64);assert.equal(page.uniqueMeshes,1);assert.equal(page.plan.sharedAtlasBytes,1024);
 for(let i=0;i<2;i++){const t=page.items[i];for(let y=0;y<t.height;y++)for(let x=0;x<t.width;x++)for(let c=0;c<3;c++)assert.equal(page.bake.rgb[((t.y+y)*page.width+t.x+x)*3+c],i===0?2:0);}
 assert.throws(()=>prepareStaticGLBTransport(input,{maxSourceBytes:343}),/source budget/);assert.throws(()=>prepareStaticGLBTransport(input,{maxTransportBytes:287}),/transport geometry budget/i);assert.throws(()=>prepareStaticGLBTransport(input,{maxTriangles:5}),/budget/);
});

test('static GLB transport rejects animated, textured, blended and malformed hierarchies instead of silently dropping blockers',async()=>{
 const {prepareStaticGLBTransport}=await import('../tools/lightmap-baker.js'),{parseGLB}=await import('../src/assets/glb.js'),input=await readFile(new URL('../editor/audits/assets/bake-transport.glb',import.meta.url)),animated=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url));
 assert.throws(()=>prepareStaticGLBTransport(animated),/rigid static/);
 function changed(edit){const a=parseGLB(input);edit(a.json);const raw=new TextEncoder().encode(JSON.stringify(a.json)),n=Math.ceil(raw.length/4)*4,out=new Uint8Array(28+n+a.bin.length),d=new DataView(out.buffer);[0x46546c67,2,out.length,n,0x4e4f534a].forEach((v,i)=>d.setUint32(i*4,v,true));out.fill(32,20,20+n);out.set(raw,20);d.setUint32(20+n,a.bin.length,true);d.setUint32(24+n,0x004e4942,true);out.set(a.bin,28+n);return out;}
 assert.throws(()=>prepareStaticGLBTransport(changed(j=>j.materials[1].alphaMode='BLEND')),/material/);assert.throws(()=>prepareStaticGLBTransport(changed(j=>j.materials[1].pbrMetallicRoughness.baseColorTexture={index:0})),/material/);
 assert.throws(()=>prepareStaticGLBTransport(changed(j=>j.nodes[0].children.push(0))),/nodo/);assert.throws(()=>prepareStaticGLBTransport(changed(j=>j.nodes[0].scale=[-1,1,1])),/matrix/);
 const metallic=prepareStaticGLBTransport(changed(j=>j.materials[0].pbrMetallicRoughness.metallicFactor=.5));assert.deepEqual(metallic.surfaces[0].color,[.5,.5,.5]);
});

test('receiver pages group by mesh and material, split within budget, reuse transport and preserve independent texels',async()=>{
 const {bakeReceiverPages,bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),g2=atlasPlane(),receivers=[0,1,2,3,4].map(i=>({mesh:i===4?g2:g,material:i===3?1:0,translation:[(i-2)*6,0,0]}));
 const settings={...atlasSettings(),geometry:boxBakeGeometry([1,2,3,4].map(i=>({pos:[(i-2)*6,1,0],scale:[i,.2,4],color:[0,0,0,1]}))),receivers,tileWidth:8,padding:2,maxAtlasBytes:1024};
 const p=bakeReceiverPages(settings);assert.equal(p.groups,3);assert.equal(p.pages.length,4);assert.deepEqual(p.pages.map(x=>x.receiverIndices),[[0,1],[2],[3],[4]]);assert.equal(p.totalAtlasBytes,2560);assert.equal(p.independentDedupLowerBound,2560);assert.equal(p.admitted,true);assert.equal(p.bakeOutputBytes,320*36);assert.equal(p.transportPreparations,1);assert.equal(p.radiosityRays,48*8);assert.equal(p.coveredTexels,320);
 let independentRays=0;
 for(const page of p.pages){assert.equal(page.plan.overhead,0);assert.ok(page.plan.sharedAtlasBytes<=1024);for(let j=0;j<page.items.length;j++){
  const tile=page.items[j],single=bakeReceiverAtlas({...settings,receivers:[receivers[page.receiverIndices[j]]]});independentRays+=single.bake.radiosityRays;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++)for(const field of ['rgb','bounce','direct']){const a=((tile.y+y)*page.width+tile.x+x)*3,b=(y*8+x)*3;assert.deepEqual(page.bake[field].slice(a,a+3),single.bake[field].slice(b,b+3));}
 }}assert.equal(independentRays,p.radiosityRays*5);
 assert.throws(()=>bakeReceiverPages({...settings,maxTotalAtlasBytes:2559}),/total budget/);assert.throws(()=>bakeReceiverPages({...settings,maxBakeOutputBytes:11519}),/total budget/);assert.throws(()=>bakeReceiverPages({...settings,maxAtlasBytes:511}),/budget/);assert.throws(()=>bakeReceiverPages({...settings,maxGeometryBytes:100}),/geometry budget/);assert.throws(()=>bakeReceiverPages({...settings,outerPadding:1}),/memory-neutral/);
});
test('receiver pages prepare missing UV2 once and reject grouping that would lose independent texture deduplication',async()=>{
 const {bakeReceiverPages}=await import('../tools/lightmap-baker.js'),g=atlasPlane();delete g.uv2;
 const receivers=[0,1,2].map(i=>({mesh:g,material:0,translation:[6*i,0,0]}));
 const p=bakeReceiverPages({...atlasSettings(),geometry:boxBakeGeometry([]),receivers,tileWidth:8,texelsPerUnit:1,padding:2,maxAtlasBytes:1024});
 assert.equal(p.generatedMeshes,1);assert.equal(p.uniqueMeshes,1);assert.equal(p.pages.length,2);assert.equal(p.pages[0].items[0].geometry,p.pages[1].items[0].geometry);assert.equal(p.admitted,false);assert.equal(p.reason,'independent-dedup');assert.equal(p.independentDedupLowerBound,512);assert.equal(p.totalAtlasBytes,1536);
});
test('receiver pages split into complete rectangles within page capacity',async()=>{
 const {bakeReceiverPages}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),receivers=Array.from({length:5},(_,i)=>({mesh:g,translation:[i*6,0,0]}));
 // Force 3+2 and keep full individual texels.
 const p=bakeReceiverPages({...atlasSettings(),geometry:boxBakeGeometry([]),receivers,tileWidth:8,padding:2,maxAtlasBytes:1536});assert.deepEqual(p.pages.map(x=>x.items.length),[3,2]);assert.equal(p.totalAtlasBytes,2560);
 assert.throws(()=>bakeReceiverPages({...atlasSettings(),receivers:[]}),/page settings/);
});

test('receiver page dedup admission includes the encoded shadow mask, not just indirect RGB',async()=>{
 const {bakeReceiverPages}=await import('../tools/lightmap-baker.js'),g=atlasPlane(),receivers=[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}];
 const p=bakeReceiverPages({...atlasSettings(),receivers,tileWidth:8,padding:2,includeDirect:false,shadowMask:true,bounces:1});
 assert.equal(p.admitted,true);assert.equal(p.independentDedupLowerBound,1024);assert.equal(p.bakeOutputBytes,128*25);assert.equal(p.directVisible,64);assert.ok(p.pages[0].bake.rgb.every(v=>v===0));
 assert.throws(()=>bakeReceiverPages({...atlasSettings(),receivers,tileWidth:8,padding:2,maxPreparedGeometryBytes:171}),/geometry budget/);
});

test('textured rigid GLB transport samples per triangle in linear light, shares colors across instances and respects budgets',async()=>{
 const {prepareStaticGLBTransport,bakeReceiverAtlas}=await import('../tools/lightmap-baker.js'),input=await readFile(new URL('../editor/audits/assets/bake-transport-textured.glb',import.meta.url));
 const decodedImages=new Map([[0,{width:2,height:1,data:new Uint8Array([128,0,0,255,0,255,0,255])}]]),options={decodedImages};
 const a=prepareStaticGLBTransport(input,options),red=((128/255+.055)/1.055)**2.4,expected=[red*11/18,7/18,0,red*7/18,11/18,0];
 assert.ok(expected.every((v,i)=>Math.abs(v-a.geometry.colors[i])<1e-6));assert.deepEqual(a.geometry.colors.slice(0,6),a.geometry.colors.slice(6,12));assert.equal(a.surfaces[0].faceColors,a.surfaces[1].faceColors);assert.equal(a.sourceBytes,368);assert.equal(a.transportBytes,288);
 assert.throws(()=>prepareStaticGLBTransport(input),/material/);assert.throws(()=>prepareStaticGLBTransport(input,{...options,maxTextureBytes:7}),/image budget/);assert.throws(()=>prepareStaticGLBTransport(input,{...options,maxSourceBytes:367}),/source budget/);
 assert.throws(()=>prepareStaticGLBTransport(input,{decodedImages:new Map()}),/material image/);
 const page=bakeReceiverAtlas({receivers:a.surfaces.slice(0,2),geometry:a.geometry,tileWidth:8,padding:2,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],samples:4,includeDirect:true});assert.equal(page.bake.directVisible,64);assert.equal(page.bake.coveredTexels,128);
});

test('embedded image decoder closes bitmap, shares decode across instances and rejects decoded byte overflow',async()=>{
 const {prepareTexturedStaticGLBTransport}=await import('../tools/lightmap-baker.js'),input=await readFile(new URL('../editor/audits/assets/bake-transport-textured.glb',import.meta.url));
 const bitmap=globalThis.createImageBitmap,canvas=globalThis.OffscreenCanvas;let decodes=0,closed=0,reads=0;
 globalThis.createImageBitmap=async(blob,options)=>{assert.equal(blob.type,'image/png');assert.equal(options.colorSpaceConversion,'none');decodes++;return {width:2,height:1,close(){closed++;}};};
 globalThis.OffscreenCanvas=class{getContext(){return {drawImage(){},getImageData(){reads++;return {data:new Uint8ClampedArray([128,0,0,255,0,255,0,255])};}};}};
 try{const a=await prepareTexturedStaticGLBTransport(input);assert.equal(a.uniqueImages,1);assert.equal(a.textureBytes,8);assert.equal(decodes,1);assert.equal(closed,1);assert.equal(reads,1);await assert.rejects(prepareTexturedStaticGLBTransport(input,{maxTextureBytes:7}),/image budget/);assert.equal(decodes,2);assert.equal(closed,2);assert.equal(reads,1);}finally{globalThis.createImageBitmap=bitmap;globalThis.OffscreenCanvas=canvas;}
});

 test('textured transport produces colored diffuse bounce without changing direct light',async()=>{
 const {prepareStaticGLBTransport,meshBakeGeometry}=await import('../tools/lightmap-baker.js'),input=await readFile(new URL('../editor/audits/assets/bake-transport-textured.glb',import.meta.url)),a=prepareStaticGLBTransport(input,{decodedImages:new Map([[0,{width:2,height:1,data:new Uint8Array([128,0,0,255,0,255,0,255])}]])});
 const {mesh,faceColors}=a.surfaces[0],matrix=new Float32Array([0,-.5,0,0,1,0,0,0,0,0,.5,0,-1,1,0,1]);
 const options={center:[0,0,0],size:[1,1],width:4,samples:256,sun,sky:()=>[0,0,0],includeDirect:true};
 const colored=bakePlanar({...options,geometry:meshBakeGeometry([{mesh,matrix,color:[0,0,0],faceColors}])}),black=bakePlanar({...options,geometry:meshBakeGeometry([{mesh,matrix,color:[0,0,0]}])});
 assert.deepEqual(colored.direct,black.direct);assert.equal(colored.bounceRays,black.bounceRays);assert.ok(colored.bounceRays>0);assert.ok(colored.bounce.every((v,i)=>i%3===2?v===0:v>0));assert.ok(black.bounce.every(v=>v===0));
});

test('offline native PNG readback keeps exact RGB bytes and closes decoder/frame, with unsupported-format fallback',async()=>{
 const {decodeGLBImage}=await import('../src/assets/glb.js'),{prepareTexturedStaticGLBTransport}=await import('../tools/lightmap-baker.js'),input=await readFile(new URL('../editor/audits/assets/bake-transport-textured.glb',import.meta.url));
 const oldDecoder=globalThis.ImageDecoder,oldBitmap=globalThis.createImageBitmap,oldCanvas=globalThis.OffscreenCanvas;
 let closed=0,frames=0,copies=0,canvasReads=0,format='BGRA',supported=true;
 globalThis.ImageDecoder=class{static async isTypeSupported(type){assert.equal(type,'image/png');return supported;}constructor(o){assert.equal(o.colorSpaceConversion,'none');assert.ok(o.data.length>0);}async decode(){return {image:{visibleRect:{width:2,height:1},format,async copyTo(dst,options){assert.deepEqual(options.layout,[{offset:0,stride:8}]);copies++;dst.set([0,0,128,255,0,255,0,255]);},close(){frames++;}}};}close(){closed++;}};
 globalThis.createImageBitmap=async()=>({width:2,height:1,close(){}});
 globalThis.OffscreenCanvas=class{getContext(){return {drawImage(){},getImageData(){canvasReads++;return {data:new Uint8ClampedArray([129,0,1,255,0,255,0,255])};}};}};
 try{
  const a=await prepareTexturedStaticGLBTransport(input);assert.deepEqual(a.imageDecoders,['image-decoder']);assert.equal(a.geometry.colors[2],0);assert.equal(a.geometry.colors[5],0);assert.equal(copies,1);assert.equal(canvasReads,0);
  await assert.rejects(prepareTexturedStaticGLBTransport(input,{maxTextureBytes:7}),/image budget/);assert.equal(copies,1);assert.equal(frames,2);assert.equal(closed,2);
  format='I420';const fallback=await decodeGLBImage(new Uint8Array([1]),'image/png',{direct:true});assert.equal(fallback.decoder,'canvas');assert.equal(fallback.data[2],1);assert.equal(frames,3);assert.equal(closed,3);
  supported=false;assert.equal((await decodeGLBImage(new Uint8Array([1]),'image/png',{direct:true})).decoder,'canvas');assert.equal(closed,3);
  supported=true;assert.equal((await decodeGLBImage(new Uint8Array([1]),'image/png')).decoder,'canvas');assert.equal(closed,3);assert.equal(canvasReads,3);
 }finally{globalThis.ImageDecoder=oldDecoder;globalThis.createImageBitmap=oldBitmap;globalThis.OffscreenCanvas=oldCanvas;}
});

test('multi-probe GI shares bounded radiosity and preserves exact independent SH and reflections',async()=>{
 const {bakeLocalProbes,bakeLocalProbe}=await import('../tools/lightmap-baker.js');
 const floor={pos:[2,-1,0],scale:[4,.2,6],color:[1,0,0,1]},reflector={pos:[3,1,0],scale:[.2,4,6],color:[.8,.8,.8,1]};
 const volumes=[{center:[0,0,0],halfExtent:[2,2,2],blendDistance:1},{center:[1,.5,0],halfExtent:[2,2,2],blendDistance:1}];
 const settings={geometry:boxBakeGeometry([floor,reflector]),volumes,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],shSamples:256,radiositySamples:64,reflectionSize:2,reflectionSamples:4,includeReflection:true};
 const one=bakeLocalProbes(settings),four=bakeLocalProbes({...settings,bounces:4});
 assert.equal(one.radiosityRays,0);assert.equal(four.radiosityRays,24*64);assert.equal(four.transportPreparations,1);assert.equal(four.shBytes,288);
 for(let i=0;i<volumes.length;i++){
  assert.deepEqual(four.probes[i],bakeLocalProbe({...settings,...volumes[i],bounces:4}));
  assert.ok(four.probes[i].sh[0]>one.probes[i].sh[0]);assert.ok(four.probes[i].sh.every((v,j)=>Number.isFinite(v)&&(j%4===0||v===0)));
 }
 const black=bakeLocalProbes({...settings,bounces:4,geometry:boxBakeGeometry([{...floor,color:[0,0,0,1]},{...reflector,color:[0,0,0,1]}])});assert.ok(black.probes.every(p=>p.sh.every(v=>v===0)));
 const skySettings={...settings,sun:{...settings.sun,intensity:0},sky:()=>[1,1,1],includeReflection:false};
 const skyOnly=bakeLocalProbes(skySettings),skyBounce=bakeLocalProbes({...skySettings,skyBounce:true});assert.equal(skyBounce.radiosityRays,24*64);assert.ok(skyBounce.probes[0].sh[0]>skyOnly.probes[0].sh[0]);assert.ok(!skyBounce.probes[0].reflection);
 assert.throws(()=>bakeLocalProbes({...settings,volumes:Array(5).fill(volumes[0])}),/settings/);assert.throws(()=>bakeLocalProbes({...settings,bounces:5}),/radiosity/);assert.throws(()=>bakeLocalProbes({...settings,bounces:2,radiositySamples:256,geometry:{indices:new Uint32Array(8193*3)}}),/work budget/);
});

test('probes consume the existing textured GLB transport and preserve shadowed regional contrast',async()=>{
 const {prepareStaticGLBTransport,bakeLocalProbes}=await import('../tools/lightmap-baker.js');
 const input=await readFile(new URL('../editor/audits/assets/bake-transport-textured.glb',import.meta.url)),transport=prepareStaticGLBTransport(input,{decodedImages:new Map([[0,{width:2,height:1,data:new Uint8Array([128,0,0,255,0,255,0,255])}]])});
 const b=bakeLocalProbes({geometry:transport.geometry,volumes:[{center:[3,1,0],halfExtent:[2,2,2],blendDistance:1},{center:[-3,1,0],halfExtent:[2,2,2],blendDistance:1}],sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],shSamples:512,bounces:2,radiositySamples:64});
 const [open,shaded]=b.probes;assert.equal(b.radiosityRays,6*64);assert.ok(open.sh[0]>shaded.sh[0]&&open.sh[1]>shaded.sh[1]);assert.ok(open.sh[0]>0&&open.sh[1]>0);assert.ok(b.probes.every(p=>p.sh.every((v,i)=>Number.isFinite(v)&&(i%4!==2||v===0))));
});
