import {__xactoraModule} from '../build/xactora-engine.min.js';
import {EffectsEditor} from '../editor/public/effects-editor.js';
const {volumePresetNames,volumeDefaultPreset}=__xactoraModule('src/renderer/volume-settings.js');
const {vfxPresetNames}=__xactoraModule('src/renderer/particle-settings.js');
const {PARTICLE_BYTES}=__xactoraModule('src/renderer/particles.js');
const {viewAngles}=__xactoraModule('src/core/camera.js');
const {openProjectGame}=__xactoraModule('src/assets/project-game.js');
import {proceduralSource} from './procedural-source.js';

// Real workspace markup, Worker transactions and captured native shader output.
// Not a human realism score or a low-end GPU timing claim.
export async function auditVolumeEffects(){
 const row={scope:'Native Effects workspace, all AVI presets, paused live edits, coexistence, viewpoint and budgets; not photorealism certification',presets:[]};
 let host,editor,game,image,restore;
 try{
  const response=await fetch('/editor/public/index.html');if(!response.ok)throw Error('Effects workspace markup unavailable');
  const markup=new DOMParser().parseFromString(await response.text(),'text/html');host=document.importNode(markup.querySelector('#effectseditor'),true);document.body.append(host);
  const canvas=host.querySelector('#effectsCanvas');canvas.style.cssText='width:480px;height:270px;display:block';
  image=document.createElement('canvas');image.width=480;image.height=270;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';
  editor=new EffectsEditor(host,{run:fn=>fn(),apply:()=>{}});await editor.show({quality:'performance'});game=editor.game;await game.pause();
  const r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render'),session=game.engine._workerScene;restore=()=>{if(own)r.render=render;else delete r.render;};let captures=0;
  r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target){ctx.drawImage(canvas,0,0,480,270);captures++;}return result;};
  const pixels=()=>ctx.getImageData(0,0,480,270).data;
  const changed=(a,b)=>{let count=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>6)count++;return count;};
  const edit=async(guid,patch)=>{const before=game.presentation().submitted;await game.editActant(guid,patch);await game.waitForPresentation({after:before});};
  const select=async(type,preset)=>{const button=host.querySelector(`[data-effect-type="${type}"][data-effect-preset="${preset}"]`);if(!button)throw Error('Missing preset '+preset);const before=game.presentation().submitted;await button.onclick();await game.waitForPresentation({after:before});};
  const metrics=()=>({draws:r.stats.volumeDraws,bytes:r.stats.volumeEffectBytes,samples:r.stats.volumeSamples,weightedPixels:r.stats.volumeEstimatedPixels,budget:r.stats.volumeBudgetPixels,particles:r.stats.particleInstances});
  row.catalogue=host.querySelectorAll('[data-effect-type="volumeEffect"]').length===volumePresetNames.length&&host.querySelectorAll('[data-effect-type="particleSystem"]').length===vfxPresetNames.length;
  row.cameraController=(await game.inspectActant('effects-camera')).actant.components.some(c=>c.type==='cameraController');
  await edit('effects-subject',{effects:{volumeEffect:{enabled:false,preset:volumeDefaultPreset}}});const baseline=pixels();row.baseline=metrics();
  for(const preset of volumePresetNames){
   const before=(await game.inspectActant('effects-subject')).fixedFrame;await select('volumeEffect',preset);const after=(await game.inspectActant('effects-subject')).fixedFrame;
   const m=metrics(),delta=changed(baseline,pixels());row.presets.push({preset,...m,delta,unchangedFrame:before===after,passed:m.draws===1&&m.bytes===PARTICLE_BYTES&&m.particles===0&&m.samples===2&&m.weightedPixels<=m.budget&&delta>16&&before===after});
  }
  await select('volumeEffect','fireball');const first=pixels();
  for(let i=0;i<4;i++)await game.step();row.animationDelta=changed(first,pixels());
  const beforeView=pixels(),position=[3,.5,-4],{pitch,yaw}=viewAngles(position,[0,0,0]);await edit('effects-camera',{position,rotation:[pitch,yaw,0]});row.cameraDelta=changed(beforeView,pixels());
  // Compare each close view with its own disabled baseline at the same pose.
  // The previous renderer rejected the tall bounding sphere before the eye
  // actually reached the fire. Also cross the near plane and the field center.
  row.closeViews=[];
  const closeEffect={preset:'fireball',size:[.6,1,.6],speed:0};
  for(const distance of [2,1.02,.8,.4,.08,0,-.1,2]){
   await edit('effects-camera',{position:[0,0,-distance],rotation:[0,0,0]});
   await edit('effects-subject',{effects:{volumeEffect:{...closeEffect,enabled:false}}});const background=pixels();
   await edit('effects-subject',{effects:{volumeEffect:{...closeEffect,enabled:true}}});
   const m=metrics(),delta=changed(background,pixels());
   row.closeViews.push({distance,...m,delta,passed:m.draws===1&&m.bytes===PARTICLE_BYTES&&m.particles===0&&m.samples===2&&m.weightedPixels<=m.budget&&delta>16});
  }
  await edit('effects-camera',{position,rotation:[pitch,yaw,0]});await select('volumeEffect','fireball');
  await edit('effects-subject',{effects:{particleSystem:{enabled:true,preset:'embers'}}});row.combined=metrics();
  await edit('effects-subject',{effects:{volumeEffect:null,particleSystem:null}});row.removed=metrics();row.sameSession=game.engine._workerScene===session;row.captures=captures;
  row.passed=row.catalogue&&row.cameraController&&row.baseline.draws===0&&row.baseline.particles===0&&row.presets.every(p=>p.passed)&&row.animationDelta>0&&row.cameraDelta>0&&row.closeViews.every(v=>v.passed)&&row.combined.draws===1&&row.combined.particles>0&&row.removed.draws===0&&row.removed.particles===0&&row.removed.bytes===0&&row.sameSession;
 }catch(e){row.error=String(e.message??e);row.passed=false;}
 finally{restore?.();try{await editor?.hide();row.released=!!game&&game.engine.renderer.resources.bytes===0&&host.hidden;}catch(e){row.released=false;row.cleanup=String(e.message??e);}host?.remove();if(image)image.width=image.height=1;}
 row.batching=await auditVolumeBatch();
 row.passed=row.passed&&row.released&&row.batching.passed;return row;
}

