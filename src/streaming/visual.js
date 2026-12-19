import {releaseStaticMesh,materialUsesTexture} from '../gpu/resources.js';
import {lightmapRect,LIGHTMAP_MATERIAL_BYTES} from '../renderer/material-policy.js';
import {VisualChunkJobs} from './chunk-jobs.js';
import {staticLODBytes} from '../gpu/resource-policy.js';
import {StreamingVisibility,classifyStreamingBounds,chunkDirectionHint,requestPriority,worldBounds,cameraReach} from './visibility-priority.js';
import {gridIndex,chunkSizeField} from './world-grid.js';
const key=(x,z)=>`${x},${z}`;
import {finite3,compose} from '../core/math.js';
import {useSimplifiedProxy,terrainLevelBytes,materializeHeightfieldLOD} from './simplified-pages.js';
const maxRadius=16,maxItems=4096,maxActants=16384;
// Camera-driven residency of static visual chunks. Sources produce CPU descriptors,
// never GPU resources. Shared meshes/materials remain owned by their creator.
// Optional regional irradiance pages and their material variants are tile-owned.
export class VisualStreaming{
    constructor(renderer,world){
        this.r=renderer;
        this.world=world;
        this.origin=world.origin;
        this.visibility=new StreamingVisibility(renderer,world);
        this.tiles=new Map();
        this.pending=new Map();
        this.errors=new Map();
        this.blocked=new Map();
        this.enabled=false;
        this.bytes=0;
        this.actantCount=0;
        this.loaded=0;
        this.unloaded=0;
        this.cancelled=0;
        this.signature=null;
        this.order=[];
        this.wanted=new Set();
        this.settled=false;
        this.lastMs=0;
        this.jobs=null;
        this.peakPreparedBytes=0;
        this.uploadBytes=0;
        this.uploadMs=0;
        this.fallbackChunks=0;
        this.resolveMainMs=0;
        this.resolveMainMaxMs=0;
        this.sourceBytes=0;
        this.terrainTransitions=0;
        this.terrainFailures=0;
        this.terrainLODEnabled=true;
        this.lodDirty=false;
        this.lodRevision=0;
        this.terrainBlocked=0;
        this.terrainBuildMs=0;
        this.terrainBuildMaxMs=0;
        this.terrainBuilds=0;
        this.cacheHits=0;
        this.cacheExpired=0;
        this.cacheEvicted=0;
        this.nextCacheExpiry=Infinity;
    }
    configure({source,chunkSize=this.r.worldChunkSize??this.r.projectChunkSize??chunkSizeField.value,contains=()=>true,worker=null,bounds=null,heightfieldLOD=false}={}){
        if(typeof source!=='function'||typeof contains!=='function'||bounds!==null&&typeof bounds!=='function'||!Number.isFinite(chunkSize)||chunkSize<=0)throw Error('Invalid visual streaming configuration');
        if(this.sceneWorld?.worldChunkSize)chunkSize=this.sceneWorld.worldChunkSize;
        if(this.sceneWorld?.streaming==='disabled'){
            this.disable();
            this.configuration={source,contains,worker,bounds,heightfieldLOD};
            return this;
        }
        let jobs=null;
        if(worker){
            const plan=this.r.resourcePolicy.plan,cores=globalThis.navigator?.hardwareConcurrency,workers=plan.tier==='small'||(Number.isFinite(cores)&&cores<=4)?1:2,maxBytes=Math.max(1,Math.min(8*1048576,Math.floor(plan.trackedTarget/32/workers)));
            jobs=new VisualChunkJobs({...worker,workers,maxBytes});
        }
        this.disable();
        this.configuration={source,contains,worker,bounds,heightfieldLOD};
        this.r.worldChunkSize=chunkSize;
        Object.assign(this,{source,chunkSize,contains,bounds,enabled:true,jobs,heightfieldLOD:heightfieldLOD===true});
        return this;
    }
    applyWorld(world,size){
        this.sceneWorld=world;
        const config=this.configuration;
        if(config&&world.streaming==='disabled'&&this.enabled){
            this.disable();
            this.configuration=config;
        }else if(config&&world.streaming!=='disabled'&&(!this.enabled||this.chunkSize!==size)){
            this.configure({...config,chunkSize:size});
        }
        this.r.worldChunkSize=size;
    }
    preparedBytes(){let bytes=0;for(const p of this.pending.values())bytes+=p.preparedBytes??0;return bytes;}
    async waitForPreparation(){const pending=[...this.pending.values()];if(!pending.length||pending.some(p=>p.done))return;await Promise.race(pending.map(p=>p.promise));}

