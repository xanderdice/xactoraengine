import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {Physics} from '../src/physics/physics.js';
import {rotateOffset} from '../src/physics/angular.js';
import {compose} from '../src/core/math.js';
import {auditAnchorJoints} from '../editor/public/audits/anchor-joint-audit.js';
const make=()=>{const w=new World(),p=new Physics(w);p.gravity=[0,0,0];return {w,p};};
function body(w,pos,mass=1,opts={}){const e=w.createActant();e.transform.setPosition(...pos);e.addComponent('collider',{type:'sphere',radius:.5});e.addComponent('rigidbody',{type:'dynamic',mass,angular:true,angularDamping:0,...opts});return e;}
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test('local point anchor and implicit spring audit',()=>assert.ok(auditAnchorJoints().maxAnchorError<.008));
test('anchor rotation matches engine transform convention, without scale',()=>{const r=[.3,-.8,1.4],v=[1,2,3],m=compose([0,0,0],r,[1,1,1]);rotateOffset(r,v).forEach((x,i)=>near(x,m[i]*v[0]+m[4+i]*v[1]+m[8+i]*v[2]));});
test('off-centre impulse gives both linear and angular momentum',()=>{const {w,p}=make(),a=body(w,[0,0,0],2);p.applyImpulseAtPoint(a,[0,2,0],[.5,0,0]);const rb=a.getComponent('rigidbody');assert.deepEqual(rb.velocity,[0,1,0]);near(rb.angularVelocity[2],5);assert.throws(()=>p.applyImpulseAtPoint(a,[0,2,0],[NaN,0,0]),/Invalid/);assert.deepEqual(rb.velocity,[0,1,0]);});
test('ball joint joins two dynamic spheres at local offsets',()=>{const {w,p}=make(),a=body(w,[0,0,0],2),b=body(w,[1.5,0,0],1);a.addComponent('joint',{type:'ball',connected:b,anchor:[.75,0,0],connectedAnchor:[-.75,0,0]});p.applyImpulseAtPoint(a,[0,1,0],[0,0,0]);for(let i=0;i<120;i++)p.step(1/60);assert.equal(p.stats.ballJoints,1);assert.ok(p.stats.jointMaxError<.003);near(2*a.getComponent('rigidbody').velocity[1]+b.getComponent('rigidbody').velocity[1],1);});
test('static anchor rotation applies local offset',()=>{const {w,p}=make(),a=body(w,[0,2,0]),b=w.createActant();b.transform.setRotation(0,0,Math.PI/2).setScale(3);a.addComponent('joint',{type:'ball',connected:b,connectedAnchor:[2,0,0]});p.step(1/60);assert.ok(p.stats.jointMaxError<.0001);near(a.transform.position[1],2);});
test('unsupported noncentral dynamic anchor and invalid springs are skipped',()=>{const {w,p}=make(),a=body(w,[0,0,0],1,{angular:false}),b=w.createActant();a.addComponent('joint',{type:'ball',connected:b,anchor:[1,0,0]});p.step(1/60);assert.equal(p.stats.jointsSkipped,1);a.updateComponent('joint',{type:'spring',anchor:[0,0,0],length:2,stiffness:-1});p.step(1/60);assert.equal(p.stats.jointsSkipped,1);});
test('point constraint translation cannot tunnel through static wall',()=>{const {w,p}=make(),a=body(w,[0,0,0]),b=w.createActant();b.transform.setPosition(4,0,0);const wall=w.createActant();wall.transform.setPosition(1.5,0,0);wall.addComponent('collider',{type:'box',halfExtents:[.1,2,2]});a.addComponent('joint',{type:'ball',connected:b});for(let i=0;i<30;i++)p.step(1/60);assert.ok(a.transform.position[0]<.901);assert.ok(p.stats.jointMaxError>2);});
test('stiff spring remains bounded and dissipates without hard projection',()=>{const {w,p}=make(),a=body(w,[2,0,0]),b=w.createActant();a.addComponent('joint',{type:'spring',connected:b,length:1,stiffness:1e5,damping:100});p.step(1/60);assert.equal(a.transform.position[0],2);assert.equal(p.stats.jointIterations,0);for(let i=0;i<120;i++)p.step(1/60);assert.ok(p.stats.springMaxDeviation<.001);});
