import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/engine.js';

function fixture() {
    const canvas = new EventTarget(), doc = new EventTarget(), win = new EventTarget();
    const captures = new Set(), pad = {index: 0};
    let polls = 0;
    win.navigator = {getGamepads() { polls++; return [pad]; }};
    doc.defaultView = win;
    canvas.ownerDocument = doc;
    canvas.setPointerCapture = id => captures.add(id);
    canvas.hasPointerCapture = id => captures.has(id);
    canvas.releasePointerCapture = id => captures.delete(id);
    const emit = (type, props = {}) => canvas.dispatchEvent(Object.assign(new Event(type), props));
    return {canvas, doc, win, captures, pad, polls: () => polls, emit, input: new Input(canvas)};
}
const pointer = (id, x = 10) => ({pointerId:id, pointerType:'touch', clientX:x, clientY:20, buttons:1, pressure:.5});

test('input tracks physical keys and releases them on focus loss', () => {
    const {input,emit,win,doc} = fixture();
    emit('keydown',{code:'KeyW'}); emit('keydown',{code:'KeyW'});
    assert.equal(input.keys.size,1); assert.equal(input.isDown('KeyW'),true);
    emit('keyup',{code:'KeyW'}); assert.equal(input.isDown('KeyW'),false);
    for (const target of [win,doc]) {
        emit('keydown',{code:'KeyW'});
        doc.hidden=true; target.dispatchEvent(new Event(target===doc?'visibilitychange':'blur'));
        assert.equal(input.keys.size,0);
    }
    input.dispose();
});

test('multitouch state updates in place and releases independently', () => {
    const {input,emit,captures} = fixture();
    emit('pointermove',pointer(9)); assert.equal(input.pointers.size,0);
    emit('pointerdown',pointer(1)); emit('pointerdown',pointer(2));
    const first=input.getPointer(1); emit('pointermove',pointer(1,40));
    assert.equal(input.getPointer(1),first); assert.equal(first.x,40);
    assert.equal(input.getPointer(2).x,10);
    emit('pointercancel',pointer(1)); assert.equal(input.getPointer(1),null);
    emit('lostpointercapture',pointer(2)); assert.equal(input.pointers.size,0);
    emit('pointerdown',pointer(3)); input.clear(); assert.equal(captures.has(3),false);
    input.dispose();
});

test('gamepad reads are on demand and disposal detaches listeners', () => {
    const {input,emit,pad,polls} = fixture();
    assert.equal(polls(),0); assert.equal(input.getGamepad(),pad); assert.equal(polls(),1);
    emit('keydown',{code:'Space'}); emit('pointerdown',pointer(1));
    input.dispose(); input.dispose();
    emit('keydown',{code:'Space'}); emit('pointerdown',pointer(2));
    assert.equal(input.keys.size,0); assert.equal(input.pointers.size,0);
    assert.equal(input.getGamepad(),null); assert.equal(polls(),1);
});


test('player keyboard movement and jump edge, including a tap between fixed steps',()=>{
    const {input,emit,doc,polls,canvas}=fixture();doc.activeElement=canvas;
    emit('keydown',{code:'KeyD'});emit('keydown',{code:'ArrowRight'});emit('keydown',{code:'KeyW'});
    emit('keydown',{code:'Space'});emit('keyup',{code:'Space'});
    assert.deepEqual(input.readCharacterControls(),{x:1,z:1,jump:true});
    assert.deepEqual(input.readCharacterControls(),{x:1,z:1,jump:false});
    emit('keydown',{code:'Space',repeat:true});assert.equal(input.readCharacterControls().jump,false);
    emit('blur');assert.deepEqual(input.readCharacterControls(),{x:0,z:0,jump:false});
    const count=polls();doc.activeElement={};assert.deepEqual(input.readCharacterControls(),{x:0,z:0,jump:false});assert.equal(polls(),count);
    input.dispose();assert.equal(input.readCharacterControls().jump,false);
});

