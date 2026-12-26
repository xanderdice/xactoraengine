import {meshPipeline} from '../gpu/vertex-layout.js';
import { lodFlags } from './mobility.js';
import { buf, makeGroup } from '../gpu/bindings.js';
import { INDIRECT_BYTES, indirectData } from './visibility-metrics.js';
import { sceneWGSL, orderedCompactionWGSL } from './shaders.js';
import { estimateThresholds, resolveThresholds, LOD_PROFILES, LOD_COLORS, transitionDepth, lodSelectionWGSL } from './lod-policy.js';
export function validateLOD(base, levels, thresholds){
    if(!levels.length || levels.length>3 || thresholds.length!==levels.length || thresholds.some((v,i)=>!Number.isFinite(v)||v<=0||(i>0&&v>=thresholds[i-1])))throw Error('LOD: umbrales positivos descendentes; máximo 3 niveles adicionales');
    let previous=base.indexCount;
    for(const m of levels){if(m===base||m.indexCount>=previous||m.radius>base.radius+1e-5)throw Error('LOD: geometría decreciente dentro del radio LOD0');previous=m.indexCount;}
}
export function selectLOD(diameter, thresholds, occluder=false){return occluder?0:thresholds.reduce((n,t)=>n+Number(diameter<t),0);}
export function lodLayout(capacity,levels,alignment){const stride=Math.ceil(capacity*4/alignment)*alignment;return {stride,words:stride/4,bytes:stride*levels};}
const shader=sceneWGSL+lodSelectionWGSL+/* wgsl */`
struct Args { indexCount:u32, instanceCount:atomic<u32>, firstIndex:u32, baseVertex:i32, firstInstance:u32, frustumCount:u32 }
@group(0) @binding(2) var<storage,read> inputVisible:array<u32>;
@group(0) @binding(3) var<storage,read> inputArgs:array<u32>;
@group(0) @binding(4) var<storage,read_write> outputVisible:array<u32>;
@group(0) @binding(5) var<storage,read_write> outputArgs:array<Args>;
@group(0) @binding(6) var<uniform> params:Params;
fn levelOf(index:u32)->u32{
 let inst=instances[index];let depth=dot(vec4f(camera.vp[0].w,camera.vp[1].w,camera.vp[2].w,camera.vp[3].w),vec4f(inst.bounds.xyz,1.0));
 return selectInstanceLOD(inst,depth,camera.eye.xyz,params);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=inputArgs[1]){return;}
 let index=inputVisible[id.x];let level=levelOf(index);
 let dst=atomicAdd(&outputArgs[level].instanceCount,1u);
 outputVisible[level*params.stride+dst]=index;
}`;
const orderedShader=shader+orderedCompactionWGSL+/* wgsl */ `
fn orderedLOD(lane:u32){
 let range=orderedRange(inputArgs[1],lane);var counts:array<u32,5>;
 // Four packed words retain 32 four-bit LOD decisions, including impostors.
 let cache=range.y-range.x<=32u;var packed:array<u32,4>;
 for(var i=range.x;i<range.y;i++){let level=levelOf(inputVisible[i]);counts[level]+=1u;if(cache){let slot=i-range.x;packed[slot>>3u]|=level<<((slot&7u)*4u);}}
 var offsets=orderedOffsets(lane,counts,params.levels);var at=offsets.before;
 for(var i=range.x;i<range.y;i++){let index=inputVisible[i];var level:u32;if(cache){let slot=i-range.x;level=(packed[slot>>3u]>>((slot&7u)*4u))&15u;}else{level=levelOf(index);}outputVisible[level*params.stride+at[level]]=index;at[level]+=1u;}
 if(lane==0u){for(var level=0u;level<params.levels;level++){atomicStore(&outputArgs[level].instanceCount,offsets.total[level]);}}
}
@compute @workgroup_size(64) fn orderedMain(@builtin(local_invocation_index) lane:u32){orderedLOD(lane);}
`;
export class LODManager {
    constructor(renderer){this.r=renderer;this.enabled=true;this.cache=true;this.cachedBatches=0;this.drawnBatches=0;this.dispatches=0;this.drawCalls=0;this.cachedCamera=new Float32Array(44);this.cacheFrame=-1;this.submittedFrame=-1;this.debug=false;this.profile='balanced';this.mode='auto';this.manualThresholds=[100,35,12];this.manualImpostor=12;this.manualErrorPixels=3;this.policyRevision=0;} 
    async init(module){const d=this.r.device,types=['uniform','read-only-storage','read-only-storage','read-only-storage','storage','storage','uniform'];
        this.computeLayout=d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:types.map((type,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:{type}}))})]});
        this.pipeline=await d.createComputePipelineAsync({layout:this.computeLayout,compute:{module:await module(shader,'GPU LOD'),entryPoint:'main'}});
        this.debugBuffers=LOD_COLORS.map((c,i)=>this.r.resources.buffer('LOD debug '+i,16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,new Float32Array(c)));
    }
    async prepareOrdered(module){return this.r.device.createComputePipelineAsync({layout:this.computeLayout,compute:{module:await module(orderedShader,'Ordered GPU LOD'),entryPoint:'orderedMain'}});}
    configure({mode=this.mode,profile=this.profile,thresholds=this.manualThresholds,impostor=this.manualImpostor,errorPixels=this.manualErrorPixels}={}){
        if(!['auto','manual','manual-pixels'].includes(mode)||!Object.hasOwn(LOD_PROFILES,profile)||thresholds.length!==3||thresholds.some((x,i)=>!Number.isFinite(x)||x<=0||(i&&x>=thresholds[i-1]))||!Number.isFinite(impostor)||impostor<=0||!Number.isFinite(errorPixels)||errorPixels<.5||errorPixels>16)throw Error('Configuración LOD inválida');
        this.mode=mode;this.profile=profile;this.manualThresholds=[...thresholds];this.manualImpostor=impostor;this.manualErrorPixels=errorPixels;this.policyRevision++;
    }
    effectiveThresholds(spec){const profile=this.adaptiveProfile;if(profile&&this.mode==='auto'&&spec.automatic&&!spec.distanceMode)return resolveThresholds(spec,{...this,profile});return resolveThresholds(spec,this);}
    describe(mesh,{radius=mesh.radius,height=this.r.height,fov=60}={}){
        if(!mesh.lod)return [];return this.effectiveThresholds(mesh.lod).map((value,i)=>mesh.lod.distanceMode?{level:i+1,distance:value,unit:'world'}:{level:i+1,pixels:value,depth:transitionDepth(radius,height,fov,value)});
    }
    renderGroup(b,visible=buf(b.visible),debugIndex=0){const r=this.r;return makeGroup(r.device,b.atlasBuffer?r.atlasPipeline:r.pipeline,0,[buf(r.cameraBuffer),buf(b.instances,b.items.length*r.instanceStride),visible,buf(r.lightBuffer),buf(this.debugBuffers[debugIndex]),...(b.atlasBuffer?[buf(b.atlasBuffer,b.items.length*16)]:[])]);}

    set(mesh,levels,thresholds){
        const automatic=thresholds===undefined;thresholds=thresholds??estimateThresholds(mesh,levels);
        if(!this.r.meshes.has(mesh)||levels.some(m=>!this.r.meshes.has(m)))throw Error('LOD: malla no registrada');
        validateLOD(mesh,levels,thresholds);mesh.lod={meshes:[mesh,...levels],thresholds:[...thresholds],automatic};this.r.world.touch();
    }
    setDistances(mesh,levels,distances,{impostorDistance=null}={}){
        if(!Array.isArray(distances)||distances.length!==levels.length||distances.some((v,i)=>!Number.isFinite(v)||v<=0||(i>0&&v<=distances[i-1]))||impostorDistance!==null&&(!Number.isFinite(impostorDistance)||impostorDistance<=distances.at(-1)))throw Error('LOD: distancias crecientes y positivas');
        this.set(mesh,levels,distances.map((_,i)=>levels.length-i));
        mesh.lod.thresholds=[...distances];mesh.lod.distanceMode=true;mesh.lod.impostorDistance=impostorDistance;
    }
    release(b){if(!b.lod)return;this.r.occlusion?.cells?.invalidate();if(b.wind&&b.castShadows&&b.lod.spec.impostor){this.r.casterRevision++;this.r.shadows.resetBatch(b);}for(const key of ['visible','args','params'])this.r.resources.release(b.lod[key]);delete b.lod;}
    prepare(){
        const r=this.r,u=GPUBufferUsage;this.dispatches=0;this.drawCalls=0;this.drawnBatches=0;this.cachedBatches=0;
        for(const b of r.batches.values()){
            const spec=(b.lightmapped?null:r.impostors?.spec(b))??b.mesh.lod;
            const restricted=spec?.constantLightmaps,m=b.material;
            if(!this.enabled||!spec||b.lightmapped&&(spec.impostor||restricted&&(restricted.get(m)!==m.lightmap||m.textures[0]!==r.white||m.data[4]!==0||m.data[8]||m.data[9]||m.emissiveMap)||spec.meshes.some(m=>!m.uv2))||!(b.lodEligible??b.items.some(c=>lodFlags(c)!==1))){this.release(b);continue;}
            if(!b.lod||b.lod.spec!==spec){
                this.release(b);const l=lodLayout(b.capacity,spec.meshes.length,r.device.limits.minStorageBufferOffsetAlignment);
                if(l.bytes>Math.min(r.device.limits.maxStorageBufferBindingSize,r.device.limits.maxBufferSize))continue;
                const initial=new Uint32Array(spec.meshes.length*6);spec.meshes.forEach((m,i)=>initial.set(indirectData(m.indexCount),i*6));
                b.lod={spec,...l,data:new ArrayBuffer(32),visible:r.resources.buffer('LOD visible indices',l.bytes,u.STORAGE),args:r.resources.buffer('LOD indirect args',initial.byteLength,u.STORAGE|u.INDIRECT|u.COPY_DST|u.COPY_SRC,initial),params:r.resources.buffer('LOD params',32,u.UNIFORM|u.COPY_DST)};
            }
            const l=b.lod;
            if(l.count!==b.items.length||l.lightBuffer!==r.lightBuffer){
                l.cacheFrame=-1;l.count=b.items.length;l.lightBuffer=r.lightBuffer;
                l.compute=makeGroup(r.device,this.pipeline,0,[buf(r.cameraBuffer),buf(b.instances,b.items.length*r.instanceStride),buf(b.visible),buf(b.args),buf(l.visible),buf(l.args),buf(l.params)]);
                l.groups=spec.meshes.map((m,i)=>this.renderGroup(b,{buffer:l.visible,offset:i*l.stride,size:b.capacity*4},spec.impostor&&i===spec.meshes.length-1?4:i));
            }
            const scale=r.height*r.proj[5];
            if(l.policyRevision!==this.policyRevision||l.scale!==scale||l.adaptiveProfile!==this.adaptiveProfile){
                const data=l.data,f=new Float32Array(data),ints=new Uint32Array(data);f.set(this.effectiveThresholds(spec));f[4]=scale;ints[5]=l.words;ints[6]=spec.meshes.length;ints[7]=Number(!!spec.impostor)| (spec.distanceMode?2:0) | (spec.impostor&&spec.impostorDistance!=null?4:0);
                // The first transition bounds the range in which the original
                // mesh is guaranteed for every orientation in a camera cell.
                l.fullRange=spec.distanceMode?f[0]:f[4]/f[0]+1;
                r.occlusion?.cells?.invalidate();
                l.cacheFrame=-1;r.device.queue.writeBuffer(l.params,0,data);if(b.wind&&b.castShadows&&spec.impostor)r.casterRevision++;l.policyRevision=this.policyRevision;l.adaptiveProfile=this.adaptiveProfile;l.scale=scale;
            }
        }
    }
    render(encoder){
        const r=this.r,frame=r.renderSerial,camera=r.cameraF,batches=[];
        for(const b of r.batches.values())if(b.lod){
            if(r.occlusion?.active&&b.cellHidden&&!r.sampleThisFrame){
                for(let i=0;i<b.lod.spec.meshes.length;i++)encoder.clearBuffer(b.lod.args,i*INDIRECT_BYTES+4,4);
            }else batches.push(b);
        }
        if(!batches.length){this.cacheFrame=-1;return;}
        // Only reuse a submitted result of pure frustum visibility. Hi-Z can
        // change with unrelated occluders; it always runs the original path.
        let cacheable=this.cache&&r.occlusion?.active===false&&camera?.length>=44&&Number.isSafeInteger(frame);
        let same=cacheable&&this.cacheFrame===frame-1&&this.submittedFrame===frame-1&&this.cachedCulling===r.culling&&this.cachedOrdered===(r.stableVisibility?this.orderedPipeline:null);
        if(cacheable){
            for(let i=0;i<44;i++){
                const value=camera[i];if(!Number.isFinite(value))cacheable=false;
                if(value!==this.cachedCamera[i])same=false;
                this.cachedCamera[i]=value;
            }
        }
        this.cacheFrame=cacheable?frame:-1;this.cachedCulling=r.culling;this.cachedOrdered=r.stableVisibility?this.orderedPipeline:null;
        let pending=0;
        for(const b of batches){
            const l=b.lod;
            if(cacheable&&same&&l.cacheFrame===frame-1){l.cacheFrame=frame;this.cachedBatches++;continue;}
            l.cacheFrame=cacheable?frame:-1;batches[pending++]=b;
            for(let i=0;i<l.spec.meshes.length;i++)encoder.clearBuffer(l.args,i*INDIRECT_BYTES+4,4);
        }
        batches.length=pending;if(!pending)return;
        const pass=encoder.beginComputePass({label:'GPU LOD selection'});let active=null;
        for(const b of batches){const stable=r.stableVisibility&&this.orderedPipeline&&b.items.length>1,next=stable?this.orderedPipeline:this.pipeline;if(next!==active){pass.setPipeline(next);active=next;}pass.setBindGroup(0,b.lod.compute);pass.dispatchWorkgroups(stable?1:Math.ceil(b.items.length/64));this.dispatches++;}pass.end();
    }
    submitted(){this.submittedFrame=this.r.renderSerial;}
    draw(pass,b,base,current){const l=b.lod;if(!l)return false;this.drawnBatches++;for(let i=0;i<l.spec.meshes.length;i++){const m=l.spec.meshes[i];const impostor=l.spec.impostor&&i===l.spec.meshes.length-1;if(base){const next=meshPipeline(this.r,impostor&&b.windActive?this.r.pipeline:base,m);if(next!==current){pass.setPipeline(next);current=next;}}if(impostor){if(!base&&b.windActive)pass.setPipeline(this.r.pipeline);pass.setBindGroup(1,l.spec.impostorGroup);}pass.setBindGroup(0,l.groups[i]);pass.setVertexBuffer(0,m.vertex);if(b.lightmapped)pass.setVertexBuffer(1,m.uv2);pass.setIndexBuffer(m.index,m.indexFormat);pass.drawIndexedIndirect(l.args,i*INDIRECT_BYTES);this.drawCalls++;}return true;}
}
