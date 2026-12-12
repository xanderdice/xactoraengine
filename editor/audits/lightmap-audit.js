import {releaseStaticMesh} from '../../src/gpu/resources.js';
import {VisualStreaming} from '../../src/streaming/visual.js';
import {half} from '../../src/renderer/environment.js';
import {summarizeSamples,waitForGPUProfile} from './post-benchmark.js';

// Synthetic KTX2 level-index fixture (not a portable KTX2 exporter).
// BC6H unsigned mode 11: 5 mode bits, six 10-bit absolute endpoints,
// 63 zero index bits. Identical grayscale endpoints avoid interpolation.
export function bc6hLightmapFixture(raw=512,size=8){
 const width=size,height=size,payloadBytes=width*height,halfCode=Math.floor(((raw*65536+32768)/1024)*31/64);
 let block=3n;for(let i=0;i<6;i++)block|=BigInt(raw)<<BigInt(5+i*10);
 const bytes=new Uint8Array(128+payloadBytes),v=new DataView(bytes.buffer);
 bytes.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
 for(const [o,x] of [[12,143],[16,1],[20,width],[24,height],[36,1],[40,1]])v.setUint32(o,x,true);
 for(const [o,x] of [[80,128],[88,payloadBytes],[96,payloadBytes]])v.setBigUint64(o,BigInt(x),true);
 for(let i=128;i<bytes.length;i+=16){v.setBigUint64(i,block&0xffffffffffffffffn,true);v.setBigUint64(i+8,block>>64n,true);}
 return {width,height,ktx2:bytes,rgb:new Float32Array(width*height*3).fill(decodeHalf(halfCode))};
}

