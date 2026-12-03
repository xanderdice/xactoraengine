import { sceneModelRoot, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from '../src/core/scene.js';
import { Input, cameraRelativeMove } from '../src/core/input.js';
import { updateCameraFollow, updateCameraController, cameraViewTarget } from '../src/core/camera.js';
import { SceneSession } from './session.js';
import { SceneManager } from '../src/core/scene-manager.js';
import { ProjectResources, referencedAssets, encodeAsset } from './project-resources.js';
import { viewAngles } from './navigation.js';
import { previewAsset3D } from './preview.js';

// Synthetic browser events on a separate target; do not change live canvas focus or capture.
function auditTouchControls(){
    const canvas=new EventTarget();canvas.getBoundingClientRect=()=>({left:0,top:0,width:400,height:240});
    const input=new Input(canvas);
    const touch=(type,id,x,y)=>canvas.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y,buttons:type==='pointerup'?0:1}));
    try{
        input.setTouchControls();touch('pointerdown',1,80,140);touch('pointermove',1,80,76);
        touch('pointerdown',2,260,80);touch('pointermove',2,290,95);
        touch('pointerdown',3,360,220);touch('pointerup',3,360,220);
        const move=input.readCharacterControls(),look=input.readCameraControls(),once=!input.readCharacterControls().jump&&input.readCameraControls().dx===0;
        touch('pointercancel',1,80,76);touch('lostpointercapture',2,290,95);
        return move.z===1&&move.x===0&&move.jump&&look.dx===30&&look.dy===15&&once&&input.pointers.size===0&&!input.touchNavigationActive();
    }finally{input.dispose();}
}

