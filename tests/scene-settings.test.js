import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,open} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sceneSettings,sceneSettingsSchema,applySceneSettings} from '../src/core/scene-settings.js';
import {World} from '../src/core/world.js';
import {Physics} from '../src/physics/physics.js';
import {ScriptSystem} from '../src/core/scripts.js';
import {SceneManager} from '../src/core/scene-manager.js';
import {serializeScene,instantiateScene,prefabDocument,createWorkerScenePresentation} from '../src/core/scene.js';
import {SceneSession} from '../editor/session.js';
import {referencedAssets} from '../src/core/scene-references.js';
import {decodeHDR,prepareEnvironmentHDR,prepareEnvironmentHDRStream,EnvironmentManager} from '../src/renderer/environment.js';
import {PostProcessing} from '../src/renderer/postprocessing.js';
import {Resources} from '../src/gpu/resources.js';
import {EditorProjects,editorRequest} from '../tools/editor-projects.js';
import {ProjectResources} from '../src/assets/project-resources.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {projectRequest} from '../editor/projects.js';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
const id='asset-00000000-0000-0000-0000-000000000a01';
function hdr(){return Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 2\n'),Buffer.from(Array.from({length:4},()=>[128,64,32,131]).flat())]);}
function doc(){const world=new World(),root=world.createActant('Level'),camera=world.createActant('Camera');root.addChild(camera);camera.addComponent('camera');return serializeScene(root,{format:'entities'});}
function engine(){const world=new World(),e={world,root:world.root,physics:new Physics(world),renderer:{meshes:new Set(),materials:new Set()},createActant:name=>world.createActant(name)};e.scenes=new SceneManager(e);e.scripts=new ScriptSystem(e);return e;}
test('scene defaults, canonical spatial lights, strict validation and detached authored data',()=>{
    const a=sceneSettings(),b=sceneSettings();a.environment.lighting.color[0]=8;assert.notEqual(a.environment.lighting.color[0],b.environment.lighting.color[0]);assert.ok(Object.isFrozen(sceneSettingsSchema.environment.lighting.color.value));
    for(const bad of [null,{unknown:1},{physics:{gravity:[0,0]}},{environment:{lighting:{mode:'ambientLight'}}},{environment:{fog:{start:.9,end:.8}}},{environment:{background:{type:'hdr'}}},{environment:{background:{type:'procedural',asset:id}}},{rendering:{exposure:0}},{rendering:{bloom:'true'}}])assert.throws(()=>sceneSettings(bad));
    const world=new World(),actor=world.createActant();assert.throws(()=>actor.addComponent('light',{type:'ambient'}));actor.addComponent('light',{type:'directional'});assert.throws(()=>actor.updateComponent('light',{type:'ambient'}));
});
test('authoring settings roundtrip in both scene formats, but never in a prefab; headless scene switching restores gravity',()=>{
    const e=engine(),session=new SceneSession(e,new Map()),settings=sceneSettings({physics:{gravity:[0,-3,0]},rendering:{bloom:true}});
    session.settings=settings;const child=e.createActant('Child');session.root.addChild(child);
    const v1=session.snapshot(),v2=session.document();assert.deepEqual(v1.settings,settings);assert.deepEqual(v2.settings,settings);assert.ok(!Object.hasOwn(session.prefab(child),'settings'));assert.throws(()=>prefabDocument(v1));
    session.replace(v2);assert.deepEqual(session.settings,settings);session.replace(v1);assert.deepEqual(session.settings,settings);
    const a=e.scenes.load({...doc(),settings}),b=e.scenes.load({...doc(),settings:{physics:{gravity:[0,0,0]}}},{additive:true});assert.deepEqual(e.physics.gravity,[0,0,0]);
    e.scenes.unload(b);assert.equal(e.scenes.current,a);assert.deepEqual(e.physics.gravity,[0,-3,0]);const revision=e.scenes.settingsRevision;
    const next=e.scenes.settings;next.physics.gravity=[0,-2,0];e.scenes.configureSettings(next);assert.equal(e.scenes.settingsRevision,revision+1);assert.deepEqual(e.physics.gravity,[0,-2,0]);e.scenes.configureSettings(next);assert.equal(e.scenes.settingsRevision,revision+1);e.scenes.clear();assert.deepEqual(e.physics.gravity,[0,-9.81,0]);
});
test('HDR preparation retains only derived lighting and uses independent background and IBL uniforms',()=>{
    assert.throws(()=>decodeHDR(hdr(),16),/budget/);const prepared=prepareEnvironmentHDR(hdr(),4);assert.equal(prepared.kind,'environmentHDR');assert.ok(!Object.hasOwn(prepared,'pixels'));
    globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};const world=new World(),device={queue:{writeTexture(){},writeBuffer(){}},createBuffer:({size})=>({size,destroy(){}}),createTexture:d=>({d,createView:v=>v,destroy(){}}),createSampler:()=>({})};
    const r={world,device,resources:new Resources(device),shadows:{}},e=r.environment=new EnvironmentManager(r),assets=new Map([[id,prepared]]),target={renderer:r};r.postprocessing=new PostProcessing(r);
    const settings=sceneSettings({environment:{background:{type:'hdr',asset:id,intensity:2},lighting:{mode:'none'}}});applySceneSettings(target,settings,assets);e.prepare();assert.equal(e.skyVisible,true);assert.equal(e.data[36],0);assert.equal(e.data[38],2);assert.equal(e.data[39],0);const revision=e.revision;
    settings.environment.background.type='solid';settings.environment.lighting.mode='ibl';settings.environment.lighting.intensity=3;applySceneSettings(target,settings,assets);e.prepare();assert.equal(e.skyVisible,false);assert.equal(e.data[36],3);assert.equal(e.data[38],0);assert.equal(e.data[39],1);assert.equal(e.revision,revision);
    settings.environment.lighting.mode='ambient';applySceneSettings(target,settings,assets);e.prepare();assert.equal(e.ambient.intensity,3);assert.equal(e.data[39],0);assert.equal(e.residentSize,1);assert.throws(()=>applySceneSettings(target,settings,new Map()),/Missing HDR/);r.resources.dispose();
});
test('HDR asset saved, reopened and included in standalone export; invalid asset type rejected',async t=>{
    const base=await mkdtemp(join(tmpdir(),'xe-environment-'));t.after(()=>rm(base,{recursive:true,force:true}));const service=new EditorProjects(base),document=doc(),project=await service.run('create',{base,name:'Environment',document}),call=(op,data={})=>service.run(op,{project:project.path,...data});
    const sky=await call('assetImport',{name:'Sky.hdr',base64:hdr().toString('base64')});assert.deepEqual(await call('hdrAssets'),[{id:sky.id,path:'Sky.hdr'}]);document.settings=sceneSettings({environment:{background:{type:'solid',asset:sky.id},lighting:{mode:'ibl'}}});assert.ok(referencedAssets(document).has(sky.id));
    const text=await call('assetCreate',{kind:'text',name:'Text'}),bad=structuredClone(document);bad.settings.environment.background.asset=text.id;await assert.rejects(call('sceneSave',{name:'Main.json',document:bad}),/Expected HDR/);
    await call('sceneSave',{name:'Main.json',document});const saved=JSON.parse(await readFile(join(project.path,'scenes','Main.json')));assert.deepEqual(saved.settings,document.settings);
    const resources=new ProjectResources(engine(),new Map(),async key=>({path:'Sky.hdr',bytes:hdr()}));await resources.prepare(saved);assert.equal(resources.assets.get(sky.id).kind,'environmentHDR');resources.releaseUnused({version:1,nodes:[]});assert.equal(resources.assets.has(sky.id),false);
    const result=await call('gameExport',{name:'Build',startScene:'Main.json',scenes:['Main.json'],settings:{}});assert.deepEqual(await readFile(join(result.path,'assets','Sky.hdr')),hdr());assert.deepEqual(JSON.parse(await readFile(join(result.path,'scenes','Main.json'))).settings,document.settings);
});
test('actual Worker applies scene gravity to rigidbody motion',async()=>{
    const world=new World(),root=world.createActant('Scene'),ball=world.createActant('Ball');root.addChild(ball);ball.transform.setPosition(0,10,0);ball.addComponent('collider',{type:'sphere',radius:.25});ball.addComponent('rigidbody',{type:'dynamic',mass:1});const scene=serializeScene(root,{format:'entities'});scene.settings=sceneSettings({physics:{gravity:[0,0,0]}});
    const {client}=openTestWorker();try{const ready=await client.request('init',{scene,startPaused:true});Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz});const i=ready.targets.findIndex(a=>a.guid===ball.guid);assert.ok(i>=0);const initial=await client.snapshot();for(let k=0;k<30;k++)await client.step();const after=await client.snapshot(initial.buffer);assert.equal(new Float32Array(after.buffer)[i*17+14],10);assert.ok(!Object.hasOwn(after,'settings'));await client.close();}finally{client.dispose();}
});
test('runtime settings reach Main on the next exchange and are not resent unchanged',async()=>{
    const {asset}=await import('./fixtures/scene-settings-script.js'),world=new World(),root=world.createActant('Scene');root.addComponent('script',{asset});const scene=serializeScene(root,{format:'entities'});scene.settings=sceneSettings();
    const {client}=openTestWorker();try{await client.request('init',{scene,startPaused:true,moduleURL:new URL('./fixtures/scene-settings-script.js',import.meta.url).href});await client.step();const changed=await client.exchange(undefined,{capture:false});assert.equal(changed.settings.environment.lighting.mode,'none');assert.deepEqual(changed.settings.physics.gravity,[0,-4,0]);await client.step();assert.ok(!Object.hasOwn(await client.exchange(undefined,{capture:false}),'settings'));await client.close();}finally{client.dispose();}
});

