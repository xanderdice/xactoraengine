import {blocked} from '../src/renderer/visibility-cells.js';
import {xactoraengine} from '../src/engine.js';
import {boxGeometry} from '../src/renderer/geometry.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';import {Resources} from '../src/gpu/resources.js';import {ResourcePolicy} from '../src/gpu/resource-policy.js';import {Renderer} from '../src/renderer/renderer.js';import {StaticAssetStreaming} from '../src/streaming/static-assets.js';import {VisualStreaming} from '../src/streaming/visual.js';import {partitionStaticGeometry} from '../src/streaming/static-partition.js';import {parseGLB,primitiveGeometry,loadGLB} from '../src/assets/glb.js';import {staticWorldGLB,auditStaticStreaming} from '../editor/public/audits/static-streaming-audit.js';import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
function fixture(){globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};const world=new World(),device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}},r={resources:new Resources(device),meshes:new Set(),materials:new Set(),nextId:1,createMesh:Renderer.prototype.createMesh,width:640,height:480,createMaterial(o){const m={...o,buffer:this.resources.buffer('material',64,4)};this.materials.add(m);return m;}};r.resourcePolicy=new ResourcePolicy(r.resources,4);const proc=new VisualStreaming(r,world),manager=new StaticAssetStreaming(r,world,proc);proc.staticAssets=manager;const engine={world,renderer:r,staticStreaming:manager,createActant:n=>world.createActant(n)},cam=world.createActant('camera');cam.addComponent('camera',{far:70,fov:60});return {world,r,manager,engine,cam,proc};}
function settle(m,c){for(let i=0;i<600;i++)m.update(c);return m.report();}
const input=staticWorldGLB();
test('partition preserves exact attributes, winding, multiplicity and total triangle count',()=>{const a=parseGLB(input),g=primitiveGeometry(a,a.json.meshes[0].primitives[0]),p=partitionStaticGeometry(g);assert.ok(p.pages.length>1);const tris=(geo)=>{const out=[];for(let i=0;i<geo.indices.length;i+=3)out.push([0,1,2].flatMap(j=>Array.from(geo.vertices.subarray(geo.indices[i+j]*8,geo.indices[i+j]*8+8))).join(','));return out;};assert.deepEqual(p.pages.flatMap(page=>tris(page.geometry)).sort(),tris(g).sort());assert.equal(p.triangles,18432);for(const page of p.pages){assert.ok(page.geometry.indices.length/3<=2048);for(let i=0;i<page.geometry.vertices.length;i+=8)for(let a=0;a<3;a++)assert.ok(page.geometry.vertices[i+a]>=page.low[a]&&page.geometry.vertices[i+a]<=page.high[a]);}});
test('generic GLB importer streams automatically before allocating geometry; teleports and shared clones release all resources',async()=>{const {r}=fixture();const original=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;try{const a=await auditStaticStreaming(r);assert.equal(a.initial.partitionWorkers,1);assert.ok(a.near.geometryBytes<a.initial.sourceBytes);assert.ok(a.distant.unloadedPages>0);assert.equal(a.afterReleaseBytes,0);assert.equal(a.mixed.maxCommitsPerTick,1);assert.deepEqual(a.mixed.turnOrder.slice(0,2),['procedural','GLB']);}finally{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;}});
test('external LOD audit uses resident meshes even when static streaming is available',async()=>{
    const {r,engine,manager}=fixture();
    const original=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false,streaming:false});
    const a=original.instantiate({name:'LOD A'});
    const b=original.instantiate({name:'LOD B'});
    try{
        assert.deepEqual([original,a,b].map(instance=>instance.streaming.primitives),[0,0,0]);
        assert.deepEqual([original,a,b].map(instance=>instance.meshes.length),[1,1,1]);
        const renderMesh=instance=>{
            const queue=[instance.root],meshes=[];
            for(let i=0;i<queue.length;i++){
                const actant=queue[i],mesh=actant.getComponent('render')?.mesh;
                if(mesh)meshes.push(mesh);
                queue.push(...actant.children);
            }
            return meshes;
        };
        const meshes=[original,a,b].map(renderMesh);
        assert.deepEqual(meshes.map(items=>items.length),[1,1,1]);
        assert.strictEqual(meshes[0][0],meshes[1][0]);
        assert.strictEqual(meshes[1][0],meshes[2][0]);
    }finally{
        b.destroy();a.destroy();original.destroy();manager.close();
    }
    assert.equal(r.resources.bytes,0);
});
test('small static and blended GLBs and explicit streaming=false preserve the old mesh path',async()=>{const {r,engine,manager}=fixture();for(const [bytes,options] of [[staticWorldGLB({segments:8}),{}],[staticWorldGLB({alphaMode:'BLEND'}),{}],[input,{streaming:false}]]){const m=await loadGLB(engine,bytes,{autoLOD:false,autoImpostor:false,...options});assert.equal(m.streaming.primitives,0);assert.equal(m.meshes.length,1);m.destroy();assert.equal(r.resources.bytes,0);}manager.close();});
test('streamed geometry shares data across nodes and clones; transformed bounds and compact clones work',async()=>{const {r,engine,manager,cam}=fixture();const m=await loadGLB(engine,staticWorldGLB({twoNodes:true}),{autoLOD:false,autoImpostor:false});assert.equal(m.streaming.primitives,2);assert.equal(manager.assets.size,1);const initial=settle(manager,cam);assert.ok(initial.residentPages>0);const c=m.instantiate({compact:true,castShadows:false});c.root.transform.setPosition(5000,0,5000);assert.equal(c.streaming.primitives,2);settle(manager,cam);assert.equal(c.meshes.length,0);m.destroy();cam.transform.setPosition(5000,0,5000);const a=settle(manager,cam);assert.equal(a.assets,1);assert.equal(a.geometryBytes,initial.geometryBytes);assert.ok(c.meshes.length>0);for(const e of c.root.children)assert.ok(e);c.root.setEnabled(false);settle(manager,cam);assert.equal(manager.bytes,0);c.root.setEnabled(true);settle(manager,cam);assert.ok(manager.bytes>0);c.destroy();assert.equal(manager.sourceBytes,0);assert.equal(r.resources.bytes,0);manager.close();});
test('global budget accounts for both procedural and imported pages, eviction and one upload per tick',async()=>{const {r,engine,manager,cam,proc}=fixture();const m=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});const a=[...manager.assets][0],max=Math.max(...a.pages.map(p=>p.bytes));r.resourcePolicy.plan.trackedTarget=max*16;proc.bytes=max;manager.update(cam,{allowUpload:false});assert.equal(manager.bytes,0);manager.update(cam);assert.ok(manager.resident.size<=1);settle(manager,cam);assert.ok(manager.bytes+proc.bytes<=r.resourcePolicy.plan.trackedTarget/8);r.resourcePolicy.plan.trackedTarget=max*8;settle(manager,cam);assert.equal(manager.bytes,0);m.destroy();assert.equal(a.pages.length,0);assert.equal(a.tree,null);manager.close();assert.equal(r.resources.bytes,0);});
test('worker failure falls back to decoded original without detached buffers',async()=>{const {r,engine,manager}=fixture();const original=globalThis.Worker;globalThis.Worker=class extends BrowserWorkerAdapter{postMessage(message,transfer=[]){if(message.exportName==='prepareAssetTask')super.postMessage(message,transfer);else queueMicrotask(()=>this.onerror?.({message:'fixture crash'}));}};try{const m=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});assert.equal(m.streaming.primitives,0);assert.equal(m.meshes[0].indexCount/3,18432);assert.ok(m.warnings.some(w=>w.includes('fixture crash')));m.destroy();assert.equal(r.resources.bytes,0);}finally{manager.close();if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;}});
test('streamed pages use tight GPU culling centers without changing geometry coordinates',async()=>{const {r,engine,manager,cam}=fixture();const m=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});settle(manager,cam);const page=[...manager.resident.keys()][0],c=[...page.users.values()][0].getComponent('render'),mesh=page.mesh;assert.ok(mesh.boundsRadius<mesh.radius);const t=c.actant.transform;t.setPosition(20,10,30);t.setScale(2,3,4);const b={items:[c],mesh,castShadows:false,versions:new Int32Array([-1]),data:new Float32Array(28),instances:{}};r.batches=new Map([[1,b]]);r.device=r.resources.device;r.stats={};Renderer.prototype.updateInstances.call(r);for(let i=0;i<3;i++)assert.ok(Math.abs(b.data[20+i]-([20,10,30][i]+[2,3,4][i]*mesh.boundsCenter[i]))<.0001);assert.ok(b.data[23]>=mesh.boundsRadius*4-.001);m.destroy();manager.close();});

 test('procedural and static streaming share one visibility snapshot from construction',()=>{const {proc,manager}=fixture();assert.equal(proc.visibility,manager.visibility);manager.close();});

