import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Engine} from '../src/engine.js';
import {clockConfiguration,Clock} from '../src/core/clock.js';
import {simulationSystems} from '../src/core/simulation-step.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {openProjectGame} from '../src/assets/project-game.js';
import {newDocument,viewportDocument,readViewportPose,nodeDocument,insertNode,duplicateBranch,reparent,removeBranch,gestureTarget,branchPrefab,insertPrefab} from '../editor/public/authoring.js';
import {compose} from '../src/core/math.js';
import {insertPrimitive} from '../editor/public/panel-tools.js';
const root=new URL('../',import.meta.url),scene=JSON.parse(await readFile(new URL('tests/fixtures/demo/scenes/Main.json',root),'utf8'));
const moduleURL=new URL('tests/fixtures/demo/game-scripts.js',root).href;
const simOptions={remoteInput:true,interpolatePhysics:true,renderAssets:[['box','mesh'],['sphere','mesh'],['matte','material']]};

test('single Clock configuration, plain data in Main; independent system controls',()=>{
 const config=clockConfiguration({fps:90,fixedHz:60});assert.equal(config.fps,90);assert.equal(config.fixedHz,60);assert.equal(config instanceof Clock,false);assert.equal(new Clock(config).step,1/60);assert.throws(()=>clockConfiguration({fps:NaN}),/FPS/);assert.throws(()=>clockConfiguration({timeScale:Infinity}),/time scale/);assert.throws(()=>simulationSystems({scripts:'false'}),/Invalid/);assert.throws(()=>simulationSystems({editorMode:true}),/Invalid/);assert.deepEqual(simulationSystems({scripts:false,physics:false}),{scripts:false,physics:false,animation:true,camera:true,audio:true});assert.equal(Engine.prototype.startPreview,undefined);assert.equal(Engine.prototype.openWorkerScene,undefined);
});
test('same real Worker, scene and protocol: authoring keeps scripts and dynamics stopped, gameplay advances both',async()=>{
 for(const enabled of [false,true]){
  const {client}=openTestWorker();try{
   const ready=await client.request('init',{scene,moduleURL:enabled?moduleURL:'file:///must-not-import.js',startPaused:true,options:{...simOptions,systems:{scripts:enabled,physics:enabled,audio:false}}});assert.equal(ready.targets.length,7);
   const initialSpin=(await client.inspectActant('spin')).actant.transform.rotation,initialBall=(await client.inspectActant('ball')).actant.transform.position;
   for(let i=0;i<12;i++)await client.step();
   const spin=(await client.inspectActant('spin')).actant.transform.rotation,ball=(await client.inspectActant('ball')).actant.transform.position;
   if(enabled){assert.ok(spin[1]>initialSpin[1]+.1);assert.ok(ball[1]<initialBall[1]-.1);}else{assert.deepEqual(spin,initialSpin);assert.deepEqual(ball,initialBall);}
   const before=await client.snapshot(),state=await client.editActant('cube',{position:[2,1,3]});assert.deepEqual(state.actant.transform.position,[2,1,3]);const after=await client.snapshot(before.buffer);assert.equal(after.timing.fixedFrame,before.timing.fixedFrame);const index=ready.targets.findIndex(a=>a.guid==='cube');assert.equal(new Float32Array(after.buffer)[index*17+13],2);
   assert.equal((await client.editActant('camera',{position:[0,3,-4]})).actant.transform.position[1],3);
   await assert.rejects(client.editActant('cube',{position:[NaN,0,0]}),/Invalid/);assert.deepEqual((await client.inspectActant('cube')).actant.transform.position,[2,1,3]);
   const batch=await client.editActants([{guid:'cube',patch:{position:[3,1,3]}},{guid:'camera',patch:{position:[0,4,-4]}}]);assert.deepEqual(batch.actants.map(a=>a.transform.position),[[3,1,3],[0,4,-4]]);
   await assert.rejects(client.editActants([{guid:'cube',patch:{position:[9,1,3]}},{guid:'camera',patch:{position:[0,NaN,0]}}]),/Invalid/);assert.deepEqual((await client.inspectActant('cube')).actant.transform.position,[3,1,3]);
   await assert.rejects(client.editActants([{guid:'cube',patch:{enabled:false}},{guid:'cube',patch:{enabled:true}}]),/identity/);assert.equal((await client.inspectActant('cube')).actant.enabled,true);
   await client.close();assert.equal(client.closed,true);
  }finally{client.dispose();}
 }
});
// The real Engine creates presentation ownership; only the GPU drawing boundary
// and browser Worker transport are substituted in this Node integration test.
test('both consumers open the exact project loader and Engine scene session without a Main Clock',async t=>{
 const keys=['navigator','devicePixelRatio','location','Worker','fetch','requestAnimationFrame','cancelAnimationFrame'],saved=keys.map(k=>Object.getOwnPropertyDescriptor(globalThis,k)),threads=[];
 const install=(k,v)=>Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
 install('navigator',{gpu:{getPreferredCanvasFormat:()=> 'rgba8unorm'}});install('devicePixelRatio',1);install('location',new URL('https://package.invalid/'));
 install('Worker',class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);const proxy=bridge.client.worker,post=proxy.postMessage;proxy.postMessage=(m,transfer)=>{if(m.moduleURL)m={...m,moduleURL};post(m,transfer);};return proxy;}});
 install('fetch',async value=>{try{const path=new URL(value).pathname;return new Response(await readFile(new URL('.'+path,root)));}catch{return new Response('',{status:404});}});
 install('requestAnimationFrame',fn=>setTimeout(()=>fn(performance.now()),16));install('cancelAnimationFrame',clearTimeout);
 t.after(async()=>{for(let i=0;i<keys.length;i++){if(saved[i])Object.defineProperty(globalThis,keys[i],saved[i]);else delete globalThis[keys[i]];}await Promise.all(threads.map(th=>th.terminate()));});
 const make=async()=>{
   let lose;const device=new EventTarget();Object.assign(device,{features:new Set(),lost:new Promise(r=>{lose=r;}),destroy(){lose({reason:'destroyed'});},queue:{onSubmittedWorkDone:()=>Promise.resolve()}});
   const engine=new Engine({getContext:()=>({configure(){},unconfigure(){}})},{device,adapter:{}},{fps:60});
   // Use real projection/world, real Worker and real session/Clock configuration.
   // GPU/native Input/renderer settings are mocked, never used as native evidence.
   const r=engine.renderer;r.environment=null;r.createMesh=()=>{const m={};r.meshes.add(m);return m;};r.createMaterial=()=>{const m={};r.materials.add(m);return m;};r.renderSerial=0;r.stats={};r.dispose=()=>{};r.batches=new Map();r.shadows=null;r.resourcePolicy.openPhysicsAdmission=()=>undefined;r.resources.deferReleases=fn=>fn();r.resources.waitForRetirements=async()=>{};
   engine.quality={configure(){},report(){return {};},resetSampling(){},render(camera,{timing}){assert.ok(camera.active);assert.ok(Number.isFinite(timing.deltaTime));r.renderSerial++;}};
   Object.defineProperty(engine,'input',{value:{setTouchControls(){},clear(){},exitPointerLock(){},dispose(){},captureSimulationControls(){return {keys:[],pressed:[],released:[],mouse:[0,0],wheel:0};}}});
   return engine;
 };
 for(const enabled of [false,true]){
  const game=await openProjectGame({},'https://package.invalid/tests/fixtures/demo/game.json',{createEngine:make,allowProjectScripts:enabled,systems:{scripts:enabled,physics:enabled,audio:false}});try{
   assert.equal(game.engine.clock,undefined);assert.equal(game.engine.scripts,undefined);assert.equal(game.engine.animation,undefined);assert.equal(game.engine._workerScene.closed,false);assert.ok(game.presentation().submitted>=1);const first=game.presentation().submitted;await game.step();assert.ok(game.presentation().submitted>first);await game.waitForPresentation({after:first});assert.equal(game.presentation().camera,'camera');assert.equal(game.engine.framePipelineReport().submitted,game.presentation().submitted);
  }finally{await game.dispose();assert.equal(game.engine._workerScene,null);}
 }
 // Authoring calls the same actual Engine and loader. Its helper is ordinary
 // camera content, not another presentation path. Its project script is disabled.
 let doc=newDocument();const id=insertNode(doc,nodeDocument('Parent',doc.root,{render:{enabled:true,mesh:'box',material:'matte'}},{position:[0,1,3]}));
 const child=insertNode(doc,nodeDocument('Child',id,{render:{enabled:true,mesh:'box',material:'matte'}}));
 let preview=false,pose={position:[0,2,-5],rotation:[0,0,0]};const source={manifest:{version:2,scenes:['authoring.json'],startScene:'authoring.json',assets:{},modelLinks:{},settings:{fps:60}},readScene:()=>viewportDocument(doc,pose,'viewport',{},preview),readAsset(){throw Error('Unexpected asset');}};
 const game=await openProjectGame({},null,{source,createEngine:make,systems:{scripts:false,physics:false,animation:false,audio:false}});
 try{
  assert.equal(game.presentation().camera,'viewport');assert.equal(game.engine.clock,undefined);const old=game.engine._workerScene;
  const cursor=await game.editActant('viewport-cursor',{position:[3,4,5]});assert.deepEqual(cursor.actant.transform.position,[3,4,5]);assert.equal(game.engine._workerScene,old);assert.equal(doc.entities['viewport-cursor'],undefined);
  const edit=await game.editActant(id,{position:[3,2,4]});assert.deepEqual(edit.actant.transform.position,[3,2,4]);doc.entities[id].position=edit.actant.transform.position;
  assert.equal(game.engine._workerScene,old);assert.equal(game.engine.world.guids.get(child).transform.update()[12],3);
  const detached=gestureTarget(doc.entities[id],game.engine.world.guids.get(id));detached.transform.setPosition(4,2,4);assert.equal(detached.transform.update()[12],4);assert.equal(game.engine.world.guids.get(id).transform.update()[12],3);
  const result=await game.editActants([{guid:id,patch:{position:[4,2,4]}},{guid:child,patch:{position:[1,0,0]}}]);assert.equal(result.actants.length,2);assert.equal(game.engine._workerScene,old);assert.equal(game.engine.world.guids.get(child).transform.update()[12],5);
  const copy=duplicateBranch(doc,id);reparent(doc,child,doc.root);removeBranch(doc,id);await game.load('authoring.json');assert.equal(old.closed,true);assert.ok(game.inspectorTargets.some(a=>a.guid===copy));assert.ok(game.inspectorTargets.some(a=>a.guid===child));assert.ok(!game.inspectorTargets.some(a=>a.guid===id));assert.equal(game.presentation().camera,'viewport');assert.equal(Object.hasOwn(doc.entities,'viewport'),false);
  const nextPose={position:[2,5,-7],rotation:[.25,-.5,0]};await game.editActant('viewport',nextPose);pose=await readViewportPose(game,'viewport');assert.deepEqual(pose,nextPose);(doc.metadata??={}).editorViewport=structuredClone(pose);
  const beforePreview=structuredClone(doc),camera=Object.values(doc.entities).find(n=>n.components.camera).resource_id;preview=true;await game.load('authoring.json');assert.equal(game.presentation().camera,camera);preview=false;await game.load('authoring.json');assert.equal(game.presentation().camera,'viewport');assert.deepEqual(await readViewportPose(game,'viewport'),nextPose);assert.deepEqual(doc,beforePreview);
  assert.equal(game.engine.world.guids.has(doc.root),false);assert.equal(game.engine.world.guids.has('viewport-cursor'),false);
  (doc.metadata??={}).editorCursor=[2,3,4];const group=insertPrimitive(doc,'empty',doc.root);const created=['box','directional','point','spot','sphere','camera'].map(type=>insertPrimitive(doc,type,group));const rootCube=insertPrimitive(doc,'box',doc.root);
  await game.load('authoring.json');for(const key of created){assert.ok(game.inspectorTargets.some(a=>a.guid===key));assert.ok(game.engine.world.guids.has(key));assert.deepEqual((await game.inspectActant(key)).actant.transform.position,[0,0,0]);}assert.ok(game.inspectorTargets.some(a=>a.guid===rootCube));assert.deepEqual((await game.inspectActant(rootCube)).actant.transform.position,[2,3,4]);assert.ok(game.inspectorTargets.some(a=>a.guid===group));assert.deepEqual((await game.inspectActant(group)).actant.transform.position,[2,3,4]);await game.waitForPresentation();
 }finally{await game.dispose();}
 const {proceduralSource}=await import('../lab/procedural-source.js');
 const auditSource=proceduralSource();
 const original=await auditSource.readScene();
 const readScene=()=>viewportDocument(original,{position:[0,0,-3],rotation:[0,0,0]},'audit-viewport');
 const example=await openProjectGame({},null,{source:{...auditSource,readScene},createEngine:make,systems:{scripts:false,physics:false,audio:false}});
 try{
  assert.equal(example.presentation().camera,'audit-viewport');
  const cursor=await example.editActant('audit-viewport-cursor',{position:[2,1,3]});
  assert.deepEqual(cursor.actant.transform.position,[2,1,3]);
  (original.metadata??={}).editorCursor=[2,1,3];
  const group=insertPrimitive(original,'empty',original.root);
  const cube=insertPrimitive(original,'box',group);
  const light=insertPrimitive(original,'point',original.root);
  assert.equal(Object.hasOwn(original,'editorCursor'),false);
  await example.load(auditSource.manifest.startScene);
  await example.waitForPresentation();
  const actor=await example.inspectActant(cube);
  const lamp=await example.inspectActant(light);
  assert.equal(actor.actant.parent,group);
  assert.deepEqual(actor.actant.transform.position,[0,0,0]);
  assert.deepEqual(lamp.actant.transform.position,[2,1,3]);
  assert.equal(example.engine.world.guids.has(original.root),false);
  assert.equal(example.engine.world.guids.has('audit-viewport-cursor'),false);
 }finally{await example.dispose();}
 assert.equal(threads.length,9);
});

