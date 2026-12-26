import {rigidBounds,VisibilityCells,occlusionFields,occlusionPlan} from './visibility-cells.js';
import {worldFields,chunkSizeField} from '../streaming/world-grid.js';
import {meshPipeline} from '../gpu/vertex-layout.js';
import { buf, makeGroup } from '../gpu/bindings.js';
import {CELL_BITS,CELLS_PER_WORD,CELL_DEPTH,CELL_HIDDEN,BOUNDS_WORDS,maskWords,visibilityWords} from './visibility-metrics.js';

// Mark hidden targets first. A proven target cannot also contribute depth.
function markCell({b,i},state){
    const bits=b.cellBits??=new Uint32Array(maskWords(b.capacity));
    const word=Math.floor(i/CELLS_PER_WORD);
    const shift=(i%CELLS_PER_WORD)*CELL_BITS;
    if((bits[word]>>>shift)&(CELL_DEPTH|CELL_HIDDEN))return false;
    bits[word]|=state<<shift;
    b.maskUsed=true;
    return true;
}

// Reduced, power-of-two padded maximum-depth pyramid. Padding and
// uncovered pixels are far depth (1); they can never cause false occlusion.
export function pyramidLayout(width,height,reduction=2){
    if(![2,4,8].includes(reduction))throw Error('Invalid depth reduction');
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Invalid depth size');
    const w=2**Math.ceil(Math.log2(Math.ceil(width/reduction))),h=2**Math.ceil(Math.log2(Math.ceil(height/reduction)));
    const levels=[];let bytes=0;
    for(let x=w,y=h;;x=Math.max(1,x>>1),y=Math.max(1,y>>1)){
        levels.push([x,y]);bytes+=x*y*4;if(x===1&&y===1)break;
    }
    return {width:w,height:h,levels,bytes};
}
export const pyramidWGSL=/* wgsl */`
@group(0) @binding(3) var<uniform> pyramidParams:vec4u;
@group(0) @binding(0) var depth:texture_depth_2d;
@group(0) @binding(1) var outputDepth:texture_storage_2d<r32float,write>;
@compute @workgroup_size(8,8) fn base(@builtin(global_invocation_id) id:vec3u){
 let outSize=textureDimensions(outputDepth);if(any(id.xy>=outSize)){return;}
 let size=textureDimensions(depth);var z=0.0;
 let stride=1u<<(pyramidParams.z>>16u);
 for(var y=0u;y<stride;y++){for(var x=0u;x<stride;x++){
  let p=id.xy*stride+vec2u(x,y);
  if(any(p>=size)){z=1.0;}else{z=max(z,textureLoad(depth,vec2i(p),0));}
 }}
 textureStore(outputDepth,vec2i(id.xy),vec4f(z,0.0,0.0,0.0));
}
@group(0) @binding(2) var previous:texture_2d<f32>;
@compute @workgroup_size(8,8) fn reduce(@builtin(global_invocation_id) id:vec3u){
 if(any(id.xy>=textureDimensions(outputDepth))){return;}
 let limit=textureDimensions(previous)-1u;var z=0.0;
 for(var y=0u;y<2u;y++){for(var x=0u;x<2u;x++){
  let p=min(id.xy*2u+vec2u(x,y),limit);z=max(z,textureLoad(previous,vec2i(p),0).r);
 }}
 textureStore(outputDepth,vec2i(id.xy),vec4f(z,0.0,0.0,0.0));
}`;

// Only the target of each (target, witness) pair contributes to the mask.
// Cell coordinates and the wall proving a rejection may change independently.
function sameCellMask(previous,next){
    if(!previous||previous.row.length!==next.row.length||
        previous.selected.length!==next.selected.length)return false;
    for(let i=3;i<next.row.length;i+=2){
        if(previous.row[i]!==next.row[i])return false;
    }
    for(let i=0;i<next.selected.length;i++){
        if(previous.selected[i]!==next.selected[i])return false;
    }
    return true;
}

