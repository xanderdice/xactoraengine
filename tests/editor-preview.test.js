import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { previewBounds, previewPixels, previewAsset3D, previewView, PREVIEW_SIZE } from '../editor/preview.js';
import { Renderer } from '../src/renderer/renderer.js';
import { PostProcessing } from '../src/renderer/postprocessing.js';
import { Resources } from '../src/gpu/resources.js';

test('preview framing covers all enabled transformed bounds without altering transforms',()=>{
    const world=new World(),root=world.createActant('model'),a=world.createActant('mesh'),b=world.createActant('mesh');root.addChild(a);root.addChild(b);
    a.transform.setPosition(5,2,-3).setScale(2,1,1);a.addComponent('render',{mesh:{radius:1,boundsCenter:[1,0,0]}});
    assert.deepEqual(previewBounds(root),{center:[7,2,-3],radius:2});
    b.transform.setPosition(-5,2,-3);b.addComponent('render',{mesh:{radius:1}});
    const bounds=previewBounds(root);assert.ok(bounds.radius>=Math.abs(7-bounds.center[0])+2);assert.ok(bounds.radius>=Math.abs(-5-bounds.center[0])+1);
    b.setEnabled(false);assert.deepEqual(previewBounds(root),{center:[7,2,-3],radius:2});assert.deepEqual(Array.from(a.transform.position),[5,2,-3]);
    root.setEnabled(false);assert.throws(()=>previewBounds(root),/No finite/);
});
test('preview readback handles BGRA and row padding without retaining mapped memory',()=>{
    const raw=new Uint8Array([1,2,3,4,5,6,7,8,99,99,99,99,9,10,11,12,13,14,15,16,99,99,99,99]);
    assert.deepEqual([...previewPixels(raw,2,2,12,true)],[3,2,1,255,7,6,5,255,11,10,9,255,15,14,13,255]);
    const pixels=previewPixels(raw,2,2,12,false);raw.fill(0);assert.deepEqual([...pixels],[1,2,3,255,5,6,7,255,9,10,11,255,13,14,15,255]);
});
test('preview readback matches tight and padded rows, including source subviews',()=>{
    for(const width of [1,63,64,65,256])for(const row of [width*4,Math.ceil(width*4/256)*256]){
        const height=3,raw=new Uint8Array(row*height+7).subarray(7);
        for(let i=0;i<raw.length;i++)raw[i]=(i*17+3)%256;
        for(const bgra of [false,true]){
            const expected=[];
            for(let y=0;y<height;y++)for(let x=0;x<width;x++){
                const i=y*row+x*4;
                expected.push(raw[i+(bgra?2:0)],raw[i+1],raw[i+(bgra?0:2)],255);
            }
            const actual=previewPixels(raw,width,height,row,bgra);
            assert.deepEqual(actual,new Uint8ClampedArray(expected));
            assert.notEqual(actual.buffer,raw.buffer);
        }
    }
});
test('offscreen dimensions do not resize the editor canvas; normal render restores them',()=>{
    globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4};
    const device={limits:{maxTextureDimension2D:4096},createTexture(){return {createView(){return {};},destroy(){}};}};
    const r={device,canvas:{clientWidth:800,clientHeight:600,width:800,height:600},pixelRatio:1,resolutionScale:.5,width:0,height:0,resources:new Resources(device)};
    Renderer.prototype.resize.call(r,{width:256,height:256,view:{}});assert.equal(r.width,256);assert.equal(r.height,256);assert.equal(r.canvas.width,800);assert.equal(r.canvas.height,600);
    assert.throws(()=>Renderer.prototype.resize.call(r,{width:0,height:256,view:{}}),/Invalid render target/);
    Renderer.prototype.resize.call(r);assert.equal(r.width,400);assert.equal(r.height,300);assert.equal(r.resources.bytes,400*300*12);
    r.resources.dispose();assert.equal(r.resources.bytes,0);
});
test('fixed canvas resolution preserves output size independently of CSS, DPR, HDR scale and offscreen previews',()=>{
    globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4};
    const device={limits:{maxTextureDimension2D:4096},createTexture(){return {createView(){return {};},destroy(){}};}};
    const r=Object.assign(Object.create(Renderer.prototype),{device,canvas:{clientWidth:200,clientHeight:356,width:400,height:712},pixelRatio:2,resolutionScale:.5,width:0,height:0,resources:new Resources(device)});
    r.setCanvasResolution(720,1280);const resolution=r.canvasResolution;r.setCanvasResolution(720,1280);assert.equal(r.canvasResolution,resolution);
    for(const [w,h] of [[0,1280],[720,Infinity],[720,4097],[720.1,1280],[null,720]])assert.throws(()=>r.setCanvasResolution(w,h),/Invalid canvas resolution/);
    assert.equal(r.canvasResolution,resolution);r.resize();assert.deepEqual([r.canvas.width,r.canvas.height,r.width,r.height],[720,1280,360,640]);
    const hdr=r.hdr;r.canvas.clientWidth=100;r.canvas.clientHeight=178;r.resize();assert.equal(r.hdr,hdr);
    r.resize({width:256,height:256,view:{}});assert.deepEqual([r.canvas.width,r.canvas.height,r.width,r.height],[720,1280,256,256]);
    r.resize();assert.deepEqual([r.width,r.height],[360,640]);r.setCanvasResolution();r.resize();assert.deepEqual([r.canvas.width,r.canvas.height,r.width,r.height],[200,356,100,178]);
    r.resources.dispose();assert.equal(r.resources.bytes,0);
});
test('present reuses tone mapping for explicit output without acquiring the swapchain',()=>{
    const output={},normal={},calls=[];let acquired=0;
    const post={r:{context:{getCurrentTexture(){acquired++;return {createView:()=>normal};}}},flags:0,groups:{base:{}},pass:(e,label,p,g,view)=>calls.push(view)};
    PostProcessing.prototype.present.call(post,{},output);assert.equal(acquired,0);assert.equal(calls[0],output);
    PostProcessing.prototype.present.call(post,{});assert.equal(acquired,1);assert.equal(calls[1],normal);
});
function fixture({fail=false,model=false}={}){
    const world=new World(),scene=world.createActant('scene'),view=world.createActant('editor camera'),other=world.createActant('authored');scene.addChild(other);other.addComponent('render',{mesh:{radius:1}});view.addComponent('camera',{});
    const old={kind:'material'},loaded=new Map([['existing',old]]),assets=new Map([['sphere',{radius:.5}]]),calls=[];let scopes=0;
    globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,COPY_SRC:2};globalThis.GPUBufferUsage={COPY_DST:1,MAP_READ:2};globalThis.GPUMapMode={READ:1};
    globalThis.ImageData=class{constructor(data,width,height){Object.assign(this,{data,width,height});}};
    globalThis.document={createElement:()=>({getContext(){return {putImageData(){}};}})};
    const device={pushErrorScope(){scopes++;},async popErrorScope(){scopes--;return null;},createTexture(){return {createView(){return {};},destroy(){}};},createBuffer({size}){return {async mapAsync(){if(fail)throw Error('readback failure');},getMappedRange(){return new ArrayBuffer(size);},unmap(){},destroy(){}};},createCommandEncoder(){return {copyTextureToBuffer(){},finish(){return {};}};},queue:{submit(){}}};
    const renderer={device,resources:new Resources(device),format:'bgra8unorm',postprocessing:{enabled:true},environment:{background:true,weather:{enabled:true}},fog:{enabled:true},clearColor:[.1,.2,.3,1],tonemap:'aces',exposure:2,lod:{debug:true},render(camera,timing,target){calls.push({target,visible:[...world.query('render')].map(c=>c.actant.name),camera,position:Array.from(camera.transform.position)});}};
    const engine={world,root:world.root,renderer,device,camera:view,running:true,createActant:name=>world.createActant(name),stop(){this.running=false;},startPreview(){this.running=true;}};
    const resources={engine,loaded,assets,async load(id){const item={kind:model?'model':'material',material:{}};if(model){const root=world.createActant('model');root.addComponent('render',{mesh:{radius:1},material:{}});root.setEnabled(false);item.model={root};}loaded.set(id,item);return item;},releaseExcept(retained){for(const [id,item] of loaded){if(!retained.has(id)){item.model?.root.destroy();loaded.delete(id);}}}};
    return {engine,scene,resources,renderer,calls,gizmos:{enabled:true},scopes:()=>scopes};
}
for(const mode of [{},{model:true},{fail:true}])test('preview isolates authored scene and restores ownership and settings '+JSON.stringify(mode),async()=>{
    const f=fixture(mode),count=f.engine.world.actants.size,originalFog=f.renderer.fog;
    if(mode.fail)await assert.rejects(previewAsset3D(f.resources,'asset',f.scene,f.gizmos),/readback failure/);
    else{const result=await previewAsset3D(f.resources,'asset',f.scene,f.gizmos);assert.equal(result.canvas.width,PREVIEW_SIZE);assert.equal(result.metrics.outputBytes,PREVIEW_SIZE**2*4);}
    assert.equal(f.calls.length,2);assert.deepEqual(f.calls[0].visible,[mode.model?'model':'Asset preview']);assert.equal(f.calls[0].target.width,PREVIEW_SIZE);assert.deepEqual(f.calls[1].visible,['authored']);assert.equal(f.calls[1].target,undefined);
    assert.equal(f.engine.world.actants.size,count);assert.deepEqual([...f.resources.loaded.keys()],['existing']);assert.equal(f.renderer.resources.bytes,0);assert.equal(f.scopes(),0);assert.ok(f.engine.running&&f.scene.enabled&&f.gizmos.enabled&&f.renderer.postprocessing.enabled&&f.renderer.environment.background&&f.renderer.environment.weather.enabled&&f.renderer.lod.debug);assert.equal(f.renderer.fog,originalFog);assert.equal(f.renderer.tonemap,'aces');assert.equal(f.renderer.exposure,2);
});

