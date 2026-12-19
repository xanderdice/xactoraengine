import { compose, identity, multiply } from './math.js';
// Secure UUID v4, including non-secure browser contexts where randomUUID is absent.
export function newGuid(){
    const crypto=globalThis.crypto;
    if(crypto.randomUUID)return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
export const workerIdentityLimit=100000;
export const lightTypes=Object.freeze(['directional','point','spot']);
export const validGuid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
// Tags are authored, case-sensitive labels; no frame polling or second actant registry.
export function validateTags(values){
    if(!Array.isArray(values)||values.length>128||values.some(v=>typeof v!=='string'||!v.length||v.length>128||v.trim()!==v||/[\x00-\x1f,]/.test(v))||new Set(values).size!==values.length)throw Error('Invalid actant tags');
    return values;
}
class Tags {
    #values=new Set();
    constructor(actant){this.actant=actant;}
    get size(){return this.#values.size;}
    list(){return [...this.#values];}
    add(...tags){return this.set([...new Set([...this.#values,...tags.flat()])]);}
    remove(...tags){const removed=new Set(tags.flat());return this.set(this.list().filter(v=>!removed.has(v)));}
    clear(){return this.set([]);}
    set(tags){validateTags(tags);if(this.actant.destroyed)throw Error('Destroyed actant');if(tags.length===this.#values.size&&tags.every(t=>this.#values.has(t)))return false;this.#values=new Set(tags);this.actant.world.revision++;return true;}
    // OR between arguments, AND inside an array (PlayCanvas-style).
    has(...groups){return groups.some(group=>Array.isArray(group)?group.length>0&&group.every(v=>this.#values.has(v)):this.#values.has(group));}
}
export class Transform {
    constructor(actant) {
        this.actant = actant;
        this.position = actant.world.originShifts?new Float64Array(3):new Float32Array(3);
        this.rotation = new Float32Array(3);
        this.scale = new Float32Array([1, 1, 1]);
        this.local = identity();
        this.world = identity();
        this._version = this.simulationVersion = 0;
        this.dirty = true;this.translationDirty=false;
    }
    setLocalMatrix(matrix,offset) {
        const packed=offset!==undefined;
        if(packed?(!Number.isSafeInteger(offset)||offset<0||offset+16>matrix.length):matrix.length!==16)throw Error('Invalid transform matrix');
        const start=offset??0;
        for(let i=0;i<16;i++)if(!Number.isFinite(matrix[start+i]))throw Error('Invalid transform matrix');
        this.actant.world.ratePresentation?.cancelRate(this);
        if(packed){
            // Projection owns this storage; do not retain or create a view of
            // the transferable snapshot. Keep the ordinary setter's copy contract.
            const Type=this.position.constructor;
            const out=this.matrixOverride instanceof Type&&this.matrixOverride.length===16?this.matrixOverride:new Type(16);
            for(let i=0;i<16;i++)out[i]=matrix[start+i];
            this.matrixOverride=out;
        }else this.matrixOverride=new this.position.constructor(matrix);
        return this.markDirty();
    }
    clearLocalMatrix(){if(this.matrixOverride){this.matrixOverride=null;this.markDirty();}return this;}
    setPosition(x, y, z) {
        if(!this._applyingRate)this.actant.world.ratePresentation?.cancelRate(this,'position');
        if(this.matrixOverride)this.clearLocalMatrix();
        const position=this.position;
        if(position.BYTES_PER_ELEMENT!==8){x=Math.fround(x);y=Math.fround(y);z=Math.fround(z);}
        if(position[0]===x&&position[1]===y&&position[2]===z)return this;
        position[0]=x;position[1]=y;position[2]=z;
        return this.markDirty(true);
    }
    setRotation(x, y, z) {
        if(!this._applyingRate)this.actant.world.ratePresentation?.cancelRate(this,'rotation');
        this.clearLocalMatrix();
        if (this.rotation[0] === Math.fround(x) && this.rotation[1] === Math.fround(y) && this.rotation[2] === Math.fround(z)) return this;
        this.rotation[0] = x; this.rotation[1] = y; this.rotation[2] = z;
        return this.markDirty();
    }
    setScale(x, y = x, z = x) {
        if(!this._applyingRate)this.actant.world.ratePresentation?.cancelRate(this,'scale');
        this.clearLocalMatrix();
        if (this.scale[0] === Math.fround(x) && this.scale[1] === Math.fround(y) && this.scale[2] === Math.fround(z)) return this;
        this.scale[0] = x; this.scale[1] = y; this.scale[2] = z;
        return this.markDirty();
    }
    // Rates integrate only inside a synchronous Unified Update callback.
    // Local TRS is in parent space, radians and seconds; not a physics command.
    #applyRate(kind, x, y, z) {
        const dt=this.actant.world.scriptDelta;
        if(!Number.isFinite(dt)||dt<=0)throw Error('Transform rate requires onUpdate');
        if(![x,y,z].every(Number.isFinite)||this.matrixOverride)throw Error('Invalid transform rate');
        const a=this.actant,rb=a.getComponent('rigidbody');
        if(rb?.enabled&&rb.type==='dynamic'||a.getComponent('character')?.enabled)throw Error('Use physics/controller commands for a simulated actant');
        const v=this[kind],next=[v[0]+x*dt,v[1]+y*dt,v[2]+z*dt];
        if(!next.every(n=>Number.isFinite(Math.fround(n))))throw Error('Transform rate outside range');
        const presentation=a.world.ratePresentation,before=presentation?Array.from(v):null;
        this._applyingRate=true;
        try{
            if(kind==='position')this.setPosition(...next);
            else if(kind==='rotation')this.setRotation(...next);
            else this.setScale(...next);
        }finally{this._applyingRate=false;}
        presentation?.recordRate(this,kind,before,dt);
        return this;
    }
    moveAt(x,y,z){return this.#applyRate('position',x,y,z);}
    rotateAt(x,y,z){return this.#applyRate('rotation',x,y,z);}
    scaleAt(x,y,z){return this.#applyRate('scale',x,y,z);}
    notifyChange(){
        const observers=this.actant.world.transformObservers;
        if(observers)for(const observer of observers)observer(this);
    }
    markDirty(translationOnly=false) {
        // The cached linear columns remain valid only for setter-driven
        // translation. Ancestor changes and explicit invalidation clear the hint.
        this.translationDirty=translationOnly&&(!this.dirty||this.translationDirty);
        if (!this.dirty) {
            this.dirty = true;
            this.notifyChange();
            if(this.actant.children.size)for(const e of this.actant.children)e.transform.markDirty();
        }
        return this;
    }
    get presenting() { return !!this.actant.world.presentationEpoch && this.presentationEpoch === this.actant.world.presentationEpoch; }
    get version() { return this.presenting ? this.presentationVersion : this.simulationVersion; }
    update() {
        const m=this.updateSimulation();
        if(!this.presenting)return m;
        if(this.presentationBaseVersion!==this.simulationVersion||this.presentationMatrixEpoch!==this.presentationEpoch){
            this.presentationWorld??=identity();
            const parent=this.actant.parent;
            if(parent)multiply(parent.transform.update(),this.presentationLocal??this.local,this.presentationWorld);
            else this.presentationWorld.set(this.presentationLocal??this.local);
            this.presentationBaseVersion=this.simulationVersion;
            this.presentationMatrixEpoch=this.presentationEpoch;
            this.presentationVersion=++this._version;
        }
        return this.presentationWorld;
    }
    updateSimulation() {
        if (!this.dirty)
            return this.world;
        const parent = this.actant.parent?.transform;
        const parentWorld=parent?(parent.dirty?parent.updateSimulation():parent.world):null;
        if(this.translationDirty&&!this.matrixOverride){
            for(let i=0;i<3;i++)this.local[12+i]=this.position[i];
            if(parentWorld)multiply(parentWorld,this.local,this.world,0,12,12,1);
            else for(let i=12;i<16;i++)this.world[i]=this.local[i];
        }else{
            if(this.matrixOverride)this.local.set(this.matrixOverride);else compose(this.position,this.rotation,this.scale,this.local);
            if(parentWorld)multiply(parentWorld,this.local,this.world);
            else this.world.set(this.local);
        }
        this.dirty=false;this.translationDirty=false;
        this.simulationVersion=++this._version;
        return this.world;
    }
}
export class Actant {
    constructor(world, id, name, guid) {
        this.world = world;
        this.id = id;
        Object.defineProperty(this,'guid',{value:guid,enumerable:true});
        this.name = name;
        this.parent = null;
        this.children = new Set();
        this.components = new Map();
        this.enabled = true;
        this.destroyed = false;
        this.transform = new Transform(this);
    }
    get tags(){return this._tags??=new Tags(this);}
    // Subtree query: does not include detached asset templates elsewhere in World.
    findByTag(...groups){
        const result=[],stack=[this];
        while(stack.length){const e=stack.pop();if(e.destroyed)continue;if(e._tags?.has(...groups))result.push(e);for(const child of [...e.children].reverse())stack.push(child);}
        return result;
    }
    get active() {
        // Walk the actual hierarchy; no cached activation state or recursive
        // accessor calls for every ancestor in physics and snapshot traversal.
        for(let a=this;a;a=a.parent)if(a.destroyed||!a.enabled)return false;
        return true;
    }
    setEnabled(v) {
        this.enabled = !!v;
        this.world.revision++;
        return this;
    }
    addChild(child, before = null) {
        if (child.world !== this.world || child.destroyed || this.destroyed)
            throw Error('Invalid actant');
        for (let p = this; p; p = p.parent)
            if (p === child)
                throw Error('Hierarchy cycle');
        if (before !== null && (before.parent !== this || !this.children.has(before)))
            throw Error('Invalid sibling');
        if (before === child) return child;
        child.parent?.children.delete(child);
        child.parent = this;
        if (before === null) this.children.add(child);
        else {
            // Ordered Set remains the single source of truth for sibling order.
            const siblings = [...this.children];
            this.children.clear();
            for (const sibling of siblings) {
                if (sibling === before) this.children.add(child);
                this.children.add(sibling);
            }
        }
        child.transform.markDirty();
        this.world.revision++;
        return child;
    }
    addComponent(type, data = {}) {
        if (this.destroyed)
            throw Error('Destroyed actant');
        if (this.components.has(type))
            throw Error(`Duplicate component ${type}`);
        if(type==='light'&&data.type!==undefined&&!lightTypes.includes(data.type))throw Error('Invalid spatial light type');
        const c = { ...data, enabled: data.enabled !== false, actant: this };
        this.components.set(type, c);
        this.world.register(type, c);
        return c;
    }
    getComponent(type) {
        return this.components.get(type);
    }
    updateComponent(type, patch) {
        const c = this.components.get(type);
        if (!c)
            throw Error(`Missing component ${type}`);
        if ('actant' in patch)
            throw Error('Cannot change component owner');
        if(type==='light'&&Object.hasOwn(patch,'type')&&!lightTypes.includes(patch.type))throw Error('Invalid spatial light type');
        Object.assign(c, patch);
        this.world.componentDataRevision++;
        this.world.revision++;
        return c;
    }
    setComponentEnabled(type, enabled) {
        return this.updateComponent(type, { enabled: !!enabled });
    }
    removeComponent(type) {
        const c = this.components.get(type);
        if (!c)
            return false;
        this.world.unregister(type, c);
        this.components.delete(type);
        return true;
    }
    onDestroy(callback) {
        if (this.destroyed || this === this.world.root || typeof callback !== 'function')
            throw Error('Invalid destruction callback');
        (this._destroyCallbacks ??= new Set()).add(callback);
    }
    destroy() {
        if (this === this.world.root)
            throw Error('Cannot destroy root');
        if (this.destroyed)
            return;
        for (const e of [...this.children])
            e.destroy();
        for (const t of [...this.components.keys()])
            this.removeComponent(t);
        this.parent?.children.delete(this);
        this.world.ratePresentation?.cancelRate(this.transform);
        this.world.actants.delete(this.id);
        const owner=this.world.guids.get(this.guid);
        if(owner===this){if(this._guidPrevious&&!this._guidPrevious.destroyed)this.world.guids.set(this.guid,this._guidPrevious);else this.world.guids.delete(this.guid);}
        else if(owner?._guidPrevious===this)delete owner._guidPrevious;
        delete this._guidPrevious;
        this.destroyed = true;
        this.world.revision++;
        const callbacks = this._destroyCallbacks;
        if (callbacks) {
            delete this._destroyCallbacks;
            for (const callback of callbacks) callback();
        }
    }
}
export class World {
    #issuedGuids;
    constructor({retireGuids=false}={}) {
        if(retireGuids)this.#issuedGuids=new Set();
        this.actants = new Map();
        this.guids = new Map();
        this.components = new Map();
        this.nextId = 1;
        this.origin = Object.freeze([0,0,0]);
        this.originShifts = 0;
        this.revision = 0;
        this.componentDataRevision = 0; // component patch or explicit data refresh
        this.touchRevision = 0; // explicit full renderer refresh
        this.root = this.createActant('World', false);
    }
    // Global coordinates are Number precision. Scene transforms remain local f32.
    toLocal(p) {return Array.from(p,(v,i)=>v-this.origin[i]);}
    toGlobal(p) {return Array.from(p,(v,i)=>v+this.origin[i]);}
    // Preserve the identity parents required by the local physics solver.
    // Move each spatial branch once, including nested native model roots.
    originAnchors(sceneRoot){
        const anchors=new Set();
        const group=a=>a.transform.updateSimulation().every((v,i)=>v===(i%5===0?1:0))&&
            [...a.components.keys()].every(type=>type==='script');
        if(group(sceneRoot))anchors.add(sceneRoot);
        for(const type of ['rigidbody','character'])for(const c of this.components.get(type)??[]){
            if(type==='rigidbody'&&c.type!=='dynamic')continue;
            for(let a=c.actant.parent;a&&a!==this.root&&!anchors.has(a);a=a.parent){
                if(!group(a))throw Error('Floating origin requires identity grouping parents for moving bodies');
                anchors.add(a);
            }
        }
        return anchors;
    }
    rebaseOrigin(x,z,anchors=null) {
        if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||!Number.isSafeInteger(this.origin[0]+x)||!Number.isSafeInteger(this.origin[2]+z))throw Error('Invalid horizontal origin shift');
        if(!x&&!z)return false;
        const root=this.root.transform.update();
        if(!root.every((v,i)=>v===(i%5===0?1:0))||['render','camera','light','particleSystem','volumeEffect','gaussianSplat','collider','rigidbody','character','audioSource','audioListener'].some(k=>this.root.components.has(k)))throw Error('Floating origin requires identity World root');
        const shift=p=>[p[0]-x,p[1],p[2]-z],transforms=[],targets=[],sleep=[];
        for(const e of this.actants.values()){
            if(e!==this.root&&!anchors?.has(e)&&(!e.parent||e.parent===this.root||anchors?.has(e.parent))){
                const t=e.transform,p=shift(t.position),m=t.matrixOverride;
                if(!p.every(v=>Number.isFinite(Math.fround(v)))||m&&(!Number.isFinite(Math.fround(m[12]-x))||!Number.isFinite(Math.fround(m[14]-z))))throw Error('Origin shift outside transform range');
                transforms.push([t,p]);
                const rb=e.getComponent('rigidbody');if(rb?.sleepPosition)sleep.push([rb,shift(rb.sleepPosition)]);
            }
            for(const type of ['camera','audioListener']){const c=e.getComponent(type);if(c?.target)targets.push([c,shift(c.target)]);}
        }
        for(const [t,p] of transforms){if(t.position.BYTES_PER_ELEMENT===4)t.position=new Float64Array(p);else t.position.set(p);if(t.matrixOverride){if(t.matrixOverride.BYTES_PER_ELEMENT===4)t.matrixOverride=new Float64Array(t.matrixOverride);t.matrixOverride[12]-=x;t.matrixOverride[14]-=z;}t.markDirty();}
        for(const [c,p] of targets)c.target=p;
        for(const [rb,p] of sleep)rb.sleepPosition=p;
        this.origin=Object.freeze([this.origin[0]+x,0,this.origin[2]+z]);this.originShifts++;return true;
    }
    createActant(name = 'Actant', attach = true, identity = null) {
        let guid=identity?.guid;
        if(this.#issuedGuids?.size>=workerIdentityLimit)throw Error('Worker lifetime identity budget exhausted');
        if(guid===undefined){do{guid=newGuid();}while(this.guids.has(guid)||this.#issuedGuids?.has(guid));}
        if(!validGuid(guid))throw Error('Invalid actant GUID');
        if(this.#issuedGuids?.has(guid))throw Error('Worker actant GUID already issued');
        const previous=this.guids.get(guid);
        if(previous&&previous!==identity?.replace)throw Error('Duplicate actant GUID');
        const e = new Actant(this, this.nextId++, name, guid);
        if(previous)e._guidPrevious=previous;
        this.#issuedGuids?.add(guid);
        this.guids.set(guid,e);
        this.actants.set(e.id, e);
        if (attach)
            this.root.addChild(e);
        this.revision++;
        return e;
    }
    register(type, c) {
        if (!this.components.has(type))
            this.components.set(type, new Set());
        this.components.get(type).add(c);
        this.revision++;
    }
    unregister(type, c) {
        this.components.get(type)?.delete(c);
        this.revision++;
    }
    findByTag(...groups){return [...this.actants.values()].filter(e=>!e.destroyed&&e._tags?.has(...groups));}
    *query(type) {
        for (const c of this.components.get(type) || [])
            if (c.enabled && c.actant.active)
                yield c;
    }
    touch() {
        this.componentDataRevision++;
        this.touchRevision++;
        this.revision++;
    }
}