function chunked(bytes,step=7){let offset=0;return new ReadableStream({pull(controller){if(offset===bytes.length){controller.close();return;}controller.enqueue(bytes.subarray(offset,offset+=Math.min(step,bytes.length-offset)));}});}
test('streamed raw and RLE HDR preserve small-image lighting exactly and reject invalid/cancelled input',async()=>{
    const rle=Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 8\n'),...Array.from({length:2},()=>Buffer.from([2,2,0,8,136,128,136,64,136,32,136,131]))]);
    for(const bytes of [hdr(),rle]){
        const a=prepareEnvironmentHDR(bytes,4),b=await prepareEnvironmentHDRStream(chunked(bytes),4,{maxSourceBytes:bytes.length});assert.deepEqual(b,a);
        await assert.rejects(prepareEnvironmentHDRStream(chunked(bytes.subarray(0,-1)),4,{maxSourceBytes:bytes.length}),/Truncated HDR/);
        await assert.rejects(prepareEnvironmentHDRStream(chunked(bytes),4,{maxSourceBytes:bytes.length-1}),/source exceeds/);
    }
    const e=engine(),policy=e.renderer.resourcePolicy=new ResourcePolicy({bytes:0},4),work=new CooperativeWork(e),controller=new AbortController();controller.abort();
    await assert.rejects(prepareEnvironmentHDRStream(chunked(hdr()),4,{maxSourceBytes:1024,work,signal:controller.signal}));assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);
});
test('HDR over 64 MiB uses bounded real project HTTP streaming with original bytes unchanged',async t=>{
    const base=await mkdtemp(join(tmpdir(),'xe-large-hdr-'));t.after(()=>rm(base,{recursive:true,force:true}));const service=new EditorProjects(base),document=doc(),project=await service.run('create',{base,name:'LargeHDR',document}),call=(op,data={})=>service.run(op,{project:project.path,...data});
    // Write a 64 MiB + 32 KiB raw RGBE fixture directly to disk, not a large JS allocation.
    const sky=await call('assetImport',{name:'Sky.hdr',base64:hdr().toString('base64')}),path=join(project.path,'assets','Sky.hdr'),width=8192,height=2049,header=Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`),row=Buffer.alloc(width*4);
    row.fill(Buffer.from([128,64,32,131]));const handle=await open(path,'w');try{await handle.writeFile(header);for(let y=0;y<height;y++)await handle.writeFile(row);}finally{await handle.close();}
    const length=header.length+width*height*4;assert.ok(length>64*1048576);
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
    const url=`http://127.0.0.1:${server.address().port}`,original=globalThis.fetch;globalThis.fetch=(path,options)=>original(new URL(path,url),options);
    try{
        await assert.rejects(projectRequest('assetRead',{project:project.path,id:sky.id,maxBytes:64*1048576}),/read budget/);
        const e=engine(),policy=e.renderer.resourcePolicy=new ResourcePolicy({bytes:0},4),resources=new ProjectResources(e,new Map(),(id,maxBytes,signal,options)=>projectRequest('assetRead',{project:project.path,id,maxBytes:Math.min(maxBytes,policy.streamingSourceBudget()),...options},signal));
        const settings=sceneSettings({environment:{background:{type:'hdr',asset:sky.id},lighting:{mode:'ibl'}}});document.settings=settings;
        await resources.prepare(document);const prepared=resources.assets.get(sky.id);assert.equal(prepared.kind,'environmentHDR');assert.equal(prepared.size,128);assert.deepEqual(prepared.cube,prepareEnvironmentHDR(hdr(),128).cube);assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);
        await call('sceneSave',{name:'Main.json',document});assert.deepEqual(JSON.parse(await readFile(join(project.path,'scenes','Main.json'))).settings,settings);
        const verify=await open(path,'r');try{assert.equal((await verify.stat()).size,length);const last=Buffer.alloc(row.length);await verify.read(last,0,last.length,length-last.length);assert.deepEqual(last,row);}finally{await verify.close();}
        resources.releaseUnused({version:1,nodes:[]});assert.equal(resources.assets.has(sky.id),false);
    }finally{globalThis.fetch=original;}
});