test('standard gamepad deadzone, analog range, rising-edge jump and keyboard priority',()=>{
    const {input,pad,emit,doc,canvas}=fixture();doc.activeElement=canvas;
    Object.assign(pad,{connected:true,mapping:'standard',axes:[.1,-.1],buttons:[{pressed:false}]});
    assert.deepEqual(input.readCharacterControls(),{x:0,z:0,jump:false});
    pad.axes=[0,-.6];pad.buttons[0].pressed=true;
    const c=input.readCharacterControls();assert.ok(Math.abs(c.z-.5)<1e-8);assert.equal(c.jump,true);
    assert.equal(input.readCharacterControls().jump,false);
    pad.axes=[1,-1];assert.ok(Math.abs(Math.hypot(...Object.values(input.readCharacterControls()).slice(0,2))-1)<1e-8);
    emit('keydown',{code:'KeyA'});assert.deepEqual(input.readCharacterControls(),{x:-1,z:0,jump:false});
    emit('blur');assert.equal(input.readCharacterControls().jump,false); // held when focus returns
    pad.buttons[0].pressed=false;input.readCharacterControls();pad.buttons[0].pressed=true;assert.equal(input.readCharacterControls().jump,true);
    pad.connected=false;assert.deepEqual(input.readCharacterControls(),{x:0,z:0,jump:false});
    input.dispose();
});

test('gamepad permissions do not break keyboard controls',()=>{
    const {input,emit,win}=fixture();win.navigator.getGamepads=()=>{throw new DOMException('blocked','SecurityError');};
    emit('keydown',{code:'KeyW'});assert.deepEqual(input.readCharacterControls(),{x:0,z:1,jump:false});input.dispose();
});

import {cameraRelativeMove} from '../src/core/input.js';
import {World} from '../src/core/world.js';
test('camera-relative input respects LH world direction, hierarchy, target, magnitude and vertical fallback',()=>{
    const w=new World(),parent=w.createEntity('Parent'),camera=w.createEntity('Camera');parent.addChild(camera);
    const c=camera.addComponent('camera',{});
    const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
    parent.transform.setRotation(0,Math.PI/2,0);
    let move=cameraRelativeMove(camera,0,.5);near(move.x,.5);near(move.z,0);
    move=cameraRelativeMove(camera,1,0);near(move.x,0);near(move.z,-1);
    c.target=[0,10,-5];move=cameraRelativeMove(camera,.3,.4);near(move.x,-.3);near(move.z,-.4);near(Math.hypot(move.x,move.z),.5);
    c.target=[0,-10,0];assert.deepEqual(cameraRelativeMove(camera,1,1),{x:1,z:1});
    c.target=[0,10,0];assert.deepEqual(cameraRelativeMove(camera,1,1),{x:-1,z:-1});
    c.target=[0,0,0];assert.deepEqual(cameraRelativeMove(camera,0,1),{x:0,z:1});
    camera.setEnabled(false);assert.deepEqual(cameraRelativeMove(camera,1,0),{x:1,z:0});
    assert.deepEqual(cameraRelativeMove(null,1,0),{x:1,z:0});
});

test('camera follow uses world offset under scaled/rotated parents and avoids ambiguous or cyclic tracking',async()=>{
 const {World}=await import('../src/core/world.js'),{updateCameraFollow}=await import('../src/core/camera.js');
 const w=new World(),player=w.createEntity('Player'),parent=w.createEntity('Camera group'),camera=w.createEntity('Camera');
 player.transform.setPosition(2,3,4);player.addComponent('character',{playerInput:true,height:2});
 parent.transform.setPosition(10,2,-1).setRotation(0,.8,0).setScale(2,3,4);parent.addChild(camera);
 const c=camera.addComponent('camera',{followPlayer:true,followOffset:[-5,2,0]});
 assert.equal(updateCameraFollow(camera),true);const m=camera.transform.update();[-3,6,4].forEach((v,i)=>assert.ok(Math.abs(m[12+i]-v)<1e-5));assert.deepEqual(c.target,[2,4,4]);
 const other=w.createEntity('Other player');other.addComponent('character',{playerInput:true});
 const before=Array.from(camera.transform.position);player.transform.setPosition(7,3,4);assert.equal(updateCameraFollow(camera),false);assert.deepEqual(Array.from(camera.transform.position),before);
 other.destroy();assert.equal(updateCameraFollow(camera),true);player.setEnabled(false);assert.equal(updateCameraFollow(camera),false);player.setEnabled(true);
 parent.transform.setScale(0,1,1);assert.equal(updateCameraFollow(camera),false);parent.transform.setScale(1);camera.addChild(player);assert.equal(updateCameraFollow(camera),false);
 w.root.addChild(player);c.followPlayer=false;assert.equal(updateCameraFollow(camera),false);
});

