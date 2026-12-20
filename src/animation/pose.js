import {multiply,composeQuatTRS as matrix,slerpQuat,matrixScaleBound} from '../core/math.js';

// Asset data is copied once and held privately. Poses are model-space, not world-space.
const rigs=new WeakMap(), clips=new WeakMap(), plans=new WeakMap();
function vector(v,n,label){if(v?.length!==n||!Array.from(v).every(x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x))))throw Error(`Invalid ${label}`);return Array.from(v);}
function unit(q){const n=Math.hypot(...q);if(n<1e-8)throw Error('Zero quaternion');return q.map(x=>x/n);}
function inverseAffine(m,out){const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10],det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
    if(!Number.isFinite(det)||Math.abs(det)<1e-12)throw Error('Singular bind matrix');const k=1/det;
    out.set([(e*i-f*h)*k,(f*g-d*i)*k,(d*h-e*g)*k,0,(c*h-b*i)*k,(a*i-c*g)*k,(b*g-a*h)*k,0,(b*f-c*e)*k,(c*d-a*f)*k,(a*e-b*d)*k,0,0,0,0,1]);
    for(let r=0;r<3;r++)out[12+r]=-(out[r]*m[12]+out[4+r]*m[13]+out[8+r]*m[14]);
    if(!out.every(Number.isFinite))throw Error('Invalid inverse bind matrix');
}
function modelMatrices(r,trs,out=new Float32Array(r.count*16),local=new Float32Array(16)){
    for(let j=0;j<r.count;j++){const k=j*10,a=j*16,parent=r.parents[j];matrix(trs,k,local);if(parent<0)out.set(local,a);else multiply(out,local,out,parent*16,0,a);}return out;
}
export const skeletonByteLength=count=>count*(Int16Array.BYTES_PER_ELEMENT+(10+16*3)*Float32Array.BYTES_PER_ELEMENT);
export function createSkeleton(joints,{inverseBindMatrices}={}){if(!Array.isArray(joints)||!joints.length||joints.length>256)throw Error('Skeleton needs 1–256 joints');const count=joints.length,parents=new Int16Array(count),rest=new Float32Array(count*10),names=new Set();
    for(let j=0;j<count;j++){
        const b=joints[j],parent=b.parent??-1,name=b.name??`joint${j}`;
        if(!Number.isInteger(parent)||parent< -1||parent>=j||typeof name!=='string'||!name||names.has(name))throw Error('Invalid skeleton hierarchy/name');
        names.add(name);
        parents[j]=parent;
        rest.set(vector(b.translation??[0,0,0],3,'translation'),j*10);
        rest.set(unit(vector(b.rotation??[0,0,0,1],4,'rotation')),j*10+3);
        rest.set(vector(b.scale??[1,1,1],3,'scale'),j*10+7);
    }
    const r={count,parents,rest},bind=modelMatrices(r,rest),inverse=new Float32Array(count*16);
    for(let j=0;j<count;j++)inverseAffine(bind.subarray(j*16,j*16+16),inverse.subarray(j*16,j*16+16));
    if(inverseBindMatrices!==undefined){
        if(inverseBindMatrices.length!==count*16||!Array.from(inverseBindMatrices).every(x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x))))throw Error('Invalid inverse bind matrices');
        inverse.set(inverseBindMatrices);
    }
    r.inverse=inverse;
    r.bind=bind;
    r.bindPalette=new Float32Array(bind.length);
    for(let j=0;j<count;j++){
        const k=j*16;
        multiply(bind,inverse,r.bindPalette,k,k,k);
    }
    const asset=Object.freeze({jointCount:count,names:Object.freeze([...names]),byteLength:skeletonByteLength(count)});rigs.set(asset,r);return asset;
}
const channels={translation:[0,3],rotation:[3,4],scale:[7,3]};
export function createAnimationClip(skeleton,{name='Clip',duration,tracks=[]}={}){const r=rigs.get(skeleton);if(!r||!Number.isFinite(duration)||duration<=0||!Array.isArray(tracks))throw Error('Invalid animation clip');const seen=new Set();let bytes=0;
    const data=tracks.map(t=>{
        const joint=typeof t.joint==='string'?skeleton.names.indexOf(t.joint):t.joint,channel=Object.hasOwn(channels,t.path)?channels[t.path]:null;
        if(!Number.isInteger(joint)||joint<0||joint>=r.count||!channel||seen.has(`${joint}:${t.path}`))throw Error('Invalid or duplicate animation track');
        seen.add(`${joint}:${t.path}`);
        const interpolation=t.interpolation??'LINEAR';
        if(!['LINEAR','STEP','CUBICSPLINE'].includes(interpolation))throw Error('Invalid animation interpolation');
        const cubic=interpolation==='CUBICSPLINE';
        const [offset,width]=channel,times=new Float32Array(t.times??[]),values=new Float32Array(t.values??[]);
        if(!times.length||values.length!==times.length*width*(cubic?3:1)||!times.every((x,i)=>Number.isFinite(x)&&x>=0&&x<=Math.fround(duration)&&(i===0||x>times[i-1]))||!values.every(Number.isFinite))throw Error('Invalid animation keys');
        if(t.path==='rotation')for(let i=cubic?4:0;i<values.length;i+=cubic?12:4)values.set(unit(values.subarray(i,i+4)),i);
        bytes+=times.byteLength+values.byteLength;
        return {offset:joint*10+offset,width,times,values,interpolation,rotation:t.path==='rotation'};
    });
    const localAnimated=new Uint8Array(r.count),dynamic=new Uint8Array(r.count);
    for(const t of data)localAnimated[Math.floor(t.offset/10)]=1;
    for(let j=0;j<r.count;j++)dynamic[j]=localAnimated[j]||(r.parents[j]>=0&&dynamic[r.parents[j]])?1:0;
    const moving=Uint16Array.from(Array.from(dynamic.keys()).filter(j=>dynamic[j]));
    const asset=Object.freeze({skeleton,name,duration,trackCount:data.length,byteLength:bytes+moving.byteLength});
    clips.set(asset,{data,moving,continuous:data.every(t=>t.interpolation==='LINEAR'),subsets:new WeakMap()});
    return asset;
}
export function clipTime(clip,time,loop=true){
    if(!clips.has(clip)||!Number.isFinite(time))throw Error('Invalid clip/time');
    if(!loop)return Math.max(0,Math.min(clip.duration,time));
    let t=time%clip.duration;
    if(t<0)t+=clip.duration;
    return t<clip.duration*1e-12||clip.duration-t<clip.duration*1e-12?0:t;
}
export function trackSample(t,time,out){const {times,values,width,offset}=t,n=times.length;let a=0,b=n-1;if(time<=times[0])b=0;else if(time>=times[b])a=b;else while(b-a>1){const m=(a+b)>>1;if(times[m]<=time)a=m;else b=m;}
    if(t.interpolation==='STEP'){out.set(values.subarray(a*width,(a+1)*width),offset);return;}
    if(t.interpolation==='CUBICSPLINE'){
        const dt=times[b]-times[a],f=a===b?0:(time-times[a])/dt,f2=f*f,f3=f2*f,ai=(a*3+1)*width,bi=(b*3+1)*width;
        for(let i=0;i<width;i++)out[offset+i]=(2*f3-3*f2+1)*values[ai+i]+(f3-2*f2+f)*dt*values[ai+width+i]+(-2*f3+3*f2)*values[bi+i]+(f3-f2)*dt*values[bi-width+i];
        if(t.rotation){
            const q=out.subarray(offset,offset+4),n=Math.hypot(...q);
            if(n>1e-8)for(let i=0;i<4;i++)q[i]/=n;else q.set(values.subarray(ai,ai+4));
        }
        return;
    }
    const f=a===b?0:(time-times[a])/(times[b]-times[a]);a*=width;b*=width;let u=1-f,v=f;
    if(t.rotation){slerpQuat(values,values,f,out,a,b,offset);return;}
    for(let i=0;i<width;i++)out[offset+i]=values[a+i]*u+values[b+i]*v;
}
// An exact dependency closure: all weighted joints and their ancestors. Plans
// are immutable tokens and shared across compact instances of the same rig.
export function createJointPlan(skeleton,used){
    const r=rigs.get(skeleton);
    if(!r)throw Error('Invalid skeleton');
    const mask=new Uint8Array(r.count);
    for(const j of used){
        if(!Number.isInteger(j)||j<0||j>=r.count)throw Error('Invalid joint dependency');
        for(let k=j;k>=0&&!mask[k];k=r.parents[k])mask[k]=1;
    }
    const count=mask.reduce((a,b)=>a+b,0);
    if(!count||count===r.count)return null;
    const token=Object.freeze({skeleton,jointCount:count});
    plans.set(token,mask);
    return token;
}
// Public samplePose always returns complete matrices by default. Internal compact
// rendering may request an exact subset; unneeded entries retain finite bind values.
function clipWork(clip,jointPlan){
    const compiled=clips.get(clip);
    if(!compiled||!jointPlan)return compiled;
    let work=compiled.subsets.get(jointPlan);
    if(!work){
        const mask=plans.get(jointPlan);
        work={data:compiled.data.filter(track=>mask[Math.floor(track.offset/10)]),moving:compiled.moving.filter(j=>mask[j])};
        compiled.subsets.set(jointPlan,work);
    }
    return work;
}
function blendJoint(dst,src,k,w){
    for(let i=0;i<3;i++){dst[k+i]=src[k+i]*(1-w)+dst[k+i]*w;dst[k+7+i]=src[k+7+i]*(1-w)+dst[k+7+i]*w;}
    const q=k+3;
    if(dst[q]!==src[q]||dst[q+1]!==src[q+1]||dst[q+2]!==src[q+2]||dst[q+3]!==src[q+3])slerpQuat(src,dst,w,dst,q,q,q);
}