export class OcclusionManager {
    constructor(renderer){
        this.r=renderer;this.device=renderer.device;this.resources=renderer.resources;
        this.cells=new VisibilityCells(renderer);
        this.skippedDraws=0;this.probe=false;
        this.enabled=true;this.bias=.0002;this.active=false;this.generation=0;this.cache=true;this.valid=false;this.dirty=false;this.cachedVP=new Float32Array(16);
        this.boundsScratch=new Float32Array(BOUNDS_WORDS);
        this.data=new ArrayBuffer(16);this.u=new Uint32Array(this.data);this.f=new Float32Array(this.data);
        this.drawCalls=0;this.dispatches=0;this.occluderCount=0;
    }
    async init(cullingModule,compile){
        const defaults=schema=>Object.fromEntries(Object.entries(schema).map(([k,d])=>[k,d.value]));
        this.configure(defaults(occlusionFields),defaults(worldFields),chunkSizeField.value);
        const d=this.device,m=await compile(pyramidWGSL,'Hi-Z depth pyramid');
        // r32float is unfilterable unless an optional feature is present. Explicit
        // layouts are required; auto layout can demand filterable float textures.
        const stage=GPUShaderStage.COMPUTE;
        const storage={binding:1,visibility:stage,storageTexture:{access:'write-only',format:'r32float',viewDimension:'2d'}};
        const base=d.createBindGroupLayout({entries:[{binding:0,visibility:stage,texture:{sampleType:'depth'}},storage,{binding:3,visibility:stage,buffer:{type:'uniform'}}]});
        const reduce=d.createBindGroupLayout({entries:[storage,{binding:2,visibility:stage,texture:{sampleType:'unfilterable-float'}}]});
        const vis=d.createBindGroupLayout({entries:[0,1,2,3,4,5].map(binding=>({binding,visibility:stage,...(binding===4?{texture:{sampleType:'unfilterable-float'}}:{buffer:{type:binding===0||binding===5?'uniform':binding===1?'read-only-storage':'storage'}})}))});
        const layout=l=>d.createPipelineLayout({bindGroupLayouts:[l]});
        this.filterLayout=layout(vis);
        const pipeline=(module,entryPoint,l='auto')=>d.createComputePipelineAsync({layout:l,compute:{module,entryPoint}});
        [this.base,this.reduce,this.filter,this.selectOccluders]=await Promise.all([
            pipeline(m,'base',layout(base)),pipeline(m,'reduce',layout(reduce)),pipeline(cullingModule,'occlusion',this.filterLayout),pipeline(cullingModule,'occluders',this.r.visibilityLayout)
        ]);
    }
    release(){
        if(this.texture){this.resources.release(this.texture);this.resources.release(this.uniform);this.texture=null;this.uniform=null;this.uploadedParams=null;this.groups=null;this.layout=null;this.depth=null;this.view=null;this.valid=false;this.generation++;for(const b of this.r.batches.values())this.resetBatch(b);}
    }
    setScene(id){this.cells.setScene(id);}
    configure(settings,world,size){
        if(this.settings&&settings.automaticOccluders!==this.settings.automaticOccluders)this.r.revision=-1;
        this.settings=settings;this.world=world;this.enabled=settings.enabled;this.cache=settings.cache;
        this.cells.configure(settings,world,size);
        this.trial=null;this.plan=null;this.selection=null;this.valid=false;
    }
    bake(options){return this.cells.bake(options);}
    dispose(){this.cells.setScene(null);this.selection=null;this.release();}
    clearRuntime(){this.cells.clearRuntime();}
    snapshot(){
        const {current,items,size,chunkSize,baked,runtime,truncated}=this.cells;
        if(!this.enabled||!current)return null;
        const objects=items.map(({x,y,z,radius,flag,b,i})=>{
            const word=b.cellBits?.[Math.floor(i/CELLS_PER_WORD)]??0;
            const state=(word>>>((i%CELLS_PER_WORD)*CELL_BITS))&(CELL_DEPTH|CELL_HIDDEN);
            return {x,y,z,radius,hidden:state===CELL_HIDDEN,source:flag===1||state===CELL_DEPTH};
        });
        return {size:size*current.span,chunkSize,baked:baked.size,cached:runtime.size,
            truncated,cell:current.cell.slice(),objects};
    }
    // Snapshot the selection only on crossing a cell or changing geometry.
    // The tail follows the current binding length, not the reusable capacity.
    select(cell){
        const r=this.r,items=this.cells.items;
        const reuse=this.selectionGeneration===this.cells.generation&&sameCellMask(this.selection,cell);
        this.selectionGeneration=this.cells.generation;
        this.selection=cell;
        this.valid=false;
        this.trial=null;
        if(reuse){
            this.rejected=this.selectedRejects;
            return;
        }
        this.hasExplicitDepth=false;
        this.rejected=0;this.sources=0;this.omitted=0;
        for(const b of r.batches.values()){
            b.depthCount=b.explicitDepth??0;b.hiddenCount=0;b.cellHidden=false;
            b.maskDirty=!!b.maskUsed;
            if(b.maskUsed)b.cellBits.fill(0);
            b.maskUsed=false;
        }
        for(let i=3;i<cell.row.length;i+=2){
            const item=items[cell.row[i]];
            if(markCell(item,CELL_HIDDEN)){item.b.hiddenCount++;this.rejected++;}
        }
        for(const n of cell.selected){
            const item=items[n];
            if(item.flag>1&&markCell(item,CELL_DEPTH))item.b.depthCount++;
        }
        for(const b of r.batches.values()){
            b.cellHidden=b.hiddenCount===b.items.length;
            if(b.cellHidden)this.omitted++;
            this.sources+=b.depthCount;
            if(b.explicitDepth>0)this.hasExplicitDepth=true;
            if(r.orderedTransparency&&b.material.alphaMode==='blend')continue;
            this.uploadCell(b);
        }
        this.selectedRejects=this.rejected;
    }
    uploadCell(b){
        const count=b.items.length;
        const resized=b.maskLength!==count;
        const bounds=rigidBounds(b);
        // The bounds follow the active mask, even when capacity stays unchanged.
        if(resized||b.gpuBounds!==bounds){
            if(bounds){
                this.boundsScratch.set(bounds.low);
                this.boundsScratch.set(bounds.high,3);
                this.device.queue.writeBuffer(b.visible,visibilityWords(count,false)*4,this.boundsScratch);
            }
            b.gpuBounds=bounds;
            this.resetBatch(b);
        }
        if(resized||b.maskUsed||b.maskDirty){
            b.cellBits??=new Uint32Array(maskWords(b.capacity));
            this.device.queue.writeBuffer(b.visible,count*4,b.cellBits,0,maskWords(count));
            b.maskLength=count;
        }
    }
    // Compare paired, asynchronous timestamp samples from the same cell.
    // The fallback without timestamps is the configured deterministic policy.
    adapt(target){
        const r=this.r,p=r.profiler;
        if(this.hasExplicitDepth||!this.settings?.adaptive||!p?.supported||target||r.stats.instances<64)return true;
        const t=this.trial??={on:[],off:[],next:r.renderSerial+30};
        if(t.frame&&p.sample?.frame===t.frame){
            const ms=p.sample.gpuMs;
            if(ms>0&&Number.isFinite(ms)&&!p.sample.truncated)(t.enabled?t.on:t.off).push(ms);
            t.frame=0;t.next=r.renderSerial+15;
            if(t.off.length===3&&t.on.length===3){
                const median=a=>a.sort((a,b)=>a-b)[1],on=median(t.on),off=median(t.off);
                t.result={on,off,savedPercent:100*(off-on)/off};t.on=[];t.off=[];t.next=r.renderSerial+600;
            }
        }
        if(!p.pending&&r.renderSerial>=t.next){
            this.probe=true;t.enabled=t.on.length===t.off.length;t.frame=r.renderSerial;
            return t.enabled;
        }
        return !t.result||t.result.savedPercent>=0;
    }
    prepare(target){
        const r=this.r;
        this.drawCalls=this.dispatches=this.occluderCount=this.skippedDraws=0;
        this.probe=false;this.rejected=0;
        for(const b of r.batches.values())this.occluderCount+=b.occluderCount;
        const available=this.enabled&&r.culling&&this.occluderCount&&r.stats?.instances!==1;
        let depthEnabled=!!available;
        if(available&&this.settings){
            if(!this.plan||this.policy!==r.resourcePolicy?.plan||this.plannedQualityLevel!==(this.qualityLevel??0)){
                this.plannedQualityLevel=this.qualityLevel??0;
                this.policy=r.resourcePolicy?.plan;this.plan=occlusionPlan(this.settings,r.resourcePolicy,this.qualityLevel??0);
                this.bias=this.plan.depthBias;
            }
            if(this.cells.chunkSize!==r.worldChunkSize&&r.worldChunkSize)this.cells.configure(this.settings,this.world,r.worldChunkSize);
            const cell=this.cells.update(this.plan);
            if(this.selection!==cell)this.select(cell);
            this.rejected=this.selectedRejects;
            this.skippedDraws=this.omitted;this.occluderCount=this.sources;
            depthEnabled=this.settings.mode!=='baked'&&this.sources>0&&this.rejected<r.stats.instances-1&&this.adapt(target);
        }
        this.active=!!(depthEnabled||this.rejected);
        if(!this.active){this.release();this.dirty=false;return;}
        const reduction=this.plan?.depthReduction??2;
        if(this.depth!==r.depth||this.reduction!==reduction||this.depthEnabled!==depthEnabled){
            this.release();this.depth=r.depth;this.reduction=reduction;this.depthEnabled=depthEnabled;
            this.layout=depthEnabled?pyramidLayout(r.width,r.height,reduction):pyramidLayout(1,1);

            const {width,height,levels,bytes}=this.layout;
            const u=GPUTextureUsage;
            this.texture=this.resources.texture('Hi-Z max depth pyramid',{size:[width,height],mipLevelCount:levels.length,format:'r32float',usage:u.TEXTURE_BINDING|u.STORAGE_BINDING},bytes);
            this.uniform=this.resources.buffer('Hi-Z parameters',16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
            this.view=this.texture.createView();
            const views=levels.map((_,i)=>this.texture.createView({baseMipLevel:i,mipLevelCount:1}));
            const group=(pipeline,entries)=>this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:entries.map(([binding,resource])=>({binding,resource}))});
            this.groups=views.map((v,i)=>i?group(this.reduce,[[1,v],[2,views[i-1]]]):group(this.base,[[0,r.depthView],[1,v],[3,buf(this.uniform)]]));
            this.generation++;
        }
        this.dirty=depthEnabled&&(!this.cache||!this.valid||this.cachedRevision!==r.occluderRevision||!this.cachedVP.every((v,i)=>v===r.vp[i]));
        if(this.dirty)this.valid=false;
        this.u[0]=r.width;this.u[1]=r.height;
        // The high word stores the base reduction shift. Zero bypasses depth
        // for precomputed-only visibility without another shader variant.
        this.u[2]=depthEnabled?(this.layout.levels.length|(Math.log2(reduction)<<16)):0;
        this.f[3]=Number.isFinite(this.bias)?Math.max(0,this.bias):.0002;
        // Parameters depend on size and bias, not on camera or occluder motion.
        if(!this.uploadedParams||this.u.some((v,i)=>v!==this.uploadedParams[i])){
            this.device.queue.writeBuffer(this.uniform,0,this.data);
            this.uploadedParams??=new Uint32Array(this.u.length);
            this.uploadedParams.set(this.u);
        }
    }
    resetBatch(b){delete b.occlusion;}
    groupsFor(b){
        if(b.occlusion?.generation===this.generation)return b.occlusion;
        const r=this.r,d=this.device, common=[buf(r.cameraBuffer),buf(b.instances,b.items.length*r.instanceStride),buf(b.visible,4*visibilityWords(b.items.length,b.gpuBounds))];
        return b.occlusion={generation:this.generation,select:makeGroup(d,this.selectOccluders,0,[...common,buf(b.args)]),depth:makeGroup(d,r.occluderPipeline,0,common),filter:makeGroup(d,this.filter,0,[...common,buf(b.args),this.view,buf(this.uniform)])};
    }
    renderDepth(encoder){
        const r=this.r;
        // Reuse main visibility scratch. The final visibility pass overwrites it.
        r.dispatchVisibility(encoder,this.selectOccluders,b=>this.groupsFor(b).select,b=>(b.depthCount??b.occluderCount)>0,'Select opaque occluders',this.orderedSelect);
        const pass=encoder.beginRenderPass({label:'Occluder depth prepass',colorAttachments:[],depthStencilAttachment:{view:r.depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
        let pipeline=null;
        for(const b of r.batches.values())if(b.depthCount??b.occluderCount){
            const next=meshPipeline(r,r.occluderPipeline,b.mesh);if(next!==pipeline){pass.setPipeline(next);pipeline=next;}
            pass.setBindGroup(0,this.groupsFor(b).depth);r.drawBatch(pass,b);this.drawCalls++;this.dispatches++;
        }
        pass.end();
    }
    build(encoder){
        // Separate compute passes give every level an explicit usage boundary.
        for(let i=0;i<this.groups.length;i++){
            const [w,h]=this.layout.levels[i],pass=encoder.beginComputePass({label:`Hi-Z mip ${i}`});
            pass.setPipeline(i?this.reduce:this.base);pass.setBindGroup(0,this.groups[i]);pass.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(h/8));pass.end();this.dispatches++;
        }
        this.cachedVP.set(this.r.vp);this.cachedRevision=this.r.occluderRevision;
    }
    submitted(){if(this.active&&this.dirty)this.valid=true;}
    stats(){return {occlusionMode:this.settings?.mode,occlusionProcessing:this.plan?.processing,occlusionCacheError:this.cells.error,
        visibilityCellHits:this.cells.hits,visibilityCellMisses:this.cells.misses,visibilityCellBytes:this.cells.bytes,
        cellRejected:this.active?this.rejected:0,cellSkippedDraws:this.skippedDraws,occlusionAB:this.trial?.result??null,
        occlusionCached:this.active&&!this.dirty&&this.u[2]!==0,occlusionActive:this.active,occluders:this.occluderCount,occlusionDrawCalls:this.drawCalls,occlusionDispatches:this.dispatches,hiZMips:this.layout?.levels.length??0,hiZBytes:this.layout?.bytes??0};}
}
