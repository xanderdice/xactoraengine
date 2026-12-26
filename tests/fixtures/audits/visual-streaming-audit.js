import {VisualStreaming} from '../../../src/streaming/visual.js';
import {boxGeometry} from '../../../src/renderer/geometry.js';
// Real GPU allocations, isolated camera and disposable static chunks.
export async function auditVisualStreaming(engine,camera,material){
 const r=engine.renderer,w=engine.world,stream=new VisualStreaming(r,w),size=64,side=1024,geometry=boxGeometry(),cam=w.createActant('Visual streaming audit camera'),actor=w.createActant('Persistent actor');
 const physics=JSON.stringify(engine.physics.streaming.report());let result,owned=[],peak=0,peakBytes=0,requests=0,checkedMeshes=0;const samples=[];
 cam.addComponent('camera',{target:[640,100000,620],fov:60,near:.1,far:30});actor.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});actor.transform.setPosition(640,100000,640);
 const settle=()=>{for(let i=0;i<1200;i++){stream.update(cam);const a=stream.report();samples.push(a.updateMs);peak=Math.max(peak,a.residentChunks);peakBytes=Math.max(peakBytes,a.geometryBytes);if(a.settled){if(a.missingChunks||a.failedChunks||a.pendingChunks||a.budgetBlockedChunks)throw Error('Visual streaming incomplete: '+JSON.stringify(a));return a;}}throw Error('Visual streaming did not settle');};
 const released=meshes=>meshes.every(m=>!r.meshes.has(m)&&!r.resources.live.has(m.vertex)&&!r.resources.live.has(m.index)&&!r.resources.live.has(m.uv2));
 const currentMeshes=()=>[...stream.tiles.values()].flatMap(t=>t.meshes);
 const move=(x,z)=>{cam.transform.setPosition((x+.5)*size,100000,(z+.5)*size+10);cam.getComponent('camera').target=[(x+.5)*size,100000,(z+.5)*size];};
 const sameResidency=(a,b)=>a.residentChunks===b.residentChunks&&a.residentActants===b.residentActants&&a.ownedMeshes===b.ownedMeshes&&a.geometryBytes===b.geometryBytes&&a.residentTriangles===b.residentTriangles;
 try{stream.configure({chunkSize:size,contains:(x,z)=>x>=0&&z>=0&&x<side&&z<side,source(x,z){requests++;return [{geometry,material,position:[(x+.5)*size,100000,(z+.5)*size],scale:[2,2,2],castShadows:false}];}});
 move(10,10);const initial=settle();owned=currentMeshes();const first=await r.captureGeometryNow(cam);
 const checkpoints=[];let distant,second,oldTileReleased=false;
 // Eight round trips between disjoint regions. Inspect each outgoing generation
 // immediately rather than keeping references to every destroyed GPU object.
 for(let i=0;i<16;i++){
  const previous=owned,previousActants=[...stream.tiles.values()].flatMap(t=>t.entities),outbound=i%2===0;
  move(outbound?22:10,10);const a=settle();owned=currentMeshes();
  if(!sameResidency(initial,a)||!released(previous)||previousActants.some(e=>!e.destroyed)||stream.tiles.has(outbound?'10,10':'22,10'))throw Error('Visual streaming round-trip ownership mismatch at '+i);
  checkedMeshes+=previous.length;oldTileReleased=true;
  const count=requests;stream.update(cam);if(requests!==count)throw Error('Settled streaming requested redundant geometry');
  checkpoints.push({step:i+1,residentChunks:a.residentChunks,geometryBytes:a.geometryBytes,loaded:a.loadedChunks,unloaded:a.unloadedChunks});
  if(i===0){distant=a;second=await r.captureGeometryNow(cam);}
 }
 const returned=await r.captureGeometryNow(cam),physicsIndependent=JSON.stringify(engine.physics.streaming.report())===physics&&!actor.destroyed&&!!actor.getComponent('collider');
 if(!oldTileReleased||!physicsIndependent||first.visibleInstances<1||second.visibleInstances<1||returned.visibleInstances!==first.visibleInstances)throw Error('Visual streaming audit failed');
 samples.sort((a,b)=>a-b);result={mode:'Paused serialized allocation stress; not sustained FPS or driver memory measurement',virtualChunks:side*side,worldSideMeters:side*size,requests,peakResidentChunks:peak,peakResidentPercent:peak/(side*side)*100,peakGeometryBytes:peakBytes,initial,distant,roundTrips:8,checkpoints,checkedMeshes,firstVisible:first.visibleInstances,secondVisible:second.visibleInstances,returnedVisible:returned.visibleInstances,oldTileReleased,physicsIndependent,cpuUpdateSamples:samples.length,cpuUpdateP50Ms:samples[Math.floor(samples.length/2)],cpuUpdateP95Ms:samples[Math.ceil(samples.length*.95)-1],cpuUpdateP99Ms:samples[Math.ceil(samples.length*.99)-1]};
 }finally{stream.disable();cam.destroy();actor.destroy();r.render(camera);}
 if(!released(owned)||stream.bytes||stream.pending.size||stream.tiles.size)throw Error('Visual streaming resource leak');return {...result,checkedMeshes:checkedMeshes+owned.length,released:true,afterReleaseBytes:stream.bytes};
}
