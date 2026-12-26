import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { compose,lookAt,perspective,multiply } from '../src/core/math.js';
import { EditorGizmos as Gizmos, meshRayDistance, projectPoint, projectSegment } from '../editor/public/editor-gizmos.js';
import {parentLocalDelta} from '../src/core/math.js';
import { geometryBounds,boxGeometry,sphereGeometry } from '../src/renderer/geometry.js';
import { Resources } from '../src/gpu/resources.js';
const near=(a,b,epsilon=1e-4)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);
const midpoint=h=>h.points?h.points[0].map((_,i)=>h.points.reduce((sum,p)=>sum+p[i],0)/h.points.length):h.a.map((v,i)=>(v+h.b[i])*.5);
function fixture({eye=[-5,4,-6],target=[0,1,5]}={}){
    const world=new World(),root=world.createActant('Scene'),actant=world.createActant('Box');root.addChild(actant);actant.transform.setPosition(0,1,5);actant.addComponent('render',{mesh:{solidBox:true,radius:Math.sqrt(3)/2},material:{}});
    const view=lookAt(eye,target),proj=perspective(Math.PI/3,800/600,.1,100),vp=multiply(proj,view),cameraF=new Float32Array(20);cameraF.set(eye,16);
    const renderer={canvas:{clientWidth:800,clientHeight:600},view,proj,vp,cameraF};
    const g=new Gizmos(renderer);g.root=root;g.setSelection(actant);g.build();return {world,root,actant,renderer,g};
}
test('gizmos project Unity +Z and clip segments at the near plane',()=>{
    const v=lookAt([0,0,0],[0,0,1]),p=perspective(Math.PI/2,1,.1,100),vp=multiply(p,v);
    const center=projectPoint(vp,[0,0,5],400,400),right=projectPoint(vp,[1,0,5],400,400),up=projectPoint(vp,[0,1,5],400,400);
    near(center[0],200);near(center[1],200);assert.ok(right[0]>200&&up[1]<200);assert.equal(projectPoint(vp,[0,0,-1],400,400),null);
    const line=projectSegment(vp,[0,0,-1],[1,0,5],400,400);assert.ok(line&&line.flat().every(Number.isFinite));assert.ok(line[0][2]>=-1e-6&&line[1][2]<=1);assert.equal(projectSegment(vp,[0,0,-5],[1,0,-1],400,400),null);
});
test('parent affine inverse respects translation gizmos beneath rotated, nonuniformly scaled parents',()=>{
    const m=compose([5,2,7],[.2,Math.PI/2,.3],[2,3,4]),delta=parentLocalDelta(m,[1,2,3]);
    for(let i=0;i<3;i++)near(m[i]*delta[0]+m[4+i]*delta[1]+m[8+i]*delta[2],[1,2,3][i]);
    assert.equal(parentLocalDelta(compose([0,0,0],[0,0,0],[0,1,1]),[1,0,0]),null);
    const {root,actant,g,renderer}=fixture();root.transform.setScale(2,1,3).setRotation(0,Math.PI/3,0);actant.transform.setPosition(-2,1,1);
    const m0=actant.transform.update().slice(),center=Array.from(m0.subarray(12,15));renderer.view=lookAt([-5,4,-6],center);renderer.vp=multiply(renderer.proj,renderer.view);g.build();
    const h=g.handles.find(h=>h.axisIndex===0);assert.ok(h);const [x,y]=midpoint(h);assert.equal(g.hit(x,y).axisIndex,0);assert.ok(g.begin(x,y));
    assert.ok(g.move(x+h.dx*.7,y+h.dy*.7));const moved=actant.transform.update();assert.ok(moved[12]>m0[12]+.1);near(moved[13],m0[13]);near(moved[14],m0[14]);assert.ok(g.cancel());assert.deepEqual(actant.transform.update(),m0);
});
test('plane drag, local uniform scale and rotation operate on actual Transform',()=>{
    const {g,actant}=fixture();const plane=g.handles.find(h=>h.normal);assert.ok(plane);const [x,y]=midpoint(plane);assert.equal(g.hit(x,y).axisIndex,plane.axisIndex);assert.ok(g.begin(x,y));
    const before=Array.from(actant.transform.position);assert.ok(g.move(x+25,y+15));assert.notDeepEqual(Array.from(actant.transform.position),before);g.cancel();assert.deepEqual(Array.from(actant.transform.position),before);
    g.setMode('scale');g.build();const u=g.handles.find(h=>h.uniform);assert.ok(u);const [ux,uy]=midpoint(u);assert.ok(g.begin(ux,uy));assert.ok(g.move(ux+50,uy,true));assert.deepEqual(Array.from(actant.transform.scale),[1.5,1.5,1.5]);assert.ok(g.end());
    g.setMode('rotate');g.build();let handle,xy;
    for(const h of g.handles){const p=midpoint(h);if(g.hit(...p)===h&&Math.hypot(h.b[0]-h.a[0],h.b[1]-h.a[1])>3){handle=h;xy=p;break;}}
    assert.ok(handle);assert.ok(g.begin(...xy));assert.ok(g.move(xy[0]+(handle.b[0]-handle.a[0])*4,xy[1]+(handle.b[1]-handle.a[1])*4));assert.ok(Math.abs(actant.transform.rotation[handle.axisIndex])>1e-4);g.cancel();assert.deepEqual(Array.from(actant.transform.rotation),[0,0,0]);
});
test('grid is depth-tagged, icons and selection overlay are finite, disabled and matrix entities cannot be dragged',()=>{
    const {g,root,actant}=fixture();const light=root.world.createActant('Light');root.addChild(light);light.transform.setPosition(1,2,4);light.addComponent('light',{type:'spot',range:5});
    const camera=root.world.createActant('Camera');root.addChild(camera);camera.transform.setPosition(-1,1,5);camera.addComponent('camera',{fov:60});g.build();
    assert.ok(g.targets.some(t=>t.actant===light));assert.ok(g.targets.some(t=>t.actant===camera));assert.ok(g.count>0);assert.equal(g.count%3,0);assert.ok(g.data.subarray(0,g.count*8).every(Number.isFinite));
    const flags=Array.from({length:g.count},(_,i)=>g.data[i*8+3]);assert.ok(flags.includes(1)&&flags.includes(0));
    g.enabled=false;g.build();assert.equal(g.count,0);assert.equal(g.hit(400,300),null);assert.equal(g.pick(400,300),null);
    g.enabled=true;actant.transform.setLocalMatrix(compose([0,1,5],[0,0,0],[1,1,1]));g.build();assert.equal(g.handles.length,0);
});
test('mesh picking uses local box and sphere bounds under nonuniform scale',()=>{
    const m=compose([0,0,5],[0,0,0],[8,1,1]);near(meshRayDistance(m,{solidBox:true},[0,0,0],[0,0,1]),4.5);
    assert.equal(meshRayDistance(m,{solidBox:true},[0,2,0],[0,0,1]),Infinity);near(meshRayDistance(m,{radius:.5},[0,0,0],[0,0,1]),4.5);
    const {g,actant,renderer}=fixture({eye:[0,1,0],target:[0,1,5]});g.setSelection(null);g.build();assert.equal(g.pick(400,300),actant);assert.equal(g.pick(799,0),null);
});
test('optional GPU overlay uses one tracked vertex buffer, one pass, no work when disabled and releases it',async()=>{
    const {renderer,root,actant}=fixture();let uploads=0,draws=0,passes=0,destroyed=0,groups=0;
    const device={createShaderModule:desc=>desc,createRenderPipelineAsync:async()=>({getBindGroupLayout:()=>({})}),createBindGroup:()=>{groups++;return {};},createBuffer:()=>({destroy(){destroyed++;}}),queue:{writeBuffer(){uploads++;}}};
    renderer.device=device;renderer.resources=new Resources(device);renderer.format='bgra8unorm';renderer.depthView={};
    const encoder={beginRenderPass(desc){assert.equal(desc.colorAttachments[0].loadOp,'load');passes++;return{setPipeline(){},setBindGroup(){},setVertexBuffer(){},draw(n){assert.ok(n>0&&n%3===0);draws++;},end(){}};}};
    const prior=globalThis.GPUBufferUsage;globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2};
    try{
        assert.equal(renderer.resources.bytes,0);const g=await Gizmos.create(renderer);g.root=root;g.setSelection(actant);assert.equal(renderer.resources.bytes,0);
        g.encode(encoder,{});assert.equal(passes,1);assert.equal(draws,1);assert.equal(uploads,1);assert.equal(groups,1);assert.equal(g.stats.draws,1);assert.ok(renderer.resources.bytes>0);
        const size=renderer.resources.bytes;g.encode(encoder,{});assert.equal(renderer.resources.bytes,size);assert.equal(groups,1);
        renderer.depthView={};g.encode(encoder,{});assert.equal(groups,2);g.enabled=false;g.encode(encoder,{});assert.equal(passes,3);assert.equal(uploads,3);assert.equal(g.stats.draws,0);
        g.dispose();assert.equal(renderer.resources.bytes,0);assert.equal(renderer.gizmos,null);assert.equal(destroyed,1);
    }finally{if(prior===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=prior;}
});