test('navigation during pending preview readback preserves the editor camera and renders the latest pose',async()=>{
    const f=fixture(),view=f.engine.camera,create=f.engine.device.createBuffer;
    let entered,release;const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
    f.engine.device.createBuffer=desc=>{const buffer=create(desc);buffer.mapAsync=async()=>{entered();await gate;};return buffer;};
    const pending=previewAsset3D(f.resources,'asset',f.scene,f.gizmos);
    await ready;
    try{
        assert.equal(f.engine.running,false);assert.equal(f.engine.camera,view);assert.notEqual(f.calls[0].camera,view);
        view.transform.setPosition(2,3,4);
    }finally{release();}
    await pending;
    assert.equal(f.engine.camera,view);assert.deepEqual(f.calls[1].position,[2,3,4]);
    assert.ok(f.engine.running&&f.scene.enabled);assert.equal(f.renderer.resources.bytes,0);
});

test('interactive preview changes camera orbit and distance, preserves default and releases resources',async()=>{
    const f=fixture({model:true}),count=f.engine.world.actants.size;
    const canonical=previewView();assert.deepEqual(previewView({yaw:0,pitch:0,zoom:1}),canonical);
    for(const view of [{yaw:181,pitch:0,zoom:1},{yaw:0,pitch:61,zoom:1},{yaw:0,pitch:0,zoom:0},{yaw:NaN,pitch:0,zoom:1}])assert.throws(()=>previewView(view),/Invalid preview view/);
    await previewAsset3D(f.resources,'asset',f.scene,f.gizmos);
    await previewAsset3D(f.resources,'asset',f.scene,f.gizmos,{view:{yaw:90,pitch:0,zoom:2}});
    const a=f.calls[0].position,b=f.calls[2].position;
    assert.ok(Math.abs(Math.hypot(...a)/Math.hypot(...b)-2)<1e-6);
    assert.ok(Math.abs(a[0]*b[0]+a[2]*b[2])<1e-5);
    assert.equal(f.engine.world.actants.size,count);assert.deepEqual([...f.resources.loaded.keys()],['existing']);assert.equal(f.renderer.resources.bytes,0);assert.ok(f.engine.running&&f.scene.enabled&&f.gizmos.enabled);
    await assert.rejects(previewAsset3D(f.resources,'asset',f.scene,f.gizmos,{view:{yaw:0,pitch:0,zoom:NaN}}),/Invalid preview view/);assert.equal(f.calls.length,4);
});

