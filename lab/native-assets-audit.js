import {__xactoraModule} from '../build/xactora-engine.min.js';
const {xactoraengine}=__xactoraModule('src/engine.js');
import {auditNativeTextures} from '../editor/public/audits/texture-audit.js';
import {auditStaticStreaming} from '../editor/public/audits/static-streaming-audit.js';

// Reuse historical native oracles in isolated resource-only engines. No second
// simulation clock, project mutation, or additional application dependency.
export async function auditNativeAssets(onProgress){
 const checks={};
 for(const [name,run] of [['textures',auditNativeTextures],['staticStreaming',e=>auditStaticStreaming(e.renderer)]]){
  onProgress?.(`Native assets: ${name}`);
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
  let engine;const row={passed:false};
  try{
   engine=await xactoraengine.create(canvas,{quality:'performance'});
   row.result=await run(engine);
   row.passed=row.result.released===true&&row.result.passed!==false;
  }catch(error){row.error=String(error.message??error);row.stack=error.stack??null;}
  finally{
   try{await engine?.dispose();row.disposed=!!engine&&engine.renderer.resources.bytes===0;}
   catch(error){row.disposeError=String(error.message??error);row.disposed=false;}
   row.passed&&=row.disposed;canvas.width=canvas.height=1;checks[name]=row;
  }
 }
 return {scope:'Historical native texture, HDR, environment and static GLB streaming oracles; isolated resource-only engines, no project files, no physical VRAM claim',checks,passed:Object.values(checks).every(x=>x.passed)};
}