// A state fade may blend two blend trees. Evaluate local TRS recursively, then
// traverse the hierarchy once. The graph driver bounds depth to three.
function sampleLocal(r,skeleton,clip,time,loop,jointPlan,blend,depth=0){
 if(depth>3||clip&&(!clips.has(clip)||clip.skeleton!==skeleton))throw Error('Invalid animation motion');
 if(blend){
     if(!clip||!clips.has(blend.fromClip)||blend.fromClip.skeleton!==skeleton||!Number.isFinite(blend.fromTime)||!Number.isFinite(blend.weight)||blend.weight<0||blend.weight>1)throw Error('Invalid animation blend');
     if(blend.weight===0)return sampleLocal(r,skeleton,blend.fromClip,blend.fromTime,false,jointPlan,blend.fromBlend,depth+1);
     if(blend.weight===1)return sampleLocal(r,skeleton,clip,time,loop,jointPlan,blend.toBlend,depth+1);
 }
 let trs,moving,tracksEvaluated=0;
 if(blend?.toBlend){({trs,moving,tracksEvaluated}=sampleLocal(r,skeleton,clip,time,loop,jointPlan,blend.toBlend,depth+1));}
 else {const work=clipWork(clip,jointPlan);trs=r.rest.slice();moving=work?.moving;if(work){const t=clipTime(clip,time,loop);for(const track of work.data){trackSample(track,t,trs);tracksEvaluated++;}}}
 if(blend){
     const source=sampleLocal(r,skeleton,blend.fromClip,blend.fromTime,false,jointPlan,blend.fromBlend,depth+1),src=source.trs,w=blend.weight;
     tracksEvaluated+=source.tracksEvaluated;
     const mask=new Uint8Array(r.count);
     for(const j of source.moving??[])mask[j]=1;
     for(const j of moving??[])mask[j]=1;
     moving=[];
     for(let j=0;j<r.count;j++)if(mask[j]){moving.push(j);blendJoint(trs,src,j*10,w);}
 }
 return {trs,moving,tracksEvaluated};
}
export function samplePose(skeleton,clip=null,time=0,{loop=true,jointPlan=null,blend=null,retainLocalTRS=false}={}){const r=rigs.get(skeleton);if(!r||clip&&(!clips.has(clip)||clip.skeleton!==skeleton)||jointPlan&&(!plans.has(jointPlan)||jointPlan.skeleton!==skeleton))throw Error('Incompatible skeleton/clip/plan');
    const {trs,moving,tracksEvaluated}=sampleLocal(r,skeleton,clip,time,loop,jointPlan,blend),allMoving=moving?.length===r.count,model=allMoving?new Float32Array(r.bind.length):r.bind.slice(),palette=allMoving?new Float32Array(r.bindPalette.length):r.bindPalette.slice(),local=new Float32Array(16);
    let bonesEvaluated=0;
    for(const j of moving??[]){
        const k=j*10,a=j*16,parent=r.parents[j];
        matrix(trs,k,local);
        if(parent<0)model.set(local,a);else multiply(model,local,model,parent*16,0,a);
        multiply(model,r.inverse,palette,a,a,a);
        bonesEvaluated++;
    }
    const pose={model,palette,byteLength:model.byteLength+palette.byteLength,bonesEvaluated,tracksEvaluated};
    if(retainLocalTRS){pose.localTRS=trs;pose.byteLength+=trs.byteLength;}
    return Object.freeze(pose);}

