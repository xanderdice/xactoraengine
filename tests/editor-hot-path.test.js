import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {newDocument} from '../editor/public/authoring.js';
import {sameValue,planSceneEdit,hierarchyChanged} from '../editor/public/scene-edits.js';

const change=(doc,fn)=>{const next=structuredClone(doc);fn(next);return next;};

test('sameValue handles JSON trees, Object.is and early exit without serialization',()=>{
    assert.equal(sameValue(NaN,NaN),true);
    assert.equal(sameValue(-0,0),false);
    assert.equal(sameValue({a:[1,{b:2}]},{a:[1,{b:2}]}),true);
    assert.equal(sameValue({a:[1,2]},{a:[1,3]}),false);
    assert.equal(sameValue({a:1},{a:1,b:2}),false);
    assert.equal(sameValue(Object.create(null),{}),false);
    const first={a:1},second={a:2};
    Object.defineProperty(second,'z',{enumerable:true,get(){throw Error('late comparison');}});
    Object.defineProperty(first,'z',{enumerable:true,value:3});
    assert.equal(sameValue(first,second),false);
});

test('scene edit planner classifies transforms, effects, settings and no-op',()=>{
    const doc=newDocument(),id=doc.entities[doc.root].children[0];
    assert.equal(planSceneEdit(doc,doc).kind,'none');
    assert.equal(planSceneEdit(doc,structuredClone(doc)).kind,'none');
    const pose=change(doc,d=>{d.entities[id].position=[1,2,3];});
    assert.equal(planSceneEdit(doc,pose).kind,'transforms');
    assert.equal(hierarchyChanged(doc,pose),false);
    const effects=change(doc,d=>{d.entities[id].components.volumeEffect={enabled:true,preset:'fog'};});
    assert.equal(planSceneEdit(doc,effects).kind,'transforms');
    assert.equal(hierarchyChanged(doc,effects),true);
    const graphics=change(doc,d=>{d.settings.rendering.exposure=2;});
    assert.equal(planSceneEdit(doc,graphics).kind,'graphics');
    assert.equal(hierarchyChanged(doc,graphics),false);
});

test('renderTree retains indexed hierarchy across authored transform-only replacements',async()=>{
    const source=await readFile(new URL('../editor/public/main.js',import.meta.url),'utf8');
    const start=source.indexOf('let treeCache=null;\nfunction renderTree(){');
    const end=source.indexOf('\nfunction renderScenes(){',start);
    assert.ok(start>=0&&end>start);
    const doc=newDocument();let calculations=0,sets=0;
    const context={
        authored:doc,treeRows:{set(){sets++;}},selected:null,selection:new Set(),locked:new Set(),hiddenBranches:new Set(),
        scriptNames:new Map(),collapsed:new Set(),collapseRevision:0,
        document:{querySelectorAll(){return []},createElement(){return {}}},
        $:id=>id==='filter'?{value:''}:id==='smartSearch'?{checked:true}:{textContent:''},
        hierarchyItems(){calculations++;return [{id:doc.root,depth:0}]},
        branchMarked(){return false},setHierarchyLabel(){},
    };
    runInNewContext(source.slice(start,end)+'\nthis.draw=renderTree;this.invalidate=()=>{treeCache=null};',context);
    context.draw();
    context.authored=change(doc,d=>{d.entities[d.root].position=[1,0,0];});
    assert.equal(hierarchyChanged(doc,context.authored),false);
    context.draw();
    assert.equal(calculations,1);
    assert.equal(sets,2);
    context.invalidate();context.draw();
    assert.equal(calculations,2);
    assert.match(source,/if\(treeChanged\)\{treeCache=null;renderTree\(\);\}/);
});

test('editor public audit folder contains no JS and laboratory audit modules have no source imports',async()=>{
    const publicAudits=new URL('../editor/public/audits/',import.meta.url);
    assert.deepEqual((await readdir(publicAudits)).filter(name=>name.endsWith('.js')),[]);
    const labAudits=new URL('../lab/audits/',import.meta.url);
    const files=(await readdir(labAudits)).filter(name=>name.endsWith('.js'));
    assert.equal(files.length,10);
    for(const name of files){
        const source=await readFile(new URL(name,labAudits),'utf8');
        assert.doesNotMatch(source,/\b(?:from|import\()\s*['"][^'"]*\/src\//,name);
    }
});
