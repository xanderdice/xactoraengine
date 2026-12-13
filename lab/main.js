import {captureAssetPreview} from '../editor/asset-preview.js';
import {newMaterialDocument} from '../src/assets/material-document.js';
import {auditPanels} from './panel-audit.js';
import {proceduralSource} from '../examples/web/scene.js';
import {auditInspector} from './inspector-audit.js';
import {auditPackagedRuntime} from './packaged-runtime-audit.js';
import {projectRequest} from '../editor/projects.js';
import {openProjectGame} from '../src/assets/project-game.js';
const button=document.querySelector('button'),output=document.querySelector('pre');
async function parity(){
 const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);
 const image=document.createElement('canvas');image.width=320;image.height=180;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';const cycles=[];
 try{
  for(const active of [false,true]){
   const row={scripts:active,physics:active};let game;
   try{
    game=await openProjectGame(canvas,new URL('./runtime-package/game.json',import.meta.url),{allowProjectScripts:active,systems:{scripts:active,physics:active,audio:false}});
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
  game=await openProjectGame(canvas,new URL('./runtime-package/game.json',import.meta.url),{systems:{scripts:false,physics:false,audio:false}});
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
async function auditWebExample(){
    const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);let game,row={scope:'Actual procedural website recipe through the shared runtime, native WebGPU'};
    try{game=await openProjectGame(canvas,null,{source:proceduralSource(),systems:{scripts:false,physics:false,audio:false}});const before=game.presentation().submitted;await game.step();await game.waitForPresentation({after:before});const report=game.presentation();row={...row,presentation:report,passed:report.camera==='camera'&&report.renderState.instances===1&&report.renderState.drawCalls>0&&game.engine.clock===undefined};}
    catch(error){row.passed=false;row.error=String(error.message??error);}finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.released=false;row.cleanup=String(error.message??error);}canvas.remove();}row.passed=row.passed&&row.released;return row;
}
async function auditPreview(){
    const id='asset-00000000-0000-4000-8000-000000000001';let canvas;
    try{canvas=await captureAssetPreview({id:'sample.mat',assetId:id},{readAsset:async key=>{if(key!==id)throw Error('Unexpected asset');return {path:'sample.mat',bytes:new TextEncoder().encode(JSON.stringify({...newMaterialDocument(),unlit:true,baseColor:[0,1,0,1]}))};}});const ctx=canvas.getContext('2d'),center=Array.from(ctx.getImageData(128,128,1,1).data),corner=Array.from(ctx.getImageData(5,5,1,1).data);return {scope:'Explicit on-demand material preview via common Worker/WebGPU loader, temporary engine disposed before return',center,corner,passed:center[1]>100&&center[1]>center[0]+40&&center[1]>center[2]+40&&center.some((v,i)=>v!==corner[i])};}
    catch(e){return {passed:false,error:String(e.message??e)};}finally{if(canvas)canvas.width=canvas.height=1;}
}
button.onclick=async()=>{button.disabled=true;output.textContent='Ejecutando pruebas nativas…';const report={version:'0.10.4',scope:'0.10.4: packaged runtime, common rendering, authoritative editing, management panels, web example and expanded Node suite; not the historical 16-gate Unified Update Lab',checks:{}};try{for(const [name,fn] of [['packagedRuntime',auditPackagedRuntime],['parity',parity],['authoringBatch',authoringBatch],['inspector',auditInspector],['panels',auditPanels],['assetPreview',auditPreview],['webExample',auditWebExample],['product',()=>projectRequest('productAudit')]]){try{report.checks[name]=await fn();}catch(e){report.checks[name]={passed:false,error:String(e.message??e)};}output.textContent=JSON.stringify(report,null,2);}report.passed=Object.values(report.checks).every(x=>x.passed===true);const text=JSON.stringify(report,null,2);output.textContent=text;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.href=url;a.download='xactora-native-0.10.4.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}finally{button.disabled=false;}};