// Real HDR fixture. UV0 deliberately points to the red texel; UV2 points to green.
// The lightmap stores irradiance (E), not outgoing radiance, albedo or direct light.
export async function auditLightmaps(engine,returnCamera){
 const r=engine.renderer,d=r.device,entities=[],meshes=[],materials=[],extraAtlases=[];let atlas,result,ownsAtlas=false;
 const env=r.environment,weather=env.weather,p=r.profiler;
 const saved={ambient:{...env.ambient},bakingLights:r.bakingLights,env:env.enabled,envIntensity:env.intensity,background:env.background,fog:r.fog.enabled,weather:weather.enabled,shadows:r.shadows.enabled,occlusion:r.occlusion.enabled,culling:r.culling,metrics:r.geometryMetricsInterval,debug:r.lod.debug,lod:r.lod.enabled,interval:p.interval};
 const lights=[...(engine.world.components.get('light')??[])].map(c=>[c,c.enabled]);
 const actant=name=>{const e=engine.createActant(name);entities.push(e);return e;};
 const compare=(a,b)=>{if(a.length!==b.length)throw Error('Lightmap audit resolution changed');let n=0;for(let i=0;i<a.length;i++)n+=Number(a[i]!==b[i]);return n;};
 const middle=pixels=>{const i=(Math.floor(r.height/2)*r.width+Math.floor(r.width/2))*4;return [...pixels.subarray(i,i+3)];};
 const expected=(rgb,albedo)=>rgb.map((v,i)=>half(decodeHalf(half(v))*albedo[i]/Math.PI));
 const check=(actual,want,label)=>{if(actual.some((v,i)=>Math.abs(v-want[i])>2))throw Error(label+' HDR mismatch '+JSON.stringify({actual,want}));};
 const baseGeometry={vertices:new Float32Array([-2,-2,0,0,0,1,.25,.5,2,-2,0,0,0,1,.25,.5,2,2,0,0,0,1,.25,.5,-2,2,0,0,0,1,.25,.5]),indices:new Uint16Array([0,1,2,0,2,3]),radius:Math.sqrt(8)};
 const albedo=[.5,.75,.25],red=[Math.PI*4,Math.PI,Math.PI*.5],green=[Math.PI*.5,Math.PI*4,Math.PI];
 const options={color:[...albedo,1],metallic:0,roughness:.85};
 await waitForGPUProfile(r);d.pushErrorScope('validation');
 try{
  r.bakingLights='autobake';
  for(const [c] of lights)c.actant.setComponentEnabled('light',false);
  env.enabled=false;env.background=false;weather.enabled=false;r.fog.enabled=false;r.shadows.enabled=false;r.occlusion.enabled=false;r.culling=true;r.geometryMetricsInterval=0;r.lod.debug=false;r.lod.enabled=false;p.interval=0;
  const cam=actant('Lightmap audit camera');cam.transform.setPosition(0,10000,0);cam.addComponent('camera',{target:[0,10000,-1],near:.1,far:20,fov:60});
  const ambient=r.environment.ambient;Object.assign(ambient,{color:[.2,.3,.4],intensity:1});
  const plain=r.createMesh(baseGeometry);meshes.push(plain);
  const mesh=r.createMesh({...baseGeometry,uv2:new Float32Array([.75,.5,.75,.5,.75,.5,.75,.5])});meshes.push(mesh);
  const legacy=r.createMaterial(options);materials.push(legacy);
  const existing=new Set(r.textureManager.handles);atlas=r.createLightmap(2,1,new Float32Array([...red,...green]));ownsAtlas=!existing.has(atlas);
  const baked=await r.createLightmappedMaterial({...options,lightmap:{texture:atlas}});materials.push(baked);
  const rect=await r.createLightmappedMaterial({...options,lightmap:{texture:atlas,rect:[.5,1,0,0]}});materials.push(rect);
  const e=actant('Lightmap receiver');e.transform.setPosition(0,10000,-4);e.addComponent('render',{mesh,material:legacy,lod:false,impostor:false,castShadows:false});
  // Alternate normal/lightmapped groups within the same pass, including a regular batch after it.
  const offscreen=actant('Lightmap mixed pipeline');offscreen.transform.setPosition(50,10000,-4);offscreen.addComponent('render',{mesh:plain,material:legacy,lod:false,castShadows:false});
  const sample=async()=>{r.render(cam);const pixels=await r.readHDR();return {pixels,draws:r.stats.drawCalls,dispatches:r.stats.dispatches,bytes:r.resources.bytes};};
  const baseline=await sample();check(middle(baseline.pixels),albedo.map((a,i)=>half(a*[.2,.3,.4][i])),'Legacy');
  // Native structural churn regression: introduce an off-camera group while
  // leaving the visible rigid receiver untouched. Compare to full refresh.
  const visibleBatch=[...r.batches.values()].find(b=>b.items.includes(e.getComponent('render'))),previousGroup=visibleBatch.computeGroup;
  const extra=actant('Independent streamed page');extra.transform.setPosition(80,10000,-4);extra.addComponent('render',{mesh:plain,material:baked,lod:false,castShadows:false});
  const incremental=await sample(),incrementalBytes=r.stats.instanceUploadBytes,retainedInstances=r.stats.rebuildRetainedInstances;
  const retainedBinding=visibleBatch.computeGroup===previousGroup;
  engine.world.touch();const forced=await sample(),forcedBytes=r.stats.instanceUploadBytes;
  const batchReuse={incrementalBytes,forcedBytes,retainedInstances,retainedBinding,differentChannels:compare(incremental.pixels,forced.pixels)};
  extra.destroy();const pageRemoved=await sample();batchReuse.restoreChannels=compare(baseline.pixels,pageRemoved.pixels);
  if(!retainedBinding||!retainedInstances||incrementalBytes>=forcedBytes||batchReuse.differentChannels||batchReuse.restoreChannels)throw Error('Rigid batch structural refresh mismatch');
  // Same camera, same page, same starting state. Alternate A/B order and
  // serialize queue completion outside the CPU submission measurement.
  const benchPage=actant('Structural benchmark page');benchPage.transform.setPosition(80,10000,-4);benchPage.addComponent('render',{mesh:plain,material:baked,lod:false,castShadows:false});benchPage.setEnabled(false);
  const structural={incremental:[],forced:[]};
  const measure=async mode=>{
   benchPage.setEnabled(true);if(mode==='forced')engine.world.touch();
   r.render(cam);const record={cpuSubmitMs:r.stats.cpuSubmitMs,instanceBytes:r.stats.instanceUploadBytes,atlasBytes:r.stats.lightmapInstanceUploadBytes};
   await waitForGPUProfile(r);benchPage.setEnabled(false);r.render(cam);await waitForGPUProfile(r);return record;
  };
  r.render(cam);await waitForGPUProfile(r);await measure('incremental');await measure('forced');
  for(let i=0;i<12;i++)for(const mode of i%2?['forced','incremental']:['incremental','forced'])structural[mode].push(await measure(mode));
  benchPage.destroy();r.render(cam);await waitForGPUProfile(r);
  batchReuse.benchmark={mode:'Same frozen camera and offscreen page; 12 alternating paired trials; serialized GPU completion excluded from CPU submit',...Object.fromEntries(Object.entries(structural).map(([mode,rows])=>[mode,{cpuSubmitMs:summarizeSamples(rows.map(x=>x.cpuSubmitMs)),instanceBytes:summarizeSamples(rows.map(x=>x.instanceBytes)),atlasBytes:summarizeSamples(rows.map(x=>x.atlasBytes))}]))};

  e.updateComponent('render',{material:baked});const on=await sample(),repeat=await sample();check(middle(on.pixels),expected(green,albedo),'UV2');
  r.setLightmapIntensity(baked,.25);const reduced=await sample();check(middle(reduced.pixels),expected(green,albedo.map(v=>v*.25)),'Intensity');
  r.setLightmapIntensity(baked,1);const intensityRestored=await sample();const intensityRestoreDelta=compare(on.pixels,intensityRestored.pixels);if(intensityRestoreDelta||reduced.bytes!==on.bytes||reduced.draws!==on.draws||reduced.dispatches!==on.dispatches)throw Error('Lightmap intensity restore or resource mismatch');
  // Regression: zero baked irradiance must not remove the configured fallback share.
  r.setLightmapBlend(baked,0);const blendZero=await sample();check(middle(blendZero.pixels),middle(baseline.pixels),'Blend zero / ambient');
  const blendZeroDelta=compare(baseline.pixels,blendZero.pixels);if(blendZeroDelta)throw Error('Zero blend must restore ambient exactly');
  r.setLightmapBlend(baked,.8);r.setLightmapIntensity(baked,0);const dark=await sample();const expectedDark=albedo.map((a,i)=>half(a*[.2,.3,.4][i]*.2));check(middle(dark.pixels),expectedDark,'Zero irradiance with 20% ambient fallback');
  r.setLightmapIntensity(baked,1);r.setLightmapBlend(baked,.5);const mixed=await sample();const expectedMixed=green.map((v,i)=>half(albedo[i]*(decodeHalf(half(v))/Math.PI*.5+[.2,.3,.4][i]*.5)));check(middle(mixed.pixels),expectedMixed,'Mixed diffuse');
  r.setLightmapBlend(baked,1);const blendRestored=await sample();const blendRestoreDelta=compare(on.pixels,blendRestored.pixels);if(blendRestoreDelta||dark.bytes!==on.bytes||dark.draws!==on.draws||dark.dispatches!==on.dispatches)throw Error('Lightmap blend restore or resource mismatch');
  e.updateComponent('render',{material:rect});const left=await sample();check(middle(left.pixels),expected(red,albedo),'Atlas rect');
  e.updateComponent('render',{mesh:plain,material:baked});const fallback=await sample();
  e.updateComponent('render',{mesh,material:legacy});const restored=await sample();
  const changedChannels=compare(baseline.pixels,on.pixels),repeatDifferentChannels=compare(on.pixels,repeat.pixels),fallbackDifferentChannels=compare(baseline.pixels,fallback.pixels),restoreDifferentChannels=compare(baseline.pixels,restored.pixels);
  if(!changedChannels||repeatDifferentChannels||fallbackDifferentChannels||restoreDifferentChannels||baseline.draws!==on.draws||baseline.dispatches!==on.dispatches||baseline.bytes!==on.bytes)throw Error('Lightmap A/B, fallback or command mismatch');
  // Exercise the separate SH diffuse / specular IBL path as well as camera ambient.
  env.enabled=true;env.intensity=1;e.updateComponent('render',{material:legacy});const iblLegacy=await sample();
  e.updateComponent('render',{material:baked});r.setLightmapBlend(baked,0);const iblZero=await sample();
  const iblBlendZeroDelta=compare(iblLegacy.pixels,iblZero.pixels);if(iblBlendZeroDelta)throw Error('Zero blend must restore IBL exactly');
  env.enabled=false;env.intensity=saved.envIntensity;r.setLightmapBlend(baked,1);r.render(cam);await waitForGPUProfile(r);
  // Warm, paired GPU timestamps when available. No gameplay readback or display timing claim.
  const records={off:[],on:[],mixed:[]};
  if(p.supported){
   for(const order of [['off','on','mixed'],['mixed','on','off']])for(const mode of order){
    e.updateComponent('render',{material:mode==='off'?legacy:baked});r.setLightmapBlend(baked,mode==='mixed'?.8:1);p.interval=0;r.render(cam);await waitForGPUProfile(r);p.interval=1;
    for(let i=0;i<4;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const t=p.sample;if(t?.frame!==frame||t.gpuMs==null||t.truncated||t.passes['HDR opaque']==null)throw Error('Lightmap timestamp incomplete');records[mode].push({gpu:t.gpuMs,hdr:t.passes['HDR opaque'],cpu});}
   }
  }
  result={mode:'Native HDR fixture: authored irradiance, not a bake; paired warmed timestamps',resolution:[r.width,r.height],batchReuse,changedChannels,repeatDifferentChannels,fallbackDifferentChannels,restoreDifferentChannels,intensityRestoreDelta,blendZeroDelta,iblBlendZeroDelta,blendRestoreDelta,actualDark:middle(dark.pixels),expectedDark,actualMixed:middle(mixed.pixels),expectedMixed,actualQuarterIntensity:middle(reduced.pixels),expectedQuarterIntensity:expected(green,albedo.map(v=>v*.25)),expectedUV2:expected(green,albedo),actualUV2:middle(on.pixels),expectedAtlas:expected(red,albedo),actualAtlas:middle(left.pixels),uv2Bytes:mesh.uv2.size,atlasBytes:atlas.bytes,materialExtraBytes:baked.buffer.size-legacy.buffer.size,drawCalls:baseline.draws,dispatches:baseline.dispatches,allocatedDelta:on.bytes-baseline.bytes,timing:p.supported?Object.fromEntries(Object.entries(records).map(([k,a])=>[k,{gpuMs:summarizeSamples(a.map(v=>v.gpu)),hdrMs:summarizeSamples(a.map(v=>v.hdr)),cpuSubmitMs:summarizeSamples(a.map(v=>v.cpu))}])):null};
  // Exact representable HDR colors check the native RGB9E5 sampling path.
  // Actual baked atlas quantization is bounded separately at preparation time.
  const fixture=new Float32Array([4,1,.5,.25,8,2]);
  const formats={};let reference=null;
  p.interval=0;
  for(const format of ['rgba16float','auto']){
   const existing=new Set(r.textureManager.handles),tex=r.createLightmap(2,1,fixture,{format});
   if(!existing.has(tex))extraAtlases.push(tex);
   const mat=await r.createLightmappedMaterial({...options,lightmap:{texture:tex}});materials.push(mat);
   e.updateComponent('render',{mesh,material:mat});const frame=await sample();
   check(middle(frame.pixels),expected([.25,8,2],albedo),'Packed HDR '+format);
   if(!reference)reference=frame;
   formats[format]={format:tex.format,bytes:tex.bytes,differentChannels:compare(reference.pixels,frame.pixels),draws:frame.draws,dispatches:frame.dispatches};
  }
  if(formats.auto.format!=='rgb9e5ufloat'||formats.auto.bytes*2!==formats.rgba16float.bytes||formats.auto.differentChannels||formats.auto.draws!==formats.rgba16float.draws||formats.auto.dispatches!==formats.rgba16float.dispatches)throw Error('Packed HDR A/B mismatch');
  result.packedHDR=formats;
  // Validate the native compressed path with a nonzero constant block, or
  // the lazy RGB fallback on hardware without BC. No runtime encoder.
  const compressed=bc6hLightmapFixture(),bcSupported=d.features.has('texture-compression-bc');
  let fallbackCalls=0;const {width,height,ktx2,rgb}=compressed;
  const beforeCompressed=new Set(r.textureManager.handles);
  const full=r.createLightmap(width,height,rgb);
  if(!beforeCompressed.has(full))extraAtlases.push(full);
  const tex=await r.loadLightmap({width,height,ktx2,rgb:()=>{fallbackCalls++;return rgb;},format:'rgba16float'});
  if(!beforeCompressed.has(tex)&&tex!==full)extraAtlases.push(tex);
  const fullMat=await r.createLightmappedMaterial({...options,lightmap:{texture:full}});materials.push(fullMat);
  const compressedMat=await r.createLightmappedMaterial({...options,lightmap:{texture:tex}});materials.push(compressedMat);
  e.updateComponent('render',{material:fullMat});const fullFrame=await sample();
  e.updateComponent('render',{material:compressedMat});const compressedFrame=await sample();
  const compressedDelta=compare(fullFrame.pixels,compressedFrame.pixels);
  const maxCodeDelta=middle(compressedFrame.pixels).reduce((n,v,i)=>Math.max(n,Math.abs(v-middle(fullFrame.pixels)[i])),0);
  check(middle(compressedFrame.pixels),expected([...rgb.subarray(0,3)],albedo),'Native BC6H / fallback');
  if(maxCodeDelta>2||fallbackCalls!==Number(!bcSupported)||tex.bytes!==full.bytes/(bcSupported?8:1)||compressedFrame.draws!==fullFrame.draws||compressedFrame.dispatches!==fullFrame.dispatches)throw Error('Compressed HDR lightmap mismatch');
  result.nativeBC6H={supported:bcSupported,format:tex.format,bytes:tex.bytes,referenceBytes:full.bytes,fallbackCalls,differentChannels:compressedDelta,maxCodeDelta,actual:middle(compressedFrame.pixels),reference:middle(fullFrame.pixels)};
  // Two visible instances share a mesh/material/atlas but sample independent chart regions.
  const instanced=await r.createLightmappedMaterial({...options,lightmap:{texture:atlas,instanced:true}});materials.push(instanced);
  const x=Math.min(1.2,4*Math.tan(Math.PI/6)*r.width/r.height*.5),scale=x*.25;
  e.transform.setPosition(-x,10000,-4).setScale(scale,scale,scale);e.updateComponent('render',{material:rect});
  const other=actant('Lightmap second chart');other.transform.setPosition(x,10000,-4).setScale(scale,scale,scale);other.addComponent('render',{mesh,material:baked,lod:false,impostor:false,castShadows:false});r.setLightmapBlend(baked,1);p.interval=0;
  const split=await sample();const at=(pixels,xpos)=>{const px=Math.floor(r.width*(.5+.5*-xpos/(4*Math.tan(Math.PI/6)*r.width/r.height))),i=(Math.floor(r.height/2)*r.width+px)*4;return [...pixels.subarray(i,i+3)];};
  check(at(split.pixels,-x),expected(red,albedo),'Separate left');check(at(split.pixels,x),expected(green,albedo),'Separate right');
  e.updateComponent('render',{material:instanced});other.updateComponent('render',{material:instanced});r.setLightmapChart(e,[.5,1,0,0]);r.setLightmapChart(other,[.5,1,.5,0]);
  const shared=await sample(),batch=[...r.batches.values()].find(b=>b.material===instanced),different=compare(split.pixels,shared.pixels);if(different||batch?.items.length!==2||shared.draws!==split.draws-1||shared.dispatches!==split.dispatches-1)throw Error('Instanced atlas must preserve HDR and merge draws/dispatches');
  const unchanged=await sample();if(r.stats.lightmapInstanceUploadBytes!==0||compare(unchanged.pixels,shared.pixels))throw Error('Stable atlas instances must not upload or change');
  // Structural churn with two visible instanced lightmaps: preserve their binding.
  {
   const oldBinding=batch.renderGroup,oldAtlasBuffer=batch.atlasBuffer;
   const page=actant('Independent page beside atlas');page.transform.setPosition(80,10000,-4);page.addComponent('render',{mesh:plain,material:baked,lod:false,castShadows:false});
   const incremental=await sample(),atlasUploadBytes=r.stats.lightmapInstanceUploadBytes,instanceUploadBytes=r.stats.instanceUploadBytes;
   const retainedBinding=batch.renderGroup===oldBinding&&batch.atlasBuffer===oldAtlasBuffer;
   engine.world.touch();const forced=await sample(),forcedAtlasUploadBytes=r.stats.lightmapInstanceUploadBytes,forcedInstanceUploadBytes=r.stats.instanceUploadBytes;
   page.destroy();const removed=await sample();
   const differentChannels=compare(incremental.pixels,forced.pixels),restoreChannels=compare(shared.pixels,removed.pixels);
   if(!retainedBinding||atlasUploadBytes!==0||forcedAtlasUploadBytes<32||differentChannels||restoreChannels)throw Error('Instanced atlas structural refresh mismatch');
   r.setLightmapChart(e,[.5,1,.5,0]);const edited=await sample();check(at(edited.pixels,-x),expected(green,albedo),'Edited chart');
   r.setLightmapChart(e,[.5,1,0,0]);const restored=await sample(),editRestoreChannels=compare(shared.pixels,restored.pixels);
   if(editRestoreChannels)throw Error('Chart edit restore mismatch');
   result.atlasBatchReuse={instanceUploadBytes,forcedInstanceUploadBytes,atlasUploadBytes,forcedAtlasUploadBytes,retainedBinding,differentChannels,restoreChannels,editRestoreChannels};
  }
  e.transform.setPosition(-x,10000,-4.25);const moved=await sample();check(at(moved.pixels,-x),middle(baseline.pixels),'Moved receiver fallback');check(at(moved.pixels,x),expected(green,albedo),'Other receiver unchanged');
  e.transform.setPosition(-x,10000,-4);const returned=await sample();if(compare(shared.pixels,returned.pixels))throw Error('Returned receiver must restore exact HDR');
  r.bakingLights='off';const offAtlas=await sample();check(at(offAtlas.pixels,-x),middle(baseline.pixels),'Global bake off left');check(at(offAtlas.pixels,x),middle(baseline.pixels),'Global bake off right');if(r.stats.lightmapInstanceBytes!==0)throw Error('Atlas buffer retained with baking off');
  r.bakingLights='autobake';const back=await sample();const restoreAtlas=compare(shared.pixels,back.pixels);if(restoreAtlas)throw Error('AutoBake restore mismatch');
  result.instancedAtlas={mode:'Two actual visible receivers, separate materials versus one instanced atlas; native HDR, command counts, not timing',separateDraws:split.draws,sharedDraws:shared.draws,separateDispatches:split.dispatches,sharedDispatches:shared.dispatches,differentChannels:different,restoreAtlas,instances:2,atlasInstanceBytes:batch.atlasBuffer.size,afterOffBytes:0,actualLeft:at(shared.pixels,-x),actualRight:at(shared.pixels,x)};
  // Regional streaming reuses the existing GPU atlas lifecycle. Unique RGB
  // payload: no manually owned texture survives the last region release.
  {
   const regionalRGB=new Float32Array([2,1,.25,.5,3,1]);
   const nativeFixture=bc6hLightmapFixture(500,64);
   const cases=[{label:'regionalLightmaps',descriptor:{width:2,height:1,rgb:regionalRGB},bytes:8,left:[2,1,.25],right:[.5,3,1]},
    {label:'regionalNativeHDR',descriptor:{...nativeFixture,format:'rgba16float'},bytes:nativeFixture.width*nativeFixture.height*(bcSupported?1:8),left:[...nativeFixture.rgb.subarray(0,3)],right:[...nativeFixture.rgb.subarray(0,3)]}];
   const stream=new VisualStreaming(r,engine.world),originalPosition=Array.from(cam.transform.position),textureBytes=r.textureManager.bytes;
   const settle=()=>{for(let i=0;i<20;i++){stream.update(cam);if(stream.settled)return stream.report();}throw Error('Regional lightmap audit did not settle');};
   e.setComponentEnabled('render',false);other.setComponentEnabled('render',false);
   try{for(const {label,descriptor,bytes,left,right} of cases){
    stream.configure({contains:(tx,tz)=>tz===-1&&(tx===-1||tx===0),source:(tx)=>[{mesh,material:legacy,position:[tx===-1?-x:x,10000,-4],scale:[scale,scale,scale],castShadows:false,lightmap:{atlas:descriptor,rect:[.5,1,tx===-1?0:.5,0]}}]});
    const initial=settle(),first=await sample();
    check(at(first.pixels,-x),expected(left,albedo),'Regional left');check(at(first.pixels,x),expected(right,albedo),'Regional right');
    const handle=stream.tiles.get('-1,-1').entities[0].getComponent('render').material.lightmap;
    if(initial.failedChunks||initial.residentChunks!==2||initial.lightmaps.residentAtlases!==1||initial.lightmaps.residentBytes!==bytes||handle.owners.size!==2)throw Error('Regional HDR shared ownership mismatch');
    stream.release('-1,-1');const one=stream.report();if(handle.owners.size!==1||one.lightmaps.residentBytes!==bytes)throw Error('Shared regional atlas released early');
    cam.transform.setPosition(10000,10000,10000);const distant=settle();if(distant.residentChunks||r.textureManager.bytes!==textureBytes||r.textureManager.handles.has(handle))throw Error('Regional atlas not released');
    cam.transform.setPosition(...originalPosition);const returned=settle(),second=await sample(),differentChannels=compare(first.pixels,second.pixels);
    if(returned.lightmaps.residentBytes!==bytes||differentChannels)throw Error('Regional HDR reload mismatch');
    stream.disable();if(r.textureManager.bytes!==textureBytes)throw Error('Regional HDR disable leaked atlas');
    result[label]={format:handle.format,initial:initial.lightmaps,one:one.lightmaps,distant:distant.lightmaps,returned:returned.lightmaps,differentChannels,afterReleaseBytes:r.textureManager.bytes-textureBytes};
   }}finally{stream.disable();cam.transform.setPosition(...originalPosition);e.setComponentEnabled('render',true);other.setComponentEnabled('render',true);}
  }


 }finally{
  for(const e of entities.reverse())e.destroy();
  const owned=[...meshes.flatMap(m=>[m.vertex,m.index,m.uv2].filter(Boolean)),...materials.map(m=>m.buffer),...(ownsAtlas?[atlas.texture]:[]),...extraAtlases.map(t=>t.texture)];
  for(const m of materials){r.materials.delete(m);r.resources.release(m.buffer);}
  for(const m of meshes)releaseStaticMesh(r,m);
  if(ownsAtlas)r.releaseTexture(atlas);
  for(const t of extraAtlases)r.releaseTexture(t);
  for(const [c,enabled] of lights)c.actant.setComponentEnabled('light',enabled);
  Object.assign(env.ambient,saved.ambient);r.bakingLights=saved.bakingLights;env.enabled=saved.env;env.intensity=saved.envIntensity;env.background=saved.background;weather.enabled=saved.weather;r.fog.enabled=saved.fog;r.shadows.enabled=saved.shadows;r.occlusion.enabled=saved.occlusion;r.culling=saved.culling;r.geometryMetricsInterval=saved.metrics;r.lod.debug=saved.debug;r.lod.enabled=saved.lod;p.interval=saved.interval;
  try{r.render(returnCamera);await d.queue.onSubmittedWorkDone();}finally{const error=await d.popErrorScope();if(error)throw Error(error.message);}
  if(result){result.ownedBytesAfterRelease=owned.reduce((n,b)=>n+(r.resources.live.get(b)?.bytes??0),0);if(result.ownedBytesAfterRelease)throw Error('Lightmap fixture leaked resources');}
 }
 return result;
}
// Decode binary16 audit values; shader texture conversion happens on the device.
function decodeHalf(v){const exponent=(v>>10)&31,mantissa=v&1023;return exponent===0?mantissa*2**-24:(1+mantissa/1024)*2**(exponent-15);}