// Actual Worker scene and WebGPU draw, not virtualized DOM rows or a GPU double.
async function auditVolumeBatch(){
 const count=1024,row={scope:'1024 authored, visible small AVI fields; one packed draw, raster coverage, camera rejection and release; not a million-effect or low-end throughput claim',count};
 const canvas=document.createElement('canvas');canvas.style.cssText='width:480px;height:270px;display:block';document.body.append(canvas);
 const image=document.createElement('canvas');image.width=480;image.height=270;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';let game,restore;
 try{
  const source=proceduralSource(),doc=await source.readScene(),root=doc.entities[doc.root],template=doc.entities.cube;
  delete doc.entities.cube;root.children=root.children.filter(id=>id!=='cube');
  doc.settings.environment.background.color=[.04,.05,.06,1];doc.settings.rendering.tonemap='none';
  const ids=[];
  for(let i=0;i<count;i++){
   const id='avi-'+i;ids.push(id);root.children.push(id);
   doc.entities[id]={...structuredClone(template),resource_id:id,name:id,enabled:false,position:[(i%32-15.5)*.27,(Math.floor(i/32)-15.5)*.27,15],components:{volumeEffect:{enabled:true,preset:i%2?'fireball':'plasma',size:[.12,.12,.12],seed:i}}};
  }
  source.manifest.settings={quality:'performance',fps:30,resolution:[480,270],adaptiveQuality:false};source.readScene=async()=>structuredClone(doc);
  game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false}});
  const r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');restore=()=>{if(own)r.render=render;else delete r.render;};
  r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target)ctx.drawImage(canvas,0,0,480,270);return result;};
  const metrics=()=>({instances:r.stats.volumeInstances,draws:r.stats.volumeDraws,bytes:r.stats.volumeEffectBytes,cpuBytes:r.stats.volumeEffectCPUBytes,uploadBytes:r.stats.volumeEffectUploadBytes,weightedPixels:r.stats.volumeEstimatedPixels,budget:r.stats.volumeBudgetPixels,target:r.stats.volumeTargetPixels,clipped:r.stats.volumeClipped,samples:r.stats.volumeSamples,culled:r.stats.volumeCulled,buffers:[...r.resources.live.values()].filter(info=>info.label==='volume effect instances'&&!info.retiring).length});
  const step=async()=>{const before=game.presentation().submitted;await game.step();await game.waitForPresentation({after:before});};
  const edit=async entries=>{const before=game.presentation().submitted;await game.editActants(entries);await game.waitForPresentation({after:before});};
  await step();row.baseline=metrics();const before=ctx.getImageData(0,0,480,270).data;
  await edit(ids.map(guid=>({guid,patch:{enabled:true}})));await step();row.active=metrics();const after=ctx.getImageData(0,0,480,270).data;
  row.changedPixels=0;for(let i=0;i<before.length;i+=4)if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>6)row.changedPixels++;
  await edit([{guid:'camera',patch:{rotation:[0,Math.PI,0]}}]);row.offscreen=metrics();
  // Reproduce the operator's two/three large-volume case at Performance quality.
  // Compare each individual contribution, not merely the aggregate draw count.
  await edit(ids.map((guid,i)=>({guid,patch:i<3?{enabled:true,position:[(i-1)*.45,0,-2.2],effects:{volumeEffect:{enabled:true,preset:i===1?'plasma':'fireball',size:[.35,1,.3],speed:0,seed:i}}}:{enabled:false}})));
  await edit([{guid:'camera',patch:{rotation:[0,0,0]}}]);
  row.closeGroup=[];
  for(const distance of [3,.8,3]){
   await edit([{guid:'camera',patch:{position:[0,0,-2.2-distance]}}]);
   const m=metrics(),all=ctx.getImageData(0,0,480,270).data,deltas=[];
   for(const guid of ids.slice(0,3)){
    await edit([{guid,patch:{enabled:false}}]);const without=ctx.getImageData(0,0,480,270).data;
    let delta=0;for(let i=0;i<all.length;i+=4)if(Math.abs(all[i]-without[i])+Math.abs(all[i+1]-without[i+1])+Math.abs(all[i+2]-without[i+2])>6)delta++;
    deltas.push(delta);await edit([{guid,patch:{enabled:true}}]);
   }
   row.closeGroup.push({distance,...m,deltas,passed:m.instances===3&&m.draws===1&&m.clipped===0&&m.samples===6&&m.uploadBytes===3*PARTICLE_BYTES&&m.weightedPixels<=m.budget&&m.budget<=3*m.target&&deltas.every(delta=>delta>16)});
  }
  // Four close fields exceed the two-sample ceiling. All must remain
  // admitted, at least one must reduce sampling, and rasterization must change.
  await edit(ids.slice(0,4).map((guid,i)=>({guid,patch:{enabled:true,position:[(i-1.5)*.4,0,-2.2],effects:{volumeEffect:{enabled:true,preset:i%2?'plasma':'fireball',size:[.15,1,.25],speed:0,seed:i}}}})));
  await edit([{guid:'camera',patch:{position:[0,0,-3]}}]);
  const pressure=metrics(),crowd=ctx.getImageData(0,0,480,270).data;
  await edit(ids.slice(0,4).map(guid=>({guid,patch:{enabled:false}})));
  const empty=ctx.getImageData(0,0,480,270).data;const bands=[0,0,0,0];let crowdDelta=0;
  // Distinct horizontal placements give each field a separate screen band.
  for(let i=0;i<crowd.length;i+=4)if(Math.abs(crowd[i]-empty[i])+Math.abs(crowd[i+1]-empty[i+1])+Math.abs(crowd[i+2]-empty[i+2])>6){crowdDelta++;bands[Math.floor((i/4%480)/120)]++;}
  row.pressure={...pressure,changedPixels:crowdDelta,bands,passed:pressure.instances===4&&pressure.draws===1&&pressure.clipped===0&&pressure.samples===6&&pressure.uploadBytes===4*PARTICLE_BYTES&&pressure.weightedPixels<=pressure.budget&&pressure.budget<=3*pressure.target&&bands.every(delta=>delta>16)};
  const a=row.active;row.passed=row.baseline.instances===0&&a.instances===count&&a.draws===1&&a.buffers===1&&a.bytes>=count*PARTICLE_BYTES&&a.bytes<2*count*PARTICLE_BYTES&&a.uploadBytes===count*PARTICLE_BYTES&&a.weightedPixels<=a.budget&&row.changedPixels>16&&row.offscreen.instances===0&&row.offscreen.draws===0&&row.offscreen.bytes===0&&row.closeGroup.every(v=>v.passed)&&row.pressure.passed;
 }catch(e){row.error=String(e.message??e);row.passed=false;}
 finally{restore?.();try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(e){row.released=false;row.cleanup=String(e.message??e);}canvas.remove();image.width=image.height=1;}
 row.passed=row.passed&&row.released;return row;
}
