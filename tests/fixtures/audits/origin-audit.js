import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {VisualStreaming} from '../../../src/streaming/visual.js';
import {boxGeometry} from '../../../src/renderer/geometry.js';
import {lookAt,perspective,multiply} from '../../../src/core/math.js';
// Isolated world: never shift the active demo or its script-owned coordinates.
export async function auditFloatingOrigin(renderer,material){
 const w=new World(),physics=new Physics(w),visual=new VisualStreaming(renderer,w),size=64,base=1_000_000_000,tile=base/size,geometry=boxGeometry(),source=(x,z)=>[{geometry,material,position:[x*size+8.125,0,z*size+8.25]}];
 w.rebaseOrigin(base,-base);
 const cam=w.createActant('Origin camera'),child=w.createActant('Child'),parent=w.createActant('Parent');parent.addChild(child);parent.transform.setPosition(8.125,1,8.25);child.transform.setPosition(.125,2,.25);cam.transform.setPosition(8.125,5,15.25);cam.addComponent('camera',{target:[8.125,0,8.25],far:30,near:.1,fov:60});
 const stream=physics.streaming;let visualRequests=0,physicsRequests=0;const before=renderer.resources.bytes;
 const allowed=(x,z)=>x===tile&&z===-tile;
 visual.configure({chunkSize:size,contains:allowed,source:(x,z)=>{visualRequests++;return source(x,z);}});
 stream.configure({chunkSize:size,loadRadius:0,retainRadius:0,maxChunks:1,source:(x,z)=>{physicsRequests++;return {type:'heightfield',width:2,depth:2,heights:new Float32Array(4).fill(2),boxes:new Float64Array([x*size+8.125,4,z*size+8.25,.25,.5,.25])};}});stream.setAnchors([cam]);
 const settle=()=>{for(let i=0;i<20&&!visual.settled;i++)visual.update(cam);if(!visual.settled||visual.report().failedChunks||visual.tiles.size!==1)throw Error('Origin visual stream did not settle');stream.update();};
 const sample=()=>{const p=w.toLocal([base+8.125,10,-base+8.25]),hit=physics.raycast(p,[0,-1,0],{maxDistance:20}),ground=physics.raycast(w.toLocal([base+12,10,-base+12]),[0,-1,0],{maxDistance:20}),m=cam.transform.update(),eye=Array.from(m.subarray(12,15)),vp=multiply(perspective(Math.PI/3,1,.1,30),lookAt(eye,cam.getComponent('camera').target)),t=visual.tiles.values().next().value.entities[0].transform.update(),point=Array.from(t.subarray(12,15)),clip=Array.from({length:4},(_,i)=>vp[i]*point[0]+vp[i+4]*point[1]+vp[i+8]*point[2]+vp[i+12]);if(!hit||!ground)throw Error('Missing origin collider');return {boxDistance:hit.distance,groundDistance:ground.distance,globalChild:w.toGlobal(child.transform.update().subarray(12,15)),globalMesh:w.toGlobal(point),clip};};
 let result;
 try{settle();const first=sample(),resident=visual.tiles.values().next().value,physicsTile=stream.tiles.values().next().value;w.rebaseOrigin(16,-16);visual.update(cam);stream.update();const shifted=sample();w.rebaseOrigin(-16,16);visual.update(cam);stream.update();const returned=sample();const maxDelta=Math.max(...first.clip.map((v,i)=>Math.abs(v-shifted.clip[i])),...first.clip.map((v,i)=>Math.abs(v-returned.clip[i])));const stable=resident===visual.tiles.values().next().value&&physicsTile===stream.tiles.values().next().value&&visualRequests===1&&physicsRequests===1;if(!stable||first.boxDistance!==5.5||first.groundDistance!==8||JSON.stringify(first.globalChild)!==JSON.stringify(shifted.globalChild)||JSON.stringify(first.globalMesh)!==JSON.stringify(shifted.globalMesh)||first.boxDistance!==shifted.boxDistance||first.groundDistance!==shifted.groundDistance||maxDelta>1e-4||JSON.stringify(first)!==JSON.stringify(returned))throw Error('Floating origin invariant failed');result={mode:'Isolated world; CPU matrices, real physics queries and native visual mesh allocations; no rendered pixel comparison',globalOrigin:w.origin,shifts:w.originShifts,first,shifted,returned,maxClipDelta:maxDelta,stable,visualRequests,physicsRequests,residentBytes:visual.bytes,absoluteF32Error:Math.abs(Math.fround(base+8.125)-(base+8.125)),localF32Error:Math.abs(Math.fround(8.125)-8.125)};}
 finally{visual.disable();stream.disable();}
 const afterReleaseBytes=renderer.resources.bytes-before;if(afterReleaseBytes!==0)throw Error('Origin mesh resource leak');return {...result,afterReleaseBytes};
}