    budget(){return this.r.resourcePolicy.streamingBudget(this.bytes,this.staticAssets?.bytes??0);}
    release(k){
        const t=this.tiles.get(k);
        if(!t)return;
        for(const e of t.entities)e.destroy();
        for(const m of t.meshes){
            releaseStaticMesh(this.r,m);
        }
        this.releaseLightmaps(t.lightmaps);
        this.bytes-=t.bytes;
        this.sourceBytes-=t.terrain?.sourceBytes??0;
        this.actantCount-=t.entities.length;
        this.tiles.delete(k);
        this.unloaded++;
    }
    releaseLightmaps(pages){
        if(!pages)return;
        for(const m of pages.materials){this.r.materials.delete(m);this.r.resources.release(m.buffer);}
        this.r.textureManager.releaseOwner(pages.owner,h=>materialUsesTexture(this.r.materials,h));
    }
    // Allocate only at the existing bounded GPU commit, after geometry admission.
    // The renderer owns the texture format choice and the texture manager deduplicates.
    regionalMaterial(item,pages,geometryBytes){
        const r=this.r,{atlas}=item.lightmap,base=item.material,reserved=geometryBytes+r.resourcePolicy.pendingLODBytes;
        if(!pages.atlases.has(atlas)){
            let texture=null;
            // Bound source work at commit; native payload needs no RGB conversion.
            const limit=this.jobs?.maxBytes??Math.min(8*1048576,Math.floor(r.resourcePolicy.plan.trackedTarget/64));
            const fits=n=>pages.sourceBytes+n<=limit;
            let source=null;
            if(atlas.ktx2&&fits(atlas.ktx2.byteLength)){
                pages.sourceBytes+=atlas.ktx2.byteLength;
                source=r.nativeLightmapSource(atlas.width,atlas.height,atlas.ktx2);
            }
            const rgb=atlas.rgb,sourceBytes=rgb?.byteLength??0;
            const native=source?.levels[0].data.byteLength??0;
            const gpuBytes=source?native:atlas.width*atlas.height*8;
            if((source||rgb&&fits(sourceBytes))&&r.resources.bytes+reserved+gpuBytes+LIGHTMAP_MATERIAL_BYTES<=r.resourcePolicy.plan.trackedTarget){
                if(!source)pages.sourceBytes+=sourceBytes;
                try{
                    texture=source?r.textureManager.create(source,{owner:pages.owner}):r.createLightmap(atlas.width,atlas.height,rgb,{format:atlas.format??'auto',owner:pages.owner});
                }
                catch(error){if(error.code!=='TEXTURE_BUDGET')throw error;}
            }
            pages.atlases.set(atlas,texture);
        }
        const texture=pages.atlases.get(atlas);
        if(!texture){pages.fallbacks++;return base;}
        let variants=pages.variants.get(texture);if(!variants)pages.variants.set(texture,variants=new Map());
        if(!variants.has(base)){
            if(r.resources.bytes+reserved+LIGHTMAP_MATERIAL_BYTES>r.resourcePolicy.plan.trackedTarget){pages.fallbacks++;return base;}
            const material=r.createLightmapVariant(base,texture);if(atlas.lighting)material.bakeLighting=atlas.lighting;variants.set(base,material);pages.materials.push(material);
        }
        return variants.get(base);
    }
    // Preserve the original hysteresis ring, including potential shadow casters.
    // Only geometry/shared-instance tiles otherwise due for release get one
    // extra ring and a deadline; do not extend CPU terrain or regional atlases.
    evictCached(required=Infinity){
        let freed=0,changed=false;
        if(required<=0)return freed;
        for(const [k,t] of this.tiles){
            if(!t.cacheUntil)continue;
            this.release(k);
            this.cacheEvicted++;
            freed+=t.bytes;
            changed=true;
            if(freed>=required)break;
        }
        if(changed){
            this.blocked.clear();
            this.settled=false;
        }
        return freed;
    }
    trimCache(){
        const cap=this.lastCacheBudget=this.r.resourcePolicy.streamingCacheBudget();
        let bytes=0,actants=0,changed=false;
        for(const [k,t] of this.tiles){
            if(!t.cacheUntil)continue;
            if(bytes+t.bytes>cap||actants+t.entities.length>maxActants/8){
                this.release(k);
                this.cacheEvicted++;
                changed=true;
                continue;
            }
            bytes+=t.bytes;
            actants+=t.entities.length;
        }
        if(changed){
            this.blocked.clear();
            this.settled=false;
        }
    }
    expireCache(now){
        if(now<this.nextCacheExpiry)return;
        this.nextCacheExpiry=Infinity;
        let changed=false;
        for(const [k,t] of this.tiles){
            if(!t.cacheUntil)continue;
            if(t.cacheUntil<=now){
                this.release(k);
                this.cacheExpired++;
                changed=true;
            }else this.nextCacheExpiry=Math.min(this.nextCacheExpiry,t.cacheUntil);
        }
        if(changed){
            this.blocked.clear();
            this.settled=false;
        }
    }
    cancel(k){const p=this.pending.get(k);if(!p)return;p.controller.abort();this.pending.delete(k);this.cancelled++;}
    disable(){
        this.configuration=null;
        for(const k of this.pending.keys())this.cancel(k);
        for(const k of this.tiles.keys())this.release(k);
        this.jobs?.close();
        this.jobs=null;
        this.peakPreparedBytes=this.uploadBytes=this.uploadMs=this.fallbackChunks=this.resolveMainMs=this.resolveMainMaxMs=0;
        this.errors.clear();
        this.blocked.clear();
        this.order=[];
        this.wanted.clear();
        this.signature=null;
        this.center=null;
        this.source=null;
        this.contains=null;
        this.bounds=null;
        this.priorityRevision=null;
        this.priorityTime=-Infinity;
        this.lastBudget=this.lastCacheBudget=undefined;
        this.settled=false;
        this.enabled=false;
        this.loaded=this.unloaded=this.cancelled=0;
        this.lastMs=0;
        this.sourceBytes=this.terrainTransitions=this.terrainFailures=0;
        this.lodSignature=null;
        this.lodSnapshot=null;
        this.lodDirty=false;
        this.lodPolicySignature=null;
        this.lodCheckAt=-Infinity;
        this.lodRevision=0;
        this.terrainBlocked=0;
        this.terrainBuildMs=this.terrainBuildMaxMs=this.terrainBuilds=0;
        this.cacheHits=this.cacheExpired=this.cacheEvicted=0;
        this.nextCacheExpiry=Infinity;
    }
    retryFailed(){this.errors.clear();this.blocked.clear();for(const t of this.tiles.values())if(t.terrain)t.terrain.failedLevel=null;this.lodDirty=true;this.settled=false;}
    syncOrigin(){
        const o=this.world.origin;
        if(o===this.origin)return;
        this.origin=o;
        for(const t of this.tiles.values())if(t.terrain){
            const a=t.terrain;
            a.transform.set(t.entities[0].transform.update());
            a.bounds=worldBounds(a.levels[0].geometry.heightfieldLOD,a.transform);
        }
        this.lodDirty=true;
        this.lodCheckAt=-Infinity;
        this.priorityTime=-Infinity;
    }
    select(camera){
        if(!camera?.active)return null;
        const reach=cameraReach(camera.getComponent('camera'),this.r);
        if(!reach)return null;
        const m=camera.transform.update(),size=this.chunkSize,x=gridIndex(m[12]+this.world.origin[0],size),z=gridIndex(m[14]+this.world.origin[2],size);
        if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||Math.abs(x)>Number.MAX_SAFE_INTEGER-maxRadius-2||Math.abs(z)>Number.MAX_SAFE_INTEGER-maxRadius-2)return null;
    // Include horizontal/vertical frustum corner reach, not just forward depth.
    const requested=Math.ceil(reach/size)+1,radius=Math.min(maxRadius,requested);return {x,z,radius,requested};}
    distance(t){return Math.max(Math.abs(t.x-this.center.x),Math.abs(t.z-this.center.z));}
    prioritize(camera,force=false){
        if(this.settled)return;
        const now=performance.now();
        if(!force&&now-(this.priorityTime??-Infinity)<100)return;
        const snapshot=this.visibility.snapshot(camera,now);
        this.priorityTime=now;
        if(!force&&this.priorityRevision===snapshot?.revision)return;
        this.priorityRevision=snapshot?.revision;
        for(const t of this.order){
            let hint=0;
            if(t.d>1){
                if(this.bounds){
                    try{
                        const b=this.bounds(t.x,t.z);
                        hint=classifyStreamingBounds(snapshot,b?{low:this.world.toLocal(b.low),high:this.world.toLocal(b.high)}:b);
                    }catch{
                        hint=0;
                    }
                }else hint=chunkDirectionHint(snapshot,t.x-this.world.origin[0]/this.chunkSize,t.z-this.world.origin[2]/this.chunkSize,this.chunkSize);
            }
            t.hint=hint;
            t.priority=requestPriority(t.d2,hint);
            const pending=this.pending.get(t.k);
            if(pending){
                pending.priority=t.priority;
                pending.d2=t.d2;
            }
        }
        this.order.sort((a,b)=>a.priority-b.priority||a.d-b.d||a.d2-b.d2||a.x-b.x||a.z-b.z);
    }
    refresh(center,now){
        this.center=center;
        const {x,z,radius}=center,order=[];
        for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){
            const tx=x+dx,tz=z+dz;
            if(this.contains(tx,tz))order.push({x:tx,z:tz,k:key(tx,tz),d:Math.max(Math.abs(dx),Math.abs(dz)),d2:dx*dx+dz*dz});
        }
        order.sort((a,b)=>a.d-b.d||a.d2-b.d2||a.x-b.x||a.z-b.z);
        this.order=order;
        this.wanted=new Set(order.map(t=>t.k));
        for(const k of this.pending.keys())if(!this.wanted.has(k))this.cancel(k);else this.pending.get(k).d=this.distance(this.pending.get(k));
        this.nextCacheExpiry=Infinity;
        const ttl=this.r.resourcePolicy.streamingCacheTTL();
    for(const [k,t] of this.tiles){
            const distance=this.distance(t);
            if(distance>radius+2||!this.contains(t.x,t.z)){
                this.release(k);
                continue;
            }
            if(this.wanted.has(k)){
                if(t.cacheUntil)this.cacheHits++;
                t.cacheUntil=0;
                continue;
            }
        if(distance<=radius+1&&!t.cacheUntil)continue;
        if(!ttl||t.terrain||t.lightmaps){this.release(k);continue;}
        t.cacheUntil||=now+ttl;this.nextCacheExpiry=Math.min(this.nextCacheExpiry,t.cacheUntil);
    }
    this.trimCache();for(const k of this.errors.keys())if(!this.wanted.has(k))this.errors.delete(k);this.blocked.clear();this.settled=false;}
    validate(data){
        if(data===null)return {items:[],bytes:0};
        if(!Array.isArray(data)||data.length>maxItems)throw Error('Invalid visual chunk payload');
        let bytes=0;
        const geometries=new Set();
        for(const item of data){
            if(!item||!this.r.materials.has(item.material)||!finite3(item.position)||item.scale!==undefined&&!finite3(item.scale)||item.rotation!==undefined&&!finite3(item.rotation)||item.color!==undefined&&(item.color?.length!==4||!Array.from(item.color).every(Number.isFinite)))throw Error('Invalid visual chunk item');
            if(item.geometry){
                if(item.mesh)throw Error('Choose geometry or shared mesh');
                const g=item.geometry;
                if(!(g.vertices instanceof Float32Array)||!g.vertices.length||g.vertices.length%8||!g.vertices.every(Number.isFinite)||!(g.indices instanceof Uint16Array||g.indices instanceof Uint32Array)||!g.indices.length||g.indices.length%3||!g.indices.every(i=>i<g.vertices.length/8)||!Number.isFinite(g.radius)||g.radius<0)throw Error('Invalid visual geometry');
                if(!geometries.has(g)){
                    bytes+=staticLODBytes(g);
                    geometries.add(g);
                }
            }else if(!this.r.meshes.has(item.mesh)||item.mesh.skinAsset)throw Error('Invalid shared static mesh');
            if(item.lightmap!==undefined){
                const {atlas,rect}=item.lightmap??{},m=item.material,limit=this.r.device.limits.maxTextureDimension2D;
                if(!this.r.atlasPipeline||m.lightmap||m.water||m.customPipeline||m.alphaMode!=='opaque'||m.data[7]>.5||!(item.geometry?.uv2??item.mesh?.uv2)||item.wind||!atlas||!Number.isSafeInteger(atlas.width)||!Number.isSafeInteger(atlas.height)||atlas.width<1||atlas.height<1||atlas.width>limit||atlas.height>limit||(atlas.rgb==null&&atlas.ktx2==null)||atlas.rgb!=null&&(!(atlas.rgb instanceof Float32Array)||atlas.rgb.length!==atlas.width*atlas.height*3)||atlas.ktx2!=null&&!(atlas.ktx2 instanceof Uint8Array||atlas.ktx2 instanceof ArrayBuffer)||!['auto','rgba16float','rgb9e5ufloat'].includes(atlas.format??'auto'))throw Error('Invalid regional lightmap descriptor or unprepared atlas pipeline');
                lightmapRect(atlas,rect);
            }
        }
        return {items:data,bytes};
    }
    // The optional terrain descriptor is CPU-only. Only one of its levels
    // owns a GPU mesh; subsequent items can reference creator-owned shared meshes.
    // Source admission shares the static GLB CPU budget.
    terrainSource(items,p){
        if(!this.heightfieldLOD||!items.length||items.some((i,index)=>index>0&&i.geometry)||!p.workerPrepared)return null;
        const item=items[0],g=item.geometry,meta=g?.heightfieldLOD;
        if(g?.uv2||!meta||!finite3(meta.low)||!finite3(meta.high)||!Array.isArray(meta.lods)||!meta.lods.length||meta.lods.length>3)return null;
        const n=g.gridSize;if(!Number.isInteger(n)||n<5||n>129||(n-1)%4||g.vertices.length!==n*n*8||g.indices.length!==(n-1)**2*6)return null;
        const levels=[{geometry:g,error:0},...meta.lods];let sourceBytes=staticLODBytes(g),prev=g.indices.length,error=0;
        for(const l of meta.lods){
            if(!Number.isFinite(l.error)||l.error<=0||l.error<error||!Number.isInteger(l.indexCount)||l.indexCount<3||l.indexCount%3||l.indexCount>=prev||!Number.isInteger(l.vertexCount)||l.vertexCount<3||l.vertexCount>n*n||l.geometry||terrainLevelBytes(l)>=staticLODBytes(g))return null;
            if(l.mask!==undefined){
                if(!(l.mask instanceof Uint8Array)||l.mask.length!==((n-1)/2)**2||!l.mask.every(v=>v<=1)||l.stride!==undefined)return null;
                sourceBytes+=l.mask.byteLength;
            }else if(l.stride!==2&&l.stride!==4)return null;
            prev=l.indexCount;error=l.error;}
        sourceBytes=Math.max(sourceBytes,p.preparedBytes??0);
        if(this.staticAssets?.preparing||this.sourceBytes+sourceBytes>this.r.resourcePolicy.streamingSourceBudget(this.staticAssets?.sourceBytes??0))return null;
        const transform=compose(this.world.toLocal(item.position),item.rotation??[0,0,0],item.scale??[1,1,1]),bounds=worldBounds(meta,transform);
        return {levels,sourceBytes,transform,bounds,level:0,failedLevel:null};
    }
    terrainLevel(t){const a=t.terrain;if(!a||!this.terrainLODEnabled||this.r.lod?.enabled===false||this.distance(t)<=1)return 0;
        for(let i=a.levels.length-1;i>0;i--)if(useSimplifiedProxy(a.levels[i].error,a.transform,a.bounds,this.lodSnapshot,this.lodProfile,a.level>=i,true))return i;return 0;
    }
    updateTerrainLOD(nearOnly=false){if(!this.lodDirty)return false;if(!nearOnly){this.lodDirty=false;this.terrainBlocked=0;}let candidate=null;
        for(const t of this.tiles.values()){
            const a=t.terrain;
            if(!a||!this.wanted.has(key(t.x,t.z))||nearOnly&&this.distance(t)>1)continue;
            if(a.selectionRevision!==this.lodRevision){
                a.targetLevel=this.terrainLevel(t);
                a.selectionRevision=this.lodRevision;
            }
            const level=a.targetLevel;
            if(level===a.level){
                a.failedLevel=null;
                continue;
            }
            if(a.failedLevel===level)continue;
            const bytes=terrainLevelBytes(a.levels[level]);
            if(this.bytes+bytes>this.budget()){
                if(!nearOnly)this.terrainBlocked++;
                continue;
            }
            const d=this.distance(t),refine=level<a.level;
            if(!candidate||Number(refine)>Number(candidate.refine)||refine===candidate.refine&&d<candidate.d)candidate={t,a,level,bytes,d,refine};
        }
        if(!candidate)return false;const {t,a,level,bytes}=candidate;const begin=performance.now();let mesh,geometry;
        try{
            geometry=this.buildTerrainLevel(a,level);
            mesh=this.r.createMesh(geometry);
            t.entities[0].updateComponent('render',{mesh});
        }catch(e){
            if(mesh)releaseStaticMesh(this.r,mesh);
            a.failedLevel=level;
            this.terrainFailures++;
            this.lodDirty=true;
            this.settled=false;
            return true;
        }
        releaseStaticMesh(this.r,t.meshes[0]);
        this.bytes+=bytes-t.bytes;
        t.bytes=bytes;
        t.triangles+=(mesh.indexCount-t.meshes[0].indexCount)/3;
        t.meshes[0]=mesh;
        a.level=level;
        a.failedLevel=null;
        this.terrainTransitions++;
        this.uploadBytes+=bytes;
        this.uploadMs=performance.now()-begin;
        this.lodDirty=true;
        this.settled=false;
        return true;
    }
    buildTerrainLevel(a,level){
        const l=a.levels[level];
        if(l.geometry)return l.geometry;
        const start=performance.now(),g=materializeHeightfieldLOD(a.levels[0].geometry,l),ms=performance.now()-start;
        this.terrainBuilds++;
        this.terrainBuildMs+=ms;
        this.terrainBuildMaxMs=Math.max(this.terrainBuildMaxMs,ms);
        return g;
    }
    commit(p){
        this.pending.delete(p.k);
        if(p.error){
            this.errors.set(p.k,String(p.error.message??p.error));
            return;
        }
        let entities=[],meshes=[],bytes=0,lightmaps=null;
        const begin=performance.now();
        try{
            let prepared=this.validate(p.data);
            const terrain=this.terrainSource(prepared.items,p);
            if(terrain){
                terrain.level=this.terrainLevel({...p,terrain});
                terrain.targetLevel=terrain.level;
                terrain.selectionRevision=this.lodRevision;
                if(terrain.level)prepared.bytes=terrainLevelBytes(terrain.levels[terrain.level]);
            }
            bytes=prepared.bytes;
            if(p.workerPrepared&&bytes>this.jobs.maxBytes)throw Error('Visual chunk upload exceeds worker byte budget');
    // Cold imported pages have no claim on the budget of requested tiles.
    if(prepared.items.length<=maxActants){this.evictCached(Math.max(0,this.bytes+bytes-this.budget()));this.staticAssets?.evictCached(Math.max(0,this.bytes+bytes-this.budget()));}
    if(bytes>this.budget()||prepared.items.length>maxActants){this.blocked.set(p.k,bytes);return;}
    // Evict hysteresis-only or more distant regions before denying a near load.
    if(this.bytes+bytes>this.budget()||this.actantCount+prepared.items.length>maxActants){
                const evict=[...this.tiles.entries()].filter(([k,t])=>!this.wanted.has(k)||this.distance(t)>p.d).sort((a,b)=>Number(this.wanted.has(a[0]))-Number(this.wanted.has(b[0]))||this.distance(b[1])-this.distance(a[1]));
                for(const [k] of evict){
                    if(this.bytes+bytes<=this.budget()&&this.actantCount+prepared.items.length<=maxActants)break;
                    const old=this.tiles.get(k);
                    if(old.cacheUntil)this.cacheEvicted++;
                    this.release(k);
                    if(this.wanted.has(k))this.blocked.set(k,old.bytes);
                }
            }
    if(this.bytes+bytes>this.budget()||this.actantCount+prepared.items.length>maxActants){this.blocked.set(p.k,bytes);return;}
    if(terrain?.level)prepared.items=[{...prepared.items[0],geometry:this.buildTerrainLevel(terrain,terrain.level)},...prepared.items.slice(1)];
    const cache=new Map();
            let remainingGeometry=bytes;
            for(const item of prepared.items){
                let material=item.material;
                if(item.lightmap){
                    lightmaps??={owner:{},atlases:new Map(),variants:new Map(),materials:[],fallbacks:0,sourceBytes:0};
                    material=this.regionalMaterial(item,lightmaps,remainingGeometry);
                }
                let mesh=item.mesh;
                if(item.geometry){
                    mesh=cache.get(item.geometry);
                    if(!mesh){
                        mesh=this.r.createMesh(item.geometry);
                        cache.set(item.geometry,mesh);
                        meshes.push(mesh);
                        remainingGeometry-=staticLODBytes(item.geometry);
                    }
                }
                const e=this.world.createActant(item.name??'Visual chunk');
                entities.push(e);
                if(item.enabled===false)e.setEnabled(false);
                e.transform.setPosition(...this.world.toLocal(item.position)).setScale(...(item.scale??[1,1,1])).setRotation(...(item.rotation??[0,0,0]));
                e.addComponent('render',{
                    mesh,
                    material,
                    color:item.color,
                    mobility:'static',
                    lod:item.geometry?false:item.lod??false,
                    impostor:item.geometry?false:item.impostor??false,
                    castShadows:item.castShadows!==false,
                    occluder:item.occluder
                });
                if(item.wind)e.addComponent('wind',item.wind);
                if(item.lightmap&&material!==item.material)this.r.setLightmapChart(e,item.lightmap.rect);
            }
    if(lightmaps){lightmaps.textures=[...new Set([...lightmaps.atlases.values()].filter(Boolean))];delete lightmaps.atlases;delete lightmaps.variants;}
    this.tiles.set(p.k,{
                x:p.x,
                z:p.z,
                entities,
                meshes,
                bytes,
                terrain,
                lightmaps,
                sharedInstances:prepared.items.filter(i=>!i.geometry).length,
                triangles:prepared.items.reduce((n,i)=>n+(i.geometry?.indices.length??i.mesh.indexCount)/3,0)
            });
            this.bytes+=bytes;
            this.sourceBytes+=terrain?.sourceBytes??0;
            this.actantCount+=entities.length;
            this.loaded++;
            this.uploadBytes+=bytes;
    }catch(e){
            for(const actant of entities)actant.destroy();
            for(const m of meshes){
                releaseStaticMesh(this.r,m);
            }
            this.releaseLightmaps(lightmaps);
            this.errors.set(p.k,String(e.message??e));
        }finally{
            this.uploadMs=performance.now()-begin;
        }
    }
    start(t){
        const p={...t,controller:new AbortController(),done:false,preparedBytes:0};
        this.pending.set(t.k,p);
        const context={signal:p.controller.signal,chunkSize:this.chunkSize};
        const current=()=>!context.signal.aborted&&this.pending.get(t.k)===p;
        const fail=error=>{
            if(current()){
                p.error=error??Error('Visual source failed');
                p.done=true;
            }
        };
        const ready=(data,bytes=0)=>{
            if(current()){
                p.data=data;
                p.preparedBytes=bytes;
                p.done=true;
                this.peakPreparedBytes=Math.max(this.peakPreparedBytes,this.preparedBytes());
            }
        };
    try{
            let value;
            const jobs=this.jobs;
            if(jobs&&!jobs.unavailable){
                try{
                    value=jobs.submit(t.x,t.z,{...context,heightfieldLOD:this.heightfieldLOD});
                }catch(error){
                    if(!jobs.unavailable)throw error;
                }
                if(value){
                    p.promise=value.then(result=>{
                        if(current()){
                            const begin=performance.now();
                            try{
                                const data=jobs.resolve(result.payload,t.x,t.z,context);
                                p.workerPrepared=true;
                                ready(data,result.bytes);
                            }finally{
                                const ms=performance.now()-begin;
                                this.resolveMainMs+=ms;
                                this.resolveMainMaxMs=Math.max(this.resolveMainMaxMs,ms);
                            }
                        }
                    }).catch(fail);
                    return p;
                }
            }
    if(jobs)this.fallbackChunks++;
            value=this.source(t.x,t.z,context);
            if(value&&typeof value.then==='function')p.promise=Promise.resolve(value).then(data=>ready(data),fail);else ready(value);
    }catch(e){fail(e);}return p;}

    update(camera,{allowUpload=true,now=performance.now()}={}){
        this.syncOrigin();
        if(!this.enabled)return false;
        const begin=performance.now();
        try{
            this.expireCache(now);
            if(this.lastCacheBudget!==this.r.resourcePolicy.streamingCacheBudget())this.trimCache();
            const center=this.select(camera);
            if(!center)return false;
            const signature=key(center.x,center.z)+','+center.radius;
            const cap=this.budget();
            const centerChanged=signature!==this.signature;
            if(centerChanged){
                this.signature=signature;
                this.refresh(center,now);
                this.prioritize(camera,true);
            }else if(cap>this.lastBudget){
                for(const [k,bytes] of this.blocked)if(this.bytes+bytes<=cap){
                    this.blocked.delete(k);
                    this.settled=false;
                }
            }
            this.center=center;
            const budgetChanged=cap!==this.lastBudget;
            this.lastBudget=cap;
    if(this.heightfieldLOD){
                const now=performance.now(),profile=this.r.lod?.adaptiveProfile??this.r.lod?.profile??this.r.resourcePolicy.plan.lodProfile,policy=[profile,this.terrainLODEnabled,this.r.lod?.enabled,this.r.width,this.r.height].join(',');
                if(centerChanged||policy!==this.lodPolicySignature||now>=this.lodCheckAt){
                    this.lodCheckAt=now+100;
                    this.lodSnapshot=this.visibility.snapshot(camera,now);
                    this.lodProfile=profile;
                    this.lodPolicySignature=policy;
                    const sig=[this.lodSnapshot?.revision,policy,signature].join(',');
                    if(sig!==this.lodSignature){
                        this.lodSignature=sig;
                        this.lodRevision++;
                        this.lodDirty=true;
                    }
                }
                if(budgetChanged)this.lodDirty=true;
            }
    if(this.bytes>cap){
                const evict=[...this.tiles.entries()].sort((a,b)=>this.distance(b[1])-this.distance(a[1]));
                for(const [k,t] of evict){
                    if(this.bytes<=cap)break;
                    if(t.bytes){
                        if(t.cacheUntil)this.cacheEvicted++;
                        this.release(k);
                        if(this.wanted.has(k))this.blocked.set(k,t.bytes);
                    }
                }
                this.settled=false;
            }
    if(this.settled)return allowUpload&&this.updateTerrainLOD();if(allowUpload&&this.sourceBytes&&this.updateTerrainLOD(true))return true;this.prioritize(camera);
    // At most one GPU commit per frame. Never wait on IO in the render loop.
    let committed=false,ready=null;
            for(const p of this.pending.values())if(p.done&&(!ready||(p.priority??p.d2)<(ready.priority??ready.d2)))ready=p;
            if(ready&&allowUpload){
                this.commit(ready);
                committed=true;
            }
    if(this.pending.size<(this.jobs&&!this.jobs.unavailable?this.jobs.limit:2)){
                const next=this.order.find(t=>!this.tiles.has(t.k)&&!this.pending.has(t.k)&&!this.errors.has(t.k)&&!this.blocked.has(t.k));
                if(next){
                    const p=this.start(next);
                    if(p.done&&allowUpload&&!committed){
                        this.commit(p);
                        committed=true;
                    }
                }
            }
    this.settled=this.pending.size===0&&this.order.every(t=>this.tiles.has(t.k)||this.errors.has(t.k)||this.blocked.has(t.k));
            if(this.settled){
                if(allowUpload&&!committed)committed=this.updateTerrainLOD();else if(this.sourceBytes&&this.lodDirty)this.settled=false;
            }
            return committed;
    }finally{this.lastMs=performance.now()-begin;}}
    report(){
        let residentActants=0,residentTriangles=0,ownedMeshes=0,sharedInstances=0,lightmapFallbacks=0,cachedChunks=0,cachedBytes=0,cachedActants=0;
        const atlasTextures=new Set();
        const terrainLevels=[0,0,0,0];
        let terrainFullTriangles=0,terrainFullBytes=0;
        for(const t of this.tiles.values()){
            if(t.cacheUntil){
                cachedChunks++;
                cachedBytes+=t.bytes;
                cachedActants+=t.entities.length;
            }
            residentActants+=t.entities.length;
            residentTriangles+=t.triangles;
            ownedMeshes+=t.meshes.length;
            sharedInstances+=t.sharedInstances??0;
            if(t.lightmaps){
                lightmapFallbacks+=t.lightmaps.fallbacks;
                for(const h of t.lightmaps.textures)atlasTextures.add(h);
            }
            if(t.terrain){
                terrainLevels[t.terrain.level]++;
                terrainFullTriangles+=t.terrain.levels[0].geometry.indices.length/3;
                terrainFullBytes+=staticLODBytes(t.terrain.levels[0].geometry);
            }
        }
        return {
            enabled:this.enabled,
            chunkSize:this.chunkSize??0,
            radius:this.enabled?(this.center?.radius??0):0,
            requestedRadius:this.enabled?(this.center?.requested??0):0,
            desiredChunks:this.order.length,
            residentChunks:this.tiles.size,
            cache:{
                chunks:cachedChunks,
                bytes:cachedBytes,
                actants:cachedActants,
                budgetBytes:this.r.resourcePolicy.streamingCacheBudget(),
                hits:this.cacheHits,
                expired:this.cacheExpired,
                evicted:this.cacheEvicted,
                ttlMs:this.r.resourcePolicy.streamingCacheTTL()
            },
            missingChunks:this.order.filter(t=>!this.tiles.has(t.k)).length,
            pendingChunks:this.pending.size,
            failedChunks:this.errors.size,
            firstError:this.errors.values().next().value??null,
            budgetBlockedChunks:this.blocked.size,
            residentActants,
            residentTriangles,
            ownedMeshes,
            sharedInstances,
            geometryBytes:this.bytes,
            lightmaps:{residentAtlases:atlasTextures.size,residentBytes:[...atlasTextures].reduce((n,h)=>n+h.bytes,0),fallbackReceivers:lightmapFallbacks},
            terrainLOD:{
                enabled:this.heightfieldLOD===true&&this.terrainLODEnabled,
                levels:terrainLevels,
                sourceBytes:this.sourceBytes,
                sourceBudget:this.r.resourcePolicy.streamingSourceBudget(this.staticAssets?.sourceBytes??0),
                fullTriangles:terrainFullTriangles,
                fullBytes:terrainFullBytes,
                transitions:this.terrainTransitions,
                transitionBlocked:this.terrainBlocked,
                failures:this.terrainFailures,
                materializations:this.terrainBuilds,
                materializeMs:this.terrainBuildMs,
                materializeMaxMs:this.terrainBuildMaxMs
            },
            geometryBudget:this.enabled?this.budget():0,
            loadedChunks:this.loaded,
            unloadedChunks:this.unloaded,
            cancelledChunks:this.cancelled,
            settled:this.settled,
            priority:{outside:this.order.filter(t=>t.hint===1).length,occluded:this.order.filter(t=>t.hint===2).length},
            updateMs:this.lastMs,
            preparedBytes:this.preparedBytes(),
            peakPreparedBytes:this.peakPreparedBytes,
            uploadedGeometryBytes:this.uploadBytes,
            lastCommitMs:this.uploadMs,
            fallbackChunks:this.fallbackChunks,
            resolveMainMs:this.resolveMainMs,
            resolveMainMaxMs:this.resolveMainMaxMs,
            worker:this.jobs?.report()??null
        };
    }
}