// Readback from the actual optional WebGPU pipeline, not a DOM or draw-call proxy.
// No actual OS pointer capture is requested during an unattended audit.
async function auditPointerLockInput(){
    const canvas=new EventTarget(),doc=new EventTarget();canvas.ownerDocument=doc;doc.activeElement=canvas;
    canvas.requestPointerLock=()=>{doc.pointerLockElement=canvas;doc.dispatchEvent(new Event('pointerlockchange'));};
    doc.exitPointerLock=()=>{doc.pointerLockElement=null;doc.dispatchEvent(new Event('pointerlockchange'));};
    const input=new Input(canvas);
    try{await input.requestPointerLock();doc.dispatchEvent(new MouseEvent('mousemove',{movementX:23,movementY:-7}));const controls=input.readCameraControls();input.exitPointerLock();return controls.locked&&controls.dx===23&&controls.dy===-7&&!input.pointerLocked()&&input.readCameraControls().dx===0;}
    finally{input.dispose();}
}
function auditManagedScenes(engine,temp,actant){
    const manager=new SceneManager(engine),before=engine.world.actants.size,originalCamera=engine.camera,document=temp.document(actant);
    let passed=false;
    try{
        const first=manager.load(document,{assets:temp.assets,activateCamera:false}),second=manager.load(document,{assets:temp.assets,additive:true,activateCamera:false});
        let rejected=false;try{manager.load({version:-1});}catch{rejected=manager.loaded.length===2&&!first.destroyed&&!second.destroyed;}
        passed=rejected&&first.guid!==second.guid&&first.getComponent('render').mesh===actant.getComponent('render').mesh&&second.getComponent('render').material===actant.getComponent('render').material&&manager.unload(second)&&second.destroyed&&!first.destroyed;
    }finally{manager.dispose();engine.camera=originalCamera;}
    return passed&&engine.world.actants.size===before&&manager.loaded.length===0;
}
async function auditOverlay(renderer,gizmos,selection,cursor){
    const d=renderer.device,res=renderer.resources,size=256,row=size*4,owned=[];
    const oldDepth=renderer.depthView,oldGrid=gizmos.grid,oldIcons=gizmos.icons,oldSelection=gizmos.selected,oldGroup=gizmos.selectionGroup,oldCursor=gizmos.cursor,oldRoot=gizmos.root,oldCursorVisible=gizmos.cursorVisible;
    try{
        const output=res.texture('Gizmo audit output',{size:[size,size],format:renderer.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC},size*size*4);owned.push(output);
        const depth=res.texture('Gizmo audit depth',{size:[size,size],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING},size*size*4);owned.push(depth);
        const staging=res.buffer('Gizmo audit readback',row*size,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);owned.push(staging);
        const outputView=output.createView(),depthView=depth.createView();renderer.depthView=depthView;
        async function sample(clearDepth,grid,selected,icons=false){
            gizmos.grid=grid;gizmos.icons=icons;gizmos.setSelection(selected);
            const encoder=d.createCommandEncoder();const clear=encoder.beginRenderPass({colorAttachments:[{view:outputView,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}],depthStencilAttachment:{view:depthView,depthClearValue:clearDepth,depthLoadOp:'clear',depthStoreOp:'store'}});clear.end();
            gizmos.encode(encoder,outputView);encoder.copyTextureToBuffer({texture:output},{buffer:staging,bytesPerRow:row,rowsPerImage:size},[size,size]);d.queue.submit([encoder.finish()]);
            await staging.mapAsync(GPUMapMode.READ);let changed=0;
            try{const bytes=new Uint8Array(staging.getMappedRange());for(let i=0;i<bytes.length;i+=4)if(bytes[i]||bytes[i+1]||bytes[i+2])changed++;}finally{staging.unmap();}
            return changed;
        }
        gizmos.cursor=null;
        const result={gridVisiblePixels:await sample(1,true,null),gridOccludedPixels:await sample(0,true,null)};
        // The AABB is now always visible through depth. Isolate it so it cannot mask a broken handle pass.
        const transform=selection.transform;transform.update();transform.setLocalMatrix(transform.local);
        try{result.selectionVisiblePixels=await sample(0,false,selection);}finally{transform.clearLocalMatrix();}
        result.handlesVisibleThroughDepth=await sample(0,false,selection)-result.selectionVisiblePixels;
        gizmos.root=null;gizmos.cursor=cursor;gizmos.cursorVisible=true;result.cursorVisiblePixels=await sample(0,false,null,true);
        result.cursorIconsOffPixels=await sample(0,false,cursor);
        gizmos.cursorVisible=false;result.cursorHiddenPixels=await sample(0,false,cursor,true);return result;
    }finally{
        renderer.depthView=oldDepth;gizmos.cursor=oldCursor;gizmos.root=oldRoot;gizmos.cursorVisible=oldCursorVisible;gizmos.grid=oldGrid;gizmos.icons=oldIcons;gizmos.setSelection(oldSelection,oldGroup);
        // Drop stale bind group before releasing its test depth texture.
        gizmos.group=null;gizmos.depthView=null;for(const asset of owned)res.release(asset);
    }
}
// Exercise actual PNG decode, persisted ID resolution and material replacement on GPU.
// This fixture is in memory, never writes or mutates the operator's project.
export async function auditTextureVisual(engine,session,actant,camera){
    const r=engine.renderer,tm=r.textureManager,original=actant.getComponent('render').material;
    const materialId='asset-00000000-0000-0000-0000-000000000001',imageId='asset-00000000-0000-0000-0000-000000000002';
    const plain={version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0,emissiveColor:[1,1,1]};
    const resources=new ProjectResources(engine,session.assets,async id=>{
        if(id===materialId)return {path:'audit.mat',base64:encodeAsset(new TextEncoder().encode(JSON.stringify(plain)))};
        if(id===imageId)return {path:'audit.png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEElEQVR4nGP4z8DwHwohFABFzAf5Zsv/OQAAAABJRU5ErkJggg=='};
        throw Error('Unknown audit asset');
    });
    const before=tm.report();let result;
    const sample=async()=>{r.render(camera);await engine.device.queue.onSubmittedWorkDone();r.render(camera);return r.readHDR();};
    try{
        const item=await resources.load(materialId);actant.updateComponent('render',{material:item.material});
        const baseline=await sample();
        await resources.saveMaterial(materialId,{...plain,maps:{texture:imageId,emissiveMap:imageId}},async()=>{},session);
        const mapped=await sample(),residency=tm.report();let changedPixels=0;
        if(baseline.length!==mapped.length)throw Error('Audit viewport resized');
        for(let i=0;i<baseline.length;i+=4)if(baseline[i]!==mapped[i]||baseline[i+1]!==mapped[i+1]||baseline[i+2]!==mapped[i+2])changedPixels++;
        result={changedPixels,totalPixels:mapped.length/4,sharedMap:item.textures.texture===item.textures.emissiveMap,format:item.textures.texture.format,
            assigned:actant.getComponent('render').material===item.material,residentBefore:before.residentBytes,residentMapped:residency.residentBytes};
        const previous=item.textures.texture,previousOwner=item.owner;
        const updated=await resources.refreshTexture(imageId,session,{file:{path:'audit.png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAADklEQVR4nGNg+A+FMAYAQ84H+fei4u8AAAAASUVORK5CYII='}});
        const changed=await sample();let replacementChangedPixels=0;
        if(changed.length!==mapped.length)throw Error('Audit viewport resized');
        for(let i=0;i<changed.length;i+=4)if(changed[i]!==mapped[i]||changed[i+1]!==mapped[i+1]||changed[i+2]!==mapped[i+2])replacementChangedPixels++;
        Object.assign(result,{replacementChangedPixels,replacementUsers:updated,replacementShared:item.textures.texture===item.textures.emissiveMap,previousTextureReleased:!previous.owners.has(previousOwner),replacementResident:tm.report().residentBytes});
        await resources.saveMaterial(materialId,plain,async()=>{},session);
        const restored=await sample();if(restored.length!==baseline.length)throw Error('Audit viewport resized');
        let restoredChanged=0;for(let i=0;i<baseline.length;i++)if(baseline[i]!==restored[i])restoredChanged++;
        result.restoredChangedChannels=restoredChanged;
    }finally{actant.updateComponent('render',{material:original});resources.dispose();}
    result.residentAfter=tm.report().residentBytes;
    result.passed=result.changedPixels>0&&result.sharedMap&&result.assigned&&result.format==='rgba8unorm-srgb'&&result.restoredChangedChannels===0&&result.residentAfter===result.residentBefore&&result.replacementChangedPixels>0&&result.replacementUsers===1&&result.replacementShared&&result.previousTextureReleased;
    return result;
}
async function auditPreview3D(engine,session,gizmos){
    const r=engine.renderer,materialId='asset-00000000-0000-0000-0000-000000000003',modelId='asset-00000000-0000-0000-0000-000000000004',meshId='asset-00000000-0000-0000-0000-000000000005',animatedId='asset-00000000-0000-0000-0000-000000000006',clipId='asset-00000000-0000-0000-0000-000000000007';
    const initial={version:1,baseColor:[1,.04,.04,1],roughness:.5,metallic:0};let document=initial;
    const resources=new ProjectResources(engine,session.assets,async id=>{
        if(id===meshId)return {path:'preview.mesh.json',bytes:new TextEncoder().encode(JSON.stringify({version:1,source:modelId,index:0,primitives:[{material:null}]}))};
        if(id===materialId)return {path:'preview.mat',bytes:new TextEncoder().encode(JSON.stringify(document))};
        if(id===clipId)return {path:'Walk.animation.json',bytes:new TextEncoder().encode(JSON.stringify({version:1,source:animatedId,index:1}))};
        if(id===modelId||id===animatedId){const path=id===modelId?'lod-sample.glb':'animated-robot.glb';const response=await fetch(new URL('./audits/assets/'+path,import.meta.url));if(!response.ok)throw Error('Cannot read preview audit GLB');return {path,bytes:new Uint8Array(await response.arrayBuffer())};}
        throw Error('Unknown preview audit asset');
    });
    const sample=async()=>{r.render(engine.camera);await engine.device.queue.onSubmittedWorkDone();r.render(engine.camera);return r.readHDR();};
    const baseline=await sample(),before={entities:engine.world.actants.size,meshes:r.meshes.size,materials:r.materials.size,scene:JSON.stringify(session.document()),width:r.canvas.width,height:r.canvas.height,skins:r.skinning.assets.size,skinMeshes:r.skinning.meshes.size,slots:r.skinning.slots.size};
    try{
        const red=await previewAsset3D(resources,materialId,session.root,gizmos);document={...initial,baseColor:[.04,.15,1,1]};
        const blue=await previewAsset3D(resources,materialId,session.root,gizmos),model=await previewAsset3D(resources,modelId,session.root,gizmos),mesh=await previewAsset3D(resources,meshId,session.root,gizmos,{mesh:true});
        const alternate=await previewAsset3D(resources,modelId,session.root,gizmos,{view:{yaw:90,pitch:15,zoom:1.5}});
        const animated=await previewAsset3D(resources,animatedId,session.root,gizmos),clip=await previewAsset3D(resources,clipId,session.root,gizmos,{clip:true});
        const pixels=result=>result.canvas.getContext('2d').getImageData(0,0,result.width,result.height).data;
        const specBase={...initial,baseColor:[0,0,0,1],roughness:.3,specularFactor:0};
        document=specBase;const noSpec=pixels(await previewAsset3D(resources,materialId,session.root,gizmos));
        document={...specBase,specularFactor:1};const spec=pixels(await previewAsset3D(resources,materialId,session.root,gizmos));
        document={...specBase,workflow:'specularGlossiness',specularFactor:1,specularColor:[.8,.2,.1]};const gloss=pixels(await previewAsset3D(resources,materialId,session.root,gizmos));
        let specularChangedPixels=0,glossinessChangedPixels=0;
        for(let i=0;i<noSpec.length;i+=4){if(noSpec[i]!==spec[i]||noSpec[i+1]!==spec[i+1]||noSpec[i+2]!==spec[i+2])specularChangedPixels++;if(spec[i]!==gloss[i]||spec[i+1]!==gloss[i+1]||spec[i+2]!==gloss[i+2])glossinessChangedPixels++;}
        const specularVisual={specularChangedPixels,glossinessChangedPixels,passed:specularChangedPixels>0&&glossinessChangedPixels>0};

        const a=pixels(red),b=pixels(blue),c=pixels(model),m=pixels(mesh);const idle=pixels(animated),walk=pixels(clip);let changedPixels=0,modelForegroundPixels=0,meshForegroundPixels=0,animatedForegroundPixels=0,clipForegroundPixels=0,clipChangedPixels=0;
        for(let i=0;i<a.length;i+=4){if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])changedPixels++;if(c[i]!==c[0]||c[i+1]!==c[1]||c[i+2]!==c[2])modelForegroundPixels++;if(m[i]!==m[0]||m[i+1]!==m[1]||m[i+2]!==m[2])meshForegroundPixels++;if(idle[i]!==idle[0]||idle[i+1]!==idle[1]||idle[i+2]!==idle[2])animatedForegroundPixels++;if(walk[i]!==walk[0]||walk[i+1]!==walk[1]||walk[i+2]!==walk[2])clipForegroundPixels++;if(idle[i]!==walk[i]||idle[i+1]!==walk[i+1]||idle[i+2]!==walk[i+2])clipChangedPixels++;}
        const rotated=pixels(alternate);let viewChangedPixels=0,viewForegroundPixels=0;
        for(let i=0;i<c.length;i+=4){if(c[i]!==rotated[i]||c[i+1]!==rotated[i+1]||c[i+2]!==rotated[i+2])viewChangedPixels++;if(rotated[i]!==rotated[0]||rotated[i+1]!==rotated[1]||rotated[i+2]!==rotated[2])viewForegroundPixels++;}
        const viewControls={changedPixels:viewChangedPixels,foregroundPixels:viewForegroundPixels,metrics:alternate.metrics,passed:viewChangedPixels>0&&viewForegroundPixels>0};
        // Exercise the deletion path that scene replacement/undo will use, not only model.destroy().
        const parent=engine.createActant('Temporary character group');let instanceLifecycle;
        try{
            const item=await resources.load(animatedId,{forPreview:true});
            const templateMeshes=r.skinning.meshes.size;
            const first=item.model.instantiate();parent.addChild(first.root);const second=item.model.instantiate();parent.addChild(second.root);
            const sharedSkin=first.meshes[0].skinAsset===second.meshes[0].skinAsset&&!!first.meshes[0].skinAsset;
            parent.destroy();
            const releasedChildren=first.root.destroyed&&second.root.destroyed&&r.skinning.meshes.size===templateMeshes;
            first.destroy();second.destroy();
            resources.releaseExcept(new Set());
            instanceLifecycle={sharedSkin,releasedChildren,releasedTemplate:r.skinning.assets.size===before.skins&&r.skinning.meshes.size===before.skinMeshes};
            instanceLifecycle.passed=Object.values(instanceLifecycle).every(Boolean);
        }finally{parent.destroy();resources.releaseExcept(new Set());}
        const authored=new SceneSession(engine,resources.assets);let sceneRoundtrip,clipControls,seekControls,sceneResidency,historyResidency;
        try{
            const item=await resources.load(animatedId,{forScene:true});
            const first=resources.place(item,authored,[1,0,0]),second=authored.duplicate(first);
            second.transform.setPosition(2,0,0);second.setEnabled(false);
            const originalClip=sceneModelAnimation(first).clip,nextClip=sceneModelAnimation(first).clips.find(c=>c.sourceIndex!==originalClip).sourceIndex;
            setSceneModelClip(first,nextClip);controlSceneModelAnimation(first,'pause');
            const independentPlayback=!sceneModelAnimation(first).playing&&sceneModelAnimation(second).playing&&sceneModelAnimation(second).clip===originalClip;
            controlSceneModelAnimation(first,'play');const resumed=sceneModelAnimation(first).playing;
            controlSceneModelAnimation(first,'stop');const stopped=!sceneModelAnimation(first).playing;
            controlSceneModelAnimation(first,'restart');const restarted=sceneModelAnimation(first).playing;
            const animation=engine.animation,actor=[...engine.world.query('animator')].find(c=>sceneModelRoot(c.actant)===first).actant;
            const snapshot={frame:animation.frame,frameId:animation.frameId,stats:animation.stats};
            try{
                const document=JSON.stringify(authored.document()),duration=sceneModelAnimation(first).duration;
                seekSceneModelAnimation(first,0);animation.update(0);const start=animation.getPose(actor).palette.slice();
                seekSceneModelAnimation(first,duration/4);animation.update(0);const changedPose=animation.getPose(actor).palette.some((v,i)=>v!==start[i]);
                const position=sceneModelAnimation(first,animation).time;animation.update(.125);
                const paused=position===duration/4&&sceneModelAnimation(first,animation).time===position&&!sceneModelAnimation(first).playing;
                seekSceneModelAnimation(first,duration);animation.update(0);
                const endpoint=sceneModelAnimation(first,animation).time===duration&&animation.getSampleTime(actor)===duration;
                controlSceneModelAnimation(first,'play');animation.update(.125);
                const resumedLoop=sceneModelAnimation(first).playing&&sceneModelAnimation(first,animation).time===.125;
                seekControls={changedPose,paused,endpoint,resumedLoop,transient:JSON.stringify(authored.document())===document};seekControls.passed=Object.values(seekControls).every(Boolean);
            }finally{Object.assign(animation,snapshot);}


            const saved=JSON.parse(JSON.stringify(authored.document())),skinCount=r.skinning.meshes.size;
            const referenceCount=Object.values(saved.entities).filter(e=>e.model?.asset===animatedId).length;
            authored.replace(saved);
            const restoredRoots=[...authored.root.children],roundtrip=JSON.stringify(authored.document())===JSON.stringify(saved);
            const independent=restoredRoots.length===2&&restoredRoots[0]!==restoredRoots[1]&&restoredRoots[0].transform.position[0]===1&&restoredRoots[1].transform.position[0]===2&&!restoredRoots[1].enabled;
            const stableSkin=r.skinning.meshes.size===skinCount;
            const persistentClip=sceneModelAnimation(restoredRoots[0]).clip===nextClip&&sceneModelAnimation(restoredRoots[1]).clip===originalClip;
            clipControls={independentPlayback,resumed,stopped,restarted,persistentClip};clipControls.passed=Object.values(clipControls).every(Boolean);

            const unusedModel=await resources.load(modelId),unusedMaterial=await resources.load(materialId);
            const kept=resources.releaseUnused(saved);
            const retainedModel=resources.loaded.get(animatedId)===item&&r.skinning.meshes.size===skinCount;
            const unusedReleased=unusedModel.model.root.destroyed&&!r.materials.has(unusedMaterial.material);
            for(const root of restoredRoots)authored.remove(root);
            const blank=authored.document(),history=[referencedAssets(saved)];
            const held=resources.releaseUnused(blank,history);
            authored.replace(saved);
            const restoredHistory=JSON.stringify(authored.document())===JSON.stringify(saved)&&resources.loaded.get(animatedId)===item;
            authored.replace(blank);
            const empty=resources.releaseUnused(blank);
            historyResidency={held,restoredHistory,released:empty.after===0&&r.skinning.assets.size===before.skins};
            historyResidency.passed=held.before===1&&held.after===1&&restoredHistory&&historyResidency.released;
            sceneResidency={kept,empty,retainedModel,unusedReleased,released:r.skinning.assets.size===before.skins&&r.skinning.meshes.size===before.skinMeshes};
            sceneResidency.passed=kept.before===3&&kept.after===1&&empty.after===0&&retainedModel&&unusedReleased&&sceneResidency.released;
            authored.root.destroy();
            sceneRoundtrip={referenceCount,roundtrip,independent,stableSkin,released:r.skinning.assets.size===before.skins&&r.skinning.meshes.size===before.skinMeshes};
            sceneRoundtrip.passed=referenceCount===2&&roundtrip&&independent&&stableSkin&&sceneRoundtrip.released;
        }finally{authored.root.destroy();resources.releaseExcept(new Set());}
        const restored=await sample();if(restored.length!==baseline.length)throw Error('Audit viewport resized');let restoredChangedChannels=0;
        for(let i=0;i<restored.length;i++)if(restored[i]!==baseline[i])restoredChangedChannels++;
        const released=r.skinning.assets.size===before.skins&&r.skinning.meshes.size===before.skinMeshes&&r.skinning.slots.size===before.slots&&resources.loaded.size===0&&engine.world.actants.size===before.entities&&r.meshes.size===before.meshes&&r.materials.size===before.materials&&!r.resources.report().byLabel.some(x=>x.label==='asset preview output'||x.label==='asset preview readback');
        const unchanged=JSON.stringify(session.document())===before.scene&&r.canvas.width===before.width&&r.canvas.height===before.height;
        return {specularVisual,changedPixels,modelForegroundPixels,meshForegroundPixels,animatedForegroundPixels,clipForegroundPixels,clipChangedPixels,instanceLifecycle,sceneRoundtrip,clipControls,seekControls,viewControls,sceneResidency,historyResidency,restoredChangedChannels,width:red.width,height:red.height,released,unchanged,red:red.metrics,blue:blue.metrics,model:model.metrics,mesh:mesh.metrics,animated:animated.metrics,clip:clip.metrics,passed:specularVisual.passed&&changedPixels>0&&modelForegroundPixels>0&&meshForegroundPixels>0&&animatedForegroundPixels>0&&clipForegroundPixels>0&&clipChangedPixels>0&&instanceLifecycle.passed&&sceneRoundtrip.passed&&clipControls.passed&&seekControls.passed&&viewControls.passed&&sceneResidency.passed&&historyResidency.passed&&restoredChangedChannels===0&&released&&unchanged};
    }finally{resources.dispose();}
}
// One on-demand sample of the authored scene. GPU timing must match the geometry frame.
export async function captureScenePerformance(r,camera,frameTimeMs){
    const d=r.device,p=r.profiler,interval=p.interval,last=p.last;
    let result,sceneError,gpuTiming=null,gpuTimingStatus=p.supported?'unavailable':'unsupported',gpuTimingError=null;
    d.pushErrorScope('validation');
    try{
        await p.completion;
        if(p.supported){p.interval=1;p.last=-Infinity;}
        const geometry=await r.captureGeometryNow(camera,{details:true});
        await p.completion;
        if(p.supported){
            const sample=p.sample;
            if(sample?.frame===geometry.frame){gpuTiming=sample;gpuTimingStatus=sample.truncated?'truncated':Number.isFinite(sample.gpuMs)?'measured':'invalid';}
            else {gpuTimingStatus=p.error?'error':'unavailable';gpuTimingError=p.error??null;}
        }
        const batches=[...r.batches.values()];
        const {drawCalls,shadowViews,shadowDrawCalls,shadowCachedViews,cpuSubmitMs}=r.stats;
        result={...geometry,batches:batches.length,instancedBatches:batches.filter(b=>b.items.length>1).length,lodBatches:batches.filter(b=>b.lod).length,uniqueMeshes:new Set(batches.map(b=>b.mesh)).size,drawCalls,shadowViews,shadowDrawCalls,shadowCachedViews,cpuSubmitMs,frameTimeMs,renderWidth:r.width,renderHeight:r.height,lodMode:r.lod.mode,lodProfile:r.lod.profile,gpuTimingSupported:p.supported,gpuTimingStatus,gpuTimingError,gpuTiming};
        p.interval=0;r.render(camera);
        result.repeat={shadowDrawCalls:r.stats.shadowDrawCalls,shadowCachedViews:r.stats.shadowCachedViews};
    }finally{p.interval=interval;p.last=last;sceneError=await d.popErrorScope();}
    result.validationError=sceneError?.message??null;
    return result;
}

