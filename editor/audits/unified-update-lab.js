import {getGLBSimulationDefinition} from '../../src/assets/glb-instances.js';
import {getGLBSourceIdentity,resolveGLBSourceActant} from '../../src/assets/glb-identity.js';
import {xactoraengine, Script, boxGeometry, createWorkerScenePresentation} from '../../src/engine.js';
import {addRobot,robotWalk,robotIdle} from './animation-rig.js';
import {auditUnifiedUpdate} from './unified-update-audit.js';
import {compareGpuQueue} from './frame-queue-audit.js';
import {auditWorkerStress} from './worker-stress-audit.js';
import {makeWorkerVisualScene,makeWorkerAuthoredGLBScene,makeWorkerInputScene,makeWorkerMorphScene,makeWorkerSessionScene,makeWorkerAnimatedSessionScene} from './worker-scene-fixture.js';
import {auditWorkerScene,auditWorkerAnimation,auditWorkerGLBIdentities,auditWorkerAuthoredGLB,auditWorkerAuthoredPresentation,auditWorkerInput,auditWorkerPoseInterpolation,auditWorkerSession,auditWorkerCombinedMotion} from './worker-scene-audit.js';
import {loadGLBAnimationClips} from '../../src/assets/glb-data.js';
import {getAnimationRigDefinition} from '../../src/animation/pose.js';
import {expectedRobot,maxVertexError} from './animated-glb-audit.js';
import {expectedMorphRobot} from './morph-audit.js';
import {SimulationWorker} from '../../src/core/simulation-worker.js';
const $=id=>document.getElementById(id),status=$('status');
function fail(error){status.className='error';status.textContent=String(error.message??error);console.error(error);}
let engine,report=null,runningAudit=false,worker=null;
const progress=text=>{$('auditProgress').textContent=text;};
const paint=()=>new Promise(resolve=>{
    // Do not wait indefinitely for rAF if the tab is hidden before the next paint.
    const fallback=setTimeout(()=>{cancelAnimationFrame(frame);resolve();},200);
    const frame=requestAnimationFrame(()=>{clearTimeout(fallback);setTimeout(resolve,0);});
});
function summarize(r){
    return {version:r.version,mode:r.mode,passed:r.passed,error:r.error,cpu:r.cpu?{passed:r.cpu.passed,scenarios:r.cpu.results?.length,stress:r.cpu.stress?.passed,camera:r.cpu.camera?.passed,cameraScenarios:r.cpu.camera?.results.length,error:r.cpu.error}:null,gpu:r.gpu??null,worker:r.worker??null,workerScene:r.workerScene??null};
}
function showReport(r){
    report=r;$('result').textContent=JSON.stringify(r,null,2);$('downloadAuditReport').disabled=false;
    const rows=[['Scripts, físicas, animaciones y cámaras',r.cpu?.passed?`Aprobado · ${r.cpu.camera?.results.length??0} escenarios de cámara`:'No aprobado'],['Comparación GPU y tiempos de frame',r.gpu?.status==='completed'?'Medición completa':r.gpu?.reason??'No completada'],['Worker durante bloqueo de 10 s',r.worker?.passed?'Aprobado':r.worker?.error??'No aprobado'],['Worker con escena serializada y recursos gráficos',r.workerScene?.passed?`Aprobado · ${r.workerScene.comparedSnapshots} capturas`:r.workerScene?.error??'No aprobado']];
    $('auditSummary').replaceChildren(...(r.mode==='cpu-only'?rows.slice(0,1):rows).map(([name,value])=>{const p=document.createElement('p');p.textContent=`${name}: ${value}`;return p;}));
    progress(r.passed?'Pruebas completadas. Descargá el informe JSON.':'Pruebas no aprobadas o incompletas. Descargá el informe JSON.');
    console.info('Unified Update Report JSON',JSON.stringify(summarize(r)));
}
$('downloadAuditReport').onclick=()=>{
    if(!report)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=`xactora-unified-update-${report.version}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
async function runAll(){
    if(runningAudit||!engine||engine.disposed)return;
    runningAudit=true;report=null;$('downloadAuditReport').disabled=true;$('auditSummary').replaceChildren();
    const controls=['runAllAudits','fps','scriptHz','pause','step','audit','camera'],previous=controls.map(id=>$(id).disabled);
    controls.forEach(id=>$(id).disabled=true);
    const wasRunning=engine.running,initialFPS=engine.clock.fps,r={version:'0.9.132',mode:'complete',scope:'lab fixtures including authored v2 scene, rigid and authored GLB visual projection and transferred skin poses/morph weights, processed input, rigid producer sampling, consumer skeletal/morph interpolation and engine-owned runtime session; CPU synthetic and browser Worker; GPU submission cadence, not display FPS',passed:false};
    try{
        progress('1/4 · Scripts, animaciones, cámaras y estrés temporal…');await paint();
        try{r.cpu=auditUnifiedUpdate();}catch(error){r.cpu={passed:false,error:String(error.message??error)};}
        engine.setFPS(60);if(!engine.running)engine.start();
        try{r.gpu=await compareGpuQueue(engine,{captureIntervals:true,onProgress:(limit,index)=>progress(`2/4 · Comparación GPU ${index}/4 (cola ${limit})…`)});}catch(error){r.gpu={status:'error',reason:String(error.message??error),results:[]};}
        if(r.gpu.status==='cancelled'||document.hidden){r.worker={passed:false,error:'Prueba interrumpida; mantené la pestaña visible y repetí.'};return;}
        progress('3/4 · Preparando Worker; esta pestaña se congelará 10 segundos…');await paint();
        try{
            worker=await SimulationWorker.open(new URL('./async-simulation-fixture.js',import.meta.url),{startPaused:true});
            if(document.hidden)throw Error('Pestaña oculta');
            progress('3/4 · Bloqueo gráfico de 10 segundos. Es intencional.');await paint();
            if(document.hidden)throw Error('Pestaña oculta');
            r.worker=await auditWorkerStress(worker);
            if(document.hidden){r.worker.passed=false;r.worker.error='Pestaña oculta durante la prueba';}
        }catch(error){r.worker={passed:false,error:String(error.message??error)};}
        worker?.dispose();worker=null;
        if(document.hidden){r.workerScene={passed:false,error:'Pestaña oculta'};return;}
        progress('4/4 · Paridad Worker y proyección gráfica…');await paint();
        let projection,originals,animatedModel,identityClone,skinCamera;
        const renderer=engine.renderer;
        try{
            if(document.hidden)throw Error('Pestaña oculta');
            const render=engine.world.query('render').next().value;
            const assets=new Map([['box',render.mesh],['mat',render.material]]),meshCount=renderer.meshes.size,materialCount=renderer.materials.size;
            engine.stop();await renderer.device.queue.onSubmittedWorkDone();
            // Isolate the audit's visual projection from the existing lab scene;
            // the production bridge does not know about the editor or this lab.
            originals=[...engine.world.root.children].map(a=>[a,a.enabled]);
            for(const [a] of originals)a.setEnabled(false);
            projection=createWorkerScenePresentation(renderer,makeWorkerVisualScene(),{assets});
            const scene=projection.simulationDocument;
            worker=await SimulationWorker.openScene(scene,{moduleURL:new URL('./worker-scene-fixture.js',import.meta.url),startPaused:true});
            r.workerScene=await auditWorkerScene(worker,scene,{presentation:projection,renderer,assets});
            const state=await worker.snapshot(),camera=projection.apply(state);
            await worker.close();worker=null;
            if(document.hidden)throw Error('Pestaña oculta');
            const serial=renderer.renderSerial;
            renderer.device.pushErrorScope('validation');
            let validation;
            try{renderer.render(camera);await renderer.device.queue.onSubmittedWorkDone();}
            finally{validation=await renderer.device.popErrorScope();}
            if(validation)throw Error(validation.message);
            const registered=[...renderer.batches.values()].reduce((n,b)=>n+b.items.length,0);
            if(renderer.renderSerial!==serial+1||registered!==3||renderer.meshes.size!==meshCount||renderer.materials.size!==materialCount)throw Error('Worker visual render or ownership mismatch');
            r.workerScene.presentation.render={passed:true,registeredInstances:registered,drawCalls:renderer.stats.drawCalls,sharedAssets:true,validationError:null};
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/4 · Paridad de esqueleto GLB, animación y collider…');await paint();
            projection.dispose();projection=null;
            progress('4/4 · Input remoto e interpolación visual rígida…');await paint();
            const inputScene=makeWorkerInputScene();
            worker=await SimulationWorker.openScene(inputScene,{moduleURL:new URL('./worker-scene-fixture.js',import.meta.url),startPaused:true,simulation:{remoteInput:true,interpolatePhysics:true}});
            r.workerScene.controls=await auditWorkerInput(worker,inputScene);
            await worker.close();worker=null;
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/4 · Ejecución autónoma del motor, input y ciclo de vida…');await paint();
            renderer.device.pushErrorScope('validation');let runtimeValidation;
            try{r.workerScene.runtime=await auditWorkerSession(engine,makeWorkerSessionScene(),assets);await renderer.device.queue.onSubmittedWorkDone();}
            finally{runtimeValidation=await renderer.device.popErrorScope();}
            if(runtimeValidation)throw Error(runtimeValidation.message);
            r.workerScene.runtime.validationError=null;
            const url=new URL('./assets/animated-robot.glb',import.meta.url);
            const rig=await loadGLBAnimationClips(url,{strict:true});
            const skin=renderer.skinning,assetCount=skin.assets.size,skinCount=skin.meshes.size;
            animatedModel=await engine.loadGLB(url,{autoLOD:false});
            const actor=animatedModel.animators[0],mesh=animatedModel.meshes[0];
            if(animatedModel.animators.length!==1||animatedModel.meshes.length!==1||mesh.skinActor!==actor||mesh.skinAsset.morph)throw Error('Unexpected remote skin fixture');
            const localRig=actor.getComponent('animator').skeleton;
            if(localRig.jointCount!==rig.skeleton.jointCount)throw Error('Skin rig mismatch');
            // Only the imported GPU assets remain; the worker is the sole animator.
            actor.removeComponent('animator');
            skinCamera=engine.createActant('Remote skin audit camera');
            skinCamera.transform.setPosition(0,1,-5);skinCamera.addComponent('camera',{target:[0,1,0],fov:60});
            worker=await SimulationWorker.open(new URL('./worker-scene-fixture.js',import.meta.url),{startPaused:true,simulation:{rig:getAnimationRigDefinition(rig.skeleton,rig.clips),clipIndex:1,modelRootGuid:animatedModel.root.guid}});
            const boundActor=resolveGLBSourceActant(renderer.world,worker.targets[0].source);
            if(boundActor!==actor)throw Error('Remote skin source identity mismatch');
            let maxSkinError=0,skinSamples=0,unchangedDispatches=0;
            renderer.device.pushErrorScope('validation');
            let skinValidation;
            try{
                r.workerScene.animationAssets=await auditWorkerAnimation(worker,rig,1,async(palette,frame,time)=>{
                    skin.publishExternalPose(boundActor,palette,frame);
                    if(frame%15)return;
                    renderer.render(skinCamera);
                    maxSkinError=Math.max(maxSkinError,maxVertexError(await skin.readMesh(mesh),expectedRobot(time)));
                    skinSamples++;
                    skin.publishExternalPose(boundActor,palette,frame);renderer.render(skinCamera);
                    unchangedDispatches+=skin.stats.skinDispatches;
                });
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{skinValidation=await renderer.device.popErrorScope();}
            if(skinValidation||maxSkinError>1e-5||skinSamples!==5||unchangedDispatches||actor.getComponent('animator'))throw Error('Remote skin GPU parity: '+(skinValidation?.message??maxSkinError));
            await worker.close();worker=null;
            identityClone=animatedModel.instantiate({compact:true});
            const models=[{model:animatedModel,seek:0},{model:identityClone,seek:.25}];
            worker=await SimulationWorker.open(new URL('./worker-scene-fixture.js',import.meta.url),{startPaused:true,simulation:{rig:getAnimationRigDefinition(rig.skeleton,rig.clips),clipIndex:1,identityModels:models.map(({model,seek})=>({rootGuid:model.root.guid,seek})).reverse()}});
            r.workerScene.animationAssets.identity=await auditWorkerGLBIdentities(worker,models,rig);
            identityClone.destroy();identityClone=null;
            await worker.close();worker=null;
            const authoredScene=makeWorkerAuthoredGLBScene(),referenceFrames=[];
            animatedModel.root.setEnabled(false);
            worker=await SimulationWorker.openScene(authoredScene,{startPaused:true,simulation:{models:[['robot',getGLBSimulationDefinition(animatedModel)]]}});
            r.workerScene.animationAssets.authored=await auditWorkerAuthoredGLB(worker,renderer,animatedModel,authoredScene,referenceFrames);
            await worker.close();worker=null;
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/4 · Presentación GLB authored y deformación remota…');await paint();
            projection=createWorkerScenePresentation(renderer,authoredScene,{assets:new Map([['robot',animatedModel]])});
            worker=await SimulationWorker.openScene(projection.simulationDocument,{startPaused:true,simulation:projection.simulationOptions});
            skinCamera.transform.setPosition(3,1,-6);skinCamera.getComponent('camera').target=[3,1,3];
            let authoredSamples=0,authoredVertexError=0,authoredValidation;
            renderer.device.pushErrorScope('validation');
            try{
                r.workerScene.animationAssets.authored.presentation=await auditWorkerAuthoredPresentation(worker,renderer,projection,animatedModel,referenceFrames,async(active,frame)=>{
                    if(frame%15)return;
                    renderer.render(skinCamera);
                    for(const {mesh} of active){
                        const source=getGLBSourceIdentity(mesh.skinActor),clip=authoredScene.entities[source.rootGuid].model.clip;
                        authoredVertexError=Math.max(authoredVertexError,maxVertexError(await skin.readMesh(mesh),expectedRobot(frame/worker.fixedHz,clip===0?robotIdle:robotWalk)));
                        authoredSamples++;
                    }
                });
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{authoredValidation=await renderer.device.popErrorScope();}
            if(authoredValidation||authoredVertexError>1e-5||authoredSamples!==10)throw Error('Authored remote GLB deformation: '+(authoredValidation?.message??authoredVertexError));
            r.workerScene.animationAssets.authored.presentation.render={passed:true,samples:authoredSamples,maxVertexError:authoredVertexError,validationError:null};
            await worker.close();worker=null;projection.dispose();projection=null;
            animatedModel.destroy();animatedModel=null;
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/4 · Morph Targets authored y deformación remota…');await paint();
            animatedModel=await engine.loadGLB(new URL('./assets/morph-robot.glb',import.meta.url),{autoLOD:false});
            animatedModel.root.setEnabled(false);
            const morphScene=makeWorkerMorphScene(),morphFrames=[];
            worker=await SimulationWorker.openScene(morphScene,{startPaused:true,simulation:{models:[['robot',getGLBSimulationDefinition(animatedModel,{morph:true})]]}});
            r.workerScene.morph=await auditWorkerAuthoredGLB(worker,renderer,animatedModel,morphScene,morphFrames);
            await worker.close();worker=null;
            projection=createWorkerScenePresentation(renderer,morphScene,{assets:new Map([['robot',animatedModel]]),morph:true});
            worker=await SimulationWorker.openScene(projection.simulationDocument,{startPaused:true,simulation:projection.simulationOptions});
            let morphSamples=0,morphVertexError=0,morphValidation;
            renderer.device.pushErrorScope('validation');
            try{
                r.workerScene.morph.presentation=await auditWorkerAuthoredPresentation(worker,renderer,projection,animatedModel,morphFrames,async(active,frame)=>{
                    if(frame%15)return;
                    renderer.render(skinCamera);
                    for(const {mesh} of active){
                        const source=getGLBSourceIdentity(mesh.skinActor),clip=morphScene.entities[source.rootGuid].model.clip;
                        morphVertexError=Math.max(morphVertexError,maxVertexError(await skin.readMesh(mesh),expectedMorphRobot(frame/worker.fixedHz,mesh.morphState.output,clip===1)));
                        morphSamples++;
                    }
                });
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{morphValidation=await renderer.device.popErrorScope();}
            if(morphValidation||morphVertexError>1e-5||morphSamples!==10)throw Error('Authored remote morph deformation: '+(morphValidation?.message??morphVertexError));
            r.workerScene.morph.presentation.render={passed:true,samples:morphSamples,maxVertexError:morphVertexError,validationError:null};
            await worker.close();worker=null;projection.dispose();projection=null;
            progress('4/4 · Interpolación de poses y morph en consumidor…');await paint();
            projection=createWorkerScenePresentation(renderer,morphScene,{assets:new Map([['robot',animatedModel]]),morph:true,interpolatePoses:true});
            worker=await SimulationWorker.openScene(projection.simulationDocument,{startPaused:true,simulation:projection.simulationOptions});
            let interpolatedSamples=0,interpolatedVertexError=0,interpolatedValidation;
            renderer.device.pushErrorScope('validation');
            try{
                r.workerScene.poseInterpolation=await auditWorkerPoseInterpolation(worker,renderer,projection,animatedModel,morphFrames,async(active,time)=>{
                    renderer.render(skinCamera);
                    for(const {mesh} of active){
                        const source=getGLBSourceIdentity(mesh.skinActor),clip=morphScene.entities[source.rootGuid].model.clip;
                        interpolatedVertexError=Math.max(interpolatedVertexError,maxVertexError(await skin.readMesh(mesh),expectedMorphRobot(time,mesh.morphState.output,clip===1)));
                        interpolatedSamples++;
                    }
                });
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{interpolatedValidation=await renderer.device.popErrorScope();}
            if(interpolatedValidation||interpolatedVertexError>1e-5||interpolatedSamples!==10)throw Error('Interpolated remote GLB deformation: '+(interpolatedValidation?.message??interpolatedVertexError));
            r.workerScene.poseInterpolation.render={passed:true,samples:interpolatedSamples,maxVertexError:interpolatedVertexError,validationError:null};
            await worker.close();worker=null;projection.dispose();projection=null;
            skinCamera.destroy();skinCamera=null;
            progress('4/4 · Personajes en movimiento, interpolación conjunta y sesión autónoma…');await paint();
            const animatedScene=makeWorkerAnimatedSessionScene(),animatedAssets=new Map([...assets,['robot',animatedModel]]);
            let combinedSamples=0,combinedVertexError=0,combinedValidation;
            renderer.device.pushErrorScope('validation');
            try{
                r.workerScene.combinedMotion=await auditWorkerCombinedMotion(engine,animatedScene,animatedAssets,async(active,time,camera,i)=>{
                    if(i%3)return;
                    renderer.render(camera);
                    for(const {mesh} of active){
                        const clip=animatedScene.entities[getGLBSourceIdentity(mesh.skinActor).rootGuid].model.clip;
                        combinedVertexError=Math.max(combinedVertexError,maxVertexError(await skin.readMesh(mesh),expectedMorphRobot(time,mesh.morphState.output,clip===1)));
                        combinedSamples++;
                    }
                });
                r.workerScene.animatedRuntime=await auditWorkerSession(engine,animatedScene,animatedAssets,null,{morph:true,interpolatePhysics:true,interpolatePoses:true});
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{combinedValidation=await renderer.device.popErrorScope();}
            if(combinedValidation||combinedVertexError>1e-5||combinedSamples!==8)throw Error('Combined moving GLB deformation: '+(combinedValidation?.message??combinedVertexError));
            r.workerScene.combinedMotion.render={passed:true,samples:combinedSamples,maxVertexError:combinedVertexError,validationError:null};
            r.workerScene.animatedRuntime.validationError=null;
            animatedModel.destroy();animatedModel=null;
            if(skin.assets.size!==assetCount||skin.meshes.size!==skinCount)throw Error('Remote skin resources not released');
            r.workerScene.animationAssets.skinning={passed:true,samples:skinSamples,maxError:maxSkinError,unchangedDispatches,localAnimator:false,released:true,validationError:null};
            if(document.hidden){r.workerScene.passed=false;r.workerScene.error='Pestaña oculta durante la prueba';}
        }catch(error){r.workerScene={...r.workerScene,passed:false,error:String(error.message??error)};}
        finally{identityClone?.destroy();animatedModel?.destroy();skinCamera?.destroy();projection?.dispose();for(const [a,enabled] of originals??[])if(!a.destroyed)a.setEnabled(enabled);if(originals&&!engine.disposed&&!engine.deviceLoss)renderer.rebuild();}
        r.passed=!!(r.cpu?.passed&&r.gpu?.status==='completed'&&r.worker?.passed&&r.workerScene?.passed);
    }catch(error){r.error=String(error.message??error);}
    finally{
        worker?.dispose();worker=null;
        try{if(!engine.disposed){engine.setFPS(initialFPS);if(!wasRunning)engine.stop();else if(!engine.running)engine.start();}}finally{
            controls.forEach((id,i)=>$(id).disabled=previous[i]);runningAudit=false;showReport(r);
        }
    }
}
$('runAllAudits').onclick=runAll;
$('audit').onclick=()=>{
    const r={version:'0.9.132',mode:'cpu-only',passed:false};
    try{r.cpu=auditUnifiedUpdate();r.passed=r.cpu.passed;}catch(error){r.error=String(error.message??error);}
    showReport(r);
};
try{
    engine=await xactoraengine.create($('view'),{fps:60,fixedHz:60,interpolatePhysics:true,bakingLights:'off'});
    engine.onError=fail;
    const r=engine.renderer,mesh=r.createMesh(boxGeometry()),material=r.createMaterial({roughness:.65}),blade=r.createMaterial({color:[.85,.9,1,1],metallic:.7,roughness:.3});
    function box(name,position,scale,color,parent,mat=material){const a=engine.createActant(name);if(parent)parent.addChild(a);a.transform.setPosition(...position).setScale(...scale);a.addComponent('render',{mesh,material:mat,color});return a;}
    const ground=box('Ground',[0,-.1,0],[20,.2,20],[.3,.38,.42,1]);ground.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});
    for(let x=-4;x<=4;x++)box('Ground marker',[x,.012,0],[.035,.025,4],[.65,.7,.75,1]);
    const player=engine.createActant('Player');player.addComponent('character',{speed:2,radius:.35,height:1.8,playerInput:false});
    const rig=engine.createActant('Robot');player.addChild(rig);addRobot(engine,material,rig);
    const hand=engine.createActant('Sword socket');rig.addChild(hand);
    const attachments=Array(7).fill(null);attachments[4]=hand;
    rig.updateComponent('animator',{clip:robotWalk,attachments,updateHz:60});
    box('Sword blade',[0,-.52,.12],[.09,.72,.055],[1,1,1,1],hand,blade);
    box('Sword guard',[0,-.17,.12],[.26,.055,.09],[.9,.65,.12,1],hand);
    const decoration=box('Rate commands',[0,.8,2],[.6,.6,.6],[.9,.4,.2,1]);
    let direction=1, calls=0, walkEntry,decorEntry,decorDirection=1;
    function setScriptHz(hz){
        class Walk extends Script {
            static updateHz=hz;
            onUpdate(){
                calls++;
                const x=this.actant.transform.position[0];
                if(x>3)direction=-1;else if(x< -3)direction=1;
                this.engine.physics.setCharacterMove(this.actant,direction,0);
            }
        }
        class Decor extends Script{
            static updateHz=hz;
            onUpdate(){const t=this.actant.transform;if(t.position[0]>2)decorDirection=-1;else if(t.position[0]<-2)decorDirection=1;t.moveAt(decorDirection,0,0);t.rotateAt(0,2,0);t.scaleAt(0,.15*decorDirection,0);}
        }
        if(decorEntry)engine.scripts.remove(decoration,decorEntry);
        if(walkEntry)engine.scripts.remove(player,walkEntry);
        walkEntry=engine.scripts.add(player,Walk);
        decorEntry=engine.scripts.add(decoration,Decor);
    }
    engine.physics.setCharacterMove(player,direction,0);
    setScriptHz(Number($('scriptHz').value));
    engine.createActant('Sun').addComponent('light',{type:'directional',direction:[-.4,-.9,-.2],intensity:4,castShadows:true});
    engine.createActant('Ambient').addComponent('light',{type:'ambient',intensity:.5});
    const camera=engine.createActant('Camera');camera.addComponent('camera',{fov:50,near:.1,far:100});camera.transform.setPosition(4,3,-7);camera.addComponent('cameraController',{mode:'thirdPerson',target:player.guid,distance:6,height:2.7,lookHeight:1});engine.camera=camera;
    let sample=null;
    function resetSample(){sample={time:engine.clock.unscaledTime,frames:engine.clock.frame,steps:engine.clock.fixedFrame,calls};}
    engine.frameSystems.add(()=>{
        if(!sample){resetSample();return;}
        const clock=engine.clock,elapsed=clock.unscaledTime-sample.time;
        if(elapsed<1)return;
        status.textContent=`Presentación ${((clock.frame-sample.frames)/elapsed).toFixed(1)} FPS · Física ${((clock.fixedFrame-sample.steps)/elapsed).toFixed(1)} Hz · Script ${((calls-sample.calls)/elapsed).toFixed(1)} Hz`;
        resetSample();
    });
    $('fps').onchange=()=>{engine.setFPS(Number($('fps').value));sample=null;};
    $('scriptHz').onchange=()=>{setScriptHz(Number($('scriptHz').value));sample=null;};
    $('scriptHz').disabled=false;
    $('pause').onclick=()=>{if(engine.running){engine.stop();$('pause').textContent='Continuar';}else{engine.start();$('pause').textContent='Pausa';}};
    $('step').onclick=()=>{engine.stop();engine.start({singleFrame:true});$('pause').textContent='Continuar';};
    $('camera').onclick=()=>{const mode=camera.getComponent('cameraController').mode;camera.updateComponent('cameraController',{mode:mode==='thirdPerson'?'lookAt':'thirdPerson',target:mode==='thirdPerson'?hand.guid:player.guid});};
    for(const id of ['pause','step','camera'])$(id).disabled=false;
    window.addEventListener('pagehide',()=>{worker?.dispose();void engine.dispose();},{once:true});engine.start();$('runAllAudits').disabled=false;status.textContent='WebGPU · física 60 Hz · midiendo cadencias…';
}catch(e){if(engine)await engine.dispose();fail(e);}
