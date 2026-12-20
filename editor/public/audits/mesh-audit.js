import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {cookTriangleMesh,meshShape,meshTriangles} from '../../../src/physics/triangle-mesh.js';
import {bounds} from '../../../src/physics/spatial.js';
// A subdivided floor, overhead ceiling and wall: not representable by a heightfield.
export function tunnelGeometry(n=32){
 const v=[],i=[];function quad(a,b,c,d){const base=v.length/3;v.push(...a,...b,...c,...d);i.push(base,base+1,base+2,base,base+2,base+3);}
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){quad([x,0,z],[x,0,z+1],[x+1,0,z+1],[x+1,0,z]);quad([x,3,z],[x+1,3,z],[x+1,3,z+1],[x,3,z+1]);}
 for(let z=0;z<n;z++)quad([8,0,z],[8,3,z],[8,3,z+1],[8,0,z+1]);
 return {positions:new Float32Array(v),indices:new Uint16Array(i)};
}
export function auditMesh(){
 const {positions,indices}=tunnelGeometry(),start=performance.now(),asset=cookTriangleMesh(positions,indices),cookMs=performance.now()-start;
 const w=new World(),p=new Physics(w),e=w.createActant('Tunnel');e.addComponent('collider',{type:'trimesh',asset});const copy=w.createActant('Shared tunnel');copy.transform.setPosition(40,0,0);copy.addComponent('collider',{type:'trimesh',asset});
 const metrics={};[...meshTriangles(meshShape(asset),bounds([5.5,1,5.5],[.4,1,.4]),null,null,Infinity,metrics)];
 const floor=p.raycast([2.5,1,5.5],[0,-1,0]),ceiling=p.raycast([2.5,1,5.5],[0,1,0]),wall=p.sphereCast([5.5,1.5,5.5],.25,[1,0,0],{maxDistance:5}),shared=p.raycast([42.5,1,5.5],[0,-1,0]);
 const player=w.createActant('Actor');player.transform.setPosition(5.5,.05,5.5);const c=player.addComponent('character',{speed:4});p.setCharacterMove(player,1,0);const times=[];for(let i=0;i<180;i++){p.step(1/60);if(i>=20)times.push(p.stats.stepMs);}
 const position=Array.from(player.transform.position);if(!floor||Math.abs(floor.distance-1)>1e-5||!ceiling||Math.abs(ceiling.distance-2)>1e-5||!wall||Math.abs(wall.distance-2.25)>1e-4||shared?.actant!==copy||!c.grounded||position[0]<7.5||position[0]>7.7||metrics.triangles>=asset.triangleCount/10)throw Error('Mesh audit failed: '+JSON.stringify({position,grounded:c.grounded,metrics,floor:floor?.distance,ceiling:ceiling?.distance,wall:wall?.distance}));
 const s=p.streaming;s.configure({loadRadius:0,retainRadius:0,maxChunks:1,chunkSize:32,source:()=>({type:'trimesh',positions,indices})});s.update([[0,0,0]]);const resident=s.report();s.disable();if(resident.meshCount!==1||s.report().meshBytes!==0)throw Error('Mesh streaming audit failed');
 times.sort((a,b)=>a-b);return {simulation:true,triangles:asset.triangleCount,assetBytes:asset.bytes,sharedInstances:2,bvhNodesVisited:metrics.nodes,candidateTriangles:metrics.triangles,discardedPercent:100*(1-metrics.triangles/asset.triangleCount),floorDistance:floor.distance,ceilingDistance:ceiling.distance,sphereWallDistance:wall.distance,position,grounded:c.grounded,cookMs,cpuStepP50Ms:times[Math.floor(times.length*.5)],cpuStepP95Ms:times[Math.ceil(times.length*.95)-1],samples:times.length,streamedBytes:resident.meshBytes,afterReleaseBytes:s.report().meshBytes};
}
