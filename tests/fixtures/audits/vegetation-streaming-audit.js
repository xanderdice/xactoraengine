import {VisualStreaming} from '../../../src/streaming/visual.js';
import {releaseStaticMesh} from '../../../src/gpu/resources.js';
import {boxGeometry} from '../../../src/renderer/geometry.js';
import {TILE,terrainGeometry,terrainSurface,vegetationPlacements} from '../../../editor/public/audits/mountain-geometry.js';
import {grassGeometry,vegetationItem} from '../../../editor/public/audits/mountain.js';
// Isolated regions, real shared GPU mesh allocations and a deterministic return.
export async function auditVegetationStreaming(engine,camera,material){
 const r=engine.renderer,w=engine.world,stream=new VisualStreaming(r,w),cam=w.createActant('Vegetation audit camera'),altitude=10000;
 let grass,rock,result;const owned=new Set();const physics=JSON.stringify(engine.physics.streaming.report()),before=r.resources.bytes;
 const snapshot=()=>[...stream.tiles.entries()].sort(([a],[b])=>a.localeCompare(b)).flatMap(([k,t])=>t.entities.slice(1).map(e=>[k,e.name,...e.transform.position,...e.transform.rotation,...e.transform.scale,...e.getComponent('render').color]));
 try{
  grass=r.createMesh(grassGeometry());rock=r.createMesh(boxGeometry());const sharedBytes=r.resources.bytes-before;
  const resolve=(geometry,x,z)=>[{geometry,material,position:[(x+.5)*TILE,altitude,(z+.5)*TILE],castShadows:false},...vegetationPlacements(geometry,x,z).map(p=>{const item=vegetationItem(p,grass,material,rock,material);item.position[1]+=altitude;item.castShadows=false;item.lod=false;return item;})];
  stream.configure({chunkSize:TILE,contains:(x,z)=>z===0&&[0,1,12,13].includes(x),source:(x,z)=>resolve(terrainGeometry(x,z),x,z),worker:{module:new URL('../../../editor/public/audits/mountain-geometry.js',import.meta.url),exportName:'terrainGeometry',resolve}});
  cam.addComponent('camera',{near:.1,far:30,fov:60,target:[32,altitude,32]});
  const move=x=>{const wx=(x+.5)*TILE,y=terrainSurface(wx,32)+altitude;cam.transform.setPosition(wx,y+12,32+10);cam.getComponent('camera').target=[wx,y,32];};
  const settle=async()=>{let maxCommitMs=0;for(let i=0;i<1200;i++){const committed=stream.update(cam);if(committed)maxCommitMs=Math.max(maxCommitMs,stream.uploadMs);if(stream.settled){const report=stream.report();for(const t of stream.tiles.values())for(const m of t.meshes)owned.add(m);if(report.failedChunks||report.missingChunks)throw Error('Vegetation chunk missing: '+report.firstError);return {...report,maxCommitMs};}await stream.waitForPreparation();}throw Error('Vegetation did not settle');};
  move(0);const initial=await settle(),first=snapshot(),old=[...stream.tiles.values()].flatMap(t=>t.entities),firstVisible=(await r.captureGeometryNow(cam)).visibleInstances;
  move(12);const distant=await settle(),secondVisible=(await r.captureGeometryNow(cam)).visibleInstances,oldReleased=old.every(e=>e.destroyed&&!w.actants.has(e.id));
  move(0);const returned=await settle(),deterministic=JSON.stringify(snapshot())===JSON.stringify(first),sharedRetained=r.meshes.has(grass)&&r.meshes.has(rock),physicsIndependent=JSON.stringify(engine.physics.streaming.report())===physics;
  if(!initial.sharedInstances||!distant.sharedInstances||!firstVisible||!secondVisible||!oldReleased||!deterministic||!sharedRetained||!physicsIndependent||initial.ownedMeshes!==2||distant.ownedMeshes!==2)throw Error('Vegetation streaming invariant failed');
  result={mode:'Two disjoint pairs of terrain chunks; native allocations and geometry visibility, not a sustained timing benchmark',initial,distant,returned,sharedBytes,fullRegionInstances:initial.sharedInstances+distant.sharedInstances,peakResidentInstances:Math.max(initial.sharedInstances,distant.sharedInstances,returned.sharedInstances),oldReleased,deterministic,sharedRetained,physicsIndependent,firstVisible,secondVisible};
 }finally{stream.disable();cam.destroy();if(grass)releaseStaticMesh(r,grass);if(rock)releaseStaticMesh(r,rock);r.render(camera);}
 const released=!stream.actantCount&&!stream.bytes&&[grass,rock,...owned].every(m=>!r.meshes.has(m)&&!r.resources.live.has(m.vertex)&&!r.resources.live.has(m.index));if(!released)throw Error('Vegetation resource leak');return {...result,released,afterReleaseBytes:stream.bytes,instanceReductionPercent:100*(1-result.peakResidentInstances/result.fullRegionInstances)};
}
