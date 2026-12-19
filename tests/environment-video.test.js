import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {videoOptions,videoCubeBytes,VideoIBL,openEnvironmentVideo} from '../src/renderer/environment-video.js';
import {EnvironmentManager,prepareEnvironmentHDR} from '../src/renderer/environment.js';
import {Resources} from '../src/gpu/resources.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';
import {EditorProjects,editorRequest} from '../tools/editor-projects.js';
import {captureBakeLighting,matchesBakeLighting} from '../src/renderer/mobility.js';
const constantHDR=(rgb=[128,64,32])=>Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n'),Buffer.from(Array.from({length:8},()=>[...rgb,129]).flat())]);

test('native environment video audit fixtures are present with their original containers',async()=>{
 const webm=await readFile(new URL('../editor/audits/assets/environment-video.webm',import.meta.url));
 const mp4=await readFile(new URL('../editor/audits/assets/environment-video.mp4',import.meta.url));
 assert.equal(webm.readUInt32BE(0),0x1a45dfa3,'WebM EBML header');
 assert.equal(mp4.toString('ascii',4,8),'ftyp','MP4 file type box');
 assert.ok(mp4.includes(Buffer.from('avc1')),'H.264 sample entry');
 assert.ok(mp4.includes(Buffer.from('mdat')),'MP4 media data');
});

test('video profile sizes, native decoder requirement and cancellation',async()=>{
 assert.deepEqual(videoOptions(),{size:32,updateHz:2,loop:true});
 assert.deepEqual([32,64,128].map(videoCubeBytes),[65520,262128,1048560]);
 for(const options of [{size:16},{updateHz:0},{updateHz:61},{updateHz:1.5},{loop:1}])assert.throws(()=>videoOptions(options));
 const ac=new AbortController();ac.abort();await assert.rejects(openEnvironmentVideo('a.webm',{signal:ac.signal}),{name:'AbortError'});
 await assert.rejects(openEnvironmentVideo('a.webm'),/browser/);
});

test('GPU doubles: same cubemap across frames, cadence, SH copy, sky-only and retirement',async()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,COPY_SRC:8};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,STORAGE_BINDING:4};
 const counts={dispatches:0,copies:0,imports:0,closed:0,play:0};
 const resource=()=>({destroy(){},createView(){return {};}});
 const device={queue:{writeBuffer(){},writeTexture(){},onSubmittedWorkDone:async()=>{}},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:()=>({}),importExternalTexture:()=>{counts.imports++;return {};}};
 const resources=new Resources(device),r={device,resources,world:new World()},env=new EnvironmentManager(r);r.environment=env;
 const video=Object.assign(new EventTarget(),{readyState:2,videoWidth:64,videoHeight:32,currentTime:0,play:async()=>{counts.play++;},pause(){}});
 const producer=new VideoIBL(env,{video,close(){counts.closed++;}},videoOptions());producer.ggx=producer.diffuse={getBindGroupLayout:()=>({})};
 const encoder={beginComputePass:()=>({setPipeline(){},setBindGroup(){},dispatchWorkgroups(){counts.dispatches++;},end(){}}),copyBufferToBuffer(){counts.copies++;}};
 env.enabled=true;env.usePreparedHDR({kind:'environmentHDR',videoSource:'a.webm',videoOptions:producer.options,producer,size:32});env.prepare();
 const cube=env.texture;producer.prepare(encoder,0);assert.equal(counts.dispatches,7);assert.equal(counts.copies,9);assert.equal(producer.updates,1);assert.equal(counts.play,1);
 video.currentTime=.1;producer.prepare(encoder,.1);assert.equal(counts.dispatches,7);assert.equal(counts.copies,18);
 video.currentTime=.7;producer.prepare(encoder,.7);assert.equal(counts.dispatches,14);assert.equal(env.texture,cube);assert.equal(producer.updates,2);
 assert.equal(producer.report().bytes,65520+144+96);assert.equal(producer.report().decoderBytes,null);
 const lighting=captureBakeLighting(r);assert.equal(matchesBakeLighting(lighting,lighting),false);
 env.enabled=false;env.backgroundOnly=true;env.prepare();producer.prepare(encoder,.8);assert.equal(producer.status,'sky-only');assert.equal(producer.report().bytes,0);assert.equal(counts.dispatches,14);assert.ok(producer.external);
 env.background=false;env.prepare();await resources.waitForRetirements();assert.equal(counts.closed,1);assert.equal(env.video,null);assert.equal(resources.live.has(cube),false);assert.equal(producer.external,null);
 resources.dispose();assert.equal(resources.bytes,0);
});