test('deferred procedural work stays pending, and a failed upload consumes the shared turn',async()=>{const {r,engine,manager,cam,proc}=fixture();const m=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});const material=[...manager.sources][0].config.material,geometry=boxGeometry();proc.configure({contains:(x,z)=>x===0&&z===0,source:()=>[{geometry,material,position:[0,0,0]}]});proc.update(cam,{allowUpload:false});assert.equal(proc.pending.size,1);assert.equal(proc.tiles.size,0);assert.equal(r.meshes.size,0);const write=r.resources.device.queue.writeBuffer;r.resources.device.queue.writeBuffer=()=>{throw Error('injected upload failure');};Object.assign(engine,{camera:cam,visualStreaming:proc});xactoraengine.prototype.updateStreaming.call(engine);assert.equal(proc.errors.size,1);assert.equal(manager.failures,0);assert.equal(manager.loaded,0);r.resources.device.queue.writeBuffer=write;xactoraengine.prototype.updateStreaming.call(engine);assert.ok(manager.loaded>0);proc.retryFailed();xactoraengine.prototype.updateStreaming.call(engine);assert.equal(proc.tiles.size,1);proc.disable();m.destroy();manager.close();assert.equal(r.resources.bytes,0);});
test('mixed residency respects combined memory cap after contraction and recovers when budget returns',async()=>{const {r,engine,manager,cam,proc}=fixture();const m=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});const material=[...manager.sources][0].config.material,geometry=boxGeometry();cam.transform.setPosition(384,0,384);cam.getComponent('camera').far=180;proc.configure({contains:(x,z)=>x>=4&&x<=8&&z>=4&&z<=8,source:(x,z)=>[{geometry,material,position:[x*64,0,z*64]}]});Object.assign(engine,{camera:cam,visualStreaming:proc});const tick=()=>xactoraengine.prototype.updateStreaming.call(engine);for(let i=0;i<120;i++)tick();const total=proc.bytes+manager.bytes;assert.ok(proc.bytes&&manager.bytes);const old=r.resourcePolicy.plan.trackedTarget;r.resourcePolicy.plan.trackedTarget=Math.floor(total/2)*8;for(let i=0;i<120;i++){tick();assert.ok(proc.bytes+manager.bytes<=r.resourcePolicy.plan.trackedTarget/8);}r.resourcePolicy.plan.trackedTarget=old;for(let i=0;i<120;i++)tick();assert.equal(proc.bytes+manager.bytes,total);proc.disable();m.destroy();manager.close();assert.equal(r.resources.bytes,0);});

 test('static audit drains pending diagnostic and LOD jobs before taking the resource baseline',async()=>{const {r}=fixture();const staging=r.resources.buffer('visibility audit staging',112,4);let finish; r.geometryPending=new Promise(resolve=>{finish=()=>{r.resources.release(staging);r.geometryPending=null;resolve();};});const mesh={};r.meshes.add(mesh);let completeLOD;mesh.lodJob=new Promise(resolve=>{completeLOD=()=>{r.resources.buffer('preexisting LOD',96,4);delete mesh.lodJob;resolve();};});const running=auditStaticStreaming(r);finish();await Promise.resolve();completeLOD();const result=await running;assert.equal(result.allocationDelta.beforeBytes,96);assert.equal(result.afterReleaseBytes,0);assert.deepEqual(result.allocationDelta.added,[]);assert.deepEqual(result.allocationDelta.removed,[]);});
 test('static audit rejects real leaked allocations and reports their labels even if total bytes match',async()=>{const {r}=fixture();const existing=r.resources.buffer('unrelated preexisting',64,4);const release=r.resources.release.bind(r.resources);r.resources.release=resource=>{if(r.resources.live.get(resource)?.label==='material'){release(existing);return;}release(resource);};await assert.rejects(auditStaticStreaming(r),error=>{const details=JSON.parse(error.message.split(': ')[1]);assert.equal(details.beforeBytes,details.afterBytes);assert.equal(details.added[0].label,'material');assert.equal(details.removed[0].label,'unrelated preexisting');return true;});});

