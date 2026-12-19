import {meshPipeline} from '../gpu/vertex-layout.js';
import { buf, makeGroup } from '../gpu/bindings.js';

// Half-resolution, power-of-two padded maximum-depth pyramid. Padding and
// uncovered pixels are far depth (1); they can never cause false occlusion.
export function pyramidLayout(width,height){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Invalid depth size');
    const w=2**Math.ceil(Math.log2(Math.ceil(width/2))),h=2**Math.ceil(Math.log2(Math.ceil(height/2)));
    const levels=[];let bytes=0;
    for(let x=w,y=h;;x=Math.max(1,x>>1),y=Math.max(1,y>>1)){
        levels.push([x,y]);bytes+=x*y*4;if(x===1&&y===1)break;
    }
    return {width:w,height:h,levels,bytes};
}
export const pyramidWGSL=/* wgsl */`
@group(0) @binding(0) var depth:texture_depth_2d;
@group(0) @binding(1) var outputDepth:texture_storage_2d<r32float,write>;
@compute @workgroup_size(8,8) fn base(@builtin(global_invocation_id) id:vec3u){
 let outSize=textureDimensions(outputDepth);if(any(id.xy>=outSize)){return;}
 let size=textureDimensions(depth);var z=0.0;
 for(var y=0u;y<2u;y++){for(var x=0u;x<2u;x++){
  let p=id.xy*2u+vec2u(x,y);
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

export class OcclusionManager {
    constructor(renderer){
        this.r=renderer;this.device=renderer.device;this.resources=renderer.resources;
        this.enabled=true;this.bias=.0002;this.active=false;this.generation=0;this.cache=true;this.valid=false;this.dirty=false;this.cachedVP=new Float32Array(16);
        this.data=new ArrayBuffer(16);this.u=new Uint32Array(this.data);this.f=new Float32Array(this.data);
        this.drawCalls=0;this.dispatches=0;this.occluderCount=0;
    }
    async init(cullingModule,compile){
        const d=this.device,m=await compile(pyramidWGSL,'Hi-Z depth pyramid');
        // r32float is unfilterable unless an optional feature is present. Explicit
        // layouts are required; auto layout can demand filterable float textures.
        const stage=GPUShaderStage.COMPUTE;
        const storage={binding:1,visibility:stage,storageTexture:{access:'write-only',format:'r32float',viewDimension:'2d'}};
        const base=d.createBindGroupLayout({entries:[{binding:0,visibility:stage,texture:{sampleType:'depth'}},storage]});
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
    prepare(){
        const r=this.r;this.drawCalls=0;this.dispatches=0;this.occluderCount=0;
        for(const b of r.batches.values())this.occluderCount+=b.occluderCount;
        this.active=!!(this.enabled&&r.culling&&this.occluderCount);
        if(!this.active){this.release();this.dirty=false;return;}
        if(this.depth!==r.depth){
            this.release();this.depth=r.depth;this.layout=pyramidLayout(r.width,r.height);
            const {width,height,levels,bytes}=this.layout;
            const u=GPUTextureUsage;
            this.texture=this.resources.texture('Hi-Z max depth pyramid',{size:[width,height],mipLevelCount:levels.length,format:'r32float',usage:u.TEXTURE_BINDING|u.STORAGE_BINDING},bytes);
            this.uniform=this.resources.buffer('Hi-Z parameters',16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
            this.view=this.texture.createView();
            const views=levels.map((_,i)=>this.texture.createView({baseMipLevel:i,mipLevelCount:1}));
            const group=(pipeline,entries)=>this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:entries.map(([binding,resource])=>({binding,resource}))});
            this.groups=views.map((v,i)=>i?group(this.reduce,[[1,v],[2,views[i-1]]]):group(this.base,[[0,r.depthView],[1,v]]));
            this.generation++;
        }
        this.dirty=!this.cache||!this.valid||this.cachedRevision!==r.occluderRevision||!this.cachedVP.every((v,i)=>v===r.vp[i]);
        if(this.dirty)this.valid=false;
        this.u[0]=r.width;this.u[1]=r.height;this.u[2]=this.layout.levels.length;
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
        const r=this.r,d=this.device, common=[buf(r.cameraBuffer),buf(b.instances,b.items.length*r.instanceStride),buf(b.visible)];
        return b.occlusion={generation:this.generation,select:makeGroup(d,this.selectOccluders,0,[...common,buf(b.args)]),depth:makeGroup(d,r.occluderPipeline,0,common),filter:makeGroup(d,this.filter,0,[...common,buf(b.args),this.view,buf(this.uniform)])};
    }
    renderDepth(encoder){
        const r=this.r;
        // Reuse main visibility scratch. The final visibility pass overwrites it.
        r.dispatchVisibility(encoder,this.selectOccluders,b=>this.groupsFor(b).select,b=>b.occluderCount>0,'Select opaque occluders',this.orderedSelect);
        const pass=encoder.beginRenderPass({label:'Occluder depth prepass',colorAttachments:[],depthStencilAttachment:{view:r.depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
        let pipeline=null;
        for(const b of r.batches.values())if(b.occluderCount){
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
    stats(){return {occlusionCached:this.active&&!this.dirty,occlusionActive:this.active,occluders:this.occluderCount,occlusionDrawCalls:this.drawCalls,occlusionDispatches:this.dispatches,hiZMips:this.layout?.levels.length??0,hiZBytes:this.layout?.bytes??0};}
}
