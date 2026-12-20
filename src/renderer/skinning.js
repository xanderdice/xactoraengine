import {motionClips,motionClipsKey} from '../animation/motion-sample.js';
import {boxOcclusionCone,sphereOccludedByBoxCones} from './box-occlusion.js';
import {canOcclude,depthSourceEnabled} from './material-policy.js';
import {chooseSkinLOD,skinLODCamera,skinLODThresholds,skinProjectedPixels,skinWorldScale,suppressMorphLOD} from './skin-lod-policy.js';
import {frustumPlanes,cross3,matrixScaleBound} from '../core/math.js';
import {skinSphereVisible} from './skin-visibility.js';
import {morphRadius} from './morph.js';
import {samplePose,clipSkinEnvelope} from '../animation/pose.js';
import {buf,makeGroup} from '../gpu/bindings.js';
// One compute deformation per changed mesh/pose. The output uses the existing
// interleaved vertex layout, so every depth, shadow and PBR pass sees the same pose.
export const skinningWGSL=/* wgsl */`
@group(0) @binding(0) var<storage,read> bindVertices:array<f32>;
@group(0) @binding(1) var<storage,read> influence:array<u32>;
@group(0) @binding(2) var<storage,read> palette:array<mat4x4f>;
@group(0) @binding(3) var<storage,read_write> skinned:array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&bindVertices)/8u){return;}
 let s=i*8u;let t=i*5u;let packed=influence[t];
 var m=mat4x4f(vec4f(0),vec4f(0),vec4f(0),vec4f(0));
 for(var k=0u;k<4u;k++){let w=bitcast<f32>(influence[t+1u+k]);if(w>0.0){m=m+palette[(packed>>(k*8u))&255u]*w;}}
 let p=m*vec4f(bindVertices[s],bindVertices[s+1u],bindVertices[s+2u],1);
 let n=vec3f(bindVertices[s+3u],bindVertices[s+4u],bindVertices[s+5u]);
 let a=m[0].xyz;let b=m[1].xyz;let c=m[2].xyz;let det=dot(a,cross(b,c));
 var nn=mat3x3f(cross(b,c),cross(c,a),cross(a,b))*n*select(-1.0,1.0,det>=0.0);
 if(dot(nn,nn)<1e-16){nn=n;}if(dot(nn,nn)>1e-16){nn=normalize(nn);}
 skinned[s]=p.x;skinned[s+1u]=p.y;skinned[s+2u]=p.z;skinned[s+3u]=nn.x;skinned[s+4u]=nn.y;skinned[s+5u]=nn.z;skinned[s+6u]=bindVertices[s+6u];skinned[s+7u]=bindVertices[s+7u];
}`;
// Same skinning kernel with optional vertex-major sparse morph accumulation before skinning.
export const morphSkinningWGSL=skinningWGSL.replace('@compute @workgroup_size',`@group(0) @binding(4) var<storage,read> morphData:array<u32>;
@group(0) @binding(5) var<storage,read> morphWeights:array<f32>;
@compute @workgroup_size`).replace('let p=m*vec4f(bindVertices[s],bindVertices[s+1u],bindVertices[s+2u],1);\n let n=vec3f(bindVertices[s+3u],bindVertices[s+4u],bindVertices[s+5u]);',`var base=vec3f(bindVertices[s],bindVertices[s+1u],bindVertices[s+2u]);
 var n=vec3f(bindVertices[s+3u],bindVertices[s+4u],bindVertices[s+5u]);
 let offset=arrayLength(&bindVertices)/8u+1u;
 for(var e=morphData[i];e<morphData[i+1u];e++){let k=offset+e*7u;let w=morphWeights[morphData[k]];if(w!=0.0){base+=w*vec3f(bitcast<f32>(morphData[k+1u]),bitcast<f32>(morphData[k+2u]),bitcast<f32>(morphData[k+3u]));n+=w*vec3f(bitcast<f32>(morphData[k+4u]),bitcast<f32>(morphData[k+5u]),bitcast<f32>(morphData[k+6u]));}}
 let p=m*vec4f(base,1);`);
