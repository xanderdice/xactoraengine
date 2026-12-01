// Translational contact solver for primitive dynamic bodies. Normal points B -> A.
// Static-world sweeps are performed by Physics, not duplicated here.
import { SpatialGrid,bounds } from './spatial.js';
import { partShapes } from './compound.js';
import {capsuleDistance} from './casts.js';
import {dot} from '../core/math.js';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const finite=(v,fallback)=>Number.isFinite(v)?v:fallback;
const SLOP=.0005;
export function primitiveContact(a,b){
    if(a.parts||b.parts){let best=null;for(const x of partShapes(a))for(const y of partShapes(b)){const h=primitiveContact(x,y);if(h&&(!best||h.depth>best.depth))best=h;}return best;}
    if(a.radius!=null){const h=capsuleDistance(a.center,a.radius,0,b);return h.distance<=0?{normal:h.normal,depth:-h.distance}:null;}
    if(b.radius!=null){const h=capsuleDistance(b.center,b.radius,0,a);return h.distance<=0?{normal:h.normal.map(x=>-x),depth:-h.distance}:null;}
    let axis=0,depth=Infinity;
    for(let i=0;i<3;i++){const d=a.half[i]+b.half[i]-Math.abs(a.center[i]-b.center[i]);if(d<0)return null;if(d<depth){depth=d;axis=i;}}
    const normal=[0,0,0];normal[axis]=a.center[axis]<b.center[axis]?-1:1;return {normal,depth};
}
function applyImpulse(physics,entry,impulse,sign){
    if(!entry.inv)return;
    const v=entry.rb.velocity;
    for(let i=0;i<3;i++)v[i]+=impulse[i]*sign*entry.inv;
    if(entry.grounded&&v[1]<0)v[1]=0;
    if(entry.rb.sleeping&&Math.hypot(...impulse)*entry.inv>.001)physics.wake(entry.c.actant);
}
export class DynamicSolver {
    constructor(){this.enabled=true;this.iterations=6;this.grid=new SpatialGrid();}
    solve(physics,entries){
        const stat=physics.stats;stat.dynamicPairs=0;stat.dynamicContacts=0;stat.dynamicIterations=0;stat.dynamicCandidateTests=0;
        if(!this.enabled||entries.length<2)return;
        const grid=this.grid,iterations=clamp(Math.floor(finite(this.iterations,6)),1,12);
        const pairs=[];grid.clear();
        try{
            for(let i=0;i<entries.length;i++){const a=entries[i];a.index=i;a.inv=a.blocked?0:1/Math.max(.0001,finite(a.rb.mass,1));a.bounds=bounds(a.s.center,a.s.half);grid.insert(a);}
            for(const a of entries)for(const b of grid.query(a.bounds)){
                if(b.index<=a.index||a.inv+b.inv===0||!physics.accepts(a.c,b.c))continue;
                stat.dynamicCandidateTests++;const h=primitiveContact(a.s,b.s);if(!h)continue;
                // Restitution is computed once from the incoming velocity, not on every iteration.
                const rel=a.rb.velocity.map((v,i)=>v-b.rb.velocity[i]),speed=dot(rel,h.normal);
                const bounce=Math.min(clamp(finite(a.rb.restitution,0),0,1),clamp(finite(b.rb.restitution,0),0,1));
                pairs.push({a,b,normal:h.normal,target:speed<-.5?-speed*bounce:0,impulse:0,tangent:[0,0,0]});
            }
            stat.dynamicPairs=pairs.length;stat.dynamicContacts=pairs.length;if(!pairs.length)return;
            for(let k=0;k<iterations;k++){
                stat.dynamicIterations++;
                for(const pair of pairs){const {a,b,normal:n}=pair,sum=a.inv+b.inv;
                    const rv=a.rb.velocity.map((v,i)=>v-b.rb.velocity[i]);
                    const next=Math.max(0,pair.impulse+(pair.target-dot(rv,n))/sum),j=next-pair.impulse;pair.impulse=next;
                    if(Math.abs(j)>1e-8){
                        const impulse=n.map(x=>x*j);
                        applyImpulse(physics,a,impulse,1);applyImpulse(physics,b,impulse,-1);
                    }
                    const rel=a.rb.velocity.map((v,i)=>v-b.rb.velocity[i]),vn=dot(rel,n),t=rel.map((v,i)=>v-n[i]*vn);
                    const mu=Math.sqrt(clamp(finite(a.rb.friction,.5),0,1)*clamp(finite(b.rb.friction,.5),0,1));
                    const trial=pair.tangent.map((v,i)=>v-t[i]/sum),len=Math.hypot(...trial),limit=mu*pair.impulse;
                    if(len>limit&&len>0)for(let i=0;i<3;i++)trial[i]*=limit/len;
                    const change=trial.map((v,i)=>v-pair.tangent[i]);pair.tangent=trial;
                    if(Math.hypot(...change)>1e-8){applyImpulse(physics,a,change,1);applyImpulse(physics,b,change,-1);}
                    const h=primitiveContact(a.s,b.s);if(!h||h.depth<=SLOP)continue;
                    const correction=Math.min(.25,(h.depth-SLOP)*.75)/sum;
                    if(a.inv)physics.correctDynamic(a,h.normal.map(x=>x*correction*a.inv));
                    if(b.inv)physics.correctDynamic(b,h.normal.map(x=>-x*correction*b.inv));
                }
            }
        }finally{grid.clear();}
    }
}
