import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {makeWorkerSessionScene,makeWorkerAudioScene} from '../editor/audits/worker-scene-fixture.js';
const sample={focused:true,character:{x:0,z:0,jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};
const {client,worker}=openTestWorker();
const results=[],audio=process.argv.includes('--audio');
try{
    const ready=await client.request('init',{scene:makeWorkerSessionSceneForBenchmark(),options:{remoteInput:true,...(audio?{remoteAudio:true}:{})},startPaused:true});Object.assign(client,ready);
    let buffer;
    async function once(mode){
        if(mode==='combined')buffer=(await client.exchange(buffer,{input:sample})).buffer;
        else if(mode==='poll')await client.exchange(buffer,{input:sample,capture:false});
        else{await client.sendInput(sample);buffer=(await client.snapshot(buffer)).buffer;}
    }
    for(let i=0;i<100;i++)for(const mode of ['separate','combined','poll'])await once(mode);
    for(const mode of ['separate','combined','poll','poll','combined','separate','separate','combined','poll','poll','combined','separate']){
        const values=[];for(let i=0;i<300;i++){const start=performance.now();await once(mode);values.push(performance.now()-start);}
        const sorted=values.slice().sort((a,b)=>a-b);results.push({mode,requests:mode==='separate'?600:300,snapshotBytesPerExchange:mode==='poll'?0:buffer.byteLength,p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],totalMs:values.reduce((a,b)=>a+b,0)});
    }
    console.log(JSON.stringify(results));
}finally{await client.close();await worker.terminate();}
function makeWorkerSessionSceneForBenchmark(){
    const document=audio?makeWorkerAudioScene():makeWorkerSessionScene();for(const entity of Object.values(document.entities)){delete entity.components.render;delete entity.components.light;}return document;
}
