import {SimulationWorker} from './simulation-worker.js';
import {createWorkerScenePresentation} from './scene.js';

// Opt-in execution of a compatible scene. The Worker is the only simulation
// owner; rAF schedules input/presentation, never advances a simulation Clock.
export class WorkerSceneSession {
    static async open(engine,scene,{assets,moduleURL,remoteInput=false,interpolatePhysics=false,morph=false,interpolatePoses=false}={}){
        let projection,client,session;
        try{
            projection=createWorkerScenePresentation(engine.renderer,scene,{assets,remoteInput,interpolatePhysics,morph,interpolatePoses});
            const clock=engine.clock;
            client=await SimulationWorker.openScene(projection.simulationDocument,{moduleURL,startPaused:true,clock:{fixedHz:1/clock.step,maxSteps:clock.maxSteps,maxDebt:clock.maxDebt,timeScale:clock.timeScale},simulation:projection.simulationOptions});
            if(engine.disposed||engine.deviceLoss||engine._workerSceneOpening?.cancelled)throw Error('Worker scene opening cancelled');
            session=new WorkerSceneSession(engine,client,projection);
            await session.initialize();
            if(engine.disposed||engine.deviceLoss||engine._workerSceneOpening?.cancelled)throw Error('Worker scene opening cancelled');
            return session;
        }catch(error){
            if(session)session.abort();else{try{if(client)await client.close();}finally{projection?.dispose();}}
            throw error;
        }
    }
    constructor(engine,client,projection){
        this.engine=engine;this.client=client;this.projection=projection;
        this.running=false;this.closed=false;this.closing=false;this.busy=null;this.inFlight=null;this.raf=null;
        this.timing=null;this.buffer=null;this.camera=null;this.lastSubmit=null;this.samples=0;this.polls=0;this.snapshotBytes=0;this.published=0;this.interpolatedRigs=0;this.interpolatedSamples=0;this.submitted=0;this.inputSamples=0;this.rafCallbacks=0;this.pacingSkips=0;this.presentationSkips=0;
        this.visibility=()=>{
            if(!globalThis.document?.hidden||!this.running)return;
            const pause=()=>{if(globalThis.document?.hidden&&this.running&&!this.closed&&!this.closing)return this.pause();};
            void Promise.resolve(this.busy).then(pause).catch(error=>this.fault(error));
        };
    }
    async initialize(){
        this.projection.bindTargets(this.client.targets,this.client.poses,this.client.morphs);
        await this.capture(false,true);
        globalThis.document?.addEventListener('visibilitychange',this.visibility);
    }
    clearInput(){this.engine._input?.exitPointerLock?.();this.engine._input?.clear();}
    cancelFrame(){this.running=false;if(this.raf!==null)globalThis.cancelAnimationFrame(this.raf);this.raf=null;}
    async capture(live,force=false){
        const engine=this.engine,requestedAt=performance.now(),fps=engine.clock.fps,interval=fps?1000/fps:0;
        const input=live&&this.client.remoteInput?engine.input:null;
        // Admission precedes packing. A skipped image needs only an input/timing
        // exchange; leave the reusable transfer buffer on this side.
        const pacing=!force&&this.lastSubmit!==null&&interval&&requestedAt-this.lastSubmit<interval-Math.min(2,interval*.15);
        const admit=!globalThis.document?.hidden&&!pacing&&engine.canSubmitFrame();
        if(!force&&pacing)this.pacingSkips++;else if(!force&&!admit)this.presentationSkips++;
        const capture=force||admit;
        const state=await this.client.exchange(this.buffer,{input,capture,visual:capture&&live&&this.client.interpolatePhysics});
        if(this.closed||this.closing)return;
        this.timing=state.timing;if(input)this.inputSamples++;
        if(!capture){this.polls++;return;}
        this.buffer=state.buffer;this.samples++;this.snapshotBytes+=state.buffer.byteLength;
        if(!force&&(!this.running||globalThis.document?.hidden))return;
        this.camera=this.projection.apply(state);this.published++;
        if(live&&this.projection.sample){
            const alpha=state.visual?state.alpha:Math.min(1,Math.max(0,state.timing.physicsDebt*this.client.fixedHz));
            const sample=this.projection.sample(alpha);this.camera=sample.camera;
            if(sample.interpolatedRigs){this.interpolatedRigs+=sample.interpolatedRigs;this.interpolatedSamples++;}
        }
        if(!this.camera||!admit||globalThis.document?.hidden)return;
        const now=performance.now(),serial=engine.renderer.renderSerial;
        engine.frameTimeMs=this.lastSubmit===null?null:now-this.lastSubmit;
        // Main-thread cost only, excluding the async transport wait and worker CPU.
        engine.cpuGameMs=null;
        engine.quality.render(this.camera,{now,frameTimeMs:engine.frameTimeMs,fps,timing:{...state.timing,time:state.timing.fixedTime}});
        if(engine.renderer.renderSerial!==serial){this.lastSubmit=now;engine.trackFrameSubmission();engine.frameCount++;this.submitted++;}
    }
    schedule(){
        if(!this.running||this.closed||this.closing)return;
        const handle=requestAnimationFrame(()=>{
            if(this.raf!==handle)return;
            this.raf=null;
            if(!this.running||this.closed||this.closing)return;
            this.rafCallbacks++;
            if(globalThis.document?.hidden){this.visibility();return;}
            const work=this.capture(true);this.inFlight=work;
            work.then(()=>{if(this.inFlight===work)this.inFlight=null;this.schedule();},error=>{if(this.inFlight===work)this.inFlight=null;this.fault(error);});
        });
        this.raf=handle;
    }
    exclusive(operation){
        if(this.closed||this.closing||this.busy)return Promise.reject(Error('Worker scene session unavailable or transitioning'));
        const work=Promise.resolve().then(operation);this.busy=work;
        return work.finally(()=>{if(this.busy===work)this.busy=null;});
    }
    resume(){return this.exclusive(async()=>{
        if(this.running)return;
        if(globalThis.document?.hidden)throw Error('Cannot resume a hidden worker scene');
        if(this.client.remoteInput)void this.engine.input;
        this.clearInput();await this.client.resume();
        if(this.closed||this.closing)return;
        if(globalThis.document?.hidden){await this.client.pause();return;}
        this.lastSubmit=null;this.engine.quality.resetSampling();this.running=true;this.schedule();
    });}
    pause(){return this.exclusive(async()=>{
        this.cancelFrame();this.clearInput();await this.inFlight;
        if(this.closed||this.closing)return;
        await this.client.pause();await this.capture(false,true);
    });}
    step(){return this.exclusive(async()=>{
        if(this.running)throw Error('Pause worker scene before stepping');
        if(globalThis.document?.hidden)throw Error('Cannot step a hidden worker scene');
        await this.client.step();await this.capture(false,true);return this.timing;
    });}
    close(){
        if(this.closePromise)return this.closePromise;
        if(this.closed)return Promise.resolve();
        this.closing=true;this.cancelFrame();this.clearInput();
        return this.closePromise=(async()=>{
            try{await this.busy?.catch(()=>{});await this.inFlight?.catch(()=>{});if(!this.closed)await this.client.close();}
            finally{this.abort();}
        })();
    }
    abort(){
        if(this.closed)return;
        this.closed=true;this.cancelFrame();globalThis.document?.removeEventListener('visibilitychange',this.visibility);
        try{this.clearInput();this.client.dispose();}finally{
            try{this.projection.dispose();}finally{this.buffer=null;this.camera=null;if(this.engine._workerScene===this)this.engine._workerScene=null;}
        }
    }
    fault(error){if(this.closed||this.closing)return;try{this.abort();}finally{this.engine.onError(error);}}
    report(){return {running:this.running,closed:this.closed,samples:this.samples,polls:this.polls,snapshotBytes:this.snapshotBytes,published:this.published,interpolatedRigs:this.interpolatedRigs,interpolatedSamples:this.interpolatedSamples,inputSamples:this.inputSamples,rafCallbacks:this.rafCallbacks,pacingSkips:this.pacingSkips,presentationSkips:this.presentationSkips,submitted:this.submitted,timing:this.timing};}
}
