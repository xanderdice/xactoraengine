// A real browser task boundary, shared by cooperative loading and startup.
export const yieldToTask=()=>globalThis.scheduler?.postTask?globalThis.scheduler.postTask(()=>{}):new Promise(resolve=>setTimeout(resolve,0));
// Import transfers use the same feedback; alignment and limits remain caller-owned.
export function adaptTransferBand(band,ms,budget,min,max){
    const before=band.bytes;
    if(ms>budget){band.bytes=Math.min(before,Math.max(min,Math.floor(before/2)));band.fast=0;}
    else if(ms<budget/4&&++band.fast>=8){band.bytes=Math.max(before,Math.min(max,before*2));band.fast=0;}
    else if(ms>=budget/4)band.fast=0;
    return band.bytes-before;
}
// Import work runs in bounded cooperative slices when the engine is presenting.
// Yield to a real task (not just a resolved Promise, which can starve rAF).
export class CooperativeWork {
    constructor(engine, {now=()=>performance.now(), yieldTask=()=>globalThis.scheduler?.yield?globalThis.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0)), normalYieldTask=yieldToTask}={}) {
        this.engine=engine;this.controller=new AbortController();this.signal=this.controller.signal;this.now=now;this.yieldTask=yieldTask;this.normalYieldTask=normalYieldTask;this.geometryPreparation={sourceBytes:0,viewBytes:0,copiedBytes:0,maxCopyBytes:0,decodedAllocationBytes:0,decodedAvoidedBytes:0,reductions:0,growths:0,uploadWrites:0,uploadMaxWriteBytes:0,uploadMinWriteBytes:0,uploadReductions:0,uploadGrowths:0,uploadMaxWriteMs:0};
        this.inputReserved=0;this.peakInputReserved=0;this.decodedBytes=0;this.decodedReserved=0;this.peakDecodedReserved=0;this.started=now();this.sliceMs=0;this.maxSliceMs=0;this.yields=0;this.stages={};this.waits={};this.activeWait=null;this.slowOperations=[];this.slowOperationsDropped=0;this.frameIntervals=0;this.maxFrameIntervalMs=0;this.framesOverBudget=0;this.textureTransfers={rgbaWrites:0,rgbaMaxWriteBytes:0,rgbaMinWriteBytes:0,rgbaReductions:0,rgbaGrowths:0,rasterScratchBytes:0,rasterScratchReads:0,diskScratchBytes:0,diskScratchReads:0,diskWrites:0,diskMaxWriteBytes:0,diskMinWriteBytes:0,diskReductions:0,diskGrowths:0,ktxWrites:0,ktxMaxWriteBytes:0,ktxMinWriteBytes:0,ktxReductions:0,ktxGrowths:0};this.texturePreparation={rasterSlowHandoffs:0,rasterHandoffMs:0,workerReceiveMaxMs:0,workerLifetimePostMessageMaxMs:0,workerLifetimeCreateMaxMs:0,hashWorkerJobs:0,hashDirectJobs:0,hashBudgetFallbacks:0,hashCopyBytes:0,reusedSources:0,workerJobs:0,workerFailures:0,cooperativeJobs:0,workerMs:0,waitMs:0,transferredBytes:0};
    }
    get budgetMs(){return Math.min(4,1000/(this.engine.presentationFPS||60)*.2);}
    adjustInputBytes(delta){
        this.engine.renderer?.resourcePolicy?.adjustImportBytes(delta);
        this.inputReserved+=delta;this.peakInputReserved=Math.max(this.peakInputReserved,this.inputReserved);
    }
    releaseInput(){if(this.inputReserved)this.adjustInputBytes(-this.inputReserved);}
    // Geometry and retained data stay charged; explicitly scoped temporary images can be released.
    reserveDecoded(bytes){
        this.check();
        this.engine.renderer?.resourcePolicy?.adjustImportBytes(bytes,true);
        this.decodedBytes+=bytes;this.decodedReserved+=bytes;this.peakDecodedReserved=Math.max(this.peakDecodedReserved,this.decodedReserved);
    }
    releaseDecoded(bytes=this.decodedReserved){if(!Number.isSafeInteger(bytes)||bytes<0||bytes>this.decodedReserved)throw Error('Invalid decoded release');if(bytes){this.engine.renderer?.resourcePolicy?.adjustImportBytes(-bytes,true);this.decodedReserved-=bytes;}}
    abort(reason){this.controller.abort(reason);}
    check(){if(this.engine.disposed||this.engine.renderer?.disposed)throw Error('Asset import aborted: engine disposed');if(this.engine.deviceLoss)throw this.engine.deviceLoss;this.signal.throwIfAborted();}
    run(stage,fn){this.check();const start=this.now();try{return fn();}finally{const endedAt=this.now(),ms=endedAt-start,s=this.stages[stage]??(this.stages[stage]={calls:0,totalMs:0,maxMs:0});s.calls++;s.totalMs+=ms;s.maxMs=Math.max(s.maxMs,ms);this.lastOperation={stage,ms,startedAt:start,endedAt};if(ms>=8){if(this.slowOperations.length===32){this.slowOperations.shift();this.slowOperationsDropped++;}this.slowOperations.push(this.lastOperation);}if(!this.maxOperation||ms>this.maxOperation.ms)this.maxOperation=this.lastOperation;this.sliceMs+=ms;this.maxSliceMs=Math.max(this.maxSliceMs,this.sliceMs);}}
    async wait(stage,fn,check=true){
        if(check){this.check();if(this.sliceMs>=this.budgetMs)await this.checkpoint(true);}
        const start=this.now(),outer=this.activeWait;this.activeWait={stage,startedAt:start};
        try{return await (check?this.run(stage+'Start',fn):fn());}finally{const endedAt=this.now(),ms=endedAt-start,s=this.waits[stage]??(this.waits[stage]={calls:0,totalMs:0,maxMs:0});s.calls++;s.totalMs+=ms;s.maxMs=Math.max(s.maxMs,ms);this.lastWait={stage,ms,startedAt:start,endedAt};this.activeWait=outer;}
    }
    checkpoint(force=false,normalPriority=false){
        this.check();if(!force&&this.sliceMs<this.budgetMs)return null;
        const presenting=this.engine.running||this.engine._workerScene?.running,visibleUI=globalThis.document&&!globalThis.document.hidden;
        // Stopping the simulation does not stop editor rendering. Retain real
        // task boundaries for a visible UI even when the engine is paused.
        if(!force&&!presenting&&!visibleUI){this.sliceMs=0;return null;}
        this.yields++;return (normalPriority||!presenting&&visibleUI?this.normalYieldTask():this.yieldTask()).then(()=>{this.sliceMs=0;this.check();});
    }
    async iterate(stage,iterator){for(;;){const result=this.run(stage,()=>iterator.next());if(result.done)return result.value;const pending=this.checkpoint();if(pending)await pending;}}
    observeFrame(dt){if(dt<=0)return;const ms=dt*1000;this.frameIntervals++;this.maxFrameIntervalMs=Math.max(this.maxFrameIntervalMs,ms);if(ms>1000/(this.engine.presentationFPS||60)*1.5)this.framesOverBudget++;}
    report(){return {mode:'cooperative CPU work; individual operations may exceed budget',budgetMs:this.budgetMs,...(this.assetInput?{assetInput:{...this.assetInput}}:{}),...(this.assetRangeInput?{assetRangeInput:{...this.assetRangeInput}}:{}),...(this.input?{input:{...this.input,decodedBytes:this.decodedBytes,peakInputReserved:this.peakInputReserved,peakDecodedReserved:this.peakDecodedReserved}}:{}),elapsedMs:this.now()-this.started,yields:this.yields,maxSliceMs:this.maxSliceMs,maxOperation:this.maxOperation??null,slowOperations:this.slowOperations.slice(),slowOperationsDropped:this.slowOperationsDropped,waits:{...this.waits},frameIntervals:this.frameIntervals,maxFrameIntervalMs:this.maxFrameIntervalMs,framesOverBudget:this.framesOverBudget,geometryPreparation:{...this.geometryPreparation},texturePreparation:{...this.texturePreparation},textureTransfers:{...this.textureTransfers,...(this.textureTransfers.bc7?{bc7:{...this.textureTransfers.bc7,worstMap:this.textureTransfers.bc7.worstMap?{...this.textureTransfers.bc7.worstMap}:null}}:{})},stages:Object.fromEntries(Object.entries(this.stages).map(([k,v])=>[k,{...v}]))};}
}
