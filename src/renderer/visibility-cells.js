import {offerSelection} from './visibility-selection.js';
import {INSTANCE,INSTANCE_FLOATS} from './visibility-metrics.js';
import {choice,integer,number,manual,freezeSchema} from '../core/settings-schema.js';
import {gridIndex,cellSize} from '../streaming/world-grid.js';
import {resolveQualityPreset,subsystemQualityProfiles} from '../gpu/resource-policy.js';
import {writeWorldBounds} from '../core/math.js';
import {renderMobility} from './mobility.js';

const custom=d=>manual(d,'processing');
export const occlusionFields=freezeSchema({
    enabled:{value:true},processing:choice('global',subsystemQualityProfiles),
    mode:choice('hybrid',['realtime','baked','hybrid']),
    automaticOccluders:{value:true},cache:{value:true},adaptive:{value:true},
    adaptiveBudget:{value:true},
    runtimeCache:{value:true},persistentCache:{value:true},cacheBudgetKiB:integer(512,16,8192),
    maxOccluders:custom(integer(64,1,1024)),minCoverage:custom(number(.04,0,1)),
    maxDistance:custom(number(500,1,1e6)),depthBias:custom(number(.0002,0,.01)),
    depthReduction:custom(choice(2,[2,4,8])),bake:{value:''}
});
const presets={
    performance:[16,.08,200,4],balanced:[64,.04,500,2],realistic:[128,.02,1000,2]
};
export function occlusionPlan(settings,policy,qualityLevel=0){
    const processing=resolveQualityPreset(settings.processing,policy);
    const base=processing==='manual'?settings:(()=>{
        const [maxOccluders,minCoverage,maxDistance,depthReduction]=presets[processing];
        return {...settings,processing,maxOccluders,minCoverage,maxDistance,depthReduction,depthBias:.0002};
    })();
    if(!settings.adaptiveBudget||!settings.adaptive||qualityLevel<3)return base;
    // Quality level is already hysteretic. Bound occluder selection and Hi-Z
    // resolution without changing authored settings or accepting unsafe geometry.
    const severe=qualityLevel>=4;
    return {...base,maxOccluders:Math.max(1,Math.min(base.maxOccluders,severe?16:32)),
        minCoverage:Math.max(base.minCoverage,severe?.08:.06),
        depthReduction:Math.max(base.depthReduction,severe?8:4)};
}

// A record is a list of (target, witness) pairs. External records are untrusted
// acceleration hints. Re-prove each pair once against current packed transforms.
const MAX_ITEMS=4096,MAX_ROWS=4096,MAX_CHARS=524288;
export function readBake(text){
    if(typeof text!=='string'||text.length>MAX_CHARS)throw Error('Invalid visibility bake size');
    let data;
    try{data=JSON.parse(text);}catch{throw Error('Invalid visibility bake');}
    if(data?.version!==1||!Number.isFinite(data.chunkSize)||data.chunkSize<=0||!(data.size>0)||!Number.isFinite(data.size)||!Array.isArray(data.rows)||data.rows.length>MAX_ROWS||
       data.rows.some(row=>!Array.isArray(row)||row.length<3||row.length%2!==1||row.length>3+2*MAX_ITEMS||
        row.some((n,i)=>!Number.isSafeInteger(n)||i>=3&&(n<0||n>=MAX_ITEMS))))throw Error('Invalid visibility bake');
    return data;
}

