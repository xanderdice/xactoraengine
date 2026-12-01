// Compare regular submissions in the same active viewport. A hidden tab is
// not a valid performance sample, even if it becomes visible before the timer ends.
export async function compareGpuQueue(engine,{scope='same viewport; submission cadence, not display FPS',onProgress=()=>{},captureIntervals=false,visibility=globalThis.document,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
    const initial=engine.framePipelineReport().limit,target=engine.clock.fps,results=[];
    const profile=captureIntervals?engine.renderer.cpuProfiler:null;
    const ownProfile=!!profile&&!profile.enabled;
    let hidden=!!visibility?.hidden;
    const onVisibility=()=>{if(visibility.hidden)hidden=true;};
    const interruption=()=>hidden?'Pestaña oculta':engine.deviceLoss?'Dispositivo GPU perdido':!engine.running?'Viewport detenido':null;
    visibility?.addEventListener('visibilitychange',onVisibility);
    try{
        for(const limit of [2,4,4,2]){
            let reason=interruption();if(reason)return {status:'cancelled',reason,scope,target,results};
            engine.setFrameQueueLimit(limit);onProgress(limit,results.length+1);await wait(500);
            reason=interruption();if(reason)return {status:'cancelled',reason,scope,target,results};
            if(ownProfile)profile.configure(true);
            const before=engine.framePipelineReport(),start=performance.now();await wait(2000);
            reason=interruption();if(reason)return {status:'cancelled',reason,scope,target,results};
            const after=engine.framePipelineReport(),seconds=(performance.now()-start)/1000;
            const frames=after.submitted-before.submitted,completed=after.completed-before.completed;
            const intervals=ownProfile?profile.report().metrics?.frameIntervalMs:null;
            if(ownProfile)profile.configure(false);
            results.push({limit,seconds,frames,fps:frames/seconds,queueSkips:after.skipped-before.skipped,cpuRecoverySkips:after.cpuRecoverySkips-before.cpuRecoverySkips,rafCallbacks:after.rafCallbacks-before.rafCallbacks,pacingSkips:after.pacingSkips-before.pacingSkips,fenceMeanMs:completed?(after.fenceTotalMs-before.fenceTotalMs)/completed:null,frameIntervalsMs:intervals});
        }
        return {status:results.every(r=>r.frames>0)?'completed':'unavailable',scope,target,results};
    }finally{
        visibility?.removeEventListener('visibilitychange',onVisibility);
        if(ownProfile&&profile.enabled)profile.configure(false);
        engine.setFrameQueueLimit(initial);
    }
}
