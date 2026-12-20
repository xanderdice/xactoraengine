import {__xactoraModule} from '../../../build/xactora-engine.min.js';
const {xactoraengine}=__xactoraModule('src/engine.js');
const {VisualStreaming}=__xactoraModule('src/streaming/visual.js');
const {boxGeometry}=__xactoraModule('src/renderer/geometry.js');
const {World}=__xactoraModule('src/core/world.js');
const {StaticAssetStreaming}=__xactoraModule('src/streaming/static-assets.js');
const {loadGLB}=__xactoraModule('src/assets/glb.js');
// Standard, indexed GLB fixture, intentionally one large primitive. No bespoke
// streaming provider: the exact same importer used by application code is tested.
export function staticWorldGLB({segments=96,extent=768,alphaMode='OPAQUE',twoNodes=false}={}){
 const width=segments+1,positions=new Float32Array(width*width*3),indices=new Uint32Array(segments*segments*6);let i=0;
 for(let z=0;z<=segments;z++)for(let x=0;x<=segments;x++){const a=x*extent/segments,b=z*extent/segments;positions.set([-a,Math.sin(a*.01)*Math.cos(b*.01)*3,b],(z*width+x)*3);}
 for(let z=0;z<segments;z++)for(let x=0;x<segments;x++){const a=z*width+x;indices.set([a,a+1,a+width,a+1,a+width+1,a+width],i);i+=6;}
 const binLength=positions.byteLength+indices.byteLength,j={asset:{version:'2.0'},buffers:[{byteLength:binLength}],bufferViews:[{buffer:0,byteLength:positions.byteLength},{buffer:0,byteOffset:positions.byteLength,byteLength:indices.byteLength}],accessors:[{bufferView:0,componentType:5126,count:positions.length/3,type:'VEC3'},{bufferView:1,componentType:5125,count:indices.length,type:'SCALAR'}],materials:[{alphaMode}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}],nodes:[{mesh:0},...(twoNodes?[{mesh:0,translation:[-extent*2,0,0]}]:[])],scenes:[{nodes:twoNodes?[0,1]:[0]}],scene:0};
 const raw=new TextEncoder().encode(JSON.stringify(j)),n=Math.ceil(raw.length/4)*4,bytes=new Uint8Array(28+n+binLength),d=new DataView(bytes.buffer);[0x46546c67,2,bytes.length,n,0x4e4f534a].forEach((x,k)=>d.setUint32(k*4,x,true));bytes.fill(32,20,20+n);bytes.set(raw,20);d.setUint32(20+n,binLength,true);d.setUint32(24+n,0x004e4942,true);bytes.set(new Uint8Array(positions.buffer),28+n);bytes.set(new Uint8Array(indices.buffer),28+n+positions.byteLength);return bytes;
}
// Drain existing optional readbacks and LOD preparation before measuring the
// isolated fixture. No additional waits are introduced into gameplay.
export async function auditStaticStreaming(renderer){
 if(renderer.geometryPending)await renderer.geometryPending;
 await Promise.allSettled([...renderer.meshes].map(m=>m.lodJob).filter(Boolean));
 const before=new Map(renderer.resources.live);
 const world=new World(),procedural=new VisualStreaming(renderer,world),manager=new StaticAssetStreaming(renderer,world,procedural),engine={world,renderer,visualStreaming:procedural,staticStreaming:manager,createActant:n=>world.createActant(n)},baseline=renderer.resources.bytes,cam=world.createActant('Audit camera');cam.addComponent('camera',{far:70,fov:60});const collider=world.createActant('Independent collider');collider.addComponent('collider',{type:'box'});let model,clone;procedural.staticAssets=manager;engine.camera=cam;
 const settle=()=>{for(let i=0;i<1024;i++)manager.update(cam);const s=manager.report();if(s.failures||s.residentPages!==s.desiredPages)throw Error('Static asset streaming did not settle: '+JSON.stringify(s));return s;};
 try{const input=staticWorldGLB();model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});const initial=manager.report();if(initial.totalPages<2||initial.residentPages!==0||model.streaming.primitives!==1)throw Error('Automatic static GLB partition missing');
 const near=settle();const old=new Set(manager.resident.keys());if(!near.residentPages||near.residentPages>=initial.totalPages)throw Error('Expected partial residency');clone=model.instantiate({compact:true});const shared=settle();if(shared.geometryBytes!==near.geometryBytes||clone.meshes[0]!==model.meshes[0])throw Error('Shared page allocations duplicated');clone.destroy();clone=null;
 cam.transform.setPosition(768,0,768);const distant=settle();if([...old].some(p=>manager.resident.has(p)))throw Error('Old distant pages remained resident');if(!collider.getComponent('collider'))throw Error('Physics changed');
 // Exercise the real engine scheduling path with two simultaneous producers.
 cam.transform.setPosition(384,0,384);cam.getComponent('camera').far=180;
 const material=[...manager.sources][0].config.material,geometry=boxGeometry();
 procedural.configure({contains:(x,z)=>x>=4&&x<=8&&z>=4&&z<=8,source:(x,z)=>[{geometry,material,position:[x*64,0,z*64]}]});
 const turnOrder=[];let maxCommits=0,firstProcedural=null,firstImported=null,ticks=0;
 for(;ticks<1024;ticks++){const a=procedural.loaded,b=manager.loaded;xactoraengine.prototype.updateStreaming.call(engine);const p=procedural.loaded-a,g=manager.loaded-b;maxCommits=Math.max(maxCommits,p+g);if(p&&firstProcedural===null)firstProcedural=ticks;if(g&&firstImported===null)firstImported=ticks;if(turnOrder.length<12&&(p||g))turnOrder.push(p?'procedural':'GLB');if(procedural.settled&&manager.cursor>=manager.candidates.length&&!manager.dirty)break;}
 if(ticks>=1024||firstProcedural===null||firstImported===null||firstProcedural>1||firstImported>1||maxCommits>1||procedural.errors.size||manager.failures||procedural.tiles.size!==25)throw Error('Mixed streaming scheduling failed');
 const mixed={firstProceduralTick:firstProcedural,firstImportedTick:firstImported,maxCommitsPerTick:maxCommits,turnOrder,proceduralChunks:procedural.tiles.size,importedPages:manager.resident.size,combinedGeometryBytes:procedural.bytes+manager.bytes};
 procedural.disable();model.destroy();model=null;const released=manager.report();
 const after=renderer.resources.live,added=[...after].filter(([r])=>!before.has(r)).map(([,info])=>info),removed=[...before].filter(([r])=>!after.has(r)).map(([,info])=>info);
 const allocationDelta={beforeBytes:baseline,afterBytes:renderer.resources.bytes,added,removed,sourceBytes:released.sourceBytes,geometryBytes:released.geometryBytes,assets:released.assets,sources:released.sources,residentPages:released.residentPages,proceduralBytes:procedural.bytes,proceduralSourceBytes:procedural.sourceBytes,proceduralTiles:procedural.tiles.size};
 if(added.length||removed.length||released.sourceBytes||released.geometryBytes||released.assets||released.sources||released.residentPages||procedural.bytes||procedural.sourceBytes||procedural.tiles.size||renderer.resources.bytes!==baseline)throw Error('Static asset streaming leak or concurrent resource change: '+JSON.stringify(allocationDelta));return {mode:'CPU spatial selection, native GPU allocations; no GPU timestamp or pixel comparison',initial,near,shared,distant,mixed,geometryReductionPercent:100*(1-near.geometryBytes/initial.detailSourceBytes),physicsIndependent:true,released:true,allocationDelta,afterReleaseBytes:renderer.resources.bytes-baseline};
 }finally{procedural.disable();clone?.destroy();model?.destroy();manager.close();world.root.children.forEach(e=>e.destroy());}
}
