import {xactoraengine,boxGeometry} from '../../src/engine.js';
import {SimulationWorker} from '../../src/core/simulation-worker.js';
import {updateCameraController} from '../../src/core/camera.js';
const $=id=>document.getElementById(id);
let engine,client,raf,disposed=false,busy=false,paused=true,buffer,last=-Infinity,blockedAt=null,lastSnapshot=null;
function fail(error){$('status').className='error';$('status').textContent=String(error.message??error);console.error(error);dispose();}
function dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(raf);client?.dispose();void engine?.dispose();}
window.addEventListener('pagehide',dispose,{once:true});
try{
    engine=await xactoraengine.create($('view'),{simulationEnabled:false,bakingLights:'off'});
    engine.onError=fail;
    const r=engine.renderer,mesh=r.createMesh(boxGeometry()),material=r.createMaterial({roughness:.7});
    function box(name,parent,position,scale,color){const a=engine.createActant(name);if(parent)parent.addChild(a);a.transform.setPosition(...position).setScale(...scale);a.addComponent('render',{mesh,material,color});return a;}
    box('Ground',null,[50,-.15,0],[120,.3,8],[.22,.3,.34,1]);
    for(let x=0;x<=100;x+=5)box('Marker',null,[x,.01,0],[.06,.02,5],[.7,.8,.9,1]);
    const mirrors=['Player','Hand','Sword'].map(name=>engine.createActant(name));
    box('Body',mirrors[0],[0,.9,0],[.65,1.6,.65],[.2,.8,.6,1]);
    box('Hand marker',mirrors[1],[0,0,0],[.25,.25,.25],[1,.65,.2,1]);
    box('Blade',mirrors[2],[.35,0,0],[.7,.12,.15],[.85,.9,1,1]);
    engine.createActant('Sun').addComponent('light',{type:'directional',direction:[-.4,-.9,-.2],intensity:4});
    engine.createActant('Ambient').addComponent('light',{type:'ambient',intensity:.5});
    const camera=engine.createActant('Camera');camera.addComponent('camera',{fov:50,near:.1,far:200});camera.transform.setPosition(0,4,-8);camera.addComponent('cameraController',{mode:'thirdPerson',target:mirrors[0].guid,distance:8,height:4,lookHeight:1});
    client=await SimulationWorker.open(new URL('./async-simulation-fixture.js',import.meta.url),{startPaused:true});
    if(disposed){client.dispose();throw Error("Lab closed");}
    if(client.targets.length!==mirrors.length)throw Error('Invalid fixture presentation layout');
    $('block').disabled=$('pause').disabled=$('step').disabled=false; $('pause').textContent='Iniciar';
    async function frame(now){
        if(disposed)return;
        if(document.hidden||busy||now-last<1000/Number($('fps').value)){raf=requestAnimationFrame(frame);return;}
        if(!engine.canSubmitFrame()){raf=requestAnimationFrame(frame);return;}
        busy=true;last=now;
        try{
            const requestedAt=performance.now(),snapshot=await client.snapshot(buffer);if(disposed)return;const snapshotRoundTripMs=performance.now()-requestedAt;buffer=snapshot.buffer;const values=new Float32Array(buffer);
            mirrors.forEach((a,i)=>{
                const o=i*17,active=values[o]===1;
                if(a.enabled!==active)a.setEnabled(active);
                if(active){const matrix=values.subarray(o+1,o+17);if(!a.transform.matrixOverride||matrix.some((v,j)=>v!==a.transform.matrixOverride[j]))a.transform.setLocalMatrix(matrix);}
            });
            updateCameraController(camera,null,0,null);
            const timing=snapshot.timing;
            r.render(camera,{time:timing.fixedTime,unscaledTime:timing.unscaledTime,deltaTime:lastSnapshot?timing.fixedTime-lastSnapshot.timing.fixedTime:0,unscaledDeltaTime:lastSnapshot?timing.unscaledTime-lastSnapshot.timing.unscaledTime:0});engine.trackFrameSubmission();
            const result={...snapshot.metrics,steps:timing.fixedFrame,simulated:timing.fixedTime,wall:timing.unscaledTime,dropped:timing.droppedSimulationTime,debt:timing.physicsDebt,workerTicks:timing.rafTicks,snapshotRoundTripMs,snapshotToSubmitMs:Math.max(0,performance.timeOrigin+performance.now()-snapshot.capturedAt),snapshotBytes:buffer.byteLength,framePipeline:engine.framePipelineReport()};
            if(blockedAt){result.stepsDuringBlock=timing.fixedFrame-blockedAt.steps;result.simulatedDuringBlock=timing.fixedTime-blockedAt.time;console.info('Async Pipeline JSON',JSON.stringify(result));blockedAt=null;}
            $('status').textContent=`Worker: ${timing.fixedFrame} pasos · ${timing.fixedTime.toFixed(2)} s · ${snapshot.metrics.positionX.toFixed(2)} m`;
            $('result').textContent=JSON.stringify(result,null,2);lastSnapshot={timing};
        }catch(error){if(!disposed)fail(error);}finally{busy=false;}
        if(!disposed)raf=requestAnimationFrame(frame);
    }
    $('fps').onchange=()=>{last=-Infinity;};
    $('queueLimit').onchange=()=>engine.setFrameQueueLimit(Number($('queueLimit').value));
    $('step').onclick=async()=>{if(busy||disposed||!paused)return;busy=true;try{await client.step();last=-Infinity;}catch(error){fail(error);}finally{busy=false;}};
    $('block').onclick=async()=>{
        if(busy||disposed)return;
        busy=true;
        try{if(paused){await client.resume();paused=false;$('pause').textContent='Pausa';$('step').disabled=true;}const before=await client.snapshot(buffer);if(disposed)return;buffer=before.buffer;blockedAt={steps:before.timing.fixedFrame,time:before.timing.fixedTime};const until=performance.now()+1000*Number($('duration').value);while(performance.now()<until){}last=-Infinity;}
        catch(error){fail(error);}finally{busy=false;}
    };
    $('pause').onclick=async()=>{if(busy||disposed)return;busy=true;try{paused=!paused;await (paused?client.pause():client.resume());$('pause').textContent=paused?'Continuar':'Pausa';$('step').disabled=!paused;last=-Infinity;}catch(error){fail(error);}finally{busy=false;}};
    raf=requestAnimationFrame(frame);
}catch(error){fail(error);}
