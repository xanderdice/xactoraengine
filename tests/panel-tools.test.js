import test from 'node:test';
import assert from 'node:assert/strict';
import {hierarchyItems,hierarchyMatches,formatBytes} from '../editor/panel-tools.js';
import {newDocument,nodeDocument,insertNode} from '../editor/authoring.js';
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
