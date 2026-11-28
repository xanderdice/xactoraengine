import {performance} from 'node:perf_hooks';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
if(!process.argv[2])throw Error('Usage: node tools/benchmark-direct-bake.js <previous engine folder>');
const old=pathToFileURL(resolve(process.argv[2],'src')+'/').href,next=new URL('../src/',import.meta.url).href;
const {World}=await import(old+'core/world.js');
const impl=await Promise.all([old,next].map(async p=>({state:(await import(p+'renderer/material-policy.js')).directBakeState,capture:(await import(p+'renderer/mobility.js')).captureBakeDependencies})));
for(const mode of ['direct','shadowMask'])for(const count of [1,128,1024]){
 const world=new World(),atlas={format:'rgba16float'},mesh={id:1,vertex:{},index:{},uv2:{}},data=new Float32Array(20);data[7]=-1;data[14]=1;data[15]=mode==='direct'?-1:-2;const material={id:1,alphaMode:'opaque',data,lightmap:atlas,textures:[{},{},{},atlas],instanceAtlas:true,directBake:mode==='direct',shadowMask:mode==='shadowMask'},rect=[1,1,0,0],receivers=[];
 for(let i=0;i<count;i++){const e=world.createEntity('receiver');e.transform.setPosition(i,0,0);const receiver=e.addComponent('render',{mesh,material,lod:false,castShadows:false});receiver.lightmapChart={material,mesh,matrix:Array.from(e.transform.update()),rect};receivers.push({receiver,atlas,rect});}
 const materials=new Set([material]);
 if(mode==='shadowMask'){
  const staticMat={id:2,alphaMode:'opaque',data:new Float32Array(20),textures:[{},{},{}]},movingMat={...staticMat,id:3,data:new Float32Array(20)};staticMat.data[7]=movingMat.data[7]=1;materials.add(staticMat);materials.add(movingMat);
  for(let i=0;i<Math.max(1,count/4);i++)world.createEntity('wall').addComponent('render',{mesh,material:staticMat});
  world.createEntity('actor').addComponent('render',{mesh,material:movingMat,mobility:'dynamic'});
 }
 const light=world.createEntity('sun').addComponent('light',{type:'directional',bakeMode:'mixed',castShadows:true});const r={world,bakingLights:'autobake',meshes:new Set([mesh]),materials,textureManager:{handles:new Set([atlas])},environment:{enabled:false,intensity:1},shadows:{enabled:true,strength:1}};
 const run=impl.map(x=>{const config={mode,snapshot:x.capture(r),light,receivers};return ()=>{const s=x.state(r,config);if(!s.active||s.covered!==count||s.omitSun!==(mode==='direct')||s.omitShadow!==(mode==='direct'))throw Error(JSON.stringify(s));};});
 const reps=Math.max(20,Math.ceil(6000/count)),warm=Math.max(100,Math.ceil(5000/count));for(let j=0;j<warm;j++)for(const f of run)f();
 const times=[[],[]];for(let j=0;j<12;j++)for(const i of (j%2?[1,0]:[0,1])){const t=performance.now();for(let k=0;k<reps;k++)run[i]();times[i].push((performance.now()-t)/reps);}
 const med=a=>{a.sort((a,b)=>a-b);return (a[5]+a[6])/2;};const [a,b]=times.map(med);console.log(JSON.stringify({mode,count,reps,oldMs:a,newMs:b,saving:100*(1-b/a)}));
}
