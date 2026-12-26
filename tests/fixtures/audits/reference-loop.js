// Differential-test reference only. Never imported by src or exported games.
// Exercises the same fixed-phase algorithms in a controlled main-thread fixture.
import {stepSimulation} from '../../../src/core/simulation-step.js';
import {PhysicsPresentation} from '../../../src/core/physics-presentation.js';
import {cameraRelativeMove,readPlayerControls} from '../../../src/core/input.js';
import {updateCameraController,cameraUsesInput} from '../../../src/core/camera.js';
export function prepareReferenceLoop(engine,{simulationEnabled=true,interpolatePhysics=false}={}){
    engine.simulationEnabled=simulationEnabled;
    engine.physicsPresentation=interpolatePhysics?new PhysicsPresentation(engine.world):null;
    engine._readPlayerInput=()=>readPlayerControls(engine.camera,engine.input);
    engine._cameraRelativeMove=(x,z)=>cameraRelativeMove(engine.camera,x,z);
    engine.fixedSystems=new Set();
    return engine;
}
export function startReferenceLoop({singleFrame=false}={}) {
    if(this._workerScene||this._workerSceneOpening)throw Error('Close worker scene before starting audit reference loop');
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
    if(!singleFrame&&this.simulationEnabled!==false){
        // Attach input listeners before the first step, without consuming deltas.
        if(cameraUsesInput(this.camera))void this.input;
        updateCameraController(this.camera,null,0,this.physics);
    }
    this.clock.rebase();
    const diagnostics=this.frameDiagnostics;
    if(!globalThis.document?.hidden)diagnostics?.start();
    let previousRender=null, gameMs=0, poseReady=false;
    const unscaledTick=real=>{
        const t=performance.now();
        for(const f of this.unscaledSystems)f(real);
        gameMs+=performance.now()-t;
        const cpu=this.renderer.cpuProfiler;
        if(cpu?.enabled&&!this.quality.suspended)cpu.gameMark('frameSystems',t);
    };
    this.renderer.cpuProfiler?.clearGame();
    this._visibilityReset = () => { this.clock.rebase(); previousRender=null; gameMs=0; poseReady=false; this.renderer.cpuProfiler?.clearGame(); if(globalThis.document?.hidden)diagnostics?.stop();else diagnostics?.start(); };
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
            // Recovery budget is based on simulation, not the render cap.
            const fixedBudget=this.clock.step*1000*.75;
            let audioUpdated=false;
            if(this.simulationEnabled!==false&&!poseReady){
                this.animation.update(0,this.camera,{simulationHz:1/this.clock.step,deferRenderPoses:true});
                // Prepare a complete initial pose, including animated camera targets.
                if(singleFrame||this.camera?.getComponent('cameraController')?.target)updateCameraController(this.camera,null,0,this.physics);
                poseReady=true;
            }else if(this.simulationEnabled===false)poseReady=false;
            const runClock=()=>this.clock.tick(now, (dt, timing) => {
                const t=performance.now();let stage=t;
                this.updateOrigin();
                if(cpu)stage=cpu.gameMark('fixedOrigin',stage);
                if(this.simulationEnabled!==false){
                    stepSimulation(this,dt,timing,cpu);
                }
                gameMs+=performance.now()-t;
            }, (dt, alpha, gameDt, timing) => {
                if(this._activeGLBImports?.size)for(const work of this._activeGLBImports)work.observeFrame(timing.unscaledDeltaTime);
                const t=performance.now();let stage=t;
                // Keep raw wall time for diagnostics/UI; gameplay presentation
                // uses only time actually simulated, never dropped debt.
                const simulation=this.simulationEnabled!==false;
                for (const f of this.frameSystems)
                    f(dt, alpha, timing.unscaledDeltaTime, timing);
                if(cpu)stage=cpu.gameMark('frameSystems',stage);
                try {
                    if(this.simulationEnabled!==false)this.physicsPresentation?.begin(singleFrame?1:alpha,timing.fixedFrame,singleFrame);
                    else this.physicsPresentation?.reset();
                    // Evaluate attachments before a camera can follow an animated actant.
                    const preset=this.animation.preset;
                    if(this.quality.enabled&&!this.quality.suspended&&!globalThis.document?.hidden&&this.quality.policy.level>=3)this.animation.preset='performance';
                    try{if(!simulation)this.animation.update(dt, this.camera,{deferRenderPoses:this.renderer.culling&&this.renderer.skinning?.cullingEnabled&&this.camera?.getComponent('camera')?.enabled});}finally{this.animation.preset=preset;}
                    if(cpu)stage=cpu.gameMark('animation',stage);
                    if(simulation&&this.physicsPresentation&&this.world.presentationEpoch)updateCameraController(this.camera,null,0,this.physics,this.physicsPresentation);
                    if(!simulation)this.updateOrigin();
                    if(cpu)stage=cpu.gameMark('cameraAndOrigin',stage);
                    const streamingStart=diagnostics?performance.now():0;
                    this.updateStreaming();
                    if(diagnostics)diagnostics.streaming(performance.now()-streamingStart);
                    if(cpu)stage=cpu.gameMark('streaming',stage);
                    this.audio.update({allowPlayback:!singleFrame});audioUpdated=true;
                    if(cpu)cpu.gameMark('audio',stage);
                    gameMs+=performance.now()-t;
                    if (this.camera?.active && this.camera.getComponent('camera')?.enabled) {
                        this.frameTimeMs=previousRender===null?null:now-previousRender; previousRender=now;
                        this.cpuGameMs=gameMs;gameMs=0;
                        const serial=this.renderer.renderSerial;
                        this.quality.render(this.camera,{now:performance.now(),frameTimeMs:this.frameTimeMs,cpuGameMs:this.cpuGameMs,fps:this.clock.fps,timing,hidden:globalThis.document?.hidden===true});
                        if(this.renderer.renderSerial!==serial)this.trackFrameSubmission();
                        if(cpu&&(this.quality.suspended||!cpu.record(this.renderer.renderSerial,this.frameTimeMs,this.cpuGameMs,this.renderer.stats,this.renderer.batches.size,timing,this.clock.fps)))cpu.clearGame();
                        diagnostics?.rendered(this.camera,this.clock.fps,this.renderer.stats,this.renderer.renderSerial);
                        this.frameCount++;
                    }
                } finally { this.physicsPresentation?.end(); }
            }, {onTick:this.unscaledSystems.size?unscaledTick:undefined,manualFrame:singleFrame,simulationPresentation:this.simulationEnabled!==false,canStep:()=>performance.now()-fixedStart<fixedBudget,canPresent:()=>{
                if(!this.canSubmitFrame())return false;
                // Prefer recovery to obsolete images, but keep a bounded
                // presentation opportunity during sustained CPU overload.
                if(this.simulationEnabled!==false&&this.clock.acc>=this.clock.step*2&&previousRender!==null&&now-previousRender<250){this._cpuRecoverySkips=(this._cpuRecoverySkips??0)+1;return false;}
                return true;
            }});
            // A reference script can destroy a streamed source before
            // presentation; keep its cells and replaced batches through the fence.
            if(this.visualStreaming?.enabled||this.staticStreaming?.sources?.size)this.renderer.resources.deferReleases(runClock,error=>{this.stop();this.onError(error);});
            else runClock();
            if(!audioUpdated&&(this.audio.needsUpdate??!!this.audio.context)){
                const t=performance.now();this.audio.update({allowPlayback:!singleFrame});gameMs+=performance.now()-t;
                if(cpu)cpu.gameMark('audio',t);
            }
            if(diagnostics)diagnostics.end(performance.now());
        }
        catch (err) {
            this.stop();
            this.onError(err);
            return;
        }
        if(!singleFrame&&this.running&&this._visibilityReset===visibilityReset)this.raf = requestAnimationFrame(tick);
    };
    if(singleFrame)try{tick(performance.now());}finally{if(this.running)this.stop({preserveAudioIntents:true});}
    else this.raf = requestAnimationFrame(tick);
}
