import {updateCameraController,cameraUsesInput} from './camera.js';
const noBodies=Object.freeze([]);
export function simulationSystems(value={}){
    if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(key=>!['scripts','physics','animation','camera','audio'].includes(key))||Object.values(value).some(v=>typeof v!=='boolean'))throw Error('Invalid simulation systems');
    return Object.freeze({scripts:true,physics:true,animation:true,camera:true,audio:true,...value});
}
// Shared authoritative fixed phase. Rendering never advances gameplay animation.
export function stepSimulation(engine, dt, timing, cpu = null) {
    let stage=cpu?performance.now():0;
    engine.physicsPresentation?.startStep(timing.fixedTime,dt);
    const systems=engine.systems;
    if(systems?.scripts!==false)engine.scripts.step(dt);
    if(cpu)stage=cpu.gameMark('fixedScripts',stage);
    for(const f of engine.fixedSystems)f(dt,timing);
    if(cpu)stage=cpu.gameMark('fixedSystems',stage);
    // The scripts read the last completed simulation pose. Their commands then
    // affect the new pose before collision detection in this step.
    const animation=engine.animation,preset=animation.preset,quality=engine.quality;
    if(quality?.enabled&&!quality.suspended&&quality.policy.level>=3)animation.preset='performance';
    try{if(systems?.animation!==false)animation.update(dt,engine.camera,{simulationHz:1/dt,deferRenderPoses:true});}finally{animation.preset=preset;}
    if(cpu)stage=cpu.gameMark('animation',stage);
    if(systems?.physics!==false)engine.physics.step(dt,engine._readPlayerInput,engine._cameraRelativeMove,engine.physicsPresentation,timing.fixedFrame);
    else engine.physicsPresentation?.capture(engine.physics,timing.fixedFrame,noBodies,noBodies);
    if(cpu)stage=cpu.gameMark('physics',stage);
    // Publish the completed camera pose once per fixed step. Gameplay reads
    // the previous completed view, avoiding a player/camera feedback cycle.
    if(systems?.camera!==false&&engine.camera?.active){
        engine.physicsPresentation?.captureCamera(engine.camera);
        updateCameraController(engine.camera,cameraUsesInput(engine.camera)?engine.input:null,dt,engine.physics);
    }
    engine.physicsPresentation?.complete();
    if(systems?.audio!==false)engine.audio?.fixedStep?.();
    if(cpu)cpu.gameMark('cameraAndOrigin',stage);
}
