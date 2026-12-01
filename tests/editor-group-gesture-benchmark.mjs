import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]);
const {World}=await import(pathToFileURL(root+'/src/core/world.js'));
const {lookAt,perspective,multiply}=await import(pathToFileURL(root+'/src/core/math.js'));
const {Gizmos}=await import(pathToFileURL(root+'/src/renderer/gizmos.js'));
const stats=a=>{a.sort((x,y)=>x-y);return {p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1]};};
for(const n of [100,1000,10000]){
 const world=new World(),scene=world.createActant('Scene'),entities=[];const mesh={solidBox:true,bounds:{low:[-.5,-.5,-.5],high:[.5,.5,.5]}};
 for(let i=0;i<n;i++){const e=world.createActant('Actant '+i);scene.addChild(e);e.transform.setPosition((i%100-49.5)*.08,Math.floor(i/100)*.02,5);e.addComponent('render',{mesh,material:{}});entities.push(e);}
 const eye=[-5,5,-7],view=lookAt(eye,[0,0,5]),proj=perspective(Math.PI/3,800/600,.1,100),vp=multiply(proj,view),cameraF=new Float32Array(20);cameraF.set(eye,16);
 const g=new Gizmos({canvas:{clientWidth:800,clientHeight:600},view,proj,vp,cameraF});g.grid=g.icons=false;g.root=scene;g.setSelection(entities.at(-1),entities);
 for(const mode of ['translate','rotate','scale']){
  g.setMode(mode);g.build();const h=g.handles.find(h=>{if(mode==='scale'?!h.uniform:mode==='translate'?h.axisIndex!==0:h.axisIndex!==1)return false;const p=h.points?h.points.reduce((a,b)=>[a[0]+b[0]/h.points.length,a[1]+b[1]/h.points.length],[0,0]):[(h.a[0]+h.b[0])/2,(h.a[1]+h.b[1])/2];return g.hit(...p)===h;});assert.ok(h);
  const p=h.points?h.points.reduce((a,b)=>[a[0]+b[0]/h.points.length,a[1]+b[1]/h.points.length],[0,0]):[(h.a[0]+h.b[0])/2,(h.a[1]+h.b[1])/2];
  const dx=mode==='scale'?50:(h.b[0]-h.a[0])*.5,dy=mode==='scale'?0:(h.b[1]-h.a[1])*.5;
  const begin=[],move=[],cancel=[];
  for(let j=0;j<30;j++){const a=performance.now();assert.ok(g.begin(...p));const b=performance.now();assert.ok(g.move(p[0]+dx,p[1]+dy));const c=performance.now();assert.ok(g.cancel());const d=performance.now();if(j>=10){begin.push(b-a);move.push(c-b);cancel.push(d-c);}}
  console.log(JSON.stringify({n,mode,begin:stats(begin),move:stats(move),cancel:stats(cancel)}));
 }
}
