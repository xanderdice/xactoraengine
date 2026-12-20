import test from 'node:test';
import assert from 'node:assert/strict';
import {splatInteriorPose,flipSplatZ} from '../editor/public/authoring.js';
import {compose,multiply} from '../src/core/math.js';
import {flyAxes} from '../src/core/camera.js';
const bounds={low:[-10,-6,-7],high:[6,3,4]};
test('Interior view looks inward after correcting an inverted room',()=>{
 const r=flipSplatZ([0,0,0]);assert.deepEqual(r,[0,0,Math.PI]);assert.deepEqual(flipSplatZ(r),[0,0,0]);
 const pose=splatInteriorPose(bounds,compose([0,0,0],r,[1,1,1]));
 assert.ok(Math.hypot(...pose.position.map((v,i)=>v-[-2,1.5,-1.5][i]))<1e-5);
 assert.ok(Math.abs(pose.rotation[1]-Math.PI/2)<1e-5);
});
test('Interior view follows a transformed parent and a longer Z axis',()=>{
 const m=multiply(compose([8,2,3],[0,Math.PI/2,0],[1,1,1]),compose([0,0,0],[0,0,0],[1,1,2]));
 const pose=splatInteriorPose(bounds,m),[pitch,yaw]=pose.rotation;
 assert.ok(Math.abs(pose.position[0]-10.5)<1e-5);assert.ok(flyAxes(yaw,pitch).forward[0]<-.99);
 assert.throws(()=>splatInteriorPose(null,m));assert.throws(()=>splatInteriorPose(bounds,new Float32Array(16)));
});

import {splatModelMatrix,gaussianSplatSettings} from '../src/renderer/gaussian-splat-settings.js';
import {componentDefaults,patchComponents} from '../editor/public/inspector.js';
import {validateSceneComponent} from '../src/core/scene.js';
test('New Gaussian assignments use 3DGS axes, old scenes and explicit native choices retain their basis',()=>{
 const asset='asset-00000000-0000-4000-8000-000000000052',old={enabled:true,asset};
 assert.equal(componentDefaults('gaussianSplat').sourceAxes,'3dgs');
 assert.equal(gaussianSplatSettings(validateSceneComponent('gaussianSplat',old)).sourceAxes,'native');
 const doc={entities:{a:{components:{gaussianSplat:{enabled:true,asset:''}}},b:{components:{gaussianSplat:{enabled:true,asset:'',sourceAxes:'native'}}}}};
 patchComponents(doc,['a','b'],'gaussianSplat','asset',asset);
 assert.equal(doc.entities.a.components.gaussianSplat.sourceAxes,'3dgs');
 assert.equal(doc.entities.b.components.gaussianSplat.sourceAxes,'native');
 assert.throws(()=>validateSceneComponent('gaussianSplat',{...old,sourceAxes:'invalid'}));
});
test('Splat basis matches manual local Z half-turn with parent, nonuniform scale and translation',()=>{
 const parent=compose([9,2,3],[.25,.4,.1],[2,1,3]);
 const model=z=>multiply(parent,compose([2,3,4],[0,0,z],[3,4,5]));
 const world=model(0),saved=world.slice(),out=new Float32Array(16),legacy=model(Math.PI);
 const m=splatModelMatrix(world,'3dgs',out);assert.equal(m,out);
 assert.deepEqual(world,saved);assert.equal(splatModelMatrix(world),world);
 assert.ok(m.every((v,i)=>Math.abs(v-legacy[i])<1e-5));
 assert.deepEqual(splatInteriorPose(bounds,m),splatInteriorPose(bounds,legacy));
});
