import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { lodFlags,renderMobility,lightBakeMode,inspectBakeLights } from '../src/renderer/mobility.js';
import { ImpostorManager,atlasMipRegion } from '../src/renderer/impostors.js';
function actant(){const w=new World();const e=w.createActant();return [e,e.addComponent('render')];}
test('static is default, moving rigid bodies keep full mesh unless explicitly opted in',()=>{
 const [e,r]=actant();assert.equal(renderMobility(r),'static');assert.equal(lodFlags(r),0);
 e.addComponent('rigidbody',{type:'dynamic'});assert.equal(lodFlags(r),1);
 e.updateComponent('render',{lod:true});assert.equal(lodFlags(r),2);
 e.updateComponent('render',{impostor:true});assert.equal(lodFlags(r),0);
 e.updateComponent('render',{lod:false});assert.equal(lodFlags(r),1);
});
test('scripted parent and explicit mobility, deformation remains ineligible',()=>{
 const [e,r]=actant(),p=e.world.createActant();p.addChild(e);p.addComponent('script');assert.equal(renderMobility(r),'dynamic');assert.equal(lodFlags(r),1);
 e.updateComponent('render',{mobility:'static'});assert.equal(lodFlags(r),0);
 p.addComponent('animator');assert.equal(renderMobility(r),'deforming');assert.equal(lodFlags(r),1);
});
test('explicit occluders can use visual LOD and impostors independently of their original depth mesh',()=>{
 const [e,r]=actant();
 e.updateComponent('render',{occluder:true,lod:true,impostor:true});
 assert.equal(lodFlags(r),0);
 e.updateComponent('render',{impostor:false});
 assert.equal(lodFlags(r),2);
 e.updateComponent('render',{lod:false});
 assert.equal(lodFlags(r),1);
});
test('atlas mips update disjoint regions covering exactly one quarter of the page',()=>{
 for(let mip=0;mip<3;mip++){
 const regions=Array.from({length:4},(_,i)=>atlasMipRegion(i,mip));
 const w=384>>mip,h=256>>mip;
 for(const [x,y,rw,rh] of regions){assert.equal(rw*rh,w*h/4);assert.ok(x+rw<=w&&y+rh<=h);}
 for(let a=0;a<4;a++)for(let b=a+1;b<4;b++){const [x,y,w,h]=regions[a],[x2,y2,w2,h2]=regions[b];assert.ok(x+w<=x2||x2+w2<=x||y+h<=y2||y2+h2<=y);}
 }
});
test('automatic impostor discovery ignores rigid dynamic instances unless opted in',()=>{
 const [e,c]=actant();e.addComponent('rigidbody',{type:'dynamic'});const mesh={id:1,indexCount:300,radius:1},material={id:1};const batch={mesh,material,items:[c]};
 const r={meshes:new Set([mesh]),materials:new Set([material]),world:e.world,batches:new Map([[1,batch]])};const im=new ImpostorManager(r);im.minInstances=1;im.discover();assert.equal(im.pending.size,0);e.updateComponent('render',{impostor:true});im.discover();assert.equal(im.pending.size,1);
});
test('light bake roles follow hierarchy and explicit mixed/dynamic policy',()=>{
 const w=new World(),p=w.createActant('parent'),e=w.createActant('light');p.addChild(e);
 const l=e.addComponent('light',{type:'spot'});assert.equal(lightBakeMode(l),'static');
 l.bakeMode='mixed';assert.equal(lightBakeMode(l),'mixed');
 p.addComponent('script');assert.equal(lightBakeMode(l),'dynamic');
 l.bakeMode='static';assert.equal(lightBakeMode(l),'dynamic');
 p.removeComponent('script');l.bakeMode='dynamic';assert.equal(lightBakeMode(l),'dynamic');
 l.bakeMode='typo';assert.throws(()=>lightBakeMode(l),/bakeMode/);
});
test('bake inspection excludes disabled and dynamic lights from candidates',()=>{
 const w=new World();const make=(name,data)=>w.createActant(name).addComponent('light',data);
 make('static',{type:'point'});make('mixed',{type:'spot',bakeMode:'mixed'});make('sun',{type:'directional',bakeMode:'dynamic'});make('off',{type:'point',enabled:false});make('zero',{type:'point',intensity:0});
 const r=inspectBakeLights(w);assert.deepEqual(r.counts,{static:2,mixed:1,dynamic:1});assert.equal(r.candidates,2);assert.equal(inspectBakeLights(w,'off').candidates,0);assert.ok(r.lights.filter(l=>!l.candidate).every(l=>l.signature===null));
});
test('light signatures detect direct edits and parent transforms without world revision changes',()=>{
 const w=new World(),p=w.createActant(),e=w.createActant();p.addChild(e);const l=e.addComponent('light',{type:'spot',color:[1,1,1]});
 const signature=()=>inspectBakeLights(w).lights[0].signature;const a=signature();assert.equal(signature(),a);l.color[0]=.4;assert.notEqual(signature(),a);l.color[0]=1;assert.equal(signature(),a);p.transform.setPosition(1,0,0);assert.notEqual(signature(),a);p.transform.setPosition(0,0,0);assert.equal(signature(),a);l.castShadows=true;assert.notEqual(signature(),a);
});