test('repeated disjoint GLB traversal preserves residency budgets and releases every allocation',async()=>{
    const {world,r,engine,manager,cam}=fixture(),baseline={entities:world.actants.size,guids:world.guids.size,bytes:r.resources.bytes,live:r.resources.live.size};
    let model;
    try{
        model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});
        const initial=manager.report(),checkpoints=[],positions=[[0,0,0],[768,0,768]];
        let retired=new Set(),peakGeometryBytes=0;
        for(let i=0;i<48;i++){
            const region=i%2;cam.transform.setPosition(...positions[region]);
            for(let tick=0;tick<600;tick++){
                manager.update(cam);
                assert.ok(manager.bytes<=manager.budget());
                assert.equal(manager.sourceBytes,initial.sourceBytes);
                peakGeometryBytes=Math.max(peakGeometryBytes,manager.bytes);
            }
            const report=manager.report(),pages=new Set(manager.resident.keys());
            assert.equal(report.failures,0);assert.equal(report.residentPages,report.desiredPages);assert.ok(pages.size>0&&pages.size<initial.totalPages);
            assert.ok([...retired].every(page=>!pages.has(page)&&page.mesh==null));
            const state={pages,bytes:report.geometryBytes,triangles:report.residentTriangles,allocations:r.resources.live.size,entities:world.actants.size};
            if(i<2)checkpoints[region]=state;else assert.deepEqual(state,checkpoints[region]);
            retired=pages;
        }
        const end=manager.report();assert.ok(end.loadedPages>initial.totalPages&&end.unloadedPages>0);
        model.destroy();model=null;
        assert.equal(manager.sourceBytes,0);assert.equal(manager.bytes,0);assert.equal(manager.assets.size,0);assert.equal(manager.sources.size,0);
        assert.deepEqual({entities:world.actants.size,guids:world.guids.size,bytes:r.resources.bytes,live:r.resources.live.size},baseline);
        console.log('Static GLB traversal JSON '+JSON.stringify({roundTrips:24,ticks:48*600,triangles:18432,sourceBytes:initial.sourceBytes,peakGeometryBytes,loadedPages:end.loadedPages,unloadedPages:end.unloadedPages,regions:checkpoints.map(({pages,...state})=>({...state,pages:pages.size})),afterReleaseBytes:r.resources.bytes,afterReleaseSourceBytes:manager.sourceBytes}));
    }finally{model?.destroy();manager.close();}
});