test('quality inheritance and weather processing are independent of weather state',async()=>{
    const {qualityProfiles,subsystemQualityProfiles,resolveQualityPreset,resourcePlan}=await import('../src/gpu/resource-policy.js');
    const {WeatherController}=await import('../src/renderer/environment.js');
    const {applyPostPreset}=await import('../src/renderer/post-presets.js');
    assert.deepEqual(qualityProfiles,['performance','balanced','realistic','auto','manual']);
    assert.deepEqual(subsystemQualityProfiles,[...qualityProfiles,'global']);
    assert.throws(()=>resourcePlan('global',4));
    const policy=new ResourcePolicy({bytes:0},2),weather=new WeatherController();
    policy.configure('realistic');weather.configureQuality('global',policy);weather.transitionTo('rain',{duration:0});
    assert.equal(weather.processing.rainCount,3600);assert.equal(weather.processing.cloudOctaves,3);assert.equal(weather.frame.rain,1);
    policy.configure('performance');weather.refreshQuality(policy);assert.equal(weather.processing.rainCount,800);assert.equal(weather.frame.rain,1);
    weather.configureQuality('realistic',policy);weather.refreshQuality(policy);assert.equal(weather.processing.cloudOctaves,3);
    assert.equal(resolveQualityPreset('auto',policy),'performance');
    const manual={rainCount:17,snowCount:9,cloudOctaves:2};weather.configureQuality('manual',policy,manual);assert.deepEqual(weather.processing,manual);
    assert.throws(()=>weather.configureQuality('manual',policy,{...manual,cloudOctaves:2.5}));
    const post={r:{resourcePolicy:policy},ao:{enabled:true}};applyPostPreset(post,'global','ao');assert.equal(post.ao.quality,'low');policy.configure('realistic');applyPostPreset(post,'global','ao');assert.equal(post.ao.quality,'high');assert.equal(post.ao.preset,'global');assert.equal(post.ao.enabled,true);
    policy.configure('manual');assert.equal(resolveQualityPreset('global',policy),'realistic');
    const settings=sceneSettings({environment:{weather:{enabled:true,preset:'snow',qualityPreset:'manual',rainCount:17,snowCount:9,cloudOctaves:2}},rendering:{ambientOcclusionPreset:'global',bloomPreset:'manual',bloomRadius:2}});
    assert.deepEqual(sceneSettings(JSON.parse(JSON.stringify(settings))),settings);
    assert.throws(()=>sceneSettings({environment:{weather:{cloudOctaves:1.5}}}));
    assert.throws(()=>sceneSettings({environment:{weather:{qualityPreset:'ultra'}}}));
    assert.equal(settings.environment.weather.preset,'snow');
});

