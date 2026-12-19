import { TemporalAA } from './temporal-aa.js';
import {fitsTrackedBudget,resolveQualityPreset} from '../gpu/resource-policy.js';
import { screenFlags, SCREEN_FLAGS, SCREEN_AA, SCREEN_SHARP, screenWGSL } from './screen-filter.js';
import { buf, makeGroup } from '../gpu/bindings.js';
import { volumeWGSL, volumeDefaults, volumeQuality, packVolume, VOLUME_BYTES } from './volumetric.js';
import { lutWGSL, postCommon, giWGSL, GI_FLAG, VOLUME_FLAG, POST_UNIFORM_BYTES, aoWGSL, brightWGSL, blurWGSL, visibilityWGSL, composeWGSL, basePostWGSL, adaptWGSL, POST_EXACT_TEXEL } from './postprocessing-shaders.js';
import { ColorLUT, uploadLUT, parseCube } from './color-lut.js';
import { half } from './environment.js';
import { POST_PRESETS, applyPostPreset, streakStride, GI_PROFILES, giFields } from './post-presets.js';
// Optional pipelines are initialized sequentially: every validation scope is
// drained before opening the next one, and a failure leaves other effects intact.
async function optionalPipeline(device,create){
 let pipeline,error=null;
 device.pushErrorScope?.('validation');
 try{pipeline=await create();}
 catch(e){error=e;}
 finally{const validation=await device.popErrorScope?.();if(validation&&!error)error=validation;}
 return {pipeline,error:error?String(error.message??error):null};
}
const COMPOSE_FLAGS=255|GI_FLAG|VOLUME_FLAG;
const modes={linear:0,none:0,reinhard:1,aces:2,neutral:3,agx:4};
const clamp=(v,min,max,fallback=min)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
export function postDimensions(width,height,divisor){return [Math.max(1,Math.ceil(width/divisor)),Math.max(1,Math.ceil(height/divisor))];}
export function projectFlare(vp,position,directional=false){
 const [x,y,z]=position,w=directional?0:1;
 const clip=[0,1,2,3].map(i=>vp[i]*x+vp[i+4]*y+vp[i+8]*z+vp[i+12]*w);
 if(!(clip[3]>1e-5))return null;
 const u=clip[0]/clip[3]*.5+.5,v=.5-clip[1]/clip[3]*.5,d=directional?1:clip[2]/clip[3];
 if(u<0||u>1||v<0||v>1||d<0||d>1)return null;
 return [u,v,d];
}
export class PostProcessing {
 constructor(renderer){this.r=renderer;this.device=renderer.device;this.resources=renderer.resources;this.enabled=true;
  this.ao={enabled:false,mode:'ssao',quality:'low',radius:1,strength:.65};
  this.volumeAuthored=volumeDefaults;this.volume=volumeQuality(volumeDefaults,renderer.resourcePolicy);this.volumeData=new ArrayBuffer(VOLUME_BYTES);
  this.gi=Object.fromEntries(Object.entries(giFields).map(([key,d])=>[key,d.value]));
  this.bloom={enabled:false,mode:'classic',threshold:1,intensity:.18,quality:'low'};
  this.streak={enabled:false,intensity:.16,length:5,quality:'low',threshold:1.2};
  this.flare={enabled:false,hdr:true,intensity:.75};
  this.vignette={enabled:false,intensity:.2};this.autoExposure={enabled:false};this.grading={enabled:false};this.aa={enabled:false,mode:'spatial'};this.temporal=new TemporalAA(renderer);this.temporalPass=this.pass.bind(this);this.sharpen={enabled:false};this.lut=new ColorLUT(this.device,this.resources);applyPostPreset(this,'performance');this.lastAdaptTime=null;this.lastAdaptCamera=null;this.debug='none';this.targets=new Map();this.groups={};this.flags=0;this.drawCalls=0;
  this.available=false;this.postBytes=0;this.lastUniform=null;this.data=new ArrayBuffer(POST_UNIFORM_BYTES);this.f=new Float32Array(this.data);this.u=new Uint32Array(this.data);
 }
 preset(name,effect=null){applyPostPreset(this,name,effect);return this;}
 configureGI(settings){this.gi={...settings};this.refreshGI();}
 refreshGI(){const preset=resolveQualityPreset(this.gi.qualityPreset,this.r.resourcePolicy);if(preset!=='manual')Object.assign(this.gi,GI_PROFILES[preset]);}
 configureVolume(settings){this.volumeAuthored={...settings};this.refreshVolume();}
 refreshVolume(){this.volume=volumeQuality(this.volumeAuthored,this.r.resourcePolicy);}
 refreshPresets(){this.refreshGI();this.refreshVolume();for(const key of Object.keys(POST_PRESETS.performance)){const preset=this[key].preset;if(preset==='global'||preset==='auto')applyPostPreset(this,preset,key);}}
 async init(module){
  const d=this.device,r=this.resources;this.compileModule=module;this.buffer=r.buffer('post uniforms',POST_UNIFORM_BYTES,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);this.sampler=d.createSampler({magFilter:'linear',minFilter:'linear'});
  const pipeline=(m,entryPoint='fs',format='rgba16float')=>d.createRenderPipelineAsync({layout:'auto',vertex:{module:m,entryPoint:'vs'},fragment:{module:m,entryPoint,targets:[{format}]},primitive:{topology:'triangle-list'}});
  this.basePipeline=await pipeline(await module(basePostWGSL,'Base HDR tone mapping'),'fs',this.r.format);
  let error=null;d.pushErrorScope?.('validation');
  try{
   const [ao,bright,blur,visibility,compose]=await Promise.all([[aoWGSL,'SSAO'],[brightWGSL,'HDR bloom extract'],[blurWGSL,'HDR blur'],[visibilityWGSL,'Lens flare visibility'],[composeWGSL,'HDR composition']].map(([code,label])=>module(code,label)));
   [this.aoPipeline,this.brightPipeline,this.horizontalPipeline,this.verticalPipeline,this.streakSeedPipeline,this.streakPipeline,this.visibilityPipeline,this.composePipeline]=await Promise.all([pipeline(ao,'fs','rg16float'),pipeline(bright),pipeline(blur,'horizontal'),pipeline(blur,'vertical'),pipeline(blur,'streakSeed'),pipeline(blur,'streak'),pipeline(visibility),pipeline(compose,'fs',this.r.format)]);
   const adaptation=await module(adaptWGSL,'GPU eye adaptation');this.adaptPipeline=await d.createComputePipelineAsync({layout:'auto',compute:{module:adaptation,entryPoint:'adapt'}});
  }catch(e){error=e;}
  finally{const validation=await d.popErrorScope?.();if(validation&&!error)error=validation;}
  this.available=!error;this.error=error?String(error.message??error):null;
  if(error){console.warn('Optional postprocessing unavailable; base HDR remains active:',this.error);return;}
  this.eye=r.buffer('post exposure state',16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC,new Float32Array([1,1,.18,0]));
  this.black=r.texture('post fallback',{size:[1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST},8);d.queue.writeTexture({texture:this.black},new Uint16Array(4),{bytesPerRow:8},[1,1,1]);this.blackView=this.black.createView();this.lut.init();
  // Each optional pipeline has its own diagnostic and fallback.
  const gi=await optionalPipeline(d,async()=>pipeline(await module(giWGSL,'Screen-space diffuse GI')));
  this.giPipeline=gi.pipeline;
  this.giSupported=gi.error===null;
  this.giError=gi.error;
  if(gi.error)console.warn('Optional screen-space GI unavailable:',gi.error);

  const volume=await optionalPipeline(d,async()=>pipeline(await module(volumeWGSL,'Volumetric lighting')));
  this.volumePipeline=volume.pipeline;
  this.volumeSupported=volume.error===null;
  this.volumeError=volume.error;
  if(volume.error)console.warn('Optional volumetric lighting unavailable:',volume.error);

  const screen=await optionalPipeline(d,async()=>pipeline(await module(screenWGSL,'Spatial AA and sharpening'),'fs',this.r.format));
  this.screenPipeline=screen.pipeline;
  this.screenSupported=screen.error===null;
  this.screenError=screen.error;
  if(screen.error)console.warn('Optional spatial filter unavailable:',screen.error);
  await this.temporal.init(module);
 }
 target(name,w,h,format='rgba16float'){
  const existing=this.targets.get(name);
  if(existing?.w===w&&existing.h===h&&existing.format===format)return existing;
  if(existing){this.resources.release(existing.texture);this.targets.delete(name);this.dirty=true;}
  const bytes=w*h*(format==='rgba16float'?8:4);
  const texture=this.resources.texture('post '+name,{size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC},bytes);
  try{
   const target={texture,view:texture.createView(),w,h,format,bytes};
   this.targets.set(name,target);this.dirty=true;return target;
  }catch(error){this.resources.release(texture);throw error;}
 }
 chooseFlare(camera){
  const r=this.r,m=camera.transform.update(),eye=[m[12],m[13],m[14]];let best=null;
  const candidate=(position,directional,color,strength)=>{if(!(strength>0)||best&&best.strength>=strength)return;const projected=projectFlare(r.vp,position,directional);if(projected)best={projected,color,strength,directional};};
  if(this.flare.hdr&&r.environment.skyVisible&&r.environment.dominantSource){const s=r.environment.dominantSource;candidate(s.direction,true,s.color,s.strength*(r.environment.backgroundIntensity??r.environment.intensity));}
  for(const light of r.world.query('light')){
   if(!light.lensFlare||!(light.intensity>0))continue;
   const mat=light.actant.transform.update(),dir=light.direction||[mat[8],mat[9],mat[10]],strength=clamp(light.flareIntensity,0,10,1),color=light.color||[1,1,1];
   if(light.type==='directional'){candidate(dir.map(x=>-x),true,color,strength);continue;}
   if(light.type!=='spot'&&light.type!=='point')continue;
   const pos=[mat[12],mat[13],mat[14]],toward=eye.map((x,i)=>x-pos[i]),len=Math.hypot(...toward);if(len<=.001)continue;
   if(light.type==='spot'){const dl=Math.hypot(...dir);if(!dl||toward.reduce((s,x,i)=>s+x*dir[i],0)/(len*dl)<Math.cos((light.outerAngle??35)*Math.PI/180))continue;}
   const bias=Math.min(len*.5,clamp(light.flareRadius,0,10,0));candidate(pos.map((x,i)=>x+toward[i]*bias/len),false,color,strength);
  }return best;
 }
 prepareTemporal(camera,target=null){this.temporal.prepare(camera,this.aa,this.available&&this.enabled&&!this.r.lod?.debug&&this.debug==='none'&&!(this.gi.enabled&&this.gi.debug),target);}
 prepare(camera,timing=null,target=null){
  const r=this.r,d=this.device,c=camera.getComponent('camera'),active=this.available&&this.enabled&&!r.lod?.debug;
  const ao=active&&this.ao.enabled&&this.ao.strength>0,bloom=active&&this.bloom.enabled&&this.bloom.intensity>0,streak=active&&this.streak.enabled&&this.streak.intensity>0;
  const giRequested=active&&this.gi.enabled&&this.gi.intensity>0;
  const [giW,giH]=giRequested?postDimensions(r.width,r.height,this.gi.resolutionDivisor):[0,0];
  const previousGI=this.targets.get('gi'),giAdditional=previousGI?.w===giW&&previousGI?.h===giH?0:giW*giH*8;
  this.giBudgetDenied=!!(giRequested&&!fitsTrackedBudget(this.resources,r.resourcePolicy,giAdditional));
  const gi=giRequested&&this.giSupported&&!this.giBudgetDenied;
  const volumeRequested=active&&this.volume.enabled&&this.volume.intensity>0&&(r.atmosphereMedium?.density??this.volume.density)>0&&this.volumeSupported;
  const [volumeW,volumeH]=volumeRequested?postDimensions(r.width,r.height,this.volume.resolutionDivisor):[0,0];
  const previousVolume=this.targets.get('volume'),volumeAdditional=(previousVolume?.w===volumeW&&previousVolume?.h===volumeH?0:volumeW*volumeH*8)+(this.volumeBuffer?0:VOLUME_BYTES);
  this.volumeBudgetDenied=!!(volumeRequested&&!fitsTrackedBudget(this.resources,r.resourcePolicy,volumeAdditional+(gi?giAdditional:0)));
  const volume=!!(volumeRequested&&!this.volumeBudgetDenied&&packVolume(this.volumeData,r,this.volume));
  if(volume){if(!this.volumeBuffer){this.volumeBuffer=this.resources.buffer('volume uniforms',VOLUME_BYTES,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);this.dirty=true;}d.queue.writeBuffer(this.volumeBuffer,0,this.volumeData);}
  else if(this.volumeBuffer){this.resources.release(this.volumeBuffer);this.volumeBuffer=null;this.dirty=true;}
  const source=active&&this.flare.enabled&&this.flare.intensity>0?this.chooseFlare(camera):null;
  const vignette=active&&this.vignette.enabled&&this.vignette.intensity>0,adapt=active&&this.autoExposure.enabled,grading=active&&this.grading.enabled&&this.grading.intensity>0;
  const useLut=active&&this.lut.enabled&&this.lut.intensity>0;const lut=this.available?this.lut.prepare(useLut):null;
  const now=performance.now(),reset=adapt&&(this.lastAdaptTime===null||this.lastAdaptCamera!==camera);
  const dt=adapt?(timing?timing.deltaTime:(reset?1/60:clamp((now-this.lastAdaptTime)/1000,0,.1))):0;
  if(!Number.isFinite(dt)||dt<0)throw Error('Invalid auto-exposure presentation delta');
  if(reset)d.queue.writeBuffer(this.eye,0,new Float32Array([1,1,.18,0]));
  this.lastAdaptTime=adapt?now:null;this.lastAdaptCamera=adapt?camera:null;
  this.flags=Number(ao)|Number(bloom)*2|Number(streak)*4|Number(!!source)*8|Number(vignette)*16|Number(adapt)*32|Number(grading)*64|Number(useLut)*128|Number(gi)*GI_FLAG|Number(volume)*VOLUME_FLAG|screenFlags(this.temporal.active?null:this.aa,this.sharpen,active&&this.screenSupported&&this.debug==='none'&&!(gi&&this.gi.debug));this.drawCalls=0;this.dispatches=0;
  this.depthNeeded=!!(ao||source||gi||volume||this.temporal.active);const aoDiv=this.ao.quality==='high'?2:4,divisor=this.bloom.quality==='high'?2:4;
  const streakDiv=this.streak.quality==='high'?2:4;const sourceWidth=this.temporal.active?this.temporal.width:r.width,sourceHeight=this.temporal.active?this.temporal.height:r.height;
  const resourceKey=`${sourceWidth}:${sourceHeight}:${this.flags&(15|GI_FLAG|VOLUME_FLAG|SCREEN_FLAGS)}:${r.width}:${r.height}:${aoDiv}:${divisor}:${streakDiv}:${gi?this.gi.resolutionDivisor:0}:${volume?this.volume.resolutionDivisor:0}`;
  if(this.resourceKey!==resourceKey){
   this.resourceKey=null; // a partially rebuilt target set must never be treated as complete
   const wanted=new Set(),add=(name,w,h,format)=>{wanted.add(name);return this.target(name,w,h,format);};
   if(ao)add('ao',...postDimensions(r.width,r.height,aoDiv),'rg16float');
   if(gi)add('gi',giW,giH);
   if(volume)add('volume',volumeW,volumeH);
   if(bloom){const size=postDimensions(r.width,r.height,divisor);add('bright',...size);add('blur',...size);}
   if(streak){const size=postDimensions(r.width,r.height,streakDiv);if(!bloom||streakDiv!==divisor)add('streakScratch',...size);add('streak',...size);}
   if(source)add('visibility',1,1);
   if(this.flags&SCREEN_FLAGS)add('screen',sourceWidth,sourceHeight,r.format);
   for(const [name,t] of this.targets)if(!wanted.has(name)){this.resources.release(t.texture);this.targets.delete(name);this.dirty=true;}
   this.postBytes=[...this.targets.values()].reduce((n,t)=>n+t.bytes,0);
   this.resourceKey=resourceKey;
  }
  this.f[0]=clamp(r.exposure,.001,100,1)*(adapt?2**clamp(this.autoExposure.compensation,-4,4,0):1);this.u[1]=modes[r.tonemap]??3;this.u[2]=Number(!r.format.endsWith('-srgb'));const sameSize=!!(this.flags&SCREEN_FLAGS)||(target?target.width===sourceWidth&&target.height===sourceHeight:r.canvas?.width===sourceWidth&&r.canvas?.height===sourceHeight);
  this.exactTexelActive=this.exactTexel!==false&&sameSize&&!(this.flags&COMPOSE_FLAGS);
  this.u[3]=this.flags|(this.exactTexelActive?POST_EXACT_TEXEL:0);
  this.f.set([c.near??.1,c.far??1000,r.proj[0],r.proj[5]],4);
  this.f.set([clamp(this.ao.radius,.01,100,1),clamp(this.ao.strength,0,1,.65),clamp(this.bloom.threshold,.001,100,1),clamp(this.bloom.intensity,0,2,.18)],8);
  this.f.set([clamp(this.streak.intensity,0,2,.16),streakStride(this.streak.length),clamp(this.vignette.intensity,0,1,.2),Number(bloom&&this.bloom.mode==='physical')],12);
  this.f.set(source?[...source.projected,clamp(this.flare.intensity,0,5,.75)*source.strength]:[0,0,1,0],16);
  this.f.set(source?[...source.color,Number(source.directional)]:[0,0,0,0],20);
  this.f.set([(this.ao.quality==='low'?4:this.ao.quality==='medium'?6:8)*(this.ao.mode==='horizon'?-1:1),divisor,this.debug==='ao'&&ao?1:this.debug==='bloom'&&bloom?2:this.debug==='streak'&&streak?3:0,clamp(this.aa.intensity,0,1,.8)],24);
  const min=clamp(this.autoExposure.min,.01,32,.25),max=clamp(this.autoExposure.max,min,64,Math.max(min,4));
  this.f.set([clamp(this.autoExposure.key,.02,.8,.18),min,max,clamp(this.autoExposure.speedUp,.05,20,1.2)],28);
  this.f.set([clamp(this.grading.contrast,.5,2,1),clamp(this.grading.saturation,0,2,1),clamp(this.grading.intensity,0,1,1),clamp(this.autoExposure.speedDown,.05,20,3)],32);
  this.f.set([clamp(this.bloom.radius,.7,1.5,1.4),clamp(this.streak.threshold,.01,100,1.2),streakDiv,dt],36);
  this.f.set([...(lut?.min??[0,0,0]),clamp(this.lut.intensity,0,1,.65)],40);
  this.f.set(lut?lut.max.map((v,i)=>1/(v-lut.min[i])):[1,1,1],44);
  this.f[47]=clamp(this.sharpen.intensity,0,1,.3);
  this.f.set([this.gi.radius,this.gi.intensity,this.gi.samples,Number(gi&&this.gi.debug)],48);
  if(!this.lastUniform||this.u.some((v,i)=>v!==this.lastUniform[i])){d.queue.writeBuffer(this.buffer,0,this.data);if(this.lastUniform)this.lastUniform.set(this.u);else this.lastUniform=this.u.slice();}
  const hdrView=this.temporal.outputView??r.hdrView;
  const changed=this.depthView!==r.depthView||this.rawHDRView!==r.hdrView||this.boundHistory!==this.temporal.history||this.dirty||this.boundFlags!==this.flags||this.lutView!==lut?.view||volume&&(this.volumeShadowView!==r.shadows.arrayView||this.volumeLightBuffer!==r.lightBuffer);
  if(changed){this.groupCache?.clear();this.depthView=r.depthView;this.rawHDRView=r.hdrView;this.boundHistory=this.temporal.history;this.dirty=false;this.boundFlags=this.flags;this.lutView=lut?.view;}
  this.groupCache??=new Map();
  const cached=this.groupCache.get(hdrView);
  if(cached)this.groups=cached;
  else{
   const view=name=>this.targets.get(name)?.view??this.blackView,uniform=buf(this.buffer),s=this.sampler,g=this.groups={};
   g.base=makeGroup(d,this.basePipeline,0,[hdrView,s,uniform]);
   if(ao)g.ao=makeGroup(d,this.aoPipeline,0,[r.depthView,uniform]);
   if(gi)g.gi=makeGroup(d,this.giPipeline,0,[r.depthView,r.hdrView,uniform]);
   if(volume){this.volumeShadowView=r.shadows.arrayView;this.volumeLightBuffer=r.lightBuffer;g.volume=makeGroup(d,this.volumePipeline,0,[r.depthView,uniform,buf(this.volumeBuffer),buf(r.cameraBuffer),buf(r.lightBuffer),buf(r.shadows.uniform),r.shadows.arrayView,r.shadows.sampler]);}
   else{this.volumeShadowView=null;this.volumeLightBuffer=null;}
   if(adapt)g.adapt=makeGroup(d,this.adaptPipeline,0,[hdrView,uniform,buf(this.eye)]);
   if(bloom)g.bright=makeGroup(d,this.brightPipeline,0,[hdrView,s,uniform,buf(this.eye)]);
   if(bloom){g.horizontal=makeGroup(d,this.horizontalPipeline,0,[view('bright'),s,uniform]);g.vertical=makeGroup(d,this.verticalPipeline,0,[view('blur'),s,uniform]);}
   if(streak){g.streakSeed=makeGroup(d,this.streakSeedPipeline,0,[hdrView,s,uniform,buf(this.eye)]);g.streak=makeGroup(d,this.streakPipeline,0,[view(this.targets.has('streakScratch')?'streakScratch':'blur'),s,uniform]);}
   if(source)g.visibility=makeGroup(d,this.visibilityPipeline,0,[r.depthView,uniform]);
   if(this.flags&COMPOSE_FLAGS)g.compose=makeGroup(d,this.composePipeline,0,[hdrView,s,uniform,view('ao'),bloom?view('bright'):this.blackView,view('streak'),view('visibility'),r.depthView,buf(this.eye),lut.view,view('gi'),view('volume')]);
   if(this.flags&SCREEN_FLAGS)g.screen=makeGroup(d,this.screenPipeline,0,[view('screen'),s,uniform]);
   this.groupCache.set(hdrView,g);
  }
 }
 get hasPasses(){return this.temporal.active||!!(this.flags&(47|GI_FLAG|VOLUME_FLAG));}
 pass(encoder,label,pipeline,group,view){const p=encoder.beginRenderPass({label,colorAttachments:[{view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]});p.setPipeline(pipeline);p.setBindGroup(0,group);p.draw(3);p.end();this.drawCalls++;}
 render(encoder){const t=this.targets,g=this.groups;const run=(label,name,pipeline,group)=>this.pass(encoder,label,pipeline,group,t.get(name).view);
  if(this.temporal.active)this.temporal.render(encoder,this.temporalPass);
  if(this.flags&32){const p=encoder.beginComputePass({label:'GPU eye adaptation'});p.setPipeline(this.adaptPipeline);p.setBindGroup(0,g.adapt);p.dispatchWorkgroups(1);p.end();this.dispatches++;}
  if(this.flags&GI_FLAG)run('Screen-space diffuse GI','gi',this.giPipeline,g.gi);
  if(this.flags&VOLUME_FLAG)run('Volumetric lighting','volume',this.volumePipeline,g.volume);
  if(this.flags&1)run(this.ao.mode==='horizon'?'Horizon AO reduced resolution':'SSAO reduced resolution','ao',this.aoPipeline,g.ao);
  if(this.flags&4){run('Anamorphic dense seed',t.has('streakScratch')?'streakScratch':'blur',this.streakSeedPipeline,g.streakSeed);run('Anamorphic streak','streak',this.streakPipeline,g.streak);}
  if(this.flags&2)run('HDR bloom extraction','bright',this.brightPipeline,g.bright);
  if(this.flags&2){run('Bloom horizontal','blur',this.horizontalPipeline,g.horizontal);run('Bloom vertical','bright',this.verticalPipeline,g.vertical);}
  if(this.flags&8)run('Lens flare visibility','visibility',this.visibilityPipeline,g.visibility);
 }
 present(encoder,outputView=null){
  const output=outputView??this.r.context.getCurrentTexture().createView(),compose=!!(this.flags&COMPOSE_FLAGS),screen=!!(this.flags&SCREEN_FLAGS);
  this.pass(encoder,compose?'Tone mapping + composition':'Tone mapping',compose?this.composePipeline:this.basePipeline,compose?this.groups.compose:this.groups.base,screen?this.targets.get('screen').view:output);
  if(screen)this.pass(encoder,'Spatial AA + sharpening',this.screenPipeline,this.groups.screen,output);
  this.r.gizmos?.encode(encoder,output);
 }
 stats(){return {...this.temporal.stats(),postFlags:this.flags,volumeActive:!!(this.flags&VOLUME_FLAG),volumeSupported:!!this.volumeSupported,volumeError:this.volumeError??null,volumeBudgetDenied:!!this.volumeBudgetDenied,volumeBytes:(this.targets.get('volume')?.bytes??0)+(this.volumeBuffer?VOLUME_BYTES:0),volumeSteps:this.flags&VOLUME_FLAG?this.volume.steps:0,giActive:!!(this.flags&GI_FLAG),giSupported:!!this.giSupported,giError:this.giError??null,giBudgetDenied:!!this.giBudgetDenied,giBytes:this.targets.get('gi')?.bytes??0,giSamples:this.flags&GI_FLAG?this.gi.samples:0,postExactTexel:this.exactTexelActive??false,aoMode:this.flags&1?(this.ao.mode==='horizon'?'horizon':'ssao'):null,aaActive:this.temporal.active||!!(this.flags&SCREEN_AA),sharpenActive:!!(this.flags&SCREEN_SHARP),screenBytes:this.targets.get('screen')?.bytes??0,screenSupported:!!this.screenSupported,screenError:this.screenError??null,postDrawCalls:this.drawCalls,postDispatches:this.dispatches??0,autoExposureActive:!!(this.flags&32),postBytes:this.postBytes+this.lut.bytes+this.temporal.bytes,lutActive:!!(this.flags&128),lutBytes:this.lut.bytes,lutSize:this.lut.active?.size??0,postTargets:this.targets.size,postSupported:this.available,postError:this.error??null};}
 async readExposure(){if(!this.eye)return null;const staging=this.resources.buffer('exposure audit staging',16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);try{const enc=this.device.createCommandEncoder();enc.copyBufferToBuffer(this.eye,0,staging,0,16);this.device.queue.submit([enc.finish()]);await staging.mapAsync(GPUMapMode.READ);const [value,target,luminance]=new Float32Array(staging.getMappedRange());staging.unmap();return {value,target,luminance};}finally{this.resources.release(staging);}}
 // Synthetic screen-space audit, independent of the live camera and uniforms.
 async auditScreen(){
  if(!this.screenSupported)throw Error(this.screenError||'Filtro espacial no disponible');
  const d=this.device,r=this.resources,w=32,h=24,row=256,owned=[];
  const texture=(label,usage)=>{const t=r.texture(label,{size:[w,h],format:this.r.format,usage},w*h*4);owned.push(t);return t;};
  const buffer=(label,size,usage)=>{const b=r.buffer(label,size,usage);owned.push(b);return b;};
  try{
   const source=texture('screen audit input',GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST),output=texture('screen audit output',GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC);
   const uniform=buffer('screen audit uniforms',POST_UNIFORM_BYTES,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),staging=buffer('screen audit readback',row*h,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
   const bytes=new Uint8Array(w*h*4);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const value=y<4?96:x<16?(x>3+Math.floor((y-4)/2)?255:0):[80,120,200,120][x%4];
    bytes.set([value,value,value,255],(y*w+x)*4);
   }
   d.queue.writeTexture({texture:source},bytes,{bytesPerRow:w*4},[w,h]);
   const group=makeGroup(d,this.screenPipeline,0,[source.createView(),this.sampler,buf(uniform)]),data=new ArrayBuffer(POST_UNIFORM_BYTES),u=new Uint32Array(data),f=new Float32Array(data);
   u[2]=Number(!this.r.format.endsWith('-srgb'));f[27]=1;f[47]=1;
   const run=async(flags)=>{
    u[3]=flags;d.queue.writeBuffer(uniform,0,data);const enc=d.createCommandEncoder(),previous=this.drawCalls;
    this.pass(enc,'Screen filter audit',this.screenPipeline,group,output.createView());this.drawCalls=previous;
    enc.copyTextureToBuffer({texture:output},{buffer:staging,bytesPerRow:row},[w,h]);d.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);let changed=0,flatMaxDelta=0,smoothed=0;
    try{const src=new Uint8Array(staging.getMappedRange());for(let y=0;y<h;y++)for(let x=0;x<w;x++){
     const v=src[y*row+x*4],original=bytes[(y*w+x)*4],delta=Math.abs(v-original);
     if(delta>1)changed++;if(y<2)flatMaxDelta=Math.max(flatMaxDelta,delta);
     if(x<15&&y>5&&(original===0||original===255)&&v>1&&v<254)smoothed++;
    }}finally{staging.unmap();}
    return {changedPixels:changed,flatMaxDelta,smoothedPixels:smoothed};
   };
   const off=await run(0),aa=await run(SCREEN_AA),sharpen=await run(SCREEN_SHARP),both=await run(SCREEN_AA|SCREEN_SHARP);
   if(off.changedPixels||!aa.smoothedPixels||!sharpen.changedPixels||!both.changedPixels||[off,aa,sharpen,both].some(v=>v.flatMaxDelta>1))throw Error('Screen GPU: resultados inesperados '+JSON.stringify({off,aa,sharpen,both}));
   return {width:w,height:h,off,aa,sharpen,both};
  }finally{for(const item of owned)r.release(item);}
 }
 // Isolated GPU check using the same LUT lookup as composition, including trilinear interpolation.
 async auditLUT(){
  if(!this.available)throw Error('Postprocessing no disponible');
  const d=this.device,r=this.resources;let lut,output;
  try{
   if(!this.lutAuditPipeline){const module=await this.compileModule(postCommon+lutWGSL+`
@group(0) @binding(0) var map3d:texture_3d<f32>;
@group(0) @binding(1) var smp:sampler;
@fragment fn fs(v:Out)->@location(0) vec4f {
 let intensity=floor(v.pos.x)*.5;
 let c=lookupLUT(map3d,smp,vec3f(.125,.5,.875),vec3f(0),vec3f(1),intensity);
 return vec4f(c,1);
}`,'LUT GPU audit');this.lutAuditPipeline=await d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]},primitive:{topology:'triangle-list'}});}
   lut=uploadLUT(d,r,parseCube('LUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1'));
   const texture=r.texture('LUT audit output',{size:[3,1],format:'rgba16float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC},24);output={texture,view:texture.createView(),w:3,h:1};
   const group=makeGroup(d,this.lutAuditPipeline,0,[lut.view,this.sampler]);const enc=d.createCommandEncoder(),previous=this.drawCalls;this.pass(enc,'LUT interpolation audit',this.lutAuditPipeline,group,output.view);this.drawCalls=previous;d.queue.submit([enc.finish()]);
   const {data}=await this.readTextureTarget(output);const expected=[.125,.5,.875,1,.5,.5,.5,1,.875,.5,.125,1].map(half);const maxHalfCodeDelta=Math.max(...expected.map((v,i)=>Math.abs(v-data[i])));
   if(maxHalfCodeDelta>2)throw Error('LUT GPU: interpolación o intensidad incorrecta '+JSON.stringify([...data]));
   return {maxHalfCodeDelta,samples:[0,.5,1],actualHalf:[...data],expectedHalf:expected};
  }finally{if(lut)r.release(lut.texture);if(output)r.release(output.texture);}
 }
 // Isolated 65x9 impulse. Uses the actual pipelines, no changes to live scene or targets.
 async auditStreakImpulse(){
  if(!(this.flags&4)||this.streak.quality!=='low')throw Error('Impulse audit requires active low-resolution streak');
  const d=this.device,r=this.resources,w=65,h=9,scale=4,owned=[];
  const make=(label,width,height,usage)=>{const texture=r.texture(label,{size:[width,height],format:'rgba16float',usage},width*height*8);owned.push(texture);return {texture,view:texture.createView(),w:width,h:height};};
  try{
   const source=make('streak impulse HDR',w*scale,h*scale,GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING);
   const data=new Uint16Array(w*h*scale*scale*4);for(let y=4*scale;y<5*scale;y++)for(let x=32*scale;x<33*scale;x++){const p=(y*w*scale+x)*4;data[p]=data[p+1]=data[p+2]=0x4400;data[p+3]=0x3c00;}
   d.queue.writeTexture({texture:source.texture},data,{bytesPerRow:w*scale*8},[w*scale,h*scale,1]);
   const usage=GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC;
   const scratch=make('streak impulse scratch',w,h,usage),result=make('streak impulse result',w,h,usage);
   const uniform=buf(this.buffer),seed=makeGroup(d,this.streakSeedPipeline,0,[source.view,this.sampler,uniform,buf(this.eye)]),streak=makeGroup(d,this.streakPipeline,0,[scratch.view,this.sampler,uniform]);
   const enc=d.createCommandEncoder(),previous=this.drawCalls;this.pass(enc,'Impulse seed',this.streakSeedPipeline,seed,scratch.view);this.pass(enc,'Impulse streak',this.streakPipeline,streak,result.view);this.drawCalls=previous;d.queue.submit([enc.finish()]);
   const output=await this.readTextureTarget(result),row=Array.from({length:w},(_,x)=>output.data[(4*w+x)*4]);
   const center=row[32];let secondaryPeaks=0,asymmetry=0,activeRows=0;
   for(let i=1;i<=32;i++){if(row[32+i]>row[32+i-1]+2||row[32-i]>row[33-i]+2)secondaryPeaks++;
    asymmetry=Math.max(asymmetry,Math.abs(row[32+i]-row[32-i]));}
   for(let y=0;y<h;y++)if(Array.from({length:w},(_,x)=>output.data[(y*w+x)*4]).some(v=>v>0))activeRows++;
   return {centerHalf:center,secondaryPeaks,asymmetryHalf:asymmetry,activeRows,width:w};
  }finally{for(const texture of owned)r.release(texture);}
 }
 async readTarget(name){if(name==='bloom'){if(!(this.flags&2))return null;name='bright';}const t=this.targets.get(name);return t?this.readTextureTarget(t):null;}
 async readTextureTarget(t){
  const format=t.format??'rgba16float',channels=format==='rg16float'?2:4;
  const unorm=/^(rgba|bgra)8unorm(-srgb)?$/.test(format);
  if(!unorm&&format!=='rg16float'&&format!=='rgba16float')throw Error('Unsupported post readback format '+format);
  const row=Math.ceil(t.w*channels*(unorm?1:2)/256)*256,staging=this.resources.buffer('post audit staging',row*t.h,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
  try{
   const enc=this.device.createCommandEncoder();enc.copyTextureToBuffer({texture:t.texture},{buffer:staging,bytesPerRow:row},[t.w,t.h]);this.device.queue.submit([enc.finish()]);await staging.mapAsync(GPUMapMode.READ);
   try{
    const mapped=staging.getMappedRange(),src=unorm?new Uint8Array(mapped):new Uint16Array(mapped),data=new Uint16Array(t.w*t.h*4);
    for(let y=0;y<t.h;y++){
     const offset=y*row/(unorm?1:2);
     if(unorm){const bgra=format.startsWith('bgra');for(let x=0;x<t.w;x++){const i=(y*t.w+x)*4,j=offset+x*4;data[i]=half(src[j+(bgra?2:0)]/255);data[i+1]=half(src[j+1]/255);data[i+2]=half(src[j+(bgra?0:2)]/255);data[i+3]=half(src[j+3]/255);}}
     else if(channels===4)data.set(src.subarray(offset,offset+t.w*4),y*t.w*4);
     else for(let x=0;x<t.w;x++){
      const i=(y*t.w+x)*4;data[i]=src[offset+x*2];data[i+1]=src[offset+x*2+1];data[i+3]=0x3c00;
     }
    }
    return {width:t.w,height:t.h,data};
   }finally{staging.unmap();}
  }finally{this.resources.release(staging);}
 }
}