test('aborting an in-flight transferable partition does not decode a fallback or leak source bytes',async()=>{
 const {r,engine,manager}=fixture(),old=globalThis.Worker,controller=new AbortController();let detached=0;
 globalThis.Worker=class extends BrowserWorkerAdapter{postMessage(message,transfer=[]){super.postMessage(message,transfer);for(const buffer of transfer){assert.equal(buffer.byteLength,0);if(message.exportName!=='prepareAssetTask')detached++;}if(transfer.length&&message.exportName!=='prepareAssetTask')controller.abort();}};
 try{
  await assert.rejects(loadGLB(engine,input,{autoLOD:false,autoImpostor:false,signal:controller.signal}),{name:'AbortError'});
  assert.equal(detached,2);assert.equal(manager.jobs.report().cancelled,1);assert.equal(manager.jobs.report().active,0);assert.equal(manager.sourceBytes,0);assert.equal(manager.assets.size,0);assert.equal(manager.sources.size,0);assert.equal(manager.partitionFallbacks,0);assert.equal(r.resourcePolicy.pendingImportBytes,0);assert.equal(r.resourcePolicy.pendingDecodedBytes,0);assert.equal(r.resources.bytes,0);assert.equal(engine.world.actants.size,2);
 }finally{manager.close();if(old===undefined)delete globalThis.Worker;else globalThis.Worker=old;}
});

// Real partitioned GLB, controlled elapsed time and mock GPU buffers.
test('TTL cache is bounded by policy, expires without a camera, and never owns an active shared page',async()=>{
 const {r,engine,manager,cam}=fixture(),{cameraReach,worldBounds}=await import('../src/streaming/visibility-priority.js');
 const model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});let clone;
 try{
  manager.hlodEnabled=false;cam.updateComponent('camera',{far:40});const source=[...manager.sources][0],page=source.asset.pages[0],b=worldBounds(page,source.actant.transform.update()),reach=cameraReach(cam.getComponent('camera'),r),y=(b.low[1]+b.high[1])/2,z=(b.low[2]+b.high[2])/2;
  let now=1;const move=f=>cam.transform.setPosition(b.low[0]-f*reach,y,z),step=()=>{for(let i=0;i<100;i++)manager.update(cam,{now});};
  move(.95);step();const old=page.mesh,actor=page.users.get(source),sourceBytes=manager.sourceBytes;assert.ok(old&&actor);
  clone=model.instantiate({compact:true});step();assert.equal(page.users.size,2);clone.root.setEnabled(false);step();assert.equal(page.users.size,1);assert.equal(page.mesh,old);
  clone.destroy();clone=null;step();move(1.18);now+=10;step();assert.ok(manager.resident.get(page)>now);assert.equal(page.users.size,0);assert.equal(page.mesh,old);assert.equal(manager.sourceBytes,sourceBytes);
  // Contract only the existing target; the cold allowance becomes smaller than one page.
  const oldTarget=r.resourcePolicy.plan.trackedTarget;r.resourcePolicy.plan.trackedTarget=page.bytes*16;
  manager.update(cam,{now});assert.equal(page.mesh,null);assert.equal(manager.report().cache.bytes,0);assert.ok(manager.report().cache.evicted>0);
  r.resourcePolicy.plan.trackedTarget=oldTarget;move(.95);now+=10;step();assert.ok(page.mesh&&page.mesh!==old);assert.notEqual(page.users.get(source).guid,actor.guid);
  move(1.18);now+=10;step();const deadline=manager.resident.get(page);assert.ok(deadline>now);manager.update(null,{now:deadline});assert.equal(page.mesh,null);assert.ok(manager.report().cache.expired>0);
  move(.95);now=deadline+1;step();move(1.18);now+=10;step();assert.ok(manager.resident.get(page)>now);cam.transform.setPosition(9000,0,9000);now+=10;step();assert.equal(manager.report().cache.bytes,0);assert.equal(manager.bytes,0);
 }finally{clone?.destroy();model.destroy();manager.close();}assert.equal(r.resources.bytes,0);assert.equal(manager.sourceBytes,0);
});