test('lighting profiles and GI authored settings are strictly validated and persist',()=>{
 const input={environment:{lighting:{mode:'ibl',qualityPreset:'manual',cubeSize:128}},rendering:{ambientOcclusion:true,ambientOcclusionMode:'horizon',ambientOcclusionPreset:'manual',ambientOcclusionQuality:'medium'},globalIllumination:{enabled:true,qualityPreset:'manual',samples:7,resolutionDivisor:2,radius:2,intensity:.4}};
 const s=sceneSettings(input);assert.deepEqual(sceneSettings(JSON.parse(JSON.stringify(s))),s);assert.throws(()=>sceneSettings({environment:{lighting:{cubeSize:16}}}));assert.throws(()=>sceneSettings({globalIllumination:{samples:17}}));assert.throws(()=>sceneSettings({globalIllumination:{resolutionDivisor:3}}));assert.throws(()=>sceneSettings({globalIllumination:{intensity:5}}));
});

test('all remaining post effects use authored native keys, independent presets and roundtrip',()=>{
    const e=engine(),r=e.renderer;
    r.environment={ambient:{},weather:{configureQuality(){},disable(){}},wind:{configure(){}}};
    r.postprocessing=new PostProcessing(r);r.shadows={};
    const s=sceneSettings({rendering:{streak:{enabled:true,preset:'manual',length:2,intensity:.6},flare:{enabled:true,preset:'manual',hdr:false},vignette:{enabled:true,preset:'balanced'},autoExposure:{enabled:true,preset:'manual',min:.2,max:3},grading:{enabled:true,preset:'manual',contrast:1.3},lut:{enabled:true,preset:'manual',look:'warm',resolution:33,intensity:.8},aa:{enabled:true,preset:'realistic'},sharpen:{enabled:true,preset:'manual',intensity:.7},bloom:true,bloomPreset:'manual',bloomMode:'classic'},globalIllumination:{enabled:true,intensity:3,debug:true}});
    const session=new SceneSession(e,new Map());session.settings=s;const document=session.document();assert.deepEqual(document.settings,s);session.replace(document);assert.deepEqual(session.settings,s);
    applySceneSettings(e,s);const post=r.postprocessing;
    for(const name of ['streak','flare','vignette','autoExposure','grading','lut','aa','sharpen']){assert.equal(post[name].enabled,true,name);assert.equal(post[name].preset,s.rendering[name].preset);}
    assert.equal(post.streak.length,2);assert.equal(post.streak.intensity,.6);assert.equal(post.flare.hdr,false);assert.equal(post.vignette.intensity,.18);assert.equal(post.autoExposure.min,.2);assert.equal(post.grading.contrast,1.3);assert.equal(post.lut.look,'warm');assert.equal(post.lut.resolution,33);assert.equal(post.lut.intensity,.8);assert.equal(post.aa.quality,'high');assert.equal(post.sharpen.intensity,.7);assert.equal(post.bloom.mode,'classic');assert.equal(post.gi.intensity,3);assert.equal(post.gi.debug,true);
    applySceneSettings(e,sceneSettings());for(const name of ['streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'])assert.equal(post[name].enabled,false,name);
    assert.throws(()=>sceneSettings({rendering:{lut:{look:'unknown'}}}));assert.throws(()=>sceneSettings({rendering:{autoExposure:{min:2,max:1}}}));assert.ok(Object.isFrozen(sceneSettingsSchema.rendering.lut.look.options));
});

