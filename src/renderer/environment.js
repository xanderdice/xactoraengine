import {number,integer,choice,color,manual,freezeSchema} from '../core/settings-schema.js';
import {resolveQualityPreset,subsystemQualityField} from '../gpu/resource-policy.js';
import {WindField} from './wind.js';
import {captureBakeLighting,matchesBakeLighting} from './mobility.js';
import { CAMERA_TYPE, fogWGSL } from './fog.js';
import { buf } from '../gpu/bindings.js';
const PI=Math.PI, TAU=2*PI;
const unit=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l];};
export function cubeDirection(face,u,v){return unit(...[[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]][face]);}
export function half(value){ // nonnegative finite radiance, saturated at binary16 maximum
    const x=Math.max(0,Math.min(65504,Number.isFinite(value)?value:0));if(x<2**-14)return Math.round(x/2**-24);
    const e=Math.floor(Math.log2(x));return Math.min(0x7bff,((e+15)<<10)+Math.round((x/2**e-1)*1024));
}
export function proceduralSky([x,y,z]){
    const t=Math.max(0,y),h=Math.exp(-Math.abs(y)*7),g=Math.max(0,-y);
    return [.12+.30*h+.13*t+.10*g,.16+.32*h+.36*t+.06*g,.22+.32*h+.76*t];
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
        for(let c=0;c<4;c++)for(let x=0;x<width;){const code=read(),run=code>128,n=run?code-128:code;if(!n||x+n>width)throw Error('Invalid HDR run');const val=run?read():0;for(let j=0;j<n;j++)row[(x++)*4+c]=run?val:read();}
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
export function diffuseSH(sample,count=2048){const out=new Float32Array(36);for(let i=0;i<count;i++){const y=1-2*(i+.5)/count,phi=i*2.399963229728653,r=Math.sqrt(1-y*y),d=[r*Math.cos(phi),y,r*Math.sin(phi)],c=sample(d),b=basis(d);for(let j=0;j<9;j++){const k=b[j]*(4*PI/count)*(j===0?1:j<4?2/3:1/4);for(let a=0;a<3;a++)out[j*4+a]+=c[a]*k;}}return out;}
function radical(i){let v=0,f=.5;while(i){v+=(i&1)*f;f*=.5;i>>>=1;}return v;}
// GGX sample directions are invariant for each roughness level. Compute them once.
function prefilterKernel(rough,count){if(!rough)return null;const kernel=[],a=rough**4;for(let i=0;i<count;i++){const p=TAU*(i+.5)/count,q=radical(i),z=Math.sqrt((1-q)/(1+(a-1)*q)),r=Math.sqrt(Math.max(0,1-z*z)),w=2*z*z-1;if(w>0)kernel.push([2*z*r*Math.cos(p),2*z*r*Math.sin(p),w]);}return kernel;}
function prefilter(sample,n,kernel){if(!kernel)return sample(n);const t=Math.abs(n[1])<.99?unit(n[2],0,-n[0]):unit(0,-n[2],n[1]);const b=[n[1]*t[2]-n[2]*t[1],n[2]*t[0]-n[0]*t[2],n[0]*t[1]-n[1]*t[0]],sum=[0,0,0],dir=[0,0,0];let weight=0;
 for(const [x,y,z] of kernel){for(let j=0;j<3;j++)dir[j]=n[j]*z+t[j]*x+b[j]*y;const c=sample(dir);for(let j=0;j<3;j++)sum[j]+=c[j]*z;weight+=z;}
 return weight?sum.map(v=>v/weight):sample(n);
}
export const IBL_SIZES=Object.freeze([32,64,128]);
const cubeSizes=[1,2,4,8,16,...IBL_SIZES];
export function iblSize(preset,policy,manual=IBL_SIZES[1]){const resolved=resolveQualityPreset(preset,policy);if(resolved==='manual'){if(!IBL_SIZES.includes(manual))throw Error('Invalid IBL size');return manual;}return IBL_SIZES[['performance','balanced','realistic'].indexOf(resolved)];}
function* cubeRows(sample,size,samples,check=()=>{}){
 if(!cubeSizes.includes(size))throw Error('Invalid environment cube size');
 const levels=Math.log2(size)+1,result=[];
 for(let mip=0;mip<levels;mip++){const s=size>>mip,rough=levels>1?mip/(levels-1):0,kernel=prefilterKernel(rough,samples),faces=[];
  for(let face=0;face<6;face++){const pixels=new Uint16Array(s*s*4);
   for(let y=0;y<s;y++){check();for(let x=0;x<s;x++){const c=prefilter(sample,cubeDirection(face,2*(x+.5)/s-1,2*(y+.5)/s-1),kernel),i=(y*s+x)*4;pixels[i]=half(c[0]);pixels[i+1]=half(c[1]);pixels[i+2]=half(c[2]);pixels[i+3]=0x3c00;}yield;}
   faces.push(pixels);
  }result.push({size:s,faces});
 }return result;
}
export function bakeCube(sample,size=32,samples=64){const rows=cubeRows(sample,size,samples);let step;do{step=rows.next();}while(!step.done);return step.value;}
const fromHalf=v=>{const e=(v>>10)&31;return e?2**(e-15)*(1+(v&1023)/1024):(v&1023)*2**-24;};
// Roughness is normalized across the whole chain, not merely a shifted mip index.
export function selectIBLCube(cube,size){
 if(cube[0].size===size)return cube;
 if(!cubeSizes.includes(size)||size>cube[0].size)throw Error('Invalid IBL derivative size');
 const levels=Math.log2(size)+1;
 return Array.from({length:levels},(_,mip)=>{const s=size>>mip,r=levels===1?0:mip/(levels-1)*(cube.length-1),lo=Math.floor(r),hi=Math.ceil(r),t=r-lo;
  const a=cube[lo],b=cube[hi],faces=Array.from({length:6},(_,face)=>{const out=new Uint16Array(s*s*4);for(let y=0;y<s;y++)for(let x=0;x<s;x++){const i=(y*s+x)*4,ai=(Math.floor((y+.5)*a.size/s)*a.size+Math.floor((x+.5)*a.size/s))*4,bi=(Math.floor((y+.5)*b.size/s)*b.size+Math.floor((x+.5)*b.size/s))*4;for(let c=0;c<3;c++)out[i+c]=half(fromHalf(a.faces[face][ai+c])*(1-t)+fromHalf(b.faces[face][bi+c])*t);out[i+3]=0x3c00;}return out;});return {size:s,faces};});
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
  if(reflection){const size=reflection[0]?.size;if(!cubeSizes.includes(size)||reflection.length!==Math.log2(size)+1||!reflection.every((l,i)=>l.size===size>>i&&l.faces?.length===6&&l.faces.every(f=>f instanceof Uint16Array&&f.length===l.size*l.size*4&&f.every(v=>v<=0x7bff))))throw Error('Invalid prepared reflection cube');}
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
   if(t===1)this.current=this.target;else if(t===0)this.current=this.from;else{const k=t*t*(3-2*t),o={};for(const p of Object.keys(WEATHER_LIMITS))o[p]=this.from[p]+(this.target[p]-this.from[p])*k;o.fogColor=Object.freeze(this.from.fogColor.map((v,i)=>v+(this.target.fogColor[i]-v)*k));this.current=Object.freeze(o);}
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
// This grid is NOT a high-resolution background texture.
export async function prepareEnvironmentHDRStream(stream,size=32,{maxSourceBytes,work,signal}={}){
    if(!Number.isSafeInteger(maxSourceBytes)||maxSourceBytes<1)throw Error('Invalid HDR source limit');
    const reader=stream.getReader();let scratch,chunk=null,offset=0,start=0,end=0,total=0,done=false;
    const scratchSize=32768*8+4,headerLimit=65536;
    const check=()=>{signal?.throwIfAborted();work?.check();};
    async function fill(n){
        if(end-start>=n||done&&chunk===null)return;
        scratch.copyWithin(0,start,end);end-=start;start=0;
        while(end<n){
            check();
            if(chunk===null){const part=await reader.read();check();if(part.done){done=true;break;}chunk=part.value;offset=0;total+=chunk.byteLength;if(total>maxSourceBytes)throw Error('HDR source exceeds file limit');work?.adjustInputBytes(chunk.byteLength);}
            const count=Math.min(chunk.byteLength-offset,scratch.length-end);scratch.set(chunk.subarray(offset,offset+count),end);end+=count;offset+=count;
            if(offset===chunk.byteLength){work?.adjustInputBytes(-chunk.byteLength);chunk=null;}
        }
    }
    try{
        work?.adjustInputBytes(scratchSize);scratch=new Uint8Array(scratchSize);await fill(headerLimit);
        const {width,height,pos}=hdrHeader(scratch.subarray(0,Math.min(end,headerLimit)));start=pos;
        if(width>32768||height>32768||width*height>134217728)throw Error('HDR dimensions exceed streaming decoder limit');
        const w=Math.min(width,512),h=Math.min(height,256),bins=w*h;
        work?.reserveDecoded(bins*(3*8+3*4+4)+width*4+size*size*64);
        const sums=new Float64Array(bins*3),counts=new Uint32Array(bins),row=new Uint8Array(width*4);
        let sum=0,peak=0,best=0,br=0,bg=0,bb=0;
        for(let y=0;y<height;y++){
            await fill(width*8+4);check();
            const process=()=>{
                start=hdrRow(scratch.subarray(0,end),start,width,row);
                const base=Math.floor(y*h/height)*w;
                for(let x=0;x<width;x++){
                    const i=x*4,k=row[i+3]?2**(row[i+3]-136):0,r=Math.fround(row[i]*k),g=Math.fround(row[i+1]*k),b=Math.fround(row[i+2]*k),bin=base+Math.floor(x*w/width),j=bin*3;
                    sums[j]+=r;sums[j+1]+=g;sums[j+2]+=b;counts[bin]++;
                    const l=.2126*r+.7152*g+.0722*b;sum+=l;if(l>peak){peak=l;best=y*width+x;br=r;bg=g;bb=b;}
                }
            };
            if(work){work.run('HDR scanline',process);const pending=work.checkpoint();if(pending)await pending;}else process();
        }
        // Drain the source to enforce the total length limit even on trailing bytes.
        while(!done||chunk!==null){start=end;await fill(scratch.length);}
        const pixels=new Float32Array(bins*3);for(let i=0;i<bins;i++)for(let c=0;c<3;c++)pixels[i*3+c]=sums[i*3+c]/counts[i];
        const sample=equirectSampler(w,h,pixels),dominant=dominantHDRFeature(width,height,sum,peak,best,()=>[br,bg,bb]);
        const cube=work?await work.iterate('HDR GGX prefilter row',cubeRows(sample,size,64,check)):bakeCube(sample,size);check();
        return {kind:'environmentHDR',size,cube,sh:diffuseSH(sample),dominant};
    }finally{try{await reader.cancel().catch(()=>{});}finally{reader.releaseLock();work?.releaseInput();work?.releaseDecoded();}}
}
export class EnvironmentManager {
    constructor(renderer){this.wind=new WindField(renderer.world);this.weather=new WeatherController(()=>renderer.lastGameTime??0);this.r=renderer;this.device=renderer.device;this.resources=renderer.resources;this.enabled=false;this.intensity=1;this.background=true;this.backgroundOnly=false;this.backgroundIntensity=null;this.ambient={color:lightingFields.color.value.slice(),intensity:lightingFields.intensity.value};this.proceduralSource=proceduralSky;this.preparedHDR=null;this.probes=[];this.probeLayers=[];this.data=new Float32Array(ENV_WORDS);this.uniform=this.resources.buffer('environment SH',this.data.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);this.sampler=this.device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'});this.source=proceduralSky;this.size=32;this.revision=0;this.allocate(()=>[0,0,0],1);this.dirty=true;}
    setHDR(width,height,pixels,{size=32}={}){this.preparedHDR=null;this.source=equirectSampler(width,height,pixels);this.dominantSource=dominantHDRSource(width,height,pixels);this.size=size;this.dirty=true;}
    async loadHDR(url,options){const response=await fetch(url);if(!response.ok)throw Error(`HDR HTTP ${response.status}`);const d=decodeHDR(await response.arrayBuffer());this.setHDR(d.width,d.height,d.pixels,options);}
    configureLightingQuality(preset,manual=IBL_SIZES[1]){this.qualityPreset=preset;this.manualSize=manual;this.refreshLightingQuality();}
    refreshLightingQuality(){if(!this.qualityPreset)return;const requested=iblSize(this.qualityPreset,this.r.resourcePolicy,this.manualSize);const size=Math.min(requested,this.preparedHDR?.size??(this.source===this.proceduralSource?32:requested));if(this.size!==size){this.size=size;this.dirty=true;}}
    get skyVisible(){return this.background&&(this.enabled||this.backgroundOnly);}
    usePreparedHDR(prepared){this.preparedHDR=prepared;this.source=prepared;this.dominantSource=prepared.dominant;this.size=prepared.size;this.dirty=true;}
    useProcedural(){this.preparedHDR=null;this.dominantSource=null;this.source=proceduralSky;this.dirty=true;}
    setProbes(probes,{baked=false}={}){
        const next=prepareLocalProbes(probes);
        if(baked&&next.some(p=>p.reflection))throw Error('Baked probe guard currently supports SH only');
        if(baked&&next.length&&!this.enabled)throw Error('Enable environment before installing baked probes');
        const lighting=baked&&next.length?captureBakeLighting(this.r):null;
        if(this.probes.some(p=>p.reflection)||next.some(p=>p.reflection))this.dirty=true;else this.probeLayers=new Array(next.length).fill(0);
        this.probes=next;this.bakedProbeLighting=lighting;this.bakedProbesValid=lighting?this.enabled&&this.r.bakingLights!=='off':undefined;this.probeOrigin=null;
    }
    allocate(sample,size,prepared=null){
        const baked=prepared?selectIBLCube(prepared.cube,size):bakeCube(sample,size),cubeBytes=baked.reduce((n,l)=>n+l.size*l.size*6*8,0),cubes=[baked],layers=[];
        const limit=this.device.limits?.maxTextureArrayLayers??256,target=this.r.resourcePolicy?.plan.trackedTarget??Infinity;
        const probes=this.enabled?this.probes:[];
        for(const p of probes){if(p.reflection?.[0].size===size&&(cubes.length+1)*6<=limit&&this.resources.bytes+(cubes.length+1)*cubeBytes<=target){layers.push(cubes.length);cubes.push(p.reflection);}else layers.push(0);}
        const bytes=cubeBytes*cubes.length,tex=this.resources.texture('environment cube',{size:[size,size,6*cubes.length],mipLevelCount:baked.length,format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST},bytes);
        try{for(let layer=0;layer<cubes.length;layer++)for(let mip=0;mip<baked.length;mip++){const l=cubes[layer][mip];for(let face=0;face<6;face++)this.device.queue.writeTexture({texture:tex,mipLevel:mip,origin:[0,0,layer*6+face]},l.faces[face],{bytesPerRow:l.size*8},[l.size,l.size,1]);}
        const view=tex.createView({dimension:'cube-array'});this.resources.release(this.texture);this.texture=tex;this.view=view;}catch(error){this.resources.release(tex);throw error;}
        this.bytes=bytes;this.levels=baked.length;this.residentSize=size;this.probeLayers=layers;this.probeOrigin=null;this.revision++;
    }
    prepare(){
        let lighting;
        // Baked SH uses the same live lighting signature as imported lightmaps,
        // excluding probe identity itself. Only transitions rewrite the existing uniform.
        if(this.bakedProbeLighting){
            const valid=this.enabled&&this.r.bakingLights!=='off'&&matchesBakeLighting(this.bakedProbeLighting,lighting=captureBakeLighting(this.r),true);
            if(valid!==this.bakedProbesValid){this.bakedProbesValid=valid;this.probeOrigin=null;}
        }
        if((this.enabled||this.skyVisible)&&(this.dirty||this.residentSize!==this.size)){this.allocate(this.source,this.size,this.preparedHDR);this.data.set(this.preparedHDR?.sh??diffuseSH(this.source));this.dirty=false;}else if(!this.enabled&&!this.skyVisible&&(this.residentSize!==1||this.probeLayers?.some(Boolean))){this.allocate(()=>[0,0,0],1);this.dirty=true;}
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
        this.data[36]=this.enabled?Math.max(0,this.intensity)*(this.weather.frame?.environmentScale??1):0;this.data[37]=this.levels-1;this.data[38]=this.skyVisible?(this.backgroundIntensity??this.intensity)*(this.weather.frame?.environmentScale??1):0;this.data[39]=Number(this.enabled);
        // Original environment parameters remain the only recurring upload when static.
        if(this.probes){const origin=this.r.world.origin;if(this.probeOrigin!==origin||this.probesEnabled!==this.enabled){this.data.fill(0,40);const probes=this.enabled&&this.bakedProbesValid!==false?this.probes:[];this.data[40]=probes.length;
            for(let i=0;i<probes.length;i++){const p=probes[i],j=44+i*PROBE_WORDS;const local=p.center.map((v,k)=>v-origin[k]);if(!local.every(v=>Number.isFinite(Math.fround(v))))continue;this.data.set(local,j);this.data[j+3]=p.blendDistance;this.data.set(p.halfExtent,j+4);if(p.sh)this.data.set(p.sh,j+8);this.data[j+44]=Number(!!p.sh);this.data[j+45]=this.probeLayers[i]??0;}
            this.device.queue.writeBuffer(this.uniform,160,this.data.subarray(40));this.probeOrigin=origin;this.probesEnabled=this.enabled;}}
        this.device.queue.writeBuffer(this.uniform,0,this.data.subarray(0,40));return lighting;}
    inspectProbes(){return {configured:this.probes.length,diffuse:this.enabled&&this.bakedProbesValid!==false?this.probes.filter(p=>p.sh).length:0,...(this.bakedProbeLighting?{bakedValid:this.bakedProbesValid}:{}),reflections:this.enabled?this.probeLayers.filter(Boolean).length:0,reflectionFallback:this.enabled?this.probes.filter(p=>p.reflection).length-this.probeLayers.filter(Boolean).length:0,reflectionBytes:this.enabled?this.bytes*this.probeLayers.filter(Boolean).length/(1+this.probeLayers.filter(Boolean).length):0};}
    bindings(){return [buf(this.uniform),this.view,this.sampler];}
}
export const skyWGSL=environmentType+CAMERA_TYPE+fogWGSL+/* wgsl */`
struct CameraView { view:mat4x4f, grid:vec4u, projection:vec4f, viewport:vec4f }
@group(0) @binding(0) var<uniform> c:CameraView;
@group(0) @binding(1) var<uniform> env:Environment;
@group(0) @binding(2) var sky:texture_cube_array<f32>;
@group(0) @binding(3) var smp:sampler;
@group(0) @binding(4) var<uniform> fogCamera:Camera;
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
@fragment fn fs(v:Out)->@location(0) vec4f {let ray=vec3f(v.xy/c.projection.xy,-1.0);let rot=mat3x3f(c.view[0].xyz,c.view[1].xyz,c.view[2].xyz);let dir=normalize(transpose(rot)*ray);var color=textureSampleLevel(sky,smp,dir,0,0.0).rgb*env.params.z;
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

export const backgroundFields=freezeSchema({type:choice('solid',['solid','procedural','hdr']),color:color([.035,.055,.09,1]),asset:{value:'',asset:'hdr'},intensity:number(1,0,64)});
export const lightingFields=freezeSchema({
    mode:choice('ambient',['none','ambient','ibl']),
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
    const {background:b,lighting:l,fog,weather,wind}=settings,e=r.environment;
    const source=b.asset?assets.get(b.asset):null;
    if(source){if(e.preparedHDR!==source)e.usePreparedHDR(source);}else if(e.preparedHDR||e.source!==e.proceduralSource)e.useProcedural();
    if(e.enabled!==(l.mode==='ibl')&&e.probes?.some(p=>p.reflection))e.dirty=true;
    e.enabled=l.mode==='ibl';e.background=b.type!=='solid';e.backgroundOnly=e.background;e.backgroundIntensity=b.intensity;
    e.configureLightingQuality?.(l.qualityPreset,l.cubeSize);
    e.ambient.color=l.color;e.ambient.intensity=l.mode==='ambient'?l.intensity:0;e.intensity=l.intensity;
    r.clearColor=b.color;r.fog=fog;
    e.weather.configureQuality(weather.qualityPreset,r.resourcePolicy,{rainCount:weather.rainCount,snowCount:weather.snowCount,cloudOctaves:weather.cloudOctaves});
    if(weather.enabled)e.weather.transitionTo(weather.preset,{duration:0});else e.weather.disable();
    e.wind.configure(wind);
}
