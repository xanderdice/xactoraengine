import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

// Exercise the real finishDrag function with a deterministic, accepted Worker
// response. No DOM or GPU is needed to verify the persistence boundary.
test('finishDrag stores a dragged cursor in scene.metadata and persists the scene',async()=>{
    const source=await readFile(new URL('../editor/public/main.js',import.meta.url),'utf8');
    const start=source.indexOf('async function finishDrag(cancel=false){');
    const end=source.indexOf("for(const button of document.querySelectorAll('[data-mode]'))",start);
    assert.ok(start>=0&&end>start,'finishDrag implementation must be present');
    const authored={entities:{cube:{position:[0,0,0]}}};
    const job={finishing:false,initial:[],accepted:null,work:null,running:false,previous:{}};
    const accepted=[
        {guid:'cursor',transform:{position:[2,1,3]}},
        {guid:'cube',transform:{position:[4,5,6]}}
    ];
    let persisted=0,remembered=0;
    const context={
        dragJob:job,authored,cursorId:'cursor',transformKeys:['position'],dirty:false,busy:true,
        gizmos:{end(){}},gestureEntries:()=>[],drainDrag:async j=>{j.accepted=accepted;},
        remember:()=>{remembered++;},persist:async()=>{persisted++;},
        document:{hidden:false},controls(){},renderInspector(){},syncSelection(){},
        error:e=>{throw e;},game:{editActants:async()=>{throw Error('Unexpected recovery');}}
    };
    const finishDrag=runInNewContext(`${source.slice(start,end)}\nfinishDrag`,context);
    await finishDrag();
    assert.deepEqual(Array.from(authored.metadata.editorCursor),[2,1,3]);
    assert.deepEqual(Array.from(authored.entities.cube.position),[4,5,6]);
    assert.equal(Object.hasOwn(authored,'editorCursor'),false);
    assert.equal(persisted,1);
    assert.equal(remembered,1);
    assert.equal(context.dragJob,null);
});