test('shadow presets and volumetric scene authoring have a single persistent contract',async()=>{
 const {ShadowManager}=await import('../src/renderer/shadows.js');
 const s=sceneSettings({rendering:{shadows:false},volumetricLighting:{enabled:true,qualityPreset:'manual',steps:12,maxLocalLights:2,density:.1}});assert.equal(s.shadows.enabled,false);assert.equal(Object.hasOwn(s.rendering,'shadows'),false);assert.deepEqual(sceneSettings(JSON.parse(JSON.stringify(s))),s);
 const manager=Object.create(ShadowManager.prototype);manager.renderer={resourcePolicy:{plan:{animationPreset:'performance',trackedTarget:256*1048576}}};manager.configureQuality({...s.shadows,enabled:true});assert.equal(manager.resolution,512);assert.equal(manager.maxViews,2);assert.equal(manager.maxCascades,1);
 manager.renderer.resourcePolicy.plan.animationPreset='realistic';manager.refreshQuality();assert.equal(manager.resolution,2048);assert.equal(manager.filter,'pcss');
 manager.configureQuality({...s.shadows,qualityPreset:'manual',resolution:256,maxViews:4,filter:'light'});assert.equal(manager.resolution,256);assert.equal(manager.maxViews,4);assert.equal(manager.filter,'light');
 assert.throws(()=>sceneSettings({volumetricLighting:{steps:33}}));assert.throws(()=>sceneSettings({shadows:{resolution:123}}));
});


