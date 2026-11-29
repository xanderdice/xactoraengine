import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { SceneSession } from '../editor/session.js';
import { hierarchyMatcher, setHierarchyCollapsed, isHierarchyBranch } from '../editor/hierarchy.js';
function fixture(){
    const world=new World(),mesh={},material={},engine={world,root:world.root,createEntity:name=>world.createEntity(name),renderer:{meshes:new Set([mesh]),materials:new Set([material])}};
    const session=new SceneSession(engine,new Map([['box',mesh],['matte',material]]));
    const cube=session.add(session.root,'Cube',[{type:'render',data:{enabled:true,mesh:'box',material:'matte'}}]);
    return {session,world,cube,mesh,material,engine};
}
test('editor creates and duplicates actual entities with shared assets',()=>{
    const {session,cube,mesh,material}=fixture(),copy=session.duplicate(cube);
    assert.equal(copy.getComponent('render').mesh,mesh);assert.equal(copy.getComponent('render').material,material);
    copy.transform.setPosition(1,2,3);assert.deepEqual([...cube.transform.position],[0,0,0]);
    assert.equal(session.remove(copy),session.root);assert.equal(copy.destroyed,true);
});
test('editor save and replacement roundtrip; failed replacement leaves original scene',()=>{
    const {session,world}=fixture(),old=session.root, data=JSON.parse(JSON.stringify(session.snapshot())),count=world.entities.size;
    const bad=structuredClone(data);bad.nodes[1].components[0].data.mesh='missing';
    assert.throws(()=>session.replace(bad),/missing render asset/);assert.equal(session.root,old);assert.equal(world.entities.size,count);
    session.replace(data);assert.equal(old.destroyed,true);assert.deepEqual(session.snapshot(),data);assert.equal(world.entities.size,count);
});
test('editor excludes camera and entities outside authored root',()=>{
    const {session,engine}=fixture(),other=engine.createEntity('Editor camera');
    assert.throws(()=>session.remove(other),/outside/);assert.throws(()=>session.duplicate(session.root),/root/);
    assert.throws(()=>session.add(other,'bad'),/outside/);assert.throws(()=>session.remove(session.root),/root/);
    assert.equal(other.destroyed,false);
});

test('editor document v2 and reparent preserve real local TRS and reject cycles',()=>{
    const {session,cube}=fixture(),group=session.add(session.root,'Parent');cube.transform.setPosition(1,2,3);session.reparent(cube,group);
    assert.equal(cube.parent,group);assert.deepEqual(Array.from(cube.transform.position),[1,2,3]);assert.throws(()=>session.reparent(group,cube),/cycle/);
    const doc=session.document();assert.equal(doc.version,2);session.replace(doc);assert.deepEqual(session.document(),doc);
});

test('ordered sibling insertion is canonical in World and scene JSON; invalid sibling leaves state intact',()=>{
    const {session,cube}=fixture(),parent=session.root,a=session.add(parent,'A'),b=session.add(parent,'B');
    session.reparent(b,parent,cube);assert.deepEqual([...parent.children].map(e=>e.name),['B','Cube','A']);
    session.reparent(cube,parent,a);assert.deepEqual([...parent.children].map(e=>e.name),['B','Cube','A']);
    const child=session.add(a,'Child');assert.throws(()=>session.reparent(b,parent,child),/Invalid sibling/);assert.equal(b.parent,parent);
    session.reparent(child,parent,b);assert.deepEqual([...parent.children].map(e=>e.name),['Child','B','Cube','A']);
    const doc=session.document();session.replace(doc);assert.deepEqual(session.document(),doc);
});

