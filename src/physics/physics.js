import {vector,freezeSchema} from '../core/settings-schema.js';
// CPU physics, independent of render visibility; static-world collision and queries.
// All gameplay queries are CPU-side, independent of renderer visibility.
import { SpatialGrid,bounds,overlaps } from './spatial.js';
import {sweepBox,sweepCapsule,capsuleDistance} from './casts.js';
import {normalize,add3 as add,dot,cross3,finite3 as validVector,maxAxisScale,lengthExceeds} from '../core/math.js';
import { stepCharacter,characterConfig } from './character.js';
import {rayHeightfield,heightfieldDistance,sweepHeightfieldCapsule,sweepHeightfieldBox} from './heightfield.js';
import {cookTriangleMesh,meshShape} from './triangle-mesh.js';
import { compoundShape,partShapes } from './compound.js';
import { DynamicSolver,primitiveContact } from './dynamic-solver.js';
import { convexShape,rayConvex } from './convex.js';
import { orientedBoxShape,rayOBB,overlapBoxOBB } from './oriented-box.js';
import { JointSolver } from './joints.js';
import {SphereAngular} from './angular.js';
import { PhysicsStreaming } from './streaming.js';
export { CollisionFlags } from './character.js';
export {cookTriangleMesh};
export function physicsGridRangeBytes(physics){
    return (physics?.grid?.orderedRanges?.byteLength??0)+(physics?.solver?.grid?.orderedRanges?.byteLength??0)+(physics?.rayGrid?.orderedRanges?.byteLength??0);
}
const triangleSurface=s=>s.heightfield||s.trimesh;
const staticOnlyCollider=type=>type==='obb'||type==='trimesh'||type==='convex';
const SLEEP_LINEAR_SPEED_THRESHOLD=.03;
const SLEEP_ANGULAR_SPEED_THRESHOLD=.01;
const WAKE_LINEAR_SPEED_THRESHOLD=.01;
const WAKE_ANGULAR_SPEED_THRESHOLD=.01;
const WAKE_DISPLACEMENT_THRESHOLD=.001;
const SLEEP_DELAY_SECONDS=.5;
const defaultHalf=Object.freeze([.5,.5,.5]);
function sleepSupportChanged(guard,collider,support,half){
    return guard.collider!==collider||guard.support!==support
        ||half[0]!==guard.x||half[1]!==guard.y||half[2]!==guard.z;
}
function shape(c,out=null,m=c.actant.transform.updateSimulation()) {
    const center=out?out.center:[0,0,0];
    center[0]=m[12];center[1]=m[13];center[2]=m[14];
    if(c.type==='obb'){
        const rb=c.actant.getComponent('rigidbody');if(rb?.enabled&&rb.type!=='static'||c.actant.getComponent('character')?.enabled)throw Error('OBB collider must be static');
        return orientedBoxShape(m,c.halfExtents);
    }
    if(c.type==='compound')return compoundShape(c.asset,m);
    if(c.type==='trimesh'||c.type==='convex'){
        const rb=c.actant.getComponent('rigidbody');
        if(rb?.enabled&&rb.type!=='static'||c.actant.getComponent('character')?.enabled||c.trigger)throw Error('Triangle mesh colliders must be static and solid');
        if([0,1,2,4,5,6,8,9,10].some((k,i)=>Math.abs(m[k]-([0,4,8].includes(i)?1:0))>1e-6))throw Error('Triangle mesh collider requires translation only; bake rotation/scale into geometry');
        return c.type==='convex'?convexShape(c.asset,center):meshShape(c.asset,center);
    }
    if (c.type === 'sphere') {
        const radius = (c.radius ?? .5) * maxAxisScale(m);
        if(out){out.radius=radius;out.half.fill(radius);return out;}
        return { center, radius, half: [radius, radius, radius] };
    }
    const h = c.halfExtents || defaultHalf,half=out?out.half:[0,0,0],x=h[0],y=h[1],z=h[2];
    half[0]=Math.abs(m[0])*x+Math.abs(m[4])*y+Math.abs(m[8])*z;
    half[1]=Math.abs(m[1])*x+Math.abs(m[5])*y+Math.abs(m[9])*z;
    half[2]=Math.abs(m[2])*x+Math.abs(m[6])*y+Math.abs(m[10])*z;
    if(out){out.radius=undefined;return out;}
    return {center,half};
}
function bodyTriggerOverlap(s,p,other){
    if(other.obb){
        if(!s.parts)return s.radius!=null?capsuleDistance(p,s.radius,0,other).distance<=0:overlapBoxOBB(p,s.half,other);
        return partShapes(s,p).some(part=>part.radius!=null?capsuleDistance(part.center,part.radius,0,other).distance<=0:overlapBoxOBB(part.center,part.half,other));
    }
    return !s.parts||partShapes(s,p).some(part=>!!primitiveContact(part,other));
}
function intersectBox(o, d, s, max) {
    let lo = 0, hi = max, axis = -1, sign = 0;
    for (let i = 0; i < 3; i++) {
        const a = s.center[i] - s.half[i], b = s.center[i] + s.half[i];
        if (Math.abs(d[i]) < 1e-9) {
            if (o[i] < a || o[i] > b)
                return null;
            continue;
        }
        let t1 = (a - o[i]) / d[i], t2 = (b - o[i]) / d[i], n = -1;
        if (t1 > t2) {
            [t1, t2] = [t2, t1];
            n = 1;
        }
        if (t1 > lo) {
            lo = t1;
            axis = i;
            sign = n;
        }
        hi = Math.min(hi, t2);
        if (lo > hi)
            return null;
    }
    const normal = [0, 0, 0];
    if (axis >= 0)
        normal[axis] = sign;
    return { distance: lo, normal };
}
function intersectSphere(o, d, s, max) {
    const q = o.map((v, i) => v - s.center[i]);
    const b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2], c = q.reduce((a, v) => a + v * v, 0) - s.radius * s.radius, disc = b * b - c;
    if (disc < 0)
        return null;
    const distance = c <= 0 ? 0 : -b - Math.sqrt(disc);
    if (distance < 0 || distance > max)
        return null;
    const normal = Array.from(normalize(q.map((v, i) => v + d[i] * distance)));
    return { distance, normal };
}
// Shared by authored codec and Play preflight; runtime callers can still use
// the existing lower-level solver API directly.
export function physicsComponentError(rb,character,collider){
    if(rb?.enabled&&character?.enabled)return 'rigidbody and character cannot both be enabled';
    const dynamic=rb?.enabled&&rb.type==='dynamic';
    if((dynamic||character?.enabled)&&collider?.enabled&&staticOnlyCollider(collider.type))return 'Collider must be static';
    if(dynamic&&rb.angular===true&&(!collider?.enabled||collider.type!=='sphere'||collider.trigger))return 'Angular motion requires a solid sphere collider';
    return null;
}
// Shared by the authoritative step and the bounded compute lane. The
// caller retains the original typed velocity/position rounding semantics.
export function accelerateBody(v,gravity,gravityScale,dt,scratch){
    for(let i=0;i<3;i++)v[i]+=gravity[i]*gravityScale*dt;
    const remain=scratch??v.map(x=>x*dt);
    if(scratch)for(let i=0;i<3;i++)remain[i]=v[i]*dt;
    return remain;
}
export function advanceBody(physics,c,bodyShape,p,v,remain,canSweep,rb,profile=null){
    let grounded=false;
    for(let i=0;i<4&&lengthExceeds(remain,1e-8);i++){
        if(profile&&canSweep)profile.sweepCalls++;
        const best=canSweep?physics.sweepBody(c,bodyShape,p,remain,physics.bestSweep):null;
        if(!best){for(let j=0;j<3;j++)p[j]+=remain[j]*1;break;}
        for(let j=0;j<3;j++)p[j]+=remain[j]*best.fraction;
        const n=best.normal,inward=dot(v,n);if(n[1]>.5)grounded=true;
        if(inward<0){const bounce=Math.abs(inward)<.15?0:Math.max(0,Math.min(1,rb.restitution??0));for(let j=0;j<3;j++)v[j]-=(1+bounce)*inward*n[j];}
        for(let j=0;j<3;j++)remain[j]*=1-best.fraction;
        const into=dot(remain,n);if(into<0)for(let j=0;j<3;j++)remain[j]+=n[j]*-into;
    }
    return grounded;
}
export class Physics {
    constructor(world,{autoSleep=false}={}) {
        this.world = world;
        this.autoSleep=!!autoSleep;this.autoSleepState=this.autoSleep?new WeakMap():null;
        this.gravity = physicsFields.gravity.value.slice();
        this.grid=new SpatialGrid();
        this.staticCache=new Map();this.staticTriggerCount=0;
        this.dynamicQueryColliders=[];
        this.queryStats={staticCandidates:0,dynamicCandidates:0,streamedCandidates:0};
        this.indexRevision=-1;
        this.indexGeneration=0;
        this.lastStepIndexGeneration=-1;
        this.streaming=new PhysicsStreaming(world);this.solver=new DynamicSolver();this.jointSolver=new JointSolver();this.angular=new SphereAngular();
        this.triggerPairs=new Map();this.triggerEvents=[];this.stats={};
        // Step-owned scratch; public queries and trigger events retain independent results.
        this.stepBodies=[];this.stepCharacters=[];this.stepJoints=[];this.characterAnchors=[];
        this.dynamicEntries=[];this.entryPool=[];
        this.stepPosition=[0,0,0];this.stepRemain=[0,0,0];
        this.stepFloat32=new Float32Array(3);this.stepFloat64=new Float64Array(3);
        this.candidateScratch=new Set();this.streamCandidates=new Set();
        this.candidateBounds={min:[0,0,0],max:[0,0,0]};this.motionBounds={min:[0,0,0],max:[0,0,0]};
        this.sweepHit={normal:[0,0,0],fraction:0};this.bestSweep={normal:[0,0,0],fraction:0};
        this.indexScratch=new Map();this.rayGrid=null;this.rayRoster=[];this.rayRevision=-1;this.raySource=null;this.profileSteps=false;
    }
    // The existing solver integrates local TRS as world-space coordinates. An
    // identity authored container is safe; moving/transformed ancestors are not.
    supportsMotion(actant){
        const parent=actant.parent;
        return !!parent&&!actant.transform.matrixOverride&&this.supportsMotionParent(parent);
    }
    supportsMotionParent(parent){
        if(parent===this.world.root)return true;
        for(let p=parent;p&&p!==this.world.root;p=p.parent){
            const rb=p.components.get('rigidbody');
            if(rb?.enabled&&rb.type==='dynamic'||p.components.get('character')?.enabled)return false;
        }
        const t=parent.transform,m=t.dirty?t.updateSimulation():t.world;
        return m[0]===1&&m[1]===0&&m[2]===0&&m[3]===0&&
            m[4]===0&&m[5]===1&&m[6]===0&&m[7]===0&&
            m[8]===0&&m[9]===0&&m[10]===1&&m[11]===0&&
            m[12]===0&&m[13]===0&&m[14]===0&&m[15]===1;
    }
    // Preflight for authored gameplay: a valid document can still have a
    // transformed parent unsupported by this solver. Fail before the first tick.
    validateGameplay(root){
        for(const type of ['rigidbody','character'])for(const c of this.world.query(type)){
            const e=c.actant;let p=e;while(p&&p!==root)p=p.parent;if(!p)continue;
            const rb=e.getComponent('rigidbody'),character=e.getComponent('character'),collider=e.getComponent('collider');
            const error=physicsComponentError(rb,character,collider);if(error)throw Error(e.name+': '+error);
            if((type==='character'||c.type==='dynamic')&&!this.supportsMotion(e))throw Error(e.name+': Physics requires local TRS and an identity, non-moving parent');
        }
    }
    // Scene replacement is not a simulation tick. Release dead references without
    // emitting gameplay exit events or rebuilding collision shapes in edit mode.
    releaseDestroyed(){
        this.clearRayIndex();
        const dead=p=>p.actant.destroyed||p.trigger.destroyed;
        for(const [key,p] of this.triggerPairs)if(dead(p))this.triggerPairs.delete(key);
        if(this.nextPairs&&this.nextPairs!==this.triggerPairs)for(const [key,p] of this.nextPairs)if(dead(p))this.nextPairs.delete(key);
        this.triggerEvents=this.triggerEvents.filter(p=>!dead(p));
        let invalid=this.dynamicQueryColliders.some(c=>c.actant.destroyed);
        if(!invalid)for(const c of this.staticCache.keys())if(c.actant.destroyed){invalid=true;break;}
        if(invalid){
            this.grid.clear();this.staticCache.clear();this.staticTriggerCount=0;this.dynamicQueryColliders.length=0;this.indexRevision=-1;
            if(!this.dynamicEntries.length){this.entryPool.length=0;this.solver.releaseScratch();}
        }
    }
    refreshIndex(){
        const structural=this.indexRevision!==this.world.revision;
        let changed=structural,dynamicCount=0;
        const next=this.indexScratch,previous=this.dynamicQueryColliders;
        let dynamic=previous;
        next.clear();
        try{
            // Native registry traversal avoids a generator round trip for each collider.
            for(const c of this.world.components.get('collider')??[]){
                const a=c.actant;
                if(!c.enabled||!a.active)continue;
                const rb=a.components.get('rigidbody');
                if(rb?.enabled&&rb.type!=='static'||a.components.get('character')?.enabled){
                    if(staticOnlyCollider(c.type))throw Error('Collider must be static: '+c.type);
                    if(dynamic[dynamicCount]!==c){
                        if(dynamic===previous)dynamic=previous.slice(0,dynamicCount);
                        dynamic[dynamicCount]=c;
                    }
                    dynamicCount++;continue;
                }
                const t=a.transform,m=t.dirty?t.updateSimulation():t.world,version=t.simulationVersion,old=this.staticCache.get(c);
                // Component edits should use updateComponent; transform edits use setters.
                if(!structural&&old?.version===version){if(old.trigger!==!!c.trigger){old.trigger=!!c.trigger;changed=true;}next.set(c,old);continue;}
                const s=shape(c,null,m);next.set(c,{c,s,version,trigger:!!c.trigger,bounds:bounds(s.center,s.half)});changed=true;
            }
            // Public query iterators can survive nested queries; replace only on change.
            this.dynamicQueryColliders=dynamicCount===dynamic.length?dynamic:dynamic.slice(0,dynamicCount);
            if(next.size!==this.staticCache.size)changed=true;
            if(changed){
                this.grid.clear();this.staticTriggerCount=0;
                for(const e of next.values()){
                    if(e.c.trigger)this.staticTriggerCount++;
                    if(e.s.parts)for(const s of partShapes(e.s))this.grid.insert({c:e.c,s,bounds:bounds(s.center,s.half)});
                    else this.grid.insert(e);
                }
                this.indexScratch=this.staticCache;this.staticCache=next;
                this.indexRevision=this.world.revision;this.indexGeneration++;
            }
            return changed;
        }finally{this.indexScratch.clear();}
    }
    candidates(p,h,d,reuse=false){
        const stream=this.streaming;
        if(stream.origin!==this.world.origin)stream.syncOrigin();
        const b=bounds(p,h,d,reuse?this.candidateBounds:null),list=this.grid.query(b,reuse?this.candidateScratch:null,-1,reuse&&!stream.enabled);
        if(!stream.enabled)return list;
        if(!reuse)return [...list,...this.streaming.grid.query(b)];
        for(const e of this.streaming.grid.query(b,this.streamCandidates))list.add(e);
        this.streamCandidates.clear();return list;
    }
    accepts(c,other){return other.actant!==c.actant&&!!((c.mask??0xffffffff)&(other.layer??1))&&!!((other.mask??0xffffffff)&(c.layer??1));}
    castCharacter(c,cfg,p,d){let best=null;const h=[cfg.radius+cfg.skin,cfg.height/2+cfg.skin,cfg.radius+cfg.skin];
        for(const e of this.candidates(p,h,d)){
            if(e.c.trigger||!this.accepts(c,e.c))continue;
            this.stats.narrowTests++;
            const hit=(triangleSurface(e.s)?sweepHeightfieldCapsule:sweepCapsule)(p,cfg.radius,cfg.segment,d,e.s,cfg.skin);
            if(hit&&(!best||hit.fraction<best.fraction))best=hit;
        }
        return best;
    }
    characterOverlap(c,cfg,p){let best=null;const h=[cfg.radius+cfg.skin,cfg.height/2+cfg.skin,cfg.radius+cfg.skin];
        for(const e of this.candidates(p,h,[0,0,0])){
            if(e.c.trigger||!this.accepts(c,e.c))continue;
            const hit=(triangleSurface(e.s)?heightfieldDistance:capsuleDistance)(p,cfg.radius,cfg.segment,e.s,cfg.skin);
            if(hit.distance<cfg.skin-1e-6&&(!best||hit.distance<best.distance))best=hit;
        }
        return best;
    }
    setCharacterMove(actant,x,z){
        const c=actant.getComponent('character');
        if(!c)throw Error('Missing character component');
        if(!Number.isFinite(x)||!Number.isFinite(z))throw Error('Invalid movement');
        c.moveInput=[x,z];
    }
    jump(actant){const c=actant.getComponent('character');if(!c)throw Error('Missing character component');c.jumpRequested=true;}
    wake(actant){const rb=actant.getComponent('rigidbody');if(rb){rb.sleeping=false;rb.sleepTime=0;this.autoSleepState?.delete(rb);}}
    preserveTriggers(actant){for(const [key,pair] of this.triggerPairs)if(pair.actant===actant)this.nextPairs.set(key,pair);}
    trackTriggers(c,p,h,precise=null,bodyShape=null){
        const candidates=bodyShape?this.candidates(p,h,undefined,true):this.candidates(p,h,[0,0,0]);
        try{for(const e of candidates){
        if(!e.c.trigger||!this.accepts(c,e.c)||precise&&!precise(e.s)||bodyShape&&!bodyTriggerOverlap(bodyShape,p,e.s))continue;
        const key=`${c.actant.id}:${e.c.actant.id}`,pair={actant:c.actant,trigger:e.c.actant};if(this.nextPairs.has(key))continue;this.nextPairs.set(key,pair);
        this.triggerEvents.push({...pair,type:this.triggerPairs.has(key)?'stay':'enter'});
        }}finally{if(bodyShape)this.candidateScratch.clear();}
    }
    clearRayIndex(){this.rayGrid?.clear();this.rayRoster.length=0;this.rayRevision=-1;this.raySource=null;}
    boundedRayCandidates(b){
        const roster=this.dynamicQueryColliders,previous=this.rayRoster;
        // refreshIndex replaces the roster only when identities or order change.
        const structural=this.rayRevision!==this.world.revision||this.raySource!==roster;
        if(structural)this.clearRayIndex();
        const grid=this.rayGrid??(this.rayGrid=new SpatialGrid(this.grid.cellSize,16));
        let rebuild=structural;
        for(let i=0;i<roster.length;i++){
            const c=roster[i],t=c.actant.transform,p=previous[i],h=c.halfExtents??defaultHalf;
            if(p&&!t.dirty&&p.version===t.simulationVersion&&p.type===c.type&&p.radius===c.radius&&p.asset===c.asset&&p.x===h[0]&&p.y===h[1]&&p.z===h[2])continue;
            const s=shape(c),parts=[];
            for(const part of partShapes(s))parts.push({c,s:part,bounds:bounds(part.center,part.half)});
            if(!p||parts.length!==p.parts.length)rebuild=true;
            if(!rebuild)for(let j=0;j<parts.length;j++){
                const part=parts[j],index=p.parts[j].index;part.index=index;grid.updateOrdered(index,part);
            }
            previous[i]={version:t.simulationVersion,type:c.type,radius:c.radius,asset:c.asset,x:h[0],y:h[1],z:h[2],parts};
        }
        if(rebuild){
            const entries=[];
            // Structural changes already emptied the index above; a changed part
            // count also needs a fresh ordered layout.
            if(!structural)grid.clear();
            for(const p of previous)for(const part of p.parts){part.index=entries.length;entries.push(part);}
            grid.syncOrdered(entries);this.rayRevision=this.world.revision;this.raySource=roster;
        }
        if(grid.freeCells.length>grid.cells.size)grid.freeCells.length=grid.cells.size;
        const hits=[...grid.query(b)];
        if(hits.length>1)hits.sort((a,b)=>a.index-b.index);
        return hits;
    }
    *queryShapes(b=null,indexedRay=false){
        // Refresh before public queries so moving/disabling colliders between ticks is safe.
        this.streaming.syncOrigin();this.refreshIndex();const stat=this.queryStats={staticCandidates:0,dynamicCandidates:0,streamedCandidates:0};
        for(const entry of b?this.grid.query(b):this.grid.entries){stat.staticCandidates++;yield entry;}
        // Reuse one candidate record for rejected primitive shapes. A yielded
        // shape owns its storage, so nested/retained public queries remain safe.
        if(indexedRay&&b){for(const entry of this.boundedRayCandidates(b)){stat.dynamicCandidates++;yield entry;}}
        else {
        let scratch={center:[0,0,0],half:[0,0,0]};const queryBounds={min:[0,0,0],max:[0,0,0]};
        for(const c of this.dynamicQueryColliders){
            const s=shape(c,scratch);if(b&&!overlaps(b,bounds(s.center,s.half,undefined,queryBounds)))continue;
            if(s===scratch){if(s.radius===undefined)delete s.radius;scratch={center:[0,0,0],half:[0,0,0]};}
            for(const part of partShapes(s)){if(b&&s.parts&&!overlaps(b,bounds(part.center,part.half)))continue;stat.dynamicCandidates++;yield {c,s:part};}
        }
        }
        if(this.streaming.enabled)for(const entry of b?this.streaming.grid.query(b):this.streaming.grid.entries){stat.streamedCandidates++;yield entry;}
    }
    *#sphereHits(origin,radius,direction,{maxDistance=1000,layerMask=0xffffffff,exclude=null,includeTriggers=false,filter=null}={}){
        if(!Number.isFinite(radius)||radius<0||!Number.isFinite(maxDistance)||maxDistance<0||Math.hypot(...direction)<1e-9)return;
        const d=Array.from(normalize(direction)),delta=d.map(v=>v*maxDistance);
        for(const {c,s} of this.queryShapes(bounds(origin,[radius,radius,radius],delta))){
            if(c.actant===exclude||(!includeTriggers&&c.trigger)||!((c.layer??1)&layerMask)||filter&&!filter(c.actant))continue;
            const initial=(triangleSurface(s)?heightfieldDistance:capsuleDistance)(origin,radius,0,s);
            const h=initial.distance<=0?{fraction:0,normal:initial.normal}:(triangleSurface(s)?sweepHeightfieldCapsule:sweepCapsule)(origin,radius,0,delta,s);
            if(h){
                const distance=h.fraction*maxDistance,center=add(origin,d,distance);
                yield {distance,normal:h.normal,point:add(center,h.normal,-radius),center,actant:c.actant,collider:c,...(s.partIndex!==undefined?{partIndex:s.partIndex}:{})};
            }
        }
    }
    sphereCastAll(origin,radius,direction,options){return [...this.#sphereHits(origin,radius,direction,options)].sort((a,b)=>a.distance-b.distance);}
    sphereCast(origin,radius,direction,options){
        let nearest=null;
        for(const hit of this.#sphereHits(origin,radius,direction,options)){if(!nearest||hit.distance<nearest.distance)nearest=hit;if(nearest.distance===0)break;}
        return nearest;
    }
    *#rayHits(origin, direction, { maxDistance = Infinity, layerMask = 0xffffffff, exclude = null, includeTriggers = false } = {}) {
        if (Math.hypot(...direction) < 1e-9 || maxDistance < 0)
            return;
        const d = normalize(direction);
        for (const {c,s} of this.queryShapes(Number.isFinite(maxDistance)?bounds(Array.from(origin),[0,0,0],Array.from(d,v=>v*maxDistance)):null,true)) {
            if (c.actant === exclude || (!includeTriggers && c.trigger) || !((c.layer ?? 1) & layerMask))
                continue;
            const h = s.convex ? rayConvex(origin,d,s,maxDistance) : triangleSurface(s) ? rayHeightfield(origin,d,s,maxDistance) : s.obb ? rayOBB(origin,d,s,maxDistance) : s.radius!=null ? intersectSphere(origin, d, s, maxDistance) : intersectBox(origin, d, s, maxDistance);
            if (h)
                yield { ...h, actant: c.actant, collider: c, ...(s.partIndex!==undefined?{partIndex:s.partIndex}:{}), point: Array.from(origin, (v, i) => v + d[i] * h.distance) };
        }
    }
    raycastAll(origin,direction,options){return [...this.#rayHits(origin,direction,options)].sort((a,b)=>a.distance-b.distance);}
    raycast(origin, direction, options) {
        let nearest=null;
        for(const hit of this.#rayHits(origin,direction,options))if(!nearest||hit.distance<nearest.distance)nearest=hit;
        return nearest;
    }
    sweepBody(c,s,p,delta,out=null){
        let best=null;
        const candidates=this.candidates(p,s.half,delta,true);
        try{
            if(candidates.size===0||candidates.length===0)return null;
            const parts=s.parts?partShapes(s,p).map(part=>({part,b:bounds(part.center,part.half,delta)})):null;
            for(const other of candidates){
            if(other.c.trigger||!this.accepts(c,other.c))continue;
            if(!parts){
                this.stats.narrowTests++;
                const hit=other.s.obb&&s.radius!=null?sweepCapsule(p,s.radius,0,delta,other.s):other.s.convex&&s.radius!=null?sweepHeightfieldCapsule(p,s.radius,0,delta,other.s):triangleSurface(other.s)?sweepHeightfieldBox(p,s.half,delta,other.s):sweepBox(p,s.half,delta,other.s,out?(best?this.sweepHit:out):null);
                if(hit&&(!best||hit.fraction<best.fraction)){
                    if(out&&hit!==out){out.fraction=hit.fraction;for(let i=0;i<3;i++)out.normal[i]=hit.normal[i];best=out;}
                    else best=hit;
                }
                continue;
            }
            for(const {part,b} of parts){
                if(!overlaps(b,other.bounds))continue;
                // Compound sphere children use rounded sweeps; box children retain the engine's AABB convention.
                this.stats.narrowTests++;
                const hit=part.radius!=null?(triangleSurface(other.s)?sweepHeightfieldCapsule:sweepCapsule)(part.center,part.radius,0,delta,other.s):(triangleSurface(other.s)?sweepHeightfieldBox:sweepBox)(part.center,part.half,delta,other.s);
                if(hit&&(!best||hit.fraction<best.fraction))best=hit;
            }
        }return best;}finally{if(candidates===this.candidateScratch)this.candidateScratch.clear();}
    }
    trackBodyTriggers(c,s,p){
        this.trackTriggers(c,p,s.half,null,s);
    }
    // Clamp solver corrections against static geometry and missing streamed regions.
    correctDynamic(entry,delta){
        const {c,s}=entry,p=s.center,half=s.half;
        if(this.streaming.enabled&&!this.streaming.ready(bounds(p,half,delta,this.motionBounds)))return;
        const fraction=(this.grid.entries.length||this.streaming.enabled?this.sweepBody(c,s,p,delta,this.bestSweep)?.fraction:undefined)??1;
        if(fraction<=0)return;
        c.actant.transform.setPosition(p[0]+delta[0]*fraction,p[1]+delta[1]*fraction,p[2]+delta[2]*fraction);
        const position=c.actant.transform.position;
        if(s.center[0]!==position[0]||s.center[1]!==position[1]||s.center[2]!==position[2])entry.motionVersion++;
        for(let i=0;i<3;i++)s.center[i]=position[i];
        if(entry.rb.sleeping&&Math.hypot(...delta)*fraction>WAKE_DISPLACEMENT_THRESHOLD)this.wake(c.actant);
    }
    angularBody(actant){
        const rb=actant.getComponent('rigidbody'),c=actant.getComponent('collider');
        if(actant.world!==this.world||!actant.active||!this.supportsMotion(actant)||!rb?.enabled||rb.type!=='dynamic'||rb.angular!==true||!c?.enabled||c.type!=='sphere'||c.trigger||actant.getComponent('character')?.enabled)throw Error('Angular motion requires an opted-in dynamic sphere');
        const radius=shape(c).radius;
        if(!(radius>0&&Number.isFinite(radius)))throw Error('Invalid sphere radius');
        return {rb,radius};
    }
    applyTorque(actant,torque){const {rb,radius}=this.angularBody(actant);this.angular.apply(rb,radius,torque,false);this.wake(actant);}
    applyAngularImpulse(actant,impulse){const {rb,radius}=this.angularBody(actant);this.angular.apply(rb,radius,impulse,true);this.wake(actant);}
    // Apply a world-space impulse to an opted-in sphere at a world-space point.
    applyImpulseAtPoint(actant,impulse,point){
        if(!validVector(impulse)||!validVector(point))throw Error('Invalid point impulse');
        const {rb,radius}=this.angularBody(actant),mass=Number.isFinite(rb.mass)?Math.max(.0001,rb.mass):1,center=actant.transform.position;
        const v=rb.velocity??(rb.velocity=[0,0,0]);for(let i=0;i<3;i++)v[i]+=impulse[i]/mass;
        this.angular.apply(rb,radius,cross3(Array.from(point,(x,i)=>x-center[i]),impulse),true);this.wake(actant);
    }
    stepCharactersWithInput(chars,stream,dt,readPlayerInput,cameraRelativeMove){
        let controls,relativeControls;
        for(const c of chars){if(!this.supportsMotion(c.actant)||c.actant.getComponent('rigidbody')?.enabled)continue;this.stats.characters++;
            const player=c.playerInput===true&&!c.actant.getComponent('npc')?.enabled&&readPlayerInput;
            if(player)controls??=readPlayerInput();
            if(stream.enabled){const cfg=characterConfig(c),p=Array.from(c.actant.transform.position),pad=cfg.radius+cfg.skin+cfg.radius*4+Math.abs(c.speed??4)*dt*4;
                if(!stream.ready(bounds(p,[pad,cfg.height,pad]))){stream.blockedActors++;this.preserveTriggers(c.actant);continue;}}
            if(player){
                const move=c.cameraRelative===true&&cameraRelativeMove
                    ? (relativeControls??=cameraRelativeMove(controls.x,controls.z)) : controls;
                this.setCharacterMove(c.actant,move.x,move.z);if(controls.jump)this.jump(c.actant);
            }
            stepCharacter(this,c,dt);}
    }
    canAutoSleep(rb,c,entry,autoSupport){
        return !!autoSupport&&rb.allowSleep===undefined&&!!entry&&!rb.angular
            &&(c.type==='box'||c.type==='sphere')&&(rb.gravityScale??1)>0
            &&(rb.restitution??0)===0&&this.accepts(c,autoSupport);
    }
    step(dt, readPlayerInput, cameraRelativeMove, presentation=null, frame=-1) {
        if(!Number.isFinite(dt)||dt<=0)return;
        if(this.rayRevision!==this.world.revision)this.clearRayIndex();
        this.parallelContacts?.maintain(this.stats.dynamicContacts);
        const start=performance.now();
        this.stats={
            staticColliders:0,
            gridCells:0,
            largeColliders:0,
            dynamicBodies:0,
            sleepingBodies:0,
            characters:0,
            narrowTests:0,
            indexRebuilt:false,
            stepMs:0,
            dynamicPairs:0,
            dynamicContacts:0,
            dynamicIterations:0,
            dynamicCandidateTests:0,
            joints:0,
            jointIterations:0,
            jointMaxError:0,
            jointsSkipped:0,
            angularBodies:0
        };
        this.triggerEvents=[];this.nextPairs=new Map();
        const detailed=this.profileSteps&&this.profileSteps!=='coarse';
        const profile=this.profileSteps?{
            indexMs:0,
            integrateMs:0,
            ...(detailed?{integrateSetupMs:0,integrateSweepMs:0,integrateCommitMs:0,integrateOtherMs:0,sweepCalls:0}:{}),
            broadPhaseMs:0,
            contactBuildMs:0,
            solveMs:0,
            jointMs:0,
            finishMs:0,
            gridUpdates:0,
            gridCells:0,
            gridRangeBytes:0,
            reusedPairs:0,
            reusedBroadPhase:0,
            phaseStart:start
        }:null;
        const bodies=this.stepBodies,chars=this.stepCharacters,joints=this.stepJoints,anchors=this.characterAnchors,dynamic=this.dynamicEntries;
        let used=0,captureMs=0,motion=null;
        try{
            for(const c of this.world.query('rigidbody'))if(c.type==='dynamic')bodies.push(c);
            for(const c of this.world.query('character')){chars.push(c);anchors.push(c.actant);}
            if(this.world.components.get('joint')?.size)for(const c of this.world.query('joint'))joints.push(c);
            // Capture all endpoints before any actor moves, using the same roster.
            // Keep the historical isolated step timing exclusive of capture.
            if(presentation){const before=performance.now();presentation.capture(this,frame,bodies,chars);captureMs=performance.now()-before;}
            const stream=this.streaming,oldStream=stream.revision;stream.update(anchors);
            if(bodies.length||chars.length){
                this.refreshIndex();
                const rebuilt=this.indexGeneration!==this.lastStepIndexGeneration;
                this.lastStepIndexGeneration=this.indexGeneration;
                this.stats.indexRebuilt=rebuilt;
                this.stats.staticColliders=this.grid.entries.length+stream.grid.entries.length;
                this.stats.gridCells=this.grid.cells.size;
                this.stats.largeColliders=this.grid.large.length;
                if(this.rayRoster.length&&this.raySource!==this.dynamicQueryColliders)this.clearRayIndex();
                if(profile){profile.indexMs=performance.now()-start-captureMs;profile.phaseStart=performance.now();}
                motion=!profile&&this.parallelContacts?.motionCandidate(bodies.length)?this.parallelContacts.beginMotion(this,bodies,dt,(rb,index)=>{
                    const slot=this.entryPool[index]??(this.entryPool[index]={primitive:{center:[0,0,0],half:[0,0,0]},bounds:{min:[0,0,0],max:[0,0,0]}});
                    const t=rb.actant.transform;return shape(rb.actant.components.get('collider'),slot.primitive,t.dirty?t.updateSimulation():t.world);
                }):null;
                // Implicit sleep only on a single, solid static box support with
                // vertical gravity and no joints/streaming. Other authored bodies
                // retain the original explicit allowSleep contract.
                const support=this.autoSleep&&!joints.length&&!stream.enabled&&this.grid.entries.length===1&&this.gravity[0]===0&&this.gravity[1]<0&&this.gravity[2]===0?this.grid.entries[0].c:null;
                const autoSupport=support?.type==='box'&&!support.trigger?support:null;
                let bodyIndex=-1;
                for(const rb of bodies){
                    bodyIndex++;
                    if(motion&&bodyIndex===motion.start)this.parallelContacts.finishMotion(this,motion);
                    let bodyStart=detailed?performance.now():0;
                    const e=rb.actant;if(!this.supportsMotion(e)||e.components.get('character')?.enabled)continue;
                    const t=e.transform,c=e.components.get('collider'),position=t.position;
                    this.stats.dynamicBodies++;const v=rb.velocity??(rb.velocity=[0,0,0]),p=this.stepPosition;
                    p[0]=position[0];p[1]=position[1];p[2]=position[2];
                    let slot=null;
                    if(c?.enabled){slot=this.entryPool[used]??(this.entryPool[used]={primitive:{center:[0,0,0],half:[0,0,0]},bounds:{min:[0,0,0],max:[0,0,0]}});used++;}
                    const bodyShape=slot?(motion?.remoteReady&&bodyIndex>=motion.start?slot.primitive:shape(c,slot.primitive,t.dirty?t.updateSimulation():t.world)):null,half=bodyShape?.half??null;
                    const entry=bodyShape&&!c.trigger?slot:null;
                    if(entry){entry.c=c;entry.rb=rb;entry.s=bodyShape;entry.grounded=false;entry.blocked=false;}
                    if(entry)dynamic.push(entry);
                    if(detailed){const now=performance.now();profile.integrateSetupMs+=now-bodyStart;bodyStart=now;}
                    const automatic=this.canAutoSleep(rb,c,entry,autoSupport);
                    // Keep sleeping bodies in the contact/trigger roster. Wake if
                    // support, geometry, filters, velocity or authored policy change.
                    const guard=rb.sleeping?this.autoSleepState?.get(rb):null;
                    if(rb.sleeping&&(rb.allowSleep===false||rebuilt||oldStream!==stream.revision||Math.hypot(...v)>WAKE_LINEAR_SPEED_THRESHOLD||!rb.sleepPosition?.every((x,i)=>x===p[i])||guard&&(!automatic||sleepSupportChanged(guard,c,autoSupport,half))))this.wake(e);
                    const velocityScratch=Array.isArray(v)?this.stepRemain:v.constructor===Float32Array&&v.length===3?this.stepFloat32:v.constructor===Float64Array&&v.length===3?this.stepFloat64:null;
                    if(stream.enabled&&half){
                        const gravityScale=rb.gravityScale??1,delta=velocityScratch??v.map((x,i)=>(x+this.gravity[i]*gravityScale*dt)*dt);
                        if(velocityScratch)for(let i=0;i<3;i++)delta[i]=(v[i]+this.gravity[i]*gravityScale*dt)*dt;
                        if(!stream.ready(bounds(p,half,delta,this.motionBounds))){
                            stream.blockedActors++;
                            this.preserveTriggers(e);
                            if(entry)entry.blocked=true;
                            continue;
                        }
                    }
                    if(rb.angular===true&&entry&&c.type==='sphere'&&bodyShape.radius>0&&Number.isFinite(bodyShape.radius)){
                        this.stats.angularBodies++;
                        this.angular.step(rb,bodyShape.radius,dt);
                        if(Math.hypot(...rb.angularVelocity)>WAKE_ANGULAR_SPEED_THRESHOLD&&rb.sleeping)this.wake(e);
                    }
                    if(rb.sleeping){this.stats.sleepingBodies++;if(entry)entry.grounded=true;else if(half)this.trackBodyTriggers(c,bodyShape,p);continue;}
                    let grounded;
                    if(motion?.remoteReady&&bodyIndex>=motion.start){
                        grounded=this.parallelContacts.readMotion(motion,bodyIndex,p,v);
                    }else{
                        const remain=accelerateBody(v,this.gravity,rb.gravityScale??1,dt,velocityScratch);
                        if(detailed){const now=performance.now();profile.integrateOtherMs+=now-bodyStart;bodyStart=now;}
                        const canSweep=half&&!c.trigger&&(this.grid.entries.length||stream.enabled);
                        grounded=advanceBody(this,c,bodyShape,p,v,remain,canSweep,rb,detailed?profile:null);
                    }
                    if(detailed){const now=performance.now();profile.integrateSweepMs+=now-bodyStart;bodyStart=now;}
                    t.setPosition(p[0],p[1],p[2]);
                    if((rb.allowSleep===true||automatic)&&grounded&&Math.hypot(...v)<SLEEP_LINEAR_SPEED_THRESHOLD&&(!(rb.angular===true&&c?.type==='sphere')||Math.hypot(...(rb.angularVelocity??[0,0,0]))<SLEEP_ANGULAR_SPEED_THRESHOLD)){
                        rb.sleepTime=(rb.sleepTime??0)+dt;
                        if(rb.sleepTime>SLEEP_DELAY_SECONDS){
                            rb.sleeping=true;
                            rb.sleepPosition=Array.from(t.position);
                            if(automatic)this.autoSleepState.set(rb,{collider:c,support:autoSupport,x:half[0],y:half[1],z:half[2]});
                            v.fill(0);
                        }
                    }else rb.sleepTime=0;
                    if(entry){
                        const center=bodyShape.center,position=t.position;
                        center[0]=position[0];
                        center[1]=position[1];
                        center[2]=position[2];
                        entry.grounded=grounded;
                    }else if(half)this.trackBodyTriggers(c,bodyShape,p);
                    if(detailed)profile.integrateCommitMs+=performance.now()-bodyStart;
                }
                if(motion)this.parallelContacts.recordMotion(motion);
                if(profile){profile.integrateMs=performance.now()-profile.phaseStart;profile.phaseStart=performance.now();}
                this.solver.solve(this,dynamic,profile,joints);
                if(profile)profile.phaseStart=performance.now();
                this.jointSolver.solve(this,dynamic,joints,dt);
                if(profile){profile.jointMs=performance.now()-profile.phaseStart;profile.phaseStart=performance.now();}
                // Recheck after movement and solving, including observer flag edits.
                if(this.staticTriggerCount>0||(stream.enabled&&stream.grid.entries.some(e=>e.c.trigger)))for(const entry of dynamic)if(!entry.blocked)this.trackBodyTriggers(entry.c,entry.s,entry.s.center);
                this.stepCharactersWithInput(chars,stream,dt,readPlayerInput,cameraRelativeMove);
            }else this.solver.releaseScratch();
            for(const [key,pair] of this.triggerPairs)if(!this.nextPairs.has(key))this.triggerEvents.push({...pair,type:'exit'});
            this.triggerPairs=this.nextPairs;
            this.stats.streaming=stream.report();
            this.stats.triggerEvents=this.triggerEvents.length;
            this.stats.stepMs=performance.now()-start-captureMs;
            if(profile){
                profile.finishMs=performance.now()-profile.phaseStart;
                delete profile.phaseStart;
                this.stats.phases=profile;
            }
        }finally{
            if(motion?.data){this.parallelContacts.close();motion.data=null;}
            bodies.length=chars.length=joints.length=anchors.length=dynamic.length=0;
            this.entryPool.length=used;for(const entry of this.entryPool){entry.c=null;entry.rb=null;entry.s=null;}
            this.candidateScratch.clear();this.streamCandidates.clear();
            this.indexScratch.clear();
        }
    }
}

export const physicsFields=freezeSchema({gravity:vector([0,-9.81,0])});
