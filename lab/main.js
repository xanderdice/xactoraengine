import {__xactoraModule} from '../build/xactora-engine.min.js';
async function fixturePublication(){const manifest=await (await fetch(new URL('./runtime-package/game.json',import.meta.url))).json();return {manifest,baseURL:new URL('./runtime-package/assets/',import.meta.url)};}
import {auditVFX} from './vfx-audit.js';
import {auditGaussianSplats} from './gaussian-splat-audit.js';
import {auditVolumeEffects} from './volume-effects-audit.js';
import {auditNativeAssets} from './native-assets-audit.js';
import {auditPerformance,soakDurations} from './performance-audit.js';
import {auditTemporalAA} from './temporal-aa-audit.js';
import {auditBuild} from './build-audit.js';
import {auditVideoLoop} from './video-loop-audit.js';
import {auditEditorScale} from './editor-scale-audit.js';
import {auditProjectBrowser} from './project-browser-audit.js';
import {auditViewport} from './viewport-audit.js';
import {auditExternalGLB} from './glb-lod-audit.js';
import {renderProfiler,applyViewportQuality} from '../editor/public/visual-tools.js';
import {captureAssetPreview} from '../editor/public/asset-preview.js';
const {newMaterialDocument}=__xactoraModule('src/assets/material-document.js');
import {auditPanels} from './panel-audit.js';
import {proceduralSource} from './procedural-source.js';
import {auditInspector} from './inspector-audit.js';
import {auditPackagedRuntime} from './packaged-runtime-audit.js';
import {projectRequest} from '../editor/public/projects.js';
import {openProjectGame} from '../build/xactora-engine.min.js';
import {planSceneEdit} from '../editor/public/scene-edits.js';
import {viewportDocument,readViewportPose} from '../editor/public/authoring.js';
import {insertPrimitive} from '../editor/public/panel-tools.js';
const button=document.querySelector('button'),output=document.querySelector('pre'),mode=document.querySelector('#soakMode');
for(const [key,durations] of Object.entries(soakDurations)){
 const option=document.createElement('option');option.value=key;
 option.textContent=`${key==='development'?'Development':'Certification'} (${durations.shared1000/1000} s + ${durations.physics1000/1000} s)`;
 mode.append(option);
}
mode.value='development';
async function parity(){
 const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);
 const image=document.createElement('canvas');image.width=320;image.height=180;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';const cycles=[];
 try{
  for(const active of [false,true]){
   const row={scripts:active,physics:active};let game;
   try{
    game=await openProjectGame(canvas,null,{publication:await fixturePublication(),allowProjectScripts:active,systems:{scripts:active,physics:active,audio:false}});
    const actor=game.inspectorTargets.find(a=>a.name==='Script actor');const start=(await game.inspectActant(actor.guid)).actant.transform.position[0],r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');let captures=0;
    r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target){ctx.drawImage(canvas,0,0,320,180);captures++;}return result;};
    try{const before=game.presentation().submitted;await game.step();await game.waitForPresentation({after:before});}finally{if(own)r.render=render;else delete r.render;}
    if(captures!==1)throw Error('Expected exactly one fresh presentation');
    const end=(await game.inspectActant(actor.guid)).actant.transform.position[0];row.script={start,end,passed:active?end>start:end===start};row.center=Array.from(ctx.getImageData(160,90,1,1).data);row.corner=Array.from(ctx.getImageData(12,12,1,1).data);row.presentation=game.presentation();row.memory=game.engine.memoryReport();row.noMainClock=game.engine.clock===undefined;
    row.passed=row.script.passed&&row.noMainClock&&row.center[1]>100&&row.center[1]>row.center[0]+50&&row.center[1]>row.center[2]+50&&row.corner[0]>100&&row.corner[0]>row.corner[1]+50;
   }catch(error){row.error=String(error.message??error);row.passed=false;}
   finally{try{await game?.dispose();row.released=!!game&&game.engine._workerScene===null&&game.engine.renderer.resources.bytes===0;}catch(error){row.cleanup=String(error.message??error);row.released=false;}cycles.push(row);}
  }
  const a=cycles[0],b=cycles[1],maxDifference=a.center&&b.center?Math.max(...a.center.map((x,i)=>Math.abs(x-b.center[i])),...a.corner.map((x,i)=>Math.abs(x-b.corner[i]))):null;
  return {scope:'Same actual packaged scene and render settings; fixed 320x180; two fresh Worker sessions; only scripts and physics differ',cycles,maxDifference,passed:cycles.every(x=>x.passed&&x.released)&&maxDifference!==null&&maxDifference<=2};
 }finally{canvas.remove();image.width=image.height=1;}
}
// Exercise the same authoritative command used by group gizmos. The test owns
// its canvas and game; neither the real project nor its settings are touched.
async function authoringBatch(){
 const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);let game;
 let row={scope:'Native GPU, same packaged fixture, paused Worker, atomic TRS batch and fresh presentation'};
 try{
  game=await openProjectGame(canvas,null,{publication:await fixturePublication(),systems:{scripts:false,physics:false,audio:false}});
  const cube=game.inspectorTargets.find(a=>a.name==='Green cube'),actor=game.inspectorTargets.find(a=>a.name==='Script actor'),session=game.engine._workerScene;
  const previous=await game.inspectActant(cube.guid),before=game.presentation().submitted;
  const result=await game.editActants([{guid:cube.guid,patch:{position:[.2,0,0]}},{guid:actor.guid,patch:{position:[11,0,0]}}]);await game.waitForPresentation({after:before});
  const rejected=await game.editActants([{guid:cube.guid,patch:{position:[9,0,0]}},{guid:actor.guid,patch:{position:[NaN,0,0]}}]).then(()=>false,()=>true);
  const final=await game.inspectActant(cube.guid),other=await game.inspectActant(actor.guid);
  row={...row,initial:previous.actant.transform.position,final:final.actant.transform.position,other:other.actant.transform.position,rejected,fixedFrame:result.fixedFrame,sameFrame:result.fixedFrame===previous.fixedFrame,sameSession:game.engine._workerScene===session,submitted:game.presentation().submitted-before};
  row.passed=row.sameFrame&&row.sameSession&&row.rejected&&Math.abs(row.final[0]-.2)<1e-6&&row.other[0]===11&&row.submitted>=1;
 }catch(error){row.passed=false;row.error=String(error.message??error);}
 finally{try{await game?.dispose();row.released=!!game&&game.engine._workerScene===null&&game.engine.renderer.resources.bytes===0;}catch(error){row.cleanup=String(error.message??error);row.released=false;}canvas.remove();}
 row.passed=row.passed&&row.released;return row;
}
// Real GPU: verify the new editor settings route and cursor without changing
// scene identity, asset residence, or the engine's simulation architecture.
async function auditEditorEdits(){
 const host=document.createElement('div'),canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';host.append(canvas);document.body.append(host);
 const image=document.createElement('canvas');image.width=320;image.height=180;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';let game,row={scope:'Native WebGPU: graphics edit and cursor through existing authoring session; no reload'};
 try{
  const source=proceduralSource(),original=await source.readScene();original.settings.rendering.tonemap='none';original.settings.environment.background.color=[1,0,0,1];
  const projectSettings={quality:'balanced',fps:30,resolution:[480,270],resolutionScale:1,adaptiveQuality:false};source.manifest.settings=projectSettings;
  const readScene=()=>viewportDocument(original,{position:[0,0,-3],rotation:[0,0,0]},'audit-viewport');
  game=await openProjectGame(canvas,null,{source:{...source,readScene},systems:{scripts:false,physics:false,animation:false,audio:false}});
  const session=game.engine._workerScene,r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');let captures=0;
  r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target){ctx.drawImage(canvas,0,0,320,180);captures++;}return result;};
  const pixel=()=>Array.from(ctx.getImageData(12,12,1,1).data),step=async()=>{const before=game.presentation().submitted;await game.step();await game.waitForPresentation({after:before});};
  try{
   await step();row.projectQualityInitial=r.resourcePolicy.plan.profile==='balanced'&&game.engine.presentationFPS===30&&canvas.width===480&&canvas.height===270&&r.width===480&&r.height===270&&!game.engine.quality.enabled;row.before=pixel();const next=structuredClone(original);next.settings.environment.background.color=[0,0,1,1];
   const plan=planSceneEdit(original,next);row.route=plan.kind;game.engine.applySceneGraphics(plan.before,plan.after);await step();row.after=pixel();
   const edit=await game.editActant('audit-viewport-cursor',{position:[2,1,3]});row.cursor=edit.actant.transform.position;row.sameSession=game.engine._workerScene===session;const pose={position:[2,3,-6],rotation:[.25,-.5,0]};await game.editActant('audit-viewport',pose);row.viewportPose=await readViewportPose(game,'audit-viewport');row.viewportPosePassed=JSON.stringify(pose)===JSON.stringify(row.viewportPose)&&game.engine._workerScene===session;row.captures=captures;
   const scaled=structuredClone(next);applyViewportQuality(game.engine,canvas,{...projectSettings,quality:'performance',fps:60,resolution:[640,360],resolutionScale:.5,minResolutionScale:.25,adaptiveQuality:true,adaptResolution:false,adaptShadows:false,adaptLOD:false,adaptPost:false});scaled.settings.rendering.aa={enabled:true,mode:'temporal'};game.engine.applySceneGraphics(next.settings,scaled.settings);await step();row.sceneGraphics={render:[r.width,r.height],output:[canvas.width,canvas.height],aa:r.postprocessing.aa.mode,enabled:r.postprocessing.aa.enabled};row.sceneGraphicsPassed=r.width===Math.round(canvas.width*.5)&&r.height===Math.round(canvas.height*.5)&&r.postprocessing.aa.mode==='temporal'&&r.postprocessing.aa.enabled;game.engine.applySceneGraphics(scaled.settings,next.settings);row.projectQualityLive=r.resourcePolicy.plan.profile==='performance'&&game.engine.presentationFPS===60&&canvas.width===640&&canvas.height===360&&game.engine.quality.enabled&&game.engine.quality.targetFPS===60&&!game.engine.quality.adaptResolution&&!game.engine.quality.adaptShadows&&!game.engine.quality.adaptLOD&&!game.engine.quality.adaptPost&&game.engine._workerScene===session;applyViewportQuality(game.engine,canvas,projectSettings);await step();row.sceneGraphicsRestored=r.width===canvas.width&&r.height===canvas.height&&!r.postprocessing.aa.enabled;
   row.passed=row.projectQualityInitial&&row.projectQualityLive&&row.sceneGraphicsPassed&&row.sceneGraphicsRestored&&row.viewportPosePassed&&row.route==='graphics'&&row.sameSession&&row.before[0]>200&&row.before[2]<30&&row.after[2]>200&&row.after[0]<30&&row.cursor.join(',')==='2,1,3'&&captures>=3;
  }finally{if(own)r.render=render;else delete r.render;}
  // Real structural commit, with the same placement and insertion as the editor.
  (original.metadata??={}).editorCursor=[2,1,3];const group=insertPrimitive(original,'empty',original.root),cube=insertPrimitive(original,'box',group),light=insertPrimitive(original,'point',original.root);
  row.creationWithoutMirror=!game.engine.world.guids.has(original.root)&&!game.engine.world.guids.has('audit-viewport-cursor');
  await game.load(source.manifest.startScene);await game.waitForPresentation();
  const actor=await game.inspectActant(cube),lamp=await game.inspectActant(light);row.creationPassed=row.creationWithoutMirror&&actor.actant.parent===group&&actor.actant.transform.position.join(',')==='0,0,0'&&lamp.actant.transform.position.join(',')==='2,1,3'&&game.engine.world.guids.has(cube)&&game.engine.world.guids.has(light);row.passed=row.passed&&row.creationPassed;
 }catch(error){row.passed=false;row.error=String(error.message??error);}
 finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.released=false;row.cleanup=String(error.message??error);}host.remove();image.width=image.height=1;}
 row.passed=row.passed&&row.released;return row;
}
async function auditWebExample(){
    const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);let game,row={scope:'Actual procedural website recipe through the shared runtime, native WebGPU'};
    try{game=await openProjectGame(canvas,null,{source:proceduralSource(),systems:{scripts:false,physics:false,audio:false}});const before=game.presentation().submitted;await game.step();await game.waitForPresentation({after:before});const report=game.presentation(),host=document.createElement('div');const profile=await renderProfiler(host,game.engine,{fixture:true});const graphicsPanel=[...host.querySelectorAll('details.component')].find(e=>e.querySelector(':scope > summary')?.textContent==='Funciones gráficas · última muestra');const graphicsDiagnosticsPassed=!!graphicsPanel&&graphicsPanel.textContent.includes('temporalHistorySize')&&profile.graphics.temporalActive===game.engine.renderer.stats.temporalActive&&profile.graphics.opaqueBundleUsed===game.engine.renderer.stats.opaqueBundleUsed&&profile.graphics.visibilityDispatches===game.engine.renderer.stats.visibilityDispatches;const profilerPassed=profile.inventory.trackedBytes===profile.memory.gpuTrackedBytes&&host.querySelector('dl')!==null&&graphicsDiagnosticsPassed;row={...row,presentation:report,profilerPassed,graphicsDiagnosticsPassed,passed:profilerPassed&&report.camera==='camera'&&report.renderState.instances===1&&report.renderState.drawCalls>0&&game.engine.clock===undefined};}
    catch(error){row.passed=false;row.error=String(error.message??error);}finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.released=false;row.cleanup=String(error.message??error);}canvas.remove();}row.passed=row.passed&&row.released;return row;
}
async function auditPreview(){
    const id='asset-00000000-0000-4000-8000-000000000001';let canvas;
    try{canvas=await captureAssetPreview({id:'sample.mat',assetId:id},{readAsset:async key=>{if(key!==id)throw Error('Unexpected asset');return {path:'sample.mat',bytes:new TextEncoder().encode(JSON.stringify({...newMaterialDocument(),unlit:true,baseColor:[0,1,0,1]}))};}});const ctx=canvas.getContext('2d'),center=Array.from(ctx.getImageData(128,128,1,1).data),corner=Array.from(ctx.getImageData(5,5,1,1).data);return {scope:'Explicit on-demand material preview via common Worker/WebGPU loader, temporary engine disposed before return',center,corner,passed:center[1]>100&&center[1]>center[0]+40&&center[1]>center[2]+40&&center.some((v,i)=>v!==corner[i])};}
    catch(e){return {passed:false,error:String(e.message??e)};}finally{if(canvas)canvas.width=canvas.height=1;}
}
// Fetch at execution time: the JSON and filename must identify the actual engine.
async function engineVersion(){
 const response=await fetch('/__engine/version',{cache:'no-store'});
 if(!response.ok)throw Error('No se pudo consultar la versión del motor');
 const {version}=await response.json();
 if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))throw Error('Versión del motor inválida');
 return version;
}
void engineVersion().then(version=>{
 document.querySelector('h1').textContent=`Laboratorio nativo · ${version}`;
}).catch(error=>{output.textContent=String(error.message??error);});
const checks=[
 ['packagedRuntime',auditPackagedRuntime],
 ['parity',parity],
 ['authoringBatch',authoringBatch],
 ['editorEdits',auditEditorEdits],
 ['viewport',auditViewport],
 ['externalGLB',()=>auditExternalGLB(document.querySelector('#glbCapture').files[0])],
 ['inspector',auditInspector],
 ['panels',auditPanels],
 ['editorScale',auditEditorScale],
 ['videoLoop',auditVideoLoop],
 ['projectBrowser',auditProjectBrowser],
 ['assetPreview',auditPreview],
 ['webExample',auditWebExample],
 ['nativeBuild',auditBuild],
 ['temporalAA',auditTemporalAA],
 ['performance',soakMode=>auditPerformance(message=>{output.textContent=message;},soakMode)],
 ['nativeAssets',()=>auditNativeAssets(message=>{output.textContent=message;})],
 ['vfx',auditVFX],
 ['volumeEffects',auditVolumeEffects],
 ['gaussianSplats',()=>auditGaussianSplats(document.querySelector('#sogCapture').files[0])],
 ['product',()=>projectRequest('productAudit')]
];
button.onclick=async()=>{
 button.disabled=mode.disabled=document.querySelector('#sogCapture').disabled=document.querySelector('#glbCapture').disabled=true;
 const soakMode=mode.value;
 output.textContent='Consultando versión del motor…';
 try{
 const version=await engineVersion();
 output.textContent='Ejecutando pruebas nativas…';
 const report={
  version,soakMode,requestedSoakDurationsMs:soakDurations[soakMode],
  scope:`${version}: packaged runtime, common rendering, authoritative editing, management panels, virtual list scale, preferences navigation and independent scroll, video loop, web example, native build, temporal AA, performance fixtures, native bundles, adaptive quality and selectable presentation/physics soaks, historical native asset oracles, authored particles, AVI, Effects workspace and native instancing, Gaussian ranged PLY/XGS, SOG v1/v2/v3, native stable radix and indirect rendering, optional cafe and operator GLB captures, expanded Node suite; not the historical 16-gate Unified Update Lab`,
  checks:{}
 };
  for(const [name,run] of checks){
   try{report.checks[name]=await (name==='performance'?run(soakMode):run());}
   catch(error){report.checks[name]={passed:false,error:String(error.message??error)};}
   output.textContent=JSON.stringify(report,null,2);
  }
  report.passed=Object.values(report.checks).every(x=>x.passed===true);
  const text=JSON.stringify(report,null,2);
  output.textContent=text;
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  a.href=url;
  a.download=`xactora-native-${version}-${soakMode}.json`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(error){output.textContent=String(error.message??error);}
 finally{button.disabled=mode.disabled=document.querySelector('#sogCapture').disabled=document.querySelector('#glbCapture').disabled=false;}
};
