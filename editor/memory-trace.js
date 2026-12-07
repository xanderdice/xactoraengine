// Diagnostics only, bounded samples. Logical counters and browser heap may overlap.
export function memoryTrace(engine,initialPhase='load'){
    const start=performance.now(),samples=[],peaks={},phasePeaks={},phaseStarts={};let phase=initialPhase,droppedSamples=0,stopped=false;
    const sample=()=>{
        if(stopped)return;
        const m=engine.memoryReport(),inventory=engine.renderer.resources.inventory?.();
        const entry={ms:performance.now()-start,phase,heapBytes:m.heap?.usedBytes??null,textureSourceBytes:m.textureSourceBytes??null,
            textureDiskSourceBytes:m.textureDiskSourceBytes??null,textureDiskPendingBytes:m.textureDiskPendingBytes??null,
            importSourcePendingBytes:m.importSourcePendingBytes??null,importDecodedPendingBytes:m.importDecodedPendingBytes??null,
            gpuTrackedBytes:m.gpuTrackedBytes??null,textureGPUBytes:m.textureGPUBytes??null,gpuRetiringBytes:m.gpuTrackedRetiringBytes??null,
            compressionTemporaryBytes:inventory?.categories.compressionTemporary??null,staticGeometrySourceBytes:m.staticGeometrySourceBytes??null,terrainSourceBytes:m.terrainSourceBytes??null};
        phaseStarts[phase]??=entry;const pp=phasePeaks[phase]??(phasePeaks[phase]={});for(const [k,v] of Object.entries(entry))if(k!=='ms'&&typeof v==='number'){peaks[k]=Math.max(peaks[k]??0,v);pp[k]=Math.max(pp[k]??0,v);}
        if(samples.length<600)samples.push(entry);else{samples[599]=entry;droppedSamples++;}
    };
    sample();const timer=setInterval(sample,100);
    return {mark(next){phase=next;sample();},finish(){if(!stopped){clearInterval(timer);sample();stopped=true;}return {scope:'100 ms browser samples; sampled peaks, not physical memory totals; no forced GC',samples,peaks,phasePeaks,phaseStarts,phasePeakIncrease:Object.fromEntries(Object.entries(phasePeaks).map(([name,peak])=>[name,Object.fromEntries(Object.entries(peak).filter(([k])=>typeof phaseStarts[name][k]==='number').map(([k,v])=>[k,Math.max(0,v-phaseStarts[name][k])]))])),droppedSamples};}};
}
