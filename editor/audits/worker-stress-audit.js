// Uses the same trusted fixture and client as the interactive Worker lab.
export async function auditWorkerStress(client){
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    await client.resume();
    const before=await client.snapshot();
    const start=performance.now(),until=start+10000;
    while(performance.now()<until){}
    const blockedMs=performance.now()-start;
    const after=await client.snapshot(before.buffer);
    const stepsDuringBlock=after.timing.fixedFrame-before.timing.fixedFrame;
    await wait(100);
    await client.pause();
    const final=await client.snapshot(after.buffer);
    const step=await client.step();
    const stepped=await client.snapshot(final.buffer);
    await client.resume();await wait(100);
    const resumed=await client.snapshot(stepped.buffer);
    const manualStep=stepped.paused&&step.timing.fixedFrame===stepped.timing.fixedFrame&&stepped.timing.fixedFrame===final.timing.fixedFrame+1;
    const resumedOK=resumed.timing.fixedFrame>stepped.timing.fixedFrame;
    const expectedSteps=blockedMs/1000*client.fixedHz;
    const {rayMisses,maxPoseAge,positionX,arrivedAt}=final.metrics;
    const passed=Math.abs(stepsDuringBlock-expectedSteps)<=3&&rayMisses===0&&maxPoseAge<1e-5&&final.timing.droppedSimulationTime===0&&Math.abs(positionX-100)<.001&&Math.abs(arrivedAt-10)<1e-5&&manualStep&&resumedOK&&resumed.metrics.rayMisses===0&&resumed.timing.droppedSimulationTime===0;
    return {passed,blockedMs,expectedSteps,stepsDuringBlock,simulatedDuringBlock:after.timing.fixedTime-before.timing.fixedTime,workerTicks:after.timing.rafTicks,rayMisses,maxPoseAge,positionX,arrivedAt,dropped:final.timing.droppedSimulationTime,debt:final.timing.physicsDebt,snapshotBytes:resumed.buffer.byteLength,manualStep,resumed:resumedOK};
}
