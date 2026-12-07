// Translational contact solver for primitive dynamic bodies. Normal points B -> A.
// Static-world sweeps are performed by Physics, not duplicated here.
import { SpatialGrid,bounds } from './spatial.js';
import { partShapes } from './compound.js';
import {capsuleDistance} from './casts.js';
import {dot} from '../core/math.js';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const finite=(v,fallback)=>Number.isFinite(v)?v:fallback;
const SLOP=.0005;
export function primitiveContact(a,b,out=null){
    if(a.parts||b.parts){let best=null;for(const x of partShapes(a))for(const y of partShapes(b)){const h=primitiveContact(x,y);if(h&&(!best||h.depth>best.depth))best=h;}return best;}
    if(a.radius!=null||b.radius!=null){
        const forward=a.radius!=null,sphere=forward?a:b,other=forward?b:a;
        const h=capsuleDistance(sphere.center,sphere.radius,0,other,Array.isArray(sphere.center)?out?.capsule:null);
        if(!(h.distance<=0))return null;
        if(!out)return {normal:forward?h.normal:h.normal.map(x=>-x),depth:-h.distance};
        for(let i=0;i<3;i++)out.normal[i]=forward?h.normal[i]:-h.normal[i];out.depth=-h.distance;return out;
    }
    let axis=0,depth=Infinity;
    for(let i=0;i<3;i++){const d=a.half[i]+b.half[i]-Math.abs(a.center[i]-b.center[i]);if(d<0)return null;if(d<depth){depth=d;axis=i;}}
    const normal=out?out.normal:[0,0,0];normal.fill(0);normal[axis]=a.center[axis]<b.center[axis]?-1:1;if(out){out.depth=depth;return out;}return {normal,depth};
}
function applyImpulse(physics,entry,impulse,sign){
    if(!entry.inv)return;
    const v=entry.rb.velocity;
    for(let i=0;i<3;i++)v[i]+=impulse[i]*sign*entry.inv;
    if(entry.grounded&&v[1]<0)v[1]=0;
    if(entry.rb.sleeping&&Math.hypot(...impulse)*entry.inv>.001)physics.wake(entry.c.actant);
}
export class DynamicSolver {
    constructor(){
        this.enabled=true;this.iterations=6;this.grid=new SpatialGrid();
        this.pairs=[];this.candidates=new Set();this.contact={normal:[0,0,0],depth:0,capsule:{h:[0,0,0],q:[0,0,0],d:[0,0,0],normal:[0,0,0],distance:0}};
        this.relative=[0,0,0];this.trial=[0,0,0];this.impulse=[0,0,0];
        this.typedRelative=new Map();
    }
    relativeVelocity(a,b){
        const av=a.rb.velocity,bv=b.rb.velocity;let out=this.relative;
        // Preserve TypedArray.map rounding for callers supplying typed velocities.
        if(!Array.isArray(av)){out=this.typedRelative.get(av.constructor);if(!out){out=new av.constructor(3);this.typedRelative.set(av.constructor,out);}}
        for(let i=0;i<3;i++)out[i]=av[i]-bv[i];return out;
    }
    releaseScratch(){this.pairs.length=0;this.candidates.clear();this.grid.clear();}
    solve(physics,entries){
        const stat=physics.stats;stat.dynamicPairs=0;stat.dynamicContacts=0;stat.dynamicIterations=0;stat.dynamicCandidateTests=0;
        if(!this.enabled||entries.length<2){this.releaseScratch();return;}
        const grid=this.grid,iterations=clamp(Math.floor(finite(this.iterations,6)),1,12);
        const pairs=this.pairs,impulse=this.impulse,trial=this.trial;let pairCount=0;
        try{
            for(let i=0;i<entries.length;i++){const a=entries[i];a.index=i;a.inv=a.blocked?0:1/Math.max(.0001,finite(a.rb.mass,1));a.bounds=bounds(a.s.center,a.s.half,undefined,a.bounds);grid.insert(a);}
            for(const a of entries)for(const b of grid.query(a.bounds,this.candidates)){
                if(b.index<=a.index||a.inv+b.inv===0||!physics.accepts(a.c,b.c))continue;
                stat.dynamicCandidateTests++;const h=primitiveContact(a.s,b.s,this.contact);if(!h)continue;
                // Restitution is computed once from the incoming velocity, not on every iteration.
                const speed=dot(this.relativeVelocity(a,b),h.normal);
                const bounce=Math.min(clamp(finite(a.rb.restitution,0),0,1),clamp(finite(b.rb.restitution,0),0,1));
                const pair=pairs[pairCount]??(pairs[pairCount]={normal:[0,0,0],tangent:[0,0,0]});pairCount++;
                pair.a=a;pair.b=b;for(let i=0;i<3;i++)pair.normal[i]=h.normal[i];
                pair.target=speed<-.5?-speed*bounce:0;pair.impulse=0;pair.tangent.fill(0);
            }
            pairs.length=pairCount;stat.dynamicPairs=pairs.length;stat.dynamicContacts=pairs.length;if(!pairs.length)return;
            for(let k=0;k<iterations;k++){
                stat.dynamicIterations++;
                for(const pair of pairs){const {a,b,normal:n}=pair,sum=a.inv+b.inv;
                    const rv=this.relativeVelocity(a,b);
                    const next=Math.max(0,pair.impulse+(pair.target-dot(rv,n))/sum),j=next-pair.impulse;pair.impulse=next;
                    if(Math.abs(j)>1e-8){
                        for(let i=0;i<3;i++)impulse[i]=n[i]*j;
                        applyImpulse(physics,a,impulse,1);applyImpulse(physics,b,impulse,-1);
                    }
                    const rel=this.relativeVelocity(a,b),vn=dot(rel,n);
                    for(let i=0;i<3;i++)rel[i]=rel[i]-n[i]*vn;
                    const mu=Math.sqrt(clamp(finite(a.rb.friction,.5),0,1)*clamp(finite(b.rb.friction,.5),0,1));
                    for(let i=0;i<3;i++)trial[i]=pair.tangent[i]-rel[i]/sum;
                    const len=Math.hypot(...trial),limit=mu*pair.impulse;
                    if(len>limit&&len>0)for(let i=0;i<3;i++)trial[i]*=limit/len;
                    for(let i=0;i<3;i++){impulse[i]=trial[i]-pair.tangent[i];pair.tangent[i]=trial[i];}
                    if(Math.hypot(...impulse)>1e-8){applyImpulse(physics,a,impulse,1);applyImpulse(physics,b,impulse,-1);}
                    const h=primitiveContact(a.s,b.s,this.contact);if(!h||h.depth<=SLOP)continue;
                    const correction=Math.min(.25,(h.depth-SLOP)*.75)/sum;
                    if(a.inv){for(let i=0;i<3;i++)impulse[i]=h.normal[i]*correction*a.inv;physics.correctDynamic(a,impulse);}
                    if(b.inv){for(let i=0;i<3;i++)impulse[i]=-h.normal[i]*correction*b.inv;physics.correctDynamic(b,impulse);}
                }
            }
        }finally{grid.clear(true);this.candidates.clear();pairs.length=pairCount;for(const pair of pairs){pair.a=null;pair.b=null;}}
    }
}
