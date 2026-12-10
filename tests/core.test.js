import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Clock } from '../src/core/clock.js';
import { compose, perspective, lookAt, multiply, frustumPlanes, sphereVisible, cross3, cross, finite3, dot, add3, sub3, multiplyQuat, vectorLength, lengthExceeds } from '../src/core/math.js';
import { RenderGraph } from '../src/renderer/graph.js';
import { Resources, releaseStaticMesh } from '../src/gpu/resources.js';
import { boxGeometry, sphereGeometry } from '../src/renderer/geometry.js';
import { Physics } from '../src/physics/physics.js';
const close = (a, b, t = 1e-5) => assert.ok(Math.abs(a - b) < t, `${a} != ${b}`);
test('parent transforms propagate, cached updates do not increment version', () => {
    const w = new World(), p = w.createActant('parent'), e = w.createActant('child');
    p.addChild(e);
    p.transform.setPosition(2, 3, 4);
    e.transform.setPosition(1, 1, 1);
    assert.deepEqual([...e.transform.update().slice(12, 15)], [3, 4, 5]);
    const v = e.transform.version;
    e.transform.update();
    assert.equal(e.transform.version, v);
    p.transform.setPosition(4, 3, 2);
    assert.deepEqual([...e.transform.update().slice(12, 15)], [5, 4, 3]);
    assert.equal(e.transform.version, v + 1);
});
test('actant hierarchy rejects cycles; disabling parent disables descendants', () => {
    const w = new World(), a = w.createActant(), b = w.createActant();
    a.addChild(b);
    b.addComponent('render');
    assert.throws(() => b.addChild(a));
    a.setEnabled(false);
    assert.equal([...w.query('render')].length, 0);
    a.setEnabled(true);
    assert.equal([...w.query('render')].length, 1);
});
test('components add, update, disable and destroy', () => {
    const w = new World(), e = w.createActant();
    e.addComponent('test', { x: 1 });
    assert.throws(() => e.addComponent('test'));
    e.updateComponent('test', { x: 2 });
    assert.equal(e.getComponent('test').x, 2);
    e.setComponentEnabled('test', false);
    assert.equal([...w.query('test')].length, 0);
    e.setComponentEnabled('test', true);
    e.destroy();
    assert.equal([...w.query('test')].length, 0);
    assert.equal(w.actants.size, 1);
});
test('WebGPU frustum uses zero-to-one depth; rejects behind and far', () => {
    const m = multiply(perspective(Math.PI / 2, 1, 1, 10), lookAt([0, 0, 0], [0, 0, -1]));
    const p = frustumPlanes(m);
    assert.equal(sphereVisible(p, [0, 0, -5], .1), true);
    assert.equal(sphereVisible(p, [0, 0, 2], .1), false);
    assert.equal(sphereVisible(p, [0, 0, -.2], .1), false);
    assert.equal(sphereVisible(p, [0, 0, -15], .1), false);
    assert.equal(sphereVisible(p, [6, 0, -5], .1), false);
    assert.equal(sphereVisible(p, [5.05, 0, -5], .2), true);
});
test('30/60 FPS caps do not affect fixed simulation', () => {
    const run = fps => {
        const c = new Clock({ fps, fixedHz: 60 });
        let fixed = 0, render = 0;
        for (let i = 0; i <= 120; i++)
            c.tick(i * 1000 / 120, () => fixed++, () => render++);
        return { fixed, render };
    };
    assert.deepEqual(run(30), { fixed: 60, render: 31 });
    assert.deepEqual(run(60), { fixed: 60, render: 61 });
});
test('clock clamps catch-up work', () => {
    const c = new Clock({ maxSteps: 3 });
    let steps = 0;
    c.tick(0, () => {
    }, () => {
    });
    c.tick(5000, () => steps++, () => {
    });
    assert.equal(steps, 3);
});
test('render graph orders passes and skips inactive work', () => {
    const seen = [], g = new RenderGraph();
    g.add('final', { after: ['base'], run: () => seen.push('final') }).add('base', { run: () => seen.push('base') }).add('optional', { enabled: () => false, run: () => seen.push('optional') });
    g.execute({});
    assert.deepEqual(seen, ['base', 'final']);
    assert.throws(() => g.add('base', {}));
});
test('render graph rejects cyclic and missing dependencies', () => {
    assert.throws(() => new RenderGraph().add('a', { after: ['b'] }).add('b', { after: ['a'] }).compile(), /cycle/);
    assert.throws(() => new RenderGraph().add('a', { after: ['b'] }).compile(), /Missing/);
});
test('resource accounting releases once, preserves peak and aligns buffer', () => {
    let destroyed = 0;
    const mock = { createBuffer: () => ({ destroy: () => destroyed++ }), queue: { writeBuffer() {
            } } };
    const r = new Resources(mock), b = r.buffer('test', 5, 1);
    assert.equal(r.bytes, 8);
    r.release(b);
    r.release(b);
    assert.equal(r.bytes, 0);
    assert.equal(r.peak, 8);
    assert.equal(destroyed, 1);
});
test('geometry is indexed, interleaved and valid', () => {
    for (const g of [boxGeometry(), sphereGeometry()]) {
        assert.equal(g.vertices.length % 8, 0);
        assert.ok(g.indices.every(i => i < g.vertices.length / 8));
        assert.ok(g.radius > 0);
    }
});
test('raycasts sorted, world position, normal and masks', () => {
    const w = new World(), p = new Physics(w), a = w.createActant('box'), b = w.createActant('sphere');
    a.transform.setPosition(0, 0, -3);
    a.addComponent('collider', { type: 'box', layer: 1 });
    b.transform.setPosition(0, 0, -6);
    b.addComponent('collider', { type: 'sphere', layer: 2 });
    const hits = p.raycastAll([0, 0, 0], [0, 0, -5]);
    assert.deepEqual(hits.map(h => h.actant.name), ['box', 'sphere']);
    close(hits[0].distance, 2.5);
    assert.deepEqual(hits[0].normal, [0, 0, 1]);
    assert.equal(p.raycast([0, 0, 0], [0, 0, -1], { layerMask: 2 }).actant, b);
    assert.equal(p.raycast([0, 0, 0], [0, 0, -1], { maxDistance: 2 }), null);
});
test('raycast ignores triggers by default and respects actant activation', () => {
    const w = new World(), p = new Physics(w), e = w.createActant();
    e.transform.setPosition(0, 0, -2);
    e.addComponent('collider', { type: 'box', trigger: true });
    assert.equal(p.raycast([0, 0, 0], [0, 0, -1]), null);
    assert.ok(p.raycast([0, 0, 0], [0, 0, -1], { includeTriggers: true }));
    e.setEnabled(false);
    assert.equal(p.raycast([0, 0, 0], [0, 0, -1], { includeTriggers: true }), null);
});
test('gravity and ground contact at fixed time step', () => {
    const w = new World(), p = new Physics(w), ground = w.createActant(), ball = w.createActant();
    ground.transform.setPosition(0, -.5, 0).setScale(20, 1, 20);
    ground.addComponent('collider', { type: 'box' });
    ball.transform.setPosition(0, 3, 0);
    ball.addComponent('collider', { type: 'sphere' });
    ball.addComponent('rigidbody', { type: 'dynamic' });
    for (let i = 0; i < 180; i++)
        p.step(1 / 60);
    close(ball.transform.position[1], .5);
    close(ball.getComponent('rigidbody').velocity[1], 0);
});

 test('shared vector and quaternion math retains Number precision and plain-array semantics',()=>{const a=[1.0000000001,2,3],b=[0,0,1];assert.deepEqual(cross3(a,b),[2,-1.0000000001,0]);assert.equal(dot(a,b),3);assert.deepEqual(add3(a,b,2),[1.0000000001,2,5]);assert.deepEqual(sub3(a,b),[1.0000000001,2,2]);assert.deepEqual(multiplyQuat([0,0,0,1],[.1,.2,.3,.4]),[.1,.2,.3,.4]);});
 test('shared static release unregisters the mesh and releases tracked GPU allocations once',()=>{let destroys=0;const r=new Resources({createBuffer:({size})=>({size,destroy(){destroys++;}}),queue:{writeBuffer(){}}}),m={vertex:r.buffer('vertex',12,0),index:r.buffer('index',6,0)},renderer={resources:r,meshes:new Set([m])};r.markOptionalLOD(m.index);releaseStaticMesh(renderer,m);releaseStaticMesh(renderer,m);assert.equal(renderer.meshes.size,0);assert.equal(r.bytes,0);assert.equal(r.optionalLODBytes,0);assert.equal(destroys,2);});