export async function runEditorAudit(engine,session,gizmos,viewCamera){
    const wasRunning=engine.running;engine.stop();const r=engine.renderer,d=engine.device;
    const before=engine.world.actants.size,guidCount=engine.world.guids.size,meshCount=r.meshes.size,materialCount=r.materials.size,temp=new SceneSession(engine,session.assets,{cursor:true});
    const original={root:gizmos.root,cursor:gizmos.cursor,selection:gizmos.selected,selectionGroup:gizmos.selectionGroup,enabled:gizmos.enabled,grid:gizmos.grid,icons:gizmos.icons,mode:gizmos.mode,space:gizmos.space,camera:engine.camera,sceneEnabled:session.root.enabled,position:Array.from(viewCamera.transform.position),rotation:Array.from(viewCamera.transform.rotation)};
    let result,scriptAsset=null;const profileInterval=r.profiler.interval;
    try{
        const scenePerformance=await captureScenePerformance(r,original.camera??viewCamera,engine.frameTimeMs);
        r.profiler.interval=0;
        session.root.setEnabled(false);const position=[-5,4,-5],angles=viewAngles(position,[0,1,3]);viewCamera.transform.setPosition(...position).setRotation(angles.pitch,angles.yaw,0);engine.camera=viewCamera;
        const components=[{type:'render',data:{enabled:true,mesh:'box',material:'matte'}}];
        const cube=temp.add(temp.root,'Audit cube',components);cube.transform.setPosition(0,1,3);const copy=temp.duplicate(cube);copy.transform.setPosition(2,1,3);
        const floor=temp.add(temp.root,'Audit floor',[{type:'collider',data:{enabled:true,type:'box',halfExtents:[8,.5,8]}}],{position:[0,-.5,0]});
        const body=temp.add(temp.root,'Audit body',[{type:'collider',data:{enabled:true,type:'sphere'}},{type:'rigidbody',data:{enabled:true,type:'dynamic',mass:2,allowSleep:true}}],{position:[0,3,-4]});
        const character=temp.add(temp.root,'Audit controller',[{type:'character',data:{enabled:true,speed:2,playerInput:true,cameraRelative:true}}],{position:[4,2,-4]});
        const followCamera=temp.add(temp.root,'Audit follow camera',[{type:'camera',data:{enabled:true,followPlayer:true,followOffset:[0,2,-5]}}],{position:[0,0,0]});
        const explicitCamera=temp.add(temp.root,'Audit camera controller',[{type:'camera',data:{enabled:true}},{type:'cameraController',data:{enabled:true,mode:'thirdPerson',target:body.guid,height:2,distance:5,lookHeight:1}}]);
        const gameplayIds=[floor.guid,body.guid,character.guid,followCamera.guid,explicitCamera.guid];
        const scriptId='asset-'+copy.guid,scriptEvents=[];
        copy.addComponent('script',{asset:scriptId});
        class AuditScript {
            constructor({actant}){this.actant=actant;}
            onInitialize(){scriptEvents.push('init');}
            onEnable(){scriptEvents.push('enable');}
            onUpdate(){if(this.dt!==1/60)throw Error('Unified script delta');this.actant.transform.setPosition(5,1,3);scriptEvents.push('update');}
            onDisable(){scriptEvents.push('disable');}
            onDestroy(){scriptEvents.push('destroy');}
        }
        engine.scripts.register(scriptId,AuditScript);scriptAsset=scriptId;
        temp.cursor.transform.setPosition(0,1,3);const descriptor=JSON.stringify(temp.document()),old=temp.root;let rejected=false;
        try{temp.replace({version:-1});}catch{rejected=temp.root===old&&!old.destroyed;}
        // Exercise the same checkpoint reconstruction used by Stop in the editor.
        const transient=engine.createActant('Runtime-only audit actant');temp.root.addChild(transient);
        cube.name='Runtime mutation';cube.transform.setPosition(99,2,3);
        const prepared=engine.scripts.prepare(temp.root,{validateOnly:true})===1&&engine.scripts.prepare(temp.root)===1&&engine.scripts.records.size===0;
        engine.scripts.step(1/60);
        const scriptRan=copy.transform.position[0]===5&&engine.scripts.records.size===1&&!Object.hasOwn(temp.document().entities[copy.guid].components.script,'scripts');
        engine.scripts.clear();
        const scriptReleased=engine.scripts.records.size===0&&scriptEvents.join(',')==='init,enable,update,disable,destroy';
        engine.scripts.unregister(scriptAsset);scriptAsset=null;
        engine.physics.validateGameplay(temp.root);
        for(let i=0;i<90;i++)engine.physics.step(1/60);
        const cc=character.getComponent('character');
        const landed=Math.abs(body.transform.position[1]-.5)<.01&&cc.grounded&&Math.abs(character.transform.position[1])<.05;
        let inputReads=0;const movement=()=>{inputReads++;return {x:1,z:0,jump:false};};
        for(let i=0;i<30;i++)engine.physics.step(1/60,movement);
        const moved=character.transform.position[0]>4.9;
        engine.physics.step(1/60,()=>({x:0,z:0,jump:true}));
        const playerJump=cc.verticalVelocity>0&&!cc.grounded;
        // Use an authored temporary camera with a known +X view, not editor navigation input.
        const relativeCamera=temp.add(temp.root,'Audit camera',[{type:'camera',data:{enabled:true,target:[1,0,0]}}],{position:[0,0,0]});
        const previousX=character.transform.position[0],previousZ=character.transform.position[2];
        let relativeReads=0;
        engine.physics.step(1/60,()=>({x:0,z:1,jump:false}),(x,z)=>{relativeReads++;return cameraRelativeMove(relativeCamera,x,z);});
        const relativeMoved=relativeReads===1&&character.transform.position[0]>previousX&&Math.abs(character.transform.position[2]-previousZ)<1e-5;
        temp.remove(relativeCamera);
        const followed=updateCameraFollow(followCamera),fm=followCamera.transform.update(),pm=character.transform.update();
        const followAligned=followed&&Math.abs(fm[12]-pm[12])<1e-5&&Math.abs(fm[13]-pm[13]-2.9)<1e-5&&Math.abs(fm[14]-pm[14]+5)<1e-5&&Math.abs(followCamera.getComponent('camera').target[1]-pm[13]-.9)<1e-5;
        const explicitFollow=updateCameraController(explicitCamera),ep=explicitCamera.transform.update(),bp=body.transform.update();
        const explicitAligned=explicitFollow&&Math.abs(ep[12]-bp[12])<1e-5&&Math.abs(ep[13]-bp[13]-2)<1e-5&&Math.abs(ep[14]-bp[14]+5)<1e-5&&Math.abs(cameraViewTarget(explicitCamera)[1]-bp[13]-1)<1e-5;
        // Camera collision uses the current physical shapes, including bodies moved
        // between fixed ticks; the target's own collider is not an obstacle.
        const cameraControl=explicitCamera.getComponent('cameraController');cameraControl.collision=true;cameraControl.height=1;
        const wall=temp.add(temp.root,'Audit moving camera obstacle',[{type:'collider',data:{enabled:true,type:'box',halfExtents:[.5,.5,.5]}},{type:'rigidbody',data:{enabled:true,type:'dynamic'}}],{position:[bp[12],bp[13]+1,bp[14]-3]});
        const cameraDistance=()=>bp[14]-explicitCamera.transform.update()[14];
        const cameraTick=()=>updateCameraController(explicitCamera,null,1/60,engine.physics);
        cameraTick();const blocked=cameraDistance();wall.transform.setPosition(bp[12],bp[13]+1,bp[14]-1.5);cameraTick();const closer=cameraDistance();
        wall.transform.setPosition(bp[12]+50,bp[13]+1,bp[14]);cameraTick();const recovering=cameraDistance();
        temp.remove(wall);for(let i=0;i<60;i++)cameraTick();
        const cameraCollision=blocked>2&&blocked<2.5&&closer>.7&&closer<.81&&recovering>closer&&recovering<5&&Math.abs(cameraDistance()-5)<1e-5;
        const live=temp.document(),transientExcluded=!Object.hasOwn(live.entities[body.guid].components.rigidbody,'velocity')&&!Object.hasOwn(live.entities[character.guid].components.character,'grounded');
        temp.replace(JSON.parse(descriptor));const [a,b]=[...temp.root.children].filter(e=>e!==temp.cursor);
        result={scenePerformance,gameCheckpoint:transient.destroyed&&!engine.world.guids.has(transient.guid)&&a.name==='Audit cube'&&a.transform.position[0]===0,guidIdentity:a.guid===cube.guid&&b.guid===copy.guid&&a.guid!==b.guid&&engine.world.guids.get(a.guid)===a&&engine.world.guids.get(b.guid)===b,roundtrip:JSON.stringify(temp.document())===descriptor,shared:a.getComponent('render').mesh===b.getComponent('render').mesh&&a.getComponent('render').material===b.getComponent('render').material,independent:a.transform.position[0]===0&&b.transform.position[0]===2,rejected,replaced:old.destroyed,noAssetCopies:r.meshes.size===meshCount&&r.materials.size===materialCount};
        result.scriptBindings=prepared&&scriptRan&&scriptReleased&&b.transform.position[0]===2&&b.getComponent('script').asset===scriptId&&!Object.hasOwn(b.getComponent('script'),'scripts')&&copy.destroyed;
        b.removeComponent('script');
        const prefab=temp.prefab(a),first=temp.placePrefab(prefab),second=temp.placePrefab(prefab);
        result.prefabTemplates=first.guid!==a.guid&&second.guid!==first.guid&&first.getComponent('render').mesh===a.getComponent('render').mesh&&second.getComponent('render').material===a.getComponent('render').material&&first.transform.position[1]===temp.cursor.transform.position[1];
        temp.remove(first);temp.remove(second);
        result.prefabTemplates&&=!engine.world.guids.has(first.guid)&&!engine.world.guids.has(second.guid);
        const restoredBody=engine.world.guids.get(body.guid),restoredCharacter=engine.world.guids.get(character.guid);
        result.gameplayComponents=landed&&moved&&transientExcluded&&restoredBody!==body&&restoredCharacter!==character&&restoredBody.transform.position[1]===3&&restoredCharacter.transform.position[1]===2&&restoredBody.getComponent('rigidbody').mass===2&&!Object.hasOwn(restoredBody.getComponent('rigidbody'),'velocity')&&!Object.hasOwn(restoredCharacter.getComponent('character'),'grounded')&&body.destroyed&&character.destroyed&&!engine.physics.dynamicQueryColliders.some(c=>c.actant.destroyed);
        result.playerControls=moved&&inputReads===30&&playerJump&&restoredCharacter.getComponent('character').playerInput===true&&!Object.hasOwn(restoredCharacter.getComponent('character'),'moveInput');
        result.cameraRelativeControls=relativeMoved&&restoredCharacter.getComponent('character').cameraRelative===true;
        const restoredCamera=engine.world.guids.get(followCamera.guid);
        result.cameraFollow=followAligned&&followCamera.destroyed&&restoredCamera.transform.position.every(v=>v===0)&&restoredCamera.getComponent('camera').followPlayer===true&&!Object.hasOwn(restoredCamera.getComponent('camera'),'target');
        const restoredExplicit=engine.world.guids.get(explicitCamera.guid),controller=restoredExplicit.getComponent('cameraController');
        result.cameraControllers=explicitAligned&&explicitCamera.destroyed&&controller.target===restoredBody.guid&&controller.mode==='thirdPerson'&&!Object.hasOwn(controller,'viewDelta')&&!Object.hasOwn(controller,'controlState')&&!Object.hasOwn(live.entities[explicitCamera.guid].components.cameraController,'viewDelta');
        result.touchControls=auditTouchControls();
        result.pointerLockInput=await auditPointerLockInput();
        result.sceneManager=auditManagedScenes(engine,temp,a);
        restoredCharacter.addComponent('npc');restoredCharacter.tags.add('audit-npc','audit-character');
        const npcCopy=temp.duplicate(restoredCharacter),npcData=temp.document(restoredCharacter).entities[restoredCharacter.guid];
        let npcInputReads=0;engine.physics.step(1/60,()=>{npcInputReads++;return {x:1,z:0,jump:false};});
        result.npcTags=npcInputReads===0&&npcCopy.guid!==restoredCharacter.guid&&npcCopy.getComponent('npc').enabled&&npcCopy.tags.has(['audit-npc','audit-character'])&&npcData.tags.length===2&&npcData.components.npc.enabled&&temp.root.findByTag('audit-npc').length===2;
        temp.remove(npcCopy);
        result.cameraCollision=cameraCollision&&!Object.hasOwn(controller,'controlState')&&!Object.hasOwn(live.entities[explicitCamera.guid].components.cameraController,'controlState');
        for(const id of gameplayIds)temp.remove(engine.world.guids.get(id));
        gizmos.root=temp.root;gizmos.cursor=null;gizmos.setMode('translate');gizmos.setSpace('world');gizmos.setSelection(a);gizmos.grid=true;gizmos.icons=true;gizmos.enabled=false;
        r.render(viewCamera);await d.queue.onSubmittedWorkDone();r.render(viewCamera);const beforeHDR=await r.readHDR();
        d.pushErrorScope('validation');let gpuError;
        try{
            gizmos.enabled=true;r.render(viewCamera);const afterHDR=await r.readHDR();let changed=0;
            for(let i=0;i<beforeHDR.length;i++)if(beforeHDR[i]!==afterHDR[i])changed++;
            const stats={...gizmos.stats};Object.assign(result,{gizmoPass:stats.draws===1&&stats.vertices>0,hdrChangedChannels:changed,gizmoStats:stats});
            Object.assign(result,await auditOverlay(r,gizmos,a,temp.cursor));
            gizmos.enabled=false;r.render(viewCamera);result.gizmoOff=gizmos.stats.draws===0;await d.queue.onSubmittedWorkDone();
            result.textureVisual=await auditTextureVisual(engine,temp,a,viewCamera);
            result.preview3D=await auditPreview3D(engine,temp,gizmos);
        }finally{gpuError=await d.popErrorScope();}
        result.validationError=gpuError?.message??null;
    }finally{
        try{if(scriptAsset!==null){try{engine.scripts.clear();}finally{engine.scripts.unregister(scriptAsset);}}}
        finally{r.profiler.interval=profileInterval;temp.root.destroy();engine.physics.releaseDestroyed();session.root.setEnabled(original.sceneEnabled);viewCamera.transform.setPosition(...original.position).setRotation(...original.rotation);
        gizmos.root=original.root;gizmos.cursor=original.cursor;gizmos.setMode(original.mode);gizmos.setSpace(original.space);gizmos.setSelection(original.selection,original.selectionGroup);gizmos.grid=original.grid;gizmos.icons=original.icons;gizmos.enabled=original.enabled;engine.camera=original.camera;
        if(wasRunning&&!engine.disposed&&!engine.deviceLoss)engine.startPreview();}
    }
    result.guidReleased=engine.world.guids.size===guidCount&&engine.world.guids.size===engine.world.actants.size;
    result.released=engine.world.actants.size===before;
    result.passed=['sceneManager','npcTags','pointerLockInput','touchControls','cameraCollision','cameraControllers','cameraFollow','cameraRelativeControls','playerControls','prefabTemplates','scriptBindings','gameplayComponents','gameCheckpoint','guidIdentity','guidReleased','roundtrip','shared','independent','rejected','replaced','noAssetCopies','gizmoPass','gizmoOff','released'].every(k=>result[k]===true)&&result.scenePerformance.validationError===null&&result.validationError===null&&result.hdrChangedChannels===0&&result.gridVisiblePixels>0&&result.gridOccludedPixels===0&&result.selectionVisiblePixels>0&&result.handlesVisibleThroughDepth>0&&result.cursorVisiblePixels>0&&result.cursorHiddenPixels===0&&result.cursorIconsOffPixels===0&&result.textureVisual.passed&&result.preview3D.passed;
    return result;
}