// Interpolate sampled local TRS, never already-composed skin matrices. The
// consumer needs the existing skeleton and bind data, but no Animator or clip.
export function continuousPoseClip(clip){return clips.get(clip)?.continuous===true;}
export function validLocalPose(skeleton,trs,start=0,end=trs?.length){
    const r=rigs.get(skeleton);
    if(!r||!(trs instanceof Float32Array)||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>trs.length||end-start!==r.count*10)return false;
    for(let k=start;k<end;k++)if(!Number.isFinite(trs[k]))return false;
    for(let k=start;k<end;k+=10){const x=trs[k+3],y=trs[k+4],z=trs[k+5],w=trs[k+6];
        if(x===0&&y===0&&z===0&&(w===1||w===-1))continue;
        if(Math.abs(Math.hypot(x,y,z,w)-1)>1e-4)return false;
    }
    return true;
}
// Workspace belongs to the visual binding and is reused. Sign changes in
// scale (including crossing zero) are discontinuities, not a shrinking pose.
export function interpolatePosePalette(skeleton,before,after,alpha,palette,work){
    const r=rigs.get(skeleton);
    if(!validLocalPose(skeleton,before)||!validLocalPose(skeleton,after)||!Number.isFinite(alpha)||alpha<0||alpha>1||!(palette instanceof Float32Array)||palette.length!==r.count*16)throw Error('Invalid local pose interpolation');
    for(let k=0;k<before.length;k+=10)for(let i=7;i<10;i++)if(Math.sign(before[k+i])!==Math.sign(after[k+i]))return false;
    const trs=work.trs??(work.trs=new Float32Array(r.count*10)),model=work.model??(work.model=new Float32Array(r.count*16)),local=work.local??(work.local=new Float32Array(16));
    trs.set(after);
    for(let k=0;k<trs.length;k+=10)blendJoint(trs,before,k,alpha);
    modelMatrices(r,trs,model,local);
    for(let j=0;j<r.count;j++){const k=j*16;multiply(model,r.inverse,palette,k,k,k);}
    for(let i=0;i<palette.length;i++)if(!Number.isFinite(palette[i]))throw Error('Invalid interpolated skin palette');
    return true;
}