import { cameraModes,cameraViewTarget,updateCameraController,cameraConsumesMovement } from '../src/core/camera.js';
import { Physics } from '../src/physics/physics.js';
const close3=(a,b)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<1e-5,`${a} != ${b}`);};
const position=e=>Array.from(e.transform.update().slice(12,15));
test('camera modes track explicit non-character target, independent of player candidates and target lifetime',()=>{
 const w=new World(),target=w.createEntity('AI or prop'),other=w.createEntity('Player'),camera=w.createEntity('Camera');
 other.addComponent('character',{playerInput:true});target.transform.setPosition(4,2,3).setRotation(0,Math.PI/2,0);
 camera.addComponent('camera',{target:[0,0,1]});const c=camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid});
 assert.equal(updateCameraController(camera),true);close3(position(camera),[-1,4,3]);close3(cameraViewTarget(camera),[4,3,3]);assert.deepEqual(camera.getComponent('camera').target,[0,0,1]);
 c.mode='firstPerson';assert.equal(updateCameraController(camera),true);close3(position(camera),[4,4,3]);close3(cameraViewTarget(camera),[5,4,3]);
 c.mode='topDown';assert.equal(updateCameraController(camera),true);close3(position(camera),[4,9,3]);close3(cameraViewTarget(camera),[4,3,3]);
 c.mode='lookAt';target.transform.setPosition(5,2,3);assert.equal(updateCameraController(camera),true);close3(position(camera),[4,9,3]);close3(cameraViewTarget(camera),[5,3,3]);
 c.mode='fixed';assert.equal(updateCameraController(camera),false);assert.deepEqual(cameraViewTarget(camera),[0,0,1]);
 c.mode='thirdPerson';target.setEnabled(false);assert.equal(updateCameraController(camera),false);target.setEnabled(true);camera.addChild(target);assert.equal(updateCameraController(camera),false);w.root.addChild(target);target.destroy();assert.equal(updateCameraController(camera),false);assert.equal(c.viewDelta,undefined);
 assert.equal(cameraModes.length,8);
});
test('fly modes use focused keyboard and mouse deltas; only WASD fly requires RMB',()=>{
 const {input,emit,canvas,doc}=fixture(),w=new World(),camera=w.createEntity('Camera');doc.activeElement=canvas;
 camera.addComponent('camera');const c=camera.addComponent('cameraController',{mode:'wasdFly',speed:10,sensitivity:.01});
 emit('keydown',{code:'KeyW'});assert.equal(cameraConsumesMovement(camera,input),false);assert.equal(updateCameraController(camera,input,.05),false);close3(position(camera),[0,0,0]);
 const mouse=(x,buttons=2)=>({pointerId:1,pointerType:'mouse',clientX:x,clientY:20,buttons,pressure:0});
 emit('pointerdown',mouse(0));emit('pointermove',mouse(100));assert.equal(cameraConsumesMovement(camera,input),true);assert.equal(updateCameraController(camera,input,.05),true);close3(position(camera),[Math.sin(1)*.5,0,Math.cos(1)*.5]);
 const a=position(camera);emit('pointerup',mouse(100,0));assert.equal(updateCameraController(camera,input,.05),false);close3(position(camera),a);
 c.mode='freeFly';assert.equal(cameraConsumesMovement(camera,input),true);assert.equal(updateCameraController(camera,input,.05),true);close3(position(camera),[Math.sin(1),0,Math.cos(1)]);
 doc.activeElement=null;emit('blur');const b=position(camera);assert.equal(cameraConsumesMovement(camera,input),false);assert.equal(updateCameraController(camera,input,.05),false);close3(position(camera),b);input.dispose();
});
test('orbit rotates and zooms, third person uses existing sphere cast, target GUID survives origin rebase',()=>{
 const {input,emit,canvas,doc}=fixture(),w=new World(),target=w.createEntity('Target'),camera=w.createEntity('Camera'),wall=w.createEntity('Wall');doc.activeElement=canvas;
 camera.transform.setPosition(0,1,-5);camera.addComponent('camera');const c=camera.addComponent('cameraController',{mode:'orbit',target:target.guid,distance:5,lookHeight:1,sensitivity:.01});
 assert.equal(updateCameraController(camera,input,.016),true);close3(position(camera),[0,1,-5]);
 emit('pointerdown',{pointerId:1,pointerType:'mouse',clientX:0,clientY:0,buttons:2});emit('pointermove',{pointerId:1,pointerType:'mouse',clientX:Math.PI*50,clientY:0,buttons:2});
 assert.equal(updateCameraController(camera,input,.016),true);close3(position(camera),[-5,1,0]);
 emit('wheel',{deltaY:Math.log(.5)*1000,deltaMode:0});assert.equal(updateCameraController(camera,input,.016),true);close3(position(camera),[-2.5,1,0]);
 c.mode='thirdPerson';c.height=1;c.collision=true;const own=w.createEntity('Target collider');target.addChild(own);own.transform.setPosition(0,1,0);own.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});wall.transform.setPosition(0,1,-3);wall.addComponent('collider',{type:'box',halfExtents:[2,2,.5]});const physics=new Physics(w);
 assert.equal(updateCameraController(camera,input,.016,physics),true);assert.ok(position(camera)[2]>-2.5&&position(camera)[2]<-2);const before=position(camera),focus=cameraViewTarget(camera);
 w.rebaseOrigin(100,200);close3(position(camera),[before[0]-100,before[1],before[2]-200]);close3(cameraViewTarget(camera),[focus[0]-100,focus[1],focus[2]-200]);assert.equal(c.target,target.guid);input.dispose();
});