test('cancelled preview skips rendering and releases preview-only assets',async()=>{
    const f=fixture(),controller=new AbortController(),load=f.resources.load.bind(f.resources);
    f.resources.load=async(...args)=>{const item=await load(...args);controller.abort();return item;};
    await assert.rejects(previewAsset3D(f.resources,'asset',f.scene,f.gizmos,{signal:controller.signal}),{name:'AbortError'});
    assert.equal(f.calls.length,0);assert.deepEqual([...f.resources.loaded.keys()],['existing']);assert.equal(f.renderer.resources.bytes,0);assert.ok(f.engine.running&&f.scene.enabled);
});
test('shared active job is not cancelled; selected queued job has priority',async()=>{
    const {PreviewQueue}=await import('../editor/preview.js'),queue=new PreviewQueue(()=>true,0),events=[];
    let started,release;const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);
    const first=queue.request('A',async signal=>{events.push('A');started();await gate;assert.ok(!signal.aborted);events.push('A complete');return 1;});await ready;
    const b=queue.request('B',()=>events.push('B'),1);
    const c=queue.request('C',()=>events.push('C'));
    assert.equal(queue.request('A',()=>assert.fail('duplicate active'),2),first);
    assert.equal(queue.request('C',()=>assert.fail('duplicate pending'),2),c);
    release();assert.equal(await first,1);await Promise.all([b,c]);assert.deepEqual(events,['A','A complete','C','B']);
});
test('navigation drops obsolete pending work and mutation waits for active cleanup',async()=>{
    const {PreviewQueue}=await import('../editor/preview.js'),queue=new PreviewQueue(()=>true,0),events=[];
    let started,release;const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);
    const a=queue.request('A',async signal=>{started();await gate;assert.ok(signal.aborted);events.push('cleaned');});await ready;
    const b=queue.request('B',()=>assert.fail('obsolete job'));const c=queue.request('C',()=>assert.fail('cancelled job'));
    queue.retain(new Set(['C']));await assert.rejects(b,{name:'AbortError'});
    assert.equal(queue.cancel(),a);await assert.rejects(c,{name:'AbortError'});assert.equal(queue.active.id,'A');release();await assert.rejects(a,{name:'AbortError'});assert.equal(queue.active,null);assert.deepEqual(events,['cleaned']);
});
test('preview queue pauses until explicitly resumed, does not duplicate queued jobs',async()=>{
    const {PreviewQueue}=await import('../editor/preview.js');let allowed=false,count=0;const queue=new PreviewQueue(()=>allowed,0);
    const job=queue.request('A',()=>++count);assert.equal(queue.request('A',()=>assert.fail('duplicate')),job);assert.equal(queue.timer,null);assert.equal(queue.pending.size,1);allowed=true;queue.kick();assert.equal(await job,1);assert.equal(count,1);
});
test('cache hits do not add GPU cooldown; captures and selected priority retain scheduling',async t=>{
    const {PreviewQueue}=await import('../editor/preview.js'),delay=80,queue=new PreviewQueue(()=>true,delay),waits=[],events=[];
    const timer=setTimeout;t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>{waits.push(ms);return timer(fn,ms,...args);});
    const hit=id=>()=>{events.push(id);return {metrics:{cached:true}};};
    const jobs=[queue.request('A',hit('A')),queue.request('B',hit('B')),queue.request('C',()=>{events.push('C');return {metrics:{cached:false}};}),queue.request('D',hit('D')),queue.request('E',hit('E'))];
    await Promise.all(jobs);assert.deepEqual(events,['A','B','C','D','E']);
    assert.equal(waits.length,5);assert.ok(waits[0]>delay-5&&waits[1]<5&&waits[2]<5&&waits[3]>delay-5&&waits[4]<5,JSON.stringify(waits));
    let release,started;const gate=new Promise(r=>release=r),ready=new Promise(r=>started=r);
    const capture=queue.request('capture',async()=>{started();await gate;return {metrics:{cached:false}};},2);await ready;
    const background=queue.request('background',hit('background')),selected=queue.request('selected',hit('selected'),2);release();
    await Promise.all([capture,background,selected]);assert.deepEqual(events.slice(-2),['selected','background']);assert.equal(waits.at(-2),0);assert.ok(waits.at(-1)>0&&waits.at(-1)<=delay);
});
test('mesh descriptor preview renders only the selected mesh primitives',async()=>{
    const f=fixture({model:true}),load=f.resources.load.bind(f.resources);
    f.resources.read=async()=>({path:'source.mesh.json',bytes:new TextEncoder().encode(JSON.stringify({version:1,source:'source',index:1,primitives:[{}]}))});
    f.resources.load=async id=>{assert.equal(id,'source');const item=await load(id),mesh={radius:2};const other=f.engine.world.createActant('other');item.model.root.addChild(other);other.addComponent('render',{mesh,material:{}});item.model.getStaticMesh=(i,j)=>{assert.equal(i,1);assert.equal(j,0);return mesh;};return item;};
    await previewAsset3D(f.resources,'descriptor',f.scene,f.gizmos,{mesh:true});assert.deepEqual(f.calls[0].visible,['Preview primitive']);assert.deepEqual(f.calls[1].visible,['authored']);assert.deepEqual([...f.resources.loaded.keys()],['existing']);
});

