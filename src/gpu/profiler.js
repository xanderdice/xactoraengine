// Timestamp queries are optional. Only one asynchronous sample may be in flight.
export function summarizeTimestamps(ticks, labels) {
    const passes = {};
    if (!labels.length) return { gpuMs: null, passes };
    for (let i=0;i<labels.length;i++) {
        const delta=ticks[i*2+1]-ticks[i*2];
        if(delta<0n)return {gpuMs:null,passes:{}};
        const name=labels[i].startsWith('Hi-Z mip')?'Hi-Z pyramid':labels[i];
        passes[name]=(passes[name]??0)+Number(delta)/1e6;
    }
    const span=ticks[labels.length*2-1]-ticks[0];
    return {gpuMs:span>=0n?Number(span)/1e6:null,passes};
}
export class GPUProfiler {
    constructor(device,resources){this.device=device;this.resources=resources;this.supported=device.features?.has('timestamp-query')??false;this.interval=0;this.last=-Infinity;this.pending=false;this.sample=null;this.maxPasses=128;}
    begin(encoder,frame,now,probe=false){
        if(!this.supported||this.pending||!probe&&(!this.interval||now-this.last<this.interval))return null;
        if(!this.query){const u=GPUBufferUsage;this.query=this.device.createQuerySet({type:'timestamp',count:this.maxPasses*2});this.resolve=this.resources.buffer('profiler resolve',this.maxPasses*16,u.QUERY_RESOLVE|u.COPY_SRC);this.read=this.resources.buffer('profiler readback',this.maxPasses*16,u.COPY_DST|u.MAP_READ);}
        const labels=[],self=this;let truncated=false;
        const wrapped=new Proxy(encoder,{get(target,key){const value=target[key];if(key==='beginRenderPass'||key==='beginComputePass')return (descriptor={})=>{
            if(labels.length>=self.maxPasses){truncated=true;return value.call(target,descriptor);}
            const i=labels.length*2;labels.push(descriptor.label??String(key));return value.call(target,{...descriptor,timestampWrites:{querySet:self.query,beginningOfPassWriteIndex:i,endOfPassWriteIndex:i+1}});
        };return typeof value==='function'?value.bind(target):value;}});
        return {encoder:wrapped,labels,frame,now,get truncated(){return truncated;}};
    }
    encode(encoder,s){if(!s?.labels.length)return;const count=s.labels.length*2;encoder.resolveQuerySet(this.query,0,count,this.resolve,0);encoder.copyBufferToBuffer(this.resolve,0,this.read,0,count*8);}
    submitted(s){if(!s?.labels.length)return;this.last=s.now;this.pending=true;
        this.completion=this.read.mapAsync(GPUMapMode.READ).then(()=>{const ticks=new BigUint64Array(this.read.getMappedRange(0,s.labels.length*16));const result=summarizeTimestamps(ticks,s.labels);this.read.unmap();this.sample={...result,gpuMs:s.truncated?null:result.gpuMs,frame:s.frame,timestamp:s.now,truncated:s.truncated};this.error=null;}).catch(e=>{this.error=String(e.message??e);}).finally(()=>{this.pending=false;});
    }
    dispose(){this.query?.destroy();this.resources.release(this.resolve);this.resources.release(this.read);}
}

