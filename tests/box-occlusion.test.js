import test from 'node:test';import assert from 'node:assert/strict';
import {identity,perspective,frustumPlanes} from '../src/core/math.js';
import {boxGeometry,isSolidBoxGeometry} from '../src/renderer/geometry.js';
import {boxOcclusionCone,sphereOccludedByBoxCones} from '../src/renderer/box-occlusion.js';
const main=frustumPlanes(perspective(Math.PI/3,1,.1,100));
const mat=(x,y,z,sx=1,sy=1,sz=1)=>{const m=identity();m[12]=x;m[13]=y;m[14]=z;m[0]=sx;m[5]=sy;m[10]=sz;return m;};
test('only untouched built-in box is recognized as solid',()=>{const g=boxGeometry();assert.ok(isSolidBoxGeometry(g));assert.equal(isSolidBoxGeometry({...g}),false);g.indices[0]=2;assert.equal(isSolidBoxGeometry(g),false);});
test('box cone rejects only fully hidden spheres, never crossing face/edge, camera inside or clipped wall',()=>{const wall=mat(0,0,-10,6,6,1),cone=boxOcclusionCone(wall,[0,0,0],main,1500);assert.ok(cone);const hidden=(x,y,z,r)=>sphereOccludedByBoxCones([cone],mat(x,y,z),r);assert.equal(hidden(0,0,-20,1),true);assert.equal(hidden(7,0,-20,1),false);assert.equal(hidden(0,0,-9,1),false);assert.equal(hidden(0,0,-10,2),false);assert.equal(hidden(0,0,-20,NaN),false);assert.equal(boxOcclusionCone(wall,[0,0,-10],main,1500),null);assert.equal(boxOcclusionCone(mat(0,0,-.05,6,6,.02),[0,0,0],main,1500),null);wall[1]=.01;assert.equal(boxOcclusionCone(wall,[0,0,0],main,1500),null);});
