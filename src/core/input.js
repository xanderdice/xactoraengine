import { cameraViewTarget } from './camera.js';
// Resolve the same world-facing direction used by Renderer.updateCamera.
// At a vertical view use the renderer's +Z reference axis; a degenerate camera falls back to world axes.
export function cameraRelativeMove(camera, x, z) {
    const c=camera?.active&&camera.getComponent('camera');
    if(!c?.enabled || (!x&&!z))return {x,z};
    const m=camera.transform.update();
    const target=cameraViewTarget(camera,m);
    let fx=target[0]-m[12], fz=target[2]-m[14];
    const fy=target[1]-m[13];
    const length=Math.hypot(fx,fz);
    if(!Number.isFinite(length)||!Number.isFinite(fy))return {x,z};
    if(length<1e-6){if(Math.abs(fy)<1e-6)return {x,z};fx=0;fz=fy<0?1:-1;}
    else {fx/=length;fz/=length;}
    return {x:x*fz+z*fx,z:z*fz-x*fx};
}

/** Raw browser input scoped to a focusable canvas. No polling or per-frame work. */
export class Input {
    constructor(canvas) {
        this.canvas = canvas;
        this.keys = new Set();
        this.pointers = new Map();
        this.events = new AbortController();
        this.cameraDX=this.cameraDY=this.cameraWheel=0;
        const options = {signal: this.events.signal};
        const doc = canvas.ownerDocument;
        this.navigator = doc?.defaultView?.navigator;
        const clear = () => this.clear();
        const end = event => this.pointers.delete(event.pointerId);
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
            try { canvas.setPointerCapture(pointer.id); } catch { /* pointer already ended or synthetic */ }
        }, options);
        canvas.addEventListener('pointermove', event => {
            const pointer = this.pointers.get(event.pointerId);
            if (!pointer) return;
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
    mouseButtons(){let buttons=0;for(const p of this.pointers.values())if(p.type==='mouse')buttons|=p.buttons;return buttons;}
    readCameraControls(){
        const focused=this.focused(),key=code=>Number(focused&&this.isDown(code));
        const result={x:key('KeyD')-key('KeyA'),y:key('KeyE')-key('KeyQ'),z:key('KeyW')-key('KeyS'),
            dx:focused?this.cameraDX:0,dy:focused?this.cameraDY:0,wheel:focused?this.cameraWheel:0,
            buttons:focused?this.mouseButtons():0,fast:!!(key('ShiftLeft')||key('ShiftRight'))};
        this.cameraDX=this.cameraDY=this.cameraWheel=0;return result;
    }
    // Consumer-driven sampling, once per fixed step when a player is enabled.
    // World-space LH axes; keyboard takes priority over the analog stick.
    readCharacterControls() {
        if (!this.focused()) {
            this.jumpPressed = false;
            this.padJump = null;
            return {x:0,z:0,jump:false};
        }
        const key = (a,b) => Number(this.isDown(a) || this.isDown(b));
        let x=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
        let z=key('KeyW','ArrowUp')-key('KeyS','ArrowDown');
        let jump=this.jumpPressed===true, pad;
        this.jumpPressed=false;
        try { pad=this.getGamepad(); }
        catch (error) { if(error.name!=='SecurityError')throw error; }
        if(pad?.connected!==false && pad?.mapping==='standard') {
            if(!x&&!z){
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
    clear() {
        this.keys.clear();
        this.cameraDX=this.cameraDY=this.cameraWheel=0;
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
        this.events.abort();
        this.clear();
    }
}