test('scene cursor is a protected editor actant, places children in world space, persists without entering runtime',()=>{
    const {engine,session:old}=fixture();old.root.destroy();const session=new SceneSession(engine,old.assets,{cursor:true}),cursor=session.cursor;
    assert.equal(cursor.parent,session.root);assert.deepEqual([...cursor.transform.position],[0,0,0]);
    cursor.transform.setPosition(3,4,5);const group=session.add(session.root,'Parent',[],{position:[1,2,3],rotation:[0,.8,0],scale:[2,3,4]});
    const child=session.add(group,'New');const p=child.transform.update(),q=cursor.transform.update();for(let i=12;i<15;i++)assert.ok(Math.abs(p[i]-q[i])<1e-5);
    assert.throws(()=>session.reparent(cursor,group),/cursor/);assert.throws(()=>session.reparent(child,cursor),/cursor/);assert.throws(()=>session.add(cursor,'bad'),/cursor/);assert.throws(()=>session.remove(cursor),/cursor/);assert.throws(()=>session.duplicate(cursor),/cursor/);
    const doc=session.document();assert.deepEqual(doc.editorCursor,[3,4,5]);assert.equal(Object.keys(doc.entities).length,3);assert.ok(!Object.values(doc.entities).some(e=>e.name==='Cursor'));assert.equal(session.snapshot().nodes.length,3);
    const runtime=new SceneSession(engine,old.assets);runtime.replace(doc);assert.equal(runtime.cursor,null);assert.equal(runtime.root.children.size,1);
    const before=session.root;assert.throws(()=>session.replace({...doc,editorCursor:[1,2,NaN]}),/vector/);assert.equal(session.root,before);
    session.replace(doc);assert.equal(session.cursor.parent,session.root);assert.equal([...session.root.children][0],session.cursor);assert.deepEqual([...session.cursor.transform.position],[3,4,5]);
    const legacy=structuredClone(doc);delete legacy.editorCursor;session.replace(legacy);assert.deepEqual([...session.cursor.transform.position],[0,0,0]);
});

