// Shared presentation boundary. Simulation and local tools can produce different
// state, but neither may bypass timing validation or GPU submission accounting.
export function updateUnscaledSystems(engine,elapsed){
    if(engine.unscaledSystems?.size)for(const update of engine.unscaledSystems)update(elapsed);
}

export function needsPresentationRetirement(engine,topologyChanged=false){
    const r=engine.renderer;
    return !!(engine.visualStreaming?.enabled||engine.staticStreaming?.sources?.size||topologyChanged||
        (r.batches?.size||r.shadows?.texture||r.particles?.records?.size||r.splats?.buffers)&&r.revision!==engine.world?.revision);
}

export function preparePresentation(engine,timing){
    if(!timing||!Number.isFinite(timing.time)||!Number.isFinite(timing.unscaledTime)||
        !Number.isFinite(timing.deltaTime)||timing.deltaTime<0||
        !Number.isFinite(timing.unscaledDeltaTime)||timing.unscaledDeltaTime<0||
        !Number.isFinite(timing.alpha)||timing.alpha<0||timing.alpha>1||timing.isFixed!==false)throw Error('Invalid presentation timing');
    if(engine._activeGLBImports?.size)for(const work of engine._activeGLBImports)work.observeFrame(timing.unscaledDeltaTime);
    if(engine.frameSystems?.size)for(const update of engine.frameSystems)update(timing.deltaTime,timing.alpha,timing.unscaledDeltaTime,timing);
}

// Retirement is owned by the surrounding frame transaction (which may include
// streaming and topology updates). Never open a nested retirement batch here.
export function submitPresentation(engine,camera,timing,now,frameTimeMs,cpuGameMs){
    const renderer=engine.renderer,fps=engine.presentationFPS,cpu=renderer.cpuProfiler;
    engine.frameTimeMs=frameTimeMs;engine.cpuGameMs=cpuGameMs;
    const serial=renderer.renderSerial;
    engine.quality.render(camera,{now,frameTimeMs,cpuGameMs,fps,timing});
    if(renderer.renderSerial===serial){cpu?.clearGame();return false;}
    engine.trackFrameSubmission();engine.frameCount++;
    if(cpu?.enabled&&(engine.quality.suspended||!cpu.record(renderer.renderSerial,frameTimeMs,cpuGameMs,renderer.stats,renderer.batches.size,timing,fps)))cpu.clearGame();
    engine.frameDiagnostics?.rendered(camera,fps,renderer.stats,renderer.renderSerial);
    return true;
}
