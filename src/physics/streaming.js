import {cookTriangleMeshAsync,isWorkerCooked} from './mesh-cook-async.js';
import {cookTriangleMesh,meshShape} from './triangle-mesh.js';
import {makeHeightfield} from './heightfield.js';
import { SpatialGrid } from './spatial.js';
const key=(x,z)=>`${x},${z}`;
const boxPayload=data=>data instanceof Float32Array||data instanceof Float64Array;
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
// Physics-only XZ tiles. Source returns packed world-space boxes (cx,cy,cz,hx,hy,hz),
// or null for a known empty tile. Promises are committed at fixed-tick boundaries.
export class PhysicsStreaming {
    constructor(world=null){this.world=world;this.origin=world?.origin??[0,0,0];this.grid=new SpatialGrid();this.tiles=new Map();this.pending=new Map();this.errors=new Map();this.anchors=[];this.enabled=false;this.revision=0;this.lastSignature=null;this.settled=false;this.resetStats();}
    resetStats(){this.loaded=0;this.unloaded=0;this.blockedActors=0;}
    configure({source,chunkSize=32,loadRadius=1,retainRadius=2,maxChunks=49,maxPending=2,loadsPerTick=2,maxBoxesPerChunk=4096,maxResidentBoxes=8192,maxHeightSamplesPerChunk=66049,maxResidentHeightBytes=4*1024*1024,maxMeshTrianglesPerChunk=16384,maxResidentMeshBytes=4*1024*1024,cookInWorker=false}={}){
        if(typeof source!=='function'||!Number.isFinite(chunkSize)||chunkSize<=0||!integer(loadRadius,0,16)||!integer(retainRadius,loadRadius,32)||!integer(maxChunks,(2*loadRadius+1)**2,4096)||!integer(maxPending,1,64)||!integer(loadsPerTick,1,64)||!integer(maxBoxesPerChunk,1,65536)||!integer(maxResidentBoxes,1,1048576)||!integer(maxHeightSamplesPerChunk,4,1048576)||!integer(maxResidentHeightBytes,16,268435456)||!integer(maxMeshTrianglesPerChunk,1,262144)||!integer(maxResidentMeshBytes,64,268435456))throw Error('Invalid physics streaming configuration');
        this.disable();Object.assign(this,{source,chunkSize,loadRadius,retainRadius,maxChunks,maxPending,loadsPerTick,maxBoxesPerChunk,maxResidentBoxes,maxHeightSamplesPerChunk,maxResidentHeightBytes,maxMeshTrianglesPerChunk,maxResidentMeshBytes,cookInWorker:!!cookInWorker,enabled:true});return this;
    }
    disable(){for(const p of this.pending.values())p.controller.abort();this.pending.clear();this.tiles.clear();this.errors.clear();this.grid.clear();this.anchors=[];this.enabled=false;this.lastSignature=null;this.settled=false;this.revision++;this.resetStats();}
    setAnchors(anchors){this.syncOrigin();this.anchors=Array.from(anchors);return this;}
    coords(p){const o=this.world?.origin??this.origin;return [Math.floor((p[0]+o[0])/this.chunkSize),Math.floor((p[2]+o[2])/this.chunkSize)];}
    shiftEntry(e,x,z){const s=e.s;for(const p of [s.center,e.bounds.min,e.bounds.max,s.offset].filter(Boolean)){p[0]-=x;p[2]-=z;}if(s.heightfield){s.x-=x;s.z-=z;}}
    syncOrigin(){const o=this.world?.origin??this.origin;if(o===this.origin)return;const x=o[0]-this.origin[0],z=o[2]-this.origin[2];this.origin=o;if(!x&&!z)return;this.grid.clear();for(const t of this.tiles.values())for(const e of t.entries){this.shiftEntry(e,x,z);this.grid.insert(e);}this.revision++;}
    ready(b){this.syncOrigin();if(!this.enabled)return true;const [x0,z0]=this.coords(b.min),[x1,z1]=this.coords(b.max);if(!Number.isFinite(x0+z0+x1+z1)||x1<x0||z1<z0||(x1-x0+1)*(z1-z0+1)>this.maxChunks)return false;
        for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)if(!this.tiles.has(key(x,z)))return false;return true;}
    decode(x,z,data){if(data===null)return [];
        if(data?.type==='trimesh'){
            const asset=isWorkerCooked(data.asset)?data.asset:cookTriangleMesh(data.positions,data.indices,{maxTriangles:this.maxMeshTrianglesPerChunk});
            if(asset.triangleCount>this.maxMeshTrianglesPerChunk)throw Error('Mesh triangle budget exceeded');
            const s=meshShape(asset,[x*this.chunkSize,0,z*this.chunkSize]),min=s.center.map((v,i)=>v-s.half[i]),max=s.center.map((v,i)=>v+s.half[i]),eps=1e-5;
            if(min[0]<x*this.chunkSize-eps||max[0]>(x+1)*this.chunkSize+eps||min[2]<z*this.chunkSize-eps||max[2]>(z+1)*this.chunkSize+eps)throw Error('Streamed mesh crosses its tile boundary');
            const actant={id:`physics:${x},${z}:mesh`,name:'Streamed mesh',streamed:true,chunk:[x,z]},c={actant,type:'trimesh',enabled:true,layer:1,mask:0xffffffff};
            return [{c,s,bounds:{min,max}},...(data.boxes===undefined?[]:this.decode(x,z,boxPayload(data.boxes)?data.boxes:(()=>{throw Error('Invalid mesh boxes')})()))];
        }
        if(data?.type==='heightfield'){const s=makeHeightfield(x,z,this.chunkSize,data,this.maxHeightSamplesPerChunk),actant={id:`physics:${x},${z}:terrain`,name:'Streamed terrain',streamed:true,chunk:[x,z]},c={actant,type:'heightfield',enabled:true,layer:1,mask:0xffffffff};return [{c,s,bounds:{min:s.center.map((v,i)=>v-s.half[i]),max:s.center.map((v,i)=>v+s.half[i])}},...(data.boxes===undefined?[]:boxPayload(data.boxes)?this.decode(x,z,data.boxes):(()=>{throw Error('Invalid heightfield boxes')})())];}
        if(!boxPayload(data)||data.length%6||data.length/6>this.maxBoxesPerChunk)throw Error('Invalid streamed box payload');const list=[],size=this.chunkSize,eps=1e-4;
        for(let i=0;i<data.length;i+=6){const center=Array.from(data.subarray(i,i+3)),half=Array.from(data.subarray(i+3,i+6));if(!center.every(Number.isFinite)||!half.every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid streamed box');const min=center.map((v,j)=>v-half[j]),max=center.map((v,j)=>v+half[j]);if(min[0]<x*size-eps||max[0]>(x+1)*size+eps||min[2]<z*size-eps||max[2]>(z+1)*size+eps)throw Error('Streamed collider crosses its tile boundary');
            const actant={id:`physics:${x},${z}:${i/6}`,name:'Streamed collider',streamed:true,chunk:[x,z]};const c={actant,type:'box',enabled:true,layer:1,mask:0xffffffff};list.push({c,s:{center,half},bounds:{min,max}});}
        return list;
    }
    update(defaultAnchors=[]){this.syncOrigin();if(!this.enabled)return;this.blockedActors=0;let changed=false;const anchors=(this.anchors.length?this.anchors:defaultAnchors).map(a=>a?.transform?this.world?.toGlobal(a.transform.updateSimulation().subarray(12,15))??Array.from(a.transform.updateSimulation().subarray(12,15)):a).filter(p=>p?.length>=3&&[p[0],p[2]].every(Number.isFinite)).map(p=>[Math.floor(p[0]/this.chunkSize),Math.floor(p[2]/this.chunkSize)]);
        const signature=[...new Set(anchors.map(a=>key(...a)))].sort().join(";");if(this.settled&&signature===this.lastSignature)return;this.lastSignature=signature;this.settled=false;
        const wanted=new Map();for(const [ax,az] of anchors)for(let dx=-this.loadRadius;dx<=this.loadRadius;dx++)for(let dz=-this.loadRadius;dz<=this.loadRadius;dz++){const x=ax+dx,z=az+dz,k=key(x,z),d=Math.max(Math.abs(dx),Math.abs(dz));if(!wanted.has(k)||wanted.get(k).d>d)wanted.set(k,{x,z,k,d});}
        const order=[...wanted.values()].sort((a,b)=>a.d-b.d||a.x-b.x||a.z-b.z).slice(0,this.maxChunks),desired=new Set(order.map(a=>a.k));
        const retain=(x,z)=>anchors.some(([ax,az])=>Math.max(Math.abs(ax-x),Math.abs(az-z))<=this.retainRadius);
        for(const [k,p] of this.pending)if(!desired.has(k)){p.controller.abort();this.pending.delete(k);}
        for(const [k,t] of this.tiles)if(!retain(t.x,t.z)){this.tiles.delete(k);this.unloaded++;changed=true;}
        for(const k of this.errors.keys())if(!desired.has(k))this.errors.delete(k);
        // Reserve capacity for wanted tiles by evicting hysteresis-only tiles first.
        let missing=order.filter(a=>!this.tiles.has(a.k)).length;
        for(const [k] of this.tiles){if(this.tiles.size+missing<=this.maxChunks)break;if(!desired.has(k)){this.tiles.delete(k);this.unloaded++;changed=true;}}
        const commit=(k,p)=>{this.pending.delete(k);if(p.error){this.errors.set(k,String(p.error.message??p.error));return;}try{const entries=this.decode(p.x,p.z,p.data);if(this.origin[0]||this.origin[2])for(const e of entries)this.shiftEntry(e,this.origin[0],this.origin[2]);let total=0,heightBytes=0,meshBytes=0;for(const e of entries){if(e.s.heightfield)heightBytes+=e.s.heights.byteLength;else if(e.s.trimesh)meshBytes+=e.s.asset.bytes;else total++;}for(const tile of this.tiles.values()){for(const e of tile.entries){if(e.s.heightfield)heightBytes+=e.s.heights.byteLength;else if(e.s.trimesh)meshBytes+=e.s.asset.bytes;else total++;}}if(total>this.maxResidentBoxes)throw Error("Resident collider budget exceeded");if(heightBytes>this.maxResidentHeightBytes)throw Error('Resident heightfield budget exceeded');if(meshBytes>this.maxResidentMeshBytes)throw Error('Resident triangle mesh budget exceeded');this.tiles.set(k,{x:p.x,z:p.z,entries});this.loaded++;changed=true;}catch(e){this.errors.set(k,e.message);}};
        for(const [k,p] of this.pending)if(p.done)commit(k,p);
        let started=0;for(const a of order){if(started>=this.loadsPerTick||this.pending.size>=this.maxPending||this.tiles.size+this.pending.size>=this.maxChunks)break;if(this.tiles.has(a.k)||this.pending.has(a.k)||this.errors.has(a.k))continue;
            started++;const p={...a,controller:new AbortController(),done:false};this.pending.set(a.k,p);
            try{let value=this.source(a.x,a.z,{signal:p.controller.signal,chunkSize:this.chunkSize});if(this.cookInWorker){const prepare=data=>data?.type==='trimesh'&&!isWorkerCooked(data.asset)?cookTriangleMeshAsync(data.positions,data.indices,{signal:p.controller.signal,maxTriangles:this.maxMeshTrianglesPerChunk}).then(asset=>({type:'trimesh',asset,boxes:data.boxes})):data;value=value&&typeof value.then==='function'?Promise.resolve(value).then(prepare):prepare(value);}if(value&&typeof value.then==='function'){Promise.resolve(value).then(data=>{if(!p.controller.signal.aborted){p.data=data;p.done=true;}},error=>{if(!p.controller.signal.aborted){p.error=error||Error('Chunk load failed');p.done=true;}});}else{p.data=value;commit(a.k,p);}}catch(e){p.error=e;commit(a.k,p);}}
        this.settled=this.pending.size===0&&order.every(a=>this.tiles.has(a.k)||this.errors.has(a.k));
        if(changed){this.grid.clear();for(const t of this.tiles.values())for(const e of t.entries)this.grid.insert(e);this.revision++;}
    }
    retryFailed(){this.errors.clear();this.settled=false;}
    report(){let heightfields=0,heightBytes=0,triangles=0,meshCount=0,meshBytes=0,meshTriangles=0;for(const e of this.grid.entries)if(e.s.heightfield){heightfields++;heightBytes+=e.s.heights.byteLength;triangles+=2*(e.s.width-1)*(e.s.depth-1);}else if(e.s.trimesh){meshCount++;meshBytes+=e.s.asset.bytes;meshTriangles+=e.s.asset.triangleCount;}return {enabled:this.enabled,residentChunks:this.tiles.size,pendingChunks:this.pending.size,failedChunks:this.errors.size,firstError:this.errors.values().next().value??null,residentColliders:this.grid.entries.length,boxPayloadEquivalentBytes:(this.grid.entries.length-heightfields-meshCount)*24,meshCount,meshBytes,meshTriangles,maxResidentMeshBytes:this.maxResidentMeshBytes??0,heightfields,heightfieldBytes:heightBytes,heightfieldTriangles:triangles,maxResidentHeightBytes:this.maxResidentHeightBytes??0,loadedChunks:this.loaded,unloadedChunks:this.unloaded,blockedActors:this.blockedActors,maxChunks:this.maxChunks??0,maxResidentBoxes:this.maxResidentBoxes??0};}
}
