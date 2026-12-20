import {VideoIBL,openEnvironmentVideo,videoOptions,videoRadianceWGSL} from './environment-video.js';
import {number,integer,choice,color,manual,freezeSchema,fieldValid} from '../core/settings-schema.js';
import {resolveQualityPreset,subsystemQualityField} from '../gpu/resource-policy.js';
import {WindField} from './wind.js';
import {captureBakeLighting,matchesBakeLighting} from './mobility.js';
import { CAMERA_TYPE, fogWGSL } from './fog.js';
import { buf } from '../gpu/bindings.js';
import {checkedGPU} from '../gpu/resources.js';
import {bc6hBytes,supportsBC6H,createBC6HEncoder} from '../gpu/bc6h.js';
import {CooperativeWork} from '../core/cooperative-work.js';
import {ASSET_LIMIT,readAssetBytes} from '../assets/asset-input.js';
import {toLinear} from '../gpu/textures.js';
import {openRaster,rasterDimensions} from '../assets/raster.js';
import {ENVIRONMENT_FACES,validateEnvironmentFaces} from '../assets/environment-document.js';
const PI=Math.PI, TAU=2*PI;
const unit=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l];};
export function cubeDirection(face,u,v){
    switch(face){
        case 0:return unit(1,-v,-u);
        case 1:return unit(-1,-v,u);
        case 2:return unit(u,1,v);
        case 3:return unit(u,-1,-v);
        case 4:return unit(u,-v,1);
        case 5:return unit(-u,-v,-1);
        default:throw Error('Invalid cubemap face');
    }
}
export function half(value){ // nonnegative finite radiance, saturated at binary16 maximum
    const x=Math.max(0,Math.min(65504,Number.isFinite(value)?value:0));if(x<2**-14)return Math.round(x/2**-24);
    const e=Math.floor(Math.log2(x));return Math.min(0x7bff,((e+15)<<10)+Math.round((x/2**e-1)*1024));
}
export function proceduralSky([x,y,z]){
    const t=Math.max(0,y),h=Math.exp(-Math.abs(y)*7),g=Math.max(0,-y);
    return [.12+.30*h+.13*t+.10*g,.16+.32*h+.36*t+.06*g,.22+.32*h+.76*t];
}
// Static daylight: single scattering in an exponential, plane-parallel
// atmosphere. Optical depths and radiance are approximate RGB values, not
// spectral simulation. Clamp the grazing path to approximate curvature.
// Evaluate only during the existing SH/cubemap bake, never per rendered pixel.
export function daylightSky({sunElevation,sunAzimuth,turbidity,groundAlbedo,rayleigh:rayleighScale=1,mie=1,anisotropy:g=.76,sunRadiance=[1,1,1]}){
    const elevation=sunElevation*PI/180,azimuth=sunAzimuth*PI/180;
    const muSun=Math.max(.035,Math.sin(elevation));
    const sun=[Math.cos(elevation)*Math.sin(azimuth),Math.sin(elevation),Math.cos(elevation)*Math.cos(azimuth)];
    const rayleigh=[.058,.135,.331].map(v=>v*rayleighScale),aerosol=.035*turbidity*mie;
    const daylight=Math.max(0,Math.min(1,Math.sin(elevation)/Math.sin(5*PI/180)));
    const extinction=rayleigh.map(v=>v+aerosol);
    const solarPath=extinction.map(v=>Math.exp(-v/muSun));
    const ground=solarPath.map(v=>groundAlbedo*v*muSun*.35);
    return ([x,y,z])=>{
        const mu=Math.max(.035,y),cos=Math.max(-1,Math.min(1,x*sun[0]+y*sun[1]+z*sun[2]));
        const rayleighPhase=3*(1+cos*cos)/(16*PI);
        const miePhase=(1-g*g)/(4*PI*(1+g*g-2*g*cos)**1.5);
        // A bounded Lambertian ground approximation with a soft horizon.
        const blend=Math.min(1,Math.max(0,-y*12));
        const radiance=[0,0,0];
        for(let i=0;i<3;i++){
            const a=extinction[i]/mu,b=extinction[i]/muSun,delta=b-a;
            const integrated=Math.abs(delta)<1e-5?Math.exp(-a):(Math.exp(-a)-solarPath[i])/delta;
            const sky=12*(rayleigh[i]*rayleighPhase+aerosol*miePhase)*integrated/mu;
            radiance[i]=(sky*(1-blend)+ground[i]*blend)*sunRadiance[i]*daylight;
        }
        return radiance;
    };
}
// The brightest isolated HDR feature is only a candidate, not necessarily the sun.
export function dominantHDRSource(width,height,pixels){
 let sum=0,peak=0,best=0;
 for(let i=0;i<width*height;i++){const j=i*3,l=.2126*pixels[j]+.7152*pixels[j+1]+.0722*pixels[j+2];if(!Number.isFinite(l))continue;sum+=l;if(l>peak){peak=l;best=i;}}
 return dominantHDRFeature(width,height,sum,peak,best,()=>Array.from(pixels.subarray(best*3,best*3+3)));
}
function dominantHDRFeature(width,height,sum,peak,best,readColor){
 if(peak<Math.max(2,8*sum/(width*height)))return null;
 const phi=((best%width+.5)/width-.5)*Math.PI*2,theta=(Math.floor(best/width)+.5)/height*Math.PI;
 const color=readColor(),max=Math.max(...color,1e-6);
 return {direction:[Math.cos(phi)*Math.sin(theta),Math.cos(theta),Math.sin(phi)*Math.sin(theta)],color:color.map(v=>v/max),strength:Math.min(4,Math.log2(1+peak)*.2)};
}
export function equirectSampler(width,height,pixels){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||!(pixels instanceof Float32Array)||pixels.length!==width*height*3)throw Error('Expected linear RGB Float32 HDR equirectangular data');
    return ([x,y,z])=>{const u=(Math.atan2(z,x)/TAU+.5)*width-.5,v=Math.acos(Math.max(-1,Math.min(1,y)))/PI*height-.5;const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
        const at=(a,b,c)=>pixels[(Math.min(height-1,Math.max(0,b))*width+(a%width+width)%width)*3+c];
        return [0,1,2].map(c=>(at(ix,iy,c)*(1-fx)+at(ix+1,iy,c)*fx)*(1-fy)+(at(ix,iy+1,c)*(1-fx)+at(ix+1,iy+1,c)*fx)*fy);};
}
// Radiance RGBE standard -Y +X scanline format (modern RLE or raw RGBE).
function hdrHeader(b){
    let pos=0;
    const line=()=>{const start=pos;while(pos<b.length&&b[pos]!==10)pos++;if(pos===b.length)throw Error('Truncated HDR header');return new TextDecoder().decode(b.subarray(start,pos++)).trim();};
    if(!/^#\?(RADIANCE|RGBE)$/.test(line()))throw Error('Invalid Radiance HDR');let header,format=false;while((header=line())!==''){if(header==='FORMAT=32-bit_rle_rgbe')format=true;}
    const m=/^-Y (\d+) \+X (\d+)$/.exec(line());if(!m||!format)throw Error('Unsupported HDR format/orientation');
    const height=Number(m[1]),width=Number(m[2]);if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<2||height<2)throw Error('Invalid HDR dimensions');
    return {width,height,pos};
}
function hdrRow(b,pos,width,row){
    const read=()=>{if(pos>=b.length)throw Error('Truncated HDR pixels');return b[pos++];};
    if(width>=8&&width<=32767&&b[pos]===2&&b[pos+1]===2&&!(b[pos+2]&128)){
        pos+=2;if((read()*256+read())!==width)throw Error('Invalid HDR scanline width');
        for(let c=0;c<4;c++)for(let x=0;x<width;){
            const code=read(),run=code>128,n=run?code-128:code;
            if(!n||x+n>width)throw Error('Invalid HDR run');
            const val=run?read():0;
            for(let j=0;j<n;j++)row[(x++)*4+c]=run?val:read();
        }
    }else{for(let i=0;i<row.length;i++)row[i]=read();}
    return pos;
}
export function decodeHDR(array,maxDecodedBytes=Infinity){
    const b=array instanceof Uint8Array?array:new Uint8Array(array),header=hdrHeader(b),{width,height}=header;let pos=header.pos;
    if(width*height>16777216||width*height*12+width*4>maxDecodedBytes)throw Error('HDR dimensions exceed decoder budget');
    const pixels=new Float32Array(width*height*3),row=new Uint8Array(width*4);
    for(let y=0;y<height;y++){
        pos=hdrRow(b,pos,width,row);
        for(let x=0;x<width;x++){const i=x*4,j=(y*width+x)*3,k=row[i+3]?2**(row[i+3]-136):0;for(let c=0;c<3;c++)pixels[j+c]=row[i+c]*k;}
    }return {width,height,pixels};
}
function basis([x,y,z]){return [.2820947918,.4886025119*y,.4886025119*z,.4886025119*x,1.092548431*x*y,1.092548431*y*z,.3153915653*(3*z*z-1),1.092548431*x*z,.5462742153*(x*x-y*y)];}
// Cosine-convolved SH, normalized by pi for Lambertian outgoing radiance.
export function diffuseSH(sample,count=2048){
    const out=new Float32Array(36);
    for(let i=0;i<count;i++){
        const y=1-2*(i+.5)/count,phi=i*2.399963229728653,r=Math.sqrt(1-y*y),d=[r*Math.cos(phi),y,r*Math.sin(phi)],c=sample(d),b=basis(d);
        for(let j=0;j<9;j++){
            const k=b[j]*(4*PI/count)*(j===0?1:j<4?2/3:1/4);
            for(let a=0;a<3;a++)out[j*4+a]+=c[a]*k;
        }
    }
    return out;
}
function radical(i){let v=0,f=.5;while(i){v+=(i&1)*f;f*=.5;i>>>=1;}return v;}
// GGX sample directions are invariant for each roughness level. Compute them once.
function prefilterKernel(rough,count){
    if(!rough)return null;
    const kernel=[],a=rough**4;
    for(let i=0;i<count;i++){
        const p=TAU*(i+.5)/count,q=radical(i),z=Math.sqrt((1-q)/(1+(a-1)*q)),r=Math.sqrt(Math.max(0,1-z*z)),w=2*z*z-1;
        if(w>0)kernel.push([2*z*r*Math.cos(p),2*z*r*Math.sin(p),w]);
    }
    return kernel;
}
function prefilter(sample,n,kernel){if(!kernel)return sample(n);const t=Math.abs(n[1])<.99?unit(n[2],0,-n[0]):unit(0,-n[2],n[1]);const b=[n[1]*t[2]-n[2]*t[1],n[2]*t[0]-n[0]*t[2],n[0]*t[1]-n[1]*t[0]],sum=[0,0,0],dir=[0,0,0];let weight=0;
 for(const [x,y,z] of kernel){for(let j=0;j<3;j++)dir[j]=n[j]*z+t[j]*x+b[j]*y;const c=sample(dir);for(let j=0;j<3;j++)sum[j]+=c[j]*z;weight+=z;}
 return weight?sum.map(v=>v/weight):sample(n);
}
export const IBL_SIZES=Object.freeze([32,64,128]);
const cubeSizes=[1,2,4,8,16,...IBL_SIZES];
export function iblSize(preset,policy,manual=IBL_SIZES[1]){
    const resolved=resolveQualityPreset(preset,policy);
    if(resolved==='manual'){
        if(!IBL_SIZES.includes(manual))throw Error('Invalid IBL size');
        return manual;
    }
    return IBL_SIZES[['performance','balanced','realistic'].indexOf(resolved)];
}
// A remapped profile reads the same quantized texels of the maximum cube.
// Evaluate only those source texels when the other profiles are not requested.
const fromHalf=v=>{const e=(v>>10)&31;return e?2**(e-15)*(1+(v&1023)/1024):(v&1023)*2**-24;};
function remapMip(sourceSize,size,mip){
 const levels=Math.log2(size),r=levels?mip/levels*Math.log2(sourceSize):0,lo=Math.floor(r),hi=Math.ceil(r);
 return {lo,hi,t:r-lo,a:sourceSize>>lo,b:sourceSize>>hi};
}
const remapTexel=(x,sourceSize,size)=>Math.floor((x+.5)*sourceSize/size);
const blendHalf=(a,b,t)=>half(fromHalf(a)*(1-t)+fromHalf(b)*t);
function* cubeRows(sample,size,samples,check=()=>{},profileSize=size){
 if(!cubeSizes.includes(size)||!cubeSizes.includes(profileSize)||profileSize>size)throw Error('Invalid environment cube size');
 const maxMip=Math.log2(size),lastMip=Math.log2(profileSize),result=[];
 const kernel=mip=>prefilterKernel(maxMip?mip/maxMip:0,samples);
 const texel=(face,x,y,s,k)=>prefilter(sample,cubeDirection(face,2*(x+.5)/s-1,2*(y+.5)/s-1),k);
 for(let mip=0;mip<=lastMip;mip++){const s=profileSize>>mip,{lo,hi,t,a,b}=profileSize===size?{lo:mip,hi:mip,t:0,a:s,b:s}:remapMip(size,profileSize,mip),ka=kernel(lo),kb=lo===hi?ka:kernel(hi),faces=[];
  for(let face=0;face<6;face++){const pixels=new Uint16Array(s*s*4);
   for(let y=0;y<s;y++){check();for(let x=0;x<s;x++){
    const c=texel(face,remapTexel(x,a,s),remapTexel(y,a,s),a,ka),i=(y*s+x)*4;
    if(lo===hi){for(let j=0;j<3;j++)pixels[i+j]=half(c[j]);}
    else{const d=texel(face,remapTexel(x,b,s),remapTexel(y,b,s),b,kb);for(let j=0;j<3;j++)pixels[i+j]=blendHalf(half(c[j]),half(d[j]),t);}
    pixels[i+3]=0x3c00;
   }yield;}
   faces.push(pixels);
  }result.push({size:s,faces});
 }return result;
}
function finishCubeRows(rows){let step;do{step=rows.next();}while(!step.done);return step.value;}
export function bakeCube(sample,size=32,samples=64){return finishCubeRows(cubeRows(sample,size,samples));}
// Roughness is normalized across the whole chain, not merely a shifted mip index.
export function selectIBLCube(cube,size){
 if(cube[0].size===size)return cube;
 if(!cubeSizes.includes(size)||size>cube[0].size)throw Error('Invalid IBL derivative size');
 const levels=Math.log2(size)+1;
 return Array.from({length:levels},(_,mip)=>{const s=size>>mip,{lo,hi,t}=remapMip(cube[0].size,size,mip);
  const a=cube[lo],b=cube[hi],faces=Array.from({length:6},(_,face)=>{
      const out=new Uint16Array(s*s*4);
      for(let y=0;y<s;y++)for(let x=0;x<s;x++){
          const i=(y*s+x)*4,ai=(remapTexel(y,a.size,s)*a.size+remapTexel(x,a.size,s))*4,bi=(remapTexel(y,b.size,s)*b.size+remapTexel(x,b.size,s))*4;
          for(let c=0;c<3;c++)out[i+c]=blendHalf(a.faces[face][ai+c],b.faces[face][bi+c],t);
          out[i+3]=0x3c00;
      }
      return out;
  });
  return {size:s,faces};});
}
// Store compressed profile derivatives, not the recoverable FP16 source cube.
// Each profile uses the same roughness remapping as the uncompressed path.
async function compressIBLProfiles(cube,work,check,profileSize){
    const encoder=createBC6HEncoder(),profiles={},sizes=profileSize===undefined?cubeSizes.filter(s=>s<=cube[0].size):[profileSize];
    // All BC profiles end at the same source texel and roughness 1.
    // Share that immutable mip rather than encoding/retaining it repeatedly.
    const sharedTailBytes=6*bc6hBytes(1,1),duplicates=Math.max(0,sizes.filter(s=>s>=4).length-1);
    const bytes=sizes.reduce((total,size)=>{for(let s=size;s>=1;s>>=1)total+=6*(size<4?s*s*8:bc6hBytes(s,s));return total;},0)-duplicates*sharedTailBytes;
    let tail=null;
    // The largest temporary resampled derivative is the next smaller profile.
    const temporary=profileSize!==undefined?(profileSize<cube[0].size?profileSize**2*64:0):sizes.length>1?sizes.at(-2)**2*64:0;
    work?.reserveDecoded(bytes+temporary+encoder.scratchBytes);
    for(const size of sizes){
        const levels=selectIBLCube(cube,size),compressed=[];
        if(size<4){profiles[size]=levels;continue;}
        for(const l of levels){
            if(l.size===1&&tail){compressed.push(tail);continue;}
            const faces=[];
            for(const source of l.faces){
                const data=new Uint8Array(bc6hBytes(l.size,l.size)),stride=Math.ceil(l.size/4)*16;
                for(let y=0;y<Math.ceil(l.size/4);y++){
                    check();const encode=()=>encoder.encode(source,l.size,l.size,data.subarray(y*stride,(y+1)*stride),false,y,1);
                    if(work){work.run('IBL BC6H block row',encode);const pending=work.checkpoint();if(pending)await pending;}else encode();
                }
                faces.push(data);
            }
            const level={size:l.size,faces};compressed.push(level);if(l.size===1)tail=level;
        }
        profiles[size]=compressed;
    }
    return {profiles,bytes};
}
// Up to four authored regional volumes. No per-object buffers or new passes.
export const MAX_LOCAL_PROBES=4;
const PROBE_WORDS=48,ENV_WORDS=44+MAX_LOCAL_PROBES*PROBE_WORDS;
export function prepareLocalProbes(probes){
 if(!Array.isArray(probes)||probes.length>MAX_LOCAL_PROBES)throw Error('At most four local environment probes');
 const vec=(v)=>v?.length===3&&Array.from(v).every(x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x)));
 return probes.map(p=>{
  if(!p||!vec(p.center)||!vec(p.halfExtent)||!Array.from(p.halfExtent).every(x=>Math.fround(x)>0)||!Number.isFinite(p.blendDistance)||Math.fround(p.blendDistance)<=0||p.blendDistance>Math.min(...p.halfExtent)||(!p.sh&&!p.reflection))throw Error('Invalid local probe volume');
  if(p.sh&&(!(p.sh instanceof Float32Array)||p.sh.length!==36||!p.sh.every(Number.isFinite)))throw Error('Invalid probe SH');
  const reflection=p.reflection;
  if(reflection){
      const size=reflection[0]?.size;
      if(!cubeSizes.includes(size)||reflection.length!==Math.log2(size)+1||!reflection.every((l,i)=>l.size===size>>i&&l.faces?.length===6&&l.faces.every(f=>f instanceof Uint16Array&&f.length===l.size*l.size*4&&f.every(v=>v<=0x7bff))))throw Error('Invalid prepared reflection cube');
  }
  return {center:Array.from(p.center),halfExtent:Array.from(p.halfExtent),blendDistance:p.blendDistance,sh:p.sh?.slice()??null,reflection:reflection?.map(l=>({size:l.size,faces:l.faces.map(f=>f.slice())}))??null};
 });
}
const environmentType=/* wgsl */`struct LocalProbe { center:vec4f, halfExtent:vec4f, sh:array<vec4f,9>, params:vec4f }
struct Environment { sh:array<vec4f,9>, params:vec4f, probeCount:vec4f, probes:array<LocalProbe,${MAX_LOCAL_PROBES}> }`;
export const environmentLightingWGSL=(includeDiffuse=true)=>environmentType+/* wgsl */`
@group(3) @binding(2) var<uniform> environment:Environment;
@group(3) @binding(3) var environmentMap:texture_cube_array<f32>;
@group(3) @binding(4) var environmentSampler:sampler;
fn evalSH(n:vec3f,sh:array<vec4f,9>)->vec3f{
 let x=n.x;let y=n.y;let z=n.z;let b=array<f32,9>(.2820947918,.4886025119*y,.4886025119*z,.4886025119*x,1.092548431*x*y,1.092548431*y*z,.3153915653*(3.0*z*z-1.0),1.092548431*x*z,.5462742153*(x*x-y*y));
 var c=vec3f(0.0);for(var i=0u;i<9u;i++){c+=sh[i].rgb*b[i];}return max(c,vec3f(0.0));
}
fn probeWeight(p:vec3f,i:u32)->f32{
 let c=environment.probes[i].center;let d=environment.probes[i].halfExtent.xyz-abs(p-c.xyz);return clamp(min(d.x,min(d.y,d.z))/c.w,0.0,1.0);
}
fn diffuseEnvironment(n:vec3f,p:vec3f)->vec3f{
 if(environment.probeCount.x==0.0){return evalSH(n,environment.sh);}
 var sum=vec3f(0.0);var w=0.0;
 for(var i=0u;i<u32(environment.probeCount.x);i++){if(environment.probes[i].params.x>0.5){let a=probeWeight(p,i);if(a>0.0){sum+=evalSH(n,environment.probes[i].sh)*a;w+=a;}}}
 if(w>=1.0){return sum/w;}let skyDiffuse=evalSH(n,environment.sh);return skyDiffuse*(1.0-w)+sum;
}
fn reflectionEnvironment(p:vec3f,dir:vec3f,lod:f32)->vec3f{
 if(environment.probeCount.x==0.0){return textureSampleLevel(environmentMap,environmentSampler,dir,0,lod).rgb;}
 var sum=vec3f(0.0);var w=0.0;
 for(var i=0u;i<u32(environment.probeCount.x);i++){let layer=i32(environment.probes[i].params.y);if(layer>0){let a=probeWeight(p,i);if(a>0.0){
  // Box projection from the authored capture center. Avoid division by zero.
  let extent=environment.probes[i].halfExtent.xyz;let relative=p-environment.probes[i].center.xyz;let safe=select(select(vec3f(-1e-6),vec3f(1e-6),dir>=vec3f(0.0)),dir,abs(dir)>vec3f(1e-6));
  let t=(select(-extent,extent,dir>=vec3f(0.0))-relative)/safe;
  let hit=relative+dir*min(t.x,min(t.y,t.z));
  sum+=textureSampleLevel(environmentMap,environmentSampler,hit,layer,lod).rgb*a;w+=a;
 }}}
 if(w>=1.0){return sum/w;}let skySpec=textureSampleLevel(environmentMap,environmentSampler,dir,0,lod).rgb;return skySpec*(1.0-w)+sum;
}
struct PBRReflectance { f0:vec3f, f90:f32, dielectricF0:vec3f, dielectricF90:f32, mode:f32 }
fn maxChannel(c:vec3f)->f32{return max(c.r,max(c.g,c.b));}
fn diffuseFresnel(r:PBRReflectance,w:f32,grazing:f32)->vec3f{
 if(r.mode==1.0){let d=mix(r.dielectricF0,max(vec3f(r.dielectricF90*grazing),r.dielectricF0),w);return vec3f(1.0-maxChannel(d));}
 return vec3f(1.0)-mix(r.f0,max(vec3f(r.f90*grazing),r.f0),w);
}
fn environmentLight(n:vec3f,v:vec3f,base:vec3f,metal:f32,rough:f32,ao:f32,p:vec3f,matte:bool,r:PBRReflectance${includeDiffuse?"":",diffuseWeight:f32"})->vec3f{
 let nv=clamp(dot(n,v),0.0,1.0);let f0=r.f0;let diffuseEnergy=diffuseFresnel(r,pow(1.0-nv,5.0),1.0-rough);
 ${includeDiffuse?"let incoming=diffuseEnvironment(n,p)*base;let diffuse=select(incoming*diffuseEnergy*(1.0-metal),incoming,matte);":`var diffuse=vec3f(0.0);
 if(diffuseWeight>0.0){let incoming=diffuseEnvironment(n,p)*base;diffuse=select(incoming*diffuseEnergy*(1.0-metal),incoming,matte)*diffuseWeight;}`}
 if(matte){return diffuse*ao*environment.params.x;}
 let coeff=vec4f(-1.0,-.0275,-.572,.022)*rough+vec4f(1.0,.0425,1.04,-.04);
 let a004=min(coeff.x*coeff.x,exp2(-9.28*nv))*coeff.x+coeff.y;let ab=vec2f(-1.04,1.04)*a004+coeff.zw;
 let spec=reflectionEnvironment(p,reflect(-v,n),rough*environment.params.y)*max(f0*ab.x+r.f90*ab.y,vec3f(0.0));
 return (diffuse+spec)*ao*environment.params.x;
}`;
export const environmentWGSL=environmentLightingWGSL();
// A single weather state drives existing environment consumers. No cubemap rebake,
// light/actant mutation, additional GPU buffers in the weather controller.
const WEATHER_CLEAR=Object.freeze({sunScale:1,ambientScale:1,environmentScale:1,windScale:1,fogDensity:0,wetness:0,rain:0,puddles:0,snow:0,snowCover:0,clouds:0,fogColor:Object.freeze([.38,.46,.53])});
const WEATHER_PRESETS=Object.freeze({clear:WEATHER_CLEAR,clouds:Object.freeze({...WEATHER_CLEAR,clouds:.65}),wet:Object.freeze({...WEATHER_CLEAR,wetness:1}),puddles:Object.freeze({...WEATHER_CLEAR,wetness:1,puddles:1}),overcast:Object.freeze({...WEATHER_CLEAR,sunScale:.35,ambientScale:.8,environmentScale:.65,windScale:1.7,fogDensity:.003,fogColor:Object.freeze([.42,.46,.5])}),rain:Object.freeze({...WEATHER_CLEAR,rain:1,wetness:1,puddles:1,sunScale:.45,ambientScale:.85,environmentScale:.7,windScale:1.4,fogDensity:.002}),snow:Object.freeze({...WEATHER_CLEAR,snow:1,snowCover:1,sunScale:.65,ambientScale:.9,environmentScale:.85,windScale:.8,fogDensity:.002}),mist:Object.freeze({...WEATHER_CLEAR,sunScale:.65,ambientScale:.85,environmentScale:.8,windScale:.45,fogDensity:.018,fogColor:Object.freeze([.58,.62,.65])})});
const WEATHER_LIMITS={sunScale:4,ambientScale:4,environmentScale:4,windScale:4,fogDensity:10,wetness:1,rain:1,puddles:1,snow:1,snowCover:1,clouds:1};
function weatherState(base,options){
 if(typeof options==='string'){if(!Object.hasOwn(WEATHER_PRESETS,options))throw Error('Unknown weather preset');return WEATHER_PRESETS[options];}
 if(!options||typeof options!=='object'||Array.isArray(options))throw Error('Invalid weather settings');
 for(const k of Object.keys(options))if(k!=='fogColor'&&!Object.hasOwn(WEATHER_LIMITS,k))throw Error('Unknown weather setting '+k);
 const out={...base,...options};for(const [k,max] of Object.entries(WEATHER_LIMITS))if(!Number.isFinite(out[k])||out[k]<0||out[k]>max)throw Error('Invalid weather '+k);
 const c=out.fogColor;if(!c||c.length!==3||!Array.from(c).every(v=>Number.isFinite(v)&&v>=0&&v<=64))throw Error('Invalid weather fogColor');
 out.fogColor=Object.freeze(Array.from(c));return Object.freeze(out);
}
const WEATHER_QUALITY=Object.freeze({performance:Object.freeze({rainCount:800,snowCount:400,cloudOctaves:1}),balanced:Object.freeze({rainCount:2400,snowCount:1200,cloudOctaves:2}),realistic:Object.freeze({rainCount:3600,snowCount:1800,cloudOctaves:3})});
export const weatherQualityDefaults=WEATHER_QUALITY.balanced;
export class WeatherController {
 configureQuality(preset,policy,manual=weatherQualityDefaults){
  const effective=resolveQualityPreset(preset,policy),values=effective==='manual'?manual:WEATHER_QUALITY[effective];
  if(!Number.isInteger(values.rainCount)||values.rainCount<0||values.rainCount>8192||!Number.isInteger(values.snowCount)||values.snowCount<0||values.snowCount>8192||!Number.isInteger(values.cloudOctaves)||values.cloudOctaves<1||values.cloudOctaves>3)throw Error('Invalid weather processing settings');
  this.qualityPreset=preset;this.manualQuality=manual;this.processing=values;
 }
 refreshQuality(policy){if(this.qualityPreset)this.configureQuality(this.qualityPreset,policy,this.manualQuality);}