test('cursor overlay is pickable and reuses translation handles when scene icons are on',()=>{
    const {g,root}=fixture();g.grid=false;g.icons=false;g.setSelection(null);g.build();assert.equal(g.count,0);
    const cursor=root.world.createActant('Cursor');root.addChild(cursor);cursor.transform.setPosition(0,1,5);g.cursor=cursor;g.icons=true;g.build();assert.equal(g.count,156);const p=g.targets.find(t=>t.actant===cursor).p;assert.equal(g.pick(p[0],p[1]),cursor);
    g.setSelection(cursor);g.build();const handle=g.handles.find(h=>h.axisIndex===0);const [x,y]=midpoint(handle);assert.ok(g.begin(x,y));assert.ok(g.move(x+handle.dx*.5,y+handle.dy*.5));assert.ok(cursor.transform.position[0]>.1);g.end();g.cursor=null;g.setSelection(null);g.build();assert.equal(g.count,0);
});


test('grid always uses one metre world cells, including distant cameras and floating origin',()=>{
    for(const eye of [[-5,4,-6],[100,150,-100],[0,1,0]]){
        const {g,renderer}=fixture({eye,target:[0,0,5]});renderer.world={origin:[1000,0,-2000]};
        const lines=[];g.worldLine=(a,b,c,w,d)=>lines.push({a,b,d});g.drawGrid(eye);
        assert.equal(lines.length,98);for(let i=2;i<lines.length;i+=2){near(lines[i].a[0]-lines[i-2].a[0],1);near(lines[i+1].a[2]-lines[i-1].a[2],1);}
        assert.ok(lines.every(({a,b,d})=>d&&[a,b].every(p=>Number.isInteger(p[0]+1000)&&Number.isInteger(p[2]-2000))));
    }
});
test('selection uses twelve world AABB edges for rotated meshes, groups and non-rendering actants',()=>{
    const {g,root,actant}=fixture();const mesh=actant.getComponent('render').mesh;
    mesh.bounds=geometryBounds(boxGeometry());assert.deepEqual(mesh.bounds,{low:[-.5,-.5,-.5],high:[.5,.5,.5]});
    const sphere=geometryBounds(sphereGeometry());for(let i=0;i<3;i++){near(sphere.low[i],-.5);near(sphere.high[i],.5);}
    actant.transform.setScale(2,1,4).setRotation(0,Math.PI/4,0);
    let lines=[];g.worldLine=(a,b)=>lines.push([a,b]);g.drawSelection(actant);
    assert.equal(lines.length,12);assert.ok(lines.every(([a,b])=>a.filter((v,i)=>v!==b[i]).length===1));
    const extent=3/Math.sqrt(2);near(Math.min(...lines.flat().map(p=>p[0])),-extent);near(Math.max(...lines.flat().map(p=>p[2])),5+extent);
    const light=root.world.createActant('Light');root.addChild(light);light.transform.setPosition(8,3,5);light.addComponent('light',{type:'point',range:50});
    lines=[];g.drawSelection(light);assert.equal(lines.length,12);near(Math.max(...lines.flat().map(p=>p[0])),8.25);
    const child=root.world.createActant('Sphere');root.addChild(child);child.transform.setPosition(8,0,5);child.addComponent('render',{mesh:{bounds:sphere},material:{}});
    lines=[];g.drawSelection(root);assert.equal(lines.length,12);near(Math.max(...lines.flat().map(p=>p[0])),8.5);
    g.setSelection(light);g.count=0;assert.equal(g.drawIcon(light,[100,100,.5]),true);assert.equal(g.count,0);
});
test('hidden cursor removes icon, picking and selected handles without moving the cursor',()=>{
    const {g,root}=fixture();g.grid=false;g.icons=true;const cursor=root.world.createActant('Cursor');root.addChild(cursor);cursor.transform.setPosition(2,1,5);g.cursor=cursor;g.setSelection(cursor);g.build();assert.ok(g.count>0&&g.handles.length>0);
    g.cursorVisible=false;g.build();assert.equal(g.count,0);assert.equal(g.targets.length,0);assert.equal(g.handles.length,0);assert.deepEqual(Array.from(cursor.transform.position),[2,1,5]);
    g.cursorVisible=true;g.build();assert.ok(g.targets.some(t=>t.actant===cursor));assert.ok(g.handles.length>0);
    const target=g.targets.find(t=>t.actant===cursor);g.icons=false;assert.notEqual(g.pick(...target.p),cursor);assert.equal(g.hit(...target.p),null);g.build();assert.equal(g.count,0);assert.equal(g.targets.length,0);assert.equal(g.handles.length,0);assert.equal(g.cursorVisible,true);
    g.icons=true;g.build();assert.ok(g.targets.some(t=>t.actant===cursor));assert.ok(g.handles.length>0);
    g.cursorVisible=false;g.icons=false;g.build();g.icons=true;g.build();assert.equal(g.count,0);assert.equal(g.handles.length,0);
});
test('multi-selection reuses world bounds and exposes shared handles',()=>{
    const {g,root,actant}=fixture();g.grid=false;g.icons=false;
    const other=root.world.createActant('Other');root.addChild(other);other.transform.setPosition(8,3,5);
    const group=[actant,other];g.setSelection(other,group);g.build();
    assert.ok(g.handles.length>0);assert.ok(g.count>0);
    const bounds=g.selectionBounds(group);near(bounds.high[0],8.25);near(bounds.high[1],3.25);
    const lines=[];g.worldLine=(a,b)=>lines.push([a,b]);g.drawSelection(other);assert.equal(lines.length,12);
    other.setEnabled(false);lines.length=0;g.drawSelection(other);assert.equal(lines.length,12);
    g.setSelection(actant);assert.equal(g.selectionGroup,null);
});

