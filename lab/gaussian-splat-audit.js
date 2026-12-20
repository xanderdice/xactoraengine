import {__xactoraModule} from '../build/xactora-engine.min.js';
import {sogFixture} from './sog-fixture.js';
import {gaussianFixture} from './gaussian-fixture.js';
import {proceduralSource} from './procedural-source.js';
const {encodeSplatRadix,splatRadixStages,SPLAT_RADIX_GROUP,SPLAT_RADIX_BINS}=__xactoraModule('src/renderer/gaussian-radix.js');
const {openProjectGame}=__xactoraModule('src/assets/project-game.js');
async function auditScene(sogVersion=0,tinyPLY=false,nearGuard=false){
 const tiny=tinyPLY||sogVersion==='tiny';
 const row={format:nearGuard?'PLY near-eye guard':tinyPLY?'PLY tiny scales':sogVersion==='tiny'?'SOG v2 tiny scales':sogVersion?`SOG v${sogVersion}`:'PLY HTTP range',scope:'Native synthetic anisotropic PLY, two authored Actants, GPU indirect draw and LOD; not captured-scene quality or low-end certification'};
 const canvas=document.createElement('canvas'),image=document.createElement('canvas');canvas.style.cssText='width:480px;height:270px;display:block';document.body.append(canvas);image.width=480;image.height=270;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';let game,restore;
 try{
  const source=proceduralSource(),doc=await source.readScene(),root=doc.entities[doc.root],asset='asset-00000000-0000-4000-8000-000000000047',bytes=sogVersion?sogFixture(sogVersion):gaussianFixture(nearGuard?65:64,tinyPLY?{logScale:-20}:{nearGuard}),path=sogVersion?'fixture.sog':'fixture.ply';
  const template=doc.entities.cube;delete doc.entities.cube;root.children=root.children.filter(id=>id!=='cube');
  for(const [id,x] of [['splat-left',-.65],['splat-right',.65]]){root.children.push(id);doc.entities[id]={...structuredClone(template),resource_id:id,name:id,position:[x,0,0],components:{gaussianSplat:{enabled:false,asset,lod:true,receiveShadows:false}}};}
  doc.settings.environment.background.color=[.04,.05,.06,1];doc.settings.rendering.tonemap='none';source.manifest.assets[asset]=path;source.manifest.settings={quality:'performance',fps:30,resolution:[480,270],adaptiveQuality:false};source.readScene=async()=>structuredClone(doc);source.readAsset=async(id,max=Infinity)=>{if(id!==asset||bytes.length>max)throw Error('Gaussian fixture unavailable');return sogVersion||tinyPLY||nearGuard?{path,bytes}:{path,assetURL:new URL('./fixtures/gaussian-range.ply',import.meta.url)};};
  game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false}});await game.pause();const r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');restore=()=>{if(own)r.render=render;else delete r.render;};
  r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target)ctx.drawImage(canvas,0,0,480,270);return result;};
  const pixels=()=>ctx.getImageData(0,0,480,270).data,changed=(a,b,start,end)=>{let n=0;for(let y=0;y<270;y++)for(let x=start;x<end;x++){const i=(y*480+x)*4;if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>6)n++;}return n;};
  const edit=async(guid,patch)=>{const before=game.presentation().submitted;await game.editActant(guid,patch);await game.waitForPresentation({after:before});};
  const metrics=()=>({registered:r.stats.splatRegistered,admitted:r.stats.splatAdmitted,draws:r.stats.splatDraws,dispatches:r.stats.splatDispatches,sourceBytes:r.stats.splatSourceBytes,cpuBytes:r.stats.splatCPUBytes,visiblePages:r.stats.splatVisiblePages,plannedPages:r.stats.splatPlannedPages,coarsenedPages:r.stats.splatBudgetCoarsened,omittedPages:r.stats.splatBudgetOmittedPages});
  if(sogVersion===3){
   const before=r.splats.sourceBytes,handle=await game.engine.loadSOG(bytes);
   try{
    row.publicAPI={count:handle.count,format:handle.format,axes:handle.component.sourceAxes};
   }finally{handle.destroy();}
   row.publicAPI.passed=handle.count===64&&handle.format==='sog'&&handle.component.sourceAxes==='3dgs'&&r.splats.sourceBytes===before;
  }
  if(sogVersion){const data=r.splats.assets.get(asset).pages[0].levels[0];row.baseColor=[data[6]&255,(data[6]>>>8)&255,(data[6]>>>16)&255,data[6]>>>24];row.baseColorPassed=Math.abs(row.baseColor[0]-243)<=2&&Math.abs(row.baseColor[1]-56)<=2&&Math.abs(row.baseColor[2]-56)<=2&&row.baseColor[3]>230;}
  await game.step();const baseline=pixels();row.baseline=metrics();for(const id of ['splat-left','splat-right'])await edit(id,{effects:{gaussianSplat:{enabled:true,asset,lod:true,receiveShadows:false}}});row.near=metrics();const active=pixels();row.leftDelta=changed(baseline,active,0,240);row.rightDelta=changed(baseline,active,240,480);
  const staging=r.device.createBuffer({size:4,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});try{const enc=r.device.createCommandEncoder();enc.copyBufferToBuffer(r.splats.buffers.args,4,staging,0,4);r.device.queue.submit([enc.finish()]);await staging.mapAsync(GPUMapMode.READ);row.gpuInstances=new Uint32Array(staging.getMappedRange())[0];staging.unmap();}finally{staging.destroy();}
  if(!sogVersion&&!tinyPLY&&!nearGuard)row.radix=await auditRadix(r);
  await edit('camera',{position:[0,0,-70]});row.far=metrics();await edit('camera',{position:[0,0,-3],rotation:[0,Math.PI,0]});row.culled=metrics();
  row.passed=row.baseline.draws===0&&row.near.registered===(nearGuard?130:128)&&row.near.draws===1&&row.gpuInstances>0&&row.gpuInstances<=row.near.admitted&&(!tiny||row.gpuInstances===row.near.admitted)&&row.leftDelta>16&&row.rightDelta>16&&(nearGuard?row.near.admitted===130&&row.gpuInstances===128:row.far.admitted>0&&row.far.admitted<row.near.admitted&&row.culled.draws===0);
 }catch(e){row.error=String(e.stack??e);row.passed=false;}
 finally{restore?.();try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(e){row.cleanup=String(e.message??e);row.released=false;}canvas.remove();image.width=image.height=1;}
 row.passed=row.passed&&row.released&&(!sogVersion||row.baseColorPassed)&&(!row.radix||row.radix.passed)&&(sogVersion!==3||row.publicAPI?.passed===true);return row;
}