test('cache cannot displace requested procedural geometry under shared budget',async()=>{
 const {r,engine,manager,cam,proc}=fixture(),{cameraReach,worldBounds}=await import('../src/streaming/visibility-priority.js');
 const model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false});
 try{
  manager.hlodEnabled=false;cam.updateComponent('camera',{far:40});const source=[...manager.sources][0],page=source.asset.pages[0],b=worldBounds(page,source.actant.transform.update()),reach=cameraReach(cam.getComponent('camera'),r),y=(b.low[1]+b.high[1])/2,z=(b.low[2]+b.high[2])/2;
  let now=1;const move=f=>cam.transform.setPosition(b.low[0]-f*reach,y,z),step=()=>{for(let i=0;i<100;i++)manager.update(cam,{now});};move(.95);step();move(1.18);now+=10;step();assert.ok(manager.resident.get(page)>now);
  const cold=manager.bytes,material=source.config.material,geometry=boxGeometry(),bytes=geometry.vertices.byteLength+geometry.indices.byteLength;
  // Leave enough room for one requested tile only, while the cold page is resident.
  r.resourcePolicy.plan.trackedTarget=(cold+bytes-4)*8;
  const x=Math.floor(cam.transform.position[0]/64),cz=Math.floor(cam.transform.position[2]/64);
  proc.configure({contains:(tx,tz)=>tx===x&&tz===cz,source:()=>[{geometry,material,position:[x*64,0,cz*64]}]});
  proc.update(cam,{now});assert.equal(proc.tiles.size,1);assert.equal(manager.report().cache.bytes,0);assert.ok(proc.bytes+manager.bytes<=r.resourcePolicy.plan.trackedTarget/8);assert.ok(manager.report().cache.evicted>0);
 }finally{proc.disable();model.destroy();manager.close();}assert.equal(r.resources.bytes,0);
});

test('a compact primitive over one million triangles partitions without changing triangle multiplicity',()=>{
    const vertices=new Float32Array([
        -10,0,10,0,1,0,0,0, -9,0,10,0,1,0,1,0, -10,1,10,0,1,0,0,1,
        10,0,10,0,1,0,0,0, 11,0,10,0,1,0,1,0, 10,1,10,0,1,0,0,1
    ]);
    const triangles=1100000,indices=new Uint32Array(triangles*3);
    for(let i=0;i<triangles;i++)indices.set(i%2?[3,4,5]:[0,1,2],i*3);
    const result=partitionStaticGeometry({vertices,indices,radius:16});
    assert.ok(result);
    assert.ok(result.pages.length<=512);
    assert.equal(result.pages.reduce((n,p)=>n+p.geometry.indices.length/3,0),triangles);
    assert.equal(result.pages.filter(p=>p.high[0]<0).reduce((n,p)=>n+p.geometry.indices.length/3,0),triangles/2);
    assert.equal(result.pages.filter(p=>p.low[0]>0).reduce((n,p)=>n+p.geometry.indices.length/3,0),triangles/2);
    const cell=[-11,-1,-5,-9,1,-3],wall=[-15,-3,4,-5,3,6];
    const hidden=result.pages.filter(p=>blocked(cell,wall,[...p.low,...p.high],.1));
    assert.equal(hidden.reduce((n,p)=>n+p.geometry.indices.length/3,0),triangles/2);
});
