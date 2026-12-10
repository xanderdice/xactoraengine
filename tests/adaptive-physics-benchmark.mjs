// Reuse the actual runtime audit in real Node worker_threads; no GPU.
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {auditAdaptivePhysics} from '../editor/audits/physics-islands-audit.js';
Object.defineProperty(globalThis,'crossOriginIsolated',{value:true,configurable:true});
const open=async(url,options)=>{
    const {client}=openTestWorker(undefined,{parallel:true});
    try{await client.request('init',{moduleURL:url,clock:options.clock,options:options.simulation,startPaused:true});return client;}
    catch(error){client.dispose();throw error;}
};
const report=await auditAdaptivePhysics({cores:4,memoryHint:4,availableBytes:4*1048576,open,onProgress:message=>console.error(message)});
console.log(JSON.stringify(report));if(!report.passed)process.exitCode=1;
