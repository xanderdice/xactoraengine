import {updateCameraController,cameraUsesInput} from './camera.js';
// Shared authoritative fixed phase. Rendering never advances gameplay animation.
export function stepSimulation(engine, dt, timing, cpu = null) {
    let stage=cpu?performance.now():0;
    engine.physicsPresentation?.startStep(timing.fixedTime,dt);
    engine.scripts.step(dt);
    if(cpu)stage=cpu.gameMark('fixedScripts',stage);
    for(const f of engine.fixedSystems)f(dt,timing);
    if(cpu)stage=cpu.gameMark('fixedSystems',stage);
    // The scripts read the last completed simulation pose. Their commands then
    // affect the new pose before collision detection in this step.
    const animation=engine.animation,preset=animation.preset,quality=engine.quality;
    if(quality?.enabled&&!quality.suspended&&quality.policy.level>=3)animation.preset='performance';
    try{animation.update(dt,engine.camera,{simulationHz:1/dt,deferRenderPoses:true});}finally{animation.preset=preset;}
    if(cpu)stage=cpu.gameMark('animation',stage);
    engine.physicsPresentation?.capture(engine.physics,timing.fixedFrame);
    engine.physics.step(dt,engine._readPlayerInput,engine._cameraRelativeMove);
    if(cpu)stage=cpu.gameMark('physics',stage);
    // Publish the completed camera pose once per fixed step. Gameplay reads
    // the previous completed view, avoiding a player/camera feedback cycle.
    if(engine.camera?.active){
        engine.physicsPresentation?.captureCamera(engine.camera);
        updateCameraController(engine.camera,cameraUsesInput(engine.camera)?engine.input:null,dt,engine.physics);
    }
    engine.physicsPresentation?.complete();
    engine.audio?.fixedStep?.();
    if(cpu)cpu.gameMark('cameraAndOrigin',stage);
}