function groupFixture(){
    const f=fixture(),{g,root,actant}=f;actant.transform.setPosition(-1,1,5);
    const other=root.world.createActant('Other');root.addChild(other);other.transform.setPosition(1,1,5);other.addComponent('render',{mesh:actant.getComponent('render').mesh,material:{}});
    g.setSelection(other,[actant,other]);g.grid=g.icons=false;g.build();return {...f,other};
}
function beginHandle(g,predicate){
    for(const h of g.handles.filter(predicate)){const p=midpoint(h);if(g.hit(...p)===h&&g.begin(...p))return {h,p};}
    assert.fail('No draggable handle');
}
test('group translation is a world delta across different parents and cancel restores all',()=>{
    const {g,root,actant,other}=groupFixture(),parent=root.world.createActant('Parent');root.addChild(parent);parent.transform.setRotation(0,.7,0).setScale(2,1,3);parent.addChild(other);other.transform.setPosition(0,1,2);
    const a=actant.transform.update().slice(),b=other.transform.update().slice();g.build();const {h,p}=beginHandle(g,h=>h.axisIndex===0);
    assert.ok(g.move(p[0]+h.dx*.6,p[1]+h.dy*.6));const moved=actant.transform.update()[12]-a[12];assert.ok(Math.abs(moved)>.1);near(other.transform.update()[12]-b[12],moved);near(other.transform.update()[14],b[14]);
    assert.ok(g.cancel());assert.deepEqual(actant.transform.update(),a);assert.deepEqual(other.transform.update(),b);
});
test('group uniform and axis scale use shared pivot, preserve local TRS and can cancel',()=>{
    const {g,actant,other}=groupFixture();g.setMode('scale');g.build();let {p}=beginHandle(g,h=>h.uniform);assert.ok(g.move(p[0]+50,p[1],true));
    near(actant.transform.position[0],-1.5);near(other.transform.position[0],1.5);assert.deepEqual([...actant.transform.scale],[1.5,1.5,1.5]);assert.deepEqual([...other.transform.scale],[1.5,1.5,1.5]);g.cancel();
    g.setPivot('active');g.build();({p}=beginHandle(g,h=>h.uniform));assert.ok(g.move(p[0]+50,p[1],true));near(other.transform.position[0],1);near(actant.transform.position[0],-2);g.cancel();
    g.setPivot('center');g.build();const {h,p:xy}=beginHandle(g,h=>h.axisIndex===0);assert.ok(g.move(xy[0]+h.dx*.5,xy[1]+h.dy*.5,true));assert.ok(actant.transform.scale[0]>1);near(actant.transform.scale[1],1);near(other.transform.scale[0],actant.transform.scale[0]);near(other.transform.position[0],-actant.transform.position[0]);g.cancel();
});
test('group rotation moves positions about shared pivot and rotates local orientations',()=>{
    const {g,actant,other}=groupFixture();g.setMode('rotate');g.build();const {h,p}=beginHandle(g,h=>h.axisIndex===1);assert.ok(g.move(p[0]+(h.b[0]-h.a[0])*4,p[1]+(h.b[1]-h.a[1])*4));
    const a=actant.transform.position,b=other.transform.position,m=actant.transform.update();assert.ok(Math.abs(a[2]-5)>.01);near(a[0]+b[0],0);near(a[2]+b[2],10);near(Math.hypot(a[0],a[2]-5),1);near(m[0],-a[0]);near(m[2],5-a[2]);near(actant.transform.rotation[1],other.transform.rotation[1]);g.cancel();
    assert.deepEqual([...actant.transform.position],[-1,1,5]);assert.deepEqual([...other.transform.rotation],[0,0,0]);
});
test('local group basis follows the primary orientation and matrix selections are not silently converted',()=>{
    const {g,other,actant}=groupFixture();other.transform.setRotation(0,Math.PI/2,0);g.setSpace('local');g.build();const h=g.handles.find(h=>h.axisIndex===0);near(h.axis[0],0);near(h.axis[2],-1);actant.transform.setLocalMatrix(compose([-1,1,5],[0,0,0],[1,1,1]));g.build();assert.equal(g.handles.length,0);
});

