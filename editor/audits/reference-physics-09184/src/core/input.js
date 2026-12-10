import { cameraViewTarget, cameraConsumesMovement } from './camera.js';
// Resolve the same world-facing direction used by Renderer.updateCamera.
// At a vertical view use the renderer's +Z reference axis; a degenerate camera falls back to world axes.
export function cameraRelativeMove(camera, x, z) {
    const c=camera?.active&&camera.getComponent('camera');
    if(!c?.enabled || (!x&&!z))return {x,z};
    const m=camera.transform.updateSimulation();
    const target=cameraViewTarget(camera,m,true);
    let fx=target[0]-m[12], fz=target[2]-m[14];
    const fy=target[1]-m[13];
    const length=Math.hypot(fx,fz);
    if(!Number.isFinite(length)||!Number.isFinite(fy))return {x,z};
    if(length<1e-6){if(Math.abs(fy)<1e-6)return {x,z};fx=0;fz=fy<0?1:-1;}
    else {fx/=length;fz/=length;}
    return {x:x*fz+z*fx,z:z*fz-x*fx};
}

// Input and simulation share the same routing rule, including fly-camera capture.
export function readPlayerControls(camera,input){
    const controls=input.readCharacterControls();
    return cameraConsumesMovement(camera,input)?{x:0,z:0,jump:false}:controls;
}

// Processed controls crossing the thread boundary, not another raw browser input.
// Held axes persist; impulses coalesce exactly as Input does until a consumer reads them.
export class SimulationInput {
    constructor(){this.clear();}
    clear(){
        this.hasFocus=false;
        this.character={x:0,z:0,jump:false};
        this.camera={x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false,touchActive:false,touchMove:false,touchLook:false};
    }
    accept(sample){
        const c=sample?.character,v=sample?.camera,focus=sample?.focused;
        const axis=n=>Number.isFinite(n)&&Math.abs(n)<=1;
        const impulse=n=>Number.isFinite(n)&&Math.abs(n)<=1e6;
        if(typeof focus!=='boolean'||!c||!v||![c.x,c.z,v.x,v.y,v.z].every(axis)||typeof c.jump!=='boolean'||
            ![v.dx,v.dy,v.wheel].every(impulse)||!Number.isInteger(v.buttons)||v.buttons<0||v.buttons>31||
            ![v.locked,v.fast].every(x=>typeof x==='boolean')||['touchActive','touchMove','touchLook'].some(k=>v[k]!==undefined&&typeof v[k]!=='boolean'))throw Error('Invalid remote input sample');
        if(!focus){this.clear();return;}
        const dx=this.camera.dx+v.dx,dy=this.camera.dy+v.dy,wheel=this.camera.wheel+v.wheel;
        if(![dx,dy,wheel].every(impulse))throw Error('Remote input impulse budget exceeded');
        this.hasFocus=true;
        this.character={x:c.x,z:c.z,jump:this.character.jump||c.jump};
        this.camera={x:v.x,y:v.y,z:v.z,dx,dy,wheel,buttons:v.buttons,locked:v.locked,fast:v.fast,
            touchActive:v.touchActive===true,touchMove:v.touchMove===true,touchLook:v.touchLook===true};
    }
    focused(){return this.hasFocus;}
    pointerLocked(){return this.camera.locked;}
    mouseButtons(){return this.camera.buttons;}
    touchNavigationActive(){return this.camera.touchActive;}
    readCharacterControls(){const c={...this.character};this.character.jump=false;return c;}
    readCameraControls(){const c={...this.camera};this.camera.dx=this.camera.dy=this.camera.wheel=0;return c;}
}

const defaultTouchLayout=Object.freeze({moveEnd:.5,jumpStart:.75,jumpTop:.75,radius:64});
export function touchLayout(value=defaultTouchLayout){
    if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(key=>!Object.hasOwn(defaultTouchLayout,key)))throw Error('Invalid touch layout');
    const out={...defaultTouchLayout,...value};
    if(!Object.values(out).every(Number.isFinite)||out.moveEnd<.15||out.moveEnd>.75||out.jumpStart<out.moveEnd||out.jumpStart>.95||out.jumpTop<.25||out.jumpTop>.95||out.radius<12||out.radius>128)throw Error('Invalid touch layout');
    return out;
}