// Opt-in rolling CPU wall-clock diagnostics. No GPU queries, waits, per-frame
// objects or console output. Report allocation/sorting only on explicit request.
const CPU_STAGES=Object.freeze(['resizeAndWind','cameraAndLights','particles','instancesAndSkinning','textureAndLOD','windAndShadows','visibilityAndPost','encode','submit']);
const GAME_STAGES=Object.freeze(['fixedOrigin','fixedScripts','fixedSystems','physics','updateScripts','frameSystems','cameraAndOrigin','streaming','animation','audio']);
const GAME_INDEX=Object.freeze(Object.fromEntries(GAME_STAGES.map((name,i)=>[name,i])));
const CPU_FIELDS=Object.freeze(['frame','timestamp','frameIntervalMs','gameMs','renderMs','drawCalls','shadowDrawCalls','particleInstances','particleEstimatedPixels','batches',...CPU_STAGES,'shadowCachedViews','shadowCoarseRejectedBatches','rafCallbacks','rafMaxGapMs','targetIntervalMs',...GAME_STAGES]);
const CPU_STRIDE=CPU_FIELDS.length;
const cpuSummary=values=>{
 const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b),n=sorted.length;
 return n?{samples:n,p50:sorted[Math.ceil(n*.5)-1],p95:sorted[Math.ceil(n*.95)-1],p99:sorted[Math.ceil(n*.99)-1],max:sorted[n-1]}:{samples:0,p50:null,p95:null,p99:null,max:null};
};
export class CPUFrameProfiler {
 constructor(capacity=1200){if(!Number.isInteger(capacity)||capacity<1||capacity>3600)throw Error('Invalid CPU profile capacity');this.capacity=capacity;this.enabled=false;this.reset();}
 configure(enabled=true){this.enabled=!!enabled;this.reset();if(this.enabled){this.rows=new Float64Array(this.capacity*CPU_STRIDE);this.stages=new Float64Array(CPU_STAGES.length);this.gameStages=new Float64Array(GAME_STAGES.length);}else{this.rows=null;this.stages=null;this.gameStages=null;}return this;}
 reset(){this.length=0;this.cursor=0;this.frame=-1;this.stage=0;this.last=0;this.started=0;this.previousFrame=-1;this.clearGame();}
 // Accumulate fixed steps even when the presentation cap skips a callback.
 clearGame(){if(this.gameMeasured)this.gameStages?.fill(0);this.gameMeasured=false;}
 gameMark(name,start,now=performance.now()){
  if(this.enabled){if(!Object.hasOwn(GAME_INDEX,name))throw Error('Unknown CPU game stage');this.gameStages[GAME_INDEX[name]]+=Math.max(0,now-start);this.gameMeasured=true;}
  return now;
 }
 begin(frame,now){if(!this.enabled)return;this.frame=frame;this.started=now;this.last=now;this.stage=0;}
 mark(now=performance.now()){if(!this.enabled||this.frame<0||this.stage>=CPU_STAGES.length)return;this.stages[this.stage++]=Math.max(0,now-this.last);this.last=now;}
 record(frame,frameIntervalMs,gameMs,stats,batches,timing,fps){
  if(!this.enabled||frame!==this.frame||this.stage!==CPU_STAGES.length)return false;
  const offset=this.cursor*CPU_STRIDE,d=this.rows;
  d[offset]=frame;d[offset+1]=this.started;d[offset+2]=frame===this.previousFrame+1&&this.previousFrame>=0?(frameIntervalMs??NaN):NaN;d[offset+3]=gameMs??NaN;d[offset+4]=stats.cpuSubmitMs??NaN;d[offset+5]=stats.drawCalls??0;d[offset+6]=stats.shadowDrawCalls??0;d[offset+7]=stats.particleInstances??0;d[offset+8]=stats.particleEstimatedPixels??0;d[offset+9]=batches;d.set(this.stages,offset+10);
  const tail=offset+10+CPU_STAGES.length;
  d[tail]=stats.shadowCachedViews??0;d[tail+1]=stats.shadowCoarseRejectedBatches??0;
  d[tail+2]=timing?.rafCallbacks??NaN;d[tail+3]=timing?.rafMaxGapMs??NaN;d[tail+4]=fps>0?1000/fps:NaN;
  if(this.gameMeasured)d.set(this.gameStages,tail+5);else d.fill(NaN,tail+5,offset+CPU_STRIDE);
  this.clearGame();
  this.cursor=(this.cursor+1)%this.capacity;this.length=Math.min(this.capacity,this.length+1);this.previousFrame=frame;this.frame=-1;return true;
 }
 report(){
  if(!this.enabled)return {enabled:false,samples:0};
  const rows=Array.from({length:this.length},(_,i)=>{const offset=((this.cursor-this.length+i+this.capacity)%this.capacity)*CPU_STRIDE;return Object.fromEntries(CPU_FIELDS.map((k,j)=>[k,Number.isFinite(this.rows[offset+j])?this.rows[offset+j]:null]));});
  const metrics=Object.fromEntries(['frameIntervalMs','gameMs','renderMs','rafCallbacks','rafMaxGapMs',...CPU_STAGES,...GAME_STAGES].map(k=>[k,cpuSummary(rows.map(r=>r[k]))]));
  const spikes=rows.filter(r=>Number.isFinite(r.renderMs)).sort((a,b)=>(b.renderMs+(b.gameMs??0))-(a.renderMs+(a.gameMs??0))).slice(0,5);
  const intervalSpikes=rows.map((r,i)=>({r,prior:i&&rows[i-1].frame===r.frame-1?rows[i-1]:null})).filter(({r})=>Number.isFinite(r.frameIntervalMs)).sort((a,b)=>b.r.frameIntervalMs-a.r.frameIntervalMs).slice(0,5).map(({r,prior})=>({frame:r.frame,frameIntervalMs:r.frameIntervalMs,rafCallbacks:r.rafCallbacks,rafMaxGapMs:r.rafMaxGapMs,previousFrame:prior}));
  const paced=rows.filter(r=>Number.isFinite(r.frameIntervalMs)&&Number.isFinite(r.targetIntervalMs));
  const missed= paced.filter(r=>r.frameIntervalMs>r.targetIntervalMs*1.5);
  const pacing={samples:paced.length,longIntervals:missed.length,multipleCallbacks:missed.filter(r=>r.rafCallbacks>1).length,singleCallback:missed.filter(r=>r.rafCallbacks===1).length};
  return {enabled:true,samples:rows.length,capacity:this.capacity,bufferBytes:this.rows.byteLength+this.stages.byteLength+this.gameStages.byteLength,mode:'CPU wall clock; frameIntervalMs precedes the recorded render; audit/direct renders excluded; game stages accumulate between presentations while capture is active; no causal GPU attribution',metrics,spikes,intervalSpikes,pacing};
 }
}