test('world-axis group scale respects differently oriented local axes without introducing shear',()=>{
    const {g,actant,other}=groupFixture();other.transform.setRotation(0,Math.PI/2,0);g.setMode('scale');g.build();const {h,p}=beginHandle(g,h=>h.axisIndex===0);assert.ok(g.move(p[0]+h.dx*.5,p[1]+h.dy*.5,true));
    const k=actant.transform.scale[0];assert.ok(k>1);near(other.transform.scale[0],1);near(other.transform.scale[2],k);near(other.transform.position[0],-actant.transform.position[0]);assert.equal(other.transform.matrixOverride,undefined);g.cancel();
});

test('configurable snap increments also apply to multi-selection',()=>{
    const {g,actant,other}=groupFixture();g.snapScale=.25;g.setMode('scale');g.build();const {p}=beginHandle(g,h=>h.uniform);assert.ok(g.move(p[0]+38,p[1],true));near(actant.transform.scale[0],1.5);near(other.transform.scale[0],1.5);g.cancel();
    g.snapPosition=.25;g.setMode('translate');g.build();const {h,p:xy}=beginHandle(g,h=>h.axisIndex===0);assert.ok(g.move(xy[0]+h.dx*.5,xy[1]+h.dy*.5,true));const delta=actant.transform.position[0]+1;assert.ok(Math.abs(delta)>.001);near(delta/.25,Math.round(delta/.25));near(other.transform.position[0]-1,delta);g.cancel();
});