test('video GUID, streamed import and authenticated byte ranges, standalone export',async t=>{
 const base=await mkdtemp(join(tmpdir(),'xe-video-'));t.after(()=>rm(base,{recursive:true,force:true}));
 const service=new EditorProjects(base),world=new World(),root=world.createActant('Main'),doc=serializeScene(root,{format:'entities'});
 const project=await service.run('create',{base,name:'Video',document:doc}),call=(op,data)=>service.run(op,{project:project.path,...data});
 const bytes=await readFile(new URL('../editor/audits/assets/environment-video.webm',import.meta.url));
 const server=createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');if(url.pathname==='/__editor/media'){try{await service.serveAsset(req,res,url);}catch{if(!res.headersSent)res.writeHead(403);res.end();}}else await editorRequest(req,res,service);});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
 const origin='http://127.0.0.1:'+server.address().port,upload=await fetch(origin,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-WebGPU-Editor':'1','X-WebGPU-Asset':'1','X-WebGPU-Asset-Meta':encodeURIComponent(JSON.stringify({op:'assetImport',data:{project:project.path,name:'Sky.webm'}}))},body:bytes});
 const item=await upload.json();assert.equal(upload.status,200,JSON.stringify(item));assert.ok(item.id);
 assert.deepEqual(await readFile(join(project.path,'assets','Sky.webm')),bytes);
 const source=await call('assetRead',{id:item.id,streamHDR:true,binary:true});assert.ok(source.videoURL);assert.equal(source.bytes,undefined);
 const url=origin+source.videoURL,headers={'sec-fetch-site':'same-origin'};
 const range=await fetch(url,{headers:{...headers,range:'bytes=2-9'}});assert.equal(range.status,206);assert.equal(range.headers.get('content-range'),`bytes 2-9/${bytes.length}`);assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(2,10));
 const head=await fetch(url,{method:'HEAD',headers});assert.equal(head.status,200);assert.equal(Number(head.headers.get('content-length')),bytes.length);
 assert.equal((await fetch(url,{headers:{...headers,range:'bytes=999999-'}})).status,416);
 assert.equal((await fetch(url,{headers:{'sec-fetch-site':'cross-site'}})).status,403);
 assert.equal((await fetch(url+'0',{headers})).status,403);
 doc.settings={environment:{background:{type:'video',asset:item.id,videoLoop:false,videoUpdateHz:2},lighting:{mode:'ibl'}}};await call('sceneSave',{name:'Main.json',document:doc});
 const wrong=structuredClone(doc);wrong.settings.environment.background.type='hdr';await assert.rejects(call('sceneSave',{name:'Main.json',document:wrong}),/type mismatch/);
 const result=await call('gameExport',{name:'Build',startScene:'Main.json',scenes:['Main.json'],settings:{quality:'performance',fps:30,resolution:[360,640],touch:true}});
 assert.deepEqual(await readFile(join(result.path,'toolbar.css')),await readFile(new URL('../editor/toolbar.css',import.meta.url)));
 const manifest=JSON.parse(await readFile(join(result.path,'game.json')));assert.equal(manifest.assets[item.id],'Sky.webm');assert.deepEqual(await readFile(join(result.path,'assets','Sky.webm')),bytes);
 const saved=JSON.parse(await readFile(join(result.path,'scenes','Main.json')));assert.equal(saved.settings.environment.background.type,'video');assert.equal(saved.settings.environment.background.videoLoop,false);assert.equal(saved.settings.environment.background.videoUpdateHz,2);await assert.rejects(stat(join(result.path,'editor')),{code:'ENOENT'});
 const hdr=constantHDR();
 const light=await call('assetImport',{name:'Light.hdr',base64:hdr.toString('base64')});
 const hybrid=structuredClone(doc);hybrid.settings={environment:{background:{type:'video',asset:item.id,videoFrameRate:5},lighting:{mode:'ibl',source:'asset',asset:light.id}}};
 await call('sceneSave',{name:'Main.json',document:hybrid});
 const invalid=structuredClone(hybrid);invalid.settings.environment.lighting.asset=item.id;await assert.rejects(call('sceneSave',{name:'Main.json',document:invalid}),/static/);
 const exported=await call('gameExport',{name:'Hybrid',startScene:'Main.json',scenes:['Main.json'],settings:{quality:'performance',fps:30,resolution:[360,640],touch:true}});
 const hybridManifest=JSON.parse(await readFile(join(exported.path,'game.json')));assert.equal(hybridManifest.assets[light.id],'Light.hdr');assert.equal(hybridManifest.assets[item.id],'Sky.webm');
 assert.deepEqual(await readFile(join(exported.path,'assets','Light.hdr')),hdr);assert.deepEqual(await readFile(join(exported.path,'assets','Sky.webm')),bytes);
});