// Use the production shader, layout and dispatcher, not a duplicated GPU oracle.
async function auditRadix(r){
 const d=r.device,u=GPUBufferUsage,s=r.splats,groups=16,n=groups*SPLAT_RADIX_GROUP,alignment=d.limits.minUniformBufferOffsetAlignment,owned=[];
 const make=(size,usage)=>{const b=d.createBuffer({size,usage});owned.push(b);return b;};
 const input=new Uint32Array(n*2);let seed=17;
 for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;input[i*2]=i%7===0?0xffffffff:i%3===0?12345:seed;input[i*2+1]=i;}
 const expected=Array.from({length:n},(_,i)=>i).sort((a,b)=>input[a*2]-input[b*2]||a-b);
 d.pushErrorScope('validation');
 try{
  const a=make(input.byteLength,u.STORAGE|u.COPY_DST|u.COPY_SRC),b=make(input.byteLength,u.STORAGE),h=make(groups*SPLAT_RADIX_BINS*4,u.STORAGE),p=make(alignment*splatRadixStages.length,u.UNIFORM|u.COPY_DST),read=make(input.byteLength,u.MAP_READ|u.COPY_DST);
  d.queue.writeBuffer(a,0,input);const params=new Uint32Array(alignment*splatRadixStages.length/4);splatRadixStages.forEach((shift,i)=>params.set([groups,shift,0,0],i*alignment/4));d.queue.writeBuffer(p,0,params);
  const group=(src,dst)=>d.createBindGroup({layout:s.sortLayout,entries:[{binding:0,resource:{buffer:src}},{binding:1,resource:{buffer:dst}},{binding:2,resource:{buffer:h}},{binding:3,resource:{buffer:p,size:16}}]});
  const enc=d.createCommandEncoder(),pass=enc.beginComputePass();encodeSplatRadix(pass,s,[group(a,b),group(b,a)],alignment,groups);pass.end();enc.copyBufferToBuffer(a,0,read,0,input.byteLength);d.queue.submit([enc.finish()]);
  await read.mapAsync(GPUMapMode.READ);const out=new Uint32Array(read.getMappedRange());let mismatches=0;for(let i=0;i<n;i++)if(out[i*2]!==input[expected[i]*2]||out[i*2+1]!==expected[i])mismatches++;read.unmap();
  const validation=await d.popErrorScope();return {records:n,groups,mismatches,validation:validation?.message??null,passed:mismatches===0&&!validation};
 }catch(error){await d.popErrorScope();return {passed:false,error:String(error.stack??error)};}
 finally{for(const b of owned)b.destroy();}
}

