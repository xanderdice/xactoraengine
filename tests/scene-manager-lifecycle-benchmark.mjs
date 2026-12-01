// node --expose-gc tests/scene-manager-lifecycle-benchmark.mjs /path/to/0.9.106
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
if (!global.gc || !process.argv[2]) throw Error('Requires --expose-gc and baseline directory');
async function imports(dir) {
    const url = pathToFileURL(resolve(dir)+'/');
    const { World } = await import(new URL('src/core/world.js',url));
    const { SceneManager } = await import(new URL('src/core/scene-manager.js',url));
    const { serializeScene } = await import(new URL('src/core/scene.js',url));
    return {World,SceneManager,serializeScene};
}
const variants=[await imports(process.argv[2]),await imports(fileURLToPath(new URL('..',import.meta.url)))];
const turn=()=>new Promise(r=>setImmediate(r));
function sample({World,SceneManager,serializeScene},count,direct){
    const world=new World(),engine={world,root:world.root,renderer:{meshes:new Set(),materials:new Set()},camera:null};
    const scenes=new SceneManager(engine),template=world.createActant('Level');
    const doc=serializeScene(template,{format:'entities'});template.destroy();
    const refs=[];
    const start=performance.now();
    for(let i=0;i<count;i++){
        const root=scenes.load(doc);refs.push(new WeakRef(root));
        if(direct)root.destroy();else scenes.unload(root);
    }
    const ms=performance.now()-start;
    assert.equal(world.actants.size,1);assert.equal(world.guids.size,1);
    // Keep the manager alive; do not call loaded/current/clear before the GC probe.
    return {ms,refs,scenes};
}
for(const direct of [true,false])for(const count of [100,1000]){
    const results=[[],[]];
    for(let i=-8;i<24;i++)for(const v of (i%2?[1,0]:[0,1])){
        const s=sample(variants[v],count,direct);
        await turn();global.gc();await turn();
        const retained=s.refs.filter(ref=>ref.deref()!==undefined).length;
        assert.equal(s.scenes.loaded.length,0);assert.equal(s.scenes.current,null);
        s.scenes.clear();await turn();
        if(i>=0)results[v].push({ms:s.ms,retained});
    }
    const stats=results.map(rows=>{const sorted=rows.map(r=>r.ms).sort((a,b)=>a-b);const p=q=>sorted[Math.ceil(q*sorted.length)-1];return {p50:p(.5),p95:p(.95),p99:p(.99),retainedMin:Math.min(...rows.map(r=>r.retained)),retainedMax:Math.max(...rows.map(r=>r.retained))};});
    console.log(JSON.stringify({direct,count,before:stats[0],after:stats[1]}));
}