test('independent scene sources and legacy cadence migration',async()=>{
 const {sceneSettings,validateSceneSettingsAssets}=await import('../src/core/scene-settings.js');
 const {referencedAssets}=await import('../src/core/scene-references.js');
 const sky='asset-00000000-0000-0000-0000-000000000001',ibl='asset-00000000-0000-0000-0000-000000000002';
 const old=sceneSettings({environment:{background:{type:'video',asset:sky,videoUpdateHz:5},lighting:{mode:'ibl'}}});
 assert.equal(old.environment.lighting.source,'background');assert.equal(old.environment.lighting.videoUpdateHz,5);assert.equal(old.environment.background.videoFrameRate,0);
 const s=sceneSettings({environment:{background:{type:'video',asset:sky,videoFrameRate:10},lighting:{mode:'ibl',source:'asset',asset:ibl}}});
 assert.deepEqual(sceneSettings(JSON.parse(JSON.stringify(s))),s);assert.deepEqual([...referencedAssets({settings:s,nodes:[]})],[sky,ibl]);
 assert.throws(()=>sceneSettings({environment:{lighting:{source:'asset'}}}),/requires an asset/);
 assert.throws(()=>sceneSettings({environment:{background:{videoFrameRate:61}}}));
 const assets=new Map([[sky,{kind:'environmentHDR',videoSource:'v.webm'}],[ibl,{kind:'environmentHDR'}]]);validateSceneSettingsAssets(s,assets);
 assets.set(ibl,assets.get(sky));assert.throws(()=>validateSceneSettingsAssets(s,assets),/static/);
});

test('hybrid reuses static lighting, caps only background frames, never dispatches dynamic IBL, closes held frames',async()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,COPY_SRC:8};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,STORAGE_BINDING:4};
 const oldFrame=globalThis.VideoFrame;let captures=0,closed=0,mediaClosed=0,dispatches=0,copies=0,imports=0;
 globalThis.VideoFrame=class{constructor(video){this.time=video.currentTime;captures++;}close(){closed++;}};
 const resource=()=>({destroy(){},createView(){return {};}});
 const device={queue:{writeBuffer(){},writeTexture(){},onSubmittedWorkDone:async()=>{}},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:()=>({}),importExternalTexture:({source})=>{imports++;return {source};}};
 const resources=new Resources(device),r={device,resources,world:new World()},env=new EnvironmentManager(r);r.environment=env;
 try{
  const staticHDR=prepareEnvironmentHDR(constantHDR(),4);
  env.enabled=true;env.background=true;env.usePreparedHDR(staticHDR);env.prepare();const cube=env.texture,sh=Array.from(env.data.slice(0,36));
  const video=Object.assign(new EventTarget(),{readyState:2,videoWidth:64,videoHeight:32,currentTime:0,play:async()=>{},pause(){}});
  const producer=new VideoIBL(env,{video,close(){mediaClosed++;}},videoOptions());
  const descriptor={kind:'environmentHDR',videoSource:'a.webm',videoOptions:producer.options,producer,size:32};
  env.setSources(descriptor,staticHDR);env.setVideoFrameRate(5);env.prepare();
  const encoder={beginComputePass(){dispatches++;throw Error('Unexpected dynamic IBL');},copyBufferToBuffer(){copies++;}};
  env.prepareVideos(encoder,0);assert.equal(producer.external.source.time,0);env.finishVideos();
  video.currentTime=.1;env.prepareVideos(encoder,.1);assert.equal(producer.external.source.time,0);env.finishVideos();
  video.currentTime=.25;env.prepareVideos(encoder,.25);assert.equal(producer.external.source.time,.25);env.finishVideos();
  assert.equal(captures,2);assert.equal(imports,2);assert.equal(closed,1);assert.equal(producer.report().skyUpdates,2);assert.equal(producer.report().heldFrames,1);
  assert.equal(producer.updates,0);assert.equal(dispatches,0);assert.equal(copies,0);assert.equal(env.texture,cube);assert.deepEqual(Array.from(env.data.slice(0,36)),sh);assert.equal(producer.ggx,undefined);
  env.background=false;env.prepare();assert.equal(mediaClosed,1);assert.equal(closed,2);assert.equal(env.skyVideo,null);assert.equal(env.texture,cube);
  env.useProcedural();await resources.waitForRetirements();
 }finally{globalThis.VideoFrame=oldFrame;resources.dispose();}
});


