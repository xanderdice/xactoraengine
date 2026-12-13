// Executed in a temporary distribution containing src/ but no editor/.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {Engine,serializeScene,sceneSettings} from '../../src/engine.js';
import {gameSettings,validateGameManifest} from '../../src/assets/project-game.js';
import {openTestWorker} from './simulation-worker-node.js';
import {adaptiveTargetFPS} from '../../src/renderer/adaptive-quality.js';
import {World} from '../../src/core/world.js';
assert.equal(existsSync(new URL('../../editor/',import.meta.url)),false);
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:{getPreferredCanvasFormat:()=> 'rgba8unorm'}}});
Object.defineProperty(globalThis,'devicePixelRatio',{configurable:true,value:1});
const device=new EventTarget();Object.assign(device,{features:new Set(),lost:new Promise(()=>{}),destroy(){}});
const engine=new Engine({getContext:()=>({configure(){},unconfigure(){}})},{device,adapter:{}},{fps:45});
try{
 assert.equal(engine.presentationFPS,45);engine.setFPS(90);assert.equal(engine.presentationFPS,90);
 const actor=engine.createActant('Actor');actor.addComponent('light',{type:'spot'});actor.destroy();assert.equal(actor.destroyed,true);
}finally{await engine.dispose();}
const world=new World(),root=world.createActant('Level'),ball=world.createActant('Ball');root.addChild(ball);ball.transform.setPosition(0,10,0);ball.addComponent('collider',{type:'sphere',radius:.25});ball.addComponent('rigidbody',{type:'dynamic',mass:1});
const scene=serializeScene(root,{format:'entities'});scene.settings=sceneSettings({physics:{gravity:[0,0,0]},globalIllumination:{enabled:true},volumetricLighting:{enabled:true}});
const {client}=openTestWorker();try{
 const ready=await client.request('init',{scene,startPaused:true});Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz});const i=ready.targets.findIndex(a=>a.guid===ball.guid);assert.ok(i>=0);const initial=await client.snapshot();for(let k=0;k<10;k++)await client.step();const after=await client.snapshot(initial.buffer);assert.equal(new Float32Array(after.buffer)[i*17+14],10);assert.ok(!Object.hasOwn(after,'settings'));await client.close();
}finally{client.dispose();}
assert.equal(gameSettings({fps:45}).fps,45);assert.equal(adaptiveTargetFPS(0),60);assert.equal(adaptiveTargetFPS(5),15);assert.equal(adaptiveTargetFPS(300),240);
assert.equal(validateGameManifest({version:2,scenes:['Main.json'],startScene:'Main.json',assets:{},modelLinks:{},settings:{fps:45}}).settings.fps,45);
console.log('ENGINE_INDEPENDENCE_OK');
