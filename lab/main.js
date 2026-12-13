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
button.onclick=async()=>{button.disabled=true;output.textContent='Ejecutando pruebas nativas…';const report={version:'0.10.0',scope:'0.10.0: packaged runtime, common rendering and restored Node suite; not the historical 16-gate Unified Update Lab',checks:{}};try{for(const [name,fn] of [['packagedRuntime',auditPackagedRuntime],['parity',parity],['product',()=>projectRequest('productAudit')]]){try{report.checks[name]=await fn();}catch(e){report.checks[name]={passed:false,error:String(e.message??e)};}output.textContent=JSON.stringify(report,null,2);}report.passed=Object.values(report.checks).every(x=>x.passed===true);const text=JSON.stringify(report,null,2);output.textContent=text;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.href=url;a.download='xactora-native-0.10.0.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}finally{button.disabled=false;}};
