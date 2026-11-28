import {boxGeometry} from '../../src/renderer/geometry.js';
import {releaseStaticMesh} from '../../src/gpu/resources.js';
import {floorUV2} from './bake-layout.js';
export function decodeBakedFloor(buffer,expected){
 const v=new DataView(buffer);if(v.byteLength<8)throw Error('Truncated irradiance');const w=v.getUint32(0,true),h=v.getUint32(4,true);
 if(w!==expected||h!==expected||v.byteLength!==8+w*h*12)throw Error('Invalid irradiance dimensions');
 const rgb=new Float32Array(w*h*3);for(let i=0;i<rgb.length;i++){const x=v.getFloat32(8+i*4,true);if(!Number.isFinite(x)||x<0||x>65504)throw Error('Invalid irradiance value');rgb[i]=x;}return {w,h,rgb};
}
// The slider crossfades from normal lighting to a conservative mixed estimate.
// At 100%, 80% baked diffuse / 20% unoccluded environment. Above 100%, boost the baked term only.
export function floorLightmapSettings(value){const v=Number(value);if(!Number.isFinite(v)||v<0||v>2)throw Error('Invalid demo GI strength');return {intensity:Math.max(1,v),blend:.8*Math.min(1,v)};}
export function installBakedFloor({renderer:r,entity,mesh,material,options,scene,config,preview,strength,compatible,message,format='auto'}){
 let prepared=null,loading=false,active=false,error=null;
 const requested=()=>preview.checked&&r.bakingLights!=='off';
 function select(next){if(next!==active){entity.updateComponent('render',{mesh:next?prepared.mesh:mesh,material:next?prepared.material:material});active=next;}}
 function sync(){select(!!(prepared&&requested()&&compatible()&&floorLightmapSettings(strength.value).blend>0));
 message.textContent=error?`Bake no disponible: ${error}`:loading?'Cargando irradiancia precalculada…':active?`GI estática · ${config.resolution}² · ${prepared.atlas.format??format} · suelo · ${config.hour} h · ${Math.round(floorLightmapSettings(strength.value).blend*100)}% bake`:r.bakingLights==='off'?'AutoBake OFF: iluminación ambiental normal.':preview.checked&&prepared&&Number(strength.value)===0?'GI al 0%: iluminación ambiental normal.':preview.checked?'Bake suspendido: requiere hora original, cielo e IBL originales, sin clima.':'GI OFF: iluminación ambiental normal.';}
 function release(a){if(a.material){r.materials.delete(a.material);r.resources.release(a.material.buffer);}if(a.mesh)releaseStaticMesh(r,a.mesh);if(a.atlas)r.releaseTexture(a.atlas);}
 async function apply(){if(loading)return;error=null;if(requested()&&!prepared){loading=true;preview.disabled=true;sync();const a={};try{const res=await fetch(new URL(`./assets/${scene}-irradiance.bin`,import.meta.url));if(!res.ok)throw Error(`HTTP ${res.status}`);const {w,h,rgb}=decodeBakedFloor(await res.arrayBuffer(),config.resolution);a.mesh=r.createMesh(floorUV2(boxGeometry()));a.atlas=r.createLightmap(w,h,rgb,{format});a.material=await r.createLightmappedMaterial({...options,lightmap:{texture:a.atlas,...floorLightmapSettings(strength.value)}});const current=floorLightmapSettings(strength.value);r.setLightmapIntensity(a.material,current.intensity);r.setLightmapBlend(a.material,current.blend);prepared=a;}catch(e){release(a);preview.checked=false;error=String(e.message??e);}finally{loading=false;preview.disabled=false;}}
 sync();if(!requested()&&prepared){release(prepared);prepared=null;}}
 // Actual scene comparison, only while the caller has paused gameplay. No live readback.
 async function compareActive(camera){
  if(!prepared||!active)return {skipped:'Bake not active at reference lighting',state:report()};
  const d=r.device;d.pushErrorScope('validation');
  try{
   const sample=async()=>{r.render(camera);const coldDraws=r.stats.drawCalls,coldDispatches=r.stats.dispatches;await d.queue.onSubmittedWorkDone();r.render(camera);const pixels=await r.readHDR();return {pixels,draws:r.stats.drawCalls,dispatches:r.stats.dispatches,coldDraws,coldDispatches};};
   const on=await sample();select(false);const off=await sample();select(true);const restored=await sample();
   if(on.pixels.length!==off.pixels.length||on.pixels.length!==restored.pixels.length)throw Error('Bake comparison resolution changed');
   let changedPixels=0,restoreChannels=0;for(let i=0;i<on.pixels.length;i+=4){if(on.pixels[i]!==off.pixels[i]||on.pixels[i+1]!==off.pixels[i+1]||on.pixels[i+2]!==off.pixels[i+2])changedPixels++;for(let k=0;k<4;k++)restoreChannels+=Number(on.pixels[i+k]!==restored.pixels[i+k]);}
   return {mode:'Paused live scene HDR A/B, one warm frame per state; not a performance benchmark; unrelated pending scene work may affect restore',changedPixels,totalPixels:on.pixels.length/4,restoreChannels,onDraws:on.draws,offDraws:off.draws,onDispatches:on.dispatches,offDispatches:off.dispatches,coldOnDraws:on.coldDraws,coldOffDraws:off.coldDraws,coldOnDispatches:on.coldDispatches,coldOffDispatches:off.coldDispatches,atlasFormat:prepared.atlas.format,atlasBytes:prepared.atlas.bytes,state:report()};
  }finally{try{sync();r.render(camera);await d.queue.onSubmittedWorkDone();}finally{const validation=await d.popErrorScope();if(validation)throw Error(validation.message);}}
 }
 // An audit may test a disabled preview at the reference lighting, then
 // restore the exact UI selection and dispose only temporary assets.
 async function compare(camera){
  if(active)return compareActive(camera);
  if(loading||!compatible()||r.bakingLights==='off')return {skipped:'Bake not available at reference lighting',state:report()};
  const before=report(),oldPrepared=prepared,oldStrength=strength.value,oldError=error;
  let result;
  try{preview.checked=true;strength.value='1';await apply();strength.oninput();result=await compareActive(camera);}
  finally{
   select(false);preview.checked=before.requested;strength.value=oldStrength;
   if(prepared!==oldPrepared){if(prepared)release(prepared);prepared=oldPrepared;}
   error=oldError;strength.oninput();sync();
  }
  return {...result,temporary:true,previousState:before,restoredState:report()};
 }
 function report(){return {requested:preview.checked,bakingLights:r.bakingLights??'autobake',active,prepared:!!prepared,compatible:compatible(),error,resolution:config.resolution,format:prepared?.atlas.format??null,atlasBytes:prepared?.atlas.bytes??0,hour:config.hour,strength:Number(strength.value),...floorLightmapSettings(strength.value)};}
 preview.onchange=apply;strength.oninput=()=>{if(prepared){const {intensity,blend}=floorLightmapSettings(strength.value);r.setLightmapIntensity(prepared.material,intensity);r.setLightmapBlend(prepared.material,blend);}sync();};return {apply,sync,compare,report};
}
