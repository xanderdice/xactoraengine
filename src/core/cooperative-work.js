// Import work runs in bounded cooperative slices when the engine is presenting.
// Yield to a real task (not just a resolved Promise, which can starve rAF).
export class CooperativeWork {
    constructor(engine, {now=()=>performance.now(), yieldTask=()=>globalThis.scheduler?.yield?globalThis.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0))}={}) {
        this.engine=engine;this.controller=new AbortController();this.signal=this.controller.signal;this.now=now;this.yieldTask=yieldTask;
        this.inputReserved=0;this.decodedBytes=0;this.decodedReserved=0;this.started=now();this.sliceMs=0;this.maxSliceMs=0;this.yields=0;this.stages={};this.frameIntervals=0;this.maxFrameIntervalMs=0;this.framesOverBudget=0;this.texturePreparation={reusedSources:0,workerJobs:0,workerFailures:0,cooperativeJobs:0,workerMs:0,waitMs:0,transferredBytes:0};
    }
    get budgetMs(){return Math.min(4,1000/(this.engine.clock?.fps||60)*.2);}
    adjustInputBytes(delta){
        this.engine.renderer?.resourcePolicy?.adjustImportBytes(delta);
        this.inputReserved+=delta;
    }
    releaseInput(){if(this.inputReserved)this.adjustInputBytes(-this.inputReserved);}
    // Conservative cumulative charge: retain until import exits, even for temporary arrays.
    reserveDecoded(bytes){
        this.check();
        this.engine.renderer?.resourcePolicy?.adjustImportBytes(bytes,true);
        this.decodedBytes+=bytes;this.decodedReserved+=bytes;
    }
    releaseDecoded(){if(this.decodedReserved){this.engine.renderer?.resourcePolicy?.adjustImportBytes(-this.decodedReserved,true);this.decodedReserved=0;}}
    abort(reason){this.controller.abort(reason);}
    check(){if(this.engine.disposed||this.engine.renderer?.disposed)throw Error('GLB import aborted: engine disposed');if(this.engine.deviceLoss)throw this.engine.deviceLoss;this.signal.throwIfAborted();}
    run(stage,fn){this.check();const start=this.now();try{return fn();}finally{const ms=this.now()-start,s=this.stages[stage]??(this.stages[stage]={calls:0,totalMs:0,maxMs:0});s.calls++;s.totalMs+=ms;s.maxMs=Math.max(s.maxMs,ms);this.sliceMs+=ms;this.maxSliceMs=Math.max(this.maxSliceMs,this.sliceMs);}}
    checkpoint(){this.check();if(this.sliceMs<this.budgetMs)return null;if(!this.engine.running&&!this.engine._workerScene?.running){this.sliceMs=0;return null;}this.yields++;return this.yieldTask().then(()=>{this.sliceMs=0;this.check();});}
    async iterate(stage,iterator){for(;;){const result=this.run(stage,()=>iterator.next());if(result.done)return result.value;const pending=this.checkpoint();if(pending)await pending;}}
    observeFrame(dt){if(dt<=0)return;const ms=dt*1000;this.frameIntervals++;this.maxFrameIntervalMs=Math.max(this.maxFrameIntervalMs,ms);if(ms>1000/(this.engine.clock?.fps||60)*1.5)this.framesOverBudget++;}
    report(){return {mode:'cooperative CPU work; individual operations may exceed budget',budgetMs:this.budgetMs,...(this.input?{input:{...this.input,decodedBytes:this.decodedBytes}}:{}),elapsedMs:this.now()-this.started,yields:this.yields,maxSliceMs:this.maxSliceMs,frameIntervals:this.frameIntervals,maxFrameIntervalMs:this.maxFrameIntervalMs,framesOverBudget:this.framesOverBudget,texturePreparation:{...this.texturePreparation},stages:Object.fromEntries(Object.entries(this.stages).map(([k,v])=>[k,{...v}]))};}
}