test('cancellation after GPU submission waits for readback cleanup and restores the viewport',async()=>{
    const f=fixture(),controller=new AbortController(),create=f.engine.device.createBuffer;let unmapped=false;
    f.engine.device.createBuffer=desc=>{const buffer=create(desc);buffer.mapAsync=async()=>controller.abort();buffer.unmap=()=>{unmapped=true;};buffer.getMappedRange=()=>{throw Error('Cancelled pixels must not be copied');};return buffer;};
    await assert.rejects(previewAsset3D(f.resources,'asset',f.scene,f.gizmos,{signal:controller.signal}),{name:'AbortError'});
    assert.ok(unmapped&&f.engine.running&&f.scene.enabled);assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1].visible,['authored']);assert.equal(f.scopes(),0);assert.equal(f.renderer.resources.bytes,0);
});

// Real GLB parser, animation sampler and project ownership; GPU capture is simulated.
import { readFile } from 'node:fs/promises';
import { ProjectResources } from '../editor/project-resources.js';
import { loadGLB } from '../src/assets/glb.js';
import { AnimationSystem } from '../src/animation/animator.js';
import { samplePose } from '../src/animation/pose.js';
function animatedFixture(bytes, index=1){
    const f=fixture(),{engine,renderer:r}=f,assets=new Set(),meshes=new Set(),samples=[];
    engine.animation=new AnimationSystem(engine.world);engine.device.limits={maxStorageBufferBindingSize:134217728,maxBufferSize:134217728};
    r.materials=new Set();r.meshes=new Set();r.createMaterial=o=>{const m={...o,buffer:{}};r.materials.add(m);return m;};
    r.skinning={createAsset(g,j,w,s,m){const a={radius:g.radius,skeleton:s,bind:samplePose(s),morph:m};assets.add(a);return a;},createMesh(a,actor,morphState){const m={radius:a.radius,skinAsset:a,skinActor:actor,morphState};meshes.add(m);r.meshes.add(m);return m;},releaseMesh(m){meshes.delete(m);r.meshes.delete(m);},releaseAsset(a){assets.delete(a);}};
    engine.loadGLB=(input,options)=>loadGLB(engine,input,options);
    const render=r.render;r.render=(camera,timing,target)=>{if(target)for(const c of engine.world.query('animator'))samples.push({name:c.clip?.name,time:engine.animation.getSampleTime(c.actant),pose:Array.from(engine.animation.getPose(c.actant).palette),playing:c.playing,morphs:[...engine.world.query('render')].filter(x=>x.mesh.morphState).map(x=>Array.from(x.mesh.morphState.sample(c.clip,engine.animation.getSampleTime(c.actant))))});render(camera,timing,target);};
    f.resources=new ProjectResources(engine,new Map(),async id=>id==='model'?{path:'robot.glb',bytes}:{path:'clip.animation.json',bytes:new TextEncoder().encode(JSON.stringify({version:1,source:'model',index}))});
    return {...f,assets,meshes,samples};
}
test('animated model and indexed clip previews sample the real animator, preserve authored scene and release ownership',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url)),f=animatedFixture(bytes),count=f.engine.world.actants.size;
    const animation=f.engine.animation;animation.update(0);const previous={frame:animation.frame,stats:animation.stats,frameId:animation.frameId};
    await previewAsset3D(f.resources,'model',f.scene,f.gizmos);await previewAsset3D(f.resources,'clip',f.scene,f.gizmos,{clip:true});
    assert.equal(f.samples.length,2);assert.equal(f.samples[0].name,'Idle');assert.equal(f.samples[0].time,0);assert.equal(f.samples[1].name,'Walk');assert.equal(f.samples[1].time,.25);assert.notDeepEqual(f.samples[0].pose,f.samples[1].pose);assert.ok(f.samples.every(x=>x.playing===false));assert.equal(animation.frame,previous.frame);assert.equal(animation.stats,previous.stats);assert.equal(animation.frameId,previous.frameId);
    assert.equal(f.assets.size,0);assert.equal(f.meshes.size,0);assert.equal(f.renderer.materials.size,0);assert.equal(f.resources.loaded.size,0);assert.equal(f.engine.world.actants.size,count);assert.ok(f.scene.enabled&&f.engine.running);
});
test('preview-only load requires explicit scene registration; missing clip rolls back all resources',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url)),f=animatedFixture(bytes,999),count=f.engine.world.actants.size;
    const item=await f.resources.load('model',{forPreview:true});assert.equal(item.nativeInstance,true);assert.equal(item.model.root.enabled,false);assert.equal(f.resources.assets.size,0);
    await assert.rejects(f.resources.load('model'),/Animated GLB/);assert.throws(()=>f.resources.place(item,null,[0,0,0]),/Animated GLB/);f.resources.dispose();
    await assert.rejects(previewAsset3D(f.resources,'clip',f.scene,f.gizmos,{clip:true}),/Animation is not supported/);
    assert.equal(f.assets.size,0);assert.equal(f.meshes.size,0);assert.equal(f.renderer.materials.size,0);assert.equal(f.resources.loaded.size,0);assert.equal(f.engine.world.actants.size,count);assert.ok(f.scene.enabled&&f.engine.running);
});

