import {chunkPayload} from './chunk-payload.js';
const abortError=()=>new DOMException('Visual chunk preparation aborted','AbortError');
// One in-flight job per persistent module worker. VisualStreaming is the
// scheduler: no secondary unbounded queue. Cancellation terminates a busy
// worker, so a synchronous generator cannot stall newer regions.
export class VisualChunkJobs{
 constructor({module,exportName='prepareVisualChunk',resolve,workers,maxBytes,workerFactory,timeoutMs=30000}){
  if(!(typeof module==='string'||module instanceof URL)||typeof exportName!=='string'||!exportName||typeof resolve!=='function'||(workerFactory!==undefined&&typeof workerFactory!=='function')||!Number.isInteger(workers)||workers<1||workers>2||!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw Error('Invalid visual worker configuration');
  this.module=new URL(module,import.meta.url).href;this.exportName=exportName;this.resolve=resolve;this.limit=workers;this.maxBytes=maxBytes;this.timeoutMs=timeoutMs;this.factory=workerFactory??(typeof Worker==='function'?()=>new Worker(new URL('./chunk-worker.js',import.meta.url),{type:'module'}):null);this.slots=new Set();this.next=0;this.closed=false;this.unavailable=!this.factory;this.stats={submitted:0,completed:0,cancelled:0,failed:0,created:0,transferredBytes:0,workerMs:0,submitMs:0,elapsedMs:0,receiveMainMs:0,receiveMainMaxMs:0,postMessageMaxMs:0,createMs:0,createMaxMs:0};
 }
 get active(){let n=0;for(const slot of this.slots)if(slot.job)n++;return n;}
 get available(){return !this.closed&&!this.unavailable&&this.active<this.limit;}
 remove(slot){this.slots.delete(slot);slot.worker.onmessage=slot.worker.onerror=slot.worker.onmessageerror=null;slot.worker.terminate();}
 finish(slot,error,data,discard=false){const job=slot.job;if(!job)return;slot.job=null;clearTimeout(job.timer);job.signal?.removeEventListener('abort',job.abort);if(discard)this.remove(slot);if(error){if(error.name==='AbortError')this.stats.cancelled++;else this.stats.failed++;job.reject(error);return;}this.stats.completed++;this.stats.transferredBytes+=data.bytes;this.stats.workerMs+=data.workerMs;this.stats.elapsedMs+=performance.now()-job.start;job.resolve(data);}
 create(){const start=performance.now();let worker;try{worker=this.factory();}finally{const ms=performance.now()-start;this.stats.createMs+=ms;this.stats.createMaxMs=Math.max(this.stats.createMaxMs,ms);}const slot={worker,job:null};this.slots.add(slot);this.stats.created++;
  worker.onmessage=({data})=>{if(!this.slots.has(slot)||!slot.job||data?.id!==slot.job.id)return;const begin=performance.now();try{if(data.error)throw Error(data.error);const {bytes}=chunkPayload(data.payload,slot.job.maxBytes);if(bytes!==data.bytes||!Number.isFinite(data.workerMs)||data.workerMs<0)throw Error('Invalid visual worker response');if(slot.job.traceTiming){const {receivedAt,postedAt}=data.timing??{};if(Number.isFinite(receivedAt)&&Number.isFinite(postedAt)&&postedAt>=receivedAt){const receivedMainAt=performance.timeOrigin+begin;data.transportTiming={toWorkerMs:receivedAt-slot.job.sentAt,workerHandlerMs:postedAt-receivedAt,toMainMs:receivedMainAt-postedAt};}}this.finish(slot,null,data);}catch(e){this.finish(slot,e);}finally{const ms=performance.now()-begin;this.stats.receiveMainMs+=ms;this.stats.receiveMainMaxMs=Math.max(this.stats.receiveMainMaxMs,ms);}};
  const fail=e=>{if(!this.slots.has(slot))return;if(slot.job)this.finish(slot,Error(e?.message||'Visual worker transport error'),null,true);else this.remove(slot);};worker.onerror=fail;worker.onmessageerror=fail;return slot;
 }
 // Start the same bounded worker before cooperative input preparation when needed.
 prepare(){
  if(!this.available)throw Error('Visual worker unavailable or busy');
  for(const slot of this.slots)if(!slot.job)return slot;
  try{return this.create();}catch(e){if(!this.slots.size)this.unavailable=true;throw e;}
 }
 submit(x,z,{signal,chunkSize,maxBytes=this.maxBytes,input,transfer=[],heightfieldLOD=false,traceTiming=false}){
  if(signal?.aborted)return Promise.reject(abortError());if(!Number.isSafeInteger(maxBytes)||maxBytes<1)return Promise.reject(Error('Invalid visual worker byte budget'));if(!this.available)return Promise.reject(Error('Visual worker unavailable or busy'));
  const start=performance.now(),slot=this.prepare();
  const id=++this.next;maxBytes=Math.min(maxBytes,this.maxBytes);
  return new Promise((resolve,reject)=>{const job={id,resolve,reject,signal,start,maxBytes,traceTiming};slot.job=job;job.abort=()=>this.finish(slot,abortError(),null,true);signal?.addEventListener('abort',job.abort,{once:true});job.timer=setTimeout(()=>this.finish(slot,Error('Visual worker preparation timed out'),null,true),this.timeoutMs);this.stats.submitted++;
   try{if(traceTiming)job.sentAt=performance.timeOrigin+performance.now();const posted=performance.now();slot.worker.postMessage({id,module:this.module,exportName:this.exportName,x,z,chunkSize,maxBytes,input,heightfieldLOD,...(traceTiming?{traceTiming:true}: {})},transfer);const end=performance.now();this.stats.postMessageMaxMs=Math.max(this.stats.postMessageMaxMs,end-posted);this.stats.submitMs+=end-start;if(signal?.aborted)job.abort();}catch(e){this.finish(slot,e,null,true);}
  });
 }
 close(){this.closed=true;for(const slot of [...this.slots]){if(slot.job)this.finish(slot,abortError(),null,true);else this.remove(slot);}}
 report(){return {mode:this.unavailable?'fallback':'worker',limit:this.limit,active:this.active,workers:this.slots.size,maxBytesPerJob:this.maxBytes,reservedBytes:[...this.slots].reduce((n,s)=>n+(s.job?.maxBytes??0),0),...this.stats};}
}