test('viewport filtering excludes hidden mesh and icons; picking lock leaves visible icons',()=>{
    const {g,root,actant,renderer,world}=fixture({eye:[0,1,0],target:[0,1,5]});
    const far=world.createActant('Behind');root.addChild(far);far.transform.setPosition(0,1,8);far.addComponent('render',{mesh:{solidBox:true,radius:1},material:{}});
    const light=world.createActant('Light');actant.addChild(light);light.addComponent('light',{type:'point'});
    g.setSelection(null);g.build();assert.ok(g.targets.some(t=>t.actant===light));
    renderer.renderFilter=e=>e!==actant&&e!==light;g.build();assert.ok(!g.targets.some(t=>t.actant===light));assert.equal(g.pick(400,300),far);
    renderer.renderFilter=null;g.pickFilter=e=>e!==actant&&e!==light;g.build();assert.ok(g.targets.some(t=>t.actant===light));assert.equal(g.pick(400,300),far);
    g.pickFilter=null;assert.equal(g.pick(400,300),light);assert.equal(actant.active,true);assert.equal(light.active,true);
});

import {gestureTarget} from '../editor/public/authoring.js';
test('detached group manipulation leaves presentation mirrors unchanged until Worker accepts',()=>{
 const {g,actant,other}=groupFixture();const detached=[actant,other].map(a=>gestureTarget(Object.fromEntries(['position','rotation','scale'].map(k=>[k,Array.from(a.transform[k])])),a));
 const before=[actant,other].map(a=>a.transform.update().slice());g.setSelection(other,[actant,other],detached[1],detached);g.build();const {h,p}=beginHandle(g,h=>h.axisIndex===0);assert.ok(g.move(p[0]+h.dx*.5,p[1]+h.dy*.5));assert.ok(Math.abs(detached[0].transform.position[0]+1)>.1);near(detached[0].transform.position[0]+1,detached[1].transform.position[0]-1);assert.deepEqual(actant.transform.update(),before[0]);assert.deepEqual(other.transform.update(),before[1]);g.cancel();near(detached[0].transform.position[0],-1);
});


test('selection bounds frame an offset Gaussian asset using its cached local bounds',()=>{
 const {g,root,renderer}=fixture(),splat=root.world.createActant('Capture');root.addChild(splat);splat.transform.setPosition(3,0,5).setScale(2,1,1);splat.addComponent('gaussianSplat',{asset:'capture'});
 renderer.splats={assets:new Map([['capture',{bounds:{low:[10,-2,1],high:[14,2,5]}}]])};
 assert.deepEqual(g.selectionBounds([splat]),{low:[23,-2,6],high:[31,2,10]});
 splat.getComponent('gaussianSplat').sourceAxes='3dgs';
 assert.deepEqual(g.selectionBounds([splat]),{low:[-25,-2,6],high:[-17,2,10]});
 assert.deepEqual(g.selectionBounds([splat],{framing:true}),{low:[-25,-2,6],high:[-17,2,10]});
});
