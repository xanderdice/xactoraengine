import {createSimulationEndpoint} from './simulation-worker-runtime.js';
const endpoint=createSimulationEndpoint((message,transfer=[])=>self.postMessage(message,transfer),{createContactWorker:()=>new Worker(new URL('../physics/contact-worker.js',import.meta.url),{type:'module'})});
self.addEventListener('message',event=>{
    // Browser runtime accepts explicitly trusted, same-origin modules only.
    if(event.data?.type==='init'&&event.data.moduleURL!==undefined){
        try{const url=new URL(event.data.moduleURL,self.location.href);if(url.origin!==self.location.origin||!['http:','https:'].includes(url.protocol))throw Error('Simulation module must be same-origin');event.data.moduleURL=url.href;}
        catch(error){self.postMessage({id:event.data.id,ok:false,error:error.message});return;}
    }
    void endpoint.receive(event.data);
});