// Conservative origin-centered envelope for all times of a clip. Translation
// and scale bounds use the convex hull of Hermite/Bezier control points; unit
// quaternion rotations preserve length. No sampling gaps or frame-history use.
function trackAbsBounds(t){
    const {times,values,width,interpolation}=t,cubic=interpolation==='CUBICSPLINE',out=new Float64Array(width);
    for(let k=0;k<times.length;k++)for(let i=0;i<width;i++){
        const at=(k*(cubic?3:1)+(cubic?1:0))*width+i,v=values[at];
        out[i]=Math.max(out[i],Math.abs(v));
        if(cubic){
            if(k+1<times.length)out[i]=Math.max(out[i],Math.abs(v+(times[k+1]-times[k])*values[at+width]/3));
            if(k>0)out[i]=Math.max(out[i],Math.abs(v-(times[k]-times[k-1])*values[at-width]/3));
        }
    }
    return out;
}
function clipLocalBounds(r,c){
    const abs=Float64Array.from(r.rest,Math.abs);
    for(const t of c.data){
        const b=trackAbsBounds(t);
        if(b.some(v=>!Number.isFinite(v)||v>1e20))return null;
        if(!t.rotation)abs.set(b,t.offset);
    }
    return abs;
}
export function clipSkinEnvelope(skeleton,clip,used,fromClip=null,extraClips=null){const r=rigs.get(skeleton),c=clips.get(clip);if(!r||!c||clip.skeleton!==skeleton||fromClip&&(!clips.has(fromClip)||fromClip.skeleton!==skeleton))return null;
 const pairs=fromClip&&!extraClips?(c.blendEnvelopes??=new WeakMap()):null;let envelope=extraClips?null:pairs?pairs.get(fromClip):c.envelope;
 if(!envelope){let abs=clipLocalBounds(r,c);const other=fromClip?clipLocalBounds(r,clips.get(fromClip)):null;let valid=!!abs&&(!fromClip||!!other);if(valid&&other)abs=abs.map((v,i)=>Math.max(v,other[i]));if(extraClips)for(const extra of extraClips){
     const x=clips.get(extra);
     if(!x||extra.skeleton!==skeleton){valid=false;break;}
     const bounds=clipLocalBounds(r,x);
     if(!bounds||!abs){valid=false;break;}
     for(let i=0;i<abs.length;i++)abs[i]=Math.max(abs[i],bounds[i]);
 }
  const translations=new Float64Array(r.count),scales=new Float64Array(r.count);
  for(let j=0;j<r.count&&valid;j++){
      const k=j*10,a=j*16,p=r.parents[j],m=r.inverse.subarray(a,a+16);
      if(m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1){valid=false;break;}
      const localT=Math.hypot(abs[k],abs[k+1],abs[k+2]),localS=Math.max(abs[k+7],abs[k+8],abs[k+9]);
      const pt=p<0?0:translations[p],ps=p<0?1:scales[p];
      translations[j]=(pt+ps*localT+1e-7)*(1+1e-5);
      scales[j]=(ps*localS+1e-7)*(1+1e-5);
      if(!Number.isFinite(translations[j]+scales[j])||translations[j]+scales[j]>1e20)valid=false;
  }
  if(valid){
      const offsets=new Float64Array(r.count),factors=new Float64Array(r.count);
      for(let j=0;j<r.count;j++){
          const m=r.inverse,k=j*16;
          offsets[j]=(translations[j]+scales[j]*Math.hypot(m[k+12],m[k+13],m[k+14]))*(1+1e-5)+1e-6;
          factors[j]=scales[j]*matrixScaleBound(m,k)*(1+1e-5)+1e-6;
      }
      envelope={offsets,factors};
  }else envelope={invalid:true};
  if(!extraClips){if(pairs)pairs.set(fromClip,envelope);else c.envelope=envelope;}
 }
 if(envelope.invalid)return null;
 let offset=0,scale=0;
 for(const j of used){
     offset=Math.max(offset,envelope.offsets[j]);
     scale=Math.max(scale,envelope.factors[j]);
 }
 return Number.isFinite(offset+scale)&&offset+scale<1e20?{offset,scale}:null;
}

