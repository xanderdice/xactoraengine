import {__xactoraModule} from '../build/xactora-engine.min.js';
import {openProjectGame} from '../build/xactora-engine.min.js';
const {applySceneSettings}=__xactoraModule('src/core/scene-settings.js');
const {VOLUME_FLAG}=__xactoraModule('src/renderer/postprocessing-shaders.js');
// A WebGPU fence completes queue work, but does not pin the browser's
// presented drawing buffer. Capture the actual canvas in the submitting task,
// then await the fence. This is audit-only, never a production per-frame hook.
async function captureStep(game,ctx,canvas){
    const renderer=game.engine.renderer,render=renderer.render,own=Object.hasOwn(renderer,'render');
    let captures=0;
    renderer.render=function(camera,timing,target){
        const result=render.call(this,camera,timing,target);
        if(!target){ctx.drawImage(canvas,0,0,320,180);captures++;}
        return result;
    };
    try{
        const before=game.presentation().submitted;
        await game.step();await game.waitForPresentation({after:before});
        if(captures!==1)throw Error('Expected one fresh canvas capture during paused step');
    }finally{if(own)renderer.render=render;else delete renderer.render;}
}

// The packaged fixture uses the same compiled runtime as published projects.
export async function auditPackagedRuntime(open=openProjectGame){
    const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;right:0;bottom:0;width:320px;height:180px;z-index:10000;pointer-events:none';document.body.append(canvas);
    const sample=document.createElement('canvas');sample.width=320;sample.height=180;
    try{
        const response=await fetch(new URL('./runtime-package/game.json',import.meta.url));
        if(!response.ok)throw Error(`Packaged fixture HTTP ${response.status}`);
        const manifest=await response.json();
        const publication={manifest,baseURL:new URL('./runtime-package/assets/',import.meta.url)};
        const ctx=sample.getContext('2d',{willReadFrequently:true}),cycles=[];ctx.globalCompositeOperation='copy';
        for(let cycle=0;cycle<2;cycle++){
            let game,engine,row={cycle:cycle+1};const errors=[];
            try{
                game=await open(canvas,null,{publication,allowProjectScripts:true,onError:error=>errors.push(String(error.message??error))});engine=game.engine;
                const before=game.presentation().submitted;await game.play();row.presentation=await game.waitForPresentation({after:before});await game.pause();
                const actor=game.inspectorTargets.find(a=>a.name==='Script actor');
                const start=(await game.inspectActant(actor.guid)).actant.transform.position[0];
                await engine.device.queue.onSubmittedWorkDone();await captureStep(game,ctx,canvas);
                const end=(await game.inspectActant(actor.guid)).actant.transform.position[0];row.script={start,end,passed:end>start};
                // Browser capture of the actual presentation canvas, not the
                // renderer's offscreen HDR target or a simulated readback.
                const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
                const center=pixel(160,90),corner=pixel(12,12);row.pixels={center,corner,passed:center[1]>100&&center[1]>center[0]+50&&center[1]>center[2]+50&&corner[0]>100&&corner[0]>corner[1]+50&&corner[0]>corner[2]+50};
                // Independently identify an HDR-pass failure vs a canvas/presentation failure.
                // Fixed 320x180 fixture only; do not retain the readback in the report.
                row.geometry=await engine.renderer.measureGeometry();
                const hdr=await engine.renderer.readHDR(),w=engine.renderer.width,h=engine.renderer.height;
                const hdrPixel=(x,y)=>Array.from(hdr.subarray((y*w+x)*4,(y*w+x)*4+4));
                row.hdr={format:'rgba16float raw binary16 codes',size:[w,h],center:hdrPixel(Math.floor(w/2),Math.floor(h/2)),corner:hdrPixel(Math.floor(w*12/320),Math.floor(h*12/180))};
                row.memory=engine.memoryReport();
                // Keep the original oracle, then exercise the combination seen in
                // the operator log on the same native packaged scene. Synthetic
                // assets, not a reproduction of the operator's project.
                applySceneSettings(engine,{environment:{background:{type:'solid',color:[0,.45078578283822346,1,0]},lighting:{mode:'ibl',source:'procedural'}},rendering:{tonemap:'neutral',bloom:true,streak:{enabled:true},autoExposure:{enabled:true},grading:{enabled:true},lut:{enabled:true}},volumetricLighting:{enabled:true},shadows:{enabled:false}});
                const opticalBefore=game.presentation().submitted;await game.play();await game.waitForPresentation({after:opticalBefore});
                await game.pause();await captureStep(game,ctx,canvas);
                const opticalCenter=pixel(160,90),opticalCorner=pixel(12,12),flags=engine.renderer.stats.postFlags;
                const post=engine.renderer.postprocessing,expectedFlags=post.available?(2|4|32|64|128|(post.volumeSupported?VOLUME_FLAG:0)):0;
                const exposure=post.available?await post.readExposure():null;
                const exposurePassed=!post.available||!!exposure&&[exposure.value,exposure.target,exposure.luminance].every(Number.isFinite)&&exposure.value>0&&exposure.target>0&&exposure.luminance>0;
                row.optical={exposure,exposurePassed,flags,expectedFlags,postAvailable:post.available,volumeSupported:post.volumeSupported,center:opticalCenter,corner:opticalCorner,passed:exposurePassed&&flags===expectedFlags&&opticalCenter[1]>opticalCenter[0]+25&&opticalCenter[1]>opticalCenter[2]+25&&opticalCorner[2]>opticalCorner[0]+25&&opticalCorner[3]===255};
            }catch(error){row.error=String(error.message??error);row.stack=error.stack??null;}
            finally{
                try{await game?.dispose();}catch(error){errors.push(String(error.message??error));}
                row.release={disposed:engine?.disposed===true,workerClosed:engine?engine._workerScene===null:false,gpuTrackedBytes:engine?.renderer?.resources.bytes??null};
                row.errors=errors;row.passed=!row.error&&!errors.length&&row.script?.passed===true&&row.pixels?.passed===true&&row.optical?.passed===true&&row.release.disposed&&row.release.workerClosed&&row.release.gpuTrackedBytes===0;cycles.push(row);
            }
        }
        return {passed:cycles.every(row=>row.passed),scope:'Actual packaged runtime, native GPU presentation canvas captured in submitting task, two isolated engines sequentially, base and combined postprocessing; not tab transport, arbitrary projects or physical memory totals',cycles};
    }finally{canvas.remove();sample.width=sample.height=1;}
}
