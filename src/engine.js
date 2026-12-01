import {StaticAssetStreaming} from './streaming/static-assets.js';
export {StaticAssetStreaming} from './streaming/static-assets.js';
import {VisualStreaming} from './streaming/visual.js';
export {VisualStreaming} from './streaming/visual.js';
export {loadGLBAnimationClips} from './assets/glb.js';
export {retargetAnimationClip} from './animation/retarget.js';
export {createBlendTree2D} from './animation/blend-space.js';
export {createBlendTree,BlendTreeController} from './animation/blend-tree.js';
export { createAnimationGraph, AnimationController } from './animation/state-machine.js';
export { MorphState, createMorphTrack } from './animation/morph.js';
export { packMorph } from './renderer/morph.js';
import { AnimationSystem } from './animation/animator.js';
export { AnimationSystem, animationPresets } from './animation/animator.js';
export { createSkeleton, createAnimationClip, samplePose, getSkeletonDefinition, getAnimationTracks } from './animation/pose.js';
export { diffuseSH,bakeCube } from './renderer/environment.js';
export { fogPreset } from './renderer/fog.js';
import { loadGLB } from './assets/glb.js';
import { World } from './core/world.js';
import { SceneManager } from './core/scene-manager.js';
export { SceneManager } from './core/scene-manager.js';
export { Actant } from './core/world.js';
import { ScriptSystem } from './core/scripts.js';
export { CollisionFlags } from './physics/character.js';
export { Script } from './core/scripts.js';
import { Clock } from './core/clock.js';
import { PhysicsPresentation } from './core/physics-presentation.js';
import { Input, cameraRelativeMove } from './core/input.js';
import { updateCameraController, cameraConsumesMovement } from './core/camera.js';
export { Input } from './core/input.js';
export { Gizmos } from './renderer/gizmos.js';
export { serializeScene, instantiateScene, sceneNodeDocument, sceneComponentSchemas, sceneComponentOptions, sceneLimits, validateSceneComponent,validateSceneComponents,captureSceneComponent, sceneModelRoot, sceneActantCount, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from './core/scene.js';
import { inspectBakeLights, captureBakeDependencies, validateBakeDependencies } from './renderer/mobility.js';
import { inspectBakeCoverage } from './renderer/material-policy.js';
import { FrameDiagnostics } from './core/frame-diagnostics.js';
const BAKE_METHODS=Object.freeze(['normal','raytracing','pathtracing']);
const BAKE_QUALITIES=Object.freeze(['preview','balanced','high','production']);
import { openGPU } from './gpu/resources.js';
import { AdaptiveQuality } from './renderer/adaptive-quality.js';
import { Renderer } from './renderer/renderer.js';
import { Physics } from './physics/physics.js';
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
        this.clock = new Clock(options);
        this.scripts = new ScriptSystem(this);
        this.adapter = adapter;
        this.device = device;
        this.renderer = new Renderer(device, canvas, this.world, options.stableVisibility);
        this.renderer.bakingLights=options.bakingLights??'autobake';
        this.quality = new AdaptiveQuality(this.renderer);
        this.physics = new Physics(this.world);
        this.physicsPresentation=options.interpolatePhysics===true?new PhysicsPresentation(this.world):null;
        this._readPlayerInput = () => {const input=this.input,controls=input.readCharacterControls();return cameraConsumesMovement(this.camera,input)?{x:0,z:0,jump:false}:controls;};
        this._cameraRelativeMove = (x,z) => cameraRelativeMove(this.camera,x,z);
        this.renderer.particles.physics=this.physics;
        this.visualStreaming = new VisualStreaming(this.renderer,this.world);
        this.staticStreaming = new StaticAssetStreaming(this.renderer,this.world,this.visualStreaming);
        this.visualStreaming.staticAssets=this.staticStreaming;
        this.animation = new AnimationSystem(this.world);
        this.renderer.animation=this.animation;
        this.audio = new AudioSystem(this.world,this.renderer.resourcePolicy);
        this.simulationEnabled = options.simulationEnabled !== false;
        this.camera = null;
        this.floatingOrigin=options.floatingOrigin===true;
        this.originShiftListeners=new Set();
        this.onError = console.error;
        this.fixedSystems = new Set();
        this.frameSystems = new Set();
        this.frameCount = 0;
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
            this.deviceLoss=Error(`GPU lost: ${info.message||info.reason}`);
            this._input?.dispose();
            for(const work of this._activeGLBImports)work.abort(this.deviceLoss);
            this.stop();
            this.scenes.cancelLoad();
            this.onError(this.deviceLoss);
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
        const m=this.camera.transform.update(),t=this.originThreshold,step=Math.max(1,Math.floor(t/4));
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
        this.quality.configure({enabled:profile==='auto',targetFPS:plan.targetFPS});
        if(profile!=='manual'){
            this.animation.preset=plan.animationPreset;
            r.lod.configure({mode:'auto',profile:plan.lodProfile});
            try{r.textureManager.setBudget(plan.textureBudget);policy.textureWarning=null;}
            catch(error){policy.textureWarning=String(error.message??error);}
        }
        return policy.report();
    }
    setFPS(fps) {
        this.clock.setFPS(fps);
    }
    get time() { return this.clock.current; }
    setTimeScale(scale) { this.clock.setTimeScale(scale); }
    // Both sources plan and evict every frame; only one may attempt a GPU
    // commit. Alternate first choice to prevent starvation, even on failure.
    updateStreaming() {
        const first=this._staticFirst?this.staticStreaming:this.visualStreaming;
        const second=this._staticFirst?this.visualStreaming:this.staticStreaming;
        this._staticFirst=!this._staticFirst;
        const committed=first.update(this.camera);
        second.update(this.camera,{allowUpload:!committed});
    }
    start({singleFrame=false}={}) {
        if (this.disposed)
            throw Error('Engine disposed');
        if (this._initializing || !this.renderer) throw Error('Engine not initialized');
        if(this.deviceLoss)throw this.deviceLoss;
        if (this.running){
            if(singleFrame)throw Error('Pause engine before advancing a frame');
            return;
        }
        if(singleFrame&&globalThis.document?.hidden)throw Error('Cannot advance a hidden viewport');
        this.running = true;
        if(!singleFrame&&this.simulationEnabled!==false)updateCameraController(this.camera,this.camera?.getComponent('cameraController')?.enabled?this.input:null,0,this.physics);
        this.clock.rebase();
        const diagnostics=this.frameDiagnostics;
        if(!globalThis.document?.hidden)diagnostics?.start();
        let previousRender=null, gameMs=0;
        this.renderer.cpuProfiler?.clearGame();
        this._visibilityReset = () => { this.clock.rebase(); previousRender=null; gameMs=0; this.renderer.cpuProfiler?.clearGame(); if(globalThis.document?.hidden)diagnostics?.stop();else diagnostics?.start(); };
        const visibilityReset=this._visibilityReset;
        globalThis.document?.addEventListener?.('visibilitychange',visibilityReset);
        this.quality.resetSampling();
        const tick = now => {
            if (!this.running||this._visibilityReset!==visibilityReset)
                return;
            if(globalThis.document?.hidden){this.clock.rebase();this.raf=requestAnimationFrame(tick);return;}
            try {
                const fixedStart=performance.now();
                const profile=this.renderer.cpuProfiler;
                const cpu=profile?.enabled&&!this.quality.suspended?profile:null;
                if(!cpu&&profile?.enabled)profile.clearGame();
                diagnostics?.begin(now,fixedStart);
                const fixedBudget=1000/Math.min(this.clock.fps||Infinity,this.quality.targetFPS||60)*.35;
                this.clock.tick(now, (dt, timing) => {
                    const t=performance.now();let stage=t;
                    this.updateOrigin();
                    if(cpu)stage=cpu.gameMark('fixedOrigin',stage);
                    if(this.simulationEnabled!==false){
                        this.scripts.step(dt);
                        if(cpu)stage=cpu.gameMark('fixedScripts',stage);
                        for (const f of this.fixedSystems) f(dt,timing);
                        if(cpu)stage=cpu.gameMark('fixedSystems',stage);
                        this.physicsPresentation?.capture(this.physics,timing.fixedFrame);
                        this.physics.step(dt,this._readPlayerInput,this._cameraRelativeMove);
                        this.physicsPresentation?.complete();
                        if(cpu)cpu.gameMark('physics',stage);
                    }
                    gameMs+=performance.now()-t;
                }, (dt, alpha, gameDt, timing) => {
                    if(this._activeGLBImports?.size)for(const work of this._activeGLBImports)work.observeFrame(timing.unscaledDeltaTime);
                    const t=performance.now();let stage=t;
                    for (const f of this.frameSystems)
                        f(dt, alpha, timing.unscaledDeltaTime, timing);
                    if(cpu)stage=cpu.gameMark('frameSystems',stage);
                    try {
                        if(this.simulationEnabled!==false)this.physicsPresentation?.begin(singleFrame?1:alpha,timing.fixedFrame);
                        else this.physicsPresentation?.reset();
                        // Evaluate attachments before a camera can follow an animated actant.
                        const preset=this.animation.preset;
                        if(this.quality.enabled&&!this.quality.suspended&&!globalThis.document?.hidden&&this.quality.policy.level>=3)this.animation.preset='performance';
                        try{this.animation.update(dt, this.camera,{deferRenderPoses:this.renderer.culling&&this.renderer.skinning.cullingEnabled&&this.camera?.getComponent('camera')?.enabled});}finally{this.animation.preset=preset;}
                        if(cpu)stage=cpu.gameMark('animation',stage);
                        if(this.simulationEnabled!==false)updateCameraController(this.camera,this.camera?.getComponent('cameraController')?.enabled?this.input:null,timing.unscaledDeltaTime,this.physics);
                        this.updateOrigin();
                        if(cpu)stage=cpu.gameMark('cameraAndOrigin',stage);
                        const streamingStart=diagnostics?performance.now():0;
                        this.updateStreaming();
                        if(diagnostics)diagnostics.streaming(performance.now()-streamingStart);
                        if(cpu)stage=cpu.gameMark('streaming',stage);
                        this.audio.update();
                        if(cpu)cpu.gameMark('audio',stage);
                        gameMs+=performance.now()-t;
                        if (this.camera?.active && this.camera.getComponent('camera')?.enabled) {
                            this.frameTimeMs=previousRender===null?null:now-previousRender; previousRender=now;
                            this.cpuGameMs=gameMs;gameMs=0;
                            this.quality.render(this.camera,{now:performance.now(),frameTimeMs:this.frameTimeMs,cpuGameMs:this.cpuGameMs,fps:this.clock.fps,timing,hidden:globalThis.document?.hidden===true});
                            if(cpu&&(this.quality.suspended||!cpu.record(this.renderer.renderSerial,this.frameTimeMs,this.cpuGameMs,this.renderer.stats,this.renderer.batches.size,timing,this.clock.fps)))cpu.clearGame();
                            diagnostics?.rendered(this.camera,this.clock.fps,this.renderer.stats,this.renderer.renderSerial);
                            this.frameCount++;
                        }
                    } finally { this.physicsPresentation?.end(); }
                }, {manualFrame:singleFrame,canStep:()=>performance.now()-fixedStart<fixedBudget});
                if(diagnostics)diagnostics.end(performance.now());
            }
            catch (err) {
                this.stop();
                this.onError(err);
                return;
            }
            if(!singleFrame&&this.running&&this._visibilityReset===visibilityReset)this.raf = requestAnimationFrame(tick);
        };
        if(singleFrame)try{tick(performance.now());}finally{if(this.running)this.stop();}
        else this.raf = requestAnimationFrame(tick);
    }
    stop() {
        this.running = false;
        this._input?.exitPointerLock?.();
        this._input?.clear();
        this.frameDiagnostics?.stop();
        globalThis.document?.removeEventListener?.('visibilitychange',this._visibilityReset);
        this._visibilityReset=null;
        if(this.raf!=null)globalThis.cancelAnimationFrame?.(this.raf);
        this.raf=null;
    }
    memoryReport() {
        const r=this.renderer,t=r.textureManager.report(),heap=globalThis.performance?.memory;
        return {heap:heap&&Number.isFinite(heap.usedJSHeapSize)?{usedBytes:heap.usedJSHeapSize,totalBytes:heap.totalJSHeapSize,limitBytes:heap.jsHeapSizeLimit}:null,
            textureSourceBytes:t.sourceBytes,textureGPUBytes:t.residentBytes,compactTextureLevels:t.compactLevels,
            staticGeometrySourceBytes:this.staticStreaming.sourceBytes,terrainSourceBytes:this.visualStreaming.sourceBytes,
            audioPCMBytes:this.audio.activePCMBytes,importSourcePendingBytes:r.resourcePolicy.pendingImportBytes,importDecodedPendingBytes:r.resourcePolicy.pendingDecodedBytes,
            gpuTrackedBytes:r.resources.bytes,gpuTrackedPeakBytes:r.resources.peak};
    }
    audit() {
        return { ...this.renderer.stats, wind:this.wind.report(), weather:this.weather.report(), origin:{enabled:this.floatingOrigin,offset:this.origin,shifts:this.world.originShifts}, lastGLBImport:this.lastGLBImport, timing:this.clock.report(), frameTimeMs:this.frameTimeMs, cpuGameMs:this.cpuGameMs, quality: this.quality.report(), resourcePolicy:this.renderer.resourcePolicy.report(), physics: {...this.physics.stats}, visualStreaming:this.visualStreaming.report(), staticStreaming:this.staticStreaming.report(), animation: {...this.animation.stats}, geometry: this.renderer.geometryMetrics, frames: this.frameCount, entities: this.world.actants.size, textures: this.renderer.textureManager.report(), memory: this.renderer.resources.report() };
    }
    dispose() {
        if(this._disposePromise)return this._disposePromise;
        if(this._initializing)return Promise.reject(Error('Wait for engine initialization before disposal'));
        this.disposed=true;
        if(!this.device)return this._disposePromise=Promise.resolve();
        for(const work of this._activeGLBImports)work.abort(Error('GLB import aborted: engine disposed'));
        this.running=false;
        // Share completion even when cleanup is called again during an async close.
        this._disposePromise=Promise.resolve().then(async()=>{
            const errors=[];
            const clean=fn=>{try{fn();}catch(error){errors.push(error);}};
            clean(()=>this.stop());
            clean(()=>this.device.removeEventListener('uncapturederror',this._gpuError));
            clean(()=>this.physics.streaming.disable());
            clean(()=>this.visualStreaming.disable());
            clean(()=>this.staticStreaming.close());
            clean(()=>this.scenes.dispose());
            clean(()=>this.scripts.dispose());
            clean(()=>this.physicsPresentation?.reset());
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
