import {integer,choice,manual,freezeSchema} from '../core/settings-schema.js';
import {resolveQualityPreset,subsystemQualityField} from '../gpu/resource-policy.js';
import {meshPipeline} from '../gpu/vertex-layout.js';
import { CAMERA_BASE_BYTES, CAMERA_BYTES } from './fog.js';
import { INSTANCE, INDIRECT_BYTES, indirectData } from './visibility-metrics.js';
import { buf, makeGroup } from '../gpu/bindings.js';
import { lookAt, normalize, multiply, perspective, orthographic, frustumPlanes, cross, dot, add3 as add } from '../core/math.js';

// One shared depth array, one reusable visibility scratch set per caster batch.
export const MAX_SHADOW_VIEWS = 8;
export const SHADOW_PROFILES=Object.freeze({performance:Object.freeze({resolution:512,maxCascades:1,maxViews:2,filter:'pcf'}),balanced:Object.freeze({resolution:1024,maxCascades:2,maxViews:6,filter:'pcf'}),realistic:Object.freeze({resolution:2048,maxCascades:3,maxViews:8,filter:'pcss'})});
export const SHADOW_DATA_TYPE=`struct ShadowView { vp:mat4x4f, params:vec4f }
struct ShadowData { views:array<ShadowView,${MAX_SHADOW_VIEWS}>, splits:vec4f, soft:array<vec4f,${MAX_SHADOW_VIEWS}> }`;
const FACE_DIR = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const FACE_UP = [[0,1,0],[0,1,0],[0,0,-1],[0,0,1],[0,1,0],[0,1,0]];
export function pointFace(d) {
    const [x,y,z] = d.map(Math.abs);
    return x>=y && x>=z ? (d[0]>=0?0:1) : y>=z ? (d[1]>=0?2:3) : (d[2]>=0?4:5);
}
const finite = (v, fallback, min, max) => Number.isFinite(v) ? Math.min(max,Math.max(min,v)) : fallback;
export function shadowViews(light, position, direction, center, resolution, cameraFar, distanceScale=1) {
    const range = finite(light.range,10,.05,1e5);
    const near = finite(light.shadowNear,Math.min(.1,range*.05),.001,range*.5);
    const dir = normalize(direction);
    if (Math.hypot(...dir)<.001 && light.type !== 'point') return [];
    if(light.type==='directional') {
        // Stable, camera-target-centered orthographic coverage. CSM is a later upgrade.
        const extent=Math.max(1,finite(light.shadowDistance,Math.min(cameraFar,40),1,1e5)*distanceScale);
        const up=Math.abs(dir[1])>.99?[0,0,1]:[0,1,0];
        const right=normalize(cross(dir,up)), vertical=cross(right,dir);
        const texel=2*extent/resolution;
        const snapped=Array.from(center);
        for(const axis of [right,vertical]) {
            const d=dot(snapped,axis), delta=Math.round(d/texel)*texel-d;
            for(let i=0;i<3;i++) snapped[i]+=axis[i]*delta;
        }
        const eye=add(snapped,dir,-extent*2);
        return [multiply(orthographic(-extent,extent,-extent,extent,.01,extent*4),lookAt(eye,snapped,up))];
    }
    if(light.type==='spot') {
        const angle=finite(light.outerAngle,35,1,89)*Math.PI/180;
        return [multiply(perspective(angle*2,1,near,range),lookAt(position,add(position,dir)))];
    }
    if(light.type==='point') {
        return FACE_DIR.map((d,i)=>multiply(perspective(Math.PI/2,1,near,range),lookAt(position,add(position,d),FACE_UP[i])));
    }
    return [];
}
// Practical split scheme; each slice is enclosed by a rotation-independent
// sphere. Overlap covers the preceding slice's final 10% for cross-fading.
export function directionalCascades(light,direction,camera,resolution,count,distanceScale=1) {
    const {eye,view,proj,near,far}=camera;
    const end=Math.min(far,Math.max(1,finite(light.shadowDistance,Math.min(far,40),1,1e5)*distanceScale));
    if(!(end>near)||!(proj[0]>0&&proj[5]>0)||count<2)return [];
    const lambda=finite(light.shadowSplitLambda,.75,0,1),dir=normalize(direction);
    if(Math.hypot(...dir)<.001)return [];
    const forward=[-view[2],-view[6],-view[10]],up=Math.abs(dir[1])>.99?[0,0,1]:[0,1,0];
    const right=normalize(cross(dir,up)),vertical=cross(right,dir);
    const casterReach=finite(light.shadowCasterDistance,end,0,1e5),out=[];
    let previous=near,overlap=0;
    for(let i=1;i<=count;i++){
        const t=i/count,split=i===count?end:(near*(end/near)**t)*lambda+(near+(end-near)*t)*(1-lambda);
        const start=Math.max(near,previous-overlap),mid=(start+split)*.5,half=(split-start)*.5;
        const radius=Math.hypot(split/proj[0],split/proj[5],half);
        // Guard for texel snapping, normal bias and the maximum 3x3 PCF radius.
        const extent=Math.ceil((radius+finite(light.shadowNormalBias,.025,0,10))*16/(1-12/resolution))/16;
        const texel=2*extent/resolution,center=add(eye,forward,mid),snapped=[0,0,0];
        for(const axis of [right,vertical,dir]){
            const d=Math.round(dot(center,axis)/texel)*texel;
            for(let j=0;j<3;j++)snapped[j]+=axis[j]*d;
        }
        const depth=2*extent+casterReach,lightEye=add(snapped,dir,-extent-casterReach);
        const vp=multiply(orthographic(-extent,extent,-extent,extent,.01,depth+.01),lookAt(lightEye,snapped,up));
        out.push({vp,split,texel,biasScale:Math.min(1,4*extent/depth)});
        overlap=split*.1;previous=split;
    }
    return out;
}
// Directional PCSS: orthographic depth separation converted to penumbra texels.
// Local lights deliberately retain the original PCF path.
export function directionalSoftShadow(light,vp,resolution,filter=light.shadowFilter) {
    if(light.type!=='directional'||filter!=='pcss')return [0,0];
    const angle=finite(light.shadowAngularRadius,.27,0,12)*Math.PI/180;
    const depthScale=Math.hypot(vp[2],vp[6],vp[10]);
    const widthScale=Math.hypot(vp[0],vp[4],vp[8]);
    if(!(angle>0&&depthScale>0&&widthScale>0))return [0,0];
    return [Math.tan(angle)*resolution*.5*widthScale/depthScale,finite(light.shadowMaxPenumbra,12,1,24)];
}
// Broad phase over the same packed spheres consumed by GPU frustum culling.
// Keep center bounds and max radius separately so the test is valid even for
// slightly non-unit f32 planes. Unknown/non-finite bounds always fail open.
// Accumulate packed caster spheres into a conservative union. Used both by
// batch culling and by transform-only shadow cache invalidation.
export function extendShadowBounds(b,data,j){
    const r=data[j+3];if(!Number.isFinite(r)||r<0)return false;
    for(let k=0;k<3;k++){
        const v=data[j+k];if(!Number.isFinite(v))return false;
        b[k]=Math.min(b[k],v);b[k+3]=Math.max(b[k+3],v);
    }
    b[6]=Math.max(b[6],r);return true;
}
export function resetShadowBounds(b=new Float64Array(7)){
    b.fill(Infinity,0,3);b.fill(-Infinity,3,6);b[6]=0;return b;
}
export function shadowBatchBounds(data,count,stride,b=new Float64Array(7)){
    if(!data||!count||data.length<count*stride)return null;
    resetShadowBounds(b);
    for(let i=0;i<count;i++)if(!extendShadowBounds(b,data,i*stride+INSTANCE.x))return null;
    return b;
}
// -1: whole batch rejected; 0: GPU must decide; 1: singleton guaranteed
// to pass all six GPU acceptance planes. The same f32 rounding guard is
// applied in both directions; non-finite/uncertain values fail open.
export function shadowBatchRelation(b,planes,singleton=false){
    if(!b)return 0;
    let accepted=singleton;
    for(let i=0;i<24;i+=4){
        const x=planes[i],y=planes[i+1],z=planes[i+2],w=planes[i+3];
        const a=x*b[x>=0?3:0],c=y*b[y>=0?4:1],d=z*b[z>=0?5:2];
        const upper=a+c+d+w+b[6];
        const margin=1e-5*(1+Math.abs(a)+Math.abs(c)+Math.abs(d)+Math.abs(w)+b[6]);
        if(Number.isFinite(upper)&&upper < -margin)return -1;
        if(!Number.isFinite(upper)||upper<=margin)accepted=false;
    }
    return accepted?1:0;
}
export function shadowBatchOutside(b,planes){return shadowBatchRelation(b,planes)===-1;}
const equal = (a,b) => a && a.every((v,i)=>v===b[i]);
export class ShadowManager {
    constructor(renderer) {
        this.renderer=renderer; this.device=renderer.device; this.resources=renderer.resources;
        this.enabled=true; this.resolution=1024; this.maxViews=MAX_SHADOW_VIEWS;
        this.softness=1; this.bias=.001; this.normalBias=.025; this.strength=1; this.cache=true;this.coarseCulling=true;this.directSingletons=true;this.directDraws=0;this.coarseRejected=0;this.coarseInstances=0;
        this.views=[]; this.pending=[]; this.data=new Float32Array(MAX_SHADOW_VIEWS*24+4);this.cascades=[];this.dataWords=new Uint32Array(this.data.buffer);
        this.layers=0; this.size=0;this.uniformUploads=0;this.uniformUploadBytes=0;this.uploadedData=null; this.drawCalls=0; this.dispatches=0; this.dropped=0; this.cached=0;this.spatiallyCached=0;
        this.noLOD=this.resources.buffer('shadow rigid LOD policy',32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,new Uint32Array(8));
        this.uniform=this.resources.buffer('shadow sampling data',this.data.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
        this.sampler=this.device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'});
    }
    configureQuality(settings){this.qualitySettings={...settings};this.enabled=settings.enabled;this.refreshQuality();}
    refreshQuality(){const s=this.qualitySettings;if(!s)return;const profile=resolveQualityPreset(s.qualityPreset,this.renderer.resourcePolicy);Object.assign(this,profile==='manual'?{resolution:s.resolution,maxCascades:s.maxCascades,maxViews:s.maxViews,filter:s.filter}:SHADOW_PROFILES[profile]);this.cache=s.cache;this.coarseCulling=s.coarseCulling;}
    begin(center,far,camera=null) {
        this.center=center; this.far=far;this.camera=camera;this.cascades=[]; this.pending.length=0; this.dropped=0;
        const requested=finite(this.resolution,1024,128,this.device.limits.maxTextureDimension2D);
        // Bound the authored atlas by a fraction of the tracked resource budget.
        const budget=this.qualitySettings&&this.renderer.resourcePolicy?.plan.trackedTarget;
        const cap=budget?Math.max(128,Math.sqrt(budget/4/(Math.max(1,this.maxViews)*4))):requested;
        this.requestedSize=2**Math.floor(Math.log2(Math.min(requested,cap)));
    }
    register(light,position,direction,maskBake=null) {
        if(!this.enabled || light.castShadows!==true || !(light.intensity??1) || (light.intensity??1)<0) return 0;
        const count=light.type==='point'?6:1;
        const limit=Math.min(MAX_SHADOW_VIEWS,this.device.limits.maxTextureArrayLayers,finite(this.maxViews,MAX_SHADOW_VIEWS,0,MAX_SHADOW_VIEWS));
        if(this.pending.length+count>limit){this.dropped++;return 0;}
        let cascades=[];
        if(light.type==='directional'&&this.camera){
            const requested=Math.min(this.maxCascades??3,Math.floor(finite(light.shadowCascades,1,1,3)));
            cascades=directionalCascades(light,direction,this.camera,this.requestedSize,Math.min(requested,Math.floor(limit-this.pending.length)),this.distanceScale??1);
            if(cascades.length)this.cascades=cascades;
        }
        const matrices=cascades.length?cascades.map(c=>c.vp):shadowViews(light,position,direction,this.center,this.requestedSize,this.far,this.distanceScale??1);
        if(!matrices.length)return 0;
        const slot=this.pending.length+1;
        for(let i=0;i<matrices.length;i++) this.pending.push({maskBake,directional:light.type==='directional',soft:directionalSoftShadow(light,matrices[i],this.requestedSize,this.filter&&this.filter!=='light'?this.filter:light.shadowFilter),key:`${light.actant.id}:${i}`,vp:matrices[i],bias:finite(light.shadowBias,this.bias,0,.05)*(cascades[i]?.biasScale??1),normalBias:finite(light.shadowNormalBias,this.normalBias,0,10),softness:finite(light.shadowSoftness,this.softness,0,4),strength:finite(light.shadowStrength,this.strength,0,1)});
        return slot;
    }
    allocate() {
        const n=this.pending.length, layers=Math.max(1,n), size=n?this.requestedSize:1;
        if(this.layers===layers && this.size===size)return;
        this.resources.release(this.texture);
        this.texture=this.resources.texture('shadow depth array',{size:[size,size,layers],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING},size*size*layers*4);
        this.arrayView=this.texture.createView({dimension:'2d-array'});
        this.group=makeGroup(this.device,this.renderer.pipeline,2,[buf(this.uniform),this.arrayView,this.sampler]);
        this.layers=layers; this.size=size;
        for(const v of this.views){v.valid=false;v.depth=null;}
    }
    releaseBatch(b) {
        if(!b.shadow)return;
        this.resources.release(b.shadow.visible);this.resources.release(b.shadow.args);delete b.shadow;
    }
    resetBatch(b) { if(b.shadow)b.shadow.groups.clear(); }
    prepare(casterRevision) {
        this.allocate();this.data.fill(0);this.uniformUploads=0;this.uniformUploadBytes=0;this.cached=0;this.spatiallyCached=0;this.drawCalls=0;this.dispatches=0;this.coarseRejected=0;this.coarseInstances=0;this.directDraws=0;
        const n=this.pending.length, r=this.renderer, u=GPUBufferUsage;
        while(this.views.length>n){const v=this.views.pop();this.resources.release(v.camera); for(const b of r.batches.values())b.shadow?.groups.delete(v);}
        if(!n){for(const b of r.batches.values())this.releaseBatch(b);this.resources.release(this.singletonIndex);this.singletonIndex=null;return;}
        for(let i=0;i<n;i++) {
            const p=this.pending[i];let v=this.views[i];
            if(!v){v={camera:this.resources.buffer('shadow camera',CAMERA_BYTES,u.UNIFORM|u.COPY_DST),data:new ArrayBuffer(CAMERA_BYTES),valid:false};this.views[i]=v;}
            if(!v.depth)v.depth=this.texture.createView({dimension:'2d',baseArrayLayer:i,arrayLayerCount:1});
            // A single transform-only revision can reuse an unchanged view if
            // BOTH previous and new caster bounds are outside its frustum.
            // Any structural, material, skinning or wind revision fails open.
            const unchanged=this.cache&&v.valid&&v.key===p.key&&v.maskBake===p.maskBake&&equal(v.vp,p.vp);
            const spatial=unchanged&&this.coarseCulling&&v.casterRevision+1===casterRevision&&r.shadowTransformRevision===casterRevision&&v.planes&&shadowBatchOutside(r.shadowTransformBounds,v.planes);
            v.dirty=!unchanged||(v.casterRevision!==casterRevision&&!spatial);
            if(spatial)this.spatiallyCached++;
            if(v.dirty){v.valid=false;const f=new Float32Array(v.data);f.set(p.vp,0);frustumPlanes(p.vp,f.subarray(20,44));new Uint32Array(v.data)[57]=1;const wind=this.renderer.environment?.wind;if(wind){const main=this.renderer.cameraF;f.set(main.subarray(16,20),16);f.set([main[3],main[7],main[11],main[15]],44);f.set(main.subarray(CAMERA_BASE_BYTES/4,CAMERA_BASE_BYTES/4+wind.gpuLength),CAMERA_BASE_BYTES/4);}this.device.queue.writeBuffer(v.camera,0,v.data,0,wind?CAMERA_BASE_BYTES+wind.gpuLength*4:v.data.byteLength);}
            else this.cached++;
            v.key=p.key;v.maskBake=p.maskBake;v.vp=p.vp;v.casterRevision=casterRevision;
            this.data.set(p.vp,i*20);this.data.set([p.bias,p.normalBias,p.softness,p.strength],i*20+16);
            this.data.set(p.soft,MAX_SHADOW_VIEWS*20+4+i*4);
        }
        if(this.cascades.length){const offset=MAX_SHADOW_VIEWS*20;this.data.set(this.cascades.map(c=>c.split),offset);this.data[offset+3]=this.cascades.length;}
        // Sampling data is independent of the depth-cache revision. Skip the
        // native write only when the entire f32 payload is bit-identical.
        const words=this.dataWords,previous=this.uploadedData;
        let changed=!previous;
        if(previous)for(let i=0;i<words.length;i++)if(words[i]!==previous[i]){changed=true;break;}
        if(changed){
            this.device.queue.writeBuffer(this.uniform,0,this.data);
            (this.uploadedData??=new Uint32Array(words.length)).set(words);
            this.uniformUploads++;this.uniformUploadBytes+=this.data.byteLength;
        }
    }
    render(encoder) {
        const r=this.renderer,u=GPUBufferUsage;
        for(const v of this.views) {
            if(!v.dirty)continue;
            const batches=[],planes=v.planes??=new Float32Array(v.data,20*4,24);
            for(const b of r.batches.values()) {
                if(!b.castShadows)continue;
                if(v.maskBake&&b.items.every(c=>this.staticCasters.has(c)))continue;
                let direct=false;
                if(this.coarseCulling){
                    if(b.shadowBounds===undefined||b.shadowBoundsDirty){b.shadowBounds=shadowBatchBounds(b.data,b.items.length,r.instanceStride/4,b.shadowBounds??undefined);b.shadowBoundsDirty=false;}
                    const relation=shadowBatchRelation(b.shadowBounds,planes,this.directSingletons&&b.items.length===1);
                    if(relation===-1){this.coarseRejected++;this.coarseInstances+=b.items.length;continue;}
                    direct=relation===1;
                }
                if(!b.shadow)b.shadow={groups:new Map()};
                const s=b.shadow;
                if(direct){
                    this.singletonIndex??=this.resources.buffer('shadow singleton index',4,u.STORAGE|u.COPY_DST,new Uint32Array(1));
                }else if(!s.visible){
                    s.visible=this.resources.buffer('shadow visible indices',b.capacity*4,u.STORAGE);
                    s.args=this.resources.buffer('shadow indirect args',INDIRECT_BYTES,u.STORAGE|u.INDIRECT|u.COPY_DST,indirectData(b.mesh.indexCount));
                }
                const masked=b.material.alphaMode==='mask',lod=b.wind&&b.lod?.spec.impostor?b.lod.params:this.noLOD;
                const visible=direct?this.singletonIndex:s.visible,previous=s.groups.get(v);
                if(!previous||previous.lod!==lod||previous.direct!==direct){
                    const common=[buf(v.camera),buf(b.instances,b.items.length*r.instanceStride),buf(visible)];
                    s.groups.set(v,{lod,direct,compute:direct?null:makeGroup(this.device,r.compute,0,[...common,buf(s.args)]),depth:makeGroup(this.device,masked?r.maskedShadowPipeline:r.shadowPipeline,0,masked?common:[...common,buf(lod)])});
                }
                if(!direct)encoder.clearBuffer(s.args,4,4);
                batches.push(b);
            }
            let c=null;
            for(const b of batches){const group=b.shadow.groups.get(v);if(group.direct)continue;if(!c){c=encoder.beginComputePass({label:'Shadow frustum culling'});c.setPipeline(r.compute);}c.setBindGroup(0,group.compute);c.dispatchWorkgroups(Math.ceil(b.items.length/64));this.dispatches++;}
            c?.end();
            const pass=encoder.beginRenderPass({label:'Shadow depth',colorAttachments:[],depthStencilAttachment:{view:v.depth,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
            let pipeline=null;
            for(const b of batches){const next=meshPipeline(r,b.material.alphaMode==='mask'?r.maskedShadowPipeline:r.shadowPipeline,b.mesh),group=b.shadow.groups.get(v);if(next!==pipeline){pass.setPipeline(next);pipeline=next;}if(b.material.alphaMode==='mask')pass.setBindGroup(1,b.material.shadowGroup);pass.setBindGroup(0,group.depth);pass.setVertexBuffer(0,b.mesh.vertex);pass.setIndexBuffer(b.mesh.index,b.mesh.indexFormat);if(group.direct){pass.drawIndexed(b.mesh.indexCount,1);this.directDraws++;}else pass.drawIndexedIndirect(b.shadow.args,0);this.drawCalls++;}
            if(r.splats?.drawShadow(pass,v))this.drawCalls++;
            pass.end();
        }
    }
    // Depth is reusable only after the enclosing command buffer is submitted.
    submitted(){for(const v of this.views)if(v.dirty)v.valid=true;}
    stats() {return {shadowViews:this.views.length,shadowCachedViews:this.cached,shadowSpatiallyCachedViews:this.spatiallyCached,shadowDrawCalls:this.drawCalls,shadowDirectDraws:this.directDraws,shadowCoarseRejectedBatches:this.coarseRejected,shadowCoarseRejectedInstances:this.coarseInstances,shadowDispatches:this.dispatches,shadowUniformUploads:this.uniformUploads,shadowUniformUploadBytes:this.uniformUploadBytes,shadowMapBytes:this.size*this.size*this.layers*4,shadowDroppedLights:this.dropped,shadowCascades:this.cascades.length||Number(this.pending.some(p=>p.directional)),shadowCascadeSplits:this.cascades.map(c=>c.split),shadowCascadeTexelMeters:this.cascades.map(c=>c.texel),shadowPCSSViews:this.pending.filter(p=>p.soft[0]>0).length};}
}

export const shadowFields=freezeSchema({
    enabled:{value:true},
    qualityPreset:subsystemQualityField,
    resolution:manual(choice(SHADOW_PROFILES.balanced.resolution,[128,256,512,1024,2048,4096]),'qualityPreset'),
    maxCascades:manual(integer(SHADOW_PROFILES.balanced.maxCascades,1,3),'qualityPreset'),
    maxViews:manual(integer(SHADOW_PROFILES.balanced.maxViews,1,MAX_SHADOW_VIEWS),'qualityPreset'),
    filter:manual(choice('light',['light','pcf','pcss']),'qualityPreset'),
    cache:{value:true},
    coarseCulling:{value:true}
});
