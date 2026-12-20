import {__xactoraModule} from '../build/xactora-engine.min.js';
const {openProjectGame}=__xactoraModule('src/assets/project-game.js');
import {proceduralSource} from './procedural-source.js';
const {PARTICLE_BYTES}=__xactoraModule('src/renderer/particles.js');
const {vfxPresetNames}=__xactoraModule('src/renderer/particle-settings.js');
// Real shader compilation and raster output, not a visual realism score.
export async function auditVFX(){
 const canvas=document.createElement('canvas');canvas.style.cssText='width:480px;height:270px;display:block';document.body.append(canvas);
 const image=document.createElement('canvas');image.width=480;image.height=270;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';
 const row={scope:'Native Worker/WebGPU, authored procedural VFX; pixel change, camera, budget, disable and disposal; not photorealism or low-end certification'};let game;
 try{
  const source=proceduralSource(),doc=await source.readScene(),root=doc.entities[doc.root],template=doc.entities.cube;
  delete doc.entities.cube;root.children=root.children.filter(x=>x!=='cube');
  doc.settings.environment.background.color=[.25,.25,.25,1];doc.settings.rendering.tonemap='none';
  for(const [i,preset] of ['fire','smoke','fireball','sparks'].entries()){
   const id='particleSystem-'+preset;root.children.push(id);doc.entities[id]={...structuredClone(template),resource_id:id,name:id,enabled:false,position:[(i-1.5)*1.3,-.4,2],components:{particleSystem:{enabled:true,preset,...(preset==='smoke'?{color:[.06,.06,.06,.65]}:{})}}};
  }
  source.manifest.settings={quality:'performance',fps:30,resolution:[480,270],adaptiveQuality:false};source.readScene=async()=>structuredClone(doc);
  game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false}});
  const r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');let captures=0;
  r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target){ctx.drawImage(canvas,0,0,480,270);captures++;}return result;};
  const pixels=()=>ctx.getImageData(0,0,480,270).data;
  const edit=async entries=>{const before=game.presentation().submitted;await game.editActants(entries);await game.waitForPresentation({after:before});};
  const step=async()=>{const before=game.presentation().submitted;await game.step();await game.waitForPresentation({after:before});};
  const metrics=()=>({instances:r.stats.particleInstances,draws:r.stats.particleDraws,bytes:r.stats.particleBytes,estimatedPixels:r.stats.particleEstimatedPixels,budgetPixels:r.stats.particleScreenBudgetPixels});
  const difference=(a,b)=>{let brighter=0,darker=0;for(let i=0;i<a.length;i+=4){const delta=b[i]+b[i+1]+b[i+2]-a[i]-a[i+1]-a[i+2];if(delta>12)brighter++;if(delta< -12)darker++;}return {brighter,darker};};
  const ids=['fire','smoke','fireball','sparks'].map(x=>'particleSystem-'+x),activate=enabled=>ids.map(guid=>({guid,patch:{enabled}}));
  try{
   await step();const baseline=pixels();row.baseline=metrics();
   await edit(activate(true));await step();const active=pixels();row.active=metrics();row.delta=difference(baseline,active);
   await edit([{guid:'camera',patch:{position:[.65,0,-3],rotation:[0,-.12,0]}}]);row.cameraDelta=difference(active,pixels());
   await edit(activate(false));row.disabled=metrics();row.captures=captures;row.presets=vfxPresetNames.length;
   row.passed=row.baseline.instances===0&&row.active.instances>0&&row.active.draws===ids.length&&row.active.bytes===ids.length*PARTICLE_BYTES&&row.active.estimatedPixels<=row.active.budgetPixels&&row.delta.brighter>0&&row.delta.darker>0&&row.cameraDelta.brighter+row.cameraDelta.darker>0&&row.disabled.instances===0&&row.disabled.draws===0;
  }finally{if(own)r.render=render;else delete r.render;}
 }catch(error){row.error=String(error.message??error);row.passed=false;}
 finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.cleanup=String(error.message??error);row.released=false;}canvas.remove();image.width=image.height=1;}
 row.passed=row.passed&&row.released;return row;
}