// Every segment from the entire eye cell to the target AABB must cross
// the same opaque face. The intersection coordinate is a convex combination
// of the two endpoints. Its extrema occur at endpoint and t interval limits.
export function blocked(cell,wall,target,near){
    for(let a=0;a<3;a++){
        const sign=cell[a+3]<wall[a]?1:cell[a]>wall[a+3]?-1:0;
        if(!sign)continue;
        const face=wall[sign>0?a:a+3];
        const d0=sign*(face-cell[sign>0?a+3:a]),d1=sign*(face-cell[sign>0?a:a+3]);
        const e0=sign*(target[sign>0?a:a+3]-face),e1=sign*(target[sign>0?a+3:a]-face);
        if(!(d0>near&&e0>0))continue;
        const t0=d0/(d0+e1),t1=d1/(d1+e0);
        let safe=true;
        for(let i=0;i<3;i++)if(i!==a){
            const lo=cell[i],hi=cell[i+3],dl=target[i]-lo,dh=target[i+3]-hi;
            if(!(lo+Math.min(dl*t0,dl*t1)>wall[i]&&hi+Math.max(dh*t0,dh*t1)<wall[i+3])){safe=false;break;}
        }
        if(safe)return true;
    }
    return false;
}
// A mesh pivot need not be inside the geometry. Use the union of all drawable
// levels, including manually assigned LODs. Billboards need the sphere fallback.
export function rigidBounds(b){
    if(!b.mesh.rigidGLB||b.wind||b.mesh.skinAsset)return null;
    const spec=b.lod?.spec;
    if(spec?.impostor)return null;
    const key=spec??b.mesh;
    if(b.boundsKey===key)return b.localBounds;
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    for(const mesh of spec?.meshes??[b.mesh]){
        if(!mesh.bounds)return null;
        for(let a=0;a<3;a++){
            const l=mesh.bounds.low[a],h=mesh.bounds.high[a];
            if(!Number.isFinite(l)||!Number.isFinite(h)||l>h)return null;
            low[a]=Math.min(low[a],l);
            high[a]=Math.max(high[a],h);
        }
    }
    b.boundsKey=key;
    return b.localBounds={low,high};
}
function targetBounds(local,data,j,margin){
    if(local){
        const target=new Array(6);
        writeWorldBounds(local,data,j,target,target,3);
        for(let a=0;a<3;a++){
            target[a]-=margin;
            target[a+3]+=margin;
        }
        return target;
    }
    const x=data[j+INSTANCE.x],y=data[j+INSTANCE.y],z=data[j+INSTANCE.z],h=data[j+INSTANCE.radius]+margin;
    return [x-h,y-h,z-h,x+h,y+h,z+h];
}
function boxFace(data,j,margin){
    for(const k of [1,2,4,6,8,9])if(data[j+k]!==0)return null;
    const bounds=[];
    for(let a=0;a<3;a++){
        const half=Math.abs(data[j+5*a])*.5-margin;
        if(!(half>0))return null;
        bounds[a]=data[j+12+a]-half;bounds[a+3]=data[j+12+a]+half;
    }
    return bounds;
}
function boundsAt(indices,size,origin,span=1){
    const bounds=[];
    for(let i=0;i<3;i++){
        bounds[i]=indices[i]*size-(origin[i]??0);
        bounds[i+3]=bounds[i]+size*span;
    }
    return bounds;
}
function serialize(size,chunkSize,rows){
    const text=JSON.stringify({version:1,size,chunkSize,rows});
    if(text.length>MAX_CHARS)throw Error('Visibility bake exceeds scene budget');
    return text;
}
export class VisibilityCells {
    constructor(r){
        this.r=r;this.runtime=new Map();this.baked=new Map();
        this.hits=0;this.misses=0;this.bytes=0;this.generation=0;
    }
    configure(settings,world,chunkSize){
        this.flush();
        this.settings=settings;this.size=cellSize(world,chunkSize);this.chunkSize=chunkSize;
        this.auto=world.subdivision==='auto'&&this.size<chunkSize;
        this.baked.clear();this.reset();this.error=null;
        if(settings.bake){
            const data=readBake(settings.bake);
            if(data.size===this.size&&data.chunkSize===this.chunkSize)for(const row of data.rows)this.baked.set(row.slice(0,3).join(),row);
        }
        if(this.key&&settings.persistentCache&&settings.runtimeCache&&settings.mode==='hybrid'){
            try{
                const text=globalThis.localStorage?.getItem(this.key);
                if(text){
                    const data=readBake(text);
                    if(data.size===this.size&&data.chunkSize===this.chunkSize)for(const row of data.rows)this.put(row.slice(0,3).join(),row,false);
                }
            }catch(error){this.error=String(error.message);}
        }
    }
    setScene(id){
        this.flush();this.key=id?'xactora.visibility.1.'+id:null;
        this.reset();this.baked.clear();
    }
    flush(){
        clearTimeout(this.timer);this.timer=null;
        if(!this.dirty||!this.key||!this.settings?.persistentCache)return;
        try{
            const rows=[];let chars=0;
            for(const {row} of [...this.runtime.values()].reverse()){
                if(row.length===3)continue;
                if((chars+=row.length*8+96)>MAX_CHARS-100)break;
                rows.push(row);
            }
            globalThis.localStorage?.setItem(this.key,serialize(this.size,this.chunkSize,rows.reverse()));
            this.dirty=false;
        }catch(error){this.error=String(error.message);}
    }
    reset(){
        clearTimeout(this.timer);this.timer=null;
        this.hits=this.misses=0;this.runtime.clear();this.bytes=0;this.dirty=false;this.invalidate();
    }
    clearRuntime(){
        this.reset();
        if(this.key)globalThis.localStorage?.removeItem(this.key);
    }
    invalidate(component){
        const index=component&&this.lookup?.get(component);
        if(index!==undefined&&!this.truncated){
            const generation=this.generation++;
            this.current=null;this.dirtyIndex=true;
            for(const entry of this.runtime.values()){
                if(entry.generation!==generation||entry.row.length===3||entry.selected.includes(index))continue;
                let affected=false;
                for(let i=3;i<entry.row.length;i++)if(entry.row[i]===index){affected=true;break;}
                if(!affected)entry.generation=this.generation;
            }
            return;
        }
        this.lookup=null;this.dirtyIndex=false;
        this.generation++;this.chunks=null;this.buckets=null;this.explicit=null;this.indexed=null;this.items=null;this.current=null;
    }
    put(key,row,verified=true,selected=[],span=1){
        const bytes=128+(row.length+selected.length)*8,limit=this.settings.cacheBudgetKiB*1024;
        if(bytes>limit)return;
        if(this.runtime.has(key)){this.bytes-=this.runtime.get(key).bytes;this.runtime.delete(key);}
        while(this.bytes+bytes>limit||this.runtime.size>=MAX_ROWS){
            const oldest=this.runtime.keys().next().value;
            this.bytes-=this.runtime.get(oldest).bytes;this.runtime.delete(oldest);
        }
        this.runtime.set(key,{row,bytes,selected,span,generation:verified?this.generation:-1});
        this.bytes+=bytes;
        if(verified&&row.length>3&&this.settings.mode==='hybrid'&&this.settings.runtimeCache){
            this.dirty=true;
            if(this.key&&this.settings.persistentCache&&!this.timer)
                this.timer=setTimeout(()=>this.flush(),10000);
        }
    }
    index(){
        this.indexed=new WeakSet();this.chunks=new Set();
        this.buckets=new Map();this.explicit=[];
        const r=this.r,heap=[];
        const eye=r.cameraF,rank=(a,b)=>a.distance-b.distance||a.order-b.order;
        let order=0;
        for(const b of r.opaqueBatches){
            if(b.mesh.skinAsset||b.wind)continue;
            for(let i=0;i<b.items.length;i++){
                const c=b.items[i];
                if(renderMobility(c)!=='static')continue;
                this.indexed.add(c);
                const j=i*INSTANCE_FLOATS,d=b.data;
                const x=d[j+INSTANCE.x],y=d[j+INSTANCE.y],z=d[j+INSTANCE.z],radius=d[j+INSTANCE.radius];
                const distance=Math.max(0,Math.hypot(x-eye[16],y-eye[17],z-eye[18])-radius);
                offerSelection(heap,{b,i,x,y,z,radius,distance,order:order++},MAX_ITEMS,rank);
            }
        }
        this.truncated=order>MAX_ITEMS;
        // Stable order preserves old bake hints when the resident set fits.
        this.items=heap.sort((a,b)=>a.order-b.order);
        this.lookup=new WeakMap();
        for(let n=0;n<this.items.length;n++){
            const {b,i}=this.items[n];this.lookup.set(b.items[i],n);
        }
        this.refreshIndex();
    }
    refreshIndex(){
        this.dirtyIndex=false;this.chunks=new Set();this.buckets=new Map();this.explicit=[];
        const automatic=this.settings.automaticOccluders;
        for(let n=0;n<this.items.length;n++){
            const item=this.items[n],{b,i}=item,j=i*INSTANCE_FLOATS,d=b.data,c=b.items[i];
            const x=item.x=d[j+INSTANCE.x],y=item.y=d[j+INSTANCE.y],z=item.z=d[j+INSTANCE.z];
            const radius=item.radius=d[j+INSTANCE.radius];
            const flag=item.flag=d[j+INSTANCE.occluder];
            const margin=.001+.00002*(Math.abs(x)+Math.abs(y)+Math.abs(z)+radius);
            item.wall=b.mesh.solidBox&&(flag===1||automatic&&flag===2)?boxFace(d,j,margin):null;
            item.target=c.occlusionCull!==false&&flag!==1?targetBounds(rigidBounds(b),d,j,margin):null;
            if(!flag)continue;
            const cx=gridIndex(x+this.origin[0],this.chunkSize),cz=gridIndex(z+this.origin[2],this.chunkSize);
            this.chunks.add(cx+','+cz);
            if(flag===1){this.explicit.push(n);continue;}
            const cy=gridIndex(y+this.origin[1],this.chunkSize),key=[cx,cy,cz].join();
            let bucket=this.buckets.get(key);
            if(!bucket){bucket={indices:[cx,cy,cz],items:[]};this.buckets.set(key,bucket);}
            bucket.items.push(n);
        }
    }
    // Coarsen gradually outside occupied chunks and their immediate neighbors.
    spanAt(x,z){
        if(!this.auto)return 1;
        const max=this.chunkSize/this.size;
        let distance=Infinity;
        for(const key of this.chunks){
            const [cx,cz]=key.split(',').map(Number);
            const dx=Math.max(cx*max-max-x,0,x-((cx+2)*max-1));
            const dz=Math.max(cz*max-max-z,0,z-((cz+2)*max-1));
            distance=Math.min(distance,Math.max(dx,dz));
        }
        return Math.min(max,2**Math.floor(Math.log2(Math.max(1,distance))));
    }
    candidates(cell,plan){
        const heap=[],center=[0,1,2].map(a=>(cell[a]+cell[a+3])*.5);
        const rank=(a,b)=>b.score-a.score||a.n-b.n;
        const consider=n=>{
            const item=this.items[n];
            const distance=Math.hypot(center[0]-item.x,center[1]-item.y,center[2]-item.z);
            const lod=item.b.lod;
            if(item.flag===3&&lod){
                const range=lod.spec.distanceMode?lod.fullRange:lod.fullRange*item.radius;
                if(!(distance+Math.sqrt(3)*(cell[3]-cell[0])*.5<range*.999))return;
            }
            const score=item.flag===1?Infinity:item.radius/Math.max(.001,distance);
            if(item.flag>1&&(distance>plan.maxDistance||score<plan.minCoverage))return;
            offerSelection(heap,{n,score},plan.maxOccluders,rank);
        };
        for(const n of this.explicit)consider(n);
        if(plan.automaticOccluders)for(const bucket of this.buckets.values()){
            let distance2=0;
            for(let a=0;a<3;a++){
                const lo=bucket.indices[a]*this.chunkSize-this.origin[a];
                const delta=Math.max(lo-center[a],0,center[a]-lo-this.chunkSize);
                distance2+=delta*delta;
            }
            if(distance2>plan.maxDistance**2)continue;
            for(const n of bucket.items)consider(n);
        }
        return heap.sort(rank).map(v=>v.n);
    }
    prove(indices,cell,selected,hint,discover=true){
        const row=indices.slice(),items=this.items;
        const valid=(target,wall)=>items[target]?.target&&items[wall]?.wall&&target!==wall&&
            blocked(cell,items[wall].wall,items[target].target,this.near);
        // A previous cell record can still prove some targets after an edit.
        // It cannot tell us which other targets have since moved behind a wall.
        const proven=hint?new Set():null;
        if(hint)for(let i=3;i<hint.length;i+=2){
            const target=hint[i],wall=hint[i+1];
            if(proven.has(target)||!valid(target,wall))continue;
            proven.add(target);
            row.push(target,wall);
        }
        if(!discover||proven?.size===items.length)return row;
        const walls=selected.filter(n=>items[n].wall).slice(0,8);
        if(!walls.length)return row;
        for(let i=0;i<items.length;i++){
            if(!items[i].target||proven?.has(i))continue;
            for(const w of walls)if(valid(i,w)){row.push(i,w);break;}
        }
        return row;
    }
    update(plan){
        const r=this.r,p=r.proj,origin=r.world.origin,size=this.size;
        const near=p[14]/p[10]*Math.hypot(1,1/p[0],1/p[5])*1.05;
        if(this.near!==near||this.origin!==origin||this.profile!==plan.processing){
            this.invalidate();this.near=near;this.origin=origin;this.profile=plan.processing;
        }
        const x=gridIndex(r.cameraF[16]+origin[0],size),y=gridIndex(r.cameraF[17]+origin[1],size),z=gridIndex(r.cameraF[18]+origin[2],size);
        const region=[x,y,z].map(n=>gridIndex(n*size,this.chunkSize)).join();
        if(this.truncated&&this.region!==region)this.invalidate();
        this.region=region;
        const c=this.current;
        if(c&&x>=c.x&&x<c.x+c.span&&y>=c.y&&y<c.y+c.span&&z>=c.z&&z<c.z+c.span)return c;
        if(!this.items)this.index();
        else if(this.dirtyIndex)this.refreshIndex();
        const span=this.spanAt(x,z),indices=[x,y,z].map(n=>gridIndex(n,span)*span);
        const key=indices.join(),cell=boundsAt(indices,size,origin,span);
        const entry=this.runtime.get(key),hit=entry?.generation===this.generation&&entry.span===span;
        const selected=hit?entry.selected:this.candidates(cell,plan);
        const hybrid=plan.mode==='hybrid'&&plan.runtimeCache;
        let row=indices;
        if(plan.mode!=='realtime'){
            const hint=this.baked.get(key);
            if(hit){
                this.hits++;row=entry.row;this.runtime.delete(key);this.runtime.set(key,entry);
            }else if(hint||hybrid){
                this.misses++;
                row=this.prove(indices,cell,selected,hint??entry?.row,hybrid);
                this.put(key,row,true,selected,span);
            }
        }
        return this.current={x:indices[0],y:indices[1],z:indices[2],span,cell,row,selected};
    }
    // A streaming hint can defer work, never deny residency. Use only
    // already proven envelopes while the requesting eye is inside this cell.
    containsHiddenBounds(eye,bounds){
        const view=this.current;
        if(!view||view.row.length===3)return false;
        for(let i=0;i<3;i++){
            if(!Number.isFinite(eye[i])||!Number.isFinite(bounds.low[i])||!Number.isFinite(bounds.high[i])||bounds.low[i]>bounds.high[i])return false;
        }
        for(let i=0;i<3;i++)if(eye[i]<view.cell[i]||eye[i]>=view.cell[i+3])return false;
        const row=view.row;
        for(let n=3;n<Math.min(row.length,35);n+=2){
            const target=this.items[row[n]].target;
            let inside=true;
            for(let i=0;i<3;i++)if(bounds.low[i]<target[i]||bounds.high[i]>target[i+3]){inside=false;break;}
            if(inside)return true;
        }
        return false;
    }
    async bake({maxCells=1024,onProgress}={}){
        if(!this.current||!this.items)throw Error('Render the scene before baking visibility');
        if(!Number.isInteger(maxCells)||maxCells<1||maxCells>MAX_ROWS)throw Error('Invalid cell budget');
        const generation=this.generation,rows=[],start=this.current.row.slice(0,3);
        const lo=start.slice(),hi=start.slice(),size=this.size,origin=this.origin;
        for(const item of this.items)for(let a=0;a<3;a++){
            const center=item[['x','y','z'][a]]+origin[a];
            const min=gridIndex(center-item.radius,size),max=gridIndex(center+item.radius,size);
            if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max))throw Error('Visibility bake outside safe coordinates');
            lo[a]=Math.min(lo[a],min);hi[a]=Math.max(hi[a],max);
        }
        if(!start.every(Number.isSafeInteger))throw Error('Invalid camera cell');
        const total=lo.reduce((n,v,i)=>n*(hi[i]-v+1),1);
        const plan=occlusionPlan(this.settings,this.r.resourcePolicy);
        let visited=0,chars=100,limited=false;
        const seen=new Set();
        const visit=point=>{
            const span=this.spanAt(point[0],point[2]),indices=point.map(n=>gridIndex(n,span)*span);
            visited++;
            const key=indices.join();
            if(seen.has(key))return;
            seen.add(key);
            const bounds=boundsAt(indices,size,origin,span);
            const row=this.prove(indices,bounds,this.candidates(bounds,plan));
            if(row.length>3){
                chars+=JSON.stringify(row).length+1;
                if(chars>MAX_CHARS){limited=true;return;}
                rows.push(row);
            }
        };
        visit(start);
        outer:for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++)for(let x=lo[0];x<=hi[0];x++){
            if(visited>=maxCells||limited)break outer;
            if(x===start[0]&&y===start[1]&&z===start[2])continue;
            if(visited%16===0){
                onProgress?.(visited,total);
                await new Promise(resolve=>setTimeout(resolve,0));
                if(generation!==this.generation)throw Error('Scene changed while baking');
            }
            visit([x,y,z]);
        }
        return {data:serialize(size,this.chunkSize,rows),visited,total,covered:rows.length,partial:limited||visited<total||this.truncated};
    }
}