test('scene composes system-owned immutable authoring descriptors by identity',async()=>{
    const {backgroundFields,lightingFields,weatherFields}=await import('../src/renderer/environment.js');
    const {fogFields}=await import('../src/renderer/fog.js');
    const {windFields,WindField}=await import('../src/renderer/wind.js');
    const {physicsFields}=await import('../src/physics/physics.js');
    const {renderingFields,giFields}=await import('../src/renderer/post-presets.js');
    const {shadowFields}=await import('../src/renderer/shadows.js');
    const {volumeFields}=await import('../src/renderer/volumetric.js');
    const {lightmappingFields}=await import('../src/renderer/material-policy.js');
    const {subsystemQualityField}=await import('../src/gpu/resource-policy.js');
    const s=sceneSettingsSchema;
    for(const [actual,owner] of [[s.environment.background,backgroundFields],[s.environment.lighting,lightingFields],[s.environment.weather,weatherFields],[s.environment.fog,fogFields],[s.environment.wind,windFields],[s.physics,physicsFields],[s.rendering,renderingFields],[s.shadows,shadowFields],[s.globalIllumination,giFields],[s.volumetricLighting,volumeFields],[s.lightmapping,lightmappingFields]]){
        assert.equal(actual,owner);assert.ok(Object.isFrozen(owner));
    }
    assert.equal(s.environment.lighting.qualityPreset,subsystemQualityField);
    assert.equal(s.globalIllumination.qualityPreset,subsystemQualityField);
    const world=new World(),physics=new Physics(world),wind=new WindField(world),defaults=sceneSettings();
    assert.deepEqual(physics.gravity,defaults.physics.gravity);
    assert.deepEqual(wind.settings,defaults.environment.wind);
    physics.gravity[1]=0;assert.equal(sceneSettings().physics.gravity[1],-9.81);
    assert.throws(()=>sceneSettings({globalIllumination:{samples:3}}));
});

test('native HDR background preserves RGBE rows, independent of IBL quality and budget fallback',async()=>{
    const {releaseEnvironmentSky}=await import('../src/renderer/environment.js');
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
    const header=Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 3 +X 4\n'),pixels=Buffer.from(Array.from({length:48},(_,i)=>i%4===3?128+(i>>2)%4:(i*13)%256)),source=Buffer.concat([header,pixels]);
    const stream=bytes=>new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.subarray(i,i+7));c.close();}});
    let scopes=0,created=0;const writes=[],device={limits:{maxTextureDimension2D:8192},pushErrorScope(){scopes++;},async popErrorScope(){scopes--;return null;},createTexture:d=>{created++;return {d,createView:()=>({d}),destroy(){}};},createBuffer:({size})=>({size,destroy(){}}),createSampler:()=>({}),queue:{writeTexture(dst,data,layout,extent){writes.push({dst,data:Buffer.from(data),layout,extent});},writeBuffer(){},onSubmittedWorkDone:async()=>{}}};
    const resources=new Resources(device),policy=new ResourcePolicy(resources,4),renderer={world:new World(),device,resources,resourcePolicy:policy},work=new CooperativeWork({renderer});
    const prepared=await prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer,work});
    assert.deepEqual(prepared.background,{width:4,height:3,bytes:48,status:'native'});assert.deepEqual(Buffer.concat(writes.map(w=>w.data)),pixels);assert.equal(writes[0].dst.texture.d.format,'rgba8uint');assert.equal(scopes,0);assert.equal(resources.bytes,48);assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.ok(!Object.hasOwn(prepared,'pixels'));
    const environment=new EnvironmentManager(renderer);environment.usePreparedHDR(prepared);assert.equal(environment.skyView,prepared.skyView);environment.size=2;assert.equal(environment.skyView,prepared.skyView);environment.useProcedural();assert.equal(environment.skyView,environment.skyFallback);
    releaseEnvironmentSky(renderer,prepared);await resources.waitForRetirements();assert.equal(prepared.skyView,null);assert.ok(!resources.live.has(writes[0].dst.texture));
    const baseline=resources.bytes;policy.plan.trackedTarget=baseline;const before=created;
    const fallback=await prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer});assert.equal(fallback.background.status,'tracked-budget');assert.equal(fallback.background.bytes,0);assert.equal(created,before);assert.deepEqual(fallback.cube,prepared.cube);
    device.limits.maxTextureDimension2D=2;const limited=await prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer});assert.equal(limited.background.status,'device-limit');assert.equal(created,before);
    device.limits.maxTextureDimension2D=8192;policy.plan.trackedTarget=256*1048576;
    await assert.rejects(prepareEnvironmentHDRStream(stream(source.subarray(0,-1)),4,{maxSourceBytes:source.length,renderer,work}),/Truncated HDR/);await resources.waitForRetirements();assert.equal(resources.bytes,baseline);assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(scopes,0);
    resources.dispose();
});