/** Raw browser input scoped to a focusable canvas. No polling or per-frame work. */
export class Input {
    constructor(canvas) {
        this.canvas = canvas;
        this.keys = new Set();
        this.pointers = new Map();
        this.events = new AbortController();
        this.cameraDX=this.cameraDY=this.cameraWheel=0;
        this.touchEnabled=false;this.touchLayout=defaultTouchLayout;
        this.moveTouch=this.lookTouch=this.jumpTouch=null;
        this.touchDX=this.touchDY=0;
        this.touchJump=false;
        const options = {signal: this.events.signal};
        const doc = canvas.ownerDocument;
        this.navigator = doc?.defaultView?.navigator;
        const clear = () => {this.exitPointerLock();this.clear();};
        const end = event => {
            const pointer=this.pointers.get(event.pointerId);
            if(!pointer)return;
            if(pointer===this.moveTouch)this.moveTouch=null;
            if(pointer===this.lookTouch){this.lookTouch=null;if(event.type!=='pointerup')this.touchDX=this.touchDY=0;}
            if(pointer===this.jumpTouch){this.jumpTouch=null;if(event.type!=='pointerup')this.touchJump=false;}
            this.pointers.delete(event.pointerId);
        };
        canvas.addEventListener('keydown', event => {
            if (event.code === 'Space' && !event.repeat && !this.keys.has(event.code)) this.jumpPressed = true;
            this.keys.add(event.code);
        }, options);
        canvas.addEventListener('keyup', event => this.keys.delete(event.code), options);
        canvas.addEventListener('blur', clear, options);
        canvas.addEventListener('pointerdown', event => {
            const pointer = {id: event.pointerId, type: event.pointerType,
                x: event.clientX, y: event.clientY, buttons: event.buttons, pressure: event.pressure};
            this.pointers.set(pointer.id, pointer);
            if(this.touchEnabled&&pointer.type==='touch'){
                const r=canvas.getBoundingClientRect();
                if(r.width>0&&r.height>0){
                    canvas.focus?.({preventScroll:true});
                    const x=(pointer.x-r.left)/r.width,y=(pointer.y-r.top)/r.height;
                    const layout=this.touchLayout;
                    if(x<layout.moveEnd){
                        if(!this.moveTouch){this.moveTouch=pointer;pointer.originX=pointer.x;pointer.originY=pointer.y;pointer.radius=Math.max(12,Math.min(layout.radius,r.width*.2,r.height*.3));}
                    }else if(x>=layout.jumpStart&&y>=layout.jumpTop){
                        if(!this.jumpTouch){this.jumpTouch=pointer;this.touchJump=true;}
                    }else if(!this.lookTouch)this.lookTouch=pointer;
                }
            }
            try { if(!this.pointerLocked())canvas.setPointerCapture(pointer.id); } catch { /* pointer already ended or synthetic */ }
        }, options);
        doc?.addEventListener('pointerlockchange', () => { if(!this.pointerLocked())this.clear(); }, options);
        doc?.addEventListener('mousemove', event => {if(this.pointerLocked()){this.cameraDX+=event.movementX||0;this.cameraDY+=event.movementY||0;}}, options);
        canvas.addEventListener('pointermove', event => {
            if(this.pointerLocked()&&event.pointerType==='mouse')return;
            const pointer = this.pointers.get(event.pointerId);
            if (!pointer) return;
            if(pointer===this.lookTouch){this.touchDX+=event.clientX-pointer.x;this.touchDY+=event.clientY-pointer.y;}
            if(pointer.type==='mouse'&&(pointer.buttons&event.buttons&3)){this.cameraDX+=event.clientX-pointer.x;this.cameraDY+=event.clientY-pointer.y;}
            pointer.x = event.clientX;
            pointer.y = event.clientY;
            pointer.buttons = event.buttons;
            pointer.pressure = event.pressure;
        }, options);
        canvas.addEventListener('wheel', event => {if(this.focused())this.cameraWheel+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1);}, {...options,passive:true});
        canvas.addEventListener('pointerup', end, options);
        canvas.addEventListener('pointercancel', end, options);
        canvas.addEventListener('lostpointercapture', end, options);
        doc?.defaultView?.addEventListener('blur', clear, options);
        doc?.addEventListener('visibilitychange', () => { if (doc.hidden) clear(); }, options);
    }
    isDown(code) { return this.keys.has(code); }
    getPointer(id) { return this.pointers.get(id) ?? null; }
    getGamepad(index = 0) {
        if (this.events.signal.aborted) return null;
        return this.navigator?.getGamepads?.()[index] ?? null;
    }
    focused() {
        const doc=this.canvas.ownerDocument;
        return !this.events.signal.aborted&&!doc?.hidden&&(doc?.activeElement===undefined||doc.activeElement===this.canvas)&&doc?.hasFocus?.()!==false;
    }
    pointerLocked(){return this.canvas.ownerDocument?.pointerLockElement===this.canvas;}
    async requestPointerLock(){
        if(this.events.signal.aborted)throw Error('Input disposed');
        if(this.pointerLocked())return;
        if(this.lockRequest)return this.lockRequest.promise;
        const doc=this.canvas.ownerDocument;
        if(!doc||typeof this.canvas.requestPointerLock!=='function')throw Error('Pointer Lock unavailable');
        this.canvas.focus?.({preventScroll:true});
        // Both modern promise and legacy void implementations dispatch change/error.
        // Keep the settlement listeners until the browser responds, including a
        // late acquisition after Stop or disposal (which must release the lock).
        let resolve,reject;
        const pending={cancelled:false,promise:new Promise((a,b)=>{resolve=a;reject=b;})};
        this.lockRequest=pending;
        const finish=error=>{
            if(this.lockRequest!==pending)return;
            this.lockRequest=null;
            doc.removeEventListener('pointerlockchange',change);doc.removeEventListener('pointerlockerror',failed);
            if(pending.cancelled||this.events.signal.aborted){if(this.pointerLocked())doc.exitPointerLock?.();reject(new DOMException('Pointer lock cancelled','AbortError'));}
            else if(error)reject(error);else resolve();
        };
        const change=()=>{if(this.pointerLocked())finish();else finish(Error('Pointer lock not acquired'));};
        const failed=()=>finish(Error('Pointer lock denied'));
        doc.addEventListener('pointerlockchange',change);doc.addEventListener('pointerlockerror',failed);
        try{const request=this.canvas.requestPointerLock();request?.then?.(()=>{if(this.pointerLocked())finish();},finish);}
        catch(error){finish(error);}
        return pending.promise;
    }
    exitPointerLock(){if(this.lockRequest)this.lockRequest.cancelled=true;if(this.pointerLocked())this.canvas.ownerDocument.exitPointerLock?.();}
    mouseButtons(){let buttons=0;for(const p of this.pointers.values())if(p.type==='mouse')buttons|=p.buttons;return buttons;}
    // Opt-in canvas gestures; raw pointers remain available to custom UI.
    setTouchControls(enabled=true,layout=defaultTouchLayout){
        enabled=!!enabled&&!this.events.signal.aborted;
        const next=enabled?touchLayout(layout):this.touchLayout;
        if(enabled===this.touchEnabled){if(enabled&&Object.keys(next).some(key=>next[key]!==this.touchLayout[key])){this.clear();this.touchLayout=next;}return;}
        this.touchLayout=next;
        this.clear();this.touchEnabled=enabled;
        const style=this.canvas.style;
        if(style){
            if(enabled){this.previousTouchAction=style.touchAction;style.touchAction='none';}
            else {style.touchAction=this.previousTouchAction??'';delete this.previousTouchAction;}
        }
    }
    touchMovement(){
        const p=this.moveTouch;
        if(!p)return {x:0,z:0};
        const x=(p.x-p.originX)/p.radius,z=(p.originY-p.y)/p.radius,n=Math.hypot(x,z);
        const scale=n>.15?Math.min(1,(n-.15)/.85)/n:0;
        return {x:x*scale,z:z*scale};
    }
    touchNavigationActive(){return !!(this.moveTouch||this.lookTouch||this.touchDX||this.touchDY);}
    readCameraControls(){
        const focused=this.focused(),key=code=>Number(focused&&this.isDown(code));
        const result={x:key('KeyD')-key('KeyA'),y:key('KeyE')-key('KeyQ'),z:key('KeyW')-key('KeyS'),
            dx:focused?this.cameraDX:0,dy:focused?this.cameraDY:0,wheel:focused?this.cameraWheel:0,
            buttons:focused?this.mouseButtons():0,locked:focused&&this.pointerLocked(),fast:!!(key('ShiftLeft')||key('ShiftRight'))};
        if(focused&&this.touchEnabled){
            result.touchActive=this.touchNavigationActive();
            if(!result.x&&!result.y&&!result.z&&this.moveTouch){Object.assign(result,this.touchMovement());result.touchMove=true;}
            if(this.lookTouch||this.touchDX||this.touchDY){result.dx=this.touchDX;result.dy=this.touchDY;result.touchLook=true;}
        }
        this.cameraDX=this.cameraDY=this.cameraWheel=this.touchDX=this.touchDY=0;return result;
    }
    // Consumer-driven sampling, once per fixed step when a player is enabled.
    // World-space LH axes; keyboard, then held touch stick, then gamepad.
    readCharacterControls() {
        if (!this.focused()) {
            this.jumpPressed = this.touchJump = false;
            this.padJump = null;
            return {x:0,z:0,jump:false};
        }
        const key = (a,b) => Number(this.isDown(a) || this.isDown(b));
        let x=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
        let z=key('KeyW','ArrowUp')-key('KeyS','ArrowDown');
        let jump=this.jumpPressed===true||this.touchJump, pad;
        this.jumpPressed=this.touchJump=false;
        if(!x&&!z&&this.moveTouch)({x,z}=this.touchMovement());
        try { pad=this.getGamepad(); }
        catch (error) { if(error.name!=='SecurityError')throw error; }
        if(pad?.connected!==false && pad?.mapping==='standard') {
            if(!x&&!z&&!this.moveTouch){
                const a=pad.axes[0],b=-pad.axes[1],length=Math.hypot(a,b);
                if(Number.isFinite(length)&&length>.2){
                    const scale=Math.min(1,(length-.2)/.8)/length;
                    x=a*scale;z=b*scale;
                }
            }
            const held=pad.buttons[0]?.pressed===true;
            jump ||= held && this.padJump===false;
            this.padJump=held;
        }else this.padJump=null;
        return {x,z,jump};
    }
    // Call only when the transport can accept a sample; these readers consume edges.
    captureSimulationControls(){
        return {focused:this.focused(),character:this.readCharacterControls(),camera:this.readCameraControls()};
    }
    clear() {
        this.keys.clear();
        this.cameraDX=this.cameraDY=this.cameraWheel=this.touchDX=this.touchDY=0;
        this.moveTouch=this.lookTouch=this.jumpTouch=null;
        this.touchJump=false;
        this.jumpPressed = false;
        this.padJump = null;
        for (const id of this.pointers.keys()) {
            try {
                if (this.canvas.hasPointerCapture?.(id)) this.canvas.releasePointerCapture(id);
            } catch { /* pointer already ended */ }
        }
        this.pointers.clear();
    }
    dispose() {
        this.exitPointerLock();
        this.setTouchControls(false);
        this.events.abort();
        this.clear();
    }
}
