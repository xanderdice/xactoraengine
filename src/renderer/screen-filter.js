// Original spatial filter: contrast-adaptive directional AA (FXAA-style),
// and bounded local sharpening. Not NVIDIA FXAA or AMD CAS reference code.
import { postCommon } from './postprocessing-shaders.js';
export const SCREEN_AA=256,SCREEN_SHARP=512,SCREEN_HIGH=1024;
export const SCREEN_FLAGS=SCREEN_AA|SCREEN_SHARP|SCREEN_HIGH;
export function screenFlags(aa,sharpen,active=true){
 if(!active)return 0;
 const a=aa?.enabled&&aa.intensity>0,s=sharpen.enabled&&sharpen.intensity>0;
 return (a?SCREEN_AA:0)|(s?SCREEN_SHARP:0)|(a&&aa.quality==='high'?SCREEN_HIGH:0);
}
export const screenWGSL=postCommon+/* wgsl */`
@group(0) @binding(0) var imageMap:texture_2d<f32>;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var<uniform> post:Post;
fn sampleColor(uv:vec2f)->vec3f {return textureSampleLevel(imageMap,smp,uv,0).rgb;}
fn luma(c:vec3f)->f32 {
 let perceptual=select(sqrt(max(c,vec3f(0))),c,post.gamma!=0u);
 return dot(perceptual,vec3f(.299,.587,.114));
}
@fragment fn fs(v:Out)->@location(0) vec4f {
 let uv=v.uv;let px=1.0/vec2f(textureDimensions(imageMap));
 let c=sampleColor(uv);
 let nw=sampleColor(uv+px*vec2f(-1,-1));let ne=sampleColor(uv+px*vec2f(1,-1));
 let sw=sampleColor(uv+px*vec2f(-1,1));let se=sampleColor(uv+px*vec2f(1,1));
 let mc=luma(c);let a=luma(nw);let b=luma(ne);let e=luma(sw);let f=luma(se);
 let lo=min(mc,min(min(a,b),min(e,f)));let hi=max(mc,max(max(a,b),max(e,f)));
 let contrast=hi-lo;var result=c;
 if((post.flags&256u)!=0u&&contrast>=max(.035,hi*.125)){
  let grad=vec2f((a+b)-(e+f),(b+f)-(a+e));
  let denom=max(abs(grad.x),abs(grad.y));
  if(denom>.0001){
   let axis=grad/denom*px;
   let nearColor=(sampleColor(uv-axis*.5)+sampleColor(uv+axis*.5))*.5;
   var filtered=nearColor;
   if((post.flags&1024u)!=0u){
    let wide=nearColor*.5+(sampleColor(uv-axis*1.5)+sampleColor(uv+axis*1.5))*.25;
    let l=luma(wide);if(l>=lo&&l<=hi){filtered=wide;}
   }
   result=mix(c,filtered,post.options.w);
  }
 }
 if((post.flags&512u)!=0u){
  // Reuse neighborhood, attenuate sharpening at hard edges and clamp to local extrema.
  let mean=(nw+ne+sw+se)*.25;
  let gain=post.lutScale.w*.65*(1.0-smoothstep(.12,.65,contrast));
  let lower=min(c,min(min(nw,ne),min(sw,se)));let upper=max(c,max(max(nw,ne),max(sw,se)));
  result=clamp(result+(result-mean)*gain,lower,upper);
 }
 return vec4f(clamp(result,vec3f(0),vec3f(1)),1);
}`;