test('morph preview uses the same clip weights and frees the rig and meshes',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/morph-robot.glb',import.meta.url)),f=animatedFixture(bytes,0);
    await previewAsset3D(f.resources,'clip',f.scene,f.gizmos,{clip:true});
    assert.ok(f.samples.some(x=>x.morphs.length&&x.morphs.every(w=>w.length>0&&w.every(Number.isFinite))));
    assert.equal(f.assets.size,0);assert.equal(f.meshes.size,0);assert.equal(f.renderer.materials.size,0);assert.equal(f.resources.loaded.size,0);
});

import { SceneSession } from '../editor/session.js';
import { sceneModelRoot, sceneActantCount, instantiateScene, serializeScene, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from '../src/core/scene.js';
import { referencedAssets } from '../editor/project-resources.js';
test('native animated and morph instances roundtrip by asset and original clip; independent roots and shared rig ownership',async()=>{
    for(const name of ['animated-robot.glb','morph-robot.glb']){
        const bytes=await readFile(new URL('../editor/audits/assets/'+name,import.meta.url)),f=animatedFixture(bytes),{engine,resources}=f;
        const baseline=engine.world.actants.size,session=new SceneSession(engine,resources.assets,{cursor:true});
        const item=await resources.load('model',{forScene:true});
        const source=item.model.animations.at(-1).sourceIndex;
        const a=session.add(session.root,'Character',[],{position:[1,2,3]},{asset:'model',clip:source});
        const b=session.duplicate(a);b.transform.setPosition(4,5,6);b.setEnabled(false);
        const all=e=>{const q=[e];for(let i=0;i<q.length;i++)q.push(...q[i].children);return q;};
        const skin=e=>all(e).find(x=>x.getComponent('render')?.mesh.skinAsset).getComponent('render').mesh;
        const animator=e=>all(e).find(x=>x.getComponent('animator')).getComponent('animator');
        assert.equal(animator(a).clip.name,item.model.animations.at(-1).name);
        assert.equal(skin(a).skinAsset,skin(b).skinAsset);assert.notEqual(skin(a).skinActor,skin(b).skinActor);
        const doc=JSON.parse(JSON.stringify(session.document()));assert.deepEqual([...referencedAssets(doc)],['model']);assert.equal(Object.keys(doc.entities).length,3);assert.ok(sceneActantCount(session.root,session.cursor)>3);
        assert.equal(sceneModelRoot([...a.children][0]),a);assert.throws(()=>session.remove([...a.children][0]),/Generated/);assert.throws(()=>session.add(a,'extra'),/native model/);assert.throws(()=>serializeScene([...a.children][0],{assets:resources.assets}),/generated/);
        const bad=structuredClone(doc),modelNode=Object.values(bad.entities).find(n=>n.model);modelNode.model.clip=999;
        const count=engine.world.actants.size,meshes=f.meshes.size;assert.throws(()=>session.replace(bad),/missing model clip/);assert.equal(engine.world.actants.size,count);assert.equal(f.meshes.size,meshes);assert.equal(session.root.destroyed,false);
        const raw=session.snapshot(a);assert.throws(()=>instantiateScene(engine,raw,{assets:resources.assets,maxActants:1}),/hierarchy limit/);assert.equal(engine.world.actants.size,count);
        const v1=instantiateScene(engine,raw,{assets:resources.assets});assert.deepEqual(serializeScene(v1,{assets:resources.assets}),raw);v1.destroy();assert.equal(engine.world.actants.size,count);assert.equal(f.meshes.size,meshes);
        for(const mutate of [d=>d.nodes[0].model.asset='missing',d=>d.nodes[0].components.push({type:'light',data:{enabled:true,type:'point'}}),d=>d.nodes.push({...structuredClone(d.nodes[0]),parent:0})]){
            const invalid=structuredClone(raw);mutate(invalid);assert.throws(()=>instantiateScene(engine,invalid,{assets:resources.assets}),/Scene:/);assert.equal(engine.world.actants.size,count);assert.equal(f.meshes.size,meshes);
        }
        session.replace(doc);assert.deepEqual(session.document(),doc);assert.equal(f.meshes.size,meshes);
        if(process.env.XE_SCENE_METRICS==='1'){
            const times=[];for(let i=0;i<20;i++){const start=performance.now();const saved=JSON.parse(JSON.stringify(session.document()));session.replace(saved);times.push(performance.now()-start);assert.equal(f.meshes.size,meshes);}
            times.sort((a,b)=>a-b);const percentile=p=>times[Math.ceil(times.length*p)-1];
            console.log('Scene native reference metrics '+JSON.stringify({name,samples:times.length,authoredRecords:Object.keys(doc.entities).length,expandedActants:sceneActantCount(session.root,session.cursor),jsonBytes:Buffer.byteLength(JSON.stringify(doc)),skinMeshes:meshes,sharedSkinAssets:f.assets.size,p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99)}));
        }
        const fresh=animatedFixture(bytes),other=new SceneSession(fresh.engine,fresh.resources.assets,{cursor:true});await fresh.resources.prepare(doc);other.replace(doc);assert.deepEqual(other.document(),doc);assert.equal(fresh.assets.size,1);other.root.destroy();fresh.resources.dispose();assert.equal(fresh.meshes.size,0);
        session.root.destroy();resources.dispose();assert.equal(f.meshes.size,0);assert.equal(f.assets.size,0);assert.equal(engine.world.actants.size,baseline);
    }
});
test('native model clone rollback releases skin meshes if a subsequent authored component fails',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url)),f=animatedFixture(bytes),{engine,resources}=f;
    const item=await resources.load('model',{forScene:true}),session=new SceneSession(engine,resources.assets);
    session.add(session.root,'Robot',[],{},{asset:'model',clip:item.model.animations[0].sourceIndex});
    session.add(session.root,'Light',[{type:'light',data:{enabled:true,type:'point'}}]);
    const doc=session.document(),count=engine.world.actants.size,meshes=f.meshes.size,register=engine.world.register.bind(engine.world);
    engine.world.register=(type,c)=>{register(type,c);if(type==='light')throw Error('injected commit failure');};
    assert.throws(()=>session.replace(doc),/injected commit failure/);assert.equal(engine.world.actants.size,count);assert.equal(f.meshes.size,meshes);assert.deepEqual(session.document(),doc);
    session.root.destroy();resources.dispose();assert.equal(f.assets.size,0);assert.equal(f.meshes.size,0);
});