test('camera collision reacts to moved, disabled and destroyed obstacles without a physics tick',()=>{
 const w=new World(),physics=new Physics(w),target=w.createEntity('Target'),camera=w.createEntity('Camera'),wall=w.createEntity('Moving obstacle');
 camera.addComponent('camera');const c=camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid,distance:5,height:1,lookHeight:1,collision:true});
 wall.transform.setPosition(0,1,-3);wall.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});wall.addComponent('rigidbody',{type:'dynamic'});
 const tick=()=>updateCameraController(camera,null,1/60,physics);
 assert.equal(tick(),true);assert.ok(position(camera)[2]>-2.5&&position(camera)[2]<-2);
 wall.transform.setPosition(0,1,-1.5);assert.equal(tick(),true);const near=position(camera)[2];assert.ok(near>-.81&&near<-.7);
 wall.transform.setPosition(50,1,0);tick();assert.ok(position(camera)[2]<near&&position(camera)[2]>-5);
 wall.transform.setPosition(0,1,-1.5);tick();assert.ok(Math.abs(position(camera)[2]-near)<1e-5);
 wall.setEnabled(false);for(let i=0;i<90;i++)tick();close3(position(camera),[0,1,-5]);
 wall.setEnabled(true);tick();assert.ok(Math.abs(position(camera)[2]-near)<1e-5);wall.destroy();for(let i=0;i<90;i++)tick();close3(position(camera),[0,1,-5]);
 assert.equal(c.controlState.collisionDistance,undefined);
});
test('camera boom stays within resident physics tiles, reacts to unload and rebase',()=>{
 const w=new World(),physics=new Physics(w),target=w.createEntity('Target'),camera=w.createEntity('Camera');target.transform.setPosition(5,0,5);
 camera.addComponent('camera');camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid,distance:8,height:1,lookHeight:1,collision:true});
 const stream=physics.streaming;stream.configure({source:()=>null,chunkSize:10,loadRadius:0,retainRadius:0,maxChunks:1});
 stream.update([target]);const tick=()=>updateCameraController(camera,null,1/60,physics);
 assert.equal(tick(),true);assert.ok(position(camera)[2]>=.2&&position(camera)[2]<.21);
 w.rebaseOrigin(100,200);assert.equal(tick(),true);assert.ok(position(camera)[2]>=-199.8&&position(camera)[2]<-199.79);
 stream.update([[55,0,55]]);const prior=position(camera);assert.equal(tick(),false);close3(position(camera),prior);
 stream.disable();for(let i=0;i<90;i++)tick();close3(position(camera),[-95,1,-203]);
});

