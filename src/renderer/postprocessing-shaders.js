// All post passes share the fullscreen vertex and uniform contract. HDR is linear.
export const POST_UNIFORM_BYTES=208;
export const postCommon = /* wgsl */ `
struct Post { exposure:f32, mode:u32, gamma:u32, flags:u32,
 projection:vec4f, effects:vec4f, lens:vec4f, flare:vec4f, flareColor:vec4f, options:vec4f, adaptation:vec4f, grading:vec4f, optics:vec4f, lutMin:vec4f, lutScale:vec4f, gi:vec4f }
struct Out { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn vs(@builtin(vertex_index) i:u32)->Out {
 let points=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
 var o:Out;o.pos=vec4f(points[i],0,1);o.uv=points[i]*vec2f(.5,-.5)+.5;return o;
}
fn viewZ(d:f32, projection:vec4f)->f32 {
 let n=projection.x;let f=projection.y;return n*f/max(f-d*(f-n),.000001);
}
fn pixel(uv:vec2f, dims:vec2u)->vec2i {return clamp(vec2i(uv*vec2f(dims)),vec2i(0),vec2i(dims)-vec2i(1));}
`;
const exposureWGSL=/* wgsl */`
struct Eye { value:f32, targetGain:f32, luminance:f32, padding:f32 }
fn effectiveExposure(eye:Eye, post:Post)->f32 {return post.exposure*select(1.0,eye.value,(post.flags&32u)!=0u);}
`;
export const adaptWGSL=postCommon+exposureWGSL+/* wgsl */`
@group(0) @binding(0) var hdr:texture_2d<f32>;
@group(0) @binding(1) var<uniform> post:Post;
@group(0) @binding(2) var<storage,read_write> eye:Eye;
var<workgroup> logs:array<f32,64>;
@compute @workgroup_size(64) fn adapt(@builtin(local_invocation_index) i:u32){
 let dims=textureDimensions(hdr);let uv=(vec2f(f32(i%8u),f32(i/8u))+.5)/8.0;
 let rgb=max(textureLoad(hdr,pixel(uv,dims),0).rgb,vec3f(0));
 logs[i]=log2(clamp(dot(rgb,vec3f(.2126,.7152,.0722)),.0001,60000.0));
 workgroupBarrier();
 if(i==0u){var sum=0.0;for(var j=0u;j<64u;j++){sum+=logs[j];}
  let lum=exp2(sum/64.0);let goal=clamp(post.adaptation.x/lum,post.adaptation.y,post.adaptation.z);
  let speed=select(post.grading.w,post.adaptation.w,goal>eye.value);
  eye.value=mix(eye.value,goal,1.0-exp(-speed*post.optics.w));eye.targetGain=goal;eye.luminance=lum;
 }
}`;
const depthGeometry=/* wgsl */`
fn positionFromDepth(q:vec2i,dims:vec2u,d:f32)->vec3f {
 let z=viewZ(d,post.projection);
 let ndc=(vec2f(q)+.5)/vec2f(dims)*vec2f(2,-2)+vec2f(-1,1);
 return vec3f(ndc*z/post.projection.zw,-z);
}
fn positionAt(p:vec2i,dims:vec2u)->vec3f {
 let q=clamp(p,vec2i(0),vec2i(dims)-vec2i(1));
 return positionFromDepth(q,dims,textureLoad(depth,q,0));
}
fn normalAt(q:vec2i,dims:vec2u,center:vec3f)->vec3f {
 let right=positionAt(q+vec2i(1,0),dims)-center;let left=center-positionAt(q-vec2i(1,0),dims);
 let down=positionAt(q+vec2i(0,1),dims)-center;let up=center-positionAt(q-vec2i(0,1),dims);
 let tx=select(left,right,abs(right.z)<abs(left.z));let ty=select(up,down,abs(down.z)<abs(up.z));
 let n=cross(ty,tx);return n/max(length(n),.000001);
}
`;
export const aoWGSL=postCommon+depthGeometry+/* wgsl */`
@group(0) @binding(0) var depth:texture_depth_2d;
@group(0) @binding(1) var<uniform> post:Post;
@fragment fn fs(v:Out)->@location(0) vec4f {
 let dims=textureDimensions(depth);let q=pixel(v.uv,dims);let d=textureLoad(depth,q,0);
 if(d>=1.0){return vec4f(1,0,0,1);}
 let center=positionAt(q,dims);let z=-center.z;
 let normal=normalAt(q,dims,center);
 let radius=max(post.effects.x,.01);let screenRadius=clamp(radius*post.projection.w*f32(dims.y)/(2.0*z),1.0,64.0);
 var sum=0.0;let samples=u32(clamp(abs(post.options.x),4.0,8.0));
 // Horizon mode integrates a bounded angular envelope in each azimuth.
 // A blocker is counted once per direction, rather than once per depth tap.
 if(post.options.x<0.0){
  let steps=select(3u,4u,samples>=6u);
  var occlusion=0.0;
  for(var i=0u;i<samples;i++){
   var horizon=0.0;var previous=q;
   let angle=6.2831853*f32(i)/f32(samples);let direction=vec2f(cos(angle),sin(angle));
   for(var j=1u;j<=steps;j++){
    let fraction=f32(j)/f32(steps);
    let offset=direction*max(1.0,screenRadius*fraction*fraction);
    let s=q+vec2i(round(offset));
    if(all(s==previous)||any(s < vec2i(0))||any(s >= vec2i(dims))){continue;}previous=s;
    let sampleDepth=textureLoad(depth,s,0);if(sampleDepth>=1.0){continue;}
    let delta=positionFromDepth(s,dims,sampleDepth)-center;let dist=length(delta);
    let elevation=max(dot(normal,delta/max(dist,.0001))-.04,0.0);
    // Cosine-weighted hemisphere sector: sin(elevation angle)^2.
    horizon=max(horizon,elevation*elevation*max(1.0-dist/radius,0.0));
   }
   occlusion+=horizon;
  }
  return vec4f(clamp(1.0-occlusion/f32(samples),0.0,1.0),min(z,65504.0),0,1);
 }
 for(var i=0u;i<samples;i++){
  let s=q+vec2i(round(vec2f(cos(6.2831853*f32(i)/f32(samples)),sin(6.2831853*f32(i)/f32(samples)))*screenRadius*select(.50,1.0,i%2u==0u)));
  let below=any(s < vec2i(0));let above=any(s >= vec2i(dims));if(below||above){continue;}
  if(textureLoad(depth,s,0)>=1.0){continue;}
  let delta=positionAt(s,dims)-center;let dist=length(delta);
  let hemi=max(dot(normal,delta/max(dist,.0001))-.08,0.0);
  sum+=hemi*max(1.0-dist/radius,0.0);
 }
 return vec4f(clamp(1.0-sum/f32(samples)*3.0,0.0,1.0),min(z,65504.0),0,1);
}`;
export const GI_FLAG=4096;
export const VOLUME_FLAG=8192;
// One-bounce screen-space approximation, using current HDR and depth only.
// No history, feedback, extra geometry pass or off-screen lighting claims.
export const giWGSL=postCommon+depthGeometry+/* wgsl */`
@group(0) @binding(0) var depth:texture_depth_2d;
@group(0) @binding(1) var hdr:texture_2d<f32>;
@group(0) @binding(2) var<uniform> post:Post;
@fragment fn fs(v:Out)->@location(0) vec4f {
 let dims=textureDimensions(depth);let q=pixel(v.uv,dims);let d=textureLoad(depth,q,0);
 if(d>=1.0){return vec4f(0.0);}
 let center=positionFromDepth(q,dims,d);let z=-center.z;let n=normalAt(q,dims,center);
 let radius=post.gi.x;let screenRadius=clamp(radius*post.projection.w*f32(dims.y)/(2.0*z),1.0,96.0);
 let count=u32(clamp(post.gi.z,4.0,16.0));var sum=vec3f(0.0);
 for(var i=0u;i<count;i++){
  let angle=f32(i)*2.39996323;let fraction=sqrt((f32(i)+.5)/f32(count));
  let s=q+vec2i(round(vec2f(cos(angle),sin(angle))*max(1.0,screenRadius*fraction)));
  if(all(s==q)||any(s<vec2i(0))||any(s>=vec2i(dims))){continue;}
  let sd=textureLoad(depth,s,0);if(sd>=1.0){continue;}
  let source=positionFromDepth(s,dims,sd);let delta=source-center;let dist=length(delta);
  if(dist<.001||dist>=radius){continue;}
  let direction=delta/dist;let receiver=max(dot(n,direction),0.0);if(receiver<=0.0){continue;}
  let emitter=max(dot(normalAt(s,dims,source),-direction),0.0);
  let falloff=1.0-dist/radius;
  // Reject likely occluded paths using the midpoint depth (conservative screen-space test).
  let mid=(q+s)/2;let md=textureLoad(depth,mid,0);let expected=2.0*z*(-source.z)/max(z-source.z,.001);
  if(md<1.0&&viewZ(md,post.projection)<expected-max(.02,dist*.15)){continue;}
  let radiance=clamp(textureLoad(hdr,s,0).rgb,vec3f(0.0),vec3f(16.0));
  sum+=radiance*receiver*emitter*falloff;
 }
 return vec4f(sum/f32(count),min(z,65504.0));
}`;
export const brightWGSL=postCommon+exposureWGSL+/* wgsl */`
@group(0) @binding(0) var source:texture_2d<f32>;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var<uniform> post:Post;
@group(0) @binding(3) var<storage,read> eye:Eye;
fn extract(c:vec3f)->vec3f {
 let color=clamp(c,vec3f(0),vec3f(60000));
 // Classic soft threshold or thresholdless HDR scatter (energy-conscious mix at composition).
 if(post.lens.w>0.5){return color;}
 let lum=max(color.r,max(color.g,color.b))*effectiveExposure(eye,post);
 let threshold=max(post.effects.z,.0001);let knee=threshold*.5;
 let soft=clamp(lum-threshold+knee,0.0,2.0*knee);
 let contribution=max(lum-threshold,soft*soft/(4.0*knee+.0001));
 return color*(contribution/max(lum,.0001));
}
@fragment fn fs(v:Out)->@location(0) vec4f {
 let stepUV=vec2f(post.options.y*.25)/vec2f(textureDimensions(source));
 let c=extract(textureSampleLevel(source,smp,v.uv+stepUV,0).rgb)+extract(textureSampleLevel(source,smp,v.uv-stepUV,0).rgb)+extract(textureSampleLevel(source,smp,v.uv+stepUV*vec2f(-1,1),0).rgb)+extract(textureSampleLevel(source,smp,v.uv+stepUV*vec2f(1,-1),0).rgb);
 return vec4f(c*.25,1);
}`;
export const blurWGSL=postCommon+exposureWGSL+/* wgsl */`
@group(0) @binding(0) var source:texture_2d<f32>;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var<uniform> post:Post;
@group(0) @binding(3) var<storage,read> eye:Eye;
fn blur(uv:vec2f,axis:vec2f)->vec3f {
 let off=axis/vec2f(textureDimensions(source));
 var c=textureSampleLevel(source,smp,uv,0).rgb*.227027;
 c+=(textureSampleLevel(source,smp,uv+off*1.384615,0).rgb+textureSampleLevel(source,smp,uv-off*1.384615,0).rgb)*.316216;
 c+=(textureSampleLevel(source,smp,uv+off*3.230769,0).rgb+textureSampleLevel(source,smp,uv-off*3.230769,0).rgb)*.070270;
 return c;
}
@fragment fn horizontal(v:Out)->@location(0) vec4f{return vec4f(blur(v.uv,vec2f(post.optics.x,0)),1);}
@fragment fn vertical(v:Out)->@location(0) vec4f{return vec4f(blur(v.uv,vec2f(0,post.optics.x)),1);}
fn highlight(uv:vec2f)->vec3f {
 let outsideLow=any(uv < vec2f(0));let outsideHigh=any(uv > vec2f(1));if(outsideLow||outsideHigh){return vec3f(0);}
 let color=clamp(textureSampleLevel(source,smp,uv,0).rgb,vec3f(0),vec3f(60000));
 let lum=max(color.r,max(color.g,color.b))*effectiveExposure(eye,post);
 let threshold=post.optics.y;let knee=threshold*.5;let soft=clamp(lum-threshold+knee,0.0,2.0*knee);
 return color*(max(lum-threshold,soft*soft/(4.0*knee+.0001))/max(lum,.0001));
}
// Match the triangular seed radius to the second integer stride. The tents
// interpolate adjacent coarse samples instead of creating repeated bright copies.
@fragment fn streakSeed(v:Out)->@location(0) vec4f {
 let stepUV=vec2f(post.optics.z)/vec2f(textureDimensions(source));var c=vec3f(0);var total=0.0;
 let stride=i32(clamp(post.lens.y,1.0,5.0));
 for(var i=1i-stride;i<stride;i++){let w=f32(stride-abs(i));let q=v.uv+vec2f(f32(i)*stepUV.x,0);c+=(highlight(q+vec2f(0,stepUV.y*.25))+highlight(q-vec2f(0,stepUV.y*.25)))*(.5*w);total+=w;}
 return vec4f(c/total,1);
}
@fragment fn streak(v:Out)->@location(0) vec4f {
 let dx=clamp(post.lens.y,1.0,5.0)/f32(textureDimensions(source).x);var c=vec3f(0);var total=0.0;
 for(var i=-4i;i<=4i;i++){let w=f32(5i-abs(i));let q=v.uv+vec2f(f32(i)*dx,0);if(q.x>=0.0&&q.x<=1.0){c+=textureSampleLevel(source,smp,q,0).rgb*w;}total+=w;}
 return vec4f(c/total,1);
}
`;
export const visibilityWGSL=postCommon+/* wgsl */`
@group(0) @binding(0) var depth:texture_depth_2d;
@group(0) @binding(1) var<uniform> post:Post;
@fragment fn fs(v:Out)->@location(0) vec4f {
 let dims=textureDimensions(depth);let center=pixel(post.flare.xy,dims);
 let offsets=array<vec2i,5>(vec2i(0),vec2i(2,0),vec2i(-2,0),vec2i(0,2),vec2i(0,-2));
 var visible=0.0;
 for(var i=0u;i<5u;i++){
  let q=clamp(center+offsets[i],vec2i(0),vec2i(dims)-vec2i(1));let d=textureLoad(depth,q,0);
  let unblocked=select(d+.000001>=post.flare.z,d>=1.0,post.flareColor.w>0.5);
  visible+=select(0.0,1.0,unblocked);
 }
 return vec4f(visible*.2,0,0,1);
}`;
const toneWGSL=/* wgsl */`
fn neutral(c:vec3f)->vec3f {
 let x=min(c.r,min(c.g,c.b));let offset=select(.04,x-6.25*x*x,x<.08);var color=c-offset;let peak=max(color.r,max(color.g,color.b));if(peak<.76){return color;}let d=.24;let newPeak=1.0-d*d/(peak+d-.76);color*=newPeak/peak;let g=1.0-1.0/(.15*(peak-newPeak)+1.0);return mix(color,vec3f(newPeak),g);
}
// AgX approximation: three.js (MIT), based on Filament/Blender and iolite.
// See docs/THIRD_PARTY.md for attribution. Input/output linear sRGB.
fn agx(c:vec3f)->vec3f {
 let to2020=mat3x3f(vec3f(.6274,.0691,.0164),vec3f(.3293,.9195,.0880),vec3f(.0433,.0113,.8956));
 let to709=mat3x3f(vec3f(1.6605,-.1246,-.0182),vec3f(-.5876,1.1329,-.1006),vec3f(-.0728,-.0083,1.1187));
 let inset=mat3x3f(vec3f(.856627153,.137318973,.111898213),vec3f(.095121241,.761241991,.076799419),vec3f(.048251606,.101439036,.811302368));
 let outset=mat3x3f(vec3f(1.127100582,-.141329763,-.141329763),vec3f(-.110606643,1.157823702,-.110606643),vec3f(-.016493939,-.016493939,1.251936407));
 let x=clamp((log2(max(inset*(to2020*c),vec3f(1e-10)))+12.47393)/16.5,vec3f(0),vec3f(1));
 let x2=x*x;let x4=x2*x2;
 let y=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
 return clamp(to709*pow(max(outset*y,vec3f(0)),vec3f(2.2)),vec3f(0),vec3f(1));
}
fn srgb(c:vec3f)->vec3f{return select(1.055*pow(c,vec3f(1.0/2.4))-.055,12.92*c,c<=vec3f(.0031308));}
fn toneLinear(inputColor:vec3f,exposure:f32)->vec3f {
 var c=max(inputColor*exposure,vec3f(0));
 switch post.mode {case 1u:{c=c/(1.0+c);}case 2u:{c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);}case 3u:{c=neutral(c);}case 4u:{c=agx(c);}default:{}}
 if((post.flags&64u)!=0u){let l=dot(c,vec3f(.2126,.7152,.0722));let graded=(mix(vec3f(l),c,post.grading.y)-.18)*post.grading.x+.18;c=mix(c,graded,post.grading.z);}
 return clamp(c,vec3f(0),vec3f(1));
}
`;
export const lutWGSL=/* wgsl */`
fn fromSRGB(c:vec3f)->vec3f {return select(pow((c+.055)/1.055,vec3f(2.4)),c/12.92,c<=vec3f(.04045));}
fn lookupLUT(lutTexture:texture_3d<f32>,lutSampler:sampler,c:vec3f,domainMin:vec3f,domainScale:vec3f,intensity:f32)->vec3f {
 let n=vec3f(textureDimensions(lutTexture));let uv=(clamp((c-domainMin)*domainScale,vec3f(0),vec3f(1))*(n-1.0)+.5)/n;
 let result=textureSampleLevel(lutTexture,lutSampler,uv,0).rgb;
 return clamp(mix(c,result,intensity),vec3f(0),vec3f(1));
}
`;
export const POST_EXACT_TEXEL=2048;
export const basePostWGSL=postCommon+/* wgsl */`
@group(0) @binding(0) var hdr:texture_2d<f32>;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var<uniform> post:Post;
${toneWGSL}
@fragment fn fs(v:Out)->@location(0) vec4f {var source:vec3f;if((post.flags&${POST_EXACT_TEXEL}u)!=0u){source=textureLoad(hdr,vec2i(v.pos.xy),0).rgb;}else{source=textureSampleLevel(hdr,smp,v.uv,0).rgb;}let c=toneLinear(source,post.exposure);if(post.gamma!=0u){return vec4f(srgb(c),1);}return vec4f(c,1);}
`;
export const composeWGSL=postCommon+exposureWGSL+/* wgsl */`
@group(0) @binding(0) var hdr:texture_2d<f32>;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var<uniform> post:Post;
@group(0) @binding(3) var aoMap:texture_2d<f32>;
@group(0) @binding(4) var bloomMap:texture_2d<f32>;
@group(0) @binding(5) var streakMap:texture_2d<f32>;
@group(0) @binding(6) var flareMap:texture_2d<f32>;
@group(0) @binding(7) var depth:texture_depth_2d;
@group(0) @binding(8) var<storage,read> eye:Eye;
@group(0) @binding(9) var lutMap:texture_3d<f32>;
@group(0) @binding(10) var giMap:texture_2d<f32>;
@group(0) @binding(11) var volumeMap:texture_2d<f32>;
${toneWGSL}
${lutWGSL}
fn ambientOcclusion(uv:vec2f)->f32 {
 let d=textureLoad(depth,pixel(uv,textureDimensions(depth)),0);if(d>=1.0){return 1.0;}
 let z=viewZ(d,post.projection);
 if(abs(post.options.x) < 6.0){
  let s=textureSampleLevel(aoMap,smp,uv,0).rg;
  let edge=1.0-smoothstep(.02,.12,abs(s.y-z)/max(z,.1));
  return mix(1.0,s.x,post.effects.y*edge);
 }
 let dims=textureDimensions(aoMap);let pos=uv*vec2f(dims)-.5;let q=vec2i(floor(pos));let frac=fract(pos);
 var sum=0.0;var weights=0.0;
 for(var y=0i;y<2i;y++){for(var x=0i;x<2i;x++){
  let s=textureLoad(aoMap,clamp(q+vec2i(x,y),vec2i(0),vec2i(dims)-vec2i(1)),0).rg;
  let w=select(1.0-frac.x,frac.x,x==1i)*select(1.0-frac.y,frac.y,y==1i)*select(0.0,1.0/(1.0+abs(s.y-z)*16.0/max(z,.1)),s.y>0.0);
  sum+=s.x*w;weights+=w;
 }}
 return mix(1.0,select(1.0,sum/max(weights,.00001),weights>.00001),post.effects.y);
}
fn depthAwareRadiance(radianceMap:texture_2d<f32>,uv:vec2f,allowSky:bool)->vec3f {
 let d=textureLoad(depth,pixel(uv,textureDimensions(depth)),0);if(d>=1.0&&!allowSky){return vec3f(0.0);}
 let z=min(viewZ(d,post.projection),65504.0);let dims=textureDimensions(radianceMap);let pos=uv*vec2f(dims)-.5;let q=vec2i(floor(pos));let f=fract(pos);var sum=vec3f(0.0);var weight=0.0;
 for(var y=0i;y<2i;y++){for(var x=0i;x<2i;x++){
  let s=textureLoad(radianceMap,clamp(q+vec2i(x,y),vec2i(0),vec2i(dims)-vec2i(1)),0);
  let w=select(1.0-f.x,f.x,x==1i)*select(1.0-f.y,f.y,y==1i)*(1.0-smoothstep(.02,.12,abs(s.a-z)/max(z,.1)))*select(0.0,1.0,s.a>0.0);
  sum+=s.rgb*w;weight+=w;
 }}return sum/max(weight,.25);
}
fn ghost(uv:vec2f,center:vec2f,radius:f32)->f32 {
 let delta=(uv-center)*vec2f(post.projection.w/post.projection.z,1);let d=length(delta)/radius;
 return pow(max(1.0-d,0.0),2.0);
}
@fragment fn fs(v:Out)->@location(0) vec4f {
 var c=max(textureSampleLevel(hdr,smp,v.uv,0).rgb,vec3f(0));
 if((post.flags&1u)!=0u){c*=ambientOcclusion(v.uv);}
 if((post.flags&${GI_FLAG}u)!=0u){
  let bounce=depthAwareRadiance(giMap,v.uv,false)*post.gi.y;
  if(post.gi.w>0.5){let visible=clamp(bounce,vec3f(0),vec3f(1));return vec4f(select(visible,srgb(visible),post.gamma!=0u),1);}
  c+=bounce;
 }
 if((post.flags&${VOLUME_FLAG}u)!=0u){c+=depthAwareRadiance(volumeMap,v.uv,true);}
 if((post.flags&2u)!=0u){let b=textureSampleLevel(bloomMap,smp,v.uv,0).rgb;if(post.lens.w>.5){c=mix(c,b,clamp(post.effects.w,0.0,1.0));}else{c+=b*post.effects.w;}}
 if((post.flags&4u)!=0u){c+=textureSampleLevel(streakMap,smp,v.uv,0).rgb*post.lens.x;}
 if((post.flags&8u)!=0u){let visibility=textureLoad(flareMap,vec2i(0),0).r;if(visibility>0.0){let source=post.flare.xy;let axis=vec2f(.5)-source;
  let flare=ghost(v.uv,source,.065)*.5+ghost(v.uv,source+axis*1.55,.09)*.23+ghost(v.uv,source+axis*2.25,.045)*.15;
  c+=post.flareColor.rgb*(post.flare.w*visibility*flare);}
 }
 if((post.flags&16u)!=0u){c*=1.0-post.lens.z*smoothstep(.18,.72,length(v.uv-.5));}
 if(post.options.z==1.0){c=vec3f(ambientOcclusion(v.uv));}else if(post.options.z==2.0){c=textureSampleLevel(bloomMap,smp,v.uv,0).rgb;}else if(post.options.z==3.0){c=textureSampleLevel(streakMap,smp,v.uv,0).rgb;}
 let linear=toneLinear(c,effectiveExposure(eye,post));
 if((post.flags&128u)!=0u){let color=lookupLUT(lutMap,smp,srgb(linear),post.lutMin.xyz,post.lutScale.xyz,post.lutMin.w);if(post.gamma!=0u){return vec4f(color,1);}return vec4f(fromSRGB(color),1);}
 if(post.gamma!=0u){return vec4f(srgb(linear),1);}return vec4f(linear,1);
}`;
