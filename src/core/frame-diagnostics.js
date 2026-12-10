// Optional live diagnostics. No extra rAF, timers, GPU queries or waits.
// Lifetime counters plus bounded rare-event records, not display timestamps.
export class FrameDiagnostics {
    constructor(limit=64){
        if(!Number.isInteger(limit)||limit<1||limit>512)throw Error('Invalid diagnostics limit');
        this.limit=limit;this.reset();this.active=false;this.observer=null;this.support='none';
    }
    reset(){
        this.events=[];this.browser=[];this.marks=[];this.callbacks=0;this.renders=0;this.movingFrames=0;
        this.callbackOver25=0;this.callbackOver50=0;this.renderOverBudget=0;this.renderOver50=0;this.movingOverBudget=0;
        this.maxCallbackGap=0;this.maxStampGap=0;this.maxRenderGap=0;this.maxTickMs=0;this.maxHudMs=0;this.maxStreamingMs=0;this.hudUpdates=0;this.browserCount=0;this.browserObserverCalls=0;this.browserObserverTotalMs=0;this.browserObserverMaxMs=0;this.rebase();
    }
    rebase(){this.entry=this.stamp=this.renderEntry=this.renderStamp=this.target=this.previousVersion=this.previousCamera=null;this.previousWork=0;this.previousHUD=0;this.previousStreaming=0;this.hudMs=0;this.streamingMs=0;this.previousShadowDraws=null;this.previousDraws=null;this.previousSerial=null;this.lastCallbackGap=this.lastStampGap=this.lastRenderGap=this.lastMoving=this.lastGpuMs=this.lastGpuAt=this.lastGpuFrame=null;}
    push(list,event){if(list.length===this.limit)list.shift();list.push(event);}
    start(now=performance.now(),{deferBrowser=false}={}){
        if(this.active)return;this.rebase();this.active=true;this.since=now;this.support='none';this.deferredBrowser=null;
        const P=globalThis.PerformanceObserver,types=P?.supportedEntryTypes??[];
        const type=types.includes('long-animation-frame')?'long-animation-frame':types.includes('longtask')?'longtask':null;
        if(type&&deferBrowser){this.deferredBrowser=type;return;}
        if(type){try{this.observer=new P(list=>{
            const start=performance.now();this.capture(list.getEntries());const elapsed=performance.now()-start;
            this.browserObserverCalls++;this.browserObserverTotalMs+=elapsed;this.browserObserverMaxMs=Math.max(this.browserObserverMaxMs,elapsed);
        });this.observer.observe({type});this.support=type;}catch{this.observer?.disconnect();this.observer=null;}}
    }
    capture(entries){
        if(!this.active)return;
        for(const e of entries){
            if(e.startTime<this.since||e.duration<50)continue;
            this.browserCount++;
            // Native script attribution can materialize an entire array of host
            // objects. Retain only the existing bounded ring of entries here;
            // read attribution on demand, outside the observer callback.
            this.push(this.browser,e);
        }
    }
    browserRecords(){
        for(let i=0;i<this.browser.length;i++){
            const e=this.browser[i];
            if(e.entryType===undefined)continue; // Already materialized by a previous report.
            const scripts=e.scripts??[],records=[];
            for(let j=0;j<Math.min(scripts.length,8);j++){
                const s=scripts[j];records.push({source:s.sourceURL??'',function:s.sourceFunctionName??'',invoker:s.invoker??'',duration:s.duration,layout:s.forcedStyleAndLayoutDuration??null});
            }
            this.browser[i]={type:e.entryType,start:e.startTime,duration:e.duration,blocking:e.blockingDuration??null,renderStart:e.renderStart??null,styleAndLayoutStart:e.styleAndLayoutStart??null,firstUIEventTimestamp:e.firstUIEventTimestamp??null,scripts:records};
        }
        return this.browser.slice();
    }
    stop(){
        if(this.deferredBrowser){
            // Buffered LoAF retrieval happens only after the measured operation.
            // Browser retention is bounded and may omit older entries.
            let observer;
            try{observer=new globalThis.PerformanceObserver(()=>{});observer.observe({type:this.deferredBrowser,buffered:true});this.capture(observer.takeRecords());this.support=this.deferredBrowser;}
            catch{this.support='none';}
            finally{observer?.disconnect();this.deferredBrowser=null;}
        }
        if(this.observer){this.capture(this.observer.takeRecords());this.observer.disconnect();this.observer=null;}this.active=false;this.rebase();}
    begin(stamp,entry){
        if(!this.active)return;
        this.callbacks++;this.hudMs=0;this.streamingMs=0;
        if(this.entry!==null){const gap=entry-this.entry,stampGap=stamp-this.stamp;this.lastCallbackGap=gap;this.lastStampGap=stampGap;this.maxCallbackGap=Math.max(this.maxCallbackGap,gap);this.maxStampGap=Math.max(this.maxStampGap,stampGap);if(gap>25)this.callbackOver25++;if(gap>50)this.callbackOver50++;if(gap>25)this.push(this.events,{type:'callbackGap',at:entry,gap,stampGap,previousTickMs:this.previousWork,previousHudMs:this.previousHUD,previousStreamingMs:this.previousStreaming,previousRenderFrame:this.previousSerial,previousShadowDrawCalls:this.previousShadowDraws,previousDrawCalls:this.previousDraws});}
        this.entry=entry;this.stamp=stamp;
    }
    rendered(camera,fps,stats,serial){
        if(!this.active)return;
        const target=fps>0?1000/fps:null,version=camera.transform.version,moving=this.previousCamera===camera&&this.previousVersion!==version;
        this.renders++;this.lastMoving=moving;this.lastRenderGap=null;const gpu=stats.gpuTiming;this.lastGpuMs=gpu?.gpuMs??null;this.lastGpuAt=gpu?.timestamp??null;this.lastGpuFrame=gpu?.frame??null;if(moving)this.movingFrames++;
        if(this.renderEntry!==null&&target===this.target){const gap=this.entry-this.renderEntry,stampGap=this.stamp-this.renderStamp;this.lastRenderGap=gap;this.maxRenderGap=Math.max(this.maxRenderGap,gap);const late=target!==null&&gap>target*1.5;if(late){this.renderOverBudget++;if(moving)this.movingOverBudget++;}if(gap>50)this.renderOver50++;
            if(late||gap>50){const g=stats.gpuTiming;this.push(this.events,{type:'renderGap',at:this.entry,frame:serial,gap,stampGap,target,moving,previousTickMs:this.previousWork,previousHudMs:this.previousHUD,previousStreamingMs:this.previousStreaming,previousRenderFrame:this.previousSerial,previousShadowDrawCalls:this.previousShadowDraws,previousDrawCalls:this.previousDraws,gpuSampleMs:g?.gpuMs??null,gpuSampleAgeMs:g?this.entry-g.timestamp:null,gpuSampleFrame:g?.frame??null,currentShadowDrawCalls:stats.shadowDrawCalls??0});}}
        this.renderEntry=this.entry;this.renderStamp=this.stamp;this.target=target;this.previousVersion=version;this.previousCamera=camera;this.previousSerial=serial;this.previousShadowDraws=stats.shadowDrawCalls??0;this.previousDraws=stats.drawCalls??0;
    }
    hud(ms){if(this.active){this.hudMs+=ms;this.hudUpdates++;this.maxHudMs=Math.max(this.maxHudMs,ms);}}
    streaming(ms){if(this.active){this.streamingMs+=ms;this.maxStreamingMs=Math.max(this.maxStreamingMs,ms);}}
    end(now){if(this.active&&this.entry!==null){this.previousWork=Math.max(0,now-this.entry);this.previousHUD=this.hudMs;this.previousStreaming=this.streamingMs;this.maxTickMs=Math.max(this.maxTickMs,this.previousWork);}}
    mark(now=performance.now()){if(this.active)this.push(this.marks,{at:now,callbacks:this.callbacks,renders:this.renders,lastFrame:this.previousSerial,lastRenderAgeMs:this.renderEntry===null?null:now-this.renderEntry,lastCallbackGapMs:this.lastCallbackGap,lastStampGapMs:this.lastStampGap,lastRenderGapMs:this.lastRenderGap,lastMoving:this.lastMoving,lastTickMs:this.previousWork,lastHudMs:this.previousHUD,lastStreamingMs:this.previousStreaming,lastShadowDrawCalls:this.previousShadowDraws,lastDrawCalls:this.previousDraws,gpuSampleMs:this.lastGpuMs,gpuSampleAgeMs:this.lastGpuAt===null?null:now-this.lastGpuAt,gpuSampleFrame:this.lastGpuFrame});}
    report(){if(this.observer)this.capture(this.observer.takeRecords());return {mode:'Live lifetime callback entry and engine render cadence; not physical presentation or causal GPU attribution',active:this.active,browserSupport:this.support,callbacks:this.callbacks,renders:this.renders,movingFrames:this.movingFrames,callbackOver25:this.callbackOver25,callbackOver50:this.callbackOver50,renderOverBudget:this.renderOverBudget,renderOver50:this.renderOver50,movingOverBudget:this.movingOverBudget,maxCallbackGap:this.maxCallbackGap,maxStampGap:this.maxStampGap,maxRenderGap:this.maxRenderGap,maxTickMs:this.maxTickMs,maxHudMs:this.maxHudMs,maxStreamingMs:this.maxStreamingMs,hudUpdates:this.hudUpdates,browserCount:this.browserCount,browserObserverCost:{count:this.browserObserverCalls,totalMs:this.browserObserverTotalMs,maxMs:this.browserObserverMaxMs},events:this.events.slice(),browser:this.browserRecords(),marks:this.marks.slice()};}
}