test('indexed finite vectors and aliased cross output preserve numeric contract',()=>{
 assert.equal(finite3([1,2,3]),true);assert.equal(finite3(new Float32Array([1,2,3])),true);
 for(const v of [null,[1,2],[1,,3],[1,NaN,3],[1,2,Infinity],['1',2,3]])assert.equal(finite3(v),false);
 const a=new Float32Array([1,2,3]),b=new Float32Array([4,5,6]);
 assert.equal(cross(a,b,a),a);assert.deepEqual([...a],[-3,6,-3]);
});

test('Unity axes: +Z forward, +X screen right, +Y screen up and WebGPU depth',()=>{
 const view=lookAt([0,0,0],[0,0,1]),vp=multiply(perspective(Math.PI/2,1,1,10),view);
 const project=(x,y,z)=>{const v=[x,y,z,1],p=[0,1,2,3].map(i=>v.reduce((n,a,j)=>n+vp[j*4+i]*a,0));return p.slice(0,3).map(a=>a/p[3]);};
 close(project(1,0,5)[0],.2);close(project(0,1,5)[1],.2);close(project(0,0,1)[2],0);close(project(0,0,10)[2],1);
 const planes=frustumPlanes(vp);assert.ok(sphereVisible(planes,[0,0,5],.1));assert.ok(!sphereVisible(planes,[0,0,-5],.1));
 const w=new World(),parent=w.createActant(),child=w.createActant();parent.addChild(child);parent.transform.setRotation(0,Math.PI/2,0);child.transform.setPosition(0,0,2);const m=child.transform.update();close(m[12],2);close(m[14],0);
});
test('Unity axes: physics rays in native world +Z and gravity in -Y',()=>{
 const w=new World(),p=new Physics(w),e=w.createActant();e.transform.setPosition(0,2,5);e.addComponent('collider',{type:'box',halfExtents:[1,1,1]});
 const hit=p.raycast([0,2,0],[0,0,1],{maxDistance:10});assert.equal(hit.actant,e);close(hit.distance,4);close(hit.normal[2],-1);assert.equal(p.raycast([0,2,0],[0,0,-1],{maxDistance:10}),null);
});

