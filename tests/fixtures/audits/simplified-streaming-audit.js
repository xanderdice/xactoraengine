import {World} from '../../../src/core/world.js';
import {StaticAssetStreaming} from '../../../src/streaming/static-assets.js';
import {loadGLB} from '../../../src/assets/glb.js';
import {staticWorldGLB} from '../../../editor/public/audits/static-streaming-audit.js';
import {projectedErrorPixels} from '../../../src/streaming/simplified-pages.js';
import {worldBounds} from '../../../src/streaming/visibility-priority.js';
export async function auditSimplifiedStreaming(renderer){
 if(typeof Worker!=='function')return {mode:'Exact fallback; simplification requires Workers',supported:false};
 const world=new World(),manager=new StaticAssetStreaming(renderer,world),engine={world,renderer,staticStreaming:manager,createActant:n=>world.createActant(n)},baseline=renderer.resources.bytes,cam=world.createActant('SSE camera'),distance=Math.max(30000,(renderer.height||480)*80);let model,clone;
 cam.addComponent('camera',{far:distance*4,fov:60,target:[384,0,384]});cam.transform.setPosition(384,distance,-distance);
 const coverage=()=>{for(const s of manager.sources){for(const p of s.asset.pages){const g=p.group;if(g){const count=g.children.filter(x=>s.activePages.has(x)).length,proxy=Number(s.activePages.has(g.proxy))+Number(s.activePages.has(g.simplified));if(proxy>1||proxy&&count||!proxy&&count!==g.children.length)throw Error('HLOD coverage incomplete or overlapping');}else if(!s.activePages.has(p))throw Error('Uncovered detail page');}}};
 const settle=(check=false)=>{for(let i=0;i<1024;i++){manager.update(cam);if(check)coverage();if(manager.failures)throw Error(manager.lastError??'HLOD upload failed');if(!manager.dirty&&manager.cursor>=manager.candidates.length){const s=manager.report();if(s.residentPages===s.desiredPages&&!s.hlod.transitionBlocked)return s;}}throw Error('Simplified HLOD did not settle');};
 try{
  manager.hlodEnabled=false;model=await loadGLB(engine,staticWorldGLB(),{autoLOD:false,autoImpostor:false});const detailed=settle();coverage();if(detailed.hlod.activeTriangles!==18432)throw Error('Detail baseline incomplete');
  manager.hlodEnabled=true;manager.simplifiedEnabled=false;const exact=settle(true);if(exact.hlod.activeTriangles!==18432)throw Error('Exact baseline incomplete');
  manager.simplifiedEnabled=true;const simplified=settle(true);if(!simplified.hlod.activeSimplifiedInstances||simplified.hlod.activeTriangles>=exact.hlod.activeTriangles||simplified.geometryBytes>=exact.geometryBytes)throw Error('Simplification did not reduce geometry');
  const snapshot=manager.visibility.snapshot(cam);let maxProjectedErrorPixels=0;const source=[...manager.sources][0],transform=source.actant.transform.update();for(const p of source.activePages)if(p.geometricError>0)maxProjectedErrorPixels=Math.max(maxProjectedErrorPixels,projectedErrorPixels(p.geometricError,transform,worldBounds(p,transform),snapshot));
  clone=model.instantiate({compact:true});const shared=settle();coverage();if(shared.geometryBytes!==simplified.geometryBytes||clone.meshes.some(m=>!model.meshes.includes(m)))throw Error('Simplified buffers not shared');clone.destroy();clone=null;
  manager.simplifiedEnabled=false;const restored=settle(true);if(restored.hlod.activeTriangles!==18432||restored.hlod.activeSimplifiedInstances)throw Error('Exact restoration failed');
  cam.transform.setPosition(384,100,384);manager.simplifiedEnabled=true;const refined=settle(true);if(refined.hlod.activeTriangles!==18432||refined.hlod.activeProxyInstances)throw Error('Near refinement failed');
  model.destroy();model=null;if(manager.bytes||manager.sourceBytes||renderer.resources.bytes!==baseline)throw Error('Simplified HLOD resource leak');
  return {mode:'Worker preprocessing, CPU SSE, native buffer allocation in browser; no pixel or GPU timing benchmark',supported:true,detailed,exact,simplified,shared,restored,refined,maxProjectedErrorPixels,triangleReductionPercent:100*(1-simplified.hlod.activeTriangles/exact.hlod.activeTriangles),geometryReductionPercent:100*(1-simplified.geometryBytes/exact.geometryBytes),afterReleaseBytes:renderer.resources.bytes-baseline};
 }finally{clone?.destroy();model?.destroy();manager.close();world.root.children.forEach(e=>e.destroy());}
}
