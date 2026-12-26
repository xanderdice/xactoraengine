import {VisualStreaming} from '../../../src/streaming/visual.js';
import {terrainGeometry,TILE} from '../../../editor/public/audits/mountain-geometry.js';
const module=new URL('../../../editor/public/audits/mountain-geometry.js',import.meta.url);
const distribution=values=>{const v=[...values].sort((a,b)=>a-b),at=p=>v[Math.max(0,Math.ceil(v.length*p)-1)]??null;return {samples:v.length,p50:at(.5),p95:at(.95),p99:at(.99),max:v.at(-1)??null};};
const same=(a,b)=>a.radius===b.radius&&a.vertices.length===b.vertices.length&&a.indices.length===b.indices.length&&a.vertices.every((v,i)=>Object.is(v,b.vertices[i]))&&a.indices.every((v,i)=>v===b.indices[i]);
// The same procedural terrain, region itinerary and renderer allocations in both
// paths. Paused serialized test, not a frame-rate or GPU timestamp benchmark.
export async function auditAsyncStreaming(engine,camera,material){
 const r=engine.renderer,w=engine.world,cam=w.createActant('Async visual streaming audit camera'),actor=w.createActant('Persistent streaming audit actor'),physics=JSON.stringify(engine.physics.streaming.report()),owned=[];
 cam.addComponent('camera',{target:[0,100000,0],fov:60,near:.1,far:30});actor.addComponent('collider',{type:'box'});actor.transform.setPosition(0,100000,0);
 const move=(x,z)=>cam.transform.setPosition((x+.5)*TILE,100000,(z+.5)*TILE),contains=(x,z)=>Math.abs(z-10)<=1&&[10,22,34].some(cx=>Math.abs(x-cx)<=1),items=(geometry,x,z)=>[{geometry,material,position:[(x+.5)*TILE,100000,(z+.5)*TILE],castShadows:false}];
 const expected=terrainGeometry(10,10);let stream;const run=async worker=>{
  const updates=[],commits=[],prepare=[],start=performance.now();let peak=0,peakPrepared=0,peakReserved=0,checked=false,checkMs=0;stream=new VisualStreaming(r,w);
  const map=(g,x,z)=>{if(!checked&&x===10&&z===10){const t=performance.now();if(!same(g,expected))throw Error('Worker terrain mismatch');checkMs+=performance.now()-t;checked=true;}return items(g,x,z);};
  stream.configure({chunkSize:TILE,contains,source:(x,z)=>{const t=performance.now(),g=terrainGeometry(x,z);prepare.push(performance.now()-t);return items(g,x,z);},worker:worker?{module,exportName:'terrainGeometry',resolve:map}:null});
  const settle=async()=>{for(let i=0;i<1200;i++){const loaded=stream.loaded;stream.update(cam);updates.push(stream.lastMs);const a=stream.report();if(stream.loaded!==loaded)commits.push(a.lastCommitMs);peak=Math.max(peak,a.geometryBytes);peakPrepared=Math.max(peakPrepared,a.preparedBytes,a.peakPreparedBytes);peakReserved=Math.max(peakReserved,a.worker?.reservedBytes??0);if(a.settled){if(a.failedChunks||a.missingChunks)throw Error(a.firstError??'Streaming audit missing regions');return a;}// Drain the tail even if fewer jobs remain than available worker slots.
      // Otherwise a tight synchronous loop starves the final message event.
      const capacity=stream.jobs&&!stream.jobs.unavailable?stream.jobs.limit:2;
      const hasUnscheduled=stream.order.some(t=>!stream.tiles.has(t.k)&&!stream.pending.has(t.k)&&!stream.errors.has(t.k)&&!stream.blocked.has(t.k));
      if(stream.pending.size&&(stream.pending.size>=capacity||!hasUnscheduled))await stream.waitForPreparation();}throw Error('Async visual streaming did not settle: '+JSON.stringify(stream.report()));};
  move(10,10);const initial=await settle();owned.push(...[...stream.tiles.values()].flatMap(t=>t.meshes));move(22,10);const distant=await settle();owned.push(...[...stream.tiles.values()].flatMap(t=>t.meshes));const elapsedMs=performance.now()-start,report=stream.report(),oldReleased=!stream.tiles.has('10,10');
  if(initial.residentChunks!==9||distant.residentChunks!==9||!oldReleased)throw Error('Async visual streaming residency mismatch');
  const result={initial,distant,elapsedMs,elapsedExcludingEquivalenceMs:Math.max(0,elapsedMs-checkMs),equivalenceCheckMs:checkMs,updateMs:distribution(updates),commitMs:distribution(commits),syncPrepareMs:distribution(prepare),peakGeometryBytes:peak,peakPreparedBytes:peakPrepared,peakReservedBytes:peakReserved,worker:report.worker,resolveMainMs:report.resolveMainMs,resolveMainMaxMs:report.resolveMainMaxMs,equal:worker?checked:null,oldReleased};
  if(worker&&!stream.jobs.unavailable){move(34,10);stream.update(cam);const old=[...stream.pending.values()];if(!old.length)throw Error('No pending worker cancellation to test');move(10,10);stream.update(cam);if(old.some(p=>!p.controller.signal.aborted))throw Error('Worker cancellation failed');const returned=await settle();owned.push(...[...stream.tiles.values()].flatMap(t=>t.meshes));result.cancellation={cancelled:stream.cancelled,workerCancelled:stream.jobs.stats.cancelled,staleResident:[...stream.tiles.values()].some(t=>Math.abs(t.x-34)<=1),returned:returned.residentChunks};if(!result.cancellation.workerCancelled||result.cancellation.staleResident)throw Error('Stale worker chunk');}
  stream.disable();return result;
 };
 let sync,async,physicsIndependent=false;try{sync=await run(false);async=await run(true);if(sync.peakGeometryBytes!==async.peakGeometryBytes||sync.distant.residentTriangles!==async.distant.residentTriangles)throw Error('Streaming paths differ');if(async.worker.mode==='worker'&&(!async.equal||!async.worker.completed||async.worker.transferredBytes<=0))throw Error('Worker path not exercised');physicsIndependent=JSON.stringify(engine.physics.streaming.report())===physics&&!actor.destroyed&&!!actor.getComponent('collider');}
 finally{stream?.disable();cam.destroy();actor.destroy();r.render(camera);}
 const released=owned.every(m=>!r.meshes.has(m)&&!r.resources.live.has(m.vertex)&&!r.resources.live.has(m.index));
 if(!released||stream.bytes||stream.pending.size||!physicsIndependent)throw Error('Async streaming cleanup failed');
 const reduction=(a,b)=>async.worker.mode==='worker'&&a>0?(a-b)/a*100:null;
 return {mode:'paused, CPU wall timings, GPU buffer allocations; no GPU timestamp comparison',workerSupported:async.worker.mode==='worker',sync,async,updateP95ReductionPercent:reduction(sync.updateMs.p95,async.updateMs.p95),maxUpdateReductionPercent:reduction(sync.updateMs.max,async.updateMs.max),physicsIndependent,released,afterReleaseBytes:stream.bytes};
}