test('authored clip controls preserve independent playback and persist only source index',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url)),f=animatedFixture(bytes),{engine,resources}=f;
    const session=new SceneSession(engine,resources.assets),item=await resources.load('model',{forScene:true});
    const a=resources.place(item,session,[0,0,0]),b=session.duplicate(a),animation=engine.animation;
    const actor=root=>[...engine.world.query('animator')].find(c=>sceneModelRoot(c.actant)===root).actant;
    const first=sceneModelAnimation(a).clip,next=sceneModelAnimation(a).clips.find(c=>c.sourceIndex!==first).sourceIndex;
    setSceneModelClip(a,next);assert.equal(sceneModelAnimation(b).clip,first);
    assert.equal(actor(a).getComponent('animator').clip.name,'Walk');
    animation.update(.25);const time=animation.getSampleTime(actor(a));assert.ok(time>0);
    const doc=session.document();controlSceneModelAnimation(a,'pause');animation.update(.125);
    assert.equal(animation.getSampleTime(actor(a)),time);assert.equal(sceneModelAnimation(a).playing,false);assert.equal(sceneModelAnimation(b).playing,true);
    controlSceneModelAnimation(a,'play');animation.update(.125);assert.ok(animation.getSampleTime(actor(a))>time);
    controlSceneModelAnimation(a,'stop');animation.update(0);assert.equal(animation.getSampleTime(actor(a)),0);assert.equal(sceneModelAnimation(a).playing,false);
    controlSceneModelAnimation(a,'restart');animation.update(.125);assert.ok(animation.getSampleTime(actor(a))>0);
    assert.deepEqual(session.document(),doc);assert.throws(()=>setSceneModelClip(a,999),/missing model clip/);assert.throws(()=>controlSceneModelAnimation(a,'invalid'),/invalid animation command/);assert.throws(()=>setSceneModelClip(actor(a),next),/native model root/);assert.deepEqual(session.document(),doc);
    if(process.env.XE_SCENE_METRICS==='1'){
        const times=[];for(let i=0;i<1000;i++){
            const start=performance.now();setSceneModelClip(a,i%2?next:first);for(const command of ['pause','play','stop','restart'])controlSceneModelAnimation(a,command);times.push(performance.now()-start);
        }
        times.sort((a,b)=>a-b);const percentile=p=>times[Math.ceil(times.length*p)-1];
        console.log('Scene clip command metrics '+JSON.stringify({samples:times.length,p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99)}));
    }
    const copy=session.duplicate(a);assert.equal(sceneModelAnimation(copy).clip,next);copy.destroy();
    session.replace(JSON.parse(JSON.stringify(doc)));assert.deepEqual(session.document(),doc);assert.equal(sceneModelAnimation([...session.root.children][0]).clip,next);
    session.root.destroy();resources.dispose();assert.equal(f.meshes.size,0);assert.equal(f.assets.size,0);assert.equal(sceneModelAnimation(a),null);
});

