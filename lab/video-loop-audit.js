import {__xactoraModule} from '../build/xactora-engine.min.js';
const {openEnvironmentVideo,VideoIBL,videoOptions}=__xactoraModule('src/renderer/environment-video.js');
export async function auditVideoLoop(){
    const result={scope:'Actual looping 64x32 WebM decoder and WebGPU external frame import; no raster comparison or seamless-content assertion'};
    let device,media,producer,scope=false;
    try{
        const adapter=await navigator.gpu?.requestAdapter();if(!adapter)throw Error('WebGPU adapter unavailable');device=await adapter.requestDevice();device.pushErrorScope('validation');scope=true;
        media=await openEnvironmentVideo(new URL('../editor/public/audits/assets/environment-video.webm',import.meta.url).href);const video=media.video;
        producer=new VideoIBL({device,resources:{},enabled:false,skyVisible:true},media,videoOptions());
        // The native looping element seeks back to the beginning itself. Retain
        // the presented frame both during seek and subsequent decoder buffering.
        const now=()=>performance.now()/1000,waitFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
        let samples=0,missing=0,wraps=0,previous=0,seeks=0;const onSeek=()=>{seeks++;};video.addEventListener('seeking',onSeek);
        const deadline=performance.now()+8000;
        try{
            while(performance.now()<deadline&&wraps<2){producer.prepare(null,now());if(producer.report().skyUpdates){samples++;if(!producer.external)missing++;}if(video.currentTime+0.5<previous)wraps++;previous=video.currentTime;if(producer.error)throw Error(producer.error);await waitFrame();}
            result.samples=samples;result.missingFrames=missing;result.wraps=wraps;result.seeks=seeks;result.heldFrames=producer.report().heldFrames;result.skyUpdates=producer.report().skyUpdates;
            result.passed=wraps>=2&&samples>0&&missing===0&&result.heldFrames===1&&result.skyUpdates>2;
        }finally{video.removeEventListener('seeking',onSeek);}
    }catch(error){result.passed=false;result.error=String(error.message??error);}
    finally{try{producer?producer.close():media?.close();result.released=!!producer&&producer.report().heldFrames===0;if(scope){const error=await device.popErrorScope();if(error){result.validationError=error.message;result.passed=false;}}}catch(error){result.passed=false;result.cleanup=String(error.message??error);}finally{device?.destroy();}}
    result.passed=!!result.passed&&result.released;return result;
}