const CAFE_SHA='55b1d8690aaac4fb7d492a780c3452062be3bb353a2d07e5c41927601c1c5609';
async function auditCapture(file){
 if(!file)return {tested:false,status:'not-selected',passed:null};
 const row={tested:true,file:file.name,bytes:file.size,scope:'Operator-provided exact cafe SOG, fixed reference camera, native WebGPU; visibility and temporal sanity, not quality certification'};
 let game,restore,canvas,image;
 try{
  if(file.size>32*1048576)throw Error('Select the original Back to the future cafe.sog');
  row.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
  if(row.sha256!==CAFE_SHA)throw Error('This reference test requires the original cafe SOG (SHA-256 mismatch)');
  const source=proceduralSource(),doc=await source.readScene(),id='asset-00000000-0000-4000-8000-000000000052',cube=doc.entities.cube;
  cube.position=[0,0,0];cube.rotation=[0,0,0];cube.components={gaussianSplat:{enabled:true,asset:id,sourceAxes:'3dgs',lod:true,receiveShadows:false}};
  doc.entities.camera.position=[-2,1.4,.8];doc.entities.camera.rotation=[0,Math.PI/2,0];doc.settings.environment.background.color=[.04,.05,.06,1];doc.settings.rendering.tonemap='none';
  source.manifest.assets[id]=file.name;source.manifest.settings={quality:'balanced',fps:30,resolution:[640,360],adaptiveQuality:false};
  source.readScene=async()=>structuredClone(doc);source.readAsset=async(key)=>{if(key!==id)throw Error('Unexpected asset');return {path:file.name,blob:file};};
  canvas=document.createElement('canvas');canvas.style.cssText='width:640px;height:360px;display:block';document.body.append(canvas);image=document.createElement('canvas');image.width=640;image.height=360;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';
  game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false}});await game.pause();
  const r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');restore=()=>{if(own)r.render=render;else delete r.render;};r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target)ctx.drawImage(canvas,0,0,640,360);return result;};
  const pixels=()=>ctx.getImageData(0,0,640,360).data;
  const delta=(a,b)=>{let sum=0;for(let i=0;i<a.length;i++)if(i%4!==3)sum+=Math.abs(a[i]-b[i]);return sum/(a.length*.75);};
  await game.step();const first=pixels();await game.step();const next=pixels();
  let sum=0,square=0;for(let i=0;i<next.length;i+=4){const v=.2126*next[i]+.7152*next[i+1]+.0722*next[i+2];sum+=v;square+=v*v;}const n=next.length/4;
  Object.assign(row,{registered:r.stats.splatRegistered,admitted:r.stats.splatAdmitted,sourceBytes:r.stats.splatSourceBytes,draws:r.stats.splatDraws,dispatches:r.stats.splatDispatches,contrast:Math.sqrt(Math.max(0,square/n-(sum/n)**2)),staticFrameDelta:delta(first,next)});
  // Compare the zero-rotation native basis against the approved legacy pose.
  const legacy=game.presentation().submitted;
  await game.editActant('cube',{rotation:[0,0,Math.PI],effects:{gaussianSplat:{enabled:true,asset:id,sourceAxes:'native',lod:true,receiveShadows:false}}});
  await game.waitForPresentation({after:legacy});row.orientationDelta=delta(next,pixels());
  const before=game.presentation().submitted;await game.editActant('camera',{rotation:[0,0,0]});await game.waitForPresentation({after:before});row.movedFrameDelta=delta(next,pixels());
  row.passed=row.orientationDelta<1&&row.registered===997391&&row.admitted>0&&row.draws===1&&row.contrast>8&&row.staticFrameDelta<5&&row.movedFrameDelta>3;
 }catch(error){row.error=String(error.stack??error);row.passed=false;}
 finally{restore?.();try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.cleanup=String(error.message??error);row.released=false;}canvas?.remove();if(image)image.width=image.height=1;}
 row.passed=row.passed&&row.released;return row;
}

export async function auditGaussianSplats(file){const row=await auditScene();row.sogV1=await auditScene(1);row.sogV2=await auditScene(2);row.sogV3=await auditScene(3);row.tinyPLY=await auditScene(0,true);row.tinySOG=await auditScene('tiny');row.nearGuard=await auditScene(0,false,true);row.capture=await auditCapture(file);row.passed=row.passed&&row.sogV1.passed&&row.sogV2.passed&&row.sogV3.passed&&row.tinyPLY.passed&&row.tinySOG.passed&&row.nearGuard.passed&&(!row.capture.tested||row.capture.passed);return row;}
