const DEFAULT_SAMPLE_INTERVAL_MS=100;
const COLD_IMPORT_SAMPLE_INTERVAL_MS=250;
const MAX_MEMORY_SAMPLES=600;
const MEMORY_FIELDS=['audioPCMBytes','environmentIBLCPUBytes','environmentHDRSourceCPUBytes','workerSnapshotMainBytes','workerDeltaLastReportedBytes','workerTimingBufferBytes','workerSnapshotRetainedBytes','workerPhysicsGridRangeBytes','workerAnimationFrameAssetBytes','workerAnimationFramePoseBytes','workerPhysicsAuxSharedBytes','workerPhysicsAuxScratchBytes','animationFrameAssetBytes','animationFramePoseBytes','skinPaletteScratchBytes','physicsGridRangeBytes','activeGLBImports','resourceWorkerJobs','lodWorkerJobs'];

// Samples after import cleanup, outside performance windows. No GC intervention.
export async function observeMemoryRelease(engine,{offsetsMs=[0,1000,5000,10000,30000,60000],now=()=>performance.now(),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onProgress=()=>{},check=()=>{}}={}){
    const start=now(),samples=[];
    for(const targetMs of offsetsMs){
        check();onProgress(targetMs);const remaining=targetMs-(now()-start);if(remaining>0)await wait(remaining);check();
        samples.push({targetMs,elapsedMs:now()-start,...engine.memoryReport()});
    }
    return {status:'measured',scope:'Idle after cleanup; natural GC; Main heap hint only; logical GPU and selected CPU counters may overlap; Worker fields are last reported, null when unavailable, not total Worker memory; not a physical RAM or leak measurement',samples};
}

// Stable grouped resource ledger; allocation order is not ownership.
export function inventorySignature(i){return JSON.stringify([i.trackedBytes,i.retiringBytes,i.resources,Object.entries(i.categories).sort(([a],[b])=>a.localeCompare(b)),i.byResource.map(x=>JSON.stringify(x)).sort()]);}

// Diagnostics only, bounded samples. Logical counters and browser heap may overlap.
export function memoryTrace(engine,initialPhase='load'){
    const start=performance.now(),samples=[],peaks={},phasePeaks={},phaseStarts={};let phase=initialPhase,droppedSamples=0,stopped=false,sampleCount=0,totalSampleMs=0,maxSampleMs=0;
    const sample=()=>{
        if(stopped)return;
        const began=performance.now(),m=engine.memoryReport(),inventory=engine.renderer.resources.inventory?.(false);
        const entry={ms:performance.now()-start,phase,heapBytes:m.heap?.usedBytes??null,heapReservedBytes:m.heap?.totalBytes??null,heapLimitBytes:m.heap?.limitBytes??null,textureSourceBytes:m.textureSourceBytes??null,
            textureDiskSourceBytes:m.textureDiskSourceBytes??null,textureDiskPendingBytes:m.textureDiskPendingBytes??null,
            importSourcePendingBytes:m.importSourcePendingBytes??null,importDecodedPendingBytes:m.importDecodedPendingBytes??null,
            gpuTrackedBytes:m.gpuTrackedBytes??null,textureGPUBytes:m.textureGPUBytes??null,gpuRetiringBytes:m.gpuTrackedRetiringBytes??null,
            compressionTemporaryBytes:inventory?.categories.compressionTemporary??null,staticGeometrySourceBytes:m.staticGeometrySourceBytes??null,terrainSourceBytes:m.terrainSourceBytes??null};
        for(const key of MEMORY_FIELDS)entry[key]=m[key]??null;
        phaseStarts[phase]??=entry;const pp=phasePeaks[phase]??(phasePeaks[phase]={});for(const k of Object.keys(entry)){const v=entry[k];if(k!=='ms'&&typeof v==='number'){peaks[k]=Math.max(peaks[k]??0,v);pp[k]=Math.max(pp[k]??0,v);}}
        if(samples.length<MAX_MEMORY_SAMPLES)samples.push(entry);else{samples[MAX_MEMORY_SAMPLES-1]=entry;droppedSamples++;}
        const elapsed=performance.now()-began;sampleCount++;totalSampleMs+=elapsed;maxSampleMs=Math.max(maxSampleMs,elapsed);
    };
    const interval=()=>phase==='cold-import'?COLD_IMPORT_SAMPLE_INTERVAL_MS:DEFAULT_SAMPLE_INTERVAL_MS;
    let delay=interval(),timer;
    sample();timer=setInterval(sample,delay);
    return {get latest(){return samples.at(-1);},mark(next){phase=next;const nextDelay=interval();if(nextDelay!==delay&&!stopped){clearInterval(timer);delay=nextDelay;timer=setInterval(sample,delay);}sample();},finish(){if(!stopped){clearInterval(timer);sample();stopped=true;}return {scope:'250 ms cold-import, 100 ms other phases; samples at phase boundaries; sampled peaks, not physical memory totals; no forced GC',samplingIntervalsMs:{'cold-import':COLD_IMPORT_SAMPLE_INTERVAL_MS,other:DEFAULT_SAMPLE_INTERVAL_MS},samples,peaks,phasePeaks,phaseStarts,samplingCost:{count:sampleCount,totalMs:totalSampleMs,maxMs:maxSampleMs},phasePeakIncrease:Object.fromEntries(Object.entries(phasePeaks).map(([name,peak])=>[name,Object.fromEntries(Object.entries(peak).filter(([k])=>typeof phaseStarts[name][k]==='number').map(([k,v])=>[k,Math.max(0,v-phaseStarts[name][k])]))])),droppedSamples};}};
}