// Compact four joint indices (8 bits each) and four normalized Float32 weights.
export function packSkin(geometry,joints,weights,skeleton,{validateOnly=false}={}){
 const {vertices,indices}=geometry,n=vertices.length/8;
 if(!(vertices instanceof Float32Array)||!Number.isInteger(n)||n<1||!vertices.every(Number.isFinite)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||!indices.every(i=>i<n)||!skeleton||!Number.isInteger(skeleton.jointCount)||skeleton.jointCount<1||skeleton.jointCount>256||joints?.length!==n*4||weights?.length!==n*4)throw Error('Invalid skinned geometry');
 const data=validateOnly?null:new Uint32Array(n*5),f=data?new Float32Array(data.buffer):null,used=data?new Uint8Array(skeleton.jointCount):null;let radius=0;
 for(let i=0;i<n;i++){
     let sum=0,packed=0;
     for(let k=0;k<4;k++){
         const j=joints[i*4+k],w=weights[i*4+k];
         if(!Number.isInteger(j)||j<0||j>=skeleton.jointCount||!Number.isFinite(w)||w<0)throw Error('Invalid skin influence');
         packed|=j<<(8*k);
         sum+=w;
     }
     if(!Number.isFinite(sum)||sum<=0)throw Error('Skin vertex has no influence');
     if(validateOnly)continue;
     data[i*5]=packed;
     for(let k=0;k<4;k++){
         f[i*5+1+k]=weights[i*4+k]/sum;
         if(f[i*5+1+k]>0)used[joints[i*4+k]]=1;
     }
     radius=Math.max(radius,Math.hypot(...vertices.subarray(i*8,i*8+3)));
 }
 if(validateOnly)return;
 return {data,radius,vertexCount:n,usedJoints:Object.freeze(Array.from(used.keys()).filter(j=>used[j]))};
}
// The GPU palette only needs positively weighted joints of THIS geometry level.
// Remap the packed indices in place during asset creation (the CPU rig and
// original dependency indices stay untouched). Zero-weight indices never sample.
export function compactSkinPalette(packed,skeleton){
 const {data,usedJoints}=packed;if(usedJoints.length===skeleton.jointCount)return null;
 const map=new Uint8Array(skeleton.jointCount);for(let i=0;i<usedJoints.length;i++)map[usedJoints[i]]=i;
 const weights=new Float32Array(data.buffer,data.byteOffset,data.length);
 for(let i=0;i<data.length;i+=5){const original=data[i];let remapped=0;for(let k=0;k<4;k++)if(weights[i+k+1]>0)remapped|=map[(original>>>(k*8))&255]<<(k*8);data[i]=remapped;}
 return Object.freeze({joints:usedJoints,count:usedJoints.length,contiguous:usedJoints.every((j,i)=>j===usedJoints[0]+i)});
}
// Contiguous palettes are views of the shared pose. Sparse palettes use one
// reusable staging array per manager; writeBuffer copies its contents immediately.
export function skinPaletteData(palette,layout,scratch){
 if(!layout)return palette;const n=layout.count*16;if(layout.contiguous)return palette.subarray(layout.joints[0]*16,layout.joints[0]*16+n);
 if(!(scratch instanceof Float32Array)||scratch.length<n)throw Error('Skin palette scratch too small');
 for(let i=0;i<layout.count;i++){const off=layout.joints[i]*16;for(let j=0;j<16;j++)scratch[i*16+j]=palette[off+j];}return scratch.subarray(0,n);
}
// Convex combination of bone-transformed points lies inside the largest
// transformed source sphere. No per-vertex CPU work and no GPU readback.
export function skinRadius(radius,palette,usedJoints=null){
    let bound=0;
    const count=usedJoints?.length??palette.length/16;
    for(let i=0;i<count;i++){
        const offset=(usedJoints?usedJoints[i]:i)*16;
        const distance=Math.hypot(palette[offset+12],palette[offset+13],palette[offset+14]);
        bound=Math.max(bound,distance+radius*matrixScaleBound(palette,offset));
    }
    return bound*(1+1e-6)+1e-6;
}
// CPU oracle for diagnostics only, not part of the runtime deformation path.
export function referenceSkin(vertices,influence,palette){
    const out=vertices.slice(),w=new Float32Array(influence.buffer,influence.byteOffset,influence.length);
    for(let i=0;i<vertices.length/8;i++){
        const s=i*8,t=i*5,m=new Float64Array(16);
        for(let k=0;k<4;k++){
            const off=((influence[t]>>>(8*k))&255)*16;
            for(let a=0;a<16;a++)m[a]+=palette[off+a]*w[t+1+k];
        }
        for(let k=0;k<3;k++)out[s+k]=m[k]*vertices[s]+m[4+k]*vertices[s+1]+m[8+k]*vertices[s+2]+m[12+k];
        const a=m.subarray(0,3),b=m.subarray(4,7),c=m.subarray(8,11),x=cross3(b,c),y=cross3(c,a),z=cross3(a,b),sign=a[0]*x[0]+a[1]*x[1]+a[2]*x[2]<0?-1:1;
        let n=x.map((v,k)=>(v*vertices[s+3]+y[k]*vertices[s+4]+z[k]*vertices[s+5])*sign);
        if(Math.hypot(...n)<1e-8)n=Array.from(vertices.subarray(s+3,s+6));
        const len=Math.hypot(...n);
        if(len>1e-8)n=n.map(v=>v/len);
        out.set(n,s+3);
    }
    return out;
}
export class SkinningManager{
 constructor(renderer){
     this.r=renderer;
     this.assets=new Set();
     this.meshes=new Set();
     this.byActor=new WeakMap();
     this.shared=new Set();
     this.slots=new Set();
     this.pending=[];
     this.stats={skinMeshes:0,skinDispatches:0,skinVertices:0,skinUploadBytes:0,skinPaletteBytes:0,skinFullPaletteEquivalentBytes:0,skinPaletteUploadBytes:0,skinFullPaletteUploadEquivalentBytes:0,skinBytes:0,morphMeshes:0,morphBytes:0,skinSharedActors:0,skinSharedSlots:0,skinSharedOutputBytes:0,skinSharedIndependentBytes:0};
     this.cullingEnabled=true;
     this.boxOcclusionEnabled=true;
     this.morphLODEnabled=true;
     this.morphAssetCount=0;
     this.worldScales=new WeakMap();
     this.lodEnabled=true;
     this.lodAssetBytes=0;
     this.lodStats={skinLODLevels:[0,0,0,0],skinLODBaseTriangles:0,skinLODSelectedTriangles:0,skinLODAssetBytes:0};
 }
 async init(module){
     this.pipeline=await this.r.device.createComputePipelineAsync({layout:'auto',compute:{module:await module(skinningWGSL,'GPU Skinning'),entryPoint:'main'}});
     this.morphPipeline=await this.r.device.createComputePipelineAsync({layout:'auto',compute:{module:await module(morphSkinningWGSL,'GPU Morph Skinning'),entryPoint:'main'}});
 }
 createAsset(geometry,joints,weights,skeleton,morph=null){
     const p=packSkin(geometry,joints,weights,skeleton),r=this.r,u=GPUBufferUsage,limit=Math.min(r.device.limits.maxStorageBufferBindingSize,r.device.limits.maxBufferSize);
     if(morph&&(morph.vertexCount!==p.vertexCount||morph.data.byteLength>limit||morph.targetCount*4>limit))throw Error('Morph exceeds GPU limits');
     if(Math.max(geometry.vertices.byteLength,p.data.byteLength,skeleton.jointCount*64)>limit||geometry.indices.byteLength>r.device.limits.maxBufferSize||Math.ceil(p.vertexCount/64)>r.device.limits.maxComputeWorkgroupsPerDimension)throw Error('Skin exceeds GPU limits');
     const paletteLayout=compactSkinPalette(p,skeleton);
     const a={skeleton,paletteLayout,usedJoints:p.usedJoints,radius:p.radius,vertexCount:p.vertexCount,indexCount:geometry.indices.length,indexFormat:geometry.indices instanceof Uint32Array?'uint32':'uint16',vertex:r.resources.buffer('skin bind vertices',geometry.vertices.byteLength,u.STORAGE|u.COPY_SRC|u.COPY_DST,geometry.vertices),index:r.resources.buffer('skin shared indices',geometry.indices.byteLength,u.INDEX|u.COPY_DST,geometry.indices),influence:r.resources.buffer('skin influences',p.data.byteLength,u.STORAGE|u.COPY_DST,p.data),refs:0,bind:samplePose(skeleton)};
     if(morph){
         this.morphAssetCount++;
         a.morph={radii:morph.radii,targetCount:morph.targetCount,entries:morph.entries,denseBytes:morph.denseBytes};
         a.morphBuffer=r.resources.buffer('skin sparse morph deltas',morph.data.byteLength,u.STORAGE|u.COPY_DST,morph.data);
     }
     this.assets.add(a);
     return a;
 }
 // LOD assets are owned by the base asset; only selected levels allocate output slots.
 addLOD(asset,level){
     if(!this.assets.has(asset)||asset.refs||asset.lodParent||(asset.levels?.length??0)>=3||!this.assets.has(level)||level.refs||level.lodParent||level.levels?.length||level===asset||level.skeleton!==asset.skeleton||level.morph?.targetCount!==asset.morph?.targetCount||level.indexCount>=(asset.levels?.at(-1)??asset).indexCount)throw Error('Invalid skin LOD asset');
     (asset.levels??=[]).push(level);
     level.lodParent=asset;
     for(const b of [level.vertex,level.index,level.influence,level.morphBuffer])this.lodAssetBytes+=b?.size??0;
     return level;
 }
 // Logical meshes opt in to exact pose sharing. GPU outputs belong to slots, not actors.
 createMesh(asset,actor,morphState=null,{sharePose=false}={}){const r=this.r;if(!this.assets.has(asset)||actor?.world!==r.world||actor.destroyed||actor.getComponent('animator')?.skeleton!==asset.skeleton)throw Error('Skin needs compatible animator');if(!!asset.morph!==!!morphState||morphState&&morphState.defaults.length!==asset.morph.targetCount)throw Error('Skin needs compatible morph state');let actorMeshes=this.byActor.get(actor);if(!actorMeshes)this.byActor.set(actor,actorMeshes=new Set());for(const m of actorMeshes)if(m.skinAsset===asset&&m.morphState===morphState&&!!m.sharePose===!!sharePose)return m;
 const m=this.descriptor(asset,actor,morphState);
 if(sharePose){
     m.sharePose=true;
     m.slot=null;
     for(const k of ['vertex','palette','morphWeights','lastPose','lastWeights','radius']){
         delete m[k];
         Object.defineProperty(m,k,{get:()=>m.slot?.[k]??(k==='radius'?asset.radius:undefined)});
     }
     this.shared.add(m);
 }else this.allocateOutput(m);
 // A newly attached mesh invalidates any closed-world compact dependency plan.
 actor.getComponent('animator')._skinJointPlan=null;asset.refs++;actorMeshes.add(m);this.meshes.add(m);r.meshes.add(m);r.world.touch();return m;}
 // An explicitly remote actor must not run a second Animator. The producer
 // and caller bind the same rig identity; the snapshot buffer can be returned
 // to the worker immediately after publishing because we own this small copy.
 validateExternalPose(actor,palette,frame,sample=0){
  const meshes=this.byActor.get(actor),skeleton=meshes?.values().next().value?.skinAsset.skeleton;
  if(actor?.world!==this.r.world||actor.destroyed||actor.getComponent('animator')||!skeleton)throw Error('Invalid external skin owner');
  for(const m of meshes)if(m.skinAsset.skeleton!==skeleton||m.skinAsset.morph&&!m.morphState?.external)throw Error('Invalid external skin owner');
  if(!(palette instanceof Float32Array)||palette.length!==skeleton.jointCount*16||!Number.isSafeInteger(frame)||frame<0||!Number.isSafeInteger(sample)||sample<0)throw Error('Invalid external skin pose');
  const previous=this.externalPoses?.get(actor);
  if(previous&&(frame<previous.frame||frame===previous.frame&&sample<previous.sample))throw Error('Stale external skin pose');
  let unchanged=!!previous;
  const old=previous?.pose.palette;
  for(let i=0;i<palette.length;i++){const v=palette[i];if(!Number.isFinite(v))throw Error('Invalid external skin pose');if(unchanged&&v!==old[i])unchanged=false;}
  if(previous&&frame===previous.frame&&sample===previous.sample&&!unchanged)throw Error('Conflicting external skin pose');
  return unchanged?previous.pose:null;
 }
 publishExternalPose(actor,palette,frame,sample=0,groups=null){
  const unchanged=this.validateExternalPose(actor,palette,frame,sample);
  const poses=this.externalPoses??=new WeakMap(),previous=poses.get(actor);
  let pose=unchanged;
  // Publication-local interning restores the exact pose identity used by
  // existing GPU slot sharing. A hash collision can never merge distinct data.
  if(groups&&this.byActor.get(actor).values().next().value.sharePose){
   const skeleton=this.byActor.get(actor).values().next().value.skinAsset.skeleton;
   let bucket=groups.get(skeleton);if(!bucket)groups.set(skeleton,bucket=new Map());
   const words=new Uint32Array(palette.buffer,palette.byteOffset,palette.length);let key=2166136261;
   for(let i=0;i<words.length;i++)key=Math.imul(key^words[i],16777619);
   const candidate=bucket.get(key);
   if(candidate){const old=new Uint32Array(candidate.palette.buffer,candidate.palette.byteOffset,candidate.palette.length);let equal=old.length===words.length;
    for(let i=0;equal&&i<words.length;i++)if(old[i]!==words[i])equal=false;
    if(equal)pose=candidate;
   }
   if(!pose)pose={palette:palette.slice()};
   if(!candidate)bucket.set(key,pose);
  }
  pose??={palette:palette.slice()};
  if(previous){previous.frame=frame;previous.sample=sample;previous.pose=pose;}
  else poses.set(actor,{frame,sample,pose});
 }
 poseFor(mesh){
  const actor=mesh.skinActor,external=this.externalPoses?.get(actor);
  if(external){if(actor.getComponent('animator'))throw Error('External skin has a local animator');return external.pose;}
  return (this.r.animation?.getRenderPose?.(actor)??this.r.animation?.getPose(actor))??mesh.skinAsset.bind;
 }
 descriptor(asset,actor,morphState){
     return {id:this.r.nextId++,index:asset.index,indexCount:asset.indexCount,indexFormat:asset.indexFormat,vertexCount:asset.vertexCount,radius:asset.radius,skinAsset:asset,skinActor:actor,morphState,lastPose:null};
 }
 allocateOutput(m){
     const r=this.r,u=GPUBufferUsage,a=m.skinAsset;
     m.vertex=r.resources.buffer('skin deformed vertices',a.vertexCount*32,u.STORAGE|u.VERTEX|u.COPY_SRC|u.COPY_DST);
     m.palette=r.resources.buffer('skin palette',(a.paletteLayout?.count??a.skeleton.jointCount)*64,u.STORAGE|u.COPY_DST);
     const entries=[buf(a.vertex),buf(a.influence),buf(m.palette),buf(m.vertex)];
     if(a.morph){
         m.morphWeights=r.resources.buffer('skin morph weights',a.morph.targetCount*4,u.STORAGE|u.COPY_DST);
         entries.push(buf(a.morphBuffer),buf(m.morphWeights));
     }
     m.skinGroup=makeGroup(r.device,a.morph?this.morphPipeline:this.pipeline,0,entries);
     return m;
 }
 freeOutput(m){const r=this.r;for(const b of [m.vertex,m.palette,m.morphWeights])if(b)r.resources.release(b);}
 resolveMesh(m){return m?.culled?null:m?.sharePose?m.slot:m;}
 // Group by asset, exact shared pose identity and Float32 morph weights. No approximate phase merging.
 // Prefer a previous slot for each group, so synchronized animation keeps its batch and buffers.
 // Bounds are evaluated from the CURRENT pose and morph weights, never a stale GPU output.
 // A mesh used by several render components is retained if any use needs it.
 resolveShared(camera=null,visibility=null){
  const lodStats=this.lodStats={skinLODLevels:[0,0,0,0],skinLODBaseTriangles:0,skinLODSelectedTriangles:0,skinLODAssetBytes:this.lodAssetBytes,skinCullingCandidates:0,skinCulledMeshes:0,skinCulledBaseVertices:0,skinShadowOnlyMeshes:0,skinMorphLODMeshes:0,skinCPUEarlyRejected:0,skinWallRejected:0,skinWallOccluders:0};
  if(!this.meshes.size)return false;
  const r=this.r,groups=new Map(),used=new Set(),itemsByMesh=new Map(),bounds=new Map(),thresholdCache=new Map(),active=new Set();let changed=false;
  const geometryLOD=this.lodAssetBytes&&this.lodEnabled&&r.lod?.enabled!==false;
  const morphLOD=this.morphAssetCount&&this.morphLODEnabled&&r.lod?.mode!=='manual';
  const cam=geometryLOD||morphLOD?skinLODCamera(camera,r.height):null;
  const main=visibility?.main,wallCam=main&&this.boxOcclusionEnabled&&r.occlusion?.enabled?(cam??skinLODCamera(camera,r.height)):null,wallCones=[],shadowPlanes=main?(visibility.shadows??[]).map(v=>frustumPlanes(v.vp)):[];
  if(!main&&!this.shared.size){for(const m of this.meshes)if(m.culled){m.culled=false;changed=true;}return changed;}
  for(const c of r.world.query('render')){
   if(wallCam&&wallCones.length<8&&c.mesh?.solidBox&&(!r.renderFilter||r.renderFilter(c.actant))&&r.meshes.has(c.mesh)&&r.materials.has(c.material)&&depthSourceEnabled(r,c)&&canOcclude(c)){
       const mat=c.actant.transform.update();
       if(skinSphereVisible(main,mat,skinWorldScale(mat)*c.mesh.radius)){
           const cone=boxOcclusionCone(mat,[wallCam.x,wallCam.y,wallCam.z],main,wallCam.scale);
           if(cone)wallCones.push(cone);
       }
   }
   if(!this.meshes.has(c.mesh)||!r.materials.has(c.material))continue;
   if(!main&&!c.mesh.sharePose)continue;
   let items=itemsByMesh.get(c.mesh);if(!items)itemsByMesh.set(c.mesh,items=[]);items.push(c);
  }
  lodStats.skinWallOccluders=wallCones.length;
  for(const [m,items] of itemsByMesh){
   const base=m.skinAsset,c=m.skinActor.getComponent('animator');if(c?.enabled&&c.skeleton!==base.skeleton)throw Error('Skin skeleton changed');
   const weights=m.morphState?.sample(c?.enabled?c.clip:null,r.animation?.getSampleTime(m.skinActor)??0,r.animation?.getBlendSample?.(m.skinActor));
   // Only render-only animators are deferred. A conservative clip-wide
   // envelope rejects all users of this mesh before any matrix evaluation, including a proven opaque box occlusion.
   const blend=r.animation?.getBlendSample?.(m.skinActor);
   if(main&&r.animation?.isDeferred?.(m.skinActor)&&items.every(item=>{
       const mat=item.actant.transform.update();
       return !skinSphereVisible(main,mat,0)||(wallCones.length&&sphereOccludedByBoxCones(wallCones,mat,0));
   })){
    let envelope;
    if(blend?.fromBlend||blend?.toBlend){
        const list=motionClips(c.clip,blend),key=motionClipsKey(list),cache=base.graphEnvelopes??(base.graphEnvelopes=new Map());
        if(!cache.has(key)){
            if(cache.size>=32)cache.delete(cache.keys().next().value);
            cache.set(key,clipSkinEnvelope(base.skeleton,list[0],base.usedJoints,null,list.slice(1)));
        }
        envelope=cache.get(key);
    }else{
        const from=blend?.fromClip;
        let envelopes=base.clipEnvelopes??(base.clipEnvelopes=new WeakMap());
        if(from){
            const pairs=base.blendEnvelopes??=new WeakMap();
            let bySource=pairs.get(c.clip);
            if(!bySource)pairs.set(c.clip,bySource=new WeakMap());
            envelopes=bySource;
        }
        const envelopeKey=from??c.clip;
        envelope=envelopes.get(envelopeKey);
        if(envelope===undefined){
            envelope=clipSkinEnvelope(base.skeleton,c.clip,base.usedJoints,from);
            envelopes.set(envelopeKey,envelope);
        }
    }
    if(envelope){const radius=(envelope.offset+envelope.scale*(base.radius+(weights?morphRadius(base.morph,weights):0)))*(1+1e-5)+1e-6;
     let wallRejected=false;
     const needed=items.some(item=>{
         const t=item.actant.transform,mat=t.update();
         const scale=this.#worldScale(t,mat);
         const worldRadius=radius*scale;
         if(skinSphereVisible(main,mat,worldRadius)){
             if(!wallCones.length||!sphereOccludedByBoxCones(wallCones,mat,worldRadius))return true;
             wallRejected=true;
         }
         return item.castShadows!==false&&item.material.alphaMode!=='blend'&&shadowPlanes.some(p=>skinSphereVisible(p,mat,worldRadius));
     });
     if(!needed){
         lodStats.skinCullingCandidates++;
         lodStats.skinCulledMeshes++;
         lodStats.skinCulledBaseVertices+=base.vertexCount;
         lodStats.skinCPUEarlyRejected++;
         if(wallRejected)lodStats.skinWallRejected++;
         if(!m.culled){m.culled=true;changed=true;}
         continue;
     }
    }
   }
   const pose=this.poseFor(m),rawKey=weights?weights.join(','):'';let key=rawKey;
   const allowLOD=!!(cam&&m.sharePose&&(geometryLOD&&base.levels?.length||main&&morphLOD&&weights)&&!items.some(c=>c.lod===false||c.occluder===true));
   const useLOD=!!(cam&&geometryLOD&&m.sharePose&&base.levels?.length&&allowLOD);
   // Fail open when visibility/shadow information is unavailable. Never change
   // explicit manual expressions or shadow-casting geometry while shadows are enabled.
   const useMorphLOD=!!(cam&&main&&morphLOD&&m.sharePose&&weights&&allowLOD&&!m.morphState.manual&&
     (r.shadows?.enabled===false||items.every(c=>c.castShadows===false||c.material.alphaMode==='blend')));
   let level=0,pixels=0,visible=!main,shadow=false,relativeExtent=Infinity;
   if(main||useLOD||useMorphLOD){
    let byPose=bounds.get(base);
    if(!byPose)bounds.set(base,byPose=new Map());
    let byWeights=byPose.get(pose);
    if(!byWeights)byPose.set(pose,byWeights=new Map());
    let bound=byWeights.get(rawKey);
    if(bound===undefined){
        const extent=weights?morphRadius(base.morph,weights):0;
        bound={radius:skinRadius(base.radius+extent,pose.palette,base.usedJoints),extent};
        byWeights.set(rawKey,bound);
    }
    const {radius,extent}=bound;
    if(useMorphLOD)relativeExtent=extent/Math.max(1e-9,base.radius+extent);
    for(const item of items){const t=item.actant.transform,mat=t.update();const scale=this.#worldScale(t,mat);
     if(useLOD||useMorphLOD)pixels=Math.max(pixels,skinProjectedPixels(mat,radius,cam,scale));
     if(main){const worldRadius=radius*scale;visible ||= skinSphereVisible(main,mat,worldRadius)&&(!wallCones.length||!sphereOccludedByBoxCones(wallCones,mat,worldRadius));
      if(!visible&&!shadow&&item.castShadows!==false&&item.material.alphaMode!=='blend')for(const planes of shadowPlanes)if(skinSphereVisible(planes,mat,worldRadius)){shadow=true;break;}
     }
    }
   }
   if(main){lodStats.skinCullingCandidates++;if(!visible&&!shadow){lodStats.skinCulledMeshes++;lodStats.skinCulledBaseVertices+=base.vertexCount;}else if(!visible&&shadow)lodStats.skinShadowOnlyMeshes++;}
   const culled=!!(main&&!visible&&!shadow);if(!!m.culled!==culled){changed=true;m.culled=culled;}if(culled)continue;
   active.add(m);if(!m.sharePose)continue;
   m.morphLODOff=useMorphLOD&&suppressMorphLOD(pixels,relativeExtent,r.lod?.adaptiveProfile??r.lod?.profile,m.morphLODOff);
   if(m.morphLODOff){key='morph-lod';lodStats.skinMorphLODMeshes++;}
   if(useLOD){let thresholds=thresholdCache.get(base);if(!thresholds){thresholds=skinLODThresholds(base,r.lod);thresholdCache.set(base,thresholds);}level=chooseSkinLOD(pixels,thresholds,m.skinLODLevel??null);}
   m.skinLODLevel=level;const a=level?base.levels[level-1]:base;
   if(base.levels?.length){lodStats.skinLODLevels[level]++;lodStats.skinLODBaseTriangles+=base.indexCount/3;lodStats.skinLODSelectedTriangles+=a.indexCount/3;}
   let byPose=groups.get(a);
   if(!byPose)groups.set(a,byPose=new Map());
   let byWeights=byPose.get(pose);
   if(!byWeights)byPose.set(pose,byWeights=new Map());
   let members=byWeights.get(key);
   if(!members)byWeights.set(key,members=[]);
   members.push(m);
  }
  for(const [asset,byPose] of groups)for(const byWeights of byPose.values())for(const members of byWeights.values()){
      const leader=members[0];
      let slot=members.find(m=>m.slot?.skinAsset===asset&&!used.has(m.slot))?.slot;
      if(!slot){
          slot=this.allocateOutput(this.descriptor(asset,leader.skinActor,leader.morphState));
          this.slots.add(slot);
      }
      slot.skinActor=leader.skinActor;
      slot.morphState=leader.morphState;
      slot.morphLODOff=leader.morphLODOff;
      slot.members=new Set(members);
      used.add(slot);
      for(const m of members){changed ||= m.slot!==slot;m.slot=slot;}
  }
  for(const m of this.shared)if(!active.has(m)&&m.slot){m.slot=null;changed=true;}
  for(const m of this.meshes)if(!main&&m.culled){m.culled=false;changed=true;}
  for(const slot of this.slots)if(!used.has(slot)){this.freeOutput(slot);this.slots.delete(slot);}
  return changed;
 }
 #worldScale(t,mat){let scale=this.worldScales.get(t);if(!scale||scale.version!==t.version){scale={version:t.version,value:skinWorldScale(mat)};this.worldScales.set(t,scale);}return scale.value;}
 releaseMesh(m){
     if(!this.meshes.delete(m))return false;
     const r=this.r;
     const actorMeshes=this.byActor.get(m.skinActor);
     actorMeshes?.delete(m);
     if(!actorMeshes?.size)this.externalPoses?.delete(m.skinActor);
     r.meshes.delete(m);
     if(this.shared.delete(m)){
         const slot=m.slot;
         if(slot){
             slot.members.delete(m);
             if(!slot.members.size){this.freeOutput(slot);this.slots.delete(slot);}
             m.slot=null;
         }
     }else this.freeOutput(m);
     m.skinAsset.refs--;
     r.world.touch();
     return true;
 }
 releaseAsset(a){
     if(!this.assets.has(a)||a.refs||a.lodParent)return false;
     for(const l of a.levels??[]){
         for(const b of [l.vertex,l.index,l.influence,l.morphBuffer])this.lodAssetBytes-=b?.size??0;
         delete l.lodParent;
         this.releaseAsset(l);
     }
     this.assets.delete(a);
     if(a.morph)this.morphAssetCount--;
     for(const b of [a.vertex,a.index,a.influence,a.morphBuffer])if(b)this.r.resources.release(b);
     return true;
 }
 prune(){for(const m of this.meshes)if(m.skinActor.destroyed)this.releaseMesh(m);}
 prepare(){const r=this.r;this.pending.length=0;if(!this.assets.size&&!this.meshes.size){
     if(this.stats.skinBytes)this.stats={skinMeshes:0,skinDispatches:0,skinVertices:0,skinUploadBytes:0,skinPaletteBytes:0,skinFullPaletteEquivalentBytes:0,skinPaletteUploadBytes:0,skinFullPaletteUploadEquivalentBytes:0,skinBytes:0,morphMeshes:0,morphBytes:0,skinSharedActors:0,skinSharedSlots:0,skinSharedOutputBytes:0,skinSharedIndependentBytes:0,skinMorphLODDispatches:0,skinMorphLODSkippedEntries:0,...this.lodStats};
     return;
 }let upload=0,paletteUpload=0,fullPaletteUpload=0,vertices=0,morphLODDispatches=0,morphLODSkippedEntries=0;const seen=new Set();for(const b of r.batches.values()){
     const m=b.mesh;
     if(!m.skinAsset||seen.has(m))continue;
     seen.add(m);
     const a=m.skinAsset,c=m.skinActor.getComponent('animator');
     if(c?.enabled&&c.skeleton!==a.skeleton)throw Error('Skin skeleton changed');
     const pose=this.poseFor(m);
     const suppressed=!!m.morphLODOff,modeChanged=suppressed!==!!m.lastMorphLODOff;
     const weights=suppressed?null:m.morphState?.sample(c?.enabled?c.clip:null,r.animation?.getSampleTime(m.skinActor)??0,r.animation?.getBlendSample?.(m.skinActor)),morphChanged=!!weights&&(!m.lastWeights||weights.some((v,i)=>v!==m.lastWeights[i]));
     if(pose===m.lastPose&&!morphChanged&&!modeChanged)continue;
     m.lastMorphLODOff=suppressed;
     if(suppressed){
         morphLODDispatches++;
         morphLODSkippedEntries+=a.morph.entries;
         if(!m.plainSkinGroup)m.plainSkinGroup=makeGroup(r.device,this.pipeline,0,[buf(a.vertex),buf(a.influence),buf(m.palette),buf(m.vertex)]);
     }
     if(pose!==m.lastPose){
         m.lastPose=pose;
         const layout=a.paletteLayout;
         if(layout&&!layout.contiguous&&(!this.paletteScratch||this.paletteScratch.length<layout.count*16))this.paletteScratch=new Float32Array(layout.count*16);
         const data=skinPaletteData(pose.palette,layout,this.paletteScratch);
         r.device.queue.writeBuffer(m.palette,0,data);
         upload+=data.byteLength;
         paletteUpload+=data.byteLength;
         fullPaletteUpload+=pose.palette.byteLength;
     }
     if(morphChanged){
         if(!m.lastWeights)m.lastWeights=weights.slice();else m.lastWeights.set(weights);
         r.device.queue.writeBuffer(m.morphWeights,0,weights);
         upload+=weights.byteLength;
     }
     vertices+=m.vertexCount;
     this.pending.push(m);
     m.radius=skinRadius(a.radius+(weights?morphRadius(a.morph,weights):0),pose.palette,a.usedJoints);
 }
 const changed=new Set(this.pending);let cast=false;for(const b of r.batches.values())if(changed.has(b.mesh)){b.versions.fill(-1);cast ||= b.castShadows;}if(cast)r.casterRevision++;
 let bytes=0,morphBytes=0,morphMeshes=0;
 for(const a of this.assets)for(const b of [a.vertex,a.index,a.influence,a.morphBuffer])if(b)bytes+=b.size;
 for(const a of this.assets)morphBytes+=a.morphBuffer?.size??0;
 let outputBytes=0,logicalBytes=0,sharedActors=0,paletteBytes=0,fullPaletteBytes=0,sharedOutputBytes=0;
 for(const m of this.meshes){
     if(m.sharePose){
         if(m.slot){
             sharedActors++;
             logicalBytes+=m.vertex.size+m.palette.size+(m.morphWeights?.size??0);
         }
         continue;
     }
     outputBytes+=m.vertex.size+m.palette.size+(m.morphWeights?.size??0);
     paletteBytes+=m.palette.size;
     fullPaletteBytes+=m.skinAsset.skeleton.jointCount*64;
     morphBytes+=m.morphWeights?.size??0;
     if(m.morphWeights)morphMeshes++;
 }
 for(const m of this.slots){
     const size=m.vertex.size+m.palette.size+(m.morphWeights?.size??0);
     outputBytes+=size;
     sharedOutputBytes+=size;
     paletteBytes+=m.palette.size;
     fullPaletteBytes+=m.skinAsset.skeleton.jointCount*64;
     morphBytes+=m.morphWeights?.size??0;
     if(m.morphWeights)morphMeshes++;
 }
 this.stats={skinMeshes:seen.size,skinDispatches:this.pending.length,skinVertices:vertices,skinUploadBytes:upload,skinPaletteBytes:paletteBytes,skinFullPaletteEquivalentBytes:fullPaletteBytes,skinPaletteUploadBytes:paletteUpload,skinFullPaletteUploadEquivalentBytes:fullPaletteUpload,skinBytes:bytes+outputBytes,morphBytes,morphMeshes,skinSharedActors:sharedActors,skinSharedSlots:this.slots.size,skinSharedOutputBytes:sharedOutputBytes,skinSharedIndependentBytes:logicalBytes,skinMorphLODDispatches:morphLODDispatches,skinMorphLODSkippedEntries:morphLODSkippedEntries,...this.lodStats};}
 render(encoder){
     if(!this.pending.length)return;
     const pass=encoder.beginComputePass({label:'GPU Skinning'});
     let pipeline=null;
     for(const m of this.pending){
         const p=m.morphState&&!m.morphLODOff?this.morphPipeline:this.pipeline;
         if(p!==pipeline){pass.setPipeline(p);pipeline=p;}
         pass.setBindGroup(0,m.morphLODOff?m.plainSkinGroup:m.skinGroup);
         pass.dispatchWorkgroups(Math.ceil(m.vertexCount/64));
     }
     pass.end();
     this.pending.length=0;
 }
 async readMesh(m){
     if(!this.meshes.has(m)||m.culled||!m.lastPose)throw Error('Skin not rendered');
     m=this.resolveMesh(m);
     const r=this.r,u=GPUBufferUsage,staging=r.resources.buffer('skin audit readback',m.vertex.size,u.MAP_READ|u.COPY_DST);
     try{
         const enc=r.device.createCommandEncoder();
         enc.copyBufferToBuffer(m.vertex,0,staging,0,m.vertex.size);
         r.device.queue.submit([enc.finish()]);
         await staging.mapAsync(GPUMapMode.READ);
         const result=new Float32Array(staging.getMappedRange()).slice();
         staging.unmap();
         return result;
     }finally{r.resources.release(staging);}
 }
}