// Detached snapshots for asset preparation. Runtime pose data remains private.
export function getSkeletonDefinition(skeleton){
    const r=rigs.get(skeleton);
    if(!r)throw Error('Invalid skeleton');
    return skeleton.names.map((name,j)=>{
        const k=j*10;
        return {name,parent:r.parents[j],translation:Array.from(r.rest.subarray(k,k+3)),rotation:Array.from(r.rest.subarray(k+3,k+7)),scale:Array.from(r.rest.subarray(k+7,k+10))};
    });
}
export function getAnimationTracks(clip){
    const c=clips.get(clip);
    if(!c)throw Error('Invalid animation clip');
    return c.data.map(t=>({joint:Math.floor(t.offset/10),path:t.offset%10===0?'translation':t.rotation?'rotation':'scale',interpolation:t.interpolation,times:t.times.slice(),values:t.values.slice()}));
}

// Detached, structured-cloneable initialization data. Do not transfer private
// runtime tokens, GPU resources or per-frame state. One definition per shared rig.
export function getAnimationRigDefinition(skeleton,animationClips){
    const r=rigs.get(skeleton);
    if(!r||!Array.isArray(animationClips)||animationClips.some(c=>!clips.has(c)||c.skeleton!==skeleton))throw Error('Invalid animation rig');
    return {joints:getSkeletonDefinition(skeleton),inverseBindMatrices:r.inverse.slice(),clips:animationClips.map(c=>({name:c.name,duration:c.duration,tracks:getAnimationTracks(c)}))};
}
export function createAnimationRig(definition){
    if(!definition||!(definition.inverseBindMatrices instanceof Float32Array)||!Array.isArray(definition.clips))throw Error('Invalid animation rig definition');
    const skeleton=createSkeleton(definition.joints,{inverseBindMatrices:definition.inverseBindMatrices});
    return {skeleton,clips:definition.clips.map(c=>createAnimationClip(skeleton,c))};
}