test('authored timeline seeks skeletal and morph clips without changing the scene or another actor',async()=>{
    for(const file of ['animated-robot.glb','morph-robot.glb']){
        const bytes=await readFile(new URL('../editor/audits/assets/'+file,import.meta.url)),f=animatedFixture(bytes),{engine,resources}=f;
        const session=new SceneSession(engine,resources.assets),item=await resources.load('model',{forScene:true});
        const a=resources.place(item,session,[0,0,0]),b=session.duplicate(a),animation=engine.animation;
        const actors=root=>[...engine.world.query('animator')].filter(c=>sceneModelRoot(c.actant)===root).map(c=>c.actant);
        const first=sceneModelAnimation(a).clip,next=sceneModelAnimation(a).clips.find(c=>c.sourceIndex!==first)?.sourceIndex??first;
        setSceneModelClip(a,next);const duration=sceneModelAnimation(a).duration,doc=session.document();
        seekSceneModelAnimation(a,0);animation.update(0);
        const start=actors(a).map(actor=>Array.from(animation.getPose(actor).palette));
        const morphs=()=>[...engine.world.query('render')].filter(c=>sceneModelRoot(c.actant)===a&&c.mesh.morphState).map(c=>Array.from(c.mesh.morphState.sample(c.mesh.skinActor.getComponent('animator').clip,animation.getSampleTime(c.mesh.skinActor))));
        const startMorph=morphs(),bTime=sceneModelAnimation(b,animation).time;
        seekSceneModelAnimation(a,duration/4);assert.equal(sceneModelAnimation(a,animation).time,duration/4);animation.update(0);
        assert.ok(actors(a).some((actor,i)=>animation.getPose(actor).palette.some((x,j)=>x!==start[i][j]))||JSON.stringify(morphs())!==JSON.stringify(startMorph));
        animation.update(.125);assert.equal(sceneModelAnimation(a,animation).time,duration/4);assert.ok(sceneModelAnimation(b,animation).time>bTime);
        for(const actor of actors(a))assert.equal(actor.getComponent('animator').playing,false);
        const before=sceneModelAnimation(a,animation).time;
        for(const bad of [-.01,duration+.01,NaN,Infinity,'0'])assert.throws(()=>seekSceneModelAnimation(a,bad),/invalid animation time/);
        assert.equal(sceneModelAnimation(a,animation).time,before);assert.deepEqual(session.document(),doc);
        controlSceneModelAnimation(a,'play');animation.update(.125);assert.equal(sceneModelAnimation(a,animation).time,duration/4+.125);
        seekSceneModelAnimation(a,duration);animation.update(0);
        assert.equal(sceneModelAnimation(a,animation).time,duration);for(const actor of actors(a))assert.equal(animation.getSampleTime(actor),duration);
        controlSceneModelAnimation(a,'play');animation.update(.125);assert.equal(sceneModelAnimation(a,animation).time,.125);
        assert.deepEqual(session.document(),doc);assert.throws(()=>seekSceneModelAnimation(actors(a)[0],0),/native model root/);
        if(process.env.XE_SEEK_METRICS==='1'){
            const times=[];for(let i=0;i<1000;i++){const t=performance.now();seekSceneModelAnimation(a,(i%101)/100*duration);sceneModelAnimation(a,animation);times.push(performance.now()-t);}
            times.sort((a,b)=>a-b);console.log('Scene seek metrics '+JSON.stringify({file,samples:times.length,p50Ms:times[499],p95Ms:times[949],p99Ms:times[989]}));
        }
        session.root.destroy();resources.dispose();assert.equal(f.meshes.size,0);assert.equal(f.assets.size,0);
    }
});