test('separate static sky fallback has its own cube, budget and fence lifecycle',async()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
 const resource=()=>({destroy(){},createView(){return {};}}),device={queue:{writeBuffer(){},writeTexture(){},onSubmittedWorkDone:async()=>{}},createBuffer:resource,createTexture:resource,createSampler:()=>({}),pushErrorScope(){},popErrorScope:async()=>null};
 const resources=new Resources(device),r={device,resources,world:new World()},env=new EnvironmentManager(r);
 const source=rgb=>prepareEnvironmentHDR(constantHDR(rgb),4);
 const lighting=source([128,64,32]),background=source([32,64,128]);background.background={status:'device-limit',width:4,height:2,bytes:0};
 env.enabled=true;env.background=true;env.usePreparedHDR(lighting);env.prepare();const lightCube=env.texture;
 env.setSources(background,lighting);const baseline=resources.bytes;r.resourcePolicy={plan:{trackedTarget:baseline+1},pendingLODBytes:0};env.prepare();await env.independentSkyTask;
 assert.equal(resources.bytes,baseline);assert.equal(env.backgroundReport.status,'independent-sky-unavailable');assert.equal(env.skyDrawable,false);assert.equal(env.texture,lightCube);
 env.background=false;env.prepare();delete r.resourcePolicy;env.background=true;env.prepare();await env.independentSkyTask;
 const skyCube=env.independentSky.texture;assert.notEqual(skyCube,lightCube);assert.equal(env.texture,lightCube);assert.equal(env.skyDrawable,true);assert.equal(env.backgroundReport.status,'reduced');
 env.background=false;env.prepare();await resources.waitForRetirements();assert.equal(resources.live.has(skyCube),false);assert.equal(env.texture,lightCube);
 env.background=true;env.prepare();await env.independentSkyTask;assert.ok(env.independentSky);assert.notEqual(env.independentSky.texture,skyCube);
 env.useProcedural();env.enabled=false;env.background=false;env.prepare();await resources.waitForRetirements();resources.dispose();assert.equal(resources.bytes,0);
});

test('uncapped background retains last decoded frame across seek and buffering at loop boundary',()=>{
 const old=globalThis.VideoFrame;let closed=0,imports=0;
 globalThis.VideoFrame=class{constructor(video){this.time=video.currentTime;}close(){closed++;}};
 const device={createSampler:()=>({}),importExternalTexture:({source})=>{imports++;return {source};}};
 const env={device,resources:{releaseAfterQueue(){}},enabled:false,skyVisible:true};
 const video=Object.assign(new EventTarget(),{readyState:2,seeking:false,videoWidth:64,videoHeight:32,currentTime:1.9,play:async()=>{},pause(){}});
 const producer=new VideoIBL(env,{video,close(){}},videoOptions());
 try{
  producer.prepare({},1.9);assert.equal(producer.external.source.time,1.9);
  video.seeking=true;video.readyState=1;video.currentTime=0;producer.prepare({},2);assert.equal(producer.external.source.time,1.9);assert.equal(imports,1);
  video.seeking=false;video.readyState=2;producer.prepare({},2.1);assert.equal(producer.external.source.time,0);assert.equal(imports,2);assert.equal(closed,1);
  producer.prepare({},2.11);assert.equal(imports,2);assert.equal(producer.report().heldFrames,1);
  producer.close();assert.equal(closed,2);
 }finally{globalThis.VideoFrame=old;}
});
