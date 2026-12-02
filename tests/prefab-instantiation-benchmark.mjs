import assert from 'node:assert/strict';
// Isolated CPU-only instantiation cost. No GPU or simulation transport.
const root=new URL('../',import.meta.url);
const {World}=await import(new URL('src/core/world.js',root));const {SceneManager}=await import(new URL('src/core/scene-manager.js',root));const {instantiateScene,serializeScene}=await import(new URL('src/core/scene.js',root));const {Physics}=await import(new URL('src/physics/physics.js',root));const {ScriptSystem}=await import(new URL('src/core/scripts.js',root));const {makeRuntimePrefab}=await import(new URL('editor/audits/worker-scene-fixture.js',root));
const data=[];
for(const count of [8,520,2000]){
 const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),engine={world,root:world.root,renderer:{meshes:new Set([mesh]),materials:new Set([material])},physics:new Physics(world)};
 engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);
 const base=world.createActant('Scene');for(let i=1;i<count;i++)base.addChild(world.createActant('Base'));const doc=serializeScene(base,{format:'entities'});base.destroy();const parent=engine.scenes.load(doc,{assets});
 const prefab=makeRuntimePrefab();prefab.nodes[0].components.pop();
 const results={direct:[],managed:[]};
 const run=mode=>{const start=performance.now();for(let i=0;i<300;i++){let a;if(mode==='managed')a=engine.scenes.instantiatePrefab(prefab);else{a=instantiateScene(engine,prefab,{assets,parent,maxActants:10000-count});engine.physics.validateGameplay(a);engine.scripts.prepare(a);}a.destroy();}assert.equal(world.actants.size,count+1);return performance.now()-start;};
 for(let i=-3;i<8;i++)for(const mode of i%2?['direct','managed']:['managed','direct']){const elapsed=run(mode);if(i>=0)results[mode].push(elapsed);}
 const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];data.push({count,operations:300,direct:median(results.direct),managed:median(results.managed),raw:results});engine.scenes.clear();engine.scripts.dispose();
}
console.log(JSON.stringify(data));
