import {auditPackagedRuntime} from './packaged-runtime-audit.js';
import {auditDeviceLifecycle} from './frame-timing-audit.js';
import { projectRequest } from '../projects.js';
import {auditPhysicsAB} from './physics-ab-audit.js';
import {assertExact} from './physics-comparison.js';
import {auditPhysicsIslands,auditAdaptivePhysics} from './physics-islands-audit.js';
import {auditRenderWork} from './baked-lighting-audit.js';
import {resourcePlan} from '../../src/gpu/resource-policy.js';
import {auditVertexPacking} from './vertex-packing-audit.js';
import {memoryTrace,observeMemoryRelease} from '../memory-trace.js';
import {auditNativeTextures,auditNativeTextureGLB} from './texture-audit.js';
import {prepareReferenceLoop,startReferenceLoop} from './reference-loop.js';
import {getGLBSimulationDefinition} from '../../src/assets/glb-instances.js';
import {getGLBSourceIdentity,resolveGLBSourceActant} from '../../src/assets/glb-identity.js';
import {xactoraengine, Script, boxGeometry, createWorkerScenePresentation} from '../../src/engine.js';
import {addRobot,robotWalk,robotIdle} from './animation-rig.js';
import {auditUnifiedUpdate,assessCheckpoint,assessLowEndEvidence,completeAuditPassed,recordAudit} from './unified-update-audit.js';
import {compareGpuQueue} from './frame-queue-audit.js';
import {auditWorkerStress} from './worker-stress-audit.js';
import {makeWorkerVisualScene,makeWorkerAuthoredGLBScene,makeWorkerInputScene,makeWorkerMorphScene,makeWorkerSessionScene,makeWorkerAnimatedSessionScene,makeWorkerAudioScene,makeWorkerAudioCommandScene,makeWorkerDynamicAudioScene,makeWorkerDynamicViewScene,makeWorkerReparentScene,makeWorkerTopologyScene,makeWorkerVisualTopologyScene,makeWorkerPrefabScene,makeWorkerMixedPrefabScene,makeWorkerNativeRetirementScene,makeWorkerNativeSpawnScene,makeWorkerNativePrefabCatalog,makeWorkerComparisonScene,makeWorkerStreamingScene} from './worker-scene-fixture.js';
import {auditWorkerScene,auditWorkerAnimation,auditWorkerGLBIdentities,auditWorkerAuthoredGLB,auditWorkerAuthoredPresentation,auditWorkerInput,auditWorkerPoseInterpolation,auditWorkerSession,auditWorkerInspection,auditWorkerCombinedMotion,auditWorkerAudioCommands,auditWorkerDynamicAudio,auditWorkerDynamicView,auditWorkerTopology,auditWorkerVisualTopology,auditWorkerPrefabTopology,auditWorkerNativeRetirement,auditWorkerNativeSpawn,auditRuntimeComparison,auditWorkerStreaming,auditWorkerScalability,auditSnapshotTransport,auditWorkerSoak,auditConcurrentPhysicsAB,auditBestEffortRuntime} from './worker-scene-audit.js';
import {loadGLBAnimationClips} from '../../src/assets/glb-data.js';
import {getAnimationRigDefinition} from '../../src/animation/pose.js';
import {expectedRobot,maxVertexError} from './animated-glb-audit.js';
import {expectedMorphRobot} from './morph-audit.js';
import {SimulationWorker} from '../../src/core/simulation-worker.js';
// Audit policy only: no hardware emulation or production setting changes.
const restricted=new URLSearchParams(location.search).get('profile')!=='native';
const referenceSize=[1368,610],referencePlan=resourcePlan('auto',4);
function matchesReference(e){
    const p=e.renderer.resourcePolicy.plan,r=e.renderer;
    return ['memoryHint','trackedTarget','textureBudget','lodBudget'].every(k=>p[k]===referencePlan[k])&&r.textureManager.budgetBytes===referencePlan.textureBudget&&r.canvas.width===referenceSize[0]&&r.canvas.height===referenceSize[1]&&r.width===referenceSize[0]&&r.height===referenceSize[1]&&r.resolutionScale===1&&!e.quality.enabled;
}
function auditEnvironment(engine){
    const r=engine.renderer,p=r.resourcePolicy.report(),info=engine.adapter?.info;
    return {mode:restricted?'reference-4gb':'native',hardwareEmulated:false,deviceMemoryHint:navigator.deviceMemory??null,logicalProcessors:navigator.hardwareConcurrency??null,userAgent:navigator.userAgent,adapter:info?{vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description,isFallbackAdapter:info.isFallbackAdapter??null}:null,features:[...engine.device.features].sort(),policy:p,canvas:[r.canvas.width,r.canvas.height],render:[r.width,r.height],resolutionScale:r.resolutionScale,quality:engine.quality.report()};
}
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
    return {version:r.version,mode:r.mode,passed:r.passed,product:r.product??null,productCertification:r.productCertification??null,checkpoint:r.checkpoint??null,lowEndEvidence:r.lowEndEvidence??null,hostMemory:r.hostMemory??null,deviceLifecycle:r.deviceLifecycle??null,packagedRuntime:r.packagedRuntime??null,error:r.error,restoreError:r.restoreError,auditEnvironment:r.auditEnvironment??null,cpu:r.cpu?{passed:r.cpu.passed,scenarios:r.cpu.results?.length,stress:r.cpu.stress?.passed,camera:r.cpu.camera?.passed,cameraScenarios:r.cpu.camera?.results.length,error:r.cpu.error}:null,gpu:r.gpu??null,worker:r.worker??null,workerScene:r.workerScene??null,renderWork:r.renderWork??null,nativeVertexPacking:r.nativeVertexPacking??null,runtimeMemory:r.runtimeMemory??null,nativeTextures:r.nativeTextures??null,localTextureGLB:r.localTextureGLB??null,memoryRelease:r.memoryRelease??null,physicsAB:r.physicsAB??null,physicsIslands:r.physicsIslands??null,adaptivePhysics:r.adaptivePhysics??null};
}
function showReport(r){
    report=r;$('result').textContent=JSON.stringify(r,null,2);$('downloadAuditReport').disabled=false;
    const rows=r.mode==='product-only'?[]:[['Scripts, físicas, animaciones y cámaras',r.cpu?.passed?`Aprobado · ${r.cpu.camera?.results.length??0} escenarios de cámara`:'No aprobado'],['Comparación GPU y tiempos de frame',r.gpu?.status==='completed'?'Medición completa':r.gpu?.reason??'No completada'],['Worker durante bloqueo de 10 s',r.worker?.passed?'Aprobado':r.worker?.error??'No aprobado'],['Worker con escena serializada y recursos gráficos',r.workerScene?.passed?`Aprobado · ${r.workerScene.comparedSnapshots} capturas`:r.workerScene?.error??'No aprobado']];
    if(r.renderWork)rows.push(['LOD, sombras, frustum y tone mapping · paridad',r.renderWork.passed?'Aprobado':r.renderWork.error??'No aprobado']);
    if(r.nativeVertexPacking)rows.push(['Vértices compactos',r.nativeVertexPacking.passed?'Aprobado':r.nativeVertexPacking.error??'No aprobado']);
    if(r.nativeTextures)rows.push(['Texturas nativas WGSL',r.nativeTextures.passed?'Aprobado':r.nativeTextures.error??'No aprobado']);
    if(r.localTextureGLB)rows.push(['GLB local',r.localTextureGLB.status==='not-selected'?'No seleccionado':r.localTextureGLB.passed?'Aprobado':r.localTextureGLB.error??'No aprobado']);
    if(r.workerScene?.scalability){const s=r.workerScene.scalability;rows.push(['Escalabilidad Worker',`${s.measured??(s.results??[]).filter(x=>x.status==='measured').length}/9 medidos · ${s.passed?(s.complete?'Completa':'Limitada'):'Interrumpida'}`]);}
    if(r.workerScene?.bestEffort){const b=r.workerScene.bestEffort;rows.push(['Avance libre (Best-Effort)',`${b.status??'incomplete'} · ${(b.results??[]).map(x=>`${x.optimized?'sleep':'activos'}: ${x.submissionsPerSecond?.toFixed(1)??'—'} envíos/s`).join(' · ')}`]);}
    if(r.workerScene?.snapshotTransport){const t=r.workerScene.snapshotTransport;rows.push(['Snapshots delta',t.passed?`${t.reductionPercent.toFixed(2)}% menos bytes · paridad exacta`:'No aprobado']);}
    if(r.workerScene?.soak){const s=r.workerScene.soak;rows.push(['Estabilidad sostenida',s.passed?`${s.seconds.toFixed(1)} s · liberación exacta`:s.error??s.reason??'No aprobado']);}
    if(r.workerScene?.concurrentPhysicsAB){const a=r.workerScene.concurrentPhysicsAB;rows.push(['Comparación concurrente A/B',a.passed?'Completada · mismo Main y GPU · ambos órdenes':a.error??a.reason??'No aprobada']);}
    if(r.physicsAB)rows.push(['Comparación física A/B',r.physicsAB.passed?'Aprobada · ambos órdenes · paridad exacta':r.physicsAB.error??'No aprobada']);
    if(r.packagedRuntime)rows.push(['Juego empaquetado · canvas y cierre',r.packagedRuntime.passed?'Aprobado · 2 ciclos':r.packagedRuntime.error??'No aprobado']);
    if(r.deviceLifecycle)rows.push(['Pérdida y recreación WebGPU',r.deviceLifecycle.passed?'Aprobada · dispositivo aislado':r.deviceLifecycle.error??'No aprobada']);
    if(r.hostMemory)rows.push(['RAM del sistema (no atribución GPU)',`${r.hostMemory.samples.filter(x=>x.status==='measured').length}/${r.hostMemory.samples.length} muestras`]);
    if(r.product)rows.push(['Producto · pruebas de regresión',r.product.passed?`${r.product.successful}/${r.product.tests} aprobadas`:`${r.product.successful??0}/${r.product.tests??'?'} · ${r.product.failures?.map(f=>f.name).join('; ')||r.product.error||'No aprobadas'}`]);
    if(r.productCertification)rows.push(['Certificación integral del producto','Pendiente · bake de escenas arbitrarias y ejecución física autónoma']);
    if(r.checkpoint){rows.push(['Checkpoint de referencia',`${r.checkpoint.status==='passed'?'Aprobado':r.checkpoint.status==='failed'?'No aprobado':'Evidencia incompleta'} · ${r.checkpoint.simulationPolicy}`]);rows.push(['Continuidad estricta (diagnóstico)',r.checkpoint.strictSimulationContinuity]);}
    if(r.lowEndEvidence)rows.push(['Certificación física Low-End',r.lowEndEvidence.hardwareClass==='reference-hints'?'Pendiente · verificar equipo real y dos ejecuciones consecutivas':'No establecida · perfil presupuestario no emula hardware']);
    $('auditSummary').replaceChildren(...(r.mode==='cpu-only'?rows.slice(0,1):rows).map(([name,value])=>{const p=document.createElement('p');p.textContent=`${name}: ${value}`;return p;}));
    progress(r.deviceLifecycle?.passed===false?'Auditoría de recuperación GPU no aprobada. Descargá el informe JSON.':r.passed?(r.checkpoint&&r.checkpoint.status!=='passed'?'Pruebas funcionales aprobadas; checkpoint no aprobado. Descargá el informe JSON.':'Pruebas completadas. Descargá el informe JSON.'):'Pruebas no aprobadas o incompletas. Descargá el informe JSON.');
    console.info('Unified Update Report JSON',JSON.stringify(summarize(r)));
}
$('downloadAuditReport').onclick=()=>{
    if(!report)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=`xactora-unified-update-${report.version}${report.mode==='product-only'?'-product':''}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
async function runAll(){
    if(runningAudit||!engine||engine.disposed)return;
    runningAudit=true;report=null;$('downloadAuditReport').disabled=true;$('auditSummary').replaceChildren();
    const controls=['runAllAudits','runProductAudit','fps','scriptHz','pause','step','audit','camera','nativeTextureGLB'],previous=controls.map(id=>$(id).disabled);
    controls.forEach(id=>$(id).disabled=true);
    const wasRunning=engine.running,initialFPS=engine.clock.fps,r={version:'0.9.259',mode:'complete',scope:'lab fixtures including authored v2 scene, rigid and authored GLB visual projection and transferred skin poses/morph weights, processed input, rigid producer sampling, consumer skeletal/morph interpolation and engine-owned runtime session and audio state/ordered authored commands independent of graphics (no audible playback), rigid reparenting and opt-in rigid logical/resident visual topology with GPU queue retirement and rigid resident prefab instantiation, GUID catalog and mixed rigid/native GLB layout revisions and resident native GLB prefab lifecycle, authoritative inspection and paused rigid leaf editing, deferred prefab admission and cancellation/retry, real HTTP GLB spatial streaming, TTL reentry and cell GPU retirement, dynamic audio/light/camera components and same-viewport runtime comparison with instance processing counters, dynamic stack physics stress, GPU inventory and Worker scalability, exact LOD/shadow dispatch reuse and HDR parity, single publication of interpolated snapshots, mass CPU dynamics and packed pose oracle, repeated local GLB release, lossless snapshot delta, sustained stability, mass floor/ray diagnostics and independent per-pass GPU profile, exact frustum reuse and tone output parity, incremental grid, isolated integration subphase profiling and import long-task correlation, separate checkpoint evidence and isolated browser CPU A/B and concurrent Worker/render comparison against 0.9.184; fixed product Node suite; CPU synthetic and browser Worker; GPU submission cadence, not display FPS',passed:false};
    r.hostMemory={scope:'System-wide OS memory snapshots, outside timed windows; not browser/Worker/GPU attribution, not peak',samples:[]};
    const markHost=async phase=>{
        try{const sample=await projectRequest('auditHostMemory',{},AbortSignal.timeout(2000));if(![sample.totalBytes,sample.freeBytes,sample.usedBytes,sample.timestamp].every(Number.isSafeInteger)||sample.totalBytes<=0||sample.freeBytes<0||sample.freeBytes>sample.totalBytes||sample.usedBytes!==sample.totalBytes-sample.freeBytes)throw Error('Invalid host memory sample');r.hostMemory.samples.push({phase,status:'measured',...sample});}
        catch(error){r.hostMemory.samples.push({phase,status:'unavailable',error:String(error.message??error)});}
    };
    try{
        r.auditEnvironment=auditEnvironment(engine);await markHost('start');
        if(restricted&&!matchesReference(engine))throw Error('El perfil de auditoría de referencia no está aplicado');
        progress('1/5 · Scripts, animaciones, cámaras y estrés temporal…');await paint();
        try{r.cpu=auditUnifiedUpdate();}catch(error){r.cpu={passed:false,error:String(error.message??error)};}
        engine.setFPS(60);if(!engine.running)startReferenceLoop.call(engine);
        try{r.gpu=await compareGpuQueue(engine,{captureIntervals:true,onProgress:(limit,index)=>progress(`2/5 · Comparación GPU ${index}/4 (cola ${limit})…`)});}catch(error){r.gpu={status:'error',reason:String(error.message??error),results:[]};}
        if(r.gpu.status==='cancelled'||document.hidden){r.worker={passed:false,error:'Prueba interrumpida; mantené la pestaña visible y repetí.'};return;}
        progress('3/5 · Preparando Worker; esta pestaña se congelará 10 segundos…');await paint();
        try{
            worker=await SimulationWorker.open(new URL('./async-simulation-fixture.js',import.meta.url),{startPaused:true});
            if(document.hidden)throw Error('Pestaña oculta');
            progress('3/5 · Bloqueo gráfico de 10 segundos. Es intencional.');await paint();
            if(document.hidden)throw Error('Pestaña oculta');
            r.worker=await auditWorkerStress(worker);
            if(document.hidden){r.worker.passed=false;r.worker.error='Pestaña oculta durante la prueba';}
        }catch(error){r.worker={passed:false,error:String(error.message??error)};}
        worker?.dispose();worker=null;
        if(document.hidden){r.workerScene={passed:false,error:'Pestaña oculta'};return;}
        progress('4/5 · Paridad Worker y proyección gráfica…');await paint();
        let projection,originals,animatedModel,identityClone,skinCamera,gpuFixturesRestored=true;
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
            worker=await SimulationWorker.openScene(scene,{moduleURL:new URL('./worker-scene-fixture.js',import.meta.url),startPaused:true,simulation:projection.simulationOptions});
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
            progress('4/5 · Paridad de esqueleto GLB, animación y collider…');await paint();
            await renderer.device.queue.onSubmittedWorkDone();projection.dispose({gpuIdle:true});projection=null;
            progress('4/5 · Reparentado authored, audio y continuidad de matrices…');await paint();
            projection=createWorkerScenePresentation(renderer,makeWorkerReparentScene(),{assets,interpolatePhysics:true,remoteAudio:true});
            worker=await SimulationWorker.openScene(projection.simulationDocument,{moduleURL:new URL('./worker-scene-fixture.js',import.meta.url),startPaused:true,simulation:projection.simulationOptions});
            r.workerScene.reparent=await auditWorkerScene(worker,projection.simulationDocument,{presentation:projection,renderer,assets,reparent:true});
            const reparentState=await worker.snapshot(),reparentCamera=projection.apply(reparentState);
            await worker.close();worker=null;
            const reparentSerial=renderer.renderSerial;
            renderer.device.pushErrorScope('validation');let reparentValidation;
            try{renderer.render(reparentCamera);await renderer.device.queue.onSubmittedWorkDone();}
            finally{reparentValidation=await renderer.device.popErrorScope();}
            const reparentRegistered=[...renderer.batches.values()].reduce((n,b)=>n+b.items.length,0);
            if(reparentValidation||renderer.renderSerial!==reparentSerial+1||reparentRegistered!==4||renderer.meshes.size!==meshCount||renderer.materials.size!==materialCount)throw Error('Worker reparent render or ownership mismatch: '+(reparentValidation?.message??reparentRegistered));
            r.workerScene.reparent.presentation.render={passed:true,registeredInstances:reparentRegistered,drawCalls:renderer.stats.drawCalls,sharedAssets:true,validationError:null};
            await renderer.device.queue.onSubmittedWorkDone();projection.dispose({gpuIdle:true});projection=null;
            progress('4/5 · Input remoto e interpolación visual rígida…');await paint();
            const inputScene=makeWorkerInputScene();
            worker=await SimulationWorker.openScene(inputScene,{moduleURL:new URL('./worker-scene-fixture.js',import.meta.url),startPaused:true,simulation:{remoteInput:true,interpolatePhysics:true}});
            r.workerScene.controls=await auditWorkerInput(worker,inputScene);
            await worker.close();worker=null;
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/5 · Ejecución autónoma del motor, input y ciclo de vida…');await paint();
            renderer.device.pushErrorScope('validation');let runtimeValidation;
            try{r.workerScene.runtime=await auditWorkerSession(engine,makeWorkerSessionScene(),assets);await renderer.device.queue.onSubmittedWorkDone();}
            finally{runtimeValidation=await renderer.device.popErrorScope();}
            if(runtimeValidation)throw Error(runtimeValidation.message);
            r.workerScene.runtime.validationError=null;
            progress('4/5 · Edición autoritativa de Actantes en pausa…');await paint();
            const inspectionScene=makeWorkerSessionScene();inspectionScene.entities['worker-marker'].components.render={enabled:true,mesh:'box',material:'mat'};
            r.workerScene.inspectorEdit=await auditWorkerInspection(engine,inspectionScene,assets);
            progress('4/5 · Audio Worker sin admisión gráfica…');await paint();
            r.workerScene.audioRuntime=await auditWorkerSession(engine,makeWorkerAudioScene(),assets,null,{interpolatePhysics:true,remoteAudio:true});
            progress('4/5 · Órdenes authored de audio, pausa e invalidación…');await paint();
            r.workerScene.audioCommands=await auditWorkerAudioCommands(engine,makeWorkerAudioCommandScene(),assets,new URL('./worker-scene-fixture.js',import.meta.url));
            progress('4/5 · Altas, reemplazos y bajas de audio dinámico…');await paint();
            r.workerScene.dynamicAudio=await auditWorkerDynamicAudio(engine,makeWorkerDynamicAudioScene(),assets,new URL('./worker-scene-fixture.js',import.meta.url));
            progress('4/5 · Altas y bajas de luces y cámaras…');await paint();
            renderer.device.pushErrorScope('validation');let dynamicViewValidation;
            try{r.workerScene.dynamicView=await auditWorkerDynamicView(engine,makeWorkerDynamicViewScene(),assets,new URL('./worker-scene-fixture.js',import.meta.url));await renderer.device.queue.onSubmittedWorkDone();}
            finally{dynamicViewValidation=await renderer.device.popErrorScope();}
            if(dynamicViewValidation)throw Error(dynamicViewValidation.message);
            r.workerScene.dynamicView.validationError=null;
            progress('4/5 · Identidades dinámicas y retirada GPU segura…');await paint();
            renderer.device.pushErrorScope('validation');let topologyValidation;
            try{r.workerScene.topology=await auditWorkerTopology(engine,makeWorkerTopologyScene(),assets,new URL('./worker-scene-fixture.js',import.meta.url));await renderer.device.queue.onSubmittedWorkDone();}
            finally{topologyValidation=await renderer.device.popErrorScope();}
            if(topologyValidation)throw Error(topologyValidation.message);
            r.workerScene.topology.validationError=null;
            progress('4/5 · Altas visuales residentes y crecimiento seguro de lotes…');await paint();
            renderer.device.pushErrorScope('validation');let visualTopologyValidation;
            try{r.workerScene.visualTopology=await auditWorkerVisualTopology(engine,makeWorkerVisualTopologyScene(),assets,new URL('./worker-scene-fixture.js',import.meta.url));await renderer.device.queue.onSubmittedWorkDone();}
            finally{visualTopologyValidation=await renderer.device.popErrorScope();}
            if(visualTopologyValidation)throw Error(visualTopologyValidation.message);
            r.workerScene.visualTopology.validationError=null;
            progress('4/5 · Prefabs rígidos residentes e identidades nuevas…');await paint();
            renderer.device.pushErrorScope('validation');let prefabValidation;
            try{r.workerScene.prefabTopology=await auditWorkerPrefabTopology(engine,makeWorkerPrefabScene(),assets,new URL('./worker-scene-fixture.js',import.meta.url));await renderer.device.queue.onSubmittedWorkDone();}
            finally{prefabValidation=await renderer.device.popErrorScope();}
            if(prefabValidation)throw Error(prefabValidation.message);
            r.workerScene.prefabTopology.validationError=null;
            progress('4/5 · Catálogo de prefabs por GUID y recursos exclusivos…');await paint();
            renderer.device.pushErrorScope('validation');let catalogValidation;
            try{r.workerScene.prefabCatalog=await auditWorkerPrefabTopology(engine,makeWorkerPrefabScene(true),assets,new URL('./worker-scene-fixture.js',import.meta.url),{catalog:true});await renderer.device.queue.onSubmittedWorkDone();}
            finally{catalogValidation=await renderer.device.popErrorScope();}
            if(catalogValidation||renderer.materials.size!==materialCount)throw Error(catalogValidation?.message??'Prefab catalog material leak');
            r.workerScene.prefabCatalog.validationError=null;
            const url=new URL('./assets/animated-robot.glb',import.meta.url);
            const rig=await loadGLBAnimationClips(url,{strict:true});
            // Exercise the local retarget source without changing the remote runtime fixture.
            let localClipSource,httpClipSource;
            const rangeURL=new URL('?auditRanges=1',url);
            {
                const response=await fetch(url);if(!response.ok)throw Error('GLB clip fixture HTTP '+response.status);
                const source=await response.blob();let reads=0,readBytes=0,maxReadBytes=0;
                class ClipBlob extends Blob{
                    arrayBuffer(){throw Error('Unexpected whole clip source read');}
                    slice(...args){const part=super.slice(...args);reads++;readBytes+=part.size;maxReadBytes=Math.max(maxReadBytes,part.size);return part;}
                }
                const localClips=await loadGLBAnimationClips(new ClipBlob([source]),{strict:true});
                const definition=x=>getAnimationRigDefinition(x.skeleton,x.clips);
                assertExact(definition(rig),definition(localClips),'Local clip extraction');
                assertExact(rig.compatibility,localClips.compatibility,'Local clip compatibility');
                assertExact(rig.skinIndex,localClips.skinIndex,'Local clip skin');
                if(!reads||maxReadBytes>=source.size)throw Error('Local clip range admission');
                localClipSource={passed:true,bytes:source.size,clips:localClips.clips.length,exactDefinition:true,reads,readBytes,maxReadBytes};
                const remoteClips=await loadGLBAnimationClips(rangeURL,{strict:true});
                assertExact(definition(rig),definition(remoteClips),'HTTP clip extraction');
                assertExact(rig.compatibility,remoteClips.compatibility,'HTTP clip compatibility');
                assertExact(rig.skinIndex,remoteClips.skinIndex,'HTTP clip skin');
                httpClipSource={passed:true,bytes:source.size,clips:remoteClips.clips.length,exactDefinition:true};
            }
            const skin=renderer.skinning,assetCount=skin.assets.size,skinCount=skin.meshes.size;
            animatedModel=await engine.loadGLB(rangeURL,{autoLOD:false});
            const httpImport=animatedModel.importPerformance;
            if(httpImport.input.mode!=='http-ranges'||httpImport.input.sourceReleasedBytes!==0||httpImport.geometryPreparation.copiedBytes!==0||httpImport.geometryPreparation.rangeReadBytes!==httpImport.geometryPreparation.sourceBytes||!httpImport.assetRangeInput?.requests||httpImport.input.peakInputReserved>=httpImport.input.bytes)throw Error('HTTP GLB range ownership mismatch');
            httpClipSource.modelImport={input:httpImport.input,rangeReads:httpImport.assetRangeInput,geometry:httpImport.geometryPreparation};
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
            r.workerScene.animationAssets.localClipSource=localClipSource;r.workerScene.animationAssets.httpClipSource=httpClipSource;
            r.workerScene.animationAssets.identity=await auditWorkerGLBIdentities(worker,models,rig);
            identityClone.destroy();identityClone=null;
            await worker.close();worker=null;
            const authoredScene=makeWorkerAuthoredGLBScene(),referenceFrames=[];
            animatedModel.root.setEnabled(false);
            worker=await SimulationWorker.openScene(authoredScene,{startPaused:true,simulation:{models:[['robot',getGLBSimulationDefinition(animatedModel)]]}});
            r.workerScene.animationAssets.authored=await auditWorkerAuthoredGLB(worker,renderer,animatedModel,authoredScene,referenceFrames);
            await worker.close();worker=null;
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/5 · Presentación GLB authored y deformación remota…');await paint();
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
            await worker.close();worker=null;await renderer.device.queue.onSubmittedWorkDone();projection.dispose({gpuIdle:true});projection=null;
            animatedModel.destroy();animatedModel=null;
            if(document.hidden)throw Error('Pestaña oculta durante la prueba');
            progress('4/5 · Morph Targets authored y deformación remota…');await paint();
            // Exercise the seekable animated import in the existing GPU oracle.
            // The scalability fixture below still tests the URL import path.
            const morphResponse=await fetch(new URL('./assets/morph-robot.glb',import.meta.url));
            if(!morphResponse.ok){morphResponse.body?.cancel().catch(()=>{});throw Error(`Morph fixture HTTP ${morphResponse.status}`);}
            const morphPolicy=renderer.resourcePolicy,sourceBefore=morphPolicy.pendingImportBytes,decodedBefore=morphPolicy.pendingDecodedBytes;
            animatedModel=await engine.loadGLB(await morphResponse.blob(),{autoLOD:false});
            const morphImport=animatedModel.importPerformance,rangeInput=morphImport.input,rangeGeometry=morphImport.geometryPreparation;
            if(rangeInput.mode!=='blob-ranges'||rangeInput.sourceReleasedBytes!==0||rangeGeometry.copiedBytes!==0||rangeGeometry.rangeReadBytes!==rangeGeometry.sourceBytes||!(morphImport.stages.rigAccessor?.calls>0)||morphPolicy.pendingImportBytes!==sourceBefore||morphPolicy.pendingDecodedBytes!==decodedBefore)throw Error('Animated GLB range ownership mismatch');
            animatedModel.root.setEnabled(false);
            const morphScene=makeWorkerMorphScene(),morphFrames=[];
            worker=await SimulationWorker.openScene(morphScene,{startPaused:true,simulation:{models:[['robot',getGLBSimulationDefinition(animatedModel,{morph:true})]]}});
            r.workerScene.morph=await auditWorkerAuthoredGLB(worker,renderer,animatedModel,morphScene,morphFrames);
            r.workerScene.morph.localRangeImport={input:rangeInput,geometryPreparation:rangeGeometry,rigAccessorCalls:morphImport.stages.rigAccessor.calls,pendingSourceBytes:morphPolicy.pendingImportBytes-sourceBefore,pendingDecodedBytes:morphPolicy.pendingDecodedBytes-decodedBefore};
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
            await worker.close();worker=null;await renderer.device.queue.onSubmittedWorkDone();projection.dispose({gpuIdle:true});projection=null;
            progress('4/5 · Interpolación de poses y morph en consumidor…');await paint();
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
            await worker.close();worker=null;await renderer.device.queue.onSubmittedWorkDone();projection.dispose({gpuIdle:true});projection=null;
            skinCamera.destroy();skinCamera=null;
            progress('4/5 · Personajes en movimiento, interpolación conjunta y sesión autónoma…');await paint();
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
            progress('4/5 · Prefabs y personajes GLB en la misma sesión…');await paint();
            let mixedValidation,mixedVertexError=0,mixedVertexSamples=0;
            renderer.device.pushErrorScope('validation');
            try{
                r.workerScene.mixedTopology=await auditWorkerPrefabTopology(engine,makeWorkerMixedPrefabScene(),animatedAssets,new URL('./worker-scene-fixture.js',import.meta.url),{catalog:true,nativeFrames:morphFrames,onNativeSample:async(camera,i)=>{
                    if(i%2===0)return;
                    renderer.render(camera);
                    for(const {mesh} of renderer.world.query('render')){
                        const source=getGLBSourceIdentity(mesh.skinActor);
                        if(!source||!morphScene.entities[source.rootGuid])continue;
                        const clip=morphScene.entities[source.rootGuid].model.clip;
                        mixedVertexError=Math.max(mixedVertexError,maxVertexError(await skin.readMesh(mesh),expectedMorphRobot(i/60,mesh.morphState.output,clip===1)));
                        mixedVertexSamples++;
                    }
                }});
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{mixedValidation=await renderer.device.popErrorScope();}
            if(mixedValidation||mixedVertexError>1e-5||mixedVertexSamples!==6)throw Error('Mixed topology deformation: '+(mixedValidation?.message??mixedVertexError));
            r.workerScene.mixedTopology.render={passed:true,samples:mixedVertexSamples,maxVertexError:mixedVertexError,validationError:null};
            r.workerScene.mixedTopology.validationError=null;
            progress('Retirada de modelos GLB completos…');await paint();
            renderer.device.pushErrorScope('validation');
            let retirementValidation;
            try{
                r.workerScene.nativeRetirement=await auditWorkerNativeRetirement(engine,makeWorkerNativeRetirementScene(),animatedAssets,new URL('./worker-scene-fixture.js',import.meta.url),morphFrames);
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{retirementValidation=await renderer.device.popErrorScope();}
            if(retirementValidation)throw Error('Native retirement validation: '+retirementValidation.message);
            r.workerScene.nativeRetirement.validationError=null;
            progress('Instanciación y retirada de prefabs GLB residentes…');await paint();
            renderer.device.pushErrorScope('validation');
            let nativeSpawnValidation;
            try{
                r.workerScene.nativeSpawn=await auditWorkerNativeSpawn(engine,makeWorkerNativeSpawnScene(),animatedAssets,new URL('./worker-scene-fixture.js',import.meta.url),makeWorkerNativePrefabCatalog());
                r.workerScene.deferredPrefabs=await auditWorkerNativeSpawn(engine,makeWorkerNativeSpawnScene(),animatedAssets,new URL('./worker-scene-fixture.js',import.meta.url),makeWorkerNativePrefabCatalog(),{deferred:true});
                await renderer.device.queue.onSubmittedWorkDone();
            }finally{nativeSpawnValidation=await renderer.device.popErrorScope();}
            if(nativeSpawnValidation)throw Error('Native spawn validation: '+nativeSpawnValidation.message);
            r.workerScene.nativeSpawn.validationError=null;r.workerScene.deferredPrefabs.validationError=null;
            // The same mixed workload runs consecutively on the production loops.
            const comparison=makeWorkerComparisonScene();
            renderer.device.pushErrorScope('validation');let comparisonValidation;
            try{r.workerScene.runtimeComparison=await auditRuntimeComparison(engine,comparison,animatedAssets,new URL('./worker-scene-fixture.js',import.meta.url),{interpolatePoses:true,onProgress:(mode,i)=>progress(`Referencia CPU de laboratorio / Worker ${i}/4 · ${mode}…`)});await renderer.device.queue.onSubmittedWorkDone();}
            finally{comparisonValidation=await renderer.device.popErrorScope();}
            if(comparisonValidation)throw Error('Runtime comparison validation: '+comparisonValidation.message);
            if(!r.workerScene.runtimeComparison.results.every(sample=>sample.instanceProcessing?.samples===sample.frames))throw Error('Runtime comparison instance counters incomplete');
            r.workerScene.runtimeComparison.validationError=null;

            animatedModel.destroy();animatedModel=null;
            if(skin.assets.size!==assetCount||skin.meshes.size!==skinCount)throw Error('Remote skin resources not released');
            r.workerScene.animationAssets.skinning={passed:true,samples:skinSamples,maxError:maxSkinError,unchangedDispatches,localAnimator:false,released:true,validationError:null};
            progress('Streaming espacial GLB · cancelación, caché TTL y retirada GPU…');await paint();
            renderer.device.pushErrorScope('validation');let streamingValidation;
            try{r.workerScene.spatialStreaming=await auditWorkerStreaming(engine,makeWorkerStreamingScene(),new URL('./worker-scene-fixture.js',import.meta.url),new URL('./assets/static-world.glb',import.meta.url));}
            finally{streamingValidation=await renderer.device.popErrorScope();}
            if(streamingValidation)throw Error('Spatial streaming validation: '+streamingValidation.message);
            r.workerScene.spatialStreaming.validationError=null;
            if(document.hidden){r.workerScene.passed=false;r.workerScene.error='Pestaña oculta durante la prueba';}
        }catch(error){r.workerScene={...r.workerScene,passed:false,error:String(error.message??error),stack:error.stack??null};}
        finally{
            worker?.dispose();worker=null;
            try{if(!engine.deviceLoss&&!engine.disposed)await renderer.device.queue.onSubmittedWorkDone();projection?.dispose({gpuIdle:true,terminal:!!(engine.deviceLoss||engine.disposed)});identityClone?.destroy();animatedModel?.destroy();skinCamera?.destroy();}
            catch(error){gpuFixturesRestored=false;r.workerScene={...r.workerScene,passed:false,cleanupError:String(error.message??error),cleanupStack:error.stack??null};}
            finally{try{for(const [a,enabled] of originals??[])if(!a.destroyed)a.setEnabled(enabled);if(originals&&!engine.disposed&&!engine.deviceLoss)renderer.rebuild();}catch(error){gpuFixturesRestored=false;r.workerScene={...r.workerScene,passed:false,restoreError:String(error.message??error),restoreStack:error.stack??null};}}
        }
        // Independent simulation transport, scaling, soak and rendering must
        // still run after a failed authored-scene subtest. Restore fixtures
        // before switching groups. Only cancellation or an unusable device
        // can prevent GPU measurements; a numerical/continuity FAIL cannot.
        const healthy=()=>gpuFixturesRestored&&!document.hidden&&!engine.disposed&&!engine.deviceLoss;
        const sceneReport=r.workerScene??(r.workerScene={passed:false,error:'Worker scene evidence missing'});
        const markFailure=(key,result)=>{if(result.passed===false){sceneReport.passed=false;sceneReport.error??=key+': '+(result.error??'failed');}};
        if(!document.hidden){
            progress('Snapshots delta · paridad bit a bit con dos Workers…');await paint();
            markFailure('snapshotTransport',await recordAudit(sceneReport,'snapshotTransport',()=>auditSnapshotTransport(new URL('./worker-scene-fixture.js',import.meta.url))));
        }
        if(healthy()){
            const saved=[...engine.world.root.children].map(a=>[a,a.enabled]);
            let model=null;
            const validated=async(key,run)=>{
                renderer.device.pushErrorScope('validation');let result,validation;
                try{result=await run();await renderer.device.queue.onSubmittedWorkDone();}
                finally{validation=await renderer.device.popErrorScope();}
                if(validation)return {...result,passed:false,validationError:validation.message,error:key+' validation: '+validation.message};
                return {...result,validationError:null};
            };
            try{
                engine.stop();await renderer.device.queue.onSubmittedWorkDone();
                const render=engine.world.query('render').next().value;
                const assets=new Map([['box',render.mesh],['mat',render.material]]);
                for(const [a] of saved)a.setEnabled(false);
                const moduleURL=new URL('./worker-scene-fixture.js',import.meta.url);
                progress('Escalabilidad Worker · preparando fixture GLB…');await paint();
                const scaleTrace=memoryTrace(engine,'worker-scale');
                try{
                    markFailure('scalability',await recordAudit(sceneReport,'scalability',()=>validated('Scalability',async()=>{
                        model=await engine.loadGLB(new URL('./assets/morph-robot.glb',import.meta.url),{autoLOD:false});model.root.setEnabled(false);
                        return auditWorkerScalability(engine,new Map([...assets,['robot',model]]),moduleURL,{onProgress:(variant,count,i)=>{scaleTrace.mark(`${count}-${variant}`);progress(`Escalabilidad ${i}/9 · ${count} · ${variant}…`);}});
                    })));
                }finally{try{r.runtimeMemory=scaleTrace.finish();}catch(error){sceneReport.passed=false;r.runtimeMemory={passed:false,error:String(error.message??error),stack:error.stack??null};}}
                if(healthy()){
                    const bestEffort=await recordAudit(sceneReport,'bestEffort',()=>validated('Best Effort',()=>auditBestEffortRuntime(engine,assets,moduleURL,{onProgress:variant=>progress(`Avance libre · 5000 · ${variant}…`)})));
                    if(bestEffort.validationError||bestEffort.error){bestEffort.status='error';markFailure('bestEffort',bestEffort);}
                }else sceneReport.bestEffort={passed:false,status:'incomplete',reason:'Device or viewport unavailable'};
                if(healthy()&&model&&sceneReport.scalability?.layout){
                    progress('Estabilidad sostenida · 3 ventanas de 100 s…');await paint();
                    markFailure('soak',await recordAudit(sceneReport,'soak',()=>validated('Soak',()=>auditWorkerSoak(engine,new Map([...assets,['robot',model]]),moduleURL,sceneReport.scalability.layout,{onProgress:(variant,ms,total)=>progress(`Estabilidad · ${variant} · ${Math.floor(ms/1000)}/${total/1000} s…`)}))));
                }else{sceneReport.soak={status:'incomplete',reason:'Fixture GLB, layout or device unavailable'};sceneReport.passed=false;}
                if(healthy()){
                    progress('Comparación concurrente A/B · mismo renderer y escena…');await paint();
                    markFailure('concurrentPhysicsAB',await recordAudit(sceneReport,'concurrentPhysicsAB',()=>validated('Concurrent A/B',()=>auditConcurrentPhysicsAB(engine,assets,undefined,{onProgress:(count,version,order)=>progress(`Comparación concurrente · ${count} · ${version} · orden ${order}/2`)}))));
                }
            }catch(error){sceneReport.passed=false;sceneReport.independentError=String(error.message??error);sceneReport.independentStack=error.stack??null;}
            finally{
                try{model?.destroy();if(healthy())await renderer.resources.waitForRetirements();}
                catch(error){gpuFixturesRestored=false;sceneReport.passed=false;sceneReport.releaseError=String(error.message??error);}
                finally{try{for(const [a,enabled] of saved)if(!a.destroyed)a.setEnabled(enabled);if(healthy())renderer.rebuild();}catch(error){gpuFixturesRestored=false;sceneReport.passed=false;sceneReport.restoreError=String(error.message??error);sceneReport.restoreStack=error.stack??null;}}
            }
        }
        if(healthy()){
            engine.stop();
            for(const [key,label,run] of [
                ['renderWork','LOD y sombras · paridad HDR y comparación A/B',()=>auditRenderWork(engine,engine.camera)],
                ['nativeVertexPacking','Vértices compactos',()=>auditVertexPacking(engine)],
                ['nativeTextures','Texturas nativas · mipmaps WGSL',()=>auditNativeTextures(engine)],
                ['localTextureGLB','GLB local · importación BC7 y recargas',()=>auditNativeTextureGLB(engine,$('nativeTextureGLB').files[0])]
            ]){
                if(!healthy())break;
                progress(label+'…');await paint();
                await recordAudit(r,key,async()=>{await renderer.device.queue.onSubmittedWorkDone();return run();});
            }
        }
        await markHost('after-native-and-import');
        if(healthy()&&r.localTextureGLB?.released===true){
            engine.stop();worker?.dispose();worker=null;
            await recordAudit(r,'memoryRelease',()=>observeMemoryRelease(engine,{onProgress:ms=>progress(`Memoria tras liberación · muestra ${ms/1000} s`),check:()=>{if(!healthy())throw Error('Memory observation interrupted');}}));
        }else r.memoryRelease={status:'not-measured',reason:'Local GLB release or healthy GPU unavailable'};
        // Run last: do not contaminate GPU, soak or import-memory samples with reference fixtures.
        if(!document.hidden){
            worker?.dispose();worker=null;engine.stop();
            progress('5/5 · Comparación física A/B · iniciando Worker aislado…');await paint();
            await recordAudit(r,'physicsAB',()=>auditPhysicsAB(message=>progress('5/5 · Comparación física A/B · '+message)));
            // Feasibility only, outside all checkpoint timing windows. Keep the
            // existing reference and gates; publish the additional evidence.
            const islandAbort=new AbortController(),interrupt=()=>{if(document.hidden)islandAbort.abort();},leave=()=>islandAbort.abort();
            document.addEventListener('visibilitychange',interrupt);window.addEventListener('pagehide',leave,{once:true});
            try{
                interrupt();const policy=renderer.resourcePolicy;
                await recordAudit(r,'physicsIslands',()=>auditPhysicsIslands({cores:navigator.hardwareConcurrency,memoryHint:navigator.deviceMemory,resourceWorkers:renderer.assetJobs?.active??0,availableBytes:Math.min(4*1048576,policy.streamingSourceBudget(policy.pendingImportBytes)),signal:islandAbort.signal,onProgress:order=>progress('Física por islas · '+order)}));
                await recordAudit(r,'adaptivePhysics',()=>auditAdaptivePhysics({cores:navigator.hardwareConcurrency,memoryHint:navigator.deviceMemory,resourceWorkers:(renderer.assetJobs?.active??0)+(renderer.lodJobs?.active??0),availableBytes:Math.min(4*1048576,policy.streamingSourceBudget(policy.pendingImportBytes)),signal:islandAbort.signal,onProgress:message=>progress('Física adaptativa · '+message)}));
            }finally{document.removeEventListener('visibilitychange',interrupt);window.removeEventListener('pagehide',leave);}
        }
        progress('Producto · proyectos, scripts, exportación, API y autoría…');await paint();
        engine.stop();
        await runProduct(r);
        if(!document.hidden){
            progress('WebGPU · pérdida y recreación de dispositivo aislado…');await paint();
            await recordAudit(r,'deviceLifecycle',()=>auditDeviceLifecycle(()=>xactoraengine.create(document.createElement('canvas'),{quality:'manual',memoryHint:4})));
        }
        if(!r.deviceLifecycle)r.deviceLifecycle={passed:false,status:'not-run',error:'Native device audit skipped (hidden tab)'};
        if(!document.hidden){progress('Runtime empaquetado · presentación real y cierre…');await paint();await recordAudit(r,'packagedRuntime',auditPackagedRuntime);}
        if(!r.packagedRuntime)r.packagedRuntime={passed:false,status:'not-run',error:'Native runtime audit skipped (hidden tab)'};
        await markHost('end');
        if(restricted){r.auditEnvironment.referencePassed=matchesReference(engine);if(!r.auditEnvironment.referencePassed)throw Error('El perfil de referencia cambió durante la auditoría');}

    }catch(error){r.error=String(error.message??error);r.stack=error.stack??null;
        if(!r.product&&!document.hidden){try{engine.stop();}catch{}await runProduct(r);}
    }
    finally{
        worker?.dispose();worker=null;
        try{if(engine.disposed||engine.deviceLoss)throw Error('Main audit device unavailable at restoration');engine.setFPS(initialFPS);if(!wasRunning)engine.stop();else if(!engine.running)startReferenceLoop.call(engine);}
        catch(error){r.restoreError=String(error.message??error);r.restoreStack=error.stack??null;}
        finally{
            controls.forEach((id,i)=>$(id).disabled=previous[i]);runningAudit=false;r.passed=completeAuditPassed(r);r.checkpoint=assessCheckpoint(r);r.lowEndEvidence=assessLowEndEvidence(r);showReport(r);
        }
    }
}
async function runProduct(r){
    try{r.product=await projectRequest('productAudit');}catch(error){r.product={passed:false,error:String(error.message??error)};}
    r.productCertification={status:'pending',scope:'Node regression evidence including static GLB/WGLM persistence and export; arbitrary authored-scene baking, real editor interaction and standalone physical WebGPU not certified'};
}
$('runProductAudit').onclick=async()=>{
    if(runningAudit)return;
    runningAudit=true;report=null;$('downloadAuditReport').disabled=true;$('auditSummary').replaceChildren();
    const controls=['runAllAudits','runProductAudit','fps','scriptHz','pause','step','audit','camera','nativeTextureGLB'],previous=controls.map(id=>$(id).disabled);
    controls.forEach(id=>$(id).disabled=true);
    const wasRunning=engine?.running,r={version:'0.9.259',mode:'product-only',passed:false};
    try{
        if(wasRunning)engine.stop();
        progress('Producto · ejecutando pruebas de proyectos, scripts, exportación y API…');
        await runProduct(r);r.passed=r.product.passed===true;
    }finally{
        try{if(wasRunning&&!engine.disposed)startReferenceLoop.call(engine);}catch(error){r.passed=false;r.error='Reference loop restore: '+String(error.message??error);}finally{
            controls.forEach((id,i)=>$(id).disabled=previous[i]);runningAudit=false;showReport(r);
        }
    }
};
$('runAllAudits').onclick=runAll;
$('audit').onclick=()=>{
    const r={version:'0.9.259',mode:'cpu-only',passed:false};
    try{r.cpu=auditUnifiedUpdate();r.passed=r.cpu.passed;}catch(error){r.error=String(error.message??error);}
    showReport(r);
};
try{
    engine=await xactoraengine.create($('view'),{fps:60,fixedHz:60,runtimePolicy:'continuity',interpolatePhysics:true,bakingLights:'off',...(restricted?{memoryHint:referencePlan.memoryHint}:{})});
    if(restricted){engine.quality.configure({enabled:false});engine.renderer.setCanvasResolution(...referenceSize);engine.renderer.resize();}
    $('auditProfile').textContent=restricted?'Referencia 4 GB · 1368 × 610 · calidad fija · no emula hardware':'Nativo · política y resolución del equipo';
    prepareReferenceLoop(engine,{interpolatePhysics:true});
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
    Object.assign(engine.renderer.environment.ambient,{color:[1,1,1],intensity:.5});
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
    $('pause').onclick=()=>{if(engine.running){engine.stop();$('pause').textContent='Continuar';}else{startReferenceLoop.call(engine);$('pause').textContent='Pausa';}};
    $('step').onclick=()=>{engine.stop();startReferenceLoop.call(engine,{singleFrame:true});$('pause').textContent='Continuar';};
    $('camera').onclick=()=>{const mode=camera.getComponent('cameraController').mode;camera.updateComponent('cameraController',{mode:mode==='thirdPerson'?'lookAt':'thirdPerson',target:mode==='thirdPerson'?hand.guid:player.guid});};
    for(const id of ['pause','step','camera'])$(id).disabled=false;
    window.addEventListener('pagehide',()=>{worker?.dispose();void engine.dispose();},{once:true});startReferenceLoop.call(engine);$('runAllAudits').disabled=false;status.textContent='WebGPU · física 60 Hz · midiendo cadencias…';
}catch(e){if(engine)await engine.dispose();fail(e);}finally{$('runProductAudit').disabled=false;}
