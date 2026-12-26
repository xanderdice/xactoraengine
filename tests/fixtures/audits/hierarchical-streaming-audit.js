import {World} from '../../../src/core/world.js';
import {StaticAssetStreaming} from '../../../src/streaming/static-assets.js';
import {VisualStreaming} from '../../../src/streaming/visual.js';
import {StreamingVisibility,classifyStreamingBounds} from '../../../src/streaming/visibility-priority.js';
import {boxGeometry} from '../../../src/renderer/geometry.js';
import {loadGLB} from '../../../src/assets/glb.js';
import {staticWorldGLB} from '../../../editor/public/audits/static-streaming-audit.js';
// Same core import and residency code as applications, native buffer allocation
// in browser. Render-component counts are not GPU draw/triangle timings.
export async function auditHierarchicalStreaming(renderer){
 const world=new World(),manager=new StaticAssetStreaming(renderer,world),engine={world,renderer,staticStreaming:manager,createActant:n=>world.createActant(n)},baseline=renderer.resources.bytes,cam=world.createActant('Audit camera'),distance=Math.max(2500,(renderer.height||480)*12),samples=[];
 cam.addComponent('camera',{far:distance*4,fov:60,target:[384,0,384]});cam.transform.setPosition(384,distance,-distance);const collider=world.createActant('Independent physics');collider.addComponent('collider',{type:'box'});let model,clone,wall,mesh,material,proc;
 const activeTriangles=()=>model.meshes.reduce((n,m)=>n+m.indexCount/3,0);
 const settle=(exact=false)=>{for(let i=0;i<1024;i++){const t=performance.now();manager.update(cam);samples.push(performance.now()-t);if(exact&&activeTriangles()!==18432)throw Error('HLOD replacement lost or duplicated triangle coverage');if(manager.failures)throw Error(manager.lastError??'HLOD upload failed');if(!manager.dirty&&manager.cursor>=manager.candidates.length){const s=manager.report();if(s.residentPages===s.desiredPages&&!s.hlod.transitionBlocked)return s;}}throw Error('HLOD did not settle: '+JSON.stringify(manager.report()));};
 const box=(x,z)=>({low:[x-1,-1,z-1],high:[x+1,1,z+1]});
 try{
  model=await loadGLB(engine,staticWorldGLB(),{autoLOD:false,autoImpostor:false,streamingOptions:{simplifiedHLOD:false}});manager.hlodEnabled=false;const detailed=settle();if(detailed.hlod.activeRenderPages!==36||activeTriangles()!==18432)throw Error('HLOD baseline incomplete');
  manager.hlodEnabled=true;const coarse=settle(true);if(coarse.hlod.activeRenderPages>=detailed.hlod.activeRenderPages||!coarse.hlod.activeProxyInstances||coarse.geometryBytes>detailed.geometryBytes)throw Error('HLOD did not merge distant pages');
  clone=model.instantiate({compact:true});const shared=settle(true);if(shared.geometryBytes!==coarse.geometryBytes||clone.meshes.some(m=>!model.meshes.includes(m)))throw Error('HLOD duplicate allocations');clone.destroy();clone=null;
  manager.hlodEnabled=false;const refined=settle(true);if(refined.hlod.activeProxyInstances||refined.hlod.activeRenderPages!==36)throw Error('HLOD refinement incomplete');model.destroy();model=null;
  // Certified solid box only. Isolate the scheduler's settings from the demo UI.
  const viewRenderer={width:Math.max(renderer.width||640,renderer.height||480),height:renderer.height||480,culling:true,occlusion:{enabled:true},meshes:renderer.meshes,materials:renderer.materials};
  mesh=renderer.createMesh(boxGeometry());material=renderer.createMaterial({alphaMode:'opaque'});wall=world.createActant('Verified occluder');wall.transform.setPosition(0,0,-10).setScale(12,12,2);wall.addComponent('render',{mesh,material,occluder:true});
  cam.transform.setPosition(0,0,0);cam.updateComponent('camera',{target:[0,0,-1],fov:90,far:100});const visibility=new StreamingVisibility(viewRenderer,world),snapshot=visibility.snapshot(cam,0),hidden=classifyStreamingBounds(snapshot,box(0,-24)),visible=classifyStreamingBounds(snapshot,box(20,-24));
  if(hidden!==2||visible!==0)throw Error('Streaming occlusion priority fixture mismatch');
  // Same scheduler prioritizes both sources; all chunks must still load.
  proc=new VisualStreaming(renderer,world);proc.visibility=visibility;const requests=[];
  proc.configure({chunkSize:8,contains:(x,z)=>z===-3&&[0,2].includes(x),bounds:(x,z)=>box(x===0?0:20,z*8),source:(x,z)=>{requests.push(x);return [{mesh,material,position:[x*8,0,z*8]}];}});
  for(let i=0;i<10;i++)proc.update(cam);const priority=proc.report();if(requests.join(',')!=='2,0'||priority.residentChunks!==2)throw Error('Occlusion changed residency or failed to prioritize');proc.disable();
  wall.setEnabled(false);const revealed=classifyStreamingBounds(visibility.snapshot(cam,performance.now()+200),box(0,-24));if(revealed!==0||!collider.getComponent('collider'))throw Error('Occlusion reveal or physics failed');
  wall.destroy();wall=null;renderer.meshes.delete(mesh);renderer.resources.release(mesh.vertex);renderer.resources.release(mesh.index);mesh=null;renderer.materials.delete(material);renderer.resources.release(material.buffer);material=null;
  if(manager.bytes||manager.sourceBytes||renderer.resources.bytes!==baseline)throw Error('HLOD streaming allocation leak');
  samples.sort((a,b)=>a-b);const pct=p=>samples[Math.floor((samples.length-1)*p)];return {mode:'Exact mesh merge; native GPU allocations in browser, CPU scheduling only; no GPU draw/timestamp/pixel comparison',detailed,coarse,shared,refined,renderUnitReductionPercent:100*(1-coarse.hlod.activeRenderPages/detailed.hlod.activeRenderPages),triangleReductionPercent:0,exactTriangleCoverage:true,occlusionPriority:{hidden,visible,revealed,requestOrder:requests,residentChunks:priority.residentChunks},physicsIndependent:true,updateMs:{samples:samples.length,p50:pct(.5),p95:pct(.95),max:samples.at(-1)},afterReleaseBytes:renderer.resources.bytes-baseline};
 }finally{proc?.disable();clone?.destroy();model?.destroy();manager.close();wall?.destroy();if(mesh){renderer.meshes.delete(mesh);renderer.resources.release(mesh.vertex);renderer.resources.release(mesh.index);}if(material){renderer.materials.delete(material);renderer.resources.release(material.buffer);}world.root.children.forEach(e=>e.destroy());}
}