test('actant GUID assigned at birth, immutable, preserved on replacement and never reused by duplicates',()=>{
    const {world,session,cube}=fixture(),guid=cube.guid,rootGuid=session.root.guid;
    assert.match(guid,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(world.guids.get(guid),cube);assert.throws(()=>{cube.guid='other';},TypeError);
    const group=session.add(session.root,'Group');session.reparent(cube,group);cube.name='Renamed';
    const copy=session.duplicate(group),child=[...copy.children][0];assert.notEqual(child.guid,guid);assert.notEqual(copy.guid,group.guid);
    const doc=session.document();assert.equal(doc.root,rootGuid);assert.equal(doc.entities[guid].resource_id,guid);assert.equal(doc.entities[guid].parent,group.guid);
    assert.equal(doc.entities[child.guid].parent,copy.guid);
    session.replace(doc);assert.equal(world.guids.get(guid).name,'Renamed');assert.equal(world.guids.get(rootGuid),session.root);assert.equal(world.guids.size,world.entities.size);
    const old=world.guids.get(guid),original=old.addComponent; // inject during commit, after GUID registration
    const create=world.createEntity;world.createEntity=function(...args){const e=create.apply(this,args);if(e.guid===guid)e.addComponent=()=>{throw Error('GUID rollback');};return e;};
    try{assert.throws(()=>session.replace(doc),/GUID rollback/);}finally{world.createEntity=create;}
    assert.equal(world.guids.get(guid),old);assert.equal(old.addComponent,original);assert.deepEqual(session.document(),doc);assert.equal(world.guids.size,world.entities.size);
    session.remove(world.guids.get(guid));assert.equal(world.guids.has(guid),false);session.replace(doc);assert.equal(world.guids.get(guid).guid,guid);
});

test('staged rebuild preserves GUID on commit and rollback; legacy IDs remain readable',()=>{
    const {world,session,cube,engine}=fixture(),guid=cube.guid,doc=session.document();
    const staged=new SceneSession(engine,session.assets);staged.replace(doc,session.assets,session.root);
    assert.equal(staged.document().root,doc.root);assert.notEqual(world.guids.get(guid),cube);
    staged.root.destroy();assert.equal(world.guids.get(guid),cube);
    const next=new SceneSession(engine,session.assets);next.replace(doc,session.assets,session.root);session.root.destroy();assert.equal(world.guids.get(guid),[...next.root.children][0]);assert.equal(world.guids.size,world.entities.size);
    const legacy=structuredClone(doc),oldRoot=legacy.root,legacyRoot='entity-1';legacy.root=legacyRoot;legacy.entities[legacyRoot]=legacy.entities[oldRoot];delete legacy.entities[oldRoot];legacy.entities[legacyRoot].resource_id=legacyRoot;for(const id of legacy.entities[legacyRoot].children)legacy.entities[id].parent=legacyRoot;
    next.replace(legacy);assert.equal(next.root.guid,legacyRoot);assert.equal(next.document().root,legacyRoot);assert.equal(world.guids.size,world.entities.size);
});

test('adding an actant validates its descriptor without serializing the existing scene',()=>{
    const {session,world,cube}=fixture();
    const before=session.document();
    session.snapshot=()=>{throw Error('Unnecessary full-scene snapshot');};
    const added=session.add(session.root,'New',[],{position:[2,3,4]});
    assert.equal(world.guids.get(added.guid),added);
    assert.deepEqual([...added.transform.position],[2,3,4]);
    assert.deepEqual(session.document().entities[cube.guid],before.entities[cube.guid]);
    const count=world.entities.size;
    assert.throws(()=>session.add(session.root,'Invalid',[{type:'render',data:{enabled:true,mesh:'missing',material:'matte'}}]),/missing render asset/);
    assert.equal(world.entities.size,count);
    session.remove(added);assert.deepEqual(session.document(),before);
});

test('authored physics runs under the scene container and Stop-style replacement restores GUIDs, configuration and releases solver state',async()=>{
    const {Physics}=await import('../src/physics/physics.js');
    const {session,world,cube}=fixture(),p=new Physics(world);session.engine.physics=p;
    const floor=session.add(session.root,'Floor',[{type:'collider',data:{enabled:true,type:'box',halfExtents:[8,.5,8]}}],{position:[0,-.5,0]});
    const trigger=session.add(session.root,'Trigger',[{type:'collider',data:{enabled:true,type:'box',trigger:true,halfExtents:[8,2,8]}}]);
    const body=session.add(session.root,'Body',[{type:'collider',data:{enabled:true,type:'sphere'}},{type:'rigidbody',data:{enabled:true,type:'dynamic',mass:2,allowSleep:true,angular:true}}],{position:[0,3,-4]});
    const character=session.add(session.root,'Controller',[{type:'character',data:{enabled:true,speed:2}}],{position:[4,2,-4]});
    const copy=session.duplicate(body);copy.transform.setPosition(0,3,4);assert.notEqual(copy.guid,body.guid);assert.deepEqual(copy.getComponent('rigidbody').mass,2);session.remove(copy);
    const checkpoint=session.document();p.validateGameplay(session.root);p.applyAngularImpulse(body,[0,1,0]);
    for(let i=0;i<90;i++)p.step(1/60);
    assert.ok(Math.abs(body.transform.position[1]-.5)<.01);assert.ok(character.getComponent('character').grounded);assert.ok(p.triggerPairs.size>0);
    p.setCharacterMove(character,1,0);for(let i=0;i<30;i++)p.step(1/60);assert.ok(character.transform.position[0]>4.9);
    p.jump(character);p.step(1/60);assert.ok(character.transform.position[1]>.05);
    const live=session.document();assert.deepEqual(live.entities[body.guid].components.rigidbody,checkpoint.entities[body.guid].components.rigidbody);assert.deepEqual(live.entities[character.guid].components.character,checkpoint.entities[character.guid].components.character);
    assert.notDeepEqual(live.entities[body.guid].position,checkpoint.entities[body.guid].position);
    const temporary=session.add(session.root,'Runtime temporary');session.replace(checkpoint);
    assert.deepEqual(session.document(),checkpoint);assert.ok(body.destroyed&&character.destroyed&&floor.destroyed&&trigger.destroyed&&temporary.destroyed);assert.equal(world.guids.has(temporary.guid),false);
    const rb=world.guids.get(body.guid).getComponent('rigidbody'),cc=world.guids.get(character.guid).getComponent('character');
    assert.equal(rb.velocity,undefined);assert.equal(rb.angularVelocity,undefined);assert.equal(rb.sleeping,undefined);assert.equal(cc.grounded,undefined);assert.equal(cc.moveInput,undefined);
    assert.equal(p.triggerPairs.size,0);assert.equal(p.triggerEvents.length,0);assert.equal(p.staticCache.size,0);assert.equal(p.dynamicQueryColliders.length,0);assert.equal(p.grid.entries.length,0);assert.equal(world.guids.get(cube.guid).guid,cube.guid);
    p.step(1/60);assert.ok(world.guids.get(body.guid).transform.position[1]<3);
});

test('gameplay preflight rejects transformed or moving parents and accepts identity groups',async()=>{
    const {Physics}=await import('../src/physics/physics.js');const {session,world}=fixture(),p=new Physics(world);
    const group=session.add(session.root,'Group'),body=session.add(group,'Body',[{type:'rigidbody',data:{enabled:true,type:'dynamic'}}],{position:[0,3,0]});
    assert.doesNotThrow(()=>p.validateGameplay(session.root));p.step(1/60);assert.ok(body.transform.position[1]<3);
    group.transform.setPosition(1,0,0);assert.throws(()=>p.validateGameplay(session.root),/identity/);const y=body.transform.position[1];p.step(1/60);assert.equal(body.transform.position[1],y);
    group.transform.setPosition(0,0,0);group.addComponent('rigidbody',{type:'dynamic'});assert.throws(()=>p.validateGameplay(session.root),/identity/);
    group.removeComponent('rigidbody');body.setComponentEnabled('rigidbody',false);group.transform.setScale(2);assert.doesNotThrow(()=>p.validateGameplay(session.root));
});


test('prefab templates preserve hierarchy and shared assets, generate fresh GUIDs, place at cursor and restore independently',()=>{
    const {session,cube,mesh,material,world}=fixture();
    const group=session.add(session.root,'Prefab root');session.reparent(cube,group);cube.transform.setPosition(1,2,3);group.transform.setRotation(.1,.2,.3).setScale(2,3,4);
    const document=session.prefab(group),original=structuredClone(document);
    session.cursor=session.createCursor(session.root,[4,5,6]);
    const first=session.placePrefab(document),second=session.placePrefab(document),child=[...first.children][0],other=[...second.children][0];
    assert.equal(child.getComponent('render').mesh,mesh);assert.equal(other.getComponent('render').material,material);
    assert.equal(new Set([group.guid,cube.guid,first.guid,second.guid,child.guid,other.guid]).size,6);
    assert.deepEqual([...first.transform.position],[4,5,6]);assert.deepEqual([...first.transform.rotation],[...group.transform.rotation]);assert.deepEqual([...first.transform.scale],[2,3,4]);assert.deepEqual([...child.transform.position],[1,2,3]);
    child.transform.setPosition(0,0,0);assert.deepEqual([...other.transform.position],[1,2,3]);assert.deepEqual(document,original);
    const saved=session.document();session.replace(saved);assert.deepEqual(session.document(),saved);
    assert.ok(world.guids.has(first.guid));assert.ok(world.guids.has(other.guid));
});
test('invalid prefab or protected selection never mutates scene',()=>{
    const {session,cube,world}=fixture(),doc=session.prefab(cube),before=session.document(),count=world.entities.size;
    for(const bad of [{...doc,version:2},{...doc,editorCursor:[0,0,0]}, {...doc,nodes:[{...doc.nodes[0],transform:{...doc.nodes[0].transform,position:[NaN,0,0]}}]}, {...doc,nodes:[{...doc.nodes[0],components:[{type:'render',data:{mesh:'missing',material:'matte'}}]}]}])assert.throws(()=>session.placePrefab(bad));
    assert.throws(()=>session.prefab(session.root),/root/);assert.equal(world.entities.size,count);assert.deepEqual(session.document(),before);
});

test('clipboard subtree paste preserves local TRS and shared resources, remaps identity and validates destination',()=>{
    const {session,cube,mesh,material}=fixture(),parent=session.add(session.root,'Parent');
    cube.tags.add('enemy');cube.transform.setPosition(1,2,3);
    const child=session.add(cube,'Child'),document=session.snapshot(cube),pasted=session.paste(document,parent);
    assert.equal(pasted.parent,parent);assert.notEqual(pasted.guid,cube.guid);assert.notEqual([...pasted.children][0].guid,child.guid);
    assert.deepEqual([...pasted.transform.position],[1,2,3]);assert.equal(pasted.getComponent('render').mesh,mesh);assert.equal(pasted.getComponent('render').material,material);assert.ok(pasted.tags.has('enemy'));
    const count=session.engine.world.entities.size,bad=structuredClone(document);bad.nodes[0].components[0].data.mesh='missing';
    assert.throws(()=>session.paste(bad,parent),/missing render asset/);assert.equal(session.engine.world.entities.size,count);
});

test('hierarchy search supports selected fields, smart words and authored script names',()=>{
    const {cube}=fixture();cube.name='Árbol grande';cube.tags.add('patrol','enemy');cube.addComponent('npc');cube.addComponent('script',{asset:'asset-script'});
    const match=(q,options)=>hierarchyMatcher(q,options)(cube);
    assert(match('grande arbol',{fields:['name']}));assert(!match('grande arbol',{fields:['name'],smart:false}));
    assert(match('árbol grande',{fields:['name'],smart:false}));assert(!match('arbol',{fields:['name'],smart:false}));
    assert(match('npc patrol',{fields:['component','tags']}));assert(!match('npc patrol',{fields:['component']}));
    assert(match('movement.js',{fields:['script'],scriptNames:new Map([['asset-script','code/Movement.js']])}));assert(!match('asset-script',{fields:['script']}));
    assert(match(cube.guid));assert(match('enemy'));assert(!match('enemy',{fields:['name']}));assert(!match('arbol',{fields:[]}));assert.equal(hierarchyMatcher('  '),null);
});


test('hierarchy collapse expands and contracts only the chosen branch without altering scene data',()=>{
    const {session,cube}=fixture();
    const child=session.add(cube,'Child'),grandchild=session.add(child,'Grandchild');
    const sibling=session.add(session.root,'Sibling');session.add(sibling,'Other');
    const before=session.document(),collapsed=new Set([sibling.guid]);
    assert(isHierarchyBranch(cube));assert(!isHierarchyBranch(grandchild));
    setHierarchyCollapsed(cube,collapsed,true);
    assert.deepEqual(collapsed,new Set([sibling.guid,cube.guid,child.guid]));
    setHierarchyCollapsed(cube,collapsed,false);
    assert.deepEqual(collapsed,new Set([sibling.guid]));
    setHierarchyCollapsed(session.root,collapsed,true);
    assert.equal(collapsed.size,4);
    setHierarchyCollapsed(session.root,collapsed,false);
    assert.equal(collapsed.size,0);assert.deepEqual(session.document(),before);
});


test('editor and standalone audit report the distribution version',()=>{
    const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
    const {version}=JSON.parse(read('package.json'));
    assert.equal(read('editor/index.html').match(/id="engineVersion">([^<]+)</)?.[1],version);
    assert.equal(read('editor/audits/demo.js').match(/window\.demoVersion='([^']+)'/)?.[1],version);
    assert.match(read('editor/audits/index.html'),/id="auditVersion"/);
});

test('viewport metadata is validated for both scene formats without creating a runtime camera',()=>{
    const {session,world}=fixture();
    const pose={position:[3,4,5],rotation:[.25,-1,0]},before=world.entities.size;
    for(const format of [session.snapshot(),session.document()]){
        session.replace({...format,editorViewport:pose});
        assert.equal(world.entities.size,before);
        assert.ok(!Object.values(session.document().entities).some(e=>e.components.camera));
        assert.equal(Object.hasOwn(session.document(),'editorViewport'),false);
        const root=session.root;
        for(const bad of [null,{position:[0,0,0],rotation:[0,Infinity,0]},{position:[0,0],rotation:[0,0,0]},{...pose,extra:true}]){
            assert.throws(()=>session.replace({...format,editorViewport:bad}),/Scene:/);
            assert.equal(session.root,root);
        }
    }
});
