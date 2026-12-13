import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectResources} from '../src/assets/project-resources.js';
import {materialSnapshot,newMaterialDocument} from '../src/assets/material-document.js';
import {World} from '../src/core/world.js';
const id='asset-00000000-0000-4000-8000-000000000001',texture='asset-00000000-0000-4000-8000-000000000002';
test('parameter material update uses authoritative recipe, retains texture owner and retires old GPU buffer',async()=>{
 const world=new World(),root=world.createActant('Root'),actor=world.createActant('Mesh');root.addChild(actor);
 const released=[],owner={},textures={texture:{id:1}},old={buffer:{id:1}},oldRecipe=materialSnapshot({...newMaterialDocument(),maps:{texture}}),recipe=materialSnapshot({...oldRecipe,roughness:.3});
 const r={materials:new Set([old]),resources:{release:b=>released.push(b)},createMaterial(opts){const m={buffer:{id:2},opts};this.materials.add(m);return m;},textureManager:{releaseOwner(){assert.fail('Unchanged maps must remain owned');}}};
 actor.addComponent('render',{mesh:{},material:old});let reads=0;
 const resources=new ProjectResources({renderer:r},new Map(),async(key,limit,signal)=>{assert.equal(key,id);assert.ok(Number.isFinite(limit));assert.ok(signal);reads++;return {path:'material.mat',bytes:new TextEncoder().encode(JSON.stringify(recipe))};});
 resources.loaded.set(id,{kind:'material',document:oldRecipe,material:old,owner,textures});resources.assets.set(id,old);
 const doc={version:2,entities:{a:{components:{render:{material:id}}}},assets:[{id,document:recipe}]};
 assert.equal(await resources.prepare(doc,{root},new AbortController().signal),1);
 const entry=resources.loaded.get(id);assert.equal(entry.owner,owner);assert.equal(entry.textures,textures);assert.equal(entry.material.opts.roughness,.3);assert.equal(entry.material.opts.texture,textures.texture);assert.equal(actor.getComponent('render').material,entry.material);assert.equal(resources.assets.get(id),entry.material);assert.deepEqual(released,[old.buffer]);assert.equal(reads,1);
 assert.equal(await resources.prepare(doc,{root},new AbortController().signal),0);assert.equal(reads,1);
});