test('authoring scene preserves authored content and rejects cyclic hierarchy; detached gestures never mutate a mirror',()=>{
 const d=newDocument(),a=insertNode(d,nodeDocument('A',d.root)),b=insertNode(d,nodeDocument('B',a)),before=structuredClone(d);
 assert.throws(()=>reparent(d,a,b),/circular/);assert.deepEqual(d,before);const projected=viewportDocument(d,{position:[2,3,4],rotation:[0,0,0]},'view');assert.deepEqual(d,before);assert.equal(projected.entities[projected.root].children[0],'view');assert.equal(projected.entities[d.root].parent,projected.root);
 const mirror={parent:{transform:{update:()=>compose([3,0,0],[0,0,0],[1,1,1])}},active:true,destroyed:false};const target=gestureTarget(d.entities[a],mirror);target.transform.setPosition(2,0,0);assert.equal(target.transform.update()[12],5);assert.deepEqual(d.entities[a].position,[0,0,0]);
});

 test('prefab round-trip preserves hierarchy and remaps internal references with fresh GUIDs',()=>{
 const doc=newDocument(),a=insertNode(doc,nodeDocument('Parent',doc.root)),b=insertNode(doc,nodeDocument('Camera',a,{camera:{enabled:true},cameraController:{enabled:true,mode:'lookAt',target:a}}));
 const recipe=branchPrefab(doc,a);assert.equal(recipe.nodes[1].components.find(c=>c.type==='cameraController').data.target,0);const one=insertPrefab(doc,recipe,doc.root),two=insertPrefab(doc,recipe,doc.root);assert.notEqual(one,two);assert.notEqual(one,a);const child=doc.entities[one].children[0];assert.notEqual(child,b);assert.equal(doc.entities[child].components.cameraController.target,one);assert.equal(doc.entities[child].parent,one);const before=structuredClone(doc);assert.throws(()=>insertPrefab(doc,{...recipe,nodes:[...recipe.nodes,{parent:99}]},doc.root),/inválido/);assert.deepEqual(doc,before);
 });