test('bake snapshots compare static geometry, material, lights and environment without changing render state',async()=>{
 const {captureBakeDependencies,validateBakeDependencies}=await import('../src/renderer/mobility.js');
 const w=new World(),mesh={vertex:{},index:{}},material={data:new Float32Array(20),textures:[{},{},{}],alphaMode:'opaque'},environment={source:()=>{},enabled:true,intensity:1};
 const r={world:w,meshes:new Set([mesh]),materials:new Set([material]),environment};
 const e=w.createActant('wall'),c=e.addComponent('render',{mesh,material,color:[1,1,1,1]});
 const actor=w.createActant('actor');actor.addComponent('render',{mesh,material,mobility:'dynamic'});
 const sun=w.createActant('sun').addComponent('light',{type:'directional',bakeMode:'dynamic'});
 const lamp=w.createActant('lamp').addComponent('light',{type:'spot',bakeMode:'mixed'});
 const point=w.createActant('moving').addComponent('light',{type:'point',bakeMode:'dynamic'});
 const s=captureBakeDependencies(r,{referenceLights:[sun]}),v=()=>validateBakeDependencies(r,s);
 assert.deepEqual(s,{schema:1,geometry:1,lights:2,referenceLights:1});assert.deepEqual(v(),{valid:true,changes:[],geometry:1,lights:2,directCoverage:false});
 actor.transform.setPosition(1,2,3);point.intensity=100;material.data[14]=2;assert.equal(v().valid,true);
 e.transform.setPosition(1,0,0);assert.deepEqual(v().changes,['geometry']);e.transform.setPosition(0,0,0);assert.equal(v().valid,true);
 c.color[0]=.5;assert.deepEqual(v().changes,['geometry']);c.color[0]=1;
 const texture=material.textures[0];material.textures[0]={};assert.deepEqual(v().changes,['geometry']);material.textures[0]=texture;
 material.data[0]=.5;assert.deepEqual(v().changes,['geometry']);material.data[0]=0;
 sun.intensity=5;assert.deepEqual(v().changes,['lights']);sun.intensity=1;assert.equal(v().valid,true);
 lamp.enabled=false;assert.deepEqual(v().changes,['lights']);lamp.enabled=true;
 environment.intensity=.5;assert.deepEqual(v().changes,['environment']);environment.intensity=1;
 e.setEnabled(false);assert.deepEqual(v().changes,['geometry']);e.setEnabled(true);assert.equal(v().valid,true);
 w.rebaseOrigin(16,0);assert.ok(v().changes.includes('origin'));assert.throws(()=>validateBakeDependencies({...r},s),/another renderer/);
 assert.throws(()=>captureBakeDependencies(r,{referenceLights:[{}]}),/active light/);
});

test('bake dependency validation checks every static record and raw changes without rebuilding snapshots',async()=>{
 const {captureBakeDependencies,validateBakeDependencies}=await import('../src/renderer/mobility.js');
 const w=new World(),mesh={vertex:{},index:{},uv2:{}},material={data:new Float32Array(20),textures:[{},{},{},{}],alphaMode:'opaque',alphaCutoff:.5},r={world:w,meshes:new Set([mesh]),materials:new Set([material]),environment:{enabled:true,intensity:1}};
 const entities=Array.from({length:3},(_,i)=>{const e=w.createActant();e.transform.setPosition(i,0,0);e.addComponent('render',{mesh,material,color:new Float32Array([1,1,1,1])});return e;});
 const c=entities[2].getComponent('render'),s=captureBakeDependencies(r),revision=w.revision,v=()=>validateBakeDependencies(r,s);
 const mutate=(obj,key,value)=>{const old=obj[key];obj[key]=value;assert.deepEqual(v().changes,['geometry']);obj[key]=old;assert.equal(v().valid,true);};
 for(const key of ['vertex','index','uv2'])mutate(mesh,key,{});
 for(const [key,value] of [['alphaMode','mask'],['alphaCutoff',.7],['customPipeline',{}]])mutate(material,key,value);
 for(const key of ['castShadows','receiveShadows'])mutate(c,key,false);
 for(let i=0;i<14;i++)mutate(material.data,i,.125);
 for(let i=0;i<3;i++)mutate(material.textures,i,{});
 mutate(c.color,3,.5);mutate(c,'color',[1,1,1]);mutate(c.actant.transform.world,0,.75);
 mutate(material.data,0,-0);mutate(material.data,0,NaN);
 material.data[14]=2;material.data[15]=-.5;material.textures[3]={};assert.equal(v().valid,true);
 assert.equal(w.revision,revision);
 // Count remains exact when more than one category changes and a later row is absent.
 entities[0].setEnabled(false);r.environment.intensity=.5;assert.deepEqual(v(),{valid:false,changes:['geometry','environment'],geometry:2,lights:0,directCoverage:false});
 entities[0].setEnabled(true);r.environment.intensity=1;assert.equal(v().valid,true);
});
