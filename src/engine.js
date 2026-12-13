export {sceneSettings,sceneSettingsSchema,applySceneSettings} from './core/scene-settings.js';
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
import { AnimationSystem } from './animation/animator.js';
export { AnimationSystem, animationPresets } from './animation/animator.js';
export { createSkeleton, createAnimationClip, samplePose, getSkeletonDefinition, getAnimationTracks } from './animation/pose.js';
export { diffuseSH,bakeCube,cubeSampler } from './renderer/environment.js';
export { fogPreset } from './renderer/fog.js';
import { loadGLB } from './assets/glb.js';
import { World } from './core/world.js';
import { SceneManager } from './core/scene-manager.js';
export { SceneManager } from './core/scene-manager.js';
export { Actant } from './core/world.js';
import { ScriptSystem } from './core/scripts.js';
export { CollisionFlags } from './physics/character.js';
export { Script } from './core/scripts.js';
export { SimulationWorker } from './core/simulation-worker.js';
import {WorkerSceneSession} from './core/worker-scene-session.js';
import { Clock, DEFAULT_PRESENTATION_FPS } from './core/clock.js';
import {isConstrainedHardware} from './gpu/resource-policy.js';
import { Input } from './core/input.js';
export { Input } from './core/input.js';
export { Gizmos } from './renderer/gizmos.js';
export { serializeScene, instantiateScene, createWorkerScenePresentation, sceneNodeDocument, sceneComponentSchemas, sceneComponentOptions, sceneLimits, validateSceneComponent,validateSceneComponents,captureSceneComponent, sceneModelRoot, sceneActantCount, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from './core/scene.js';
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
        this.running = false;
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
        this.originThreshold=options.originThreshold??4096;
        if(!Number.isFinite(this.originThreshold)||this.originThreshold<64)throw Error('Invalid origin threshold');
        if(!['autobake','off'].includes(options.bakingLights??'autobake'))throw Error('bakingLights must be autobake or off');
        this.frameDiagnostics=options.frameDiagnostics===true?new FrameDiagnostics():null;
        this.world = new World();
        this.root = this.world.root;
        this.scenes = new SceneManager(this);
        this.scriptHz=options.scriptHz;
        this.clock = new Clock({runtimePolicy:'best-effort',...options});
        this.scripts = new ScriptSystem(this);
        this.adapter = adapter;
        this.device = device;
        this.renderer = new Renderer(device, canvas, this.world, options.stableVisibility, options.memoryHint);
        this.renderer.bakingLights=options.bakingLights??'autobake';
        this.quality = new AdaptiveQuality(this.renderer);
        this.physics = new Physics(this.world);
        this.renderer.particles.physics=this.physics;
        this.visualStreaming = new VisualStreaming(this.renderer,this.world);
        this.staticStreaming = new StaticAssetStreaming(this.renderer,this.world,this.visualStreaming);
        this.visualStreaming.staticAssets=this.staticStreaming;
        this.animation = new AnimationSystem(this.world);
        this.renderer.animation=this.animation;
        this.audio = new AudioSystem(this.world,this.renderer.resourcePolicy);
        this.camera = null;
        this.floatingOrigin=options.floatingOrigin===true;
        this.originShiftListeners=new Set();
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
            clean(()=>this.scenes.cancelLoad());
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
    createActant(name) {
        return this.world.createActant(name);
    }
    get origin(){return this.world.origin;}
    toLocal(p){return this.world.toLocal(p);}
    toGlobal(p){return this.world.toGlobal(p);}
    rebaseOrigin(x,z){
        if(!this.world.rebaseOrigin(x,z))return false;
        this.physics.streaming.syncOrigin();
        this.visualStreaming.syncOrigin();
        for(const f of this.originShiftListeners)f([x,0,z],this.origin);
        return true;
    }
    updateOrigin(){
        if(!this.floatingOrigin||!this.camera?.active)return false;
        const m=this.camera.transform.updateSimulation(),t=this.originThreshold,step=Math.max(1,Math.floor(t/4));
        if(Math.max(Math.abs(m[12]),Math.abs(m[14]))<t)return false;
        return this.rebaseOrigin(Math.trunc(m[12]/step)*step,Math.trunc(m[14]/step)*step);
    }
    get weather(){return this.renderer.environment.weather;}
    get wind(){return this.renderer.environment.wind;}
    createWind(actant,options={}){return this.wind.createReceiver(actant,options);}
    createWindZone(actant,options={}){return this.wind.createZone(actant,options);}
    createParticleEmitter(actant,options={}) {return this.renderer.particles.create(actant,options);}
    loadGLB(input,options={}) {return loadGLB(this,input,options);}
    // One public profile; existing subsystem controls remain optional advanced overrides.
    setQuality(profile='auto') {
        const r=this.renderer, policy=r.resourcePolicy, plan=policy.configure(profile);
        this.quality.configure({enabled:profile==='auto',targetFPS:plan.targetFPS,bestEffort:this.clock.bestEffort,lightStart:this.clock.bestEffort&&isConstrainedHardware(plan.memoryHint,globalThis.navigator?.hardwareConcurrency,'both')&&(this.clock.fps===0||this.clock.fps===DEFAULT_PRESENTATION_FPS)});
        if(profile!=='manual'){
            this.animation.preset=plan.animationPreset;
            r.lod.configure({mode:'auto',profile:plan.lodProfile});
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
        this.clock.setFPS(fps);
    }
    get time() { return this._workerScene?.timing??this.clock.current; }
    setTimeScale(scale) {
        if(this._workerScene||this._workerSceneOpening)throw Error('Set time scale before opening a worker scene');
        this.clock.setTimeScale(scale);
    }
    // The only gameplay runtime. No local simulation fallback.
    async openWorkerScene(scene,options={}){
        if(this.disposed||this.deviceLoss||this._initializing||!this.renderer||this.running||this._workerScene||this._workerSceneOpening)throw Error('Stop engine before opening a worker scene');
        if([...this.world.actants.values()].some(a=>a!==this.root&&a.active))throw Error('Worker scene requires no active local actants');
        if(this.floatingOrigin)throw Error('Worker scene floating origin not supported');
        const opening=this._workerSceneOpening={cancelled:false};
        try{
            const session=await (opening.work=WorkerSceneSession.open(this,scene,options));
            if(opening.cancelled||this.disposed||this.deviceLoss){session.abort();await session.close();throw Error('Worker scene opening cancelled');}
            this._workerScene=session;return session;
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
    // Gameplay has exactly one owner: the opened simulation Worker.
    start({singleFrame=false}={}){
        if(this.disposed)throw Error('Engine disposed');
        if(this._initializing||!this.renderer)throw Error('Engine not initialized');
        if(this.deviceLoss)throw this.deviceLoss;
        if(!this._workerScene||this._workerScene.closed)throw Error('Open a Worker scene before starting gameplay');
        return singleFrame?this._workerScene.step():this._workerScene.resume();
    }
    // Authoring/asset preview only. No scripts, physics steps or gameplay input.
    startPreview(){
        if(this._workerScene||this._workerSceneOpening)throw Error('Close worker scene before starting authoring preview');
        if(this.disposed)throw Error('Engine disposed');
        if(this._initializing||!this.renderer)throw Error('Engine not initialized');
        if(this.deviceLoss)throw this.deviceLoss;
        if(this.running)return;
        this.running=true;this.clock.rebase();
        const diagnostics=this.frameDiagnostics;
        if(!globalThis.document?.hidden)diagnostics?.start();
        let previousRender=null,gameMs=0;
        const unscaledTick=real=>{
            const t=performance.now();for(const f of this.unscaledSystems)f(real);gameMs+=performance.now()-t;
            const cpu=this.renderer.cpuProfiler;if(cpu?.enabled&&!this.quality.suspended)cpu.gameMark('frameSystems',t);
        };
        this.renderer.cpuProfiler?.clearGame();
        const visibilityReset=this._visibilityReset=()=>{this.clock.rebase();previousRender=null;gameMs=0;this.renderer.cpuProfiler?.clearGame();if(globalThis.document?.hidden)diagnostics?.stop();else diagnostics?.start();};
        globalThis.document?.addEventListener?.('visibilitychange',visibilityReset);
        this.quality.resetSampling();
        const tick=now=>{
            if(!this.running||this._visibilityReset!==visibilityReset)return;
            if(globalThis.document?.hidden){this.clock.rebase();this.raf=requestAnimationFrame(tick);return;}
            try{
                const start=performance.now(),profile=this.renderer.cpuProfiler,cpu=profile?.enabled&&!this.quality.suspended?profile:null;
                if(!cpu&&profile?.enabled)profile.clearGame();
                diagnostics?.begin(now,start);let audioUpdated=false;
                const present=()=>this.clock.tick(now,()=>{},(dt,alpha,gameDt,timing)=>{
                    if(this._activeGLBImports?.size)for(const work of this._activeGLBImports)work.observeFrame(timing.unscaledDeltaTime);
                    const t=performance.now();let stage=t;
                    for(const f of this.frameSystems)f(dt,alpha,timing.unscaledDeltaTime,timing);
                    if(cpu)stage=cpu.gameMark('frameSystems',stage);
                    const preset=this.animation.preset;
                    if(this.quality.enabled&&!this.quality.suspended&&!globalThis.document?.hidden&&this.quality.policy.level>=3)this.animation.preset='performance';
                    try{this.animation.update(dt,this.camera,{deferRenderPoses:this.renderer.culling&&this.renderer.skinning?.cullingEnabled&&this.camera?.getComponent('camera')?.enabled});}finally{this.animation.preset=preset;}
                    if(cpu)stage=cpu.gameMark('animation',stage);
                    this.updateOrigin();if(cpu)stage=cpu.gameMark('cameraAndOrigin',stage);
                    const streamingStart=diagnostics?performance.now():0;
                    this.updateStreaming();if(diagnostics)diagnostics.streaming(performance.now()-streamingStart);if(cpu)stage=cpu.gameMark('streaming',stage);
                    this.audio.update();audioUpdated=true;if(cpu)cpu.gameMark('audio',stage);gameMs+=performance.now()-t;
                    if(this.camera?.active&&this.camera.getComponent('camera')?.enabled){
                        this.frameTimeMs=previousRender===null?null:now-previousRender;previousRender=now;
                        this.cpuGameMs=gameMs;gameMs=0;const serial=this.renderer.renderSerial;
                        this.quality.render(this.camera,{now:performance.now(),frameTimeMs:this.frameTimeMs,cpuGameMs:this.cpuGameMs,fps:this.clock.fps,timing,hidden:false});
                        if(this.renderer.renderSerial!==serial)this.trackFrameSubmission();
                        if(cpu&&(this.quality.suspended||!cpu.record(this.renderer.renderSerial,this.frameTimeMs,this.cpuGameMs,this.renderer.stats,this.renderer.batches.size,timing,this.clock.fps)))cpu.clearGame();
                        diagnostics?.rendered(this.camera,this.clock.fps,this.renderer.stats,this.renderer.renderSerial);this.frameCount++;
                    }
                },{onTick:this.unscaledSystems.size?unscaledTick:undefined,canPresent:()=>this.canSubmitFrame()});
                if(this.visualStreaming?.enabled||this.staticStreaming?.sources?.size)this.renderer.resources.deferReleases(present,error=>{this.stop();this.onError(error);});else present();
                if(!audioUpdated&&(this.audio.needsUpdate??!!this.audio.context)){const t=performance.now();this.audio.update();gameMs+=performance.now()-t;if(cpu)cpu.gameMark('audio',t);}
                diagnostics?.end(performance.now());
            }catch(error){this.stop();this.onError(error);return;}
            if(this.running&&this._visibilityReset===visibilityReset)this.raf=requestAnimationFrame(tick);
        };
        this.raf=requestAnimationFrame(tick);
    }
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
        return {limit:this._gpuLimit??4,inFlight:this._gpuInFlight??0,peak:this._gpuPeak??0,skipped:this._gpuSkipped??0,cpuRecoverySkips:this._cpuRecoverySkips??0,submitted:this._gpuSubmitted??0,completed,fenceTotalMs:this._gpuFenceTotalMs??0,fenceMeanMs:completed?this._gpuFenceTotalMs/completed:null,fenceMaxMs:this._gpuFenceMaxMs??0,rafCallbacks:this._workerScene?.rafCallbacks??this.clock?.rafTicks??0,pacingSkips:this._workerScene?.pacingSkips??this.clock?.pacingSkips??0,presentationSkips:this._workerScene?.presentationSkips??this.clock?.presentationSkips??0,frames:this.frameCount??0,fixedSteps:remote?.fixedFrame??this.clock?.fixedFrame??0,physicsDebt:remote?.physicsDebt??this.clock?.acc??0,droppedSimulationTime:remote?.droppedSimulationTime??this.clock?.droppedTime??0};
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
    stop({preserveAudioIntents=false}={}) {
        // Publish the stopped state and cancel the frame before callbacks that
        // can fail while releasing a Worker projection or an audio command.
        this.running = false;
        if(this._workerSceneOpening)this._workerSceneOpening.cancelled=true;
        this.frameDiagnostics?.stop();
        globalThis.document?.removeEventListener?.('visibilitychange',this._visibilityReset);
        this._visibilityReset=null;
        if(this.raf!=null)globalThis.cancelAnimationFrame?.(this.raf);
        this.raf=null;
        try{if(!preserveAudioIntents)this.audio?.cancelClipCommands?.();}
        finally{try{this._workerScene?.abort();}
        finally{this._input?.exitPointerLock?.();this._input?.clear();}}
    }
    memoryReport() {
        const r=this.renderer,t=r.textureManager.report(false),heap=globalThis.performance?.memory,session=this._workerScene;
        const snapshot=session?.buffer,delta=session?.client?.deltaBuffer;
        return {heap:heap&&Number.isFinite(heap.usedJSHeapSize)?{usedBytes:heap.usedJSHeapSize,totalBytes:heap.totalJSHeapSize,limitBytes:heap.jsHeapSizeLimit}:null,
            textureSourceBytes:t.sourceBytes,textureDiskSourceBytes:t.diskSourceBytes,textureDiskSources:t.diskSources,textureDiskReadBytes:t.diskReadBytes,textureDiskReadCalls:t.diskReadCalls,textureDiskPendingBytes:t.diskPendingBytes,textureDiskPeakPendingBytes:t.diskPeakPendingBytes,textureGPUBytes:t.residentBytes,compactTextureLevels:t.compactLevels,
            staticGeometrySourceBytes:this.staticStreaming.sourceBytes,terrainSourceBytes:this.visualStreaming.sourceBytes,
            audioPCMBytes:this.audio.activePCMBytes,environmentIBLCPUBytes:r.environment?.iblCPUBytes??0,environmentHDRSourceCPUBytes:r.environment?.hdrSourceCPUBytes??0,
            workerSnapshotMainBytes:(snapshot?.byteLength??0)+(delta!==snapshot?delta?.byteLength??0:0),workerDeltaLastReportedBytes:session?.deltaWorkerBytes??0,
            animationFrameAssetBytes:this.animation?.stats?.assetBytes??0,animationFramePoseBytes:this.animation?.stats?.poseBytes??0,
            skinPaletteScratchBytes:r.skinning?.paletteScratch?.byteLength??0,
            physicsGridRangeBytes:physicsGridRangeBytes(this.physics),
            workerTimingBufferBytes:session?.timing?.workerTimingBufferBytes??null,
            workerSnapshotRetainedBytes:session?.timing?.workerSnapshotRetainedBytes??null,
            workerPhysicsGridRangeBytes:session?.timing?.workerPhysicsGridRangeBytes??null,
            workerAnimationFrameAssetBytes:session?.timing?.workerAnimationFrameAssetBytes??null,workerAnimationFramePoseBytes:session?.timing?.workerAnimationFramePoseBytes??null,
            workerPhysicsAuxSharedBytes:session?.timing?.workerPhysicsAuxSharedBytes??null,workerPhysicsAuxScratchBytes:session?.timing?.workerPhysicsAuxScratchBytes??null,
            activeGLBImports:this._activeGLBImports?.size??0,resourceWorkerJobs:r.assetJobs?.active??0,lodWorkerJobs:r.lodJobs?.active??0,
            importSourcePendingBytes:r.resourcePolicy.pendingImportBytes,importDecodedPendingBytes:r.resourcePolicy.pendingDecodedBytes,
            gpuTrackedBytes:r.resources.bytes,gpuTrackedPeakBytes:r.resources.peak,gpuTrackedRetiringBytes:r.resources.retiringBytes??0};
    }
    audit() {
        return { ...this.renderer.stats, wind:this.wind.report(), weather:this.weather.report(), origin:{enabled:this.floatingOrigin,offset:this.origin,shifts:this.world.originShifts}, lastGLBImport:this.lastGLBImport, timing:this._workerScene?.timing??this.clock.report(),...(this._workerScene?{workerScene:this._workerScene.report()}:{}),framePipeline:this.framePipelineReport(), frameTimeMs:this.frameTimeMs, cpuGameMs:this.cpuGameMs, quality: this.quality.report(), resourcePolicy:this.renderer.resourcePolicy.report(), physics: {...this.physics.stats}, visualStreaming:this.visualStreaming.report(), staticStreaming:this.staticStreaming.report(), animation: {...this.animation.stats}, geometry: this.renderer.geometryMetrics, frames: this.frameCount, entities: this.world.actants.size, textures: this.renderer.textureManager.report(), memory: this.renderer.resources.report() };
    }
    dispose() {
        if(this._disposePromise)return this._disposePromise;
        if(this._initializing)return Promise.reject(Error('Wait for engine initialization before disposal'));
        this.disposed=true;
        if(this._workerSceneOpening)this._workerSceneOpening.cancelled=true;
        if(!this.device)return this._disposePromise=Promise.resolve();
        for(const work of this._activeGLBImports)work.abort(Error('GLB import aborted: engine disposed'));
        this.running=false;
        // Share completion even when cleanup is called again during an async close.
        this._disposePromise=Promise.resolve().then(async()=>{
            const errors=[];
            const clean=fn=>{try{fn();}catch(error){errors.push(error);}};
            if(this._workerSceneOpening)await this._workerSceneOpening.work?.catch(()=>{});
            if(this._workerScene)try{await this._workerScene.close();}catch(error){errors.push(error);}
            clean(()=>this.stop());
            clean(()=>this.device.removeEventListener('uncapturederror',this._gpuError));
            clean(()=>this.physics.streaming.disable());
            clean(()=>this.visualStreaming.disable());
            clean(()=>this.staticStreaming.close());
            clean(()=>this.scenes.dispose());
            clean(()=>this.scripts.dispose());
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