test('compose preserves Euler XYZ, typed output, aliases and short-buffer rejection',()=>{
    const p=[1.25,-2.5,3],r=[.3,-.8,1.1],scale=[2,-3,.5];
    const [x,y,z]=r,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
    const expected=[cz*cy*scale[0],sz*cy*scale[0],-sy*scale[0],0,(cz*sy*sx-sz*cx)*scale[1],(sz*sy*sx+cz*cx)*scale[1],cy*sx*scale[1],0,(cz*sy*cx+sz*sx)*scale[2],(sz*sy*cx-cz*sx)*scale[2],cy*cx*scale[2],0,...p,1];
    for(const Type of [Float32Array,Float64Array]){
        const out=new Type(20);out.fill(77);out.set(p,0);out.set(r,4);out.set(scale,8);
        const expectedTyped=new Type(expected);
        // Compute expected from the rounded inputs, as in the former set(array) route.
        const rounded=compose(out.subarray(0,3),out.subarray(4,7),out.subarray(8,11),new Type(16));
        assert.equal(compose(out.subarray(0,3),out.subarray(4,7),out.subarray(8,11),out),out);
        assert.deepEqual(out.subarray(0,16),rounded);assert.deepEqual([...out.subarray(16)],[77,77,77,77]);
        assert.deepEqual(compose(p,r,scale,new Type(16)),expectedTyped);
    }
    assert.throws(()=>compose(p,r,scale,new Float32Array(15)),RangeError);
});
test('TRS setters retain float rounding, cached version and precise position after origin shift',()=>{
    const w=new World(),t=w.createActant('TRS').transform;
    t.setPosition(.1,.2,.3).setRotation(.4,.5,.6).setScale(2);
    assert.deepEqual(t.position,new Float32Array([.1,.2,.3]));assert.deepEqual(t.rotation,new Float32Array([.4,.5,.6]));assert.deepEqual(t.scale,new Float32Array([2,2,2]));
    t.update();const v=t.version;t.setPosition(.1,.2,.3).setRotation(.4,.5,.6).setScale(2).update();assert.equal(t.version,v);
    w.rebaseOrigin(64,0);t.setPosition(1e9+.125,2,3);assert.equal(t.position[0],1e9+.125);
    const m=t.update().slice();t.setLocalMatrix(m);t.setPosition(1,2,3);assert.equal(t.matrixOverride,null);assert.equal(t.update()[12],1);
});

