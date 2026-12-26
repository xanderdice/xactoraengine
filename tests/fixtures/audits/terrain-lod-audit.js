import {World} from '../../../src/core/world.js';
import {VisualStreaming} from '../../../src/streaming/visual.js';
import {terrainGeometry,TILE} from '../../../editor/public/audits/mountain-geometry.js';
// A low-relief deterministic test fixture, not a special rendering path.
export function terrainLODFixture(x,z){const g=terrainGeometry(x,z);for(let i=0;i<g.vertices.length;i+=8){const v=g.vertices;v[i+1]*=.01;const a=v[i+3]*.01,b=v[i+4],c=v[i+5]*.01,n=Math.hypot(a,b,c)||1;v[i+3]=a/n;v[i+4]=b/n;v[i+5]=c/n;}return g;}
export async function auditTerrainLOD(renderer,material){
 if(typeof Worker!=='function')return {supported:false,mode:'Exact fallback without Worker'};
 const world=new World(),stream=new VisualStreaming(renderer,world),cam=world.createActant('Terrain LOD audit camera'),baseline=renderer.resources.bytes,collider=world.createActant('Independent collider');collider.addComponent('collider',{type:'box'});
 cam.addComponent('camera',{far:850,fov:60,target:[64,0,32]});cam.transform.setPosition(64,100,-512);
 const lodEnabled=renderer.lod?.enabled;
 const items=(geometry,x,z)=>[{geometry,material,position:[(x+.5)*TILE,0,(z+.5)*TILE]}];
 const settle=async()=>{for(let i=0;i<200;i++){const old=stream.loaded+stream.terrainTransitions;stream.update(cam);if(stream.loaded+stream.terrainTransitions-old>1)throw Error('Multiple terrain uploads in one tick');if(stream.errors.size||stream.terrainFailures)throw Error(stream.report().firstError??'Terrain LOD transition failed');if(stream.settled)return stream.report();await stream.waitForPreparation();}throw Error('Terrain LOD did not settle');};
 try{if(renderer.lod)renderer.lod.enabled=true;stream.terrainLODEnabled=false;stream.configure({heightfieldLOD:true,chunkSize:TILE,contains:(x,z)=>z===0&&(x===0||x===1),source:(x,z)=>items(terrainLODFixture(x,z),x,z),worker:{module:new URL(import.meta.url),exportName:'terrainLODFixture',resolve:items}});
  const full=await settle();if(full.terrainLOD.materializations!==0||full.terrainLOD.sourceBytes>full.geometryBytes*1.02)throw Error('Terrain LOD retained unnecessary geometry');if(full.residentChunks!==2||full.residentTriangles!==4096)throw Error('Terrain LOD baseline incomplete');const entities=[...stream.tiles.values()].map(t=>t.entities[0]);
  stream.terrainLODEnabled=true;const coarse=await settle();if(coarse.residentChunks!==2||coarse.residentTriangles>=full.residentTriangles||coarse.geometryBytes>=full.geometryBytes||coarse.terrainLOD.transitions!==2||coarse.terrainLOD.materializations!==2)throw Error('Terrain LOD did not reduce geometry');
  cam.transform.setPosition(32,10,-16);const near=await settle();if(near.residentTriangles!==full.residentTriangles||near.geometryBytes!==full.geometryBytes||near.terrainLOD.levels[0]!==2||near.terrainLOD.materializations!==2)throw Error('Terrain LOD failed near refinement');
  if([...stream.tiles.values()].some(t=>!entities.includes(t.entities[0]))||!collider.getComponent('collider'))throw Error('Terrain LOD changed entities or physics');
  stream.disable();if(renderer.resources.bytes!==baseline||stream.sourceBytes)throw Error('Terrain LOD resource leak');
  return {supported:true,mode:'Low-relief test fixture; actual Workers and native GPU allocations in browser, no GPU timestamp or pixel comparison',full,coarse,near,triangleReductionPercent:100*(1-coarse.residentTriangles/full.residentTriangles),geometryReductionPercent:100*(1-coarse.geometryBytes/full.geometryBytes),afterReleaseBytes:renderer.resources.bytes-baseline,afterReleaseSourceBytes:stream.sourceBytes};
 }finally{if(renderer.lod)renderer.lod.enabled=lodEnabled;stream.disable();world.root.children.forEach(e=>e.destroy());}
}