test('camera waits for async physical chunks and detects newly committed streamed obstacle',async()=>{
 const w=new World(),physics=new Physics(w),target=w.createEntity('Target'),camera=w.createEntity('Camera');target.transform.setPosition(5,0,5);camera.transform.setPosition(5,1,4);
 camera.addComponent('camera');camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid,distance:4,height:1,lookHeight:1,collision:true});
 let complete;const stream=physics.streaming;stream.configure({source:()=>new Promise(resolve=>{complete=resolve;}),chunkSize:10,loadRadius:0,retainRadius:0,maxChunks:1});
 stream.update([target]);const tick=()=>updateCameraController(camera,null,1/60,physics);
 assert.equal(tick(),false);close3(position(camera),[5,1,4]);
 complete(new Float32Array([5,1,3,.5,.5,.5]));await Promise.resolve();stream.update([target]);
 assert.equal(tick(),true);assert.ok(position(camera)[2]>3.7&&position(camera)[2]<3.72);
 stream.disable();for(let i=0;i<90;i++)tick();close3(position(camera),[5,1,1]);
});

function touchFixture(){
 const f=fixture();f.doc.activeElement=f.canvas;f.canvas.style={touchAction:'pan-y'};
 f.canvas.getBoundingClientRect=()=>({left:10,top:20,width:400,height:240});
 f.canvas.focus=()=>{f.doc.activeElement=f.canvas;};
 f.touch=(type,id,x,y)=>f.emit(type,{pointerId:id,pointerType:'touch',clientX:x+10,clientY:y+20,buttons:type==='pointerup'?0:1,pressure:.5});
 return f;
}
test('touch gestures are opt-in; movement, look and jump have independent owners and one-shot deltas',()=>{
 const {input,touch,canvas}=touchFixture();
 touch('pointerdown',1,80,140);touch('pointermove',1,80,76);
 assert.deepEqual(input.readCharacterControls(),{x:0,z:0,jump:false});
 input.setTouchControls();assert.equal(canvas.style.touchAction,'none');assert.equal(input.pointers.size,0);
 touch('pointerdown',1,80,140);touch('pointermove',1,80,108);
 const move=input.readCharacterControls();assert.ok(Math.abs(move.z-(.5-.15)/.85)<1e-8);assert.equal(move.x,0);
 touch('pointerdown',2,260,80);touch('pointermove',2,290,95);
 touch('pointerdown',3,360,220);touch('pointerup',3,360,220);
 assert.equal(input.readCharacterControls().jump,true);assert.equal(input.readCharacterControls().jump,false);
 let c=input.readCameraControls();assert.equal(c.dx,30);assert.equal(c.dy,15);assert.equal(c.touchLook,true);assert.equal(c.z,move.z);
 c=input.readCameraControls();assert.equal(c.dx,0);assert.equal(c.dy,0);
 touch('pointermove',1,180,40);assert.ok(Math.abs(Math.hypot(input.touchMovement().x,input.touchMovement().z)-1)<1e-8);
 touch('pointerup',1,180,40);assert.equal(input.readCharacterControls().z,0);assert.equal(input.lookTouch.id,2);
 touch('pointermove',2,310,100);touch('pointerup',2,310,100);assert.equal(input.readCameraControls().dx,20);assert.equal(input.touchNavigationActive(),false);
 input.setTouchControls(false);assert.equal(canvas.style.touchAction,'pan-y');assert.equal(input.pointers.size,0);input.dispose();
});
test('touch roles remain stable across zones, ignore extra fingers and clear on cancel, capture loss, blur and dispose',()=>{
 const {input,touch,canvas,emit,doc,pad}=touchFixture();input.setTouchControls();
 Object.assign(pad,{connected:true,mapping:'standard',axes:[1,0],buttons:[{pressed:false}]});
 touch('pointerdown',1,100,100);touch('pointerdown',9,70,90);touch('pointermove',9,70,10);
 assert.equal(input.readCharacterControls().x,0); // held touch overrides gamepad even inside dead zone
 touch('pointermove',1,350,220);assert.equal(input.moveTouch.id,1);assert.equal(input.readCharacterControls().jump,false);
 emit('keydown',{code:'KeyW'});assert.equal(input.readCharacterControls().z,1);emit('keyup',{code:'KeyW'});
 touch('pointerdown',2,260,80);touch('pointermove',2,290,100);touch('pointercancel',2,290,100);assert.equal(input.readCameraControls().dx,0);
 touch('pointerdown',3,360,220);touch('pointercancel',3,360,220);assert.equal(input.readCharacterControls().jump,false);
 touch('lostpointercapture',1,350,220);assert.equal(input.moveTouch,null);
 emit('blur');assert.equal(input.pointers.size,0);assert.equal(input.touchNavigationActive(),false);
 touch('pointerdown',4,100,100);doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(input.pointers.size,0);assert.equal(input.readCharacterControls().x,0);
 doc.hidden=false;touch('pointerdown',5,100,100);input.dispose();assert.equal(canvas.style.touchAction,'pan-y');assert.equal(input.pointers.size,0);
 input.setTouchControls();assert.equal(input.touchEnabled,false);
});
test('touch camera uses analog fly speed and independent target look without consuming character input in follow modes',()=>{
 const {input,touch}=touchFixture(),w=new World(),camera=w.createEntity('Camera'),target=w.createEntity('Target');
 camera.addComponent('camera');const c=camera.addComponent('cameraController',{mode:'wasdFly',speed:10,sensitivity:.01});input.setTouchControls();
 touch('pointerdown',1,80,140);touch('pointermove',1,80,108);assert.equal(cameraConsumesMovement(camera,input),true);
 assert.equal(updateCameraController(camera,input,.05),true);close3(position(camera),[0,0,.5*(.5-.15)/.85]);
 touch('pointerup',1,80,108);assert.equal(cameraConsumesMovement(camera,input),false);
 c.mode='firstPerson';c.target=target.guid;touch('pointerdown',2,260,80);touch('pointermove',2,260+Math.PI*50,80);
 assert.equal(cameraConsumesMovement(camera,input),false);assert.equal(updateCameraController(camera,input,.05),true);close3(cameraViewTarget(camera),[1,2,0]);
 input.dispose();
});

