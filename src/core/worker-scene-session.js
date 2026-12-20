import {simulationSystems} from './simulation-step.js';
import {applySceneSettings,applyValidatedSceneSettings,sceneSettings,validateSceneSettingsAssets} from './scene-settings.js';
import {SimulationWorker} from './simulation-worker.js';
import {createWorkerScenePresentation} from './scene.js';
import {validGuid} from './world.js';
import {preparePresentation,submitPresentation,updateUnscaledSystems,needsPresentationRetirement} from './frame-presentation.js';

// Gameplay execution of a compatible scene. The Worker is the only simulation
// owner; rAF schedules input/presentation, never advances a simulation Clock.
export class WorkerSceneSession {
    static async open(engine,scene,{assets,moduleURL,scriptEntries,remoteInput=false,interpolatePhysics=false,morph=false,interpolatePoses=false,remoteAudio=false,prefabs=[],deferredPrefabs=[],preparePrefab=null,systems:systemOptions,runtimePolicy=engine.simulationConfig.runtimePolicy}={}){
        const systems=simulationSystems(systemOptions);
        let projection,client,session,physicsAdmission;
        const settings=sceneSettings(scene.settings);if(engine.renderer?.environment)validateSceneSettingsAssets(settings,assets);
        try{
            if(deferredPrefabs.length&&typeof preparePrefab!=='function')throw Error('Deferred prefab loader required');
            projection=createWorkerScenePresentation(engine.renderer,scene,{assets,remoteInput,interpolatePhysics,morph,interpolatePoses,remoteAudio,prefabs,deferredPrefabs});
            const clock=engine.simulationConfig,renderer=engine.renderer;
            if(renderer.world.components.get('particleSystem')?.size||renderer.world.components.get('volumeEffect')?.size)await renderer.particles.init();
            physicsAdmission=systems.physics?renderer.resourcePolicy?.openPhysicsAdmission?.(globalThis.navigator?.hardwareConcurrency,(renderer.assetJobs?.active??0)+(renderer.lodJobs?.active??0)):undefined;
            client=await SimulationWorker.openScene(projection.simulationDocument,{moduleURL,startPaused:true,clock:{fixedHz:clock.fixedHz,scriptHz:engine.scriptHz,maxSteps:clock.maxSteps,maxDebt:clock.maxDebt,timeScale:clock.timeScale,runtimePolicy},simulation:{...projection.simulationOptions,floatingOrigin:engine.floatingOriginOverride,projectChunkSize:renderer.projectChunkSize,systems,...(scriptEntries?{scriptEntries}:{}),animationPreset:renderer.resourcePolicy?.plan?.animationPreset,...(physicsAdmission?{parallelContactAdmission:physicsAdmission}:{})}});
            if(engine.disposed||engine.deviceLoss||engine._workerSceneOpening?.cancelled)throw Error('Worker scene opening cancelled');
            session=new WorkerSceneSession(engine,client,projection,preparePrefab,deferredPrefabs);session.physicsAdmission=physicsAdmission;session.runtimePolicy=runtimePolicy;session.systems=systems;session.settingsAssets=assets;
            engine.renderer?.occlusion?.setScene?.(scene.root);
            if(scene.settings||engine.renderer?.occlusion?.configure)applyValidatedSceneSettings(engine,settings,assets);
            await session.initialize();
            if(engine.disposed||engine.deviceLoss||engine._workerSceneOpening?.cancelled)throw Error('Worker scene opening cancelled');
            return session;
        }catch(error){
            engine.renderer.resourcePolicy?.closePhysicsAdmission?.(physicsAdmission);
            if(session){session.abort();await session.close();}else{try{if(client)await client.close();}finally{projection?.dispose({terminal:!!(engine.deviceLoss||engine.disposed),onError:error=>engine.onError(error)});}}
            throw error;
        }
    }
    constructor(engine,client,projection,preparePrefab=null,deferredPrefabs=[]){
        this.engine=engine;
        this.runtimePolicy=engine.simulationConfig.runtimePolicy;
        this.client=client;
        this.projection=projection;
        this.preparePrefab=preparePrefab;
        this.deferredPrefabs=deferredPrefabs.length?new Set(deferredPrefabs):null;
        this.prefabLoad=null;
        this.inspection=null;
        this.audioAbort=null;
        this.audioSequence=0;
        this.topologyRevisions=0;
        this.renderedTopologyRevision=0;
        this.retiredMirrors=0;
        this.running=false;
        this.closed=false;
        this.closing=false;
        this.busy=null;
        this.inFlight=null;
        this.raf=null;
        this.lastOpportunity=null;
        this.lastPresentedFixedTime=0;
        this.lastPresentedUnscaledTime=0;
        this.timing=null;
        this.observedDebtMax=0;
        this.recoveryLevel=0;
        this.lastCaptureAt=null;
        this.buffer=null;
        this.camera=null;
        this.lastSubmit=null;
        this.nextCaptureAt=null;
        this.pacingFPS=null;
        this.samples=0;
        this.polls=0;
        this.snapshotBytes=0;
        this.wireSnapshotBytes=0;
        this.deltaSnapshots=0;
        this.fullSnapshots=0;
        this.deltaWorkerBytes=0;
        this.published=0;
        this.interpolatedRigs=0;
        this.interpolatedSamples=0;
        this.combinedSamples=0;
        this.submitted=0;
        this.inputSamples=0;
        this.rafCallbacks=0;
        this.pacingSkips=0;
        this.presentationSkips=0;
        this.busyCallbacks=0;
        this.snapshotRoundTripTotalMs=0;
        this.pollRoundTripTotalMs=0;
        this.snapshotPackTotalMs=0;
        this.snapshotReceiveAgeTotalMs=0;
        this.snapshotApplyTotalMs=0;
        this.snapshotSubmitAgeTotalMs=0;
        this.visibility=()=>{
            if(!globalThis.document?.hidden||!this.running)return;
            void this.pause({when:()=>globalThis.document?.hidden===true}).catch(error=>this.fault(error));
        };
    }
    updateAudio(state,live){
        const engine=this.engine;
        if(this.projection.applyAudio){
            for(const a of this.projection.applyAudio(state.audio)){engine.audio.cancelPendingClip(a);engine.audio.stop(a);}
            if(state.audioCommands!==undefined){
                const {sequence,commands}=state.audioCommands;
                if(sequence!==this.audioSequence+1||!Array.isArray(commands)||!commands.length)throw Error('Invalid worker audio command sequence');
                if(this.systems?.audio!==false)engine.audio.acceptClipCommands(commands,true);this.audioSequence=sequence;
            }
            engine.audio.update({allowPlayback:live&&this.running&&this.systems?.audio!==false});
        }
    }
    async initialize(){
        this.projection.bindTargets(this.client.targets,this.client.poses,this.client.morphs);
        if(this.projection.audioMatrices)this.engine.audio.remoteMatrices=this.projection.audioMatrices;
        await this.capture(false,true);
        globalThis.document?.addEventListener('visibilitychange',this.visibility);
    }
    clearInput(){this.engine._input?.exitPointerLock?.();this.engine._input?.clear();}
    cancelFrame(){if(this.inspection){this.inspection.reject(Error('Worker inspection cancelled'));this.inspection=null;}this.audioAbort?.abort();this.audioAbort=null;if(this.projection.applyAudio)this.engine.audio.cancelClipCommands();this.running=false;if(this.raf!==null)globalThis.cancelAnimationFrame(this.raf);this.raf=null;}
    beginPrefabLoad(id){
        if(!this.deferredPrefabs?.has(id)||this.prefabLoad)throw Error('Unexpected Worker prefab request');
        const job=this.prefabLoad={id,controller:new AbortController(),done:false};
        // Import is owned by main; the fixed Worker continues while this is pending.
        job.promise=Promise.resolve().then(()=>this.preparePrefab(id,job.controller.signal)).then(prepared=>{job.prepared=prepared;},error=>{job.error=error;}).finally(()=>{job.done=true;});
    }
    async flushPrefabLoad(){
        const job=this.prefabLoad;
        if(!job?.done||this.closing||this.closed)return;
        try{
            if(job.error)throw job.error;
            const {document,rollback}=job.prepared;
            const staged=this.projection.stagePrefab(document);
            await this.client.request('registerPrefab',{prefab:job.id,document,renderAssets:staged.renderAssets,models:staged.models});
            staged.commit();this.deferredPrefabs.delete(job.id);
        }catch(error){
            await job.prepared?.rollback?.();
            if(!this.closing&&!this.closed)await this.client.request('prefabFailed',{prefab:job.id,error:String(error.message??error).slice(0,512)});
        }finally{if(this.prefabLoad===job)this.prefabLoad=null;}
    }
    finishPrefabLoad({cancelPending=false}={}){return this.exclusive(async()=>{
        if(this.running)throw Error('Pause worker scene before draining prefab preparation');
        const job=this.prefabLoad;
        if(cancelPending&&job&&!job.done){
            await this.cancelPrefabLoad();
            if(!this.closed&&!this.closing)await this.client.request('cancelPrefab',{prefab:job.id});
        }else{await job?.promise;await this.flushPrefabLoad();}
    });}
    async cancelPrefabLoad(){
        const job=this.prefabLoad;if(!job)return;
        job.controller.abort();await job.promise;
        if(this.prefabLoad===job){this.prefabLoad=null;await job.prepared?.rollback?.();}
    }
    async capture(live,force=false,opportunity=performance.now()){
        if(this.prefabLoad?.done)await this.flushPrefabLoad();
        const engine=this.engine,fps=engine.presentationFPS,interval=fps?1000/fps:0;
        if(this.physicsAdmission)engine.renderer.resourcePolicy.refreshPhysicsAdmission((engine.renderer.assetJobs?.active??0)+(engine.renderer.lodJobs?.active??0));
        const input=live&&this.client.remoteInput?engine.input:null;
        // Admission precedes packing. A skipped image needs only an input/timing
        // exchange; leave the reusable transfer buffer on this side.
        // Presentation phase is anchored to the rAF opportunity, not to the
        // completion of transport or encoding. Keep early-refresh credit as
        // Clock does, but never advance the authoritative simulation here.
        if(this.pacingFPS!==fps||this.nextCaptureAt===null||force){this.pacingFPS=fps;this.nextCaptureAt=opportunity;}
        const bestEffort=this.runtimePolicy==='best-effort';
        const tolerance=bestEffort?1e-6:Math.min(2,interval*.15);
        const pacing=!force&&interval>0&&opportunity+tolerance<this.nextCaptureAt;
        if(!pacing&&interval>0)this.nextCaptureAt+=(Math.floor((opportunity+tolerance-this.nextCaptureAt)/interval)+1)*interval;
        // A lagging simulation owns the CPU budget. Preserve normal input/audio
        // polling, but temporarily reduce expensive visual transfers.
        const recoveryInterval=this.recoveryLevel?1000/(this.recoveryLevel===2?15:30):0;
        const recovering=!bestEffort&&!!this.recoveryLevel&&live&&!force&&!pacing&&this.lastCaptureAt!==null&&opportunity+tolerance<this.lastCaptureAt+recoveryInterval;
        const admit=!globalThis.document?.hidden&&!pacing&&!recovering&&engine.canSubmitFrame();
        if(recovering)engine._cpuRecoverySkips=(engine._cpuRecoverySkips??0)+1;
        if(!force&&pacing)this.pacingSkips++;else if(!force&&!admit)this.presentationSkips++;
        const capture=force||admit;
        if(capture&&live)this.lastCaptureAt=opportunity;
        const requestedAt=performance.now();
        const state=await this.client.exchange(this.buffer,{input,capture,visual:capture&&live&&this.client.interpolatePhysics,delta:true});
        const receivedAt=performance.now();
        if(this.closed||this.closing)return;
        const previousTiming=this.timing;
        this.timing=state.timing;
        if(Number.isFinite(state.timing.physicsDebt))this.observedDebtMax=Math.max(this.observedDebtMax,state.timing.physicsDebt);
        if(bestEffort)this.recoveryLevel=0;
        if(live&&!bestEffort){
            const {physicsDebt:debt,fixedHz:hz,budgetLimitedTicks:limited}=state.timing;
            if(Number.isFinite(debt)&&Number.isFinite(hz)&&hz>0){
                const steps=debt*hz;
                if(steps<=1)this.recoveryLevel=0;
                else if(steps>=8)this.recoveryLevel=2;
                else if(this.recoveryLevel===2&&steps<=2)this.recoveryLevel=1;
                else if(steps>=2&&(this.recoveryLevel||limited>(previousTiming?.budgetLimitedTicks??0)))this.recoveryLevel=Math.max(1,this.recoveryLevel);
            }
        }
        this.physicsParallel=state.physicsParallel??null;if(input)this.inputSamples++;
        if(state.prefabRequest!==undefined)this.beginPrefabLoad(state.prefabRequest);
        if(state.settings)applySceneSettings(engine,state.settings,this.settingsAssets);
        this.retiredMirrors+=this.projection.reconcileTopology(state,{onRemove:a=>{engine.audio.cancelPendingClip(a);engine.audio.stop(a);},onError:error=>this.fault(error)});
        this.topologyRevisions=state.topologyRevision;
        const publish=capture&&(force||this.running&&!globalThis.document?.hidden);
        if(!publish){
            this.projection.syncOrigin?.(state);
            this.updateAudio(state,live);
        }
        if(!capture){this.polls++;this.pollRoundTripTotalMs+=receivedAt-requestedAt;return;}
        this.snapshotRoundTripTotalMs+=receivedAt-requestedAt;
        this.snapshotPackTotalMs+=state.packMs;
        this.snapshotReceiveAgeTotalMs+=Math.max(0,performance.timeOrigin+receivedAt-state.capturedAt);
        this.buffer = state.buffer;
        this.samples++;
        this.snapshotBytes += state.buffer.byteLength;
        this.wireSnapshotBytes += state.wireBytes ?? state.buffer.byteLength;
        if (state.snapshotEncoding === 'delta') this.deltaSnapshots++;
        else this.fullSnapshots++;
        this.deltaWorkerBytes = state.deltaWorkerBytes ?? 0;
        if(!publish)return;
        if(live&&this.projection.applyAndSample){
            const alpha=state.visual?state.alpha:Math.min(1,Math.max(0,state.timing.physicsDebt*this.client.fixedHz));
            const sample=this.projection.applyAndSample(state,alpha);this.camera=sample.camera;this.combinedSamples++;
            if(sample.interpolatedRigs){this.interpolatedRigs+=sample.interpolatedRigs;this.interpolatedSamples++;}
        }else this.camera=this.projection.apply(state);
        this.updateAudio(state,live);
        this.published++;
        const now=performance.now();this.snapshotApplyTotalMs+=now-receivedAt;
        if(!this.camera||!admit||globalThis.document?.hidden)return;
        // Worker reports contain cumulative Clock times, not presentation deltas.
        // Polls and skipped frames must not consume elapsed presentation time.
        const {fixedTime,unscaledTime}=state.timing;
        if(!Number.isFinite(fixedTime)||!Number.isFinite(unscaledTime)||fixedTime<this.lastPresentedFixedTime||unscaledTime<this.lastPresentedUnscaledTime)throw Error('Invalid Worker presentation time');
        const fixedHz=state.timing.fixedHz??this.client.fixedHz;
        const timing={...state.timing,time:fixedTime,deltaTime:fixedTime-this.lastPresentedFixedTime,unscaledDeltaTime:unscaledTime-this.lastPresentedUnscaledTime,
            fixedDeltaTime:1/fixedHz,isFixed:false,alpha:state.visual?state.alpha:Math.min(1,Math.max(0,(state.timing.physicsDebt??0)*fixedHz))};
        const frameTimeMs=this.lastSubmit===null?null:now-this.lastSubmit;
        const streaming=engine.visualStreaming?.enabled||engine.staticStreaming?.sources?.size>0;
        const render=()=>{
            preparePresentation(engine,timing);
            // The accepted simulation camera drives the existing shared visual
            // planner; its cells and all GPU resources remain main-owned.
            if(streaming)engine.updateStreaming(this.camera);
            // Measure main-thread apply, preparation and streaming only. Transport
            // wait and Worker CPU remain separate telemetry.
            const mainGameMs=performance.now()-receivedAt;
            if(submitPresentation(engine,this.camera,timing,now,frameTimeMs,mainGameMs)){
                this.lastPresentedFixedTime=fixedTime;this.lastPresentedUnscaledTime=unscaledTime;this.renderedTopologyRevision=this.topologyRevisions;this.lastSubmit=now;this.snapshotSubmitAgeTotalMs+=Math.max(0,performance.timeOrigin+performance.now()-state.capturedAt);this.submitted++;
            }
            if(!this.running)engine.renderer.environment?.pauseVideos?.();
        };
        // Enabling a freshly published mirror may grow an existing batch. Keep
        // replaced buffers alive through the submitted work, just as for removals.
        if(needsPresentationRetirement(engine,this.renderedTopologyRevision!==this.topologyRevisions))engine.renderer.resources.deferReleases(render,error=>this.fault(error));
        else render();
    }
    schedule(){
        if(!this.running||this.closed||this.closing)return;
        const handle=requestAnimationFrame(timestamp=>{
            if(this.raf!==handle)return;
            this.raf=null;
            if(!this.running||this.closed||this.closing)return;
            this.rafCallbacks++;
            if(globalThis.document?.hidden){this.visibility();return;}
            // Keep observing refresh opportunities even while transport is busy.
            // No new exchange, input consumption or queued snapshot until it settles.
            this.schedule();
            const previous=this.lastOpportunity;this.lastOpportunity=timestamp;
            try{if(previous!==null)updateUnscaledSystems(this.engine,Math.max(0,timestamp-previous)/1000);}
            catch(error){this.fault(error);return;}
            if(!this.running||this.closed||this.closing)return;
            if(this.inFlight){this.busyCallbacks++;return;}
            const work=this.inspection?this.capture(true,false,timestamp).then(()=>this.flushInspection()):this.capture(true,false,timestamp);this.inFlight=work;
            work.then(()=>{if(this.inFlight===work)this.inFlight=null;},error=>{if(this.inFlight===work)this.inFlight=null;this.fault(error);});
        });
        this.raf=handle;
    }
    // Explicit single-flight query, independent of visual admission. During
    // live play it runs after the current exchange, never races the transport.
    inspectActant(guid){
        if(!validGuid(guid)||this.closed||this.closing||this.busy||this.inspection)return Promise.reject(Error('Worker inspection unavailable or invalid GUID'));
        if(!this.running)return this.exclusive(()=>this.client.inspectActant(guid));
        return new Promise((resolve,reject)=>{this.inspection={guid,resolve,reject};});
    }
    async editActant(guid,patch){
        const result=await this.editActants([{guid,patch}]);return {fixedFrame:result.fixedFrame,actant:result.actants[0]};
    }
    editActants(entries){return this.exclusive(async()=>{
        if(this.running)throw Error('Pause worker scene before editing a valid Actant');
        const state=await this.client.editActants(entries);
        // One authoritative transaction and one projection, no simulation step.
        try{await this.capture(false,true);}catch(error){this.fault(error);throw error;}
        return state;
    });}
    async flushInspection(){
        const request=this.inspection;
        if(!request||!this.running||this.closed||this.closing)return;
        try{request.resolve(await this.client.inspectActant(request.guid));}
        catch(error){request.reject(error);}
        finally{if(this.inspection===request)this.inspection=null;}
    }
    exclusive(operation){
        if(this.closed||this.closing||this.busy)return Promise.reject(Error('Worker scene session unavailable or transitioning'));
        const work=Promise.resolve().then(operation).finally(()=>{if(this.busy===work)this.busy=null;});
        this.busy=work;return work;
    }
    // Serialize lifecycle requests at the owner, not at the caller. Other
    // authoritative commands retain their fail-fast exclusive contract.
    async transition(operation,when=null){
        while(true){
            if(when&&!when())return;
            if(this.closed||this.closing||this.engine.disposed||this.engine.deviceLoss){
                if(when)return;
                throw this.engine.deviceLoss||Error('Worker scene session unavailable');
            }
            if(this.busy){await this.busy;continue;}
            return this.exclusive(()=>{if(!when||when())return operation();});
        }
    }
    resume({when=null}={}){return this.transition(async()=>{
        if(this.running)return;
        if(globalThis.document?.hidden){if(when)return;throw Error('Cannot resume a hidden worker scene');}
        if(this.client.remoteInput)void this.engine.input;
        this.clearInput();
        if(this.systems?.audio!==false&&this.projection.applyAudio&&this.engine.audio.unlocked&&this.engine.audio.context?.state==='suspended')await this.engine.audio.context.resume();
        try{if(this.prefabLoad?.done)await this.flushPrefabLoad();await this.client.resume();}catch(error){await this.suspendAudio();throw error;}
        if(this.closed||this.closing)return;
        if(globalThis.document?.hidden||when&&!when()){await this.client.pause();await this.suspendAudio();return;}
        if(this.systems?.audio!==false&&this.projection.applyAudio)this.audioAbort=new AbortController();
        this.lastOpportunity=null;this.lastSubmit=null;this.nextCaptureAt=null;this.lastCaptureAt=null;this.recoveryLevel=0;this.observedDebtMax=0;this.engine.quality.resetSampling();this.running=true;this.schedule();
    },when);}
    async suspendAudio(){
        if(this.projection.applyAudio&&this.engine.audio.context?.state==='running')await this.engine.audio.context.suspend();
    }
    pause({when=null}={}){return this.transition(async()=>{
        if(when&&!this.running)return;
        this.cancelFrame();this.clearInput();await this.inFlight;
        if(this.closed||this.closing)return;
        await this.client.pause();await this.suspendAudio();
        await this.capture(false,true);
        if(this.projection.applyAudio)this.engine.audio.cancelClipCommands();
    },when);}
    step(){return this.exclusive(async()=>{
        if(this.running)throw Error('Pause worker scene before stepping');
        if(globalThis.document?.hidden)throw Error('Cannot step a hidden worker scene');
        if(this.prefabLoad?.done)await this.flushPrefabLoad();await this.client.step();await this.capture(false,true);return this.timing;
    });}
    async waitForGPU(){
        if(this.engine.deviceLoss)return false;
        await this.engine.renderer.resources?.waitForRetirements?.();
        if(this.submitted||this.engine._gpuInFlight>0)await this.engine.device?.queue?.onSubmittedWorkDone?.();
        return true;
    }
    close(){
        if(this.closePromise)return this.closePromise;
        // An immediate abort may already have retired buffers. A later close
        // still waits before the caller releases shared scene resources.
        if(this.closed)return this.closePromise=Promise.resolve(this.prefabCleanup).then(()=>this.cancelPrefabLoad()).then(()=>this.waitForGPU()).then(()=>{});
        this.closing=true;this.cancelFrame();this.clearInput();
        // A concurrent finishPrefabLoad may be waiting for owner I/O. Signal
        // cancellation before draining it; rollback still happens after drain.
        this.prefabLoad?.controller.abort();
        return this.closePromise=(async()=>{
            let gpuIdle=false;
            try{await this.busy?.catch(()=>{});await this.inFlight?.catch(()=>{});await this.cancelPrefabLoad();if(!this.closed)await this.client.close();}
            finally{
                try{
                    // Normal scene transitions may release shared package assets next.
                    gpuIdle=await this.waitForGPU();
                }finally{this.abort({gpuIdle});}
            }
        })();
    }
    abort({gpuIdle=false}={}){
        if (this.closed) return;
        this.closed = true;
        this.engine.renderer.resourcePolicy?.closePhysicsAdmission?.(this.physicsAdmission);
        this.physicsAdmission=null;
        this.prefabLoad?.controller.abort();
        if(this.prefabLoad){
            this.prefabCleanup=Promise.allSettled([this.busy,this.inFlight]).then(()=>this.cancelPrefabLoad());
            this.prefabCleanup.catch(error=>{if(!this.engine.deviceLoss&&!this.engine.disposed)this.engine.onError(error);});
        }
        this.cancelFrame();
        this.engine.renderer.environment?.pauseVideos?.();
        globalThis.document?.removeEventListener('visibilitychange',this.visibility);
        try {
            this.clearInput();
            this.client.dispose();
        } finally {
            try {
                try {
                    if (this.projection.audioMatrices) {
                        this.engine.audio.remoteMatrices = null;
                        for (const actant of this.projection.audioMatrices.keys()) {
                            this.engine.audio.stop(actant);
                        }
                    }
                } finally {
                    const engine = this.engine;
                    const stream = engine.visualStreaming;
                    try {
                        if (stream?.enabled) {
                            const clear = () => {
                                stream.disable();
                                if (!engine.renderer.disposed && !engine.disposed && !engine.deviceLoss) {
                                    engine.renderer.rebuild();
                                }
                            };
                            if (gpuIdle || engine.deviceLoss || engine.disposed) {
                                clear();
                            } else {
                                engine.renderer.resources.deferReleases(clear, error => engine.onError(error));
                            }
                        }
                    } finally {
                        this.projection.dispose({
                            gpuIdle,
                            terminal: !!(engine.deviceLoss || engine.disposed),
                            onError: error => {
                                if (!engine.deviceLoss && !engine.disposed) engine.onError(error);
                            }
                        });
                    }
                }
            } finally {
                this.buffer = null;
                this.deltaWorkerBytes = 0;
                this.camera = null;
                if (this.engine._workerScene === this) this.engine._workerScene = null;
            }
        }
    }
    fault(error) {
        if (this.closed || this.closing) return;
        try {
            this.abort();
        } finally {
            this.engine.onError(error);
        }
    }
    report(){
        return {
            runtimePolicy:this.runtimePolicy,
            observedDebtMax:this.observedDebtMax,
            running:this.running,
            closed:this.closed,
            topologyRevision:this.topologyRevisions,
            retiredMirrors:this.retiredMirrors,
            samples:this.samples,
            polls:this.polls,
            snapshotBytes:this.snapshotBytes,
            wireSnapshotBytes:this.wireSnapshotBytes,
            deltaSnapshots:this.deltaSnapshots,
            fullSnapshots:this.fullSnapshots,
            deltaWorkerBytes:this.deltaWorkerBytes,
            published:this.published,
            interpolatedRigs:this.interpolatedRigs,
            interpolatedSamples:this.interpolatedSamples,
            combinedSamples:this.combinedSamples,
            inputSamples:this.inputSamples,
            rafCallbacks:this.rafCallbacks,
            pacingSkips:this.pacingSkips,
            presentationSkips:this.presentationSkips,
            busyCallbacks:this.busyCallbacks,
            recoveryLevel:this.recoveryLevel,
            snapshotRoundTripTotalMs:this.snapshotRoundTripTotalMs,
            pollRoundTripTotalMs:this.pollRoundTripTotalMs,
            snapshotPackTotalMs:this.snapshotPackTotalMs,
            snapshotReceiveAgeTotalMs:this.snapshotReceiveAgeTotalMs,
            snapshotApplyTotalMs:this.snapshotApplyTotalMs,
            snapshotSubmitAgeTotalMs:this.snapshotSubmitAgeTotalMs,
            submitted:this.submitted,
            timing:this.timing,
            physicsParallel:this.physicsParallel??null
        };
    }
}
