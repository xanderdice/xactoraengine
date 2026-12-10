// Real Node thread using the production protocol and runtime (test-only bridge).
import {Worker} from 'node:worker_threads';
import {SimulationWorker} from '../../src/core/simulation-worker.js';
export function openTestWorker(runtime=new URL('../../src/core/simulation-worker-runtime.js',import.meta.url).href,{parallel=false}={}){
    const helper=parallel?`import {BrowserWorkerAdapter} from ${JSON.stringify(new URL('../helpers/browser-worker.js',import.meta.url).href)};`:'';
    const options=parallel?`,{createContactWorker:()=>new BrowserWorkerAdapter(new URL(${JSON.stringify(new URL('../../src/physics/contact-worker.js',import.meta.url).href)}))}`:'';
    const source=`import {parentPort} from 'node:worker_threads';import {createSimulationEndpoint} from ${JSON.stringify(runtime)};${helper}const endpoint=createSimulationEndpoint((m,t=[])=>parentPort.postMessage(m,t)${options});parentPort.on('message',m=>endpoint.receive(m));`;
    const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)),{type:'module'});
    const client=new SimulationWorker({addEventListener(type,fn){worker.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(m,t)=>worker.postMessage(m,t),terminate:()=>worker.terminate()});
    return {worker,client};
}
