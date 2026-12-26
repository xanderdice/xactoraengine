import {resolveGeometryLODProfile} from './renderer/lod-quality.js';
export {sceneSettings,sceneSettingsSchema,applySceneSettings} from './core/scene-settings.js';
export {resolveGeometryLODProfile} from './renderer/lod-quality.js';
export {inspectRenderPolicy, renderMobility, lightBakeMode} from './renderer/mobility.js';
import {StaticAssetStreaming} from './streaming/static-assets.js';
export {StaticAssetStreaming} from './streaming/static-assets.js';
import {VisualStreaming} from './streaming/visual.js';
export {VisualStreaming} from './streaming/visual.js';
export {loadGLBAnimationClips} from './assets/glb-data.js';
export {retargetAnimationClip} from './animation/retarget.js';
export {createBlendTree2D} from './animation/blend-space.js';
export {createBlendTree,BlendTreeController} from './animation/blend-tree.js';
export { createAnimationGraph, AnimationController } from './animation/state-machine.js';
export { MorphState, createMorphTrack } from './animation/morph.js';
export { packMorph } from './renderer/morph.js';
export { AnimationSystem, animationPresets } from './animation/animator.js';
export { createSkeleton, createAnimationClip, samplePose, getSkeletonDefinition, getAnimationTracks } from './animation/pose.js';
export { diffuseSH,bakeCube,cubeSampler } from './renderer/environment.js';
export { fogPreset } from './renderer/fog.js';
import {loadSplat} from './assets/splat-loader.js';
import { loadGLB } from './assets/glb.js';
import { World } from './core/world.js';
export { SceneManager } from './core/scene-manager.js';
export { Actant } from './core/world.js';
export { CollisionFlags } from './physics/character.js';
export { Script } from './core/scripts.js';
export { SimulationWorker } from './core/simulation-worker.js';
import {WorkerSceneSession} from './core/worker-scene-session.js';
import {applyValidatedSceneSettings,sceneSettings,validateSceneSettingsAssets} from './core/scene-settings.js';
import { clockConfiguration, DEFAULT_PRESENTATION_FPS, validPresentationFPS, validTimeScale } from './core/clock.js';
import {isConstrainedHardware} from './gpu/resource-policy.js';
import { Input } from './core/input.js';
export { Input } from './core/input.js';
export { Gizmos } from './renderer/gizmos.js';
export { serializeScene, instantiateScene, createWorkerScenePresentation, sceneNodeDocument, sceneComponentSchemas, sceneComponentOptions, sceneComponentDefaultValue, createSceneComponent, normalizeSceneComponentDefaults, sceneLimits, validateSceneComponent,validateSceneComponents,captureSceneComponent, sceneModelRoot, sceneActantCount, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from './core/scene.js';
import { inspectBakeLights, captureBakeDependencies, validateBakeDependencies } from './renderer/mobility.js';
import { inspectBakeCoverage } from './renderer/material-policy.js';
import { FrameDiagnostics } from './core/frame-diagnostics.js';
const BAKE_METHODS=Object.freeze(['normal','raytracing','pathtracing']);
const BAKE_QUALITIES=Object.freeze(['preview','balanced','high','production']);
import { openGPU } from './gpu/resources.js';
import { AdaptiveQuality } from './renderer/adaptive-quality.js';
import { Renderer } from './renderer/renderer.js';
import { Physics,physicsGridRangeBytes } from './physics/physics.js';
import { AudioSystem } from './audio/audio.js';
export { boxGeometry, sphereGeometry, capsuleGeometry } from './renderer/geometry.js';
export { vec3 } from './core/math.js';
export class xactoraengine {
    static async create(canvas, options = {}) {
        return new xactoraengine().init(canvas, options);
    }
    constructor(canvas, gpu, options = {}) {
        this.disposed = false;
        
        // Preserve direct construction with an externally supplied GPU device.
        if (gpu !== undefined) this._configure(canvas, gpu, options);
        else if (canvas !== undefined) throw Error('Use init(canvas, options) or create(canvas, options)');
    }
    async init(canvas, options = {}) {
        if (this.disposed) throw Error('Engine disposed');
        if (this.device || this._initializing) throw Error('Engine already initialized or initializing');
        this._initializing = true;
        let gpu, configured = false;
        try {
            gpu = await openGPU();
            this._configure(canvas, gpu, options);
            configured = true;
            await this.renderer.init();
            if (this.deviceLoss) throw this.deviceLoss;
            this.setQuality(options.quality ?? 'auto');
            return this;
        } catch (error) {
            this._initializing = false;
            // Preserve the initialization error even if cleanup fails.
            try {
                if (configured) await this.dispose();
                else {
                    this.disposed = true;
                    gpu?.device.destroy();
                    this._disposePromise = Promise.resolve();
                }
            } catch (cleanupError) { console.warn('Engine initialization cleanup:', cleanupError); }
            throw error;
        } finally {
            this._initializing = false;
        }
    }
    _configure(canvas, { adapter, device }, options) {
        this.bakeMethod=options.bakeMethod??'normal';
        this.bakeQuality=options.bakeQuality??'balanced';
        if(!['autobake','off'].includes(options.bakingLights??'autobake'))throw Error('bakingLights must be autobake or off');
        if(options.floatingOrigin!==undefined&&typeof options.floatingOrigin!=='boolean')throw Error('Invalid floatingOrigin option');
        this.floatingOriginOverride=options.floatingOrigin;
        this.frameDiagnostics=options.frameDiagnostics===true?new FrameDiagnostics():null;
        const config=clockConfiguration({runtimePolicy:'best-effort',...options});
        this.world = new World();
        this.root = this.world.root;
        this.scriptHz=options.scriptHz;
        this.presentationFPS=config.fps;
        const {fps,...simulationConfig}=config;
        this.simulationConfig=Object.freeze(simulationConfig);
        this.adapter = adapter;
        this.device = device;
        this.renderer = new Renderer(device, canvas, this.world, options.stableVisibility, options.memoryHint);
        this.renderer.bakingLights=options.bakingLights??'autobake';
        this.quality = new AdaptiveQuality(this.renderer);
        // Presentation-only collision queries (weather); never steps physics here.
        this.presentationPhysics = new Physics(this.world);
        this.renderer.particles.physics=this.presentationPhysics;
        this.visualStreaming = new VisualStreaming(this.renderer,this.world);
        this.staticStreaming = new StaticAssetStreaming(this.renderer,this.world,this.visualStreaming);
        this.visualStreaming.staticAssets=this.staticStreaming;
        this.audio = new AudioSystem(this.world,this.renderer.resourcePolicy);
        this.onError = console.error;
        this.frameSystems = new Set();
        this.unscaledSystems = new Set();
        this.frameCount = 0;
        this._gpuInFlight=0;this._gpuSkipped=0;this._gpuPeak=0;
        this._gpuSubmitted=0;this._gpuCompleted=0;this._gpuFenceTotalMs=0;this._gpuFenceMaxMs=0;this._cpuRecoverySkips=0;
        this.setFrameQueueLimit(options.frameQueueLimit??4);
        this.frameTimeMs=null; this.cpuGameMs=null;
        this._activeGLBImports=new Set();this.lastGLBImport=null;
        this.deviceLoss=null;
        this._gpuError=event=>{
            if(this.disposed||this.deviceLoss)return;
            this.stop();
            this.onError(event.error);
        };
        device.addEventListener('uncapturederror',this._gpuError);
        device.lost.then(info => {
            if(this.disposed)return;
            const loss=this.deviceLoss=Error(`GPU lost: ${info.message||info.reason}`);
            // Stop producers even if one cleanup fails. Keep the authored World
            // and asset recipes available for the editor's save/reload recovery.
            const cleanupErrors=[];
            const clean=fn=>{try{fn();}catch(error){cleanupErrors.push(error);}};
            for(const work of this._activeGLBImports)clean(()=>work.abort(loss));
            clean(()=>this.renderer.splats?.abortImports?.(loss));
            clean(()=>this.stop());
            clean(()=>this._input?.dispose());
            clean(()=>this.renderer.lodJobs?.close(loss,true));
            clean(()=>this.renderer.assetJobs?.close());
            clean(()=>this.staticStreaming.jobs?.close());
            for(const key of this.visualStreaming.pending.keys())clean(()=>this.visualStreaming.cancel(key));
            clean(()=>this.visualStreaming.jobs?.close());
            if(cleanupErrors.length)loss.cleanupErrors=cleanupErrors;
            this.onError(loss);
        });
    }
    get input() {
        if (this.disposed) throw Error('Engine disposed');
        if (this._initializing || !this.renderer) throw Error('Engine not initialized');
        if (this.deviceLoss) throw this.deviceLoss;
        return this._input ??= new Input(this.renderer.canvas);
    }
    get bakeMethod(){return this._bakeMethod??'normal';}
    set bakeMethod(value){if(!BAKE_METHODS.includes(value))throw Error('Invalid bakeMethod');this._bakeMethod=value;}
    get bakeQuality(){return this._bakeQuality??'balanced';}
    set bakeQuality(value){if(!BAKE_QUALITIES.includes(value))throw Error('Invalid bakeQuality');this._bakeQuality=value;}
    setDirectBake(config){return this.renderer.setDirectBake(config);}
    setEnvironmentProbes(probes,options){return this.renderer.environment.setProbes(probes,options);}
    inspectEnvironmentProbes(){return this.renderer.environment.inspectProbes();}
    inspectBakingLights(){return inspectBakeLights(this.world,this.bakingLights);}
    inspectBakeCoverage(options){return inspectBakeCoverage(this.renderer,options);}
    captureBakeDependencies(options){return captureBakeDependencies(this.renderer,options);}
    validateBakeDependencies(snapshot){return validateBakeDependencies(this.renderer,snapshot);}
    get bakingLights(){return this.renderer.bakingLights;}
    set bakingLights(mode){this.renderer.bakingLights=mode;}
    // Internal asset template creation only. Public scene mutations use Worker commands.
    createActant(name) {
        return this.world.createActant(name);
    }
    get origin(){return this.world.origin;}
    get floatingOrigin(){return this.floatingOriginOverride??this.worldSettings?.floatingOrigin??false;}
    toLocal(p){return this.world.toLocal(p);}
    toGlobal(p){return this.world.toGlobal(p);}
    get camera(){return this._workerScene?.camera??null;}
    get running(){return this._workerScene?.running===true;}
    get sceneGeneration(){return this._sceneGeneration??0;}
    // Presentation-only edits use the assets already owned by this scene.
    applySceneGraphics(before,after){
        const session=this._workerScene;
        if(!session||session.closed||session.closing||session.systems?.scripts!==false||session.systems?.physics!==false)
            throw Error('Configuración gráfica requiere una sesión de autoría disponible');
        const previous=sceneSettings(before),next=sceneSettings(after),assets=session.settingsAssets;
        if(JSON.stringify(previous.physics)!==JSON.stringify(next.physics))throw Error('Physics requires scene reload');
        validateSceneSettingsAssets(next,assets);
        try{applyValidatedSceneSettings(this,next,assets);}
        catch(error){
            try{applyValidatedSceneSettings(this,previous,assets);}
            catch(recovery){throw new AggregateError([error,recovery],'No se pudo restaurar la configuración gráfica');}
            throw error;
        }
    }
    get weather(){return this.renderer.environment.weather;}
    get wind(){return this.renderer.environment.wind;}
    // Assets are inactive recipes; only the Worker can admit an authored scene.
    loadGLB(input,options={}) {return loadGLB(this,input,{...options,activate:false});}
    loadSplat(input,options={}) {return loadSplat(this,input,options);}
    loadSOG(input,options={}) {return this.loadSplat(input,{...options,format:'sog'});}
    // One public profile; existing subsystem controls remain optional advanced overrides.
    setQuality(profile='auto') {
        const r=this.renderer, policy=r.resourcePolicy, plan=policy.configure(profile);
        // AVI quality follows the project preset, independently of scene geometry LOD.
        r.volumeQualityProfile=plan.lodProfile;
        this.quality.configure({enabled:profile==='auto',targetFPS:plan.targetFPS,bestEffort:(this.simulationConfig.runtimePolicy==='best-effort'),lightStart:(this.simulationConfig.runtimePolicy==='best-effort')&&isConstrainedHardware(plan.memoryHint,globalThis.navigator?.hardwareConcurrency,'both')&&(this.presentationFPS===0||this.presentationFPS===DEFAULT_PRESENTATION_FPS)});
        if(profile!=='manual'){
            const sceneLOD=r.sceneGeometryLOD;
            if(!sceneLOD){r.lod.configure({mode:'auto',profile:plan.lodProfile});}
            else{
                r.lod.enabled=sceneLOD.mode!=='off';
                r.lod.configure({mode:sceneLOD.profile==='manual'?'manual-pixels':'auto',profile:resolveGeometryLODProfile(sceneLOD,plan),errorPixels:sceneLOD.errorPixels,impostor:sceneLOD.impostorPixels});
            }
            try{r.textureManager.setBudget(plan.textureBudget);policy.textureWarning=null;}
            catch(error){policy.textureWarning=String(error.message??error);}
        }
        r.postprocessing?.refreshPresets();
        r.environment?.weather?.refreshQuality(policy);
        r.environment?.refreshLightingQuality();
        r.shadows?.refreshQuality?.();
        return policy.report();
    }
    setFPS(fps) {
        if(!validPresentationFPS(fps))throw Error('Invalid FPS');this.presentationFPS=fps;
    }
    get time() { return this._workerScene?.timing??null; }
    setTimeScale(scale) {
        if(this._workerScene||this._workerSceneOpening)throw Error('Set time scale before opening a worker scene');
        if(!validTimeScale(scale))throw Error('Invalid time scale');this.simulationConfig=Object.freeze({...this.simulationConfig,timeScale:scale});
    }
    // One authored scene session for every consumer.
    async openScene(scene,options={}){
        if(this.disposed||this.deviceLoss||this._initializing||!this.renderer||this._workerScene||this._workerSceneOpening)throw Error('Close the current scene before opening another');
        if([...this.world.actants.values()].some(a=>a!==this.root&&a.active))throw Error('Worker scene requires no active local actants');
        const opening=this._workerSceneOpening={cancelled:false};
        try{
            const session=await (opening.work=WorkerSceneSession.open(this,scene,options));
            if(opening.cancelled||this.disposed||this.deviceLoss){session.abort();await session.close();throw Error('Worker scene opening cancelled');}
            this._workerScene=session;this._sceneGeneration=this.sceneGeneration+1;return session;
        }finally{this._workerSceneOpening=null;}
    }
    // Both sources plan and evict every frame; only one may attempt a GPU
    // commit. Alternate first choice to prevent starvation, even on failure.
    updateStreaming(camera=this.camera) {
        const first=this._staticFirst?this.staticStreaming:this.visualStreaming;
        const second=this._staticFirst?this.visualStreaming:this.staticStreaming;
        this._staticFirst=!this._staticFirst;
        const now=performance.now();
        const committed=first.update(camera,{now});
        second.update(camera,{allowUpload:!committed,now});
    }
    // A single simulation owner, regardless of the systems enabled.
    start({singleFrame=false}={}){
        if(this.disposed)throw Error('Engine disposed');
        if(this._initializing||!this.renderer)throw Error('Engine not initialized');
        if(this.deviceLoss)throw this.deviceLoss;
        if(!this._workerScene||this._workerScene.closed)throw Error('Open a Worker scene before starting presentation');
        return singleFrame?this._workerScene.step():this._workerScene.resume();
    }
    pause(){return this._workerScene?.pause();}
    async closeScene(){await this._workerScene?.close();}
    // Do not await GPU work in the simulation loop. Bound regular presentation
    // submissions; direct renderer/preview submissions retain their contracts.
    setFrameQueueLimit(limit) {
        if(!Number.isInteger(limit)||limit<2||limit>4)throw Error('Frame queue limit must be 2–4');
        this._gpuLimit=limit;
    }
    canSubmitFrame() {
        if((this._gpuInFlight??0)<(this._gpuLimit??4))return true;
        this._gpuSkipped=(this._gpuSkipped??0)+1;
        return false;
    }
    framePipelineReport() {
        const completed=this._gpuCompleted??0,remote=this._workerScene?.timing;
        return {limit:this._gpuLimit??4,inFlight:this._gpuInFlight??0,peak:this._gpuPeak??0,skipped:this._gpuSkipped??0,cpuRecoverySkips:this._cpuRecoverySkips??0,submitted:this._gpuSubmitted??0,completed,fenceTotalMs:this._gpuFenceTotalMs??0,fenceMeanMs:completed?this._gpuFenceTotalMs/completed:null,fenceMaxMs:this._gpuFenceMaxMs??0,rafCallbacks:this._workerScene?.rafCallbacks??0,pacingSkips:this._workerScene?.pacingSkips??0,presentationSkips:this._workerScene?.presentationSkips??0,frames:this.frameCount??0,fixedSteps:remote?.fixedFrame??0,physicsDebt:remote?.physicsDebt??0,droppedSimulationTime:remote?.droppedSimulationTime??0};
    }
    trackFrameSubmission() {
        this._gpuSubmitted=(this._gpuSubmitted??0)+1;
        const queue=this.device?.queue;
        if(typeof queue?.onSubmittedWorkDone!=='function')return;
        this._gpuInFlight=(this._gpuInFlight??0)+1;
        this._gpuPeak=Math.max(this._gpuPeak??0,this._gpuInFlight);
        const submittedAt=performance.now();
        queue.onSubmittedWorkDone().then(()=>{
            const elapsed=Math.max(0,performance.now()-submittedAt);
            this._gpuCompleted=(this._gpuCompleted??0)+1;
            this._gpuFenceTotalMs=(this._gpuFenceTotalMs??0)+elapsed;
            this._gpuFenceMaxMs=Math.max(this._gpuFenceMaxMs??0,elapsed);
        },error=>{
            if(!this.disposed&&!this.deviceLoss){this.stop();this.onError(error);}
        }).finally(()=>{this._gpuInFlight--;});
    }
    // Terminal interruption only; pause/closeScene are the normal lifecycle APIs.
    stop(){
        this.renderer?.environment?.pauseVideos?.();
        if(this._workerSceneOpening)this._workerSceneOpening.cancelled=true;
        this.frameDiagnostics?.stop();
        try{this.audio?.cancelClipCommands?.();}
        finally{try{this._workerScene?.abort();}finally{this._input?.exitPointerLock?.();this._input?.clear();}}
    }
    memoryReport() {
        const r=this.renderer,t=r.textureManager.report(false),heap=globalThis.performance?.memory,session=this._workerScene;
        const snapshot=session?.buffer,delta=session?.client?.deltaBuffer;
        return {heap:heap&&Number.isFinite(heap.usedJSHeapSize)?{usedBytes:heap.usedJSHeapSize,totalBytes:heap.totalJSHeapSize,limitBytes:heap.jsHeapSizeLimit}:null,
            textureSourceBytes:t.sourceBytes,textureDiskSourceBytes:t.diskSourceBytes,textureDiskSources:t.diskSources,textureDiskReadBytes:t.diskReadBytes,textureDiskReadCalls:t.diskReadCalls,textureDiskPendingBytes:t.diskPendingBytes,textureDiskPeakPendingBytes:t.diskPeakPendingBytes,textureGPUBytes:t.residentBytes,compactTextureLevels:t.compactLevels,
            staticGeometrySourceBytes:this.staticStreaming.sourceBytes,terrainSourceBytes:this.visualStreaming.sourceBytes,
            audioPCMBytes:this.audio.activePCMBytes,environmentIBLCPUBytes:r.environment?.iblCPUBytes??0,environmentHDRSourceCPUBytes:r.environment?.hdrSourceCPUBytes??0,
            workerSnapshotMainBytes:(snapshot?.byteLength??0)+(delta!==snapshot?delta?.byteLength??0:0),workerDeltaLastReportedBytes:session?.deltaWorkerBytes??0,
            animationFrameAssetBytes:0,animationFramePoseBytes:0,
            skinPaletteScratchBytes:r.skinning?.paletteScratch?.byteLength??0,
            gaussianSplatSourceBytes:r.splats?.sourceBytes??0,gaussianSplatCPUBytes:r.splats?.cpuBytes??0,
            volumeEffectCPUBytes:r.particles?.volumeCPUBytes??0,
            physicsGridRangeBytes:physicsGridRangeBytes(this.presentationPhysics),
            workerTimingBufferBytes:session?.timing?.workerTimingBufferBytes??null,
            workerSnapshotRetainedBytes:session?.timing?.workerSnapshotRetainedBytes??null,
            workerPhysicsGridRangeBytes:session?.timing?.workerPhysicsGridRangeBytes??null,
            workerAnimationFrameAssetBytes:session?.timing?.workerAnimationFrameAssetBytes??null,workerAnimationFramePoseBytes:session?.timing?.workerAnimationFramePoseBytes??null,
            workerPhysicsAuxSharedBytes:session?.timing?.workerPhysicsAuxSharedBytes??null,workerPhysicsAuxScratchBytes:session?.timing?.workerPhysicsAuxScratchBytes??null,
            activeGLBImports:this._activeGLBImports?.size??0,activeSplatImports:r.splats?.imports?.size??0,resourceWorkerJobs:r.assetJobs?.active??0,lodWorkerJobs:r.lodJobs?.active??0,
            importSourcePendingBytes:r.resourcePolicy.pendingImportBytes,importDecodedPendingBytes:r.resourcePolicy.pendingDecodedBytes,
            gpuTrackedBytes:r.resources.bytes,gpuTrackedPeakBytes:r.resources.peak,gpuTrackedRetiringBytes:r.resources.retiringBytes??0};
    }
    audit() {
        return { ...this.renderer.stats, wind:this.wind.report(), weather:this.weather.report(), origin:{enabled:this.floatingOrigin,offset:this.origin,shifts:this._workerScene?.projection.originRevision??0}, lastGLBImport:this.lastGLBImport, timing:this._workerScene?.timing??null,...(this._workerScene?{workerScene:this._workerScene.report()}:{}),framePipeline:this.framePipelineReport(), frameTimeMs:this.frameTimeMs, cpuGameMs:this.cpuGameMs, quality: this.quality.report(), resourcePolicy:this.renderer.resourcePolicy.report(), presentationQueries: {...this.presentationPhysics.stats}, visualStreaming:this.visualStreaming.report(), staticStreaming:this.staticStreaming.report(), geometry: this.renderer.geometryMetrics, frames: this.frameCount, entities: this.world.actants.size, textures: this.renderer.textureManager.report(), memory: this.renderer.resources.report() };
    }
    dispose() {
        if(this._disposePromise)return this._disposePromise;
        if(this._initializing)return Promise.reject(Error('Wait for engine initialization before disposal'));
        this.disposed=true;
        if(this._workerSceneOpening)this._workerSceneOpening.cancelled=true;
        if(!this.device)return this._disposePromise=Promise.resolve();
        for(const work of this._activeGLBImports)work.abort(Error('GLB import aborted: engine disposed'));
        this.renderer?.splats?.abortImports?.(Error('Gaussian import aborted: engine disposed'));
        // Share completion even when cleanup is called again during an async close.
        this._disposePromise=Promise.resolve().then(async()=>{
            const errors=[];
            const clean=fn=>{try{fn();}catch(error){errors.push(error);}};
            if(this._workerSceneOpening)await this._workerSceneOpening.work?.catch(()=>{});
            if(this._workerScene)try{await this._workerScene.close();}catch(error){errors.push(error);}
            clean(()=>this.stop());
            clean(()=>this.device.removeEventListener('uncapturederror',this._gpuError));
            clean(()=>this.presentationPhysics.streaming.disable());
            clean(()=>this.visualStreaming.disable());
            clean(()=>this.staticStreaming.close());
            clean(()=>this._input?.dispose());
            try{await this.audio.dispose();}catch(error){errors.push(error);}
            clean(()=>this.renderer.dispose());
            clean(()=>this.device.destroy());
            if(errors.length)throw new AggregateError(errors,'Engine disposal failed');
        });
        return this._disposePromise;
    }
}

// Compatibility alias: both names refer to exactly the same class.
export { xactoraengine as Engine };

export {cookTriangleMesh} from './physics/triangle-mesh.js';

export {cookTriangleMeshAsync} from './physics/mesh-cook-async.js';

export {cookCompound} from './physics/compound.js';

export {cookConvex} from './physics/convex.js';
