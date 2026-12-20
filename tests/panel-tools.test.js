import test from 'node:test';
import assert from 'node:assert/strict';
import {hierarchyItems,setHierarchyLabel,hierarchyMatches,formatBytes,rangeSelection,primitiveRecipe,subassetProperties} from '../editor/public/panel-tools.js';
import {newDocument,nodeDocument,insertNode} from '../editor/public/authoring.js';
test('hierarchy search is accent-insensitive, combines tokens, and expands only matching ancestors',()=>{
 const doc=newDocument(),parent=insertNode(doc,nodeDocument('Parent',doc.root)),child=insertNode(doc,nodeDocument('Cámara azul',parent,{camera:{enabled:true} }));
 doc.entities[child].tags=['Level One'];const collapsed=new Set([parent]);
 assert.ok(!hierarchyItems(doc,'',['name'],collapsed).some(x=>x.id===child));
 assert.deepEqual(hierarchyItems(doc,'camara level',['name','tags'],collapsed).map(x=>x.id),[doc.root,parent,child]);
 assert.ok(collapsed.has(parent));assert.equal(hierarchyMatches(doc.entities[child],'camera',['component']),true);
});
test('hierarchy matches persistent script identities or registered names without inspecting runtime',()=>{
 const node=nodeDocument('Actor',null,{script:{enabled:true,asset:'asset-00000000-0000-4000-8000-000000000001'}});const names=new Map([[node.components.script.asset,'Scripts/Rotate.js']]);
 assert.equal(hierarchyMatches(node,'rotate',['script'],names),true);assert.equal(hierarchyMatches(node,'rotate',['name'],names),false);assert.equal(formatBytes(1048576).includes('1.00 MiB'),true);
});

test('range selection follows visible order, supports reversed ranges and absent anchor',()=>{assert.deepEqual(rangeSelection(['a','b','c'],'c','a'),['a','b','c']);assert.deepEqual(rangeSelection(['a','b'],'z','b'),['b']);});
test('creation recipes use actual component defaults for cameras, lights and audio',()=>{for(const type of ['camera','audioSource','audioListener','directional','point','spot','box','sphere','empty']){const {name,components}=primitiveRecipe(type);assert.ok(name);for(const data of Object.values(components))assert.equal(data.enabled,true);}assert.equal(primitiveRecipe('spot').components.light.type,'spot');assert.throws(()=>primitiveRecipe('invalid'));});
test('subasset inspector validates source identity and describes source descriptors without GPU data',()=>{assert.deepEqual(subassetProperties({version:1,source:'asset-a',index:2,name:'Walk',channels:3,samplers:2}),{'Modelo fuente':'asset-a','Índice':2,'Nombre original':'Walk',Canales:3,Samplers:2});assert.throws(()=>subassetProperties({version:1,source:'x',index:-1}));});

test('hierarchy search fields and smart mode can be toggled independently',()=>{
 const node=nodeDocument('Cámara azul',null,{});assert.equal(hierarchyMatches(node,'camara azul',['name']),true);assert.equal(hierarchyMatches(node,'camara azul',['name'],new Map(),false),false);assert.equal(hierarchyMatches(node,'cámara azul',['name'],new Map(),false),true);assert.equal(hierarchyMatches(node,'azul cámara',['name'],new Map(),false),false);assert.equal(hierarchyMatches(node,'cámara',[]),false);
});

test('hierarchy uses a single primary FX icon, even for disabled effects, and restores the ordinary type',()=>{
 const button={dataset:{}};
 const cases=[ [{},null,'group'],[{render:{}},null,'box'],[{camera:{}},null,'camera'],[{light:{}},null,'light'],[{},'model','mesh'],[{particleSystem:{enabled:false}},null,'fx'],[{volumeEffect:{enabled:true}},null,'fx'],[{render:{},particleSystem:{},volumeEffect:{}},'model','fx'] ];
 for(const [components,model,icon] of cases){
  setHierarchyLabel(button,{name:'Actor',components,model});
  assert.equal(button.dataset.icon,icon);assert.equal(button.textContent,'Actor');
  assert.equal(button.title,['particleSystem','volumeEffect'].filter(type=>Object.hasOwn(components,type)).join(' / '));
 }
 setHierarchyLabel(button,{name:'Actor',components:{render:{}}});assert.equal(button.dataset.icon,'box');assert.equal(button.title,'');
});