test('GPU retirement groups releases behind a fence, retains accounting, and destroys only once',async()=>{
    let resolve,fences=0,destroys=0;const errors=[];
    const r=new Resources({queue:{onSubmittedWorkDone(){fences++;return new Promise(done=>resolve=done);}}});
    const a=r.track({destroy(){destroys++;}},64,'instance'),b=r.track({destroy(){destroys++;}},32,'LOD');r.markOptionalLOD(b);
    r.deferReleases(()=>{r.release(a);r.release(b);r.release(a);},e=>errors.push(e));
    assert.equal(fences,1);assert.equal(destroys,0);assert.equal(r.bytes,96);assert.equal(r.retiringBytes,96);assert.equal(r.optionalLODBytes,32);
    r.release(a);assert.equal(destroys,0);resolve();await r.waitForRetirements();assert.equal(destroys,2);assert.equal(r.retiringBytes,0);assert.equal(r.optionalLODBytes,0);assert.equal(r.bytes,0);assert.equal(r.peak,96);assert.deepEqual(errors,[]);r.dispose();assert.equal(destroys,2);
});
test('failed GPU retirement reports the error and retains resources until terminal disposal',async()=>{
    let reject,destroys=0;const errors=[],r=new Resources({queue:{onSubmittedWorkDone(){return new Promise((_,fail)=>reject=fail);}}});
    const a=r.track({destroy(){destroys++;}},16,'instance');r.deferReleases(()=>r.release(a),e=>errors.push(e));
    const failure=Error('device lost');const waiting=assert.rejects(r.waitForRetirements(),/device lost/);reject(failure);await waiting;
    assert.deepEqual(errors,[failure]);assert.equal(r.bytes,16);assert.equal(r.retiringBytes,16);assert.equal(destroys,0);r.dispose();assert.equal(destroys,1);assert.equal(r.bytes,0);assert.equal(r.retiringBytes,0);
});

// The fast threshold test must not change collision decisions near the tolerance.
test('vector length threshold preserves exact comparison including ambiguous and non-finite inputs',()=>{
    const values=[0,-0,1e-9,5e-9,6e-9,1e-8,1.0000000000000002e-8,-1.1e-8,Number.MIN_VALUE,1e308,Infinity,NaN];
    for(const x of values)for(const y of values)for(const z of values){
        const v=[x,y,z];
        for(const limit of [1e-8,Number.MIN_VALUE,3*Number.MIN_VALUE,1e308,0,Infinity,NaN])assert.equal(lengthExceeds(v,limit),vectorLength(v)>limit);
        const f32=new Float32Array(v);assert.equal(lengthExceeds(f32,1e-8),vectorLength(f32)>1e-8);
    }
    assert.equal(lengthExceeds([1,1],1.3),true);
});

test('packed snapshot matrix updates reuse owned storage without retaining the source',()=>{
    const w=new World(),a=w.createActant(),t=a.transform,values=new Float32Array(34);
    values.set(t.update(),1);values[13]=2;values[2]=-0;
    t.setLocalMatrix(values,1);const owned=t.matrixOverride;
    assert.notEqual(owned.buffer,values.buffer);assert.equal(owned[12],2);assert.ok(Object.is(owned[1],-0));
    values[13]=3;t.setLocalMatrix(values,1);assert.equal(t.matrixOverride,owned);assert.equal(t.update()[12],3);
    values[13]=4;assert.equal(owned[12],3);
    const before=owned.slice();values[3]=NaN;assert.throws(()=>t.setLocalMatrix(values,1),/Invalid transform matrix/);assert.deepEqual(owned,before);
    assert.throws(()=>t.setLocalMatrix(values,20),/Invalid transform matrix/);
    t.setLocalMatrix(before);assert.notEqual(t.matrixOverride,owned);
});