test('environment cube GUID descriptor saves, resolves dependencies and exports without editor data',async t=>{
    const {ENVIRONMENT_FACES,environmentCubeDocument}=await import('../src/assets/environment-document.js');
    const base=await mkdtemp(join(tmpdir(),'xe-environment-cube-'));t.after(()=>rm(base,{recursive:true,force:true}));
    const service=new EditorProjects(base),document=doc(),project=await service.run('create',{base,name:'Cube',document}),call=(op,data={})=>service.run(op,{project:project.path,...data}),faces={};
    for(const face of ENVIRONMENT_FACES)faces[face]=(await call('assetImport',{name:face+'.hdr',base64:hdr().toString('base64')})).id;
    const raster=await call('assetImport',{name:'Panorama.webp',base64:Buffer.from('test catalog only').toString('base64')});
    const descriptor=environmentCubeDocument({version:1,faces}),base64=Buffer.from(JSON.stringify(descriptor)).toString('base64');
    const cube=await call('assetImport',{name:'Sky.env.json',base64});
    const catalog=await call('hdrAssets');assert.equal(catalog.length,8);assert.ok(catalog.some(a=>a.id===raster.id));assert.ok(catalog.some(a=>a.id===cube.id));
    await assert.rejects(call('assetImport',{name:'Bad.env.json',base64:Buffer.from(JSON.stringify({version:1,faces:{...faces,back:cube.id}})).toString('base64')}),/cube face image/);
    document.settings=sceneSettings({environment:{background:{type:'hdr',asset:cube.id},lighting:{mode:'ibl'}}});await call('sceneSave',{name:'Main.json',document});
    const saved=JSON.parse(await readFile(join(project.path,'scenes','Main.json')));assert.deepEqual(new Set(saved.assets.map(a=>a.id)),new Set([cube.id,...Object.values(faces)]));
    const refs=await call('assetReferences',{ids:[faces.front]});assert.ok(refs.references.some(r=>r.from==='assets/Sky.env.json'&&r.to==='assets/front.hdr'));
    const paths=new Map(saved.assets.map(a=>[a.id,a.path])),read=async id=>({path:paths.get(id),bytes:await readFile(join(project.path,'assets',paths.get(id)))});
    const runtime=new ProjectResources(engine(),new Map(),read);await runtime.prepare(saved);assert.equal(runtime.loaded.size,1);assert.equal(runtime.assets.get(cube.id).background.projection,'cube');runtime.dispose();
    const result=await call('gameExport',{name:'Build',startScene:'Main.json',scenes:['Main.json'],settings:{}});
    assert.deepEqual(JSON.parse(await readFile(join(result.path,'assets','Sky.env.json'))),descriptor);
    for(const face of ENVIRONMENT_FACES)assert.deepEqual(await readFile(join(result.path,'assets',face+'.hdr')),hdr());
});
