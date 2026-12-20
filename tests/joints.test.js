import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {Physics} from '../src/physics/physics.js';
import {auditJoints} from '../editor/public/audits/joint-audit.js';
const make=()=>{const w=new World(),p=new Physics(w);p.gravity=[0,0,0];return {w,p};};
function body(w,x,mass=1,opts={}){const e=w.createActant();e.transform.setPosition(x,0,0);e.addComponent('collider',{type:'sphere',radius:.5});e.addComponent('rigidbody',{type:'dynamic',mass,...opts});return e;}
test('pendulum, rope, angular impulse and anchor lifecycle audit',()=>assert.ok(auditJoints().maxDistanceError<.002));
test('distance joint distributes correction by inverse mass',()=>{const {w,p}=make(),a=body(w,0,1),b=body(w,3,3);a.addComponent('joint',{connected:b,length:2});for(let i=0;i<6;i++)p.step(1/60);assert.ok(Math.abs(a.transform.position[0]-.75)<.002);assert.ok(Math.abs(b.transform.position[0]-2.75)<.002);});
test('rope does not push slack bodies apart',()=>{const {w,p}=make(),a=body(w,0),b=body(w,2);a.addComponent('joint',{type:'rope',connected:b,length:3});p.step(1/60);assert.equal(a.transform.position[0],0);assert.equal(b.transform.position[0],2);});
test('disabled and cross-world anchors are skipped',()=>{const {w,p}=make(),a=body(w,0),b=w.createActant();b.setEnabled(false);a.addComponent('joint',{connected:b,length:1});p.step(1/60);assert.equal(p.stats.jointsSkipped,1);a.updateComponent('joint',{connected:new World().createActant()});p.step(1/60);assert.equal(p.stats.jointsSkipped,1);});
test('joint correction cannot pull a sphere through a static wall',()=>{const {w,p}=make(),a=body(w,0),b=w.createActant();b.transform.setPosition(4,0,0);const wall=w.createActant();wall.transform.setPosition(1.5,0,0);wall.addComponent('collider',{type:'box',halfExtents:[.1,2,2]});a.addComponent('joint',{connected:b,length:1});for(let i=0;i<30;i++)p.step(1/60);assert.ok(a.transform.position[0]<.901);assert.ok(p.stats.jointMaxError>1);});
test('sphere torque integrates and is consumed once',()=>{const {w,p}=make(),a=body(w,0,2,{angular:true,angularDamping:0});p.applyTorque(a,[0,0,2]);p.step(.1);const rb=a.getComponent('rigidbody');assert.ok(Math.abs(rb.angularVelocity[2]-1)<1e-6);assert.ok(Math.abs(a.transform.rotation[2]-.1)<1e-6);p.step(.1);assert.ok(Math.abs(rb.angularVelocity[2]-1)<1e-6);assert.ok(Math.abs(a.transform.rotation[2]-.2)<1e-6);});
test('angular opt-in rejects unsupported shapes',()=>{const {w,p}=make(),a=body(w,0);assert.throws(()=>p.applyTorque(a,[1,0,0]),/opted-in/);a.updateComponent('rigidbody',{angular:true});a.updateComponent('collider',{type:'box'});assert.throws(()=>p.applyAngularImpulse(a,[1,0,0]),/opted-in/);});
