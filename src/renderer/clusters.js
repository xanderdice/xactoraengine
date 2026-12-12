import { buf, makeGroup } from '../gpu/bindings.js';

// One bounded list per 3D cluster. Overflow is exact: fall back to the complete light list.
export const CLUSTER_CAPACITY = 64;
export const CLUSTER_STRIDE = CLUSTER_CAPACITY + 1;
export function clusterGrid(width,height,maxBytes,tile=96,slices=16) {
    let x=Math.max(1,Math.min(32,Math.ceil(width/tile))), y=Math.max(1,Math.min(32,Math.ceil(height/tile))), z=slices;
    while(x*y*z*CLUSTER_STRIDE*4>maxBytes && (x>1||y>1||z>1)) {
        if(x>=y&&x>1)x=Math.ceil(x/2);else if(y>1)y=Math.ceil(y/2);else z=Math.ceil(z/2);
    }
    return [x,y,z];
}
// Both compute and fragment use precisely the same coordinate system.
export const LIGHT_TYPE=/* wgsl */ `struct Light { position:vec4f, color:vec4f, direction:vec4f, params:vec4f }`;
export const clusterTypes = /* wgsl */ `
${LIGHT_TYPE}
struct ClusterParams { view:mat4x4f, grid:vec4u, projection:vec4f, viewport:vec4f }
const CLUSTER_CAPACITY:u32=${CLUSTER_CAPACITY}u;
const CLUSTER_STRIDE:u32=${CLUSTER_STRIDE}u;
`;
export const clusterWGSL = clusterTypes + /* wgsl */ `
@group(0) @binding(0) var<uniform> c:ClusterParams;
@group(0) @binding(1) var<storage,read> lights:array<Light>;
@group(0) @binding(2) var<storage,read_write> lists:array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;let g=c.grid.xyz;if(i>=g.x*g.y*g.z){return;}
 let x=i%g.x;let y=(i/g.x)%g.y;let z=i/(g.x*g.y);
 let sx=c.projection.x;let sy=c.projection.y;let near=c.projection.z;let far=c.projection.w;
 let l=(2.0*f32(x)/f32(g.x)-1.0)/sx;let r=(2.0*f32(x+1u)/f32(g.x)-1.0)/sx;
 let b=(1.0-2.0*f32(y+1u)/f32(g.y))/sy;let t=(1.0-2.0*f32(y)/f32(g.y))/sy;
 let d0=near*pow(far/near,f32(z)/f32(g.z));let d1=near*pow(far/near,f32(z+1u)/f32(g.z));
 let nrm=vec4f(sqrt(1.0+l*l),sqrt(1.0+r*r),sqrt(1.0+b*b),sqrt(1.0+t*t));
 let offset=i*CLUSTER_STRIDE;var count=0u;
 for(var j=0u;j<c.grid.w;j++){
  let light=lights[j];let p=(c.view*vec4f(light.position.xyz,1.0)).xyz;let d=-p.z;
  let radius=light.position.w+0.0001*(1.0+light.position.w+abs(d));
  if(d+radius<d0 || d-radius>d1){continue;}
  let distances=vec4f(p.x-l*d,r*d-p.x,p.y-b*d,t*d-p.y);
  if(any(distances < -radius*nrm)){continue;}
  if(count<CLUSTER_CAPACITY){lists[offset+1u+count]=j;}
  count+=1u;
  if(count>CLUSTER_CAPACITY){break;}
 }
 lists[offset]=count;
}`;
export const clusterFragment = /* wgsl */ `
@group(3) @binding(0) var<uniform> clusters:ClusterParams;
@group(3) @binding(1) var<storage,read> clusterLists:array<u32>;
fn clusterOffset(pixel:vec2f,world:vec3f)->u32 {
 let g=clusters.grid.xyz;let uv=clamp(pixel/clusters.viewport.xy,vec2f(0.0),vec2f(0.999999));
 let xy=min(vec2u(uv*vec2f(g.xy)),g.xy-1u);
 let depth=max(-(clusters.view*vec4f(world,1.0)).z,clusters.projection.z);
 let f=clamp(log(depth/clusters.projection.z)/log(clusters.projection.w/clusters.projection.z),0.0,0.999999);
 let z=min(u32(f*f32(g.z)),g.z-1u);
 return (xy.x+xy.y*g.x+z*g.x*g.y)*CLUSTER_STRIDE;
}
`;
export class ClusterManager {
    constructor(renderer){
        this.r=renderer;this.device=renderer.device;this.resources=renderer.resources;
        this.enabled=true;this.minLights=8;this.tileSize=96;this.depthSlices=16;this.maxBytes=8*1024*1024;
        this.data=new ArrayBuffer(112);this.f=new Float32Array(this.data);this.u=new Uint32Array(this.data);
        this.uniform=this.resources.buffer('cluster parameters',112,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
        this.listBytes=0;this.active=false;this.count=0;this.dispatches=0;
        this.cache=true;this.valid=false;this.cachedParams=new Uint32Array(28);this.cachedPositions=new Float32Array(0);this.cached=false;
    }
    async init(module){this.pipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:await module(clusterWGSL,'cluster lights'),entryPoint:'main'}});}
    prepare(count,near,far){
        const r=this.r, lim=this.device.limits;
        this.active=this.enabled&&count>=Math.max(1,this.minLights)&&far>near&&near>0;
        const maxBytes=Math.min(this.maxBytes,lim.maxStorageBufferBindingSize,lim.maxBufferSize);
        if(maxBytes<CLUSTER_STRIDE*4)this.active=false;
        const grid=this.active?clusterGrid(r.width,r.height,maxBytes,Math.max(16,this.tileSize),Math.max(1,Math.min(32,Math.floor(this.depthSlices)))):[1,1,1];
        this.count=this.active?grid[0]*grid[1]*grid[2]:0;
        const bytes=this.active?this.count*CLUSTER_STRIDE*4:4;
        if(bytes!==this.listBytes){
            this.resources.release(this.lists);this.lists=this.resources.buffer('cluster light lists',bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
            this.listBytes=bytes;this.renderGroup=null;this.computeGroup=null;this.valid=false;
        }
        if(!this.renderGroup||this.environmentRevision!==r.environment?.revision){this.renderGroup=makeGroup(this.device,r.pipeline,3,[buf(this.uniform),buf(this.lists),...(r.environment?.bindings()??[])]);this.environmentRevision=r.environment?.revision;}
        if(this.active&&(!this.computeGroup||this.boundLightBuffer!==r.lightBuffer)){
            this.computeGroup=makeGroup(this.device,this.pipeline,0,[buf(this.uniform),buf(r.lightBuffer),buf(this.lists)]);this.boundLightBuffer=r.lightBuffer;
        }
        this.f.set(r.view,0);this.u.set([...grid,this.active?count:0],16);this.f.set([r.proj[0],r.proj[5],near,far,r.width,r.height,0,0],20);
        // The assignment depends only on camera/grid and ordered light spheres, not radiance or shadows.
        const positions=r.lightData;
        this.cached=!!(this.active&&this.cache&&this.valid&&positions&&this.cachedParams.every((v,i)=>v===this.u[i]));
        if(this.cached)for(let i=0;i<count&&this.cached;i++)for(let j=0;j<4;j++)if(positions[i*16+j]!==this.cachedPositions[i*4+j]){this.cached=false;break;}
        if(!this.cached)this.valid=false;
        if(!this.cached)this.device.queue.writeBuffer(this.uniform,0,this.data);
        this.dispatches=0;
    }
    render(encoder){
        if(!this.active||this.cached)return;
        const p=encoder.beginComputePass({label:'Clustered light assignment'});p.setPipeline(this.pipeline);p.setBindGroup(0,this.computeGroup);p.dispatchWorkgroups(Math.ceil(this.count/64));p.end();this.dispatches=1;
        const positions=this.r.lightData,count=this.u[19];
        if(this.cache&&positions){
            if(this.cachedPositions.length<count*4)this.cachedPositions=new Float32Array(positions.length/4);
            this.cachedParams.set(this.u);
            for(let i=0;i<count;i++)for(let j=0;j<4;j++)this.cachedPositions[i*4+j]=positions[i*16+j];
        }
    }
    submitted(){if(this.dispatches)this.valid=!!(this.cache&&this.r.lightData);}
    async measure(){
        if(!this.active)return {clusters:0,overflow:0,averageCandidates:0,maxCandidates:0};
        const count=this.count,bytes=this.listBytes;
        const staging=this.resources.buffer('cluster audit staging',bytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
        try{
            const encoder=this.device.createCommandEncoder();encoder.copyBufferToBuffer(this.lists,0,staging,0,bytes);this.device.queue.submit([encoder.finish()]);
            await staging.mapAsync(GPUMapMode.READ);const data=new Uint32Array(staging.getMappedRange());let total=0,overflow=0,max=0;
            for(let i=0;i<count;i++){const n=data[i*CLUSTER_STRIDE];total+=n;max=Math.max(max,n);overflow+=Number(n>CLUSTER_CAPACITY);}
            staging.unmap();return {clusters:count,overflow,averageCandidates:total/count,maxCandidates:max};
        }finally{this.resources.release(staging);}
    }
    stats(){return {clusteredLighting:this.active,clusterCount:this.count,clusterListBytes:this.listBytes,clusterDispatches:this.dispatches,clusterCached:this.cached,clusterCacheCPUBytes:this.cachedParams.byteLength+this.cachedPositions.byteLength,clusterCapacity:CLUSTER_CAPACITY};}
}