 constructor(clock=null){this.clock=clock;this.enabled=false;this.current=WEATHER_CLEAR;this.from=this.target=WEATHER_CLEAR;this.time=0;this.start=0;this.duration=0;this.progress=1;this.frame=null;}
 transitionTo(options,{duration=5,time=this.clock?.()??this.time}={}){
  if(!Number.isFinite(duration)||duration<0||duration>86400||!Number.isFinite(time)||time<0)throw Error('Invalid weather transition time');
  // Validate before changing any state, including in-flight transitions.
  const target=weatherState(this.target,options);this.prepare(time);this.from=this.current;this.target=target;this.start=time;this.duration=duration;this.enabled=true;this.prepare(time);return this.current;
 }
 prepare(time){
  if(!this.enabled){this.frame=null;return null;}
  if(!Number.isFinite(time))throw Error('Invalid weather time');this.time=time;
  const t=this.duration===0?1:Math.max(0,Math.min(1,(time-this.start)/this.duration));
  if(t!==this.progress||this.frame===null||t===0||t===1&&this.current!==this.target){
   if(t===1)this.current=this.target;else if(t===0)this.current=this.from;else{
       const k=t*t*(3-2*t),o={};
       for(const p of Object.keys(WEATHER_LIMITS))o[p]=this.from[p]+(this.target[p]-this.from[p])*k;
       o.fogColor=Object.freeze(this.from.fogColor.map((v,i)=>v+(this.target.fogColor[i]-v)*k));
       this.current=Object.freeze(o);
   }
  }
  this.progress=t;this.frame=this.current;return this.frame;
 }
 disable(){this.enabled=false;this.frame=null;this.current=this.from=this.target=WEATHER_CLEAR;this.duration=0;this.progress=1;}
 report(){return {enabled:this.enabled,progress:this.progress,current:this.current,target:this.target};}
}
// Decode once; only the existing bounded cubemap and SH survive import.
export function prepareEnvironmentHDR(bytes,size=32,maxDecodedBytes=Infinity){
    const {width,height,pixels}=decodeHDR(bytes,maxDecodedBytes),sample=equirectSampler(width,height,pixels);
    return {kind:'environmentHDR',size,cube:bakeCube(sample,size),sh:diffuseSH(sample),dominant:dominantHDRSource(width,height,pixels)};
}
// Streaming authoring/runtime path: the original HDR stays on disk. Only a
// bounded angular integration grid for the existing IBL derivative is decoded.
// The grid is only the lighting derivative; an admitted GPU sky preserves RGBE.
export async function prepareEnvironmentHDRStream(stream,size=32,{maxSourceBytes,work,signal,renderer,includeSky=true,includeIBL=true,profileSize}={}){
    if(!Number.isSafeInteger(maxSourceBytes)||maxSourceBytes<1)throw Error('Invalid HDR source limit');
    if(profileSize!==undefined&&(!cubeSizes.includes(profileSize)||profileSize>size))throw Error('Invalid IBL profile size');
    const reader=stream.getReader();let scratch,chunk=null,offset=0,start=0,end=0,total=0,done=false,sky=null,complete=false;
    const scratchSize=32768*8+4,headerLimit=65536;
    const check=()=>{signal?.throwIfAborted();work?.check();};
    async function fill(n){
        if(end-start>=n||done&&chunk===null)return;
        scratch.copyWithin(0,start,end);end-=start;start=0;
        while(end<n){
            check();
            if(chunk===null){
                const part=await reader.read();
                check();
                if(part.done){done=true;break;}
                chunk=part.value;
                offset=0;
                total+=chunk.byteLength;
                if(total>maxSourceBytes)throw Error('HDR source exceeds file limit');
                work?.adjustInputBytes(chunk.byteLength);
            }
            const count=Math.min(chunk.byteLength-offset,scratch.length-end);scratch.set(chunk.subarray(offset,offset+count),end);end+=count;offset+=count;
            if(offset===chunk.byteLength){work?.adjustInputBytes(-chunk.byteLength);chunk=null;}
        }
    }
    try{
        work?.adjustInputBytes(scratchSize);scratch=new Uint8Array(scratchSize);await fill(headerLimit);
        const {width,height,pos}=hdrHeader(scratch.subarray(0,Math.min(end,headerLimit)));start=pos;
        if(width>32768||height>32768||width*height>134217728)throw Error('HDR dimensions exceed streaming decoder limit');
        // Preserve RGBE source texels exactly; four bytes per pixel, no decoded image in heap.
        // GPU budget is shared with all tracked renderer resources, not an extra pool.
        const gpu=renderer?.device,resources=renderer?.resources,policy=renderer?.resourcePolicy;
        let background=null,band=null,bandRows=0,encoder=null,compressed=null;
        if(gpu&&resources){
            const bc=supportsBC6H(gpu,width,height),bytes=bc?bc6hBytes(width,height):width*height*4,limit=gpu.limits.maxTextureDimension2D;
            const reason=!includeSky?'not-required':width>limit||height>limit?'device-limit':resources.bytes+bytes+(policy?.pendingLODBytes??0)>(policy?.plan.trackedTarget??Infinity)?'tracked-budget':null;
            background={width,height,bytes:reason?0:bytes,status:reason??'native'};
            if(!reason){
                bandRows=Math.min(height,bc?Math.max(4,Math.floor(262144/(width*16))*4):Math.max(1,Math.floor(262144/(width*4))));
                if(bc){encoder=createBC6HEncoder(half);work?.reserveDecoded(encoder.scratchBytes+bc6hBytes(width,4));compressed=new Uint8Array(bc6hBytes(width,4));background.format='bc6h-rgb-ufloat';}
                work?.reserveDecoded(width*4*bandRows);
                band=new Uint8Array(width*4*bandRows);
                await checkedGPU(gpu,'HDR background GPU',()=>{
                    sky=resources.texture('environment HDR background',{size:[width,height,1],format:bc?'bc6h-rgb-ufloat':'rgba8uint',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST},bytes);
                });
                check();
            }
        }
        const w=Math.min(width,512),h=Math.min(height,256),bins=w*h;
        work?.reserveDecoded(width*4+(includeIBL?bins*(3*8+3*4+4)+(profileSize??size)**2*64:0));
        let sums=includeIBL?new Float64Array(bins*3):null,counts=includeIBL?new Uint32Array(bins):null,row=new Uint8Array(width*4);
        let sum=0,peak=0,best=0,br=0,bg=0,bb=0;
        for(let y=0;y<height;y++){
            await fill(width*8+4);check();
            const process=()=>{
                start=hdrRow(scratch.subarray(0,end),start,width,row);
                if(band)band.set(row,(y%bandRows)*width*4);
                if(!includeIBL)return;
                const base=Math.floor(y*h/height)*w;
                for(let x=0;x<width;x++){
                    const i=x*4,k=row[i+3]?2**(row[i+3]-136):0,r=Math.fround(row[i]*k),g=Math.fround(row[i+1]*k),b=Math.fround(row[i+2]*k),bin=base+Math.floor(x*w/width),j=bin*3;
                    sums[j]+=r;sums[j+1]+=g;sums[j+2]+=b;counts[bin]++;
                    const l=.2126*r+.7152*g+.0722*b;sum+=l;if(l>peak){peak=l;best=y*width+x;br=r;bg=g;bb=b;}
                }
            };
            if(work){work.run('HDR scanline',process);const pending=work.checkpoint();if(pending)await pending;}else process();
            if(band&&((y+1)%bandRows===0||y+1===height)){
                const count=y%bandRows+1;
                if(encoder){
                    for(let by=0;by<count/4;by++){
                        // Limit non-preemptible work even for a very wide HDR on a slow CPU.
                        for(let first=0;first<width/4;first+=128){
                            const blocks=Math.min(128,width/4-first),out=compressed.subarray(first*16,(first+blocks)*16);
                            const encode=()=>encoder.encode(band,width,count,out,true,by,1,first,blocks);
                            if(work){work.run('HDR BC6H blocks',encode);const pending=work.checkpoint();if(pending)await pending;}else encode();
                        }
                        await checkedGPU(gpu,'HDR background GPU',()=>gpu.queue.writeTexture({texture:sky,origin:[0,y-count+1+by*4,0]},compressed,{bytesPerRow:compressed.length},[width,4,1]));check();
                    }
                    // Bound the number of native upload copies in flight as well as JS scratch.
                    await gpu.queue.onSubmittedWorkDone?.();
                }else await checkedGPU(gpu,'HDR background GPU',()=>{
                    const upload=()=>gpu.queue.writeTexture({texture:sky,origin:[0,y-count+1,0]},band.subarray(0,count*width*4),{bytesPerRow:width*4},[width,count,1]);
                    if(work)work.run('HDR background upload',upload);else upload();
                });
                check();
            }
        }
        // Drain the source to enforce the total length limit even on trailing bytes.
        while(!done||chunk!==null){start=end;await fill(scratch.length);}
        // No scanline/upload scratch is needed by the angular bake.
        const uploadScratch=(band?.byteLength??0)+(compressed?.byteLength??0)+(encoder?.scratchBytes??0)+row.byteLength;
        scratch=chunk=band=compressed=encoder=row=null;work?.releaseInput();work?.releaseDecoded(uploadScratch);
        const result={kind:'environmentHDR',size};
        if(includeIBL){
            let pixels=new Float32Array(bins*3);for(let i=0;i<bins;i++)for(let c=0;c<3;c++)pixels[i*3+c]=sums[i*3+c]/counts[i];
            sums=counts=null;work?.releaseDecoded(bins*(3*8+4));
            let sample=equirectSampler(w,h,pixels);result.dominant=dominantHDRFeature(width,height,sum,peak,best,()=>[br,bg,bb]);
            await bakeEnvironmentIBL(result,sample,size,work,check,gpu,profileSize,()=>{sample=pixels=null;work?.releaseDecoded(bins*3*4);});
        }
        if(background){result.background=background;if(sky){result.sky=sky;result.skyView=sky.createView();}}
        complete=true;return result;
    }finally{try{if(!complete&&sky)releaseEnvironmentSky(renderer,{sky});await reader.cancel().catch(()=>{});}finally{reader.releaseLock();work?.releaseInput();work?.releaseDecoded();}}
}
// All static sources use the same angular GGX/SH bake and compressed profiles.
async function bakeEnvironmentIBL(result,sample,size,work,check,gpu,profileSize,releaseSample){
    const rows=cubeRows(sample,size,64,check,profileSize??size),cube=work?await work.iterate('HDR GGX prefilter row',rows):finishCubeRows(rows);check();
    result.sh=diffuseSH(sample);sample=null;releaseSample();
    if(gpu?.features?.has('texture-compression-bc')&&size>=4){
        const compressed=await compressIBLProfiles(cube,work,check,profileSize);result.compressedCubes=compressed.profiles;result.iblCPUBytes=compressed.bytes;
    }else result.cube=cube;
    if(profileSize!==undefined)result.iblProfileSize=profileSize;
}
// Inverse of cubeDirection, including WebGPU face orientation.
function cubeUV([x,y,z]){
    const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);
    if(ax>=ay&&ax>=az)return x>=0?[0,-z/ax,-y/ax]:[1,z/ax,-y/ax];
    if(ay>=az)return y>=0?[2,x/ay,z/ay]:[3,x/ay,-z/ay];
    return z>=0?[4,x/az,-y/az]:[5,-x/az,-y/az];
}
export function cubeSampler(size,faces){
    if(!Number.isInteger(size)||size<2||faces?.length!==6||!faces.every(p=>p instanceof Float32Array&&p.length===size*size*3))throw Error('Invalid linear cube faces');
    // At edges, fetch the adjacent face rather than clamping all taps to one face.
    const tap=(face,x,y)=>{
        if(x<0||y<0||x>=size||y>=size){
            const [f,u,v]=cubeUV(cubeDirection(face,2*(x+.5)/size-1,2*(y+.5)/size-1));
            face=f;
            x=Math.min(size-1,Math.max(0,Math.floor((u+1)*size/2)));
            y=Math.min(size-1,Math.max(0,Math.floor((v+1)*size/2)));
        }
        return [faces[face],(y*size+x)*3];
    };
    return direction=>{const [face,u,v]=cubeUV(direction),x=(u+1)*size/2-.5,y=(v+1)*size/2-.5,ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
        if(ix>=0&&iy>=0&&ix+1<size&&iy+1<size){const a=faces[face],i=(iy*size+ix)*3,j=i+size*3;return [0,1,2].map(k=>(a[i+k]*(1-fx)+a[i+3+k]*fx)*(1-fy)+(a[j+k]*(1-fx)+a[j+3+k]*fx)*fy);}
        const [a,ai]=tap(face,ix,iy),[b,bi]=tap(face,ix+1,iy),[c,ci]=tap(face,ix,iy+1),[d,di]=tap(face,ix+1,iy+1);
        return [0,1,2].map(k=>(a[ai+k]*(1-fx)+b[bi+k]*fx)*(1-fy)+(c[ci+k]*(1-fx)+d[di+k]*fx)*fy);
    };
}
const srgbLinear=Object.freeze(Array.from({length:256},(_,i)=>toLinear(i/255)));
const srgbHalf=Object.freeze(srgbLinear.map(half));
function environmentImageType(bytes){
    if(bytes[0]===35&&bytes[1]===63)return 'hdr';
    if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)return 'image/png';
    if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
    if(bytes.length>=12&&String.fromCharCode(...bytes.subarray(0,4))==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP')return 'image/webp';
    throw Error('Unsupported environment image (HDR, PNG, JPEG or WebP expected)');
}
// Read one face at a time; preserve the visible image at native resolution if
// admitted. Only bounded linear angular grids survive until the common bake.
// read(name,signal) returns an ordinary asset input. No editor or filesystem API.
export async function prepareEnvironmentImages(read,size=32,{projection='panorama',work=new CooperativeWork({}),signal,renderer,includeSky=true,includeIBL=true,profileSize=size}={}){
    if(!['panorama','cube'].includes(projection)||!cubeSizes.includes(size)||!cubeSizes.includes(profileSize)||profileSize>size)throw Error('Invalid environment source/profile');
    const cube=projection==='cube',names=cube?ENVIRONMENT_FACES:[null],gpu=renderer?.device,resources=renderer?.resources,policy=renderer?.resourcePolicy;
    const check=()=>{signal?.throwIfAborted();work.check();};
    const grids=[];let gridWidth,gridHeight,sky=null,background,expectedHDR,complete=false,sum=0,peak=0,best=0,bestFace=0,bestColor;
    const checkpoint=async()=>{const pending=work.checkpoint();if(pending)await pending;check();};
    try{
        for(let face=0;face<names.length;face++){
            check();
            let input=await read(names[face],signal);
            check();
            let bytes=await readAssetBytes(input,{maxBytes:Math.min(ASSET_LIMIT,policy?.streamingSourceBudget()??ASSET_LIMIT),label:'Environment',signal,work});
            input=null;
            if(!(bytes instanceof Uint8Array))bytes=new Uint8Array(bytes);
            let raster=null,header=null,nativeBytes=0;
            try{
                const mime=environmentImageType(bytes),hdr=mime==='hdr';
                if(hdr)header=hdrHeader(bytes);else{
                    const dimensions=rasterDimensions(bytes,mime),maxBytes=policy?.decodedImportBudget()??128*1048576;
                    const decodedBytes=dimensions.width*dimensions.height*4;
                    if(decodedBytes>maxBytes)throw Error('Environment decoded image budget exceeded');
                    work.reserveDecoded(decodedBytes);
                    nativeBytes=decodedBytes;
                    raster=await openRaster(bytes,mime,{maxBytes,colorSpaceConversion:'default'});
                    if(raster.width!==dimensions.width||raster.height!==dimensions.height)throw Error('Environment image orientation or dimensions changed during decode');
                }
                check();const {width,height}=header??raster;
                if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<2||height<2||width>32768||height>32768||width*height>134217728||cube&&width!==height||!cube&&!hdr&&width!==height*2)throw Error('Environment requires square cube faces or a 2:1 LDR panorama');
                if(face===0){
                    expectedHDR=hdr;gridWidth=Math.min(width,cube?256:512);gridHeight=Math.min(height,256);
                    const compressed=!!gpu&&supportsBC6H(gpu,width,height),format=compressed?'bc6h-rgb-ufloat':hdr?'rgba16float':'rgba8unorm-srgb',skyBytes=names.length*(compressed?bc6hBytes(width,height):width*height*(hdr?8:4));
                    const reason=!includeSky||!gpu||!resources?'not-required':width>gpu.limits.maxTextureDimension2D||height>gpu.limits.maxTextureDimension2D?'device-limit':resources.bytes+skyBytes+(policy?.pendingLODBytes??0)>(policy?.plan.trackedTarget??Infinity)?'tracked-budget':null;
                    background={width,height,projection,range:hdr?'HDR':'LDR',format,bytes:reason?0:skyBytes,status:reason??'native'};
                    if(!reason)await checkedGPU(gpu,'Environment background allocation',()=>{
                        sky=resources.texture('environment image background',{size:[width,height,names.length],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST},skyBytes);
                    });
                }else if(width!==background.width||height!==background.height||hdr!==expectedHDR)throw Error('Cube faces must have equal square dimensions and all be HDR or all LDR');
                check();
                const compressed=sky&&background.format==='bc6h-rgb-ufloat',halfUpload=sky&&(compressed||hdr),rowsPerBand=compressed?Math.min(height,Math.max(4,Math.floor(262144/(width*16))*4)):Math.max(1,Math.min(height,16,Math.floor(262144/(width*4))));
                const bins=gridWidth*gridHeight,gridBytes=includeIBL?bins*12:0,accBytes=includeIBL?bins*28:0,bandBytes=width*rowsPerBand*4,halfBytes=halfUpload?bandBytes*2:0;
                const encoder=compressed?createBC6HEncoder():null,blocks=compressed?new Uint8Array(bc6hBytes(width,rowsPerBand)):null;
                const scratchBytes=bandBytes+halfBytes+(blocks?.byteLength??0)+(encoder?.scratchBytes??0);
                // Canvas returns a scoped readback; HDR reads into the same sized band.
                work.reserveDecoded(scratchBytes+accBytes+gridBytes);
                let sums=includeIBL?new Float64Array(bins*3):null,counts=includeIBL?new Uint32Array(bins):null;
                const raw=hdr?new Uint8Array(bandBytes):null,fp=halfUpload?new Uint16Array(bandBytes):null;
                let pos=header?.pos;
                for(let y=0;y<height;y+=rowsPerBand){
                    const rows=Math.min(rowsPerBand,height-y);let data;
                    if(hdr){data=raw.subarray(0,width*rows*4);work.run('Environment RGBE rows',()=>{for(let row=0;row<rows;row++)pos=hdrRow(bytes,pos,width,data.subarray(row*width*4,(row+1)*width*4));});}
                    else data=await work.run('Environment raster read',()=>raster.read(y,rows));
                    check();for(let row=0;row<rows;row++){work.run('Environment linear row',()=>{const base=Math.floor((y+row)*gridHeight/height)*gridWidth;
                            for(let x=0;x<width;x++){
                                const i=(row*width+x)*4,k=hdr?(data[i+3]?2**(data[i+3]-136):0):0;
                                if(!hdr&&data[i+3]!==255)throw Error('Environment images must be opaque');
                                const r=hdr?Math.min(65504,data[i]*k):srgbLinear[data[i]],g=hdr?Math.min(65504,data[i+1]*k):srgbLinear[data[i+1]],b=hdr?Math.min(65504,data[i+2]*k):srgbLinear[data[i+2]];
                                if(fp){fp[i]=hdr?half(r):srgbHalf[data[i]];fp[i+1]=hdr?half(g):srgbHalf[data[i+1]];fp[i+2]=hdr?half(b):srgbHalf[data[i+2]];fp[i+3]=0x3c00;}
                                if(sums){const bin=base+Math.floor(x*gridWidth/width),j=bin*3;sums[j]+=r;sums[j+1]+=g;sums[j+2]+=b;counts[bin]++;
                                    if(hdr){const l=.2126*r+.7152*g+.0722*b;sum+=l;if(l>peak){peak=l;best=(y+row)*width+x;bestFace=face;bestColor=[r,g,b];}}}
                            }
                    });await checkpoint();}
                    if(sky){
                        let upload=fp?fp.subarray(0,width*rows*4):data,bytesPerRow=width*(fp?8:4);
                        if(encoder){
                            const stride=width*4;
                            for(let by=0;by<rows/4;by++)for(let first=0;first<width/4;first+=128){
                                const count=Math.min(128,width/4-first),offset=by*stride+first*16;
                                work.run('Environment BC6H blocks',()=>encoder.encode(fp,width,rows,blocks.subarray(offset,offset+count*16),false,by,1,first,count));
                                await checkpoint();
                            }
                            upload=blocks.subarray(0,stride*rows/4);
                            bytesPerRow=stride;
                        }
                        await checkedGPU(gpu,'Environment background upload',()=>gpu.queue.writeTexture({texture:sky,origin:[0,y,face]},upload,{bytesPerRow},[width,rows,1]));
                        await gpu.queue.onSubmittedWorkDone?.();check();
                    }
                }
                if(sums){const pixels=new Float32Array(bins*3);for(let i=0;i<bins;i++)for(let c=0;c<3;c++)pixels[i*3+c]=sums[i*3+c]/counts[i];grids.push(pixels);}
                sums=counts=null;work.releaseDecoded(scratchBytes+accBytes);
            }finally{raster?.close();if(nativeBytes)work.releaseDecoded(nativeBytes);bytes=null;work.releaseInput();}
        }
        const result={kind:'environmentHDR',size,background};
        if(includeIBL){
            let sample=cube?cubeSampler(gridWidth,grids):equirectSampler(gridWidth,gridHeight,grids[0]);
            result.dominant=null;
            if(expectedHDR&&peak>=Math.max(2,8*sum/(background.width*background.height*names.length))){
                if(cube){
                    const direction=cubeDirection(bestFace,2*(best%background.width+.5)/background.width-1,2*(Math.floor(best/background.width)+.5)/background.height-1),max=Math.max(...bestColor,1e-6);
                    result.dominant={direction,color:bestColor.map(v=>v/max),strength:Math.min(4,Math.log2(1+peak)*.2)};
                }
                else result.dominant=dominantHDRFeature(background.width,background.height,sum,peak,best,()=>bestColor);
            }
            work.reserveDecoded(profileSize**2*64);
            await bakeEnvironmentIBL(result,sample,size,work,check,gpu,profileSize,()=>{sample=null;grids.length=0;work.releaseDecoded(gridWidth*gridHeight*12*names.length);});
        }
        if(sky){result.sky=sky;result.skyView=await checkedGPU(gpu,'Environment background view',()=>sky.createView(cube?{dimension:'cube-array'}:undefined));}
        check();complete=true;return result;
    }finally{if(!complete&&sky)releaseEnvironmentSky(renderer,{sky});work.releaseInput();work.releaseDecoded();}
}
export function releaseEnvironmentSky(renderer,prepared){
    prepared.skyRequest?.abort();prepared.skyRequest=null;
    const texture=prepared.sky;if(!texture)return;
    prepared.sky=null;prepared.skyView=null;
    renderer.resources.releaseAfterQueue(texture,error=>console.error(error));
}
// A reopenable asset keeps only its identity and small lighting metadata after upload.
export function releaseEnvironmentIBL(prepared){
    if(!prepared?.reopenIBL)return;
    delete prepared.cube;delete prepared.compressedCubes;delete prepared.iblCPUBytes;delete prepared.iblProfileSize;
}
function sameEnvironmentSource(a,b){
    const x=a.background,y=b.background;
    return x?.width===y?.width&&x?.height===y?.height&&x?.projection===y?.projection&&x?.range===y?.range&&
        (a.sourceAssets===undefined?b.sourceAssets===undefined:a.sourceAssets.length===b.sourceAssets?.length&&a.sourceAssets.every((id,i)=>id===b.sourceAssets[i]));
}
export class EnvironmentManager {
    constructor(renderer){
        this.wind=new WindField(renderer.world);
        this.weather=new WeatherController(()=>renderer.lastGameTime??0);
        this.r=renderer;
        this.device=renderer.device;
        this.resources=renderer.resources;
        this.enabled=false;
        this.intensity=1;
        this.background=true;
        this.backgroundOnly=false;
        this.backgroundIntensity=null;
        this.ambient={color:lightingFields.color.value.slice(),intensity:lightingFields.intensity.value};
        this.proceduralSource=proceduralSky;
        this.preparedHDR=null;
        this.probes=[];
        this.probeLayers=[];
        this.data=new Float32Array(ENV_WORDS);
        this.uniform=this.resources.buffer('environment SH',this.data.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
        this.sampler=this.device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'});
        this.source=proceduralSky;
        this.skyFallback=this.resources.texture('environment HDR fallback',{size:[1,1,1],format:'rgba8uint',usage:GPUTextureUsage.TEXTURE_BINDING},4).createView();
        this.skySampler=this.device.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat'});
        this.skyFloatFallback=this.resources.texture('environment compressed HDR fallback',{size:[1,1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING},8).createView();
        this.size=32;
        this.revision=0;
        this.allocate(()=>[0,0,0],1);
        this.dirty=true;
    }
    setHDR(width,height,pixels,{size=32}={}){
        const sample=equirectSampler(width,height,pixels),dominant=dominantHDRSource(width,height,pixels);
        sample.hdrSourceBytes=pixels.buffer.byteLength;
        this.replaceEnvironmentSource(sample,dominant,size);
    }
    // One ownership transition for synchronous pixels, prepared URL/project HDR
    // and procedural reset. Pixels without a recoverable origin remain borrowed.
    replaceEnvironmentSource(source,dominant,size,prepared=null,preserveSky=false){
        if(!prepared||this.preparedHDR!==prepared){
            if(!preserveSky)this.backgroundRequest?.abort();
            if(!preserveSky){this.closeVideo(this.skyPrepared);this.discardReloadableSky();this.backgroundPrepared=undefined;this.releaseIndependentSky();}
            if(!preserveSky)this.closeVideo(this.preparedHDR);
            this.video=null;this.discardReloadableIBL();
            if(!preserveSky)this.releaseDirectHDR();this.iblAttempt=null;
        }
        this.preparedHDR=prepared;this.source=source;this.dominantSource=dominant;this.size=size;this.dirty=true;
    }
    // The prepared descriptor retains source identity, never decoded frames.
    async prepareVideo(source,options={}){
        const config=videoOptions(options),media=await openEnvironmentVideo(source,{...config,signal:options.signal});
        let producer;
        try{
            producer=new VideoIBL(this,media,config);
            // Compile only when a video is requested, not on static startup.
            if(options.dynamic!==false)await producer.init();await this.r.prepareVideoSky();options.signal?.throwIfAborted();
            return {kind:'environmentHDR',videoSource:source,videoOptions:config,producer,size:config.size,background:{projection:'video',range:'SDR',width:media.video.videoWidth,height:media.video.videoHeight,status:'native',bytes:0}};
        }catch(error){if(producer)producer.close();else media.close();throw error;}
    }
    async loadVideo(source,options={}){
        const rate=options.frameRate??0;if(!Number.isInteger(rate)||rate<0||rate>60)throw Error('Invalid video frame rate');
        this.backgroundRequest?.abort();this.hdrRequest?.abort();const request=new AbortController();this.hdrRequest=request;
        const abort=()=>request.abort(options.signal.reason);options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)abort();
        let prepared;
        try{
            prepared=await this.prepareVideo(source,{...options,signal:request.signal});
            request.signal.throwIfAborted();
            if(this.r.disposed||this.hdrRequest!==request)throw Error('Video request superseded');
            this.hdrRequest=null;
            this.usePreparedHDR(prepared);
            this.setVideoFrameRate(rate);
        }
        catch(error){prepared?.producer?.close();throw error;}
        finally{options.signal?.removeEventListener('abort',abort);if(this.hdrRequest===request)this.hdrRequest=null;}
    }
    // An independent background can reuse the current static lighting without
    // owning or rebuilding its cube. The combined legacy API remains unchanged.
    async loadBackgroundVideo(source,options={}){
        if(this.preparedHDR?.videoSource!==undefined)throw Error('Select static lighting before an independent video background');
        const rate=options.frameRate??0;if(!Number.isInteger(rate)||rate<0||rate>60)throw Error('Invalid video frame rate');
        this.backgroundRequest?.abort();const request=new AbortController();this.backgroundRequest=request;
        const abort=()=>request.abort(options.signal.reason);options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)abort();
        let prepared;
        try{
            prepared=await this.prepareVideo(source,{...options,dynamic:false,signal:request.signal});request.signal.throwIfAborted();
            if(this.r.disposed||this.backgroundRequest!==request)throw Error('Background request superseded');
            this.setSources(prepared,this.preparedHDR);this.background=true;this.backgroundOnly=true;
            this.setVideoFrameRate(rate);
        }catch(error){prepared?.producer?.close();throw error;}
        finally{options.signal?.removeEventListener('abort',abort);if(this.backgroundRequest===request)this.backgroundRequest=null;}
    }
    closeVideo(p){
        if(p?.videoSource===undefined)return;
        p.videoRequest?.abort();p.videoRequest=null;
        p.producer?.close();p.producer=null;
    }
    releaseVideo(){this.closeVideo(this.preparedHDR);this.video=null;}
    reopenVideo(prepared){
        if(prepared.videoRequest||prepared.videoError)return;
        const request=prepared.videoRequest=new AbortController();
        void this.prepareVideo(prepared.videoSource,{...prepared.videoOptions,dynamic:false,signal:request.signal}).then(next=>{
            if(request.signal.aborted||this.preparedHDR!==prepared&&this.skyPrepared!==prepared||this.r.disposed){next.producer.close();return;}
            Object.assign(next.producer.options,prepared.videoOptions);next.producer.media.video.loop=prepared.videoOptions.loop;prepared.producer=next.producer;
        }).catch(error=>{
            if(!request.signal.aborted){
                prepared.videoError=String(error.message??error);
                console.error('Video environment reload failed',error);
            }
        }).finally(()=>{
            if(prepared.videoRequest===request)prepared.videoRequest=null;
        });
    }
    get skyPrepared(){return this.backgroundPrepared===undefined?this.preparedHDR:this.backgroundPrepared;}
    get skyVideo(){return this.skyPrepared?.producer??null;}
    setVideoFrameRate(rate){if(!Number.isInteger(rate)||rate<0||rate>60)throw Error('Invalid video frame rate');this.videoFrameRate=rate;}
    setSources(background,lighting){
        const oldSky=this.skyPrepared,oldLighting=this.preparedHDR;
        if(background!==oldSky){this.discardReloadableSky();this.releaseIndependentSky();if(oldSky!==lighting){this.closeVideo(oldSky);if(oldSky!==oldLighting)releaseEnvironmentIBL(oldSky);}}
        // Assign the explicit sky before replacing lighting, preserving a video
        // shared by the old lighting source and the new background.
        this.backgroundPrepared=background===lighting?undefined:background;
        if(lighting!==oldLighting){
            if(oldLighting!==background)this.closeVideo(oldLighting);else oldLighting?.producer?.releaseScratch();
            if(this.directHDR&&this.directHDR!==background&&this.directHDR!==lighting)this.releaseDirectHDR();
            this.replaceEnvironmentSource(lighting??this.proceduralSource,lighting?.dominant,lighting?.iblProfileSize??lighting?.size??32,lighting,true);
            if(lighting?.videoSource!==undefined){this.video=lighting.producer;this.data.fill(0,0,36);this.allocate(()=>[0,0,0],1);}
        }
    }
    releaseIndependentSky(){
        this.independentSkyRequest?.abort();this.independentSkyAttempt=null;
        if(this.independentSky){this.resources.releaseAfterQueue(this.independentSky.texture,console.error);this.independentSky=null;}
    }
    // A separate static background cannot fall back to the lighting cube:
    // that cube represents a different source. Reuse the static bake/upload
    // on the existing budget path, only on admission/visibility transitions.
    updateIndependentSky(prepared){
        if(this.independentSky||this.independentSkyTask||this.independentSkyAttempt?.prepared===prepared)return;
        const status=prepared.background?.status;
        if(!['tracked-budget','device-limit'].includes(status)&&!(status===undefined&&prepared.cube))return;
        const request=this.independentSkyRequest=new AbortController(),attempt=this.independentSkyAttempt={prepared,status:'loading'},next={};
        const size=prepared.iblProfileSize??Math.min(prepared.size,32);
        const current=()=>!request.signal.aborted&&!this.r.disposed&&this.skyVisible&&this.backgroundPrepared===prepared&&this.preparedHDR!==prepared;
        const task=Promise.resolve().then(async()=>{
            await this.resources.waitForRetirements();if(!current())return;
            const source=prepared.cube||prepared.compressedCubes?.[size]?prepared:await prepared.reopenIBL(size,request.signal);
            if(!current())return;
            if(source!==prepared&&!sameEnvironmentSource(prepared,source))throw Error('Independent background source changed');
            await checkedGPU(this.device,'Independent background fallback',()=>this.stageCube(next,source,size,source,false));
            if(!current())return;
            const policy=this.r.resourcePolicy;if(policy&&this.resources.bytes+(policy.pendingLODBytes??0)>policy.plan.trackedTarget)throw Error('Independent background exceeds tracked GPU budget');
            this.independentSky=next;attempt.status='reduced';
        }).catch(error=>{if(current()){attempt.status='failed';attempt.error=String(error.message??error);console.error('Independent background fallback failed',error);}}).finally(()=>{
            if(next.texture&&this.independentSky!==next)this.resources.releaseAfterQueue(next.texture,console.error);
            if(this.preparedHDR!==prepared)releaseEnvironmentIBL(prepared);
            if(this.independentSkyRequest===request)this.independentSkyRequest=null;
            if(this.independentSkyTask===task)this.independentSkyTask=null;
        });this.independentSkyTask=task;
    }
    prepareVideos(encoder,time){
        const sky=this.skyVideo,lighting=this.video;
        if(lighting)lighting.prepare(encoder,time,{lighting:this.enabled,sky:sky===lighting&&this.skyVisible,frameRate:this.videoFrameRate??0});
        if(sky&&sky!==lighting)sky.prepare(encoder,time,{lighting:false,sky:this.skyVisible,frameRate:this.videoFrameRate??0});
    }
    finishVideos(){if(this.video)this.video.external=null;if(this.skyVideo)this.skyVideo.external=null;}
    pauseVideos(){this.video?.pause();if(this.skyVideo!==this.video)this.skyVideo?.pause();}
    async loadHDR(url,{size=32,signal,target='combined'}={}){
        const read=async(signal,includeIBL,includeSky=true,profileSize=size)=>{
            const response=await fetch(url,{signal,cache:'no-store'});if(!response.ok||!response.body){await response.body?.cancel();throw Error(`HDR HTTP ${response.status}`);}
            return prepareEnvironmentHDRStream(response.body,size,{maxSourceBytes:ASSET_LIMIT,work:new CooperativeWork({renderer:this.r}),signal,renderer:this.r,includeIBL,includeSky,profileSize});
        };
        return this.#loadEnvironmentSource(read,signal,target);
    }
    // URL/Blob panorama or six named URL/Blob faces. Reopening is lazy and
    // follows the existing source/profile/visibility lifecycle.
    async loadEnvironment(source,{size=32,signal,target='combined'}={}){
        if((typeof source==='string'||source instanceof URL)&&/\.(mp4|webm)(?:[?#]|$)/i.test(String(source))||source instanceof Blob&&/^video\/(mp4|webm)$/i.test(source.type)){
            if(target!=='combined')throw Error('Use loadBackgroundVideo for an independent video');
            return this.loadVideo(source,{size,signal});
        }
        const valid=value=>typeof value==='string'||value instanceof URL||value instanceof Blob;
        const faces=valid(source)?null:validateEnvironmentFaces(source,valid);
        if(!faces&&((typeof source==='string'||source instanceof URL)&&/\.hdr(?:[?#]|$)/i.test(String(source))))return this.loadHDR(source,{size,signal,target});
        const read=(signal,includeIBL,includeSky=true,profileSize=size)=>prepareEnvironmentImages(name=>faces?faces[name]:source,size,{projection:faces?'cube':'panorama',work:new CooperativeWork({renderer:this.r}),signal,renderer:this.r,includeIBL,includeSky,profileSize});
        return this.#loadEnvironmentSource(read,signal,target);
    }
    async #loadEnvironmentSource(read,signal,target){
        if(!['combined','lighting'].includes(target))throw Error('Invalid environment target');
        if(target==='combined')this.backgroundRequest?.abort();
        this.hdrRequest?.abort();const request=new AbortController();this.hdrRequest=request;
        const abort=()=>request.abort(signal.reason);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
        try{request.signal.throwIfAborted();const prepared=await read(request.signal,true,target==='combined'&&this.background);prepared.reopenSky=signal=>read(signal,false);prepared.reopenIBL=(profile,signal)=>read(signal,true,false,profile);prepared.reopenCombined=(profile,signal)=>read(signal,true,true,profile);
        if(this.hdrRequest!==request||this.r.disposed||request.signal.aborted){releaseEnvironmentSky(this.r,prepared);request.signal.throwIfAborted();throw Error('HDR request superseded');}
        this.hdrRequest=null;if(target==='lighting')this.setSources(this.skyPrepared,prepared);else this.usePreparedHDR(prepared);this.directHDR=prepared;
        }finally{signal?.removeEventListener('abort',abort);if(this.hdrRequest===request)this.hdrRequest=null;}
    }
    releaseDirectHDR(){this.hdrRequest?.abort();this.hdrRequest=null;if(this.directHDR){releaseEnvironmentSky(this.r,this.directHDR);this.directHDR=null;}}
    configureLightingQuality(preset,manual=IBL_SIZES[1]){this.qualityPreset=preset;this.manualSize=manual;this.refreshLightingQuality();}
    refreshLightingQuality(){if(!this.qualityPreset)return;const requested=iblSize(this.qualityPreset,this.r.resourcePolicy,this.manualSize);const size=Math.min(requested,this.preparedHDR?.size??(this.source===this.proceduralSource?32:requested));if(this.size!==size)this.size=size;
        const p=this.preparedHDR;
        if(p?.videoSource!==undefined&&p.authoredVideoHz!==undefined){
            const preset=resolveQualityPreset(this.qualityPreset,this.r.resourcePolicy),hz=p.authoredVideoHz||({performance:2,balanced:10,realistic:30,manual:10}[preset]??2);
            p.videoOptions.updateHz=hz;
            if(this.video)this.video.options.updateHz=hz;
        }
    }
    get skyVisible(){return this.background&&(this.enabled||this.backgroundOnly);}
    get hdrSourceCPUBytes(){return this.source?.hdrSourceBytes??0;}
    get iblCPUBytes(){return this.preparedHDR?.iblCPUBytes??this.preparedHDR?.cube?.reduce((n,l)=>n+l.faces.reduce((sum,f)=>sum+f.byteLength,0),0)??0;}
    get skyView(){const p=this.skyPrepared;return p?.background?.projection==='cube'||p?.background?.format&&p.background.format!=='rgba8uint'?this.skyFallback:p?.skyView??this.skyFallback;}
    get skyFloatView(){
        const p=this.skyPrepared;
        return p?.background?.projection!=='cube'&&['bc6h-rgb-ufloat','rgba8unorm-srgb','rgba16float'].includes(p?.background?.format)?p.skyView??this.skyFloatFallback:this.skyFloatFallback;
    }
    get skyCubeView(){return this.skyPrepared?.background?.projection==='cube'&&this.skyPrepared.skyView||this.independentSky?.view||this.view;}
    get skyDrawable(){return this.skyVisible&&(this.backgroundPrepared===undefined||!!this.skyPrepared?.skyView||!!this.independentSky);}
    get backgroundReport(){
        const p=this.skyPrepared,b=p?.background;if(!b||this.backgroundPrepared===undefined||p.videoSource!==undefined||!this.skyVisible||p.skyView)return b??null;
        if(this.independentSky)return {...b,status:'reduced',bytes:this.independentSky.bytes,reason:b.status};
        const attempt=this.independentSkyAttempt;
        return attempt?.status==='loading'?{...b,status:'loading'}:['loading','not-required'].includes(b.status)?b:{...b,status:'independent-sky-unavailable',reason:b.status,error:attempt?.error};
    }

    usePreparedHDR(prepared){
        if(this.backgroundPrepared!==undefined){this.closeVideo(this.skyPrepared);this.discardReloadableSky();this.releaseIndependentSky();this.backgroundPrepared=undefined;}
        this.replaceEnvironmentSource(prepared,prepared.dominant,prepared.iblProfileSize??prepared.size,prepared);
        if(prepared.videoSource!==undefined){this.video=prepared.producer;prepared.videoError=null;this.data.fill(0,0,36);this.allocate(()=>[0,0,0],1);}

    }
    configureAtmosphere(input){
        const settings=readAtmosphere(input),previous=this.atmosphereSettings;
        if(previous&&Object.keys(settings).every(key=>settings[key]===previous[key]))return;
        this.atmosphereSettings=settings;
        const linked=settings.enabled&&settings.sunSource==='directional';
        const sourceChanged=previous?.sunSource!==settings.sunSource;
        if(!linked||sourceChanged){
            this.atmosphereSun=null;
            this.atmosphereUpdateTime=-Infinity;
        }
        const visual=atmosphereVisual(settings);
        const oldVisual=previous&&atmosphereVisual(previous);
        // Only optical changes invalidate the sky. Haze and hidden manual
        // values must not regenerate the cubemap or reset the linked sun.
        const skyChanged=previous?.enabled!==settings.enabled||settings.enabled&&(
            sourceChanged||(!this.atmosphereSun&&(settings.sunElevation!==previous.sunElevation||settings.sunAzimuth!==previous.sunAzimuth))||
            ['rayleigh','mie','turbidity','groundAlbedo','anisotropy'].some(key=>visual[key]!==oldVisual[key])
        );
        this.publishAtmosphere(settings,skyChanged);
        if(!skyChanged&&settings.enabled&&atmosphereProcessing(previous,this.r.resourcePolicy).samples!==atmosphereProcessing(settings,this.r.resourcePolicy).samples){
            if(this.source===this.proceduralSource)this.dirty=true;
            if(this.backgroundPrepared===null)this.releaseIndependentSky();
        }
    }
    publishAtmosphere(settings,rebuildSky=true){
        const oldSource=this.proceduralSource,visual=atmosphereVisual(settings),sun=this.atmosphereSun;
        const sunAzimuth=sun?Math.atan2(-sun.direction[0],-sun.direction[2])*180/PI:settings.sunAzimuth;
        if(rebuildSky){
            const sunElevation=sun?Math.asin(Math.max(-1,Math.min(1,-sun.direction[1])))*180/PI:settings.sunElevation;
            const sunRadiance=sun?sun.color.map(v=>Math.max(0,v*sun.intensity)):[1,1,1];
            this.proceduralSource=settings.enabled?daylightSky({...settings,...visual,sunElevation,sunAzimuth,sunRadiance}):proceduralSky;
        }
        // Reuse geometry fog for ambient aerial perspective. Sample away
        // from the forward solar lobe; no second extinction pass is needed.
        const azimuth=sunAzimuth*PI/180;
        this.atmosphereMedium=settings.enabled&&settings.hazeEnabled&&visual.hazeDensity>0?{
            enabled:true,mode:'atmosphere',density:visual.hazeDensity,anisotropy:visual.anisotropy,
            color:this.proceduralSource([Math.cos(azimuth),0,-Math.sin(azimuth)]),intensity:1,start:0,end:1
        }:null;
        if(oldSource===this.proceduralSource)return;
        if(this.source===oldSource){this.source=this.proceduralSource;this.dirty=true;}
        if(this.backgroundPrepared===null)this.releaseIndependentSky();
    }
    // Presentation cadence only: no second simulation clock or bake queue.
    syncAtmosphereSun(direction,color,intensity,now){
        const settings=this.atmosphereSettings;
        if(!settings?.enabled||settings.sunSource!=='directional')return;
        const previous=this.atmosphereSun;
        if(!direction||!(Math.hypot(...direction)>.5)){
            if(previous){
                this.atmosphereSun=null;
                this.atmosphereUpdateTime=-Infinity;
                this.publishAtmosphere(settings);
            }
            return;
        }
        if(previous&&direction.every((v,i)=>Math.abs(v-previous.direction[i])<.001)&&color.every((v,i)=>Math.abs(v-previous.color[i])<.001)&&Math.abs(intensity-previous.intensity)<.001)return;
        const {hz}=atmosphereProcessing(settings,this.r.resourcePolicy);
        if(now-this.atmosphereUpdateTime<1000/hz)return;
        this.atmosphereSun={direction:Array.from(direction),color:Array.from(color),intensity};
        this.atmosphereUpdateTime=now;
        this.publishAtmosphere(settings);
    }
    useProcedural(){this.backgroundRequest?.abort();this.replaceEnvironmentSource(this.proceduralSource,null,this.size);}
    // Only recoverable panoramas may be evicted; callers supplying one-shot data
    // retain their existing ownership. The IBL is independent of sky residency.
    discardReloadableSky(){
        const prepared=this.skyPrepared;if(!prepared?.reopenSky)return;
        releaseEnvironmentSky(this.r,prepared);
        prepared.background={...prepared.background,bytes:0,status:'not-required'};
    }
    updateHDRSky(){
        const prepared=this.skyPrepared;if(!prepared?.reopenSky||!prepared.background)return;
        if(!this.skyVisible){if(prepared.background.status!=='not-required')this.discardReloadableSky();return;}
        if(prepared.background.status!=='not-required'||prepared.skyTask)return;
        // Both consumers need the same source now: let the IBL job decode it once.
        if(prepared===this.preparedHDR&&prepared.reopenCombined&&this.enabled&&(this.dirty||this.residentSize!==this.size)&&prepared.iblProfileSize!==this.size&&!this.iblTask&&!(this.iblAttempt?.prepared===prepared&&this.iblAttempt.size===this.size)){
            this.updateHDRIBL(prepared,this.size,true);return;
        }
        const request=new AbortController();prepared.skyRequest=request;
        prepared.background={...prepared.background,status:'loading'};
        // One attempt per visibility transition. Failure is observable, not retried per frame.
        const task=Promise.resolve().then(async()=>{await this.resources.waitForRetirements();request.signal.throwIfAborted();return prepared.reopenSky(request.signal);}).then(next=>{
            if(request.signal.aborted||this.r.disposed||this.skyPrepared!==prepared||!this.skyVisible){
                releaseEnvironmentSky(this.r,next);
                if(prepared.skyRequest===request)prepared.background={...prepared.background,bytes:0,status:'not-required'};
                return;
            }
            if(!sameEnvironmentSource(prepared,next)){releaseEnvironmentSky(this.r,next);throw Error('HDR dimensions changed; reload the environment asset');}
            prepared.background=next.background;prepared.sky=next.sky;prepared.skyView=next.skyView;
        }).catch(error=>{
            if(!request.signal.aborted){prepared.background={...prepared.background,bytes:0,status:'reload-failed',error:String(error.message??error)};console.error('HDR background reload failed',error);}
        }).finally(()=>{if(prepared.skyRequest===request)prepared.skyRequest=null;if(prepared.skyTask===task)prepared.skyTask=null;});
        prepared.skyTask=task;
    }
    discardReloadableIBL(){
        this.iblRequest?.abort();releaseEnvironmentIBL(this.preparedHDR);
    }
    // Reopen once per requested source/profile/activation. No idle-frame IO,
    // and no simultaneous bakes when a request is superseded.
    updateHDRIBL(prepared,size,includeSky=false){
        const attempt=this.iblAttempt;
        if(attempt?.prepared===prepared&&attempt.size===size)return;
        if(this.iblTask){this.iblRequest?.abort();return;}
        releaseEnvironmentIBL(prepared);
        const request=new AbortController();this.iblRequest=request;
        const nextAttempt={prepared,size,status:'loading'};this.iblAttempt=nextAttempt;
        if(includeSky){prepared.skyRequest=request;prepared.background={...prepared.background,status:'loading'};}
        const task=Promise.resolve().then(async()=>{
            let next;
            try{
                await this.resources.waitForRetirements();request.signal.throwIfAborted();
                next=await (includeSky?prepared.reopenCombined:prepared.reopenIBL)(size,request.signal);
                request.signal.throwIfAborted();
                if(this.r.disposed||this.preparedHDR!==prepared||this.size!==size||includeSky&&!this.skyVisible)return;
                if(next.iblProfileSize!==size||!sameEnvironmentSource(prepared,next)||!next.sh?.every((value,i)=>value===prepared.sh[i]))throw Error('HDR source changed; reload the environment asset');
                prepared.cube=next.cube;prepared.compressedCubes=next.compressedCubes;prepared.iblCPUBytes=next.iblCPUBytes;prepared.iblProfileSize=size;
                if(includeSky){prepared.background=next.background;prepared.sky=next.sky;prepared.skyView=next.skyView;next=null;}
                nextAttempt.status='ready';
            }finally{if(includeSky&&next)releaseEnvironmentSky(this.r,next);}
        }).catch(error=>{
            if(!request.signal.aborted){
                nextAttempt.status='reload-failed';
                nextAttempt.error=String(error.message??error);
                if(includeSky&&prepared.skyRequest===request)prepared.background={...prepared.background,bytes:0,status:'reload-failed',error:nextAttempt.error};
                console.error('HDR IBL reload failed',error);
            }
        }).finally(()=>{
            if(includeSky){
                if(prepared.skyRequest===request){prepared.skyRequest=null;if(prepared.background.status==='loading')prepared.background={...prepared.background,bytes:0,status:'not-required'};}
                if(prepared.skyTask===task)prepared.skyTask=null;
            }
            if(this.iblRequest===request)this.iblRequest=null;
            if(this.iblTask===task)this.iblTask=null;
            if(this.iblAttempt===nextAttempt&&(request.signal.aborted||nextAttempt.status==='loading'))this.iblAttempt=null;
        });
        this.iblTask=task;if(includeSky)prepared.skyTask=task;
    }
    get iblResidency(){
        const prepared=this.preparedHDR;if(!prepared?.reopenIBL)return null;
        const attempt=this.iblAttempt;
        return {requestedSize:this.size,residentSize:this.residentSize,status:attempt?.prepared===prepared?attempt.status:this.residentReloadable&&this.residentSize===this.size&&!this.dirty?'resident':prepared.iblProfileSize!==undefined?'ready':'not-required',...(attempt?.prepared===prepared&&attempt.error?{error:attempt.error}:{})};
    }
    setProbes(probes,{baked=false}={}){
        const next=prepareLocalProbes(probes);
        if(baked&&next.some(p=>p.reflection))throw Error('Baked probe guard currently supports SH only');
        if(baked&&next.length&&this.preparedHDR?.videoSource!==undefined)throw Error('Baked probes cannot capture a dynamic video environment');
        if(baked&&next.length&&!this.enabled)throw Error('Enable environment before installing baked probes');
        const lighting=baked&&next.length?captureBakeLighting(this.r):null;
        if(this.probes.some(p=>p.reflection)||next.some(p=>p.reflection))this.dirty=true;this.probeLayers=new Array(next.length).fill(0);
        this.probes=next;this.bakedProbeLighting=lighting;this.bakedProbesValid=lighting?this.enabled&&this.r.bakingLights!=='off':undefined;this.probeOrigin=null;
    }
    stageCube(next,sample,size,prepared,includeProbes=true){
        const samples=sample===this.proceduralSource&&this.atmosphereSettings?.enabled?atmosphereProcessing(this.atmosphereSettings,this.r.resourcePolicy).samples:64;
        const precompressed=prepared?.compressedCubes?.[size],baked=precompressed??(prepared?selectIBLCube(prepared.cube,size):bakeCube(sample,size,samples)),compressed=!!prepared&&supportsBC6H(this.device,size,size),cubeBytes=baked.reduce((n,l)=>n+6*(compressed?bc6hBytes(l.size,l.size):l.size*l.size*8),0),cubes=[baked],layers=[];
        const limit=this.device.limits?.maxTextureArrayLayers??256,target=this.r.resourcePolicy?.plan.trackedTarget??Infinity,constrained=!!prepared?.reopenIBL||!includeProbes,pending=constrained?(this.r.resourcePolicy?.pendingLODBytes??0):0;
        const probes=includeProbes&&this.enabled?this.probes:[];
        for(const p of probes){
            if(p.reflection?.[0].size===size&&(cubes.length+1)*6<=limit&&this.resources.bytes+pending+(cubes.length+1)*cubeBytes<=target){layers.push(cubes.length);cubes.push(p.reflection);}else layers.push(0);
        }
        const bytes=cubeBytes*cubes.length;
        if(constrained&&this.resources.bytes+pending+bytes>target)throw Error('Environment cube exceeds tracked GPU budget');
        const tex=next.texture=this.resources.texture('environment cube',{size:[size,size,6*cubes.length],mipLevelCount:baked.length,format:compressed?'bc6h-rgb-ufloat':'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST},bytes);
        const encodeNeeded=compressed&&(!precompressed||cubes.length>1),encoder=encodeNeeded?createBC6HEncoder():null,blocks=encodeNeeded?new Uint8Array(bc6hBytes(size,size)):null;
        for(let layer=0;layer<cubes.length;layer++)for(let mip=0;mip<baked.length;mip++){const l=cubes[layer][mip];for(let face=0;face<6;face++){
            const dst={texture:tex,mipLevel:mip,origin:[0,0,layer*6+face]};
            if(compressed){
                const data=layer===0&&precompressed?l.faces[face]:blocks.subarray(0,encoder.encode(l.faces[face],l.size,l.size,blocks)),extent=Math.ceil(l.size/4)*4;
                this.device.queue.writeTexture(dst,data,{bytesPerRow:extent*4},[extent,extent,1]);
            }
            else this.device.queue.writeTexture(dst,l.faces[face],{bytesPerRow:l.size*8},[l.size,l.size,1]);}}
        Object.assign(next,{view:tex.createView({dimension:'cube-array'}),bytes,cubeFormat:compressed?'bc6h-rgb-ufloat':'rgba16float',levels:baked.length,residentSize:size,residentReloadable:!!prepared?.reopenIBL,probeLayers:layers});
    }
    publishCube(next){
        if(this.residentReloadable||next.residentReloadable)this.resources.releaseAfterQueue(this.texture,error=>console.error(error));else this.resources.release(this.texture);
        Object.assign(this,next);this.probeOrigin=null;this.revision++;
    }
    allocate(sample,size,prepared=null){
        const next={};
        try{this.stageCube(next,sample,size,prepared);this.publishCube(next);}
        catch(error){if(next.texture)this.resources.release(next.texture);throw error;}
    }
    // A recoverable cube is not visible to rendering until WebGPU validates
    // the synchronous allocation/upload. Keep the active cube on failure.
    uploadHDRIBL(prepared,size){
        if(this.iblTask)return;
        const request=new AbortController(),attempt={prepared,size,status:'uploading'},next={},source=this.source,probes=this.probes,enabled=this.enabled;
        this.iblRequest=request;this.iblAttempt=attempt;
        const current=()=>!request.signal.aborted&&!this.r.disposed&&this.preparedHDR===prepared&&this.size===size&&this.source===source&&this.probes===probes&&this.enabled===enabled&&(this.enabled||this.skyVisible&&this.skyPrepared===prepared&&!prepared.skyView);
        const task=Promise.resolve().then(async()=>{
            if(!current())return;
            await checkedGPU(this.device,'HDR IBL upload',()=>{
                try{this.stageCube(next,source,size,prepared);}
                finally{releaseEnvironmentIBL(prepared);}
            });
            if(!current())return;
            const policy=this.r.resourcePolicy;
            if(policy&&this.resources.bytes+policy.pendingLODBytes>policy.plan.trackedTarget)throw Error('HDR IBL budget changed during upload');
            this.publishCube(next);next.texture=null;
            this.data.set(prepared.sh);this.dirty=false;this.iblAttempt=null;
        }).catch(error=>{
            if(current()){attempt.status='upload-failed';attempt.error=String(error.message??error);console.error('HDR IBL upload failed',error);}
        }).finally(()=>{
            if(next.texture&&this.resources.live.has(next.texture))this.resources.releaseAfterQueue(next.texture,error=>console.error(error));
            if(this.iblRequest===request)this.iblRequest=null;
            if(this.iblTask===task)this.iblTask=null;
            if(this.iblAttempt===attempt&&(request.signal.aborted||attempt.status==='uploading'))this.iblAttempt=null;
        });
        this.iblTask=task;
    }
    prepare(){
        if(this.skyPrepared?.reopenSky)this.updateHDRSky();
        const sky=this.skyPrepared;
        if(this.backgroundPrepared===null&&this.skyVisible){
            if(!this.independentSky){
                const next={};
                try{
                    this.stageCube(next,this.proceduralSource,32,null,false);
                    this.independentSky=next;
                }catch(error){
                    if(next.texture)this.resources.releaseAfterQueue(next.texture,console.error);
                    throw error;
                }
            }
        }else if(this.backgroundPrepared!==undefined&&sky&&sky.videoSource===undefined&&this.skyVisible&&!sky.skyView)this.updateIndependentSky(sky);
        else if(this.independentSky||this.independentSkyAttempt)this.releaseIndependentSky();
        if(sky&&sky!==this.preparedHDR&&sky.skyView)releaseEnvironmentIBL(sky);
        if(sky?.videoSource!==undefined&&sky!==this.preparedHDR){
            if(!this.skyVisible)this.closeVideo(sky);else if(!sky.producer)this.reopenVideo(sky);
        }
        let lighting;
        // Baked SH uses the same live lighting signature as imported lightmaps,
        // excluding probe identity itself. Only transitions rewrite the existing uniform.
        if(this.bakedProbeLighting){
            const valid=this.enabled&&this.preparedHDR?.videoSource===undefined&&this.r.bakingLights!=='off'&&matchesBakeLighting(this.bakedProbeLighting,lighting=captureBakeLighting(this.r),true);
            if(valid!==this.bakedProbesValid){this.bakedProbesValid=valid;this.probeOrigin=null;}
        }
        const dynamic=this.preparedHDR?.videoSource!==undefined;
        if(dynamic){
            const p=this.preparedHDR;
            this.video=p.producer;
            if(!this.enabled&&!(this.skyVisible&&sky===p)){this.releaseVideo();}
            else if(!this.video)this.reopenVideo(p);
            if(this.video&&this.enabled){
                if(!this.video.ggx)this.video.ensureFilter();
                if(this.video.ggx&&this.video.size!==this.size&&this.video.failedSize!==this.size){
                    try{this.video.allocate(this.size);this.video.failedSize=null;}
                    catch(error){
                        this.video.failedSize=this.size;
                        this.video.status='error';
                        this.video.error=String(error.message??error);
                        console.error('Video IBL allocation failed',error);
                        if(!this.video.size)this.allocate(()=>[0,0,0],1);
                    }
                }
            }else if(this.residentSize!==1||this.residentReloadable){this.video?.releaseScratch();this.allocate(()=>[0,0,0],1);}
            this.dirty=false;
        }
        const needsCube=this.enabled||this.skyVisible&&this.backgroundPrepared===undefined&&!this.preparedHDR?.skyView;
        const prepared=this.preparedHDR;
        if(prepared?.reopenIBL&&this.iblAttempt&&(this.iblAttempt.prepared!==prepared||this.iblAttempt.size!==this.size)){
            this.iblRequest?.abort();this.iblAttempt=null;
            if(prepared.iblProfileSize!==this.size)releaseEnvironmentIBL(prepared);
        }
        const waitingForSky=!this.enabled&&this.skyVisible&&this.backgroundPrepared===undefined&&prepared?.reopenIBL&&prepared.background?.status==='loading';
        if(dynamic){/* Dynamic producer encodes before the render graph. */}
        else if(waitingForSky){
            if(this.iblAttempt||prepared.iblProfileSize!==undefined){this.discardReloadableIBL();this.iblAttempt=null;}
        }else if(!needsCube){
            if(prepared?.reopenIBL&&(this.iblAttempt||prepared.iblProfileSize!==undefined)){this.discardReloadableIBL();this.iblAttempt=null;}
            if(this.residentSize!==1||this.probeLayers?.some(Boolean)||this.residentReloadable){this.allocate(()=>[0,0,0],1);this.dirty=true;}
        }else if(this.dirty||this.residentSize!==this.size){
            if(prepared?.reopenIBL){
                if(prepared.iblProfileSize===this.size)this.uploadHDRIBL(prepared,this.size);
                else this.updateHDRIBL(prepared,this.size);
            }else{this.allocate(this.source,this.size,prepared);this.data.set(prepared?.sh??diffuseSH(this.source));this.dirty=false;}
        }
        // SH coefficient alpha is unused by RGB lighting. Reuse it for weather even with IBL off.
        const weather = this.weather.frame;
        this.data[3] = weather?.wetness ?? 0;
        this.data[7] = weather?.puddles ?? 0;
        this.data[11] = weather?.snowCover ?? 0;
        this.data[15] = weather?.clouds ?? 0;
        this.data[19] = this.data[15] > 0 ? (this.weather.time % 3200) * .08 : 0;
        this.data[31] = this.weather.processing?.cloudOctaves ?? 2;
        // Periodic water waves are world-anchored across Floating Origin changes.
        const origin=this.r?.world?.origin;this.data[23]=(origin?.[0]??0)%16;this.data[27]=(origin?.[2]??0)%16;
        this.data[36]=this.enabled&&(!dynamic||!!this.video)?Math.max(0,this.intensity)*(this.weather.frame?.environmentScale??1):0;
        this.data[37]=this.levels-1;
        this.data[38]=this.skyVisible?(this.backgroundIntensity??this.intensity)*(this.weather.frame?.environmentScale??1):0;
        this.data[39]=Number(this.enabled);
        // Original environment parameters remain the only recurring upload when static.
        if(this.probes){const origin=this.r.world.origin;if(this.probeOrigin!==origin||this.probesEnabled!==this.enabled){this.data.fill(0,40);const probes=this.enabled&&this.bakedProbesValid!==false?this.probes:[];this.data[40]=probes.length;
            for(let i=0;i<probes.length;i++){
                const p=probes[i],j=44+i*PROBE_WORDS;
                const local=p.center.map((v,k)=>v-origin[k]);
                if(!local.every(v=>Number.isFinite(Math.fround(v))))continue;
                this.data.set(local,j);
                this.data[j+3]=p.blendDistance;
                this.data.set(p.halfExtent,j+4);
                if(p.sh)this.data.set(p.sh,j+8);
                this.data[j+44]=Number(!!p.sh);
                this.data[j+45]=this.probeLayers[i]??0;
            }
            this.device.queue.writeBuffer(this.uniform,160,this.data.subarray(40));this.probeOrigin=origin;this.probesEnabled=this.enabled;}}
        this.device.queue.writeBuffer(this.uniform,0,this.data.subarray(0,40));return lighting;}
    inspectProbes(){
        return {configured:this.probes.length,diffuse:this.enabled&&this.bakedProbesValid!==false?this.probes.filter(p=>p.sh).length:0,...(this.bakedProbeLighting?{bakedValid:this.bakedProbesValid}:{}),reflections:this.enabled?this.probeLayers.filter(Boolean).length:0,reflectionFallback:this.enabled?this.probes.filter(p=>p.reflection).length-this.probeLayers.filter(Boolean).length:0,reflectionBytes:this.enabled?this.bytes*this.probeLayers.filter(Boolean).length/(1+this.probeLayers.filter(Boolean).length):0};
    }
    bindings(sky=false){return [buf(this.uniform),sky?this.skyCubeView:this.view,this.sampler];}
}
export const skyWGSL=environmentType+CAMERA_TYPE+fogWGSL+/* wgsl */`
struct CameraView { view:mat4x4f, grid:vec4u, projection:vec4f, viewport:vec4f }
@group(0) @binding(0) var<uniform> c:CameraView;
@group(0) @binding(1) var<uniform> env:Environment;
@group(0) @binding(2) var sky:texture_cube_array<f32>;
@group(0) @binding(3) var smp:sampler;
@group(0) @binding(4) var<uniform> fogCamera:Camera;
@group(0) @binding(5) var hdrSky:texture_2d<u32>;
@group(0) @binding(6) var compressedSky:texture_2d<f32>;
@group(0) @binding(7) var skySampler:sampler;
// Interpolate decoded linear radiance, never the encoded RGBE exponent.
fn hdrTexel(p:vec2i,dim:vec2i)->vec3f {
 let q=vec2i((p.x%dim.x+dim.x)%dim.x,clamp(p.y,0,dim.y-1));
 let v=textureLoad(hdrSky,q,0);
 if(v.a==0u){return vec3f(0.0);}
 return min(vec3f(v.rgb)*exp2(f32(v.a)-136.0),vec3f(65504.0));
}
fn hdrBackground(dir:vec3f,compressed:bool)->vec3f {
 let uv=vec2f(atan2(dir.z,dir.x)/6.28318530718+0.5,acos(clamp(dir.y,-1.0,1.0))/3.14159265359);
 if(compressed){return textureSampleLevel(compressedSky,skySampler,uv,0.0).rgb;}
 let dim=vec2i(textureDimensions(hdrSky));
 let pixel=uv*vec2f(dim)-0.5;let p=vec2i(floor(pixel));let t=fract(pixel);
 return mix(mix(hdrTexel(p,dim),hdrTexel(p+vec2i(1,0),dim),t.x),mix(hdrTexel(p+vec2i(0,1),dim),hdrTexel(p+vec2i(1,1),dim),t.x),t.y);
}
struct Out { @builtin(position) pos:vec4f, @location(0) xy:vec2f }
@vertex fn vs(@builtin(vertex_index) i:u32)->Out {let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));var o:Out;o.pos=vec4f(p[i],1.0,1.0);o.xy=p[i];return o;}
// Periodic value noise keeps the sky drift continuous across the phase wrap.
fn cloudHash(cell:vec2f)->f32 {
 let p=fract(cell/256.0)*256.0;var q=fract(vec3f(p.x,p.y,p.x)*.1031);q+=vec3f(dot(q,q.yzx+vec3f(33.33)));return fract((q.x+q.y)*q.z);
}
fn cloudNoise(p:vec2f)->f32 {
 let i=floor(p);let f=fract(p);let t=f*f*(vec2f(3.0)-2.0*f);
 return mix(mix(cloudHash(i),cloudHash(i+vec2f(1,0)),t.x),mix(cloudHash(i+vec2f(0,1)),cloudHash(i+vec2f(1,1)),t.x),t.y);
}
@fragment fn fs(v:Out)->@location(0) vec4f {let ray=vec3f(v.xy/c.projection.xy,-1.0);let rot=mat3x3f(c.view[0].xyz,c.view[1].xyz,c.view[2].xyz);let dir=normalize(transpose(rot)*ray);var color:vec3f;
 if(textureDimensions(compressedSky).x>1u){color=hdrBackground(dir,true);}else if(textureDimensions(hdrSky).x>1u){color=hdrBackground(dir,false);}else{color=textureSampleLevel(sky,smp,dir,0,0.0).rgb;}
 color=min(color*env.params.z,vec3f(65504.0));
 let cover=env.sh[3].w;
 if(cover>0.0&&dir.y>.08){
  let p=dir.xz*(3.0/max(dir.y,.15))+vec2f(env.sh[4].w);
  var density=cloudNoise(p);
  if(env.sh[7].w>=2.0){density=density*.7+cloudNoise(p*2.0+vec2f(17.0,31.0))*.3;}
  if(env.sh[7].w>=3.0){density=density*.85+cloudNoise(p*4.0+vec2f(43.0,19.0))*.15;}
  let opacity=smoothstep(.9-cover,1.1-cover,density)*min(1.0,cover*4.0)*smoothstep(.08,.23,dir.y);
  let luminance=dot(color,vec3f(.2126,.7152,.0722));
  color=mix(color,vec3f(luminance*(1.05+.85*density)),opacity);
 }
 if(fogCamera.fogParams.x==1.0||fogCamera.fogParams.x==3.0){let amount=fogAmount(c.projection.w*length(ray),c.projection.w,fogCamera.fog,fogCamera.fogParams);color=mix(color,fogCamera.fog.rgb,amount);}return vec4f(color,1.0);}
`;

export const videoSkyWGSL=videoRadianceWGSL.replaceAll('@group(0)','@group(1)')+skyWGSL.replace(
    'if(textureDimensions(compressedSky).x>1u){color=hdrBackground(dir,true);}else if(textureDimensions(hdrSky).x>1u){color=hdrBackground(dir,false);}else{color=textureSampleLevel(sky,smp,dir,0,0.0).rgb;}',
    'color=videoRadiance(dir);');

export const backgroundFields=freezeSchema({type:choice('solid',['solid','procedural','hdr','video']),color:color([.035,.055,.09,1]),asset:{value:'',assetKind:'environmentHDR'},intensity:number(1,0,64),videoLoop:{value:true},videoFrameRate:integer(0,0,60)});
// Processing controls update cadence and prefilter samples; appearance is a separate authored choice.
const ATMOSPHERE_PROCESSING=freezeSchema({performance:{hz:.5,samples:16},balanced:{hz:1,samples:32},realistic:{hz:2,samples:64}});
const ATMOSPHERE_VISUAL=freezeSchema({normal:{turbidity:2,groundAlbedo:.2,rayleigh:1,mie:1,anisotropy:.76,hazeDensity:.002},cinematic:{turbidity:3.5,groundAlbedo:.25,rayleigh:1.15,mie:1.2,anisotropy:.8,hazeDensity:.006}});
export const atmosphereFields=freezeSchema({
    enabled:{value:false},sunSource:choice('directional',['directional','manual']),
    sunElevation:number(35,5,90),sunAzimuth:number(0,-180,180),
    qualityPreset:subsystemQualityField,updateHz:manual(number(1,.1,4),'qualityPreset'),bakeSamples:manual(choice(64,[16,32,64]),'qualityPreset'),
    visualPreset:choice('normal',['normal','cinematic','manual']),hazeEnabled:{value:true},
    turbidity:manual(number(2,1,8),'visualPreset'),groundAlbedo:manual(number(.2,0,1),'visualPreset'),
    rayleigh:manual(number(1,0,4),'visualPreset'),mie:manual(number(1,0,4),'visualPreset'),
    anisotropy:manual(number(.76,-.9,.9),'visualPreset'),hazeDensity:manual(number(.002,0,2),'visualPreset')
});
export function atmosphereProcessing(settings,policy){
    const profile=resolveQualityPreset(settings.qualityPreset,policy);
    return profile==='manual'?{hz:settings.updateHz,samples:settings.bakeSamples}:ATMOSPHERE_PROCESSING[profile];
}
export function atmosphereVisual(settings){return ATMOSPHERE_VISUAL[settings.visualPreset]??settings;}
// Old scenes keep their independent sun, authored optical parameters and fog.
export function readAtmosphere(input={}){
    if(!input||Object.getPrototypeOf(input)!==Object.prototype||Object.keys(input).some(key=>!Object.hasOwn(atmosphereFields,key)))throw Error('Invalid atmosphere settings');
    const legacy=!Object.hasOwn(input,'sunSource')&&!Object.hasOwn(input,'visualPreset')&&['sunElevation','sunAzimuth','turbidity','groundAlbedo'].some(key=>Object.hasOwn(input,key));
    const data=legacy?{sunSource:'manual',visualPreset:'manual',qualityPreset:'manual',hazeEnabled:false,...input}:input;
    return Object.fromEntries(Object.entries(atmosphereFields).map(([key,d])=>{
        const value=Object.hasOwn(data,key)?data[key]:d.value;
        if(!fieldValid(d,value))throw Error('Invalid atmosphere setting '+key);
        return [key,value];
    }));
}
export const lightingFields=freezeSchema({
    mode:choice('ambient',['none','ambient','ibl']),
    source:choice('background',['background','asset','procedural']),
    asset:{value:'',assetKind:'environmentHDR'},
    videoUpdateHz:integer(0,0,60),
    color:color([.12,.14,.19]),
    intensity:number(1,0,64),
    qualityPreset:subsystemQualityField,
    cubeSize:manual(choice(IBL_SIZES[1],IBL_SIZES),'qualityPreset')
});
export const weatherFields=freezeSchema({
    enabled:{value:false},
    preset:choice('clear',Object.keys(WEATHER_PRESETS)),
    qualityPreset:subsystemQualityField,
    rainCount:manual(integer(weatherQualityDefaults.rainCount,0,8192),'qualityPreset'),
    snowCount:manual(integer(weatherQualityDefaults.snowCount,0,8192),'qualityPreset'),
    cloudOctaves:manual(integer(weatherQualityDefaults.cloudOctaves,1,3),'qualityPreset')
});

export function applyEnvironmentSettings(r,settings,assets){
    const {background:b,lighting:l,fog,weather,wind,atmosphere}=settings,e=r.environment;
    e.configureAtmosphere?.(atmosphere);
    const background=b.asset?assets.get(b.asset):null;
    const source=l.source==='asset'?assets.get(l.asset):l.source==='procedural'?null:background;
    if(e.setSources){
        if(!source&&!e.preparedHDR&&e.source!==e.proceduralSource)e.useProcedural();
        e.setSources(background,source);
    }else if(source){if(e.preparedHDR!==source)e.usePreparedHDR(source);}else if(e.preparedHDR||e.source!==e.proceduralSource)e.useProcedural();
    e.setVideoFrameRate?.(b.videoFrameRate);
    if(e.enabled!==(l.mode==='ibl')&&e.probes?.some(p=>p.reflection))e.dirty=true;
    e.enabled=l.mode==='ibl';e.background=b.type!=='solid';e.backgroundOnly=e.background;e.backgroundIntensity=b.intensity;
    e.configureLightingQuality?.(l.qualityPreset,l.cubeSize);
    if(source?.videoSource!==undefined){
        source.authoredVideoHz=l.videoUpdateHz;source.videoOptions.loop=b.videoLoop;
        if(e.video){e.video.media.video.loop=b.videoLoop;e.video.options.loop=b.videoLoop;}e.refreshLightingQuality();
    }
    if(background?.videoSource!==undefined){background.videoOptions.loop=b.videoLoop;if(background.producer){background.producer.options.loop=b.videoLoop;background.producer.media.video.loop=b.videoLoop;}}
    e.ambient.color=l.color;e.ambient.intensity=l.mode==='ambient'?l.intensity:0;e.intensity=l.intensity;
    r.clearColor=b.color;r.fog=fog;
    e.weather.configureQuality(weather.qualityPreset,r.resourcePolicy,{rainCount:weather.rainCount,snowCount:weather.snowCount,cloudOctaves:weather.cloudOctaves});
    if(weather.enabled)e.weather.transitionTo(weather.preset,{duration:0});else e.weather.disable();
    e.wind.configure(wind);
}