test('pointer lock uses movement delta without held buttons, exits, and handles cancellation/denial',async()=>{
    const {canvas,doc,input,emit}=fixture();doc.activeElement=canvas;
    let acquire;canvas.requestPointerLock=()=>{acquire=()=>{doc.pointerLockElement=canvas;doc.dispatchEvent(new Event('pointerlockchange'));};};
    doc.exitPointerLock=()=>{doc.pointerLockElement=null;doc.dispatchEvent(new Event('pointerlockchange'));};
    const pending=input.requestPointerLock();acquire();await pending;assert.equal(input.pointerLocked(),true);
    doc.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:35,movementY:-12}));
    const w=new World(),camera=w.createEntity('Camera'),target=w.createEntity('Target');camera.addComponent('camera');camera.addComponent('cameraController',{mode:'firstPerson',target:target.guid,sensitivity:.01});
    assert.ok(updateCameraController(camera,input,1/60));assert.ok(cameraViewTarget(camera)[0]>.3);assert.equal(input.readCameraControls().dx,0);
    emit('keydown',{code:'KeyW'});input.exitPointerLock();assert.equal(input.pointerLocked(),false);assert.equal(input.isDown('KeyW'),false);
    const cancelled=input.requestPointerLock();input.exitPointerLock();acquire();await assert.rejects(cancelled,{name:'AbortError'});assert.equal(input.pointerLocked(),false);
    const denied=input.requestPointerLock();doc.dispatchEvent(new Event('pointerlockerror'));await assert.rejects(denied,/denied/);
    const late=input.requestPointerLock();input.dispose();acquire();await assert.rejects(late,{name:'AbortError'});assert.equal(input.pointerLocked(),false);
});
