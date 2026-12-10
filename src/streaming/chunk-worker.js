import {heightfieldLODs} from './simplified-pages.js';
import {chunkPayload} from './chunk-payload.js';
// Application-supplied ES module; no renderer, actant or GPU handles cross
// this boundary. Native import caching keeps the generator warm per worker.
self.onmessage=async({data:{id,module,exportName,x,z,chunkSize,maxBytes,input,heightfieldLOD,traceTiming}})=>{
 const receivedAt=traceTiming?performance.timeOrigin+performance.now():null;
 try{const prepare=(await import(module))[exportName];if(typeof prepare!=='function')throw Error('Invalid visual worker export');const start=performance.now(),raw=await prepare(x,z,{chunkSize,maxBytes,input});let payload=heightfieldLOD?heightfieldLODs(raw):raw,info;try{info=chunkPayload(payload,maxBytes);}catch(e){if(payload===raw)throw e;payload=raw;info=chunkPayload(raw,maxBytes);}const {bytes,transfer}=info,workerMs=performance.now()-start;const timing=traceTiming?{receivedAt,postedAt:performance.timeOrigin+performance.now()}:undefined;self.postMessage({id,payload,bytes,workerMs,...(timing?{timing}: {})},transfer);}
 catch(e){self.postMessage({id,error:String(e?.message??e)});}
};
