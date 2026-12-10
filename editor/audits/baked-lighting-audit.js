import {buf,makeGroup} from '../../src/gpu/bindings.js';
import {POST_EXACT_TEXEL} from '../../src/renderer/postprocessing-shaders.js';
import {readRGBA8Mip} from './texture-audit.js';
import {serializeScene,instantiateScene} from '../../src/core/scene.js';
import {loadGLB} from '../../src/assets/glb.js';
import {VisualStreaming} from '../../src/streaming/visual.js';
import {StaticAssetStreaming} from '../../src/streaming/static-assets.js';
import {encodeGLBLightmapPackage} from '../../src/assets/glb-lightmap-package.js';
import {boxGeometry,sphereGeometry} from '../../src/renderer/geometry.js';
import {releaseStaticMesh} from '../../src/gpu/resources.js';
import {diffuseSH,bakeCube,half} from '../../src/renderer/environment.js';
import {createSkeleton,createAnimationClip} from '../../src/animation/pose.js';
import {bakePlanar,bakeMeshUV2,bakeAutomaticUV2,bakeReceiverAtlas,bakeReceiverPages,planReceiverAtlas,boxBakeGeometry,meshBakeGeometry,prepareStaticGLBTransport,prepareTexturedStaticGLBTransport,bakeStaticGLBLightmaps,bakeLocalProbes} from '../../tools/lightmap-baker.js';
import {summarizeSamples,waitForGPUProfile} from './post-benchmark.js';

// One isolated fixture lifecycle for the independently registered bake/probe audits.
// The runtime contains no scene-specific policy or diagnostic waits.
async function fixture(engine,returnCamera,run){
 const r=engine.renderer,env=r.environment,sh=r.shadows,p=r.profiler,entities=[],materials=[],meshes=[],textures=[];
 const saved={baking:r.bakingLights,direct:r.directBake,environment:{enabled:env.enabled,background:env.background,intensity:env.intensity,size:env.size,source:env.source,probes:env.probes,bakedProbeLighting:env.bakedProbeLighting,bakedProbesValid:env.bakedProbesValid,weather:env.weather},shadows:{enabled:sh.enabled,cache:sh.cache,coarseCulling:sh.coarseCulling,resolution:sh.resolution,maxViews:sh.maxViews},culling:r.culling,stableVisibility:r.stableVisibility,occlusion:r.occlusion.enabled,lod:r.lod.enabled,debug:r.lod.debug,metrics:r.geometryMetricsInterval,interval:p.interval,fog:r.fog.enabled};
 const components=['render','light','particles'].flatMap(type=>[...engine.world.query(type)].map(c=>[type,c]));
 const actant=name=>{const e=engine.createActant(name);entities.push(e);return e;};
 const mesh=g=>{const m=r.createMesh(g);meshes.push(m);return m;};
 const material=o=>{const m=r.createMaterial(o);materials.push(m);return m;};
 const sample=async()=>{r.render(cam);const pixels=await r.readHDR();return {pixels,stats:{...r.stats},cubeBytes:env.bytes};};
 const delta=(a,b)=>{if(a.length!==b.length)throw Error('Audit resolution changed');let n=0,max=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);n+=Number(d!==0);max=Math.max(max,d);}return {channels:n,maxCodeDelta:max};};
 const center=a=>{const i=(Math.floor(r.height/2)*r.width+Math.floor(r.width/2))*4;return [...a.subarray(i,i+3)];};
 let cam,result,validation,failure;
 await waitForGPUProfile(r);r.device.pushErrorScope('validation');
 try{
  r.setDirectBake(null);r.bakingLights='autobake';for(const [type,c] of components)c.actant.setComponentEnabled(type,false);
  env.weather=new saved.environment.weather.constructor();env.setProbes([]);env.enabled=false;env.background=false;env.intensity=1;env.size=8;
  Object.assign(sh,{enabled:true,cache:false,coarseCulling:false,resolution:256,maxViews:8});r.culling=true;r.occlusion.enabled=false;r.lod.enabled=false;r.lod.debug=false;r.geometryMetricsInterval=0;r.fog.enabled=false;p.interval=0;
  cam=actant('Baked lighting audit camera');cam.transform.setPosition(0,10004,5);cam.addComponent('camera',{target:[0,10000,0],near:.1,far:30,fov:60});
  result=await run({r,env,sh,p,cam,actant,mesh,material,meshes,materials,textures,sample,delta,center});
 }catch(error){failure=error;}finally{
  r.setDirectBake(null);for(const e of entities.reverse())e.destroy();
  for(const m of materials){r.materials.delete(m);r.resources.release(m.buffer);}for(const m of meshes)releaseStaticMesh(r,m);for(const t of textures)r.releaseTexture(t);
  for(const [type,c] of components)if(!c.actant.destroyed&&c.actant.getComponent(type)===c)c.actant.setComponentEnabled(type,true);
  const {probes,bakedProbeLighting,bakedProbesValid,...environment}=saved.environment;Object.assign(env,environment);env.setProbes(probes);Object.assign(env,{probes,bakedProbeLighting,bakedProbesValid});env.dirty=true;Object.assign(sh,saved.shadows);
  r.bakingLights=saved.baking;r.directBake=saved.direct;r.culling=saved.culling;r.stableVisibility=saved.stableVisibility;r.occlusion.enabled=saved.occlusion;r.lod.enabled=saved.lod;r.lod.debug=saved.debug;r.geometryMetricsInterval=saved.metrics;r.fog.enabled=saved.fog;p.interval=0;
  try{r.render(returnCamera);await waitForGPUProfile(r);}finally{p.interval=saved.interval;validation=await r.device.popErrorScope();}
 }
 if(validation)throw Error('GPU validation: '+validation.message+(failure?' | Fixture: '+failure.message:''));
 if(failure)throw failure;return result;
}
const planeGeometry=()=>({vertices:new Float32Array([-2,0,-2,0,1,0,0,1, -2,0,2,0,1,0,0,0, 2,0,2,0,1,0,1,0, 2,0,-2,0,1,0,1,1]),indices:new Uint16Array([0,1,2,0,2,3]),uv2:new Float32Array([0,1,0,0,1,0,1,1]),radius:Math.sqrt(8)});
function check(condition,description,value){if(!condition)throw Error(description+' '+JSON.stringify(value));}
// Same renderer, same scene, same quality: legacy dispatches vs exact reuse.
// Readbacks/fences and timestamp waits are audit-only, not runtime work.
export function auditRenderWork(engine,camera){return fixture(engine,camera,async({r,sh,p,cam,actant,mesh,material,sample,delta})=>{
 const saved={direct:sh.directSingletons,lodCache:r.lod.cache,visibilityCache:r.visibilityCache,query:p.query,sample:p.sample,last:p.last,error:p.error,completion:p.completion};
 const base=mesh(sphereGeometry(24,16)),lower=mesh(sphereGeometry(8,6)),box=mesh(boxGeometry());
 r.lod.set(base,[lower],[100]);r.lod.enabled=true;sh.coarseCulling=true;sh.resolution=1024;
 const add=(name,g,m,position,scale,extra={})=>{const a=actant(name);a.transform.setPosition(...position).setScale(...scale);a.addComponent('render',{mesh:g,material:m,lod:false,impostor:false,...extra});return a;};
 const receiver=add('Receiver',box,material({color:[.65,.65,.65,1]}),[0,-.1,0],[12,.2,12],{castShadows:false});
 const sphere=add('LOD caster',base,material({color:[.8,.3,.2,1]}),[-1,.5,0],[1,1,1],{lod:true});
 add('Masked singleton',box,material({alphaMode:'mask',color:[.3,.7,.2,1]}),[1.5,.5,0],[1,1,1]);
 const shared=material({color:[.3,.4,.8,1]});add('Shared A',box,shared,[-2,.5,2],[1,1,1]);add('Shared B',box,shared,[2,.5,2],[1,1,1]);
 const sun=actant('Audit sun');sun.addComponent('light',{type:'directional',direction:[-.4,-1,-.3],intensity:3,castShadows:true,shadowDistance:24});
 actant('Audit ambient').addComponent('light',{type:'ambient',intensity:.25});
 cam.getComponent('camera').target=[0,.5,0];cam.transform.setPosition(0,4,-12);
 const mode=enabled=>{sh.directSingletons=enabled;r.lod.cache=enabled;r.visibilityCache=enabled;};
 const counts=()=>({visibilityDispatches:r.stats.visibilityDispatches,visibilityCachedBatches:r.stats.visibilityCachedBatches,lodDispatches:r.stats.lodDispatches,lodCachedBatches:r.stats.lodCachedBatches,shadowDispatches:r.stats.shadowDispatches,shadowDirectDraws:r.stats.shadowDirectDraws,shadowDrawCalls:r.stats.shadowDrawCalls,drawCalls:r.stats.drawCalls,trackedBytes:r.resources.bytes});
 try{
  // Optimized first: legacy fallback allocations must not contaminate its cold inventory.
  mode(true);const optimizedGeometry=await r.captureGeometryNow(cam),optimizedSample=await sample(),optimized=counts();
  mode(false);const baselineGeometry=await r.captureGeometryNow(cam),baselineSample=await sample(),baseline=counts(),hdr=delta(baselineSample.pixels,optimizedSample.pixels);
  check((!r.stableVisibility||!r.orderedCompute||optimized.visibilityDispatches===0&&optimized.visibilityCachedBatches>0&&baseline.visibilityDispatches>0)&&hdr.channels===0&&optimized.lodDispatches===0&&optimized.lodCachedBatches===1&&baseline.lodDispatches===1&&optimized.shadowDirectDraws===2&&optimized.shadowDispatches===1&&baseline.shadowDispatches===3&&optimized.shadowDrawCalls===baseline.shadowDrawCalls&&optimized.drawCalls===baseline.drawCalls&&optimizedGeometry.lodInstances[1]===1&&baselineGeometry.submittedTriangles===optimizedGeometry.submittedTriangles,'Render dispatch parity',{baseline,optimized,hdr,baselineGeometry,optimizedGeometry});
  // Confirm the pixel comparison actually includes a visible shadow.
  sh.enabled=false;const unshadowed=await sample(),shadowContribution=delta(baselineSample.pixels,unshadowed.pixels);sh.enabled=true;
  check(shadowContribution.channels>0,'Shadow fixture has no visible shadow',shadowContribution);
  const records={baseline:[],optimized:[]};
  for(const enabled of [false,true,true,false]){
   mode(enabled);p.interval=0;for(let i=0;i<2;i++){r.render(cam);await waitForGPUProfile(r);}
   p.interval=p.supported?1:0;
   for(let i=0;i<2;i++){
    p.last=-Infinity;r.render(cam);const cpu=r.stats.cpuSubmitMs,frame=r.renderSerial;await waitForGPUProfile(r);
    const gpu=p.sample;if(p.supported&&(gpu?.frame!==frame||gpu.gpuMs==null||gpu.truncated))throw Error('Incomplete render timestamp sample: '+(p.error??frame));
    records[enabled?'optimized':'baseline'].push({cpu,gpuMs:p.supported?gpu.gpuMs:null,shadowMs:p.supported?(gpu.passes['Shadow depth']??0)+(gpu.passes['Shadow frustum culling']??0):null,lodMs:p.supported?gpu.passes['GPU LOD selection']??0:null});
   }
  }
  p.interval=0;mode(true);cam.transform.setPosition(0,2,-3);const near=await r.captureGeometryNow(cam),nearCounts=counts();
  cam.transform.setPosition(0,4,-12);const far=await r.captureGeometryNow(cam),farCounts=counts();
  sphere.transform.setPosition(-1.5,.5,0);await r.captureGeometryNow(cam);const moved=counts();
  check(near.lodInstances[1]===0&&near.submittedTriangles>far.submittedTriangles&&far.lodInstances[1]===1&&nearCounts.lodDispatches===1&&farCounts.lodDispatches===1&&moved.lodDispatches===1,'LOD camera/instance invalidation',{near,far,nearCounts,farCounts,moved});
  sh.cache=true;await sample();const cached=counts();check(r.stats.shadowCachedViews===1&&cached.shadowDispatches===0&&cached.shadowDrawCalls===0,'Existing shadow depth cache',cached);
  const unchanged=await sample();sh.uploadedData=null;const forced=await sample(),shadowUniform={cachedWrites:unchanged.stats.shadowUniformUploads,forcedWrites:forced.stats.shadowUniformUploads,bytes:forced.stats.shadowUniformUploadBytes,hdr:delta(unchanged.pixels,forced.pixels)};
  check(shadowUniform.cachedWrites===0&&shadowUniform.forcedWrites===1&&shadowUniform.hdr.channels===0,'Shadow uniform upload parity',shadowUniform);
  const point=actant('Audit local light');point.transform.setPosition(0,3,-3);point.addComponent('light',{type:'point',color:[.7,.6,1],intensity:4,range:12,castShadows:false});
  const changedLight=await sample(),cachedLight=await sample();r.lightUploadedCount=0;const forcedLight=await sample();
  point.setComponentEnabled('light',false);const noLocalLight=await sample();
  const localLightUpload={changedBytes:changedLight.stats.localLightUploadBytes,cachedBytes:cachedLight.stats.localLightUploadBytes,forcedBytes:forcedLight.stats.localLightUploadBytes,hdr:delta(cachedLight.pixels,forcedLight.pixels),contribution:delta(forcedLight.pixels,noLocalLight.pixels)};
  check(localLightUpload.changedBytes===64&&localLightUpload.cachedBytes===0&&localLightUpload.forcedBytes===64&&localLightUpload.hdr.channels===0&&localLightUpload.contribution.channels>0,'Local light upload parity',localLightUpload);
  // Abandon a real encoded frame before presentation/submission. A retry must
  // regenerate every dirty GPU cache, not trust CPU metadata from that frame.
  const clusterPolicy={enabled:r.clusters.enabled,minLights:r.clusters.minLights,cache:r.clusters.cache},occlusionCache=r.occlusion.cache;
  let abandonedFrame;
  try{
   point.setComponentEnabled('light',true);receiver.updateComponent('render',{occluder:true});r.occlusion.enabled=true;r.occlusion.cache=true;
   Object.assign(r.clusters,{enabled:true,minLights:1,cache:true});r.render(cam);r.render(cam);
   check(r.stats.shadowCachedViews>0&&r.stats.occlusionCached&&r.stats.clusterCached,'Abandoned frame fixture caches not established',r.stats);
   sun.updateComponent('light',{direction:[.4,-1,-.3]});cam.transform.setPosition(0,4,-11);point.transform.setPosition(1,3,-3);
   const present=r.graph.passes.get('present'),run=present.run,abort=Error('Audit abandons encoded frame');let intercepted=false;
   present.run=()=>{throw abort;};
   try{r.render(cam);}catch(error){if(error!==abort)throw error;intercepted=true;}finally{present.run=run;}
   const notSubmitted=r.visibilitySubmittedFrame!==r.renderSerial;
   check(intercepted&&notSubmitted,'Encoded frame was not abandoned',{intercepted,notSubmitted});
   const retry=await sample();
   sh.cache=false;r.occlusion.cache=false;r.clusters.cache=false;
   const fresh=await sample();
   abandonedFrame={intercepted,notSubmitted,shadowDrawCalls:retry.stats.shadowDrawCalls,occlusionDispatches:retry.stats.occlusionDispatches,clusterDispatches:retry.stats.clusterDispatches,hdr:delta(retry.pixels,fresh.pixels)};
   check(abandonedFrame.shadowDrawCalls>0&&abandonedFrame.occlusionDispatches>0&&abandonedFrame.clusterDispatches>0&&abandonedFrame.hdr.channels===0,'Abandoned frame cache retry',abandonedFrame);
  }finally{sh.cache=true;r.occlusion.enabled=false;r.occlusion.cache=occlusionCache;Object.assign(r.clusters,clusterPolicy);}
  const toneMapping=await auditExactTone(r);
  const timing=Object.fromEntries(Object.entries(records).map(([key,rows])=>[key,{cpuSubmitMs:summarizeSamples(rows.map(x=>x.cpu)),gpuMs:p.supported?summarizeSamples(rows.map(x=>x.gpuMs)):null,shadowMs:p.supported?summarizeSamples(rows.map(x=>x.shadowMs)):null,lodMs:p.supported?summarizeSamples(rows.map(x=>x.lodMs)):null}]));
  return {passed:true,scope:'native same-scene HDR bit parity; ABBA serialized submissions, not FPS; shadow scratch includes resident allocations, not physical VRAM',baseline,optimized,hdr,toneMapping,shadowUniform,localLightUpload,abandonedFrame,shadowContribution,geometry:{baseline:baselineGeometry,optimized:optimizedGeometry,near,far},invalidation:{near:nearCounts,far:farCounts,moved},cached,timestampSupported:p.supported,timing};
 }finally{
  await waitForGPUProfile(r);sh.directSingletons=saved.direct;r.lod.cache=saved.lodCache;r.visibilityCache=saved.visibilityCache;p.interval=0;
  if(!saved.query&&p.query){p.dispose();p.query=p.resolve=p.read=null;}
  p.sample=saved.sample;p.last=saved.last;p.error=saved.error;p.completion=saved.completion;
 }
});}
// Isolate actual base tone shader paths at odd dimensions; compare output codes.
async function auditExactTone(r){
 const d=r.device,resources=r.resources,post=r.postprocessing,w=33,h=25,row=256,owned=[];
 const tex=(label,format,usage,bytes)=>{const t=resources.texture(label,{size:[w,h],format,usage},w*h*bytes);owned.push(t);return t;};
 const buffer=(label,size,usage)=>{const b=resources.buffer(label,size,usage);owned.push(b);return b;};
 const draws=post.drawCalls;
 try{
  const src=tex('Tone audit HDR','rgba16float',GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,8),dst=tex('Tone audit output',r.format,GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC,4);
  const uniform=buffer('Tone audit uniform',192,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),staging=buffer('Tone audit readback',row*h,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
  const pixels=new Uint16Array(w*h*4);for(let i=0;i<w*h;i++){for(let k=0;k<3;k++)pixels[i*4+k]=half(((i*17+k*37)%211)/19);pixels[i*4+3]=half(1);}
  d.queue.writeTexture({texture:src},pixels,{bytesPerRow:w*8},[w,h]);
  const group=makeGroup(d,post.basePipeline,0,[src.createView(),post.sampler,buf(uniform)]),data=new ArrayBuffer(192),u=new Uint32Array(data),f=new Float32Array(data);f[0]=1;u[2]=Number(!r.format.endsWith('-srgb'));
  const run=async(mode,flags)=>{u[1]=mode;u[3]=flags;d.queue.writeBuffer(uniform,0,data);const enc=d.createCommandEncoder();post.pass(enc,'Tone parity',post.basePipeline,group,dst.createView());enc.copyTextureToBuffer({texture:dst},{buffer:staging,bytesPerRow:row},[w,h]);d.queue.submit([enc.finish()]);await staging.mapAsync(GPUMapMode.READ);try{const raw=new Uint8Array(staging.getMappedRange()),out=new Uint8Array(w*h*4);for(let y=0;y<h;y++)out.set(raw.subarray(y*row,y*row+w*4),y*w*4);return out;}finally{staging.unmap();}};
  const results=[];for(let mode=0;mode<5;mode++){const a=await run(mode,0),b=await run(mode,POST_EXACT_TEXEL);let channels=0,maxCodeDelta=0;for(let i=0;i<a.length;i++){const n=Math.abs(a[i]-b[i]);channels+=Number(n!==0);maxCodeDelta=Math.max(maxCodeDelta,n);}results.push({mode,channels,maxCodeDelta});}
  check(results.every(x=>x.channels===0),'Exact texel tone parity',results);return {passed:true,width:w,height:h,results};
 }finally{post.drawCalls=draws;await d.queue.onSubmittedWorkDone();for(const item of owned)resources.release(item);}
}
// Independent native pixel checks of the public left-handed axes.
export function auditWorldAxes(engine,camera){return fixture(engine,camera,async({r,cam,actant,mesh,material,sample,center})=>{
 const c=cam.getComponent('camera');delete c.target;cam.transform.setPosition(0,10000,0).setRotation(0,0,0);
 const g=mesh(boxGeometry()),x=Math.min(1.5,r.width/r.height*1.5),add=(name,pos,color)=>{const e=actant(name);e.transform.setPosition(...pos).setScale(.5,.5,.5);e.addComponent('render',{mesh:g,material:material({unlit:true,color}),castShadows:false,lod:false,impostor:false});};
 add('Forward',[0,10000,5],[1,1,1,1]);add('Right',[x,10000,5],[1,0,0,1]);add('Up',[0,10001.5,5],[0,1,0,1]);add('Behind',[0,10000,-5],[1,0,1,1]);add('Yaw',[5,10000,0],[0,0,1,1]);
 const at=(pixels,x,y)=>{const f=1/Math.tan(Math.PI/6),px=Math.floor(r.width*(.5+.5*x*f/(5*r.width/r.height))),py=Math.floor(r.height*(.5-.5*y*f/5)),i=(py*r.width+px)*4;return [...pixels.subarray(i,i+3)];};
 const first=await sample(),forward=center(first.pixels),right=at(first.pixels,x,0),up=at(first.pixels,0,1.5);
 cam.transform.setRotation(0,Math.PI/2,0);const yaw=center((await sample()).pixels);c.target=[0,10000,-5];const target=center((await sample()).pixels);
 const expected=[[15360,15360,15360],[15360,0,0],[0,15360,0],[0,0,15360],[15360,0,15360]],actual=[forward,right,up,yaw,target];
 check(actual.every((v,i)=>v.every((n,j)=>Math.abs(n-expected[i][j])<=1)),'World axis HDR mismatch',{actual,expected});
 return {forward,right,up,yaw,target,expected};
});}
// Serialize authored content, remove it, then render the reconstructed hierarchy.
export function auditSceneRoundtrip(engine,camera){return fixture(engine,camera,async({r,actant,mesh,material,sample,delta})=>{
 const root=actant('Scene root'),child=actant('Scene box'),hidden=actant('Disabled sibling');
 root.transform.setPosition(0,10000,0).setRotation(0,Math.PI/2,0);root.addChild(child);root.addChild(hidden);
 child.transform.setPosition(0,0,.5);child.addComponent('collider',{type:'box'});
 const g=mesh(boxGeometry()),m=material({unlit:true,color:[.8,.3,.1,1]});
 child.addComponent('render',{mesh:g,material:m,castShadows:false,lod:false,impostor:false});
 hidden.setEnabled(false);hidden.addComponent('render',{mesh:g,material:m,castShadows:false,lod:false,impostor:false});
 const assets=new Map([['box',g],['paint',m]]),encoded=JSON.stringify(serializeScene(root,{assets})),data=JSON.parse(encoded);
 const reference=await sample(),expected=Array.from(child.transform.update());root.destroy();
 const base=engine.world.actants.size,meshCount=r.meshes.size,materialCount=r.materials.size;
 let copy,second,report;
 try{
  copy=instantiateScene(engine,data,{assets});const [restored,disabled]=copy.children;
  const restoredFrame=await sample(),difference=delta(reference.pixels,restoredFrame.pixels);
  const shared=restored.getComponent('render').mesh===g&&restored.getComponent('render').material===m;
  const transform=expected.every((v,i)=>v===restored.transform.update()[i]);
  const hit=engine.physics.raycast([expected[12],10004,expected[14]],[0,-1,0],{maxDistance:8});
  second=instantiateScene(engine,data,{assets});second.setEnabled(false);
  const secondChild=[...second.children][0];secondChild.transform.setPosition(0,0,2);
  const independent=second!==copy&&restored.transform.position[2]===.5&&disabled.enabled===false;
  const sameDescriptor=JSON.stringify(serializeScene(copy,{assets}))===encoded;
  const noAssetCopies=r.meshes.size===meshCount&&r.materials.size===materialCount;
  report={nodes:data.nodes.length,bytes:new TextEncoder().encode(encoded).byteLength,difference,shared,transform,collider:hit?.actant===restored,independent,sameDescriptor,noAssetCopies};
  check(difference.channels===0&&shared&&transform&&report.collider&&independent&&sameDescriptor&&noAssetCopies,'Scene roundtrip mismatch',report);
 }finally{second?.destroy();copy?.destroy();}
 report.released=engine.world.actants.size===base;
 check(report.released,'Scene actant cleanup mismatch',report);return report;
});}
export function auditDirectBake(engine,camera,mode){return fixture(engine,camera,async f=>{
 const {r,cam,sh,p,actant,mesh,material,materials,textures,sample,delta,center}=f;
 const m=mesh(planeGeometry()),box=mesh(boxGeometry()),base=material({lightingModel:'lambert',color:[.5,.5,.5,1]}),unlit=material({unlit:true,color:[.2,.2,.2,1]});
 const sun=actant('Static directional').addComponent('light',{type:'directional',bakeMode:'mixed',direction:[0,-1,0],color:[1,1,1],intensity:2,castShadows:true,shadowCascades:1,shadowDistance:12,shadowStrength:1,shadowFilter:'pcf',shadowSoftness:0});
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const caster=actant('Static outside caster');caster.transform.setPosition(5,10001,0);caster.addComponent('render',{mesh:box,material:unlit,lod:false,receiveShadows:false});
 const baked=bakePlanar({geometry:boxBakeGeometry([{pos:[5,10001,0],scale:[1,1,1],color:[0,0,0,1]}]),center:[0,10000,0],size:[4,4],width:4,samples:4,sun,sky:()=>[0,0,0],includeDirect:true});
 const blocked=bakePlanar({geometry:boxBakeGeometry([{pos:[0,10001,0],scale:[8,.2,8],color:[0,0,0,1]}]),center:[0,10000,0],size:[4,4],width:4,samples:4,sun,sky:()=>[0,0,0],includeDirect:true});
 check(baked.directVisible===16&&blocked.directVisible===0,'Offline direct visibility',{visible:baked.directVisible,blocked:blocked.directVisible});
 const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(4,4,baked.rgb);if(!existing.has(atlas))textures.push(atlas);
 const mat=await r.createLightmappedMaterial({lightingModel:'lambert',color:[.5,.5,.5,1],lightmap:{texture:atlas,instanced:true,direct:true}});materials.push(mat);
 const floor=actant('Static baked receiver');floor.transform.setPosition(0,10000,0);const receiver=floor.addComponent('render',{mesh:m,material:mat,castShadows:false,lod:false});r.setLightmapChart(floor,[1,1,0,0]);
 const ref=await sample(),snapshot=engine.captureBakeDependencies(),config={snapshot,light:sun,receivers:[{receiver,atlas,rect:[1,1,0,0]}]};engine.setDirectBake(config);
 const on=await sample(),diff=delta(ref.pixels,on.pixels),expected=half(1/Math.PI),actual=center(on.pixels);
 check(on.stats.directBake?.omitSun&&on.stats.directBake?.omitShadow&&actual.every(v=>Math.abs(v-expected)<=2)&&diff.maxCodeDelta<=1,'Direct bake HDR or coverage',{actual,expected,diff,state:on.stats.directBake});
 if(mode==='direct'){
  sun.intensity=3;const stale=await sample();check(stale.stats.directBake?.active===false&&center(stale.pixels)[0]>actual[0],'Changed light must restore realtime',stale.stats.directBake);
  sun.intensity=2;const restored=await sample();check(delta(on.pixels,restored.pixels).channels===0,'Direct bake restore',delta(on.pixels,restored.pixels));
  return {mode:'Lambert directional total irradiance; authored planar ray visibility',directVisible:baked.directVisible,blockedTexels:16-blocked.directVisible,expectedHalf:expected,actualHalf:actual,realtimeVsBake:diff,covered:on.stats.directBake.covered,validationMs:on.stats.directBake.validationMs,staleFallback:stale.stats.directBake.reason,restored:true};
 }
 if(mode==='shadow'){
  check(ref.stats.shadowDrawCalls>0&&ref.stats.shadowViews>0&&on.stats.shadowDrawCalls===0&&on.stats.shadowViews===0,'Static shadow suppression',{before:ref.stats.shadowDrawCalls,after:on.stats.shadowDrawCalls});
  const records={realtime:[],baked:[]};
  if(p.supported){for(const order of [['realtime','baked'],['baked','realtime']])for(const k of order){r.bakingLights=k==='realtime'?'off':'autobake';p.interval=0;r.render(cam);await waitForGPUProfile(r);p.interval=1;for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const t=p.sample;if(t?.frame!==frame||t.gpuMs==null||t.truncated)throw Error('Baked shadow timing incomplete');records[k].push({cpu,gpu:t.gpuMs,validation:r.stats.directBake?.validationMs??0});}}}
  p.interval=0;r.bakingLights='autobake';
  return {mode:'No dynamic receivers or casters; forced realtime redraw reference',before:{views:ref.stats.shadowViews,draws:ref.stats.shadowDrawCalls,dispatches:ref.stats.shadowDispatches,mapBytes:ref.stats.shadowMapBytes},after:{views:on.stats.shadowViews,draws:on.stats.shadowDrawCalls,dispatches:on.stats.shadowDispatches,mapBytes:on.stats.shadowMapBytes},hdr:diff,validationMs:on.stats.directBake.validationMs,timing:p.supported?Object.fromEntries(Object.entries(records).map(([k,v])=>[k,{cpuMs:summarizeSamples(v.map(x=>x.cpu)),gpuMs:summarizeSamples(v.map(x=>x.gpu)),validationMs:summarizeSamples(v.map(x=>x.validation))}])):null};
 }
 const actor=actant('Dynamic realtime receiver');actor.transform.setPosition(1,10000.3,0);actor.transform.setScale(.25);actor.addComponent('render',{mesh:m,material:base,mobility:'dynamic',castShadows:false,receiveShadows:true,lod:false});
 const mixed=await sample();r.bakingLights='off';const mixedReference=await sample();r.bakingLights='autobake';const mixedDiff=delta(mixed.pixels,mixedReference.pixels);
 check(mixed.stats.directBake?.active&&!mixed.stats.directBake.omitSun&&!mixed.stats.directBake.omitShadow&&mixedDiff.maxCodeDelta<=1,'Mixed receiver mismatch',{state:mixed.stats.directBake,mixedDiff});
 const moving=actant('Dynamic shadow caster');moving.transform.setPosition(-.5,10001.3,0);moving.transform.setScale(.8);moving.addComponent('render',{mesh:box,material:unlit,mobility:'dynamic',lod:false,receiveShadows:false});
 const dynamic=await sample();r.bakingLights='off';const dynamicReference=await sample();r.bakingLights='autobake';const dynamicDiff=delta(dynamic.pixels,dynamicReference.pixels);
 check(!dynamic.stats.directBake?.active&&dynamic.stats.directBake?.reason==='moving caster'&&dynamicDiff.channels===0&&dynamic.stats.shadowDrawCalls>0,'Moving caster fallback',{state:dynamic.stats.directBake,dynamicDiff});
 moving.updateComponent('render',{castShadows:false});r.bakingLights='off';const noCast=await sample();const shadowChanged=delta(dynamicReference.pixels,noCast.pixels).channels;
 check(shadowChanged>0,'Moving caster must visibly affect shadow',{shadowChanged});r.bakingLights='autobake';moving.destroy();actor.destroy();const restored=await sample();check(delta(on.pixels,restored.pixels).channels===0,'Dynamic bake restoration',delta(on.pixels,restored.pixels));
 return {mode:'Dynamic receiver remains realtime; dynamic caster restores all direct/shadow work',mixedHDR:mixedDiff,mixedViews:mixed.stats.shadowViews,movingCasterHDR:dynamicDiff,movingCasterDraws:dynamic.stats.shadowDrawCalls,shadowChangedChannels:shadowChanged,restored:true};
 });}
export function auditLocalProbe(engine,camera,mode){return fixture(engine,camera,async f=>{
 const {r,env,p,cam,actant,mesh,material,sample,delta,center}=f;
 const diffuse=mode==='diffuse',mat=material(diffuse?{lightingModel:'lambert',color:[.5,.5,.5,1]}:{metallic:1,roughness:.5,color:[1,1,1,1]});
 const e=actant('Dynamic probe receiver');e.transform.setPosition(0,10000,0);e.addComponent('render',{mesh:mesh(planeGeometry()),material:mat,mobility:'dynamic',castShadows:false,lod:false});
 const color=[2,1,.5],global=[.125,.25,.5],localSource=()=>color,globalSource=()=>global;
 env.enabled=true;env.source=localSource;env.dirty=true;const reference=await sample();env.source=globalSource;env.dirty=true;const baseline=await sample();
 const descriptor={center:engine.toGlobal([0,10000,0]),halfExtent:[4,4,4],blendDistance:1,...(diffuse?{sh:diffuseSH(localSource)}:{reflection:bakeCube(localSource,env.size)})};
 engine.setEnvironmentProbes([descriptor]);const local=await sample(),report=engine.inspectEnvironmentProbes(),localDiff=delta(reference.pixels,local.pixels),changed=delta(baseline.pixels,local.pixels);
 // The metal reference contains no diffuse. Lambert contains no reflection.
 check(changed.channels>0&&localDiff.maxCodeDelta<=2&&local.stats.drawCalls===baseline.stats.drawCalls&&local.stats.dispatches===baseline.stats.dispatches,'Local probe HDR mismatch',{localDiff,changed,report,actual:center(local.pixels),expected:center(reference.pixels)});
 check(diffuse?report.diffuse===1&&report.reflections===0&&local.cubeBytes===baseline.cubeBytes:report.reflections===1&&local.cubeBytes===baseline.cubeBytes*2,'Probe residency',report);
 const records={global:[],local:[]};
 if(p.supported){for(const order of [['global','local'],['local','global']])for(const k of order){engine.setEnvironmentProbes(k==='local'?[descriptor]:[]);p.interval=0;r.render(cam);await waitForGPUProfile(r);p.interval=1;for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const t=p.sample;if(t?.frame!==frame||t.gpuMs==null||t.truncated)throw Error('Probe timing incomplete');records[k].push({cpu,gpu:t.gpuMs});}}}
 p.interval=0;engine.setEnvironmentProbes([descriptor]);
 // Move the dynamic receiver and camera together to a different world region.
 e.transform.setPosition(20,10000,0);cam.transform.setPosition(20,10004,5);cam.getComponent('camera').target=[20,10000,0];const outside=await sample();
 engine.setEnvironmentProbes([]);const outsideReference=await sample();check(delta(outside.pixels,outsideReference.pixels).channels===0,'Outside probe fallback',delta(outside.pixels,outsideReference.pixels));
 e.transform.setPosition(0,10000,0);cam.transform.setPosition(0,10004,5);cam.getComponent('camera').target=[0,10000,0];const restored=await sample();const restoredDiff=delta(baseline.pixels,restored.pixels);
 check(restoredDiff.channels===0&&restored.cubeBytes===baseline.cubeBytes,'Probe release/restore',{restoredDiff,bytes:restored.cubeBytes});
 // Exercise actual offline colored transport on the ordinary skinned path.
 // Geometry and probe setup are offline; no additional runtime resources/passes.
 let bakedActor=null;
 if(diffuse){
  const volumes=[{center:[0,0,0],halfExtent:[4,4,4],blendDistance:1},{center:[0,0,8],halfExtent:[3,3,3],blendDistance:1}];
  const geometry=boxBakeGeometry([{pos:[2,-1,0],scale:[4,.2,6],color:[1,0,0,1]},{pos:[3,1,0],scale:[.2,4,6],color:[.8,.8,.8,1]}]);
  const baked=bakeLocalProbes({geometry,volumes,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],shSamples:512,bounces:4,radiositySamples:64});
  const probes=baked.probes.map(v=>({...v,center:engine.toGlobal([v.center[0],v.center[1]+10000,v.center[2]])}));
  env.source=()=>[0,0,0];env.dirty=true;engine.setEnvironmentProbes([]);const unbaked=await sample();engine.setEnvironmentProbes(probes,{baked:true});const rigid=await sample();
  const s=r.skinning,baselineAssets=s.assets.size,baselineMeshes=s.meshes.size,g=planeGeometry(),skeleton=createSkeleton([{}]),clip=createAnimationClip(skeleton,{duration:1,tracks:[{joint:0,path:'translation',times:[0,1],values:[0,0,0,0,.25,0]}]}),weights=new Float32Array(16),joints=new Uint8Array(16);
  for(let i=0;i<4;i++)weights[i*4]=1;
  let asset,skin;
  try{
   e.addComponent('animator',{skeleton,clip,playing:false,seek:0});asset=s.createAsset(g,joints,weights,skeleton);skin=s.createMesh(asset,e);e.updateComponent('render',{mesh:skin});engine.animation.update(0,cam);await sample();const animated=await sample();
   const actual=center(animated.pixels),off=center(unbaked.pixels),rigidDiff=delta(rigid.pixels,animated.pixels);
   check(actual[0]>off[0]&&actual[1]===off[1]&&actual[2]===off[2]&&rigidDiff.maxCodeDelta<=2,'Baked skinned probe color',{actual,off,rigidDiff});
   r.bakingLights='off';const actorOff=await sample();r.bakingLights='autobake';const actorOn=await sample();const onRestore=delta(animated.pixels,actorOn.pixels);
   check(onRestore.channels===0&&actorOn.stats.drawCalls===actorOff.stats.drawCalls&&actorOn.stats.dispatches===actorOff.stats.dispatches&&actorOn.cubeBytes===actorOff.cubeBytes,'Baked actor probe restore or overhead',{onRestore,on:actorOn.stats,off:actorOff.stats});
   const ambient=actant('Baked probe dependency').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
   // Added light changes the import-time context even if its radiance is zero.
   const invalidated=await sample(),invalidReport=engine.inspectEnvironmentProbes();r.bakingLights='off';const invalidReference=await sample();r.bakingLights='autobake';const fallback=delta(invalidReference.pixels,invalidated.pixels);
   check(fallback.channels===0&&invalidReport.bakedValid===false&&invalidReport.diffuse===0,'Baked probe dependency fallback',{fallback,invalidReport});
   ambient.actant.destroy();const dependencyRestored=await sample(),dependencyRestore=delta(actorOn.pixels,dependencyRestored.pixels),validReport=engine.inspectEnvironmentProbes();
   check(dependencyRestore.channels===0&&validReport.bakedValid===true&&dependencyRestored.cubeBytes===actorOn.cubeBytes,'Baked probe dependency restore',{dependencyRestore,validReport});
   e.getComponent('animator').seek=.5;engine.animation.update(0,cam);await sample();const deformed=await s.readMesh(skin);const poseY=deformed[1];check(Math.abs(poseY-.125)<1e-5,'Baked probe actor animation pose',poseY);
   e.transform.setPosition(20,10000,0);cam.transform.setPosition(20,10004,5);cam.getComponent('camera').target=[20,10000,0];const distant=await sample();engine.setEnvironmentProbes([]);const distantOff=await sample();const outsideDiff=delta(distant.pixels,distantOff.pixels);check(outsideDiff.channels===0,'Baked skinned probe outside region',outsideDiff);
   bakedActor={probes:probes.length,shBytes:baked.shBytes,radiosityRays:baked.radiosityRays,transportPreparations:baked.transportPreparations,actual,off,rigidDiff,onRestore,outsideDiff,poseY,dependencyFallback:fallback,dependencyRestore,additionalDraws:actorOn.stats.drawCalls-actorOff.stats.drawCalls,additionalDispatches:actorOn.stats.dispatches-actorOff.stats.dispatches,additionalCubeBytes:actorOn.cubeBytes-actorOff.cubeBytes};
  }finally{e.destroy();if(skin)s.releaseMesh(skin);if(asset)s.releaseAsset(asset);engine.setEnvironmentProbes([]);}
  bakedActor.released=s.assets.size===baselineAssets&&s.meshes.size===baselineMeshes;check(bakedActor.released,'Baked skinned probe assets released',bakedActor);
 }
 return {...(bakedActor?{bakedActor}:{}),mode:diffuse?'Local SH irradiance on moving Lambert receiver':'Local prefiltered reflection on moving metallic receiver',localHDR:localDiff,changedChannels:changed.channels,actualHalf:center(local.pixels),referenceHalf:center(reference.pixels),outsideHDR:delta(outside.pixels,outsideReference.pixels),restoredHDR:restoredDiff,additionalDraws:local.stats.drawCalls-baseline.stats.drawCalls,additionalDispatches:local.stats.dispatches-baseline.stats.dispatches,additionalCubeBytes:local.cubeBytes-baseline.cubeBytes,afterReleaseCubeBytes:restored.cubeBytes-baseline.cubeBytes,report,timing:p.supported?Object.fromEntries(Object.entries(records).map(([k,v])=>[k,{cpuMs:summarizeSamples(v.map(x=>x.cpu)),gpuMs:summarizeSamples(v.map(x=>x.gpu))}])):null};
 });}

// A vertical UV2 receiver, lit only by the offline diffuse bounce from a red
// floor. The realtime light is deliberately absent: the color must come
// from the generated irradiance, not the material or a post effect.
export function auditOrientedBake(engine,camera,mode=null){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,materials,textures,sample,delta,center}=f;
 const g=planeGeometry();for(let i=0;i<g.vertices.length;i+=8){const x=g.vertices[i];g.vertices[i]=g.vertices[i+1];g.vertices[i+1]=-x;g.vertices[i+3]=1;g.vertices[i+4]=0;}
 const sun={direction:[0,-1,0],color:[1,1,1],intensity:3},axes=[[0,-1,0],[0,0,-1]],settings={center:[0,10000,0],size:[4,4],width:8,samples:128,axes,sun,sky:()=>[0,0,0],includeDirect:true};
 const floor={pos:[2,9997.5,0],scale:[4,.2,6]},reflector={pos:[3,10001,0],scale:[.2,6,6],color:[.8,.8,.8,1]},multi=mode==='multi';
 const geometry=color=>boxBakeGeometry([{...floor,color},...(multi?[reflector]:[])]),red=bakePlanar({...settings,geometry:geometry([1,0,0,1])}),black=bakePlanar({...settings,geometry:geometry([0,0,0,1])});
 const additional=multi?bakePlanar({...settings,geometry:geometry([1,0,0,1]),bounces:4,radiositySamples:128}):null;
 if(multi){
  const absorbed=bakePlanar({...settings,geometry:boxBakeGeometry([{...floor,color:[1,0,0,1]},{...reflector,color:[0,0,0,1]}]),bounces:4,radiositySamples:128});
  check(additional.rgb.every((v,i)=>v>=red.rgb[i])&&additional.rgb.some((v,i)=>v>red.rgb[i])&&absorbed.rgb.every((v,i)=>v===red.rgb[i]),'Radiosity transport and absorption',{rays:additional.radiosityRays});
 }
 check(red.directVisible===0&&red.bounceRays>0&&red.rgb.some(v=>v>0)&&red.rgb.every((v,i)=>i%3===0||v===0)&&black.rgb.every(v=>v===0),'Oriented bake CPU color transfer',{rays:red.bounceRays,direct:red.directVisible});
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(red.width,red.height,red.rgb);if(!existing.has(atlas))textures.push(atlas);
 const options={lightingModel:'lambert',color:[1,1,1,1]},base=material(options),baked=await r.createLightmappedMaterial({...options,lightmap:{texture:atlas}});materials.push(baked);
 const wall=actant('Vertical diffuse receiver');wall.transform.setPosition(0,10000,0);wall.addComponent('render',{mesh:mesh(g),material:base,castShadows:false,lod:false});
 cam.transform.setPosition(5,10000,0);cam.getComponent('camera').target=[0,10000,0];
 const off=await sample();wall.updateComponent('render',{material:baked});const on=await sample();const a=center(on.pixels),b=center(off.pixels);
 let multiple=null;
 if(multi){
  const existing=new Set(r.textureManager.handles),texture=r.createLightmap(additional.width,additional.height,additional.rgb);if(!existing.has(texture))textures.push(texture);
  const mat=await r.createLightmappedMaterial({...options,lightmap:{texture}});materials.push(mat);wall.updateComponent('render',{material:mat});const result=await sample(),actual=center(result.pixels),difference=delta(on.pixels,result.pixels);
  const additionalDraws=result.stats.drawCalls-on.stats.drawCalls,additionalDispatches=result.stats.dispatches-on.stats.dispatches;
  check(actual[0]>a[0]&&actual[1]===0&&actual[2]===0&&difference.channels>0&&additionalDraws===0&&additionalDispatches===0&&texture.bytes===atlas.bytes,'Multi-bounce GPU irradiance',{actual,single:a,difference,additionalDraws,additionalDispatches});
  const sum=v=>v.rgb.reduce((a,b)=>a+b,0);multiple={bounces:additional.bounces,radiosityRays:additional.radiosityRays,singleHalf:a,multiHalf:actual,singleEnergy:sum(red),multiEnergy:sum(additional),changed:difference,additionalDraws,additionalDispatches,singleAtlasBytes:atlas.bytes,multiAtlasBytes:texture.bytes};
 }
 wall.updateComponent('render',{material:base});const restored=await sample(),restore=delta(off.pixels,restored.pixels),changed=delta(off.pixels,on.pixels);
 check(b.every(v=>v===0)&&a[0]>0&&a[1]===0&&a[2]===0&&changed.channels>0&&restore.channels===0,'Oriented bake HDR',{actual:a,baseline:b,changed,restore});
 if(multi)return {mode:'Offline bounded face radiosity, same vertical receiver and atlas dimensions; no realtime illumination',...multiple,restore};
 return {mode:'Offline single diffuse bounce on vertical UV2 chart; no realtime illumination',bounceRays:red.bounceRays,directVisible:red.directVisible,redHalf:a,baselineHalf:b,changed,restore,atlasBytes:atlas.bytes,additionalDraws:on.stats.drawCalls-off.stats.drawCalls,additionalDispatches:on.stats.dispatches-off.stats.dispatches};
 });}

// A single folded mesh uses two local normals. The atlas is generated from
// its actual UV2 triangles; no realtime sunlight in the baked reference.
export function auditMeshUV2Bake(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,materials,textures,sample,delta,center}=f;
 const vertices=[],indices=[],uv2=[];
 for(let i=0;i<2;i++){const n=i?[-Math.SQRT1_2,Math.SQRT1_2,0]:[0,1,0],x=i*2-2;for(const [dx,z,v] of [[0,-2,1],[0,2,0],[2,2,0],[2,-2,1]]){vertices.push(x+dx,i?dx:0,z,...n,(x+dx+2)/4,v);uv2.push((x+dx+2)/4,v);}indices.push(i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3);}
 const g={vertices:Float32Array.from(vertices),indices:Uint16Array.from(indices),uv2:Float32Array.from(uv2),radius:4},worldVertices=g.vertices.slice();for(let i=1;i<worldVertices.length;i+=8)worldVertices[i]+=10000;
 const sun={direction:[0,-1,0],color:[1,1,1],intensity:2},bake=bakeMeshUV2({receiver:{...g,vertices:worldVertices},geometry:boxBakeGeometry([]),width:16,samples:8,sun,sky:()=>[0,0,0],includeDirect:true});
 check(bake.coveredTexels===256&&bake.directVisible===256&&bake.emptyTriangles===0,'UV2 raster coverage',bake.coveredTexels);
 const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(bake.width,bake.height,bake.rgb);if(!existing.has(atlas))textures.push(atlas);
 const options={lightingModel:'lambert',color:[1,1,1,1]},base=material(options),baked=await r.createLightmappedMaterial({...options,lightmap:{texture:atlas}});materials.push(baked);
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const e=actant('Folded UV2 mesh');e.transform.setPosition(0,10000,0);e.addComponent('render',{mesh:mesh(g),material:base,castShadows:false,lod:false});
 const results=[];
 for(let i=0;i<2;i++){
  const target=[i?1:-1,10000+i,0];cam.transform.setPosition(target[0]-(i?2:0),target[1]+4,3);cam.getComponent('camera').target=target;
  const off=await sample();e.updateComponent('render',{material:baked});const on=await sample();e.updateComponent('render',{material:base});const restored=await sample();
  const a=center(on.pixels),b=center(off.pixels),expected=half((i?Math.SQRT2:2)/Math.PI),restore=delta(off.pixels,restored.pixels);
  check(b.every(v=>v===0)&&a.every(v=>Math.abs(v-expected)<=2)&&restore.channels===0,'UV2 mesh HDR',{face:i,actual:a,expected,baseline:b,restore});
  results.push({face:i,actualHalf:a,expectedHalf:expected,restore,additionalDraws:on.stats.drawCalls-off.stats.drawCalls,additionalDispatches:on.stats.dispatches-off.stats.dispatches});
 }
 return {mode:'Folded mesh with two normals; offline UV2 irradiance, no realtime light',triangles:bake.triangles,coveredTexels:bake.coveredTexels,paddedTexels:bake.paddedTexels,emptyTriangles:bake.emptyTriangles,atlasBytes:atlas.bytes,results};
 });}

// Independent automatic-chart audit: generated UV2 plus existing native HDR
// sampling, unchanged source triangles/UV0 and exact material restoration.
export function auditAutomaticUV2(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,materials,textures,sample,delta,center}=f;
 const source=boxGeometry(),start=performance.now(),a=bakeAutomaticUV2({receiver:source,layout:{width:64,texelsPerUnit:8},geometry:boxBakeGeometry([]),sun:{direction:[0,0,-1],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true,samples:4}),offlineMs=performance.now()-start;
 check(a.charts===6&&a.sourceVertices===a.generatedVertices&&a.bake.coveredTexels===384&&a.bake.emptyTriangles===0,'Automatic UV2 chart coverage',{charts:a.charts,covered:a.bake.coveredTexels,empty:a.bake.emptyTriangles});
 const original=mesh(source),generated=mesh(a.geometry),plain=material({unlit:true,color:[.25,.5,.75,1]}),dark=material({lightingModel:'lambert',color:[1,1,1,1]});
 const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(a.width,a.height,a.bake.rgb);if(!existing.has(atlas))textures.push(atlas);
 const baked=await r.createLightmappedMaterial({lightingModel:'lambert',color:[1,1,1,1],lightmap:{texture:atlas}});materials.push(baked);
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const e=actant('Automatic chart receiver');e.addComponent('render',{mesh:original,material:plain,castShadows:false,lod:false,impostor:false});
 cam.transform.setPosition(0,0,4);cam.getComponent('camera').target=[0,0,0];
 const before=await sample();e.updateComponent('render',{mesh:generated});const after=await sample(),geometryHDR=delta(before.pixels,after.pixels);
 e.updateComponent('render',{material:dark});const off=await sample();e.updateComponent('render',{material:baked});const on=await sample();e.updateComponent('render',{material:dark});const restored=await sample(),restore=delta(off.pixels,restored.pixels),expected=half(2/Math.PI),actual=center(on.pixels);
 check(geometryHDR.channels===0&&center(off.pixels).every(v=>v===0)&&actual.every(v=>Math.abs(v-expected)<=2)&&restore.channels===0,'Automatic UV2 native HDR',{geometryHDR,actual,expected,restore});
 return {mode:'Offline connected planar charts, rigid box, no authored UV2; native lightmap sampling',charts:a.charts,sourceVertices:a.sourceVertices,generatedVertices:a.generatedVertices,triangles:a.bake.triangles,coveredTexels:a.bake.coveredTexels,paddedTexels:a.bake.paddedTexels,geometryBytes:a.geometryBytes,atlasBytes:atlas.bytes,offlineMs,geometryHDR,actual,expected,restore,additionalDraws:on.stats.drawCalls-off.stats.drawCalls,additionalDispatches:on.stats.dispatches-off.stats.dispatches};
 });}

// Independent native audit: a nonuniform irradiance atlas must survive the
// actual GPU-selected lower geometry, not just the CPU mesh conversion.
// Classify only the previously observed bounded interpolation diagnostic.
// This never changes the strict audit threshold or its failed status.
export function knownUV2LODFailure(message){
 const prefix='UV2 LOD HDR mismatch ';
 if(!message.startsWith(prefix))return false;
 try{const {diff,analytic,constant,restore}=JSON.parse(message.slice(prefix.length));
  return diff.channels>0&&diff.maxCodeDelta>2&&diff.maxCodeDelta<=15&&analytic.coverageMismatch===0&&analytic.interiorPixels>0&&analytic.full.maxCodeDelta<=23&&analytic.lod.maxCodeDelta<=23&&constant.hdr.channels===0&&constant.restore.channels===0&&restore.channels===0;
 }catch{return false;}
}
export function auditLightmapLOD(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,p,actant,mesh,meshes,materials,textures,sample,delta,center}=f;
 const n=32,vertices=[],uv2=[],indices=[];
 for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){vertices.push(4*x/n-2,4*y/n-2,0,0,0,1,x/n,y/n);uv2.push(x/n,y/n);}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const a=y*(n+1)+x,b=a+n+1;indices.push(a,a+1,b+1,a,b+1,b);}
 const g={vertices:Float32Array.from(vertices),uv2:Float32Array.from(uv2),indices:Uint16Array.from(indices),radius:Math.sqrt(8)},base=mesh(g),beforeOptional=r.resources.optionalLODBytes;
 const levels=await r.generateLOD(base,g,{thresholds:[10000]});meshes.push(...levels);
 check(levels.length===1&&levels[0].indexCount===6&&levels[0].uv2,'UV2 worker LOD',levels.map(m=>m.indexCount));
 const optionalBytes=r.resources.optionalLODBytes-beforeOptional;check(optionalBytes===172,'UV2 LOD budget accounting',optionalBytes);
 const texels=new Float32Array([1,.5,.25,.25,1,.5,.5,.25,1,1,1,.25]);
 const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(2,2,texels);if(!existing.has(atlas))textures.push(atlas);
 const mat=await r.createLightmappedMaterial({lightingModel:'lambert',color:[1,1,1,1],lightmap:{texture:atlas,instanced:true}});materials.push(mat);
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const e=actant('Affine UV2 receiver');e.transform.setPosition(0,0,0);e.addComponent('render',{mesh:base,material:mat,castShadows:false,lod:true,occluder:false,impostor:false});r.setLightmapChart(e,[1,1,0,0]);
 cam.transform.setPosition(0,0,12);cam.getComponent('camera').target=[0,0,0];
 const offGeometry=await r.captureGeometryNow(cam),off=await sample(),reference=center(off.pixels);
 r.lod.enabled=true;const onGeometry=await r.captureGeometryNow(cam),on=await sample(),diff=delta(off.pixels,on.pixels);
 const differences=[];for(let i=0;i<off.pixels.length&&differences.length<12;i++){const a=off.pixels[i],b=on.pixels[i];if(Math.abs(a-b)>2){const pixel=i>>2;differences.push({x:pixel%r.width,y:Math.floor(pixel/r.width),channel:i%4,a,b});}}
 // Analytic pixel-center reference for this fixed front-facing rectangle.
 // Exclude a one-pixel border from the interpolation measurement; compare
 // the entire image separately for silhouette changes and strict equality.
 const vp=r.vp,w=r.width,h=r.height,screen=(x,y)=>[(.5+.5*(vp[0]*x+vp[4]*y+vp[12])/vp[15])*w,(.5-.5*(vp[1]*x+vp[5]*y+vp[13])/vp[15])*h];
 const [u0,bottom]=screen(-2,-2),[u1,top]=screen(2,2),left=Math.min(u0,u1),right=Math.max(u0,u1);
 const analytic={bounds:[left,top,right,bottom],interiorPixels:0,coverageMismatch:0,full:{maxCodeDelta:0,sumCodeDelta:0},lod:{maxCodeDelta:0,sumCodeDelta:0}};
 const clamp=x=>Math.max(0,Math.min(1,x));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,a=off.pixels,b=on.pixels;
  if((a[i]!==a[0]||a[i+1]!==a[1]||a[i+2]!==a[2])!==(b[i]!==b[0]||b[i+1]!==b[1]||b[i+2]!==b[2]))analytic.coverageMismatch++;
  if(x+.5<left+1||x+.5>right-1||y+.5<top+1||y+.5>bottom-1)continue;
  analytic.interiorPixels++;const u=clamp(2*(x+.5-u0)/(u1-u0)-.5),v=clamp(2*(bottom-y-.5)/(bottom-top)-.5);
  for(let c=0;c<3;c++){
   const expected=half(((texels[c]*(1-u)+texels[3+c]*u)*(1-v)+(texels[6+c]*(1-u)+texels[9+c]*u)*v)/Math.PI);
   for(const [data,m] of [[a,analytic.full],[b,analytic.lod]]){const error=Math.abs(data[i+c]-expected);m.maxCodeDelta=Math.max(m.maxCodeDelta,error);m.sumCodeDelta+=error;}
  }
 }
 for(const m of [analytic.full,analytic.lod]){m.meanCodeDelta=m.sumCodeDelta/Math.max(1,3*analytic.interiorPixels);delete m.sumCodeDelta;}
 check(offGeometry.submittedTriangles===2048&&onGeometry.submittedTriangles===2&&onGeometry.lodInstances[1]===1&&reference.some(v=>v>0)&&analytic.interiorPixels>0,'UV2 LOD geometry mismatch',{offGeometry,onGeometry,analytic});
 const records={full:[],lod:[]};
 if(p.supported)for(const order of [['full','lod'],['lod','full']])for(const mode of order){r.lod.enabled=mode==='lod';p.interval=0;r.render(cam);await waitForGPUProfile(r);p.interval=1;for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const t=p.sample;check(t?.frame===frame&&t.gpuMs!=null&&!t.truncated,'UV2 LOD timing incomplete',frame);records[mode].push({cpu,gpu:t.gpuMs});}}
 p.interval=0;r.lod.enabled=false;const restored=await sample(),restore=delta(off.pixels,restored.pixels);check(restore.channels===0,'UV2 LOD restore',restore);
 const timing=p.supported?Object.fromEntries(Object.entries(records).map(([k,v])=>[k,{cpuMs:summarizeSamples(v.map(x=>x.cpu)),gpuMs:summarizeSamples(v.map(x=>x.gpu))}])):null;
 // Isolate interpolation of nonuniform irradiance from coverage and chart
 // binding: a constant, nonblack atlas must survive a LOD switch exactly.
 const constantAtlas=r.createLightmap(2,2,new Float32Array([.5,.75,1,.5,.75,1,.5,.75,1,.5,.75,1]));if(!existing.has(constantAtlas)&&!textures.includes(constantAtlas))textures.push(constantAtlas);
 const constantMat=await r.createLightmappedMaterial({lightingModel:'lambert',color:[1,1,1,1],lightmap:{texture:constantAtlas,instanced:true}});materials.push(constantMat);
 e.updateComponent('render',{material:constantMat});r.setLightmapChart(e,[1,1,0,0]);
 const constantOff=await sample();r.lod.enabled=true;const constantGeometry=await r.captureGeometryNow(cam),constantOn=await sample();r.lod.enabled=false;const constantBack=await sample();
 const constant={triangles:constantGeometry.submittedTriangles,hdr:delta(constantOff.pixels,constantOn.pixels),restore:delta(constantOff.pixels,constantBack.pixels),actual:center(constantOn.pixels),expected:[.5,.75,1].map(v=>half(v/Math.PI))};
 check(constant.triangles===2&&constant.hdr.channels===0&&constant.restore.channels===0&&constant.actual.every((v,i)=>Math.abs(v-constant.expected[i])<=2),'UV2 LOD constant HDR mismatch',constant);
 check(diff.maxCodeDelta<=2,'UV2 LOD HDR mismatch',{offGeometry,onGeometry,diff,reference,actual:center(on.pixels),differences,analytic,constant,restore,timing,sampler:'native linear clamp, no anisotropy'});
 return {mode:'Native GPU LOD with shared nonuniform HDR atlas; exact affine rectangle, not curved mesh',analytic,fullTriangles:offGeometry.submittedTriangles,lodTriangles:onGeometry.submittedTriangles,triangleReductionPercent:100*(1-onGeometry.submittedTriangles/offGeometry.submittedTriangles),atlasBytes:atlas.bytes,optionalLODBytes:optionalBytes,fullDraws:off.stats.drawCalls,lodDraws:on.stats.drawCalls,fullDispatches:off.stats.dispatches,lodDispatches:on.stats.dispatches,hdr:diff,constant,restore,timing};
 });}

// Actual overlapping coplanar instances make source-order changes visible.
// Test both native frustum and native LOD compaction, including >64 instances.
async function visibilityTiming(r,cam){
 const p=r.profiler;if(!p.supported)return null;
 const records={fast:[],ordered:[]};
 for(const order of [['fast','ordered'],['ordered','fast']])for(const mode of order){
  r.stableVisibility=mode==='ordered';p.interval=0;r.render(cam);await waitForGPUProfile(r);p.interval=1;
  for(let i=0;i<6;i++){
   p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs,draws=r.stats.drawCalls,dispatches=r.stats.dispatches;
   await waitForGPUProfile(r);const t=p.sample;check(t?.frame===frame&&t.gpuMs!=null&&!t.truncated,'Ordered visibility timing incomplete',frame);
   records[mode].push({cpu,gpu:t.gpuMs,draws,dispatches,visibility:Object.entries(t.passes).filter(([name])=>name==='GPU frustum culling'||name==='GPU frustum + Hi-Z culling'||name==='GPU LOD selection'||name==='Select opaque occluders').reduce((sum,[,ms])=>sum+ms,0)});
  }
 }
 return Object.fromEntries(Object.entries(records).map(([k,v])=>[k,{cpuMs:summarizeSamples(v.map(x=>x.cpu)),gpuMs:summarizeSamples(v.map(x=>x.gpu)),visibilityMs:summarizeSamples(v.map(x=>x.visibility)),draws:[...new Set(v.map(x=>x.draws))],dispatches:[...new Set(v.map(x=>x.dispatches))]}]));
}
export async function auditOrderedVisibility(engine,camera){const result=await fixture(engine,camera,async f=>{
 const {r,cam,p,actant,mesh,material,sample,delta,center}=f;
 const g=planeGeometry(),base=mesh({...g,uv2:undefined,vertices:new Float32Array([...g.vertices,0,0,0,0,1,0,.5,.5]),indices:new Uint16Array([0,1,4,1,2,4,2,3,4,3,0,4])}),lower=mesh({...g,uv2:undefined});
 const mat=material({unlit:true,color:[1,1,1,1]});r.lod.set(base,[lower],[10000]);
 cam.transform.setPosition(0,12,0.1);cam.getComponent('camera').target=[0,0,0];
 const add=(x,color)=>{const e=actant('Ordered overlap');e.transform.setPosition(x,0,0);e.addComponent('render',{mesh:base,material:mat,castShadows:false,lod:true,impostor:false,occluder:false,color});return e;};
 add(100,[0,0,1,1]);add(0,[1,0,0,1]);await r.prepareOrderedVisibility();r.stableVisibility=true;
 const ref=center((await sample()).pixels);check(ref[0]>0&&ref[1]===0&&ref[2]===0,'Ordered reference',ref);
 for(let i=0;i<127;i++)add(0,[0,1,0,1]);
 const results=[];
 for(const lod of [false,true]){r.lod.enabled=lod;const geometry=await r.captureGeometryNow(cam),a=await sample(),b=await sample(),c=await sample(),first=delta(a.pixels,b.pixels),second=delta(a.pixels,c.pixels),actual=center(a.pixels);check(geometry.visibleInstances===128&&geometry.submittedTriangles===128*(lod?2:4)&&actual.every((v,i)=>v===ref[i])&&first.channels===0&&second.channels===0,'Ordered GPU compaction',{lod,geometry,actual,ref,first,second});results.push({lod,geometry,actual,first,second});}
 // The Hi-Z path uses the same ordered scan. An off-center opaque box
 // activates the prepass without competing for the center pixel.
 const blocker=actant('Ordered Hi-Z occluder');blocker.transform.setPosition(4,0,0);blocker.addComponent('render',{mesh:mesh(boxGeometry()),material:mat,occluder:true,castShadows:false,lod:false});r.occlusion.enabled=true;
 const hiZ=await r.captureGeometryNow(cam),h=await sample(),h2=await sample();const hiZRepeat=delta(h.pixels,h2.pixels);check(hiZ.occlusion&&hiZ.visibleInstances===129&&center(h.pixels).every((v,i)=>v===ref[i])&&hiZRepeat.channels===0,'Ordered Hi-Z compaction',{hiZ,hiZRepeat,actual:center(h.pixels)});
 blocker.destroy();r.occlusion.enabled=false;
 r.lod.enabled=true;const timing=await visibilityTiming(r,cam);
 // Cross the 32-decision-per-lane cache limit with sparse offscreen
 // instances. With culling off, LOD also sees more than 2048 indices.
 r.stableVisibility=true;for(let i=0;i<1920;i++)add(100,[0,0,1,1]);
 const large=[];
 for(const culling of [true,false]){r.culling=culling;r.lod.enabled=!culling;const geometry=await r.captureGeometryNow(cam),a=await sample(),b=await sample(),repeat=delta(a.pixels,b.pixels),actual=center(a.pixels),count=culling?128:2049;
  check(geometry.visibleInstances===count&&geometry.submittedTriangles===count*(culling?4:2)&&actual.every((v,i)=>v===ref[i])&&repeat.channels===0,'Ordered large-range fallback',{culling,geometry,repeat,actual,ref});large.push({culling,geometry,repeat,actual});}
 return {mode:'Native frustum and LOD stable compaction, coplanar tie stress; 129 and 2049 instances',results,hiZ,hiZRepeat,timing,large};
 });
 const r=engine.renderer,p=r.profiler,saved={stable:r.stableVisibility,interval:p.interval,auto:r.impostors.auto,jobs:r.impostors.jobsPerFrame,metrics:r.geometryMetricsInterval};
 try{
  r.impostors.auto=false;r.impostors.jobsPerFrame=0;r.geometryMetricsInterval=0;p.interval=0;r.render(camera);await waitForGPUProfile(r);
  const batches=[...r.batches.values()],singletonBatches=batches.filter(b=>b.items.length===1).length;
  result.liveScene={mode:'Same paused live camera; 12 warmed samples per mode; no new impostor jobs',batches:batches.length,singletonBatches,multiInstanceBatches:batches.length-singletonBatches,timing:await visibilityTiming(r,camera)};
 }finally{r.stableVisibility=saved.stable;p.interval=0;r.impostors.auto=saved.auto;r.impostors.jobsPerFrame=saved.jobs;r.geometryMetricsInterval=saved.metrics;try{r.render(camera);await waitForGPUProfile(r);}finally{p.interval=saved.interval;}}
 return result;
}

function atlasBatchBytes(r){const buffers=new Set();for(const b of r.opaqueBatches)for(const handle of [b.instances,b.visible,b.args,b.atlasBuffer,b.material.buffer])if(handle)buffers.add(handle);return [...buffers].reduce((n,h)=>n+(r.resources.live.get(h)?.bytes??0),0);}
function auditAtlasTexture(r,textures,b){const before=new Set(r.textureManager.handles),t=r.createLightmap(b.width,b.height,b.rgb);if(!before.has(t))textures.push(t);return t;}
async function auditAtlasMaterial(r,materials,options,texture,instanced=false){const mat=await r.createLightmappedMaterial({...options,lightmap:{texture,instanced}});materials.push(mat);return mat;}
// Two translations of the same mesh have independent illumination but use
// one GPU mesh/material/atlas. Compare to independently baked textures.
export function auditReceiverAtlas(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,p,actant,mesh,material,materials,textures,sample,delta}=f;
 const g=planeGeometry(),settings={geometry:boxBakeGeometry([{pos:[3,1,0],scale:[5,.2,5],color:[0,0,0,1]}]),sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],includeDirect:true,samples:4,bounces:2,radiositySamples:8};
 const receivers=[{mesh:g,translation:[-3,0,0]},{mesh:g,translation:[3,0,0]}],start=performance.now();
 const page=bakeReceiverAtlas({...settings,receivers,tileWidth:8,padding:2}),pageMs=performance.now()-start,independentStart=performance.now();
 const separate=receivers.map(({translation})=>{const vertices=g.vertices.slice();for(let i=0;i<vertices.length;i+=8)for(let k=0;k<3;k++)vertices[i+k]+=translation[k];return bakeMeshUV2({...settings,receiver:{...g,vertices},width:8,padding:0});}),separateMs=performance.now()-independentStart;
 const independentRays=separate.reduce((n,b)=>n+b.radiosityRays,0);
 check(page.bake.coveredTexels===128&&page.bake.directVisible===64&&page.uniqueMeshes===1&&page.bake.radiosityRays*2===independentRays&&page.width*page.height===128,'Shared receiver atlas CPU coverage',{covered:page.bake.coveredTexels,visible:page.bake.directVisible,rays:page.bake.radiosityRays,independentRays});
 for(let i=0;i<2;i++){const tile=page.items[i];for(let y=0;y<8;y++)for(let x=0;x<8;x++){const a=((tile.y+y)*page.width+tile.x+x)*3,b=(y*8+x)*3;check(page.bake.rgb.subarray(a,a+3).every((v,k)=>v===separate[i].rgb[b+k]),'Shared atlas texel mismatch',{i,x,y});}}
 const texture=b=>auditAtlasTexture(r,textures,b);
 const atlas=texture(page.bake),individual=separate.map(texture),options={lightingModel:'lambert',color:[1,1,1,1]},base=material(options),m=mesh(g);
 const referenceMaterials=[];for(const t of individual)referenceMaterials.push(await auditAtlasMaterial(r,materials,options,t));const shared=await auditAtlasMaterial(r,materials,options,atlas,true);
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const es=receivers.map((item,i)=>{const e=actant('Atlas receiver '+i);e.transform.setPosition(...item.translation);e.addComponent('render',{mesh:m,material:base,castShadows:false,lod:false,impostor:false});return e;});
 cam.transform.setPosition(0,10,8);cam.getComponent('camera').target=[0,0,0];
 // Sum actual logical GPU allocations for these batches and materials,
 // not the whole fixture (which retains both alternatives for comparison).
 const off=await sample();es.forEach((e,i)=>e.updateComponent('render',{material:referenceMaterials[i]}));const reference=await sample(),referenceBatches=r.opaqueBatches.length,referenceBufferBytes=atlasBatchBytes(r);
 es.forEach((e,i)=>{e.updateComponent('render',{material:shared});r.setLightmapChart(e,page.items[i].rect);});const on=await sample(),sharedBatches=r.opaqueBatches.length,sharedBufferBytes=atlasBatchBytes(r),hdr=delta(reference.pixels,on.pixels),changed=delta(off.pixels,on.pixels);
 // Controlled comparison excludes rebinding and readback from measured frames.
 const timing=p.supported?{}:null;
 if(timing){const records={reference:[],shared:[]};for(const order of [['reference','shared'],['shared','reference']])for(const mode of order){
  es.forEach((e,i)=>{r.setLightmapChart(e,null);e.updateComponent('render',{material:mode==='shared'?shared:referenceMaterials[i]});if(mode==='shared')r.setLightmapChart(e,page.items[i].rect);});
  p.interval=0;for(let i=0;i<2;i++){r.render(cam);await waitForGPUProfile(r);}p.interval=1;
  for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const t=p.sample;check(t?.frame===frame&&t.gpuMs!=null&&!t.truncated,'Receiver atlas timing incomplete',frame);records[mode].push({cpu,gpu:t.gpuMs});}
 }p.interval=0;for(const [mode,v] of Object.entries(records))timing[mode]={cpuMs:summarizeSamples(v.map(x=>x.cpu)),gpuMs:summarizeSamples(v.map(x=>x.gpu))};}
 es.forEach(e=>{r.setLightmapChart(e,null);e.updateComponent('render',{material:base});});const restored=await sample(),restore=delta(off.pixels,restored.pixels);
 const individualAtlasBytes=individual.reduce((n,t)=>n+t.bytes,0),sharedAtlasBytes=atlas.bytes,referenceTotal=individualAtlasBytes+referenceBufferBytes,sharedTotal=sharedAtlasBytes+sharedBufferBytes;
 const padded=planReceiverAtlas({count:2,tileWidth:8,outerPadding:2});
 check(page.plan.accepted&&sharedAtlasBytes===individualAtlasBytes&&sharedTotal<=referenceTotal&&!padded.accepted,'Receiver atlas memory admission',{referenceTotal,sharedTotal,padded});
 check(changed.channels>0&&hdr.maxCodeDelta<=2&&restore.channels===0&&referenceBatches===2&&sharedBatches===1&&on.stats.drawCalls===reference.stats.drawCalls-1,'Shared receiver atlas native HDR and batching',{hdr,changed,restore,referenceBatches,sharedBatches,referenceDraws:reference.stats.drawCalls,sharedDraws:on.stats.drawCalls});
 return {mode:'One offline bake and one instanced native HDR atlas; two rigid translated receivers, one shaded by a blocker',receivers:2,uniqueMeshes:page.uniqueMeshes,coveredTexels:page.bake.coveredTexels,directVisible:page.bake.directVisible,independentRadiosityRays:independentRays,sharedRadiosityRays:page.bake.radiosityRays,separateMs,pageMs,referenceBatches,sharedBatches,referenceDraws:reference.stats.drawCalls,sharedDraws:on.stats.drawCalls,referenceDispatches:reference.stats.dispatches,sharedDispatches:on.stats.dispatches,individualAtlasBytes,sharedAtlasBytes,referenceBufferBytes,sharedBufferBytes,referenceTotal,sharedTotal,timing,paddedRejected:padded,previousCompactPageBytes:12*24*8,previousExplicitPageBytes:32*16*8,pageSize:[page.width,page.height],hdr,changed,restore};
 });}

// Bounded scene pages: five distinct irradiance patterns, two material
// groups, page capacity two. The individual-map baseline is native, too.
export function auditReceiverPages(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,materials,textures,sample,delta}=f;
 const g=planeGeometry(),receivers=Array.from({length:5},(_,i)=>({mesh:g,material:i<3?0:1,translation:[(i-2)*6,0,0]}));
 const settings={receivers,geometry:boxBakeGeometry([1,2,3,4].map(i=>({pos:[(i-2)*6,1,0],scale:[i,.2,4],color:[0,0,0,1]}))),sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],samples:4,bounces:2,radiositySamples:8,includeDirect:true,tileWidth:8,padding:2,maxTotalAtlasBytes:2560};
 const start=performance.now(),grouped=bakeReceiverPages({...settings,maxAtlasBytes:1024}),groupedMs=performance.now()-start,baselineStart=performance.now(),individual=bakeReceiverPages({...settings,maxAtlasBytes:512}),individualMs=performance.now()-baselineStart;
 const duplicate=bakeReceiverPages({...settings,receivers:receivers.slice(0,2),geometry:boxBakeGeometry([]),maxAtlasBytes:1024});
 check(grouped.admitted&&individual.admitted&&!duplicate.admitted&&duplicate.reason==='independent-dedup'&&grouped.groups===2&&grouped.pages.length===3&&individual.pages.length===5&&grouped.totalAtlasBytes===2560&&grouped.coveredTexels===320&&grouped.radiosityRays===48*8&&grouped.radiosityRays===individual.radiosityRays,'Receiver page plan',{groups:grouped.groups,pages:grouped.pages.length,admitted:grouped.admitted,duplicate:duplicate.reason,bytes:grouped.totalAtlasBytes,covered:grouped.coveredTexels,rays:grouped.radiosityRays});
 const options=[{lightingModel:'lambert',color:[1,1,1,1]},{lightingModel:'lambert',color:[.7,.85,1,1]}],bases=options.map(material),m=mesh(g);
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const es=receivers.map((item,i)=>{const e=actant('Paged receiver '+i);e.transform.setPosition(...item.translation);e.addComponent('render',{mesh:m,material:bases[item.material],castShadows:false,lod:false,impostor:false});return e;});
 cam.transform.setPosition(0,22,12);Object.assign(cam.getComponent('camera'),{target:[0,0,0],far:80});
 async function make(plan,instanced){const handles=new Set(),bindings=[];for(const page of plan.pages){const t=auditAtlasTexture(r,textures,page.bake);handles.add(t);const mat=await r.createLightmappedMaterial({...options[page.material],lightmap:{texture:t,instanced}});materials.push(mat);page.receiverIndices.forEach((id,j)=>bindings[id]={mat,rect:instanced?page.items[j].rect:null});}return {bindings,bytes:[...handles].reduce((n,t)=>n+t.bytes,0)};}
 const ref=await make(individual,false),group=await make(grouped,true);
 const apply=bindings=>es.forEach((e,i)=>{r.setLightmapChart(e,null);e.updateComponent('render',{material:bindings[i].mat});if(bindings[i].rect)r.setLightmapChart(e,bindings[i].rect);});
 const off=await sample();apply(ref.bindings);const reference=await sample(),referenceBatches=r.opaqueBatches.length,referenceBufferBytes=atlasBatchBytes(r);apply(group.bindings);const on=await sample(),sharedBatches=r.opaqueBatches.length,sharedBufferBytes=atlasBatchBytes(r),hdr=delta(reference.pixels,on.pixels),changed=delta(off.pixels,on.pixels);
 es.forEach((e,i)=>{r.setLightmapChart(e,null);e.updateComponent('render',{material:bases[receivers[i].material]});});const restore=delta(off.pixels,(await sample()).pixels);
 check(referenceBatches===5&&sharedBatches===3&&ref.bytes===2560&&group.bytes===ref.bytes&&sharedBufferBytes<=referenceBufferBytes&&on.stats.drawCalls===reference.stats.drawCalls-2&&on.stats.dispatches===reference.stats.dispatches-2&&hdr.maxCodeDelta<=2&&changed.channels>0&&restore.channels===0,'Receiver pages native HDR and resource balance',{hdr,changed,restore,referenceBatches,sharedBatches,referenceBufferBytes,sharedBufferBytes,bytes:[ref.bytes,group.bytes],draws:[reference.stats.drawCalls,on.stats.drawCalls],dispatches:[reference.stats.dispatches,on.stats.dispatches]});
 return {mode:'Five receivers, two material groups, capacity two; native comparison with individual maps',receivers:5,groups:grouped.groups,pageSizes:grouped.pages.map(p=>[p.width,p.height]),referenceBatches,sharedBatches,referenceDraws:reference.stats.drawCalls,sharedDraws:on.stats.drawCalls,referenceDispatches:reference.stats.dispatches,sharedDispatches:on.stats.dispatches,individualAtlasBytes:ref.bytes,sharedAtlasBytes:group.bytes,referenceBufferBytes,sharedBufferBytes,referenceTotal:ref.bytes+referenceBufferBytes,sharedTotal:group.bytes+sharedBufferBytes,transportPreparations:grouped.transportPreparations,radiosityRays:grouped.radiosityRays,independentRadiosityRays:grouped.radiosityRays*receivers.length,groupedMs,individualMs,duplicateRejected:{reason:duplicate.reason,individualDedupBytes:duplicate.independentDedupLowerBound,atlasBytes:duplicate.totalAtlasBytes},hdr,changed,restore};
 });}

// Real GLB bytes -> shared source mesh + world-space transport -> native atlas.
// The blocker is deliberately offline-only: the GPU has no realtime sun or shadow.
export function auditStaticGLBTransport(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,materials,textures,sample,delta,center}=f;
 const response=await fetch(new URL('./assets/bake-transport.glb',import.meta.url));if(!response.ok)throw Error('GLB transport audit asset unavailable');
 const input=await response.arrayBuffer(),start=performance.now(),transport=prepareStaticGLBTransport(input),receivers=transport.surfaces.filter(s=>s.material===0);
 const page=bakeReceiverAtlas({receivers,geometry:transport.geometry,tileWidth:8,padding:2,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],samples:4,includeDirect:true}),offlineMs=performance.now()-start;
 const expectedIrradiance=[2,0],maxError=page.items.map((t,i)=>{let e=0;for(let y=0;y<t.height;y++)for(let x=0;x<t.width;x++)for(let k=0;k<3;k++)e=Math.max(e,Math.abs(page.bake.rgb[((t.y+y)*page.width+t.x+x)*3+k]-expectedIrradiance[i]));return e;});
 check(transport.uniqueMeshes===2&&transport.triangles===6&&transport.sourceBytes===344&&transport.transportBytes===288&&receivers.length===2&&receivers[0].mesh===receivers[1].mesh&&receivers[0].matrix[12]===3&&receivers[1].matrix[12]===-3&&page.uniqueMeshes===1&&page.bake.coveredTexels===128&&page.bake.directVisible===64&&maxError.every(e=>e===0),'GLB transport preparation',{maxError,triangles:transport.triangles,visible:page.bake.directVisible,covered:page.bake.coveredTexels});
 const texturedResponse=await fetch(new URL('./assets/bake-transport-textured.glb',import.meta.url));if(!texturedResponse.ok)throw Error('Textured transport audit asset unavailable');
 const texturedInput=await texturedResponse.arrayBuffer(),texturedStart=performance.now(),textured=await prepareTexturedStaticGLBTransport(texturedInput),texturedMs=performance.now()-texturedStart;
 const red=((128/255+.055)/1.055)**2.4,expectedColors=[red*11/18,7/18,0,red*7/18,11/18,0],faceError=Math.max(...expectedColors.map((v,i)=>Math.abs(v-textured.geometry.colors[i])));
 const texturedPage=bakeReceiverAtlas({receivers:textured.surfaces.slice(0,2),geometry:textured.geometry,tileWidth:8,padding:2,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],samples:4,includeDirect:true});
 const directExact=texturedPage.bake.direct.every((v,i)=>v===page.bake.direct[i]);
 check(faceError<1e-6&&textured.uniqueImages===1&&textured.textureBytes===8&&textured.sourceBytes===368&&textured.transportBytes===transport.transportBytes&&textured.surfaces[0].faceColors===textured.surfaces[1].faceColors&&directExact,'Textured GLB transport',{faceError,directExact,textureBytes:textured.textureBytes,imageDecoders:textured.imageDecoders,actualColors:[...textured.geometry.colors.slice(0,6)],expectedColors});
 const wall={mesh:textured.surfaces[0].mesh,matrix:new Float32Array([0,-.5,0,0,1,0,0,0,0,0,.5,0,-1,1,0,1]),color:[0,0,0]},bounceSettings={center:[0,0,0],size:[1,1],width:4,samples:256,sun:{direction:[-1,-1,0],color:[1,1,1],intensity:3},sky:()=>[0,0,0],includeDirect:true};
 const colored=bakePlanar({...bounceSettings,geometry:meshBakeGeometry([{...wall,faceColors:textured.surfaces[0].faceColors}])}),black=bakePlanar({...bounceSettings,geometry:meshBakeGeometry([wall])}),bounceRGB=colored.bounce.reduce((a,v,i)=>(a[i%3]+=v,a),[0,0,0]);
 check(colored.bounceRays===black.bounceRays&&colored.bounceRays>0&&bounceRGB[0]>0&&bounceRGB[1]>0&&bounceRGB[2]===0&&black.bounce.every(v=>v===0)&&colored.direct.every((v,i)=>v===black.direct[i]),'Textured GLB diffuse bounce',{bounceRGB});

 const before=new Set(r.textureManager.handles),atlas=r.createLightmap(page.width,page.height,page.bake.rgb);if(!before.has(atlas))textures.push(atlas);
 const options={lightingModel:'lambert',color:[1,1,1,1]},base=material(options),shared=await r.createLightmappedMaterial({...options,lightmap:{texture:atlas,instanced:true}});materials.push(shared);
 const m=mesh(receivers[0].mesh),es=page.items.map((t,i)=>{const e=actant('GLB baked receiver '+i);e.transform.setLocalMatrix(t.matrix);e.addComponent('render',{mesh:m,material:base,castShadows:false,lod:false,impostor:false});return e;});
 const ambient=actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const aim=x=>{cam.transform.setPosition(x,8,6);cam.getComponent('camera').target=[x,0,0];};
 aim(3);const off=await sample();es.forEach((e,i)=>{e.updateComponent('render',{material:shared});r.setLightmapChart(e,page.items[i].rect);});
 const on=await sample(),batches=r.opaqueBatches.length,left=center(on.pixels);aim(-3);const right=center((await sample()).pixels);
 es.forEach(e=>{r.setLightmapChart(e,null);e.updateComponent('render',{material:base});});aim(3);const restore=delta(off.pixels,(await sample()).pixels),expected=half(2/Math.PI);
 check(left.every(v=>Math.abs(v-expected)<=2)&&right.every(v=>v===0)&&center(off.pixels).every(v=>v===0)&&restore.channels===0&&batches===1&&atlas.bytes===1024&&on.stats.drawCalls===off.stats.drawCalls&&on.stats.dispatches===off.stats.dispatches,'GLB native baked transport',{left,right,expected,restore,batches,bytes:atlas.bytes,draws:[off.stats.drawCalls,on.stats.drawCalls],dispatches:[off.stats.dispatches,on.stats.dispatches]});
 // End-to-end import with the public option, not manually recreated receivers.
 es.forEach(e=>e.setEnabled(false));
 const generatedResponse=await fetch('./assets/bake-transport-generated.glb');check(generatedResponse.ok,'Generated UV2 fixture HTTP',generatedResponse.status);
 const generatedInput=await generatedResponse.arrayBuffer(),imports=[];
 for(const source of [input,generatedInput]){
 const authored=await bakeStaticGLBLightmaps(source,{selectReceiver:s=>s.material===0,tileWidth:8,padding:2,texelsPerUnit:1,samples:16,sun:{direction:[0,-1,0],color:[1,1,1],intensity:0},sky:()=>[1,1,1]});
 check(authored.admitted,'GLB imported atlas admission',authored.reason);
 const layouts=authored.package.layouts??[];check(layouts.length===Number(source===generatedInput),'GLB generated layout identity',layouts.length);
 const encoded=await encodeGLBLightmapPackage(authored.package),persisted=source===generatedInput,packageInput=persisted?new URL('./assets/bake-transport-generated.wglm',import.meta.url):new Blob([encoded]);
 let model;
 try{
  model=await engine.loadGLB(source,{bakedLightmaps:packageInput,streaming:false,autoLOD:false,autoImpostor:false});
  const cs=[...engine.world.query('render')].filter(c=>model.materials.includes(c.material)&&c.lightmapChart),mat=cs[0]?.material,atlas=mat?.lightmap;
  check(cs.length===2&&cs.every(c=>c.material===mat&&c.mesh===cs[0].mesh)&&!mat.directBake&&!mat.shadowMask&&atlas.bytes<=1024&&!model.warnings.some(w=>w.includes('lightmap fallback')),'Imported atlas sharing',{receivers:cs.length,warnings:model.warnings});
  aim(3);r.bakingLights='off';const baseline=await sample();r.bakingLights='autobake';const baked=await sample(),importedLeft=center(baked.pixels);
  r.bakingLights='off';const offAgain=delta(baseline.pixels,(await sample()).pixels);r.bakingLights='autobake';model.root.transform.setPosition(1,0,0);const moved=await sample();r.bakingLights='off';const movedFallback=delta(moved.pixels,(await sample()).pixels);
  model.root.transform.setPosition(0,0,0);r.bakingLights='autobake';const restored=delta(baked.pixels,(await sample()).pixels);
  check(importedLeft.every(v=>v>0)&&center(baseline.pixels).every(v=>v===0)&&offAgain.channels===0&&movedFallback.channels===0&&restored.channels===0&&baked.stats.drawCalls===baseline.stats.drawCalls&&baked.stats.dispatches===baseline.stats.dispatches,'Imported atlas HDR or fallback',{importedLeft,offAgain,movedFallback,restored,draws:[baseline.stats.drawCalls,baked.stats.drawCalls],dispatches:[baseline.stats.dispatches,baked.stats.dispatches]});
  // Changing only the external light must clear the existing chart buffer,
  // without rebuilding or uploading matrices. Unchanged invalid frames are idle.
  ambient.color=[.25,.25,.25];ambient.intensity=1;
  const invalid=await sample(),idle=await sample(),invalidated=delta(invalid.pixels,idle.pixels);
  r.bakingLights='off';const lightingFallback=delta(invalid.pixels,(await sample()).pixels);
  ambient.color=[0,0,0];ambient.intensity=0;r.bakingLights='autobake';const lightingRestore=delta(baked.pixels,(await sample()).pixels);
  const lighting={fallback:lightingFallback,restore:lightingRestore,repeat:invalidated,instanceUploadBytes:invalid.stats.instanceUploadBytes,atlasUploadBytes:invalid.stats.lightmapInstanceUploadBytes,idleAtlasUploadBytes:idle.stats.lightmapInstanceUploadBytes};
  check(lightingFallback.channels===0&&lightingRestore.channels===0&&invalidated.channels===0&&lighting.instanceUploadBytes===0&&lighting.atlasUploadBytes===32&&lighting.idleAtlasUploadBytes===0,'Imported lighting dependency fallback',lighting);
  const format=atlas.format,bytes=atlas.bytes,owned=[...model.meshes.flatMap(m=>[m.vertex,m.index,m.uv2].filter(Boolean)),...model.materials.map(m=>m.buffer)];
  model.destroy();model=null;const released=!r.textureManager.handles.has(atlas)&&owned.every(b=>!r.resources.live.has(b));check(released,'Imported atlas owner release',released);
  imports.push({packageSource:persisted?'persisted-url':'binary-blob',encodedReferenceBytes:encoded.byteLength,receivers:cs.length,format,bytes,importedLeft,offAgain,movedFallback,restored,released,generatedLayouts:layouts.length,layoutBytes:layouts.reduce((n,l)=>n+l.uv2.byteLength+l.indices.byteLength,0),lighting,additionalDraws:baked.stats.drawCalls-baseline.stats.drawCalls,additionalDispatches:baked.stats.dispatches-baseline.stats.dispatches});
 }finally{model?.destroy();r.bakingLights='autobake';}
 }
 // Exercise real camera-driven residency without disturbing live streaming sources.
 const proc=new VisualStreaming(r,engine.world),manager=new StaticAssetStreaming(r,engine.world,proc),importer={world:engine.world,renderer:r,staticStreaming:manager,createActant:n=>engine.createActant(n)};proc.staticAssets=manager;
 let regionalModel,regional;
 try{
  regionalModel=await loadGLB(importer,generatedInput,{bakedLightmaps:new URL('./assets/bake-transport-generated.wglm',import.meta.url),streamingOptions:{lightmaps:true},autoLOD:false,autoImpostor:false});
  const settle=()=>{for(let i=0;i<10;i++)manager.update(cam);return manager.report();};
  const initial=manager.report();aim(3);const near=settle(),page=[...manager.resident.keys()][0],cs=[...page.users.values()].map(e=>e.getComponent('render')),atlas=cs[0]?.material.lightmap;
  check(!regionalModel.warnings.length&&regionalModel.streaming.primitives===2&&initial.lightmaps.residentBytes===0&&near.residentPages===1&&near.lightmaps.residentBytes===512&&cs.length===2&&cs.every(c=>c.material===cs[0].material&&c.mesh===cs[0].mesh&&c.lightmapChart),'Regional GLB initial residency',{initial,near,warnings:regionalModel.warnings});
  r.bakingLights='off';const base=await sample();r.bakingLights='autobake';const lit=await sample(),actual=center(lit.pixels);
  aim(10000);const distant=settle(),evicted=!r.textureManager.handles.has(atlas)&&!r.resources.live.has(cs[0].mesh.vertex)&&!r.resources.live.has(cs[0].material.buffer);
  regionalModel.root.transform.setPosition(1,0,0);aim(3);settle();const moved=await sample();r.bakingLights='off';const movedFallback=delta(moved.pixels,(await sample()).pixels);
  regionalModel.root.transform.setPosition(0,0,0);r.bakingLights='autobake';const returned=settle(),restored=delta(lit.pixels,(await sample()).pixels);
  check(actual.every(v=>v>0)&&center(base.pixels).every(v=>v===0)&&distant.residentPages===0&&distant.lightmaps.residentBytes===0&&evicted&&returned.lightmaps.residentBytes===512&&movedFallback.channels===0&&restored.channels===0,'Regional GLB eviction or HDR restoration',{actual,distant,evicted,returned,movedFallback,restored});
  // An evicted region must not treat new scene lighting as its authored context.
  aim(10000);settle();ambient.color=[.25,.25,.25];ambient.intensity=1;aim(3);settle();
  const stale=await sample();r.bakingLights='off';const lightingFallback=delta(stale.pixels,(await sample()).pixels);
  ambient.color=[0,0,0];ambient.intensity=0;r.bakingLights='autobake';const lightingRestore=delta(lit.pixels,(await sample()).pixels);
  check(lightingFallback.channels===0&&lightingRestore.channels===0,'Regional lighting dependency across eviction',{lightingFallback,lightingRestore});
  const residentAtlas=[...manager.resident.keys()][0].lightmaps.values().next().value.atlases.values().next().value;
  regionalModel.destroy();regionalModel=null;const after=manager.report(),released=!r.textureManager.handles.has(residentAtlas)&&after.sourceBytes===0&&after.geometryBytes===0&&after.lightmaps.residentBytes===0;check(released,'Regional GLB final release',after);
  regional={initial:initial.lightmaps,near:near.lightmaps,distant:distant.lightmaps,returned:returned.lightmaps,sourceBytes:near.sourceBytes,geometryBytes:near.geometryBytes,evicted,restored,movedFallback,lightingFallback,lightingRestore,released,afterReleaseBytes:after.lightmaps.residentBytes};
 }finally{regionalModel?.destroy();manager.close();r.bakingLights='autobake';}
 // Same real GLB mesh shared by a uniform and a nonuniform baked material.
 // Only the verified constant atlas may use automatic affine UV2 reduction.
 const responseLOD=await fetch(new URL('./assets/bake-lod-affine.glb',import.meta.url));check(responseLOD.ok,'Affine GLB fixture HTTP',responseLOD.status);
 const lodInput=await responseLOD.arrayBuffer(),lodPlan=new URL('./assets/bake-lod-affine.wglm',import.meta.url);
 let lodModel,safeLOD;
 try{
  lodModel=await engine.loadGLB(lodInput,{bakedLightmaps:lodPlan,streaming:false,lodOptions:{thresholds:[10000]}});
  const [base]=lodModel.meshes,[lower]=await base.lodReady,cs=[...engine.world.query('render')].filter(c=>lodModel.materials.includes(c.material)&&c.lightmapChart),approved=cs.find(c=>base.lod?.constantLightmaps?.has(c.material)),variable=cs.find(c=>c!==approved);
  check(!lodModel.warnings.length&&cs.length===2&&lower?.indexCount===6&&approved&&variable&&cs.every(c=>c.mesh===base)&&!base.lod.constantLightmaps.has(variable.material),'Constant atlas GLB LOD admission',{warnings:lodModel.warnings,receivers:cs.length,levels:base.lod?.meshes.map(m=>m.indexCount)});
  cam.transform.setPosition(0,0,12);cam.getComponent('camera').target=[0,0,0];
  r.lod.enabled=false;const fullGeometry=await r.captureGeometryNow(cam),full=await sample();
  r.lod.enabled=true;const reducedGeometry=await r.captureGeometryNow(cam),reduced=await sample(),hdr=delta(full.pixels,reduced.pixels);
  const batches=[...r.batches.values()].filter(b=>b.mesh===base),constantBatch=batches.find(b=>b.material===approved.material),variableBatch=batches.find(b=>b.material===variable.material);
  const correctBatchLOD=!!constantBatch?.lod&&!variableBatch?.lod;
  const noImpostors=batches.every(b=>b.impostorEligible===0&&!b.lod?.spec.impostor)&&![...r.impostors.pending.values(),...r.impostors.records.values()].some(v=>v.mesh===base);
  r.lod.enabled=false;const restoredLOD=delta(full.pixels,(await sample()).pixels);
  check(fullGeometry.submittedTriangles===4096&&reducedGeometry.submittedTriangles===2050&&reducedGeometry.lodInstances[1]===1&&correctBatchLOD&&noImpostors&&hdr.channels===0&&restoredLOD.channels===0,'Constant atlas GLB LOD native HDR',{fullGeometry,reducedGeometry,hdr,restoredLOD,noImpostors});
  const owned=[...base.lod.meshes.flatMap(m=>[m.vertex,m.index,m.uv2]),...lodModel.materials.map(m=>m.buffer)],atlases=cs.map(c=>c.material.lightmap),optionalBytes=lower.vertex.size+lower.index.size+lower.uv2.size;
  lodModel.destroy();lodModel=null;const released=owned.every(b=>!r.resources.live.has(b))&&atlases.every(a=>!r.textureManager.handles.has(a));check(released,'Constant atlas GLB LOD release',released);
  safeLOD={fullTriangles:fullGeometry.submittedTriangles,reducedTriangles:reducedGeometry.submittedTriangles,optionalBytes,hdr,restored:restoredLOD,noImpostors,released,additionalDraws:reduced.stats.drawCalls-full.stats.drawCalls,additionalDispatches:reduced.stats.dispatches-full.stats.dispatches};
 }finally{lodModel?.destroy();r.lod.enabled=false;}
 const [imported,generated]=imports;
 return {mode:'Rigid GLB hierarchy; actual imported primitive transport; one shared native atlas; no realtime sun',safeLOD,sourceBytes:transport.sourceBytes,transportBytes:transport.transportBytes,triangles:transport.triangles,uniqueMeshes:transport.uniqueMeshes,receivers:receivers.length,receiverMeshes:page.uniqueMeshes,coveredTexels:page.bake.coveredTexels,directVisible:page.bake.directVisible,maxError,left,right,expected,batches,atlasBytes:atlas.bytes,offlineMs,restore,additionalDraws:on.stats.drawCalls-off.stats.drawCalls,additionalDispatches:on.stats.dispatches-off.stats.dispatches,imported,generated,regional,textured:{imageDecoders:textured.imageDecoders,faceError,directExact,bounceRGB,bounceRays:colored.bounceRays,textureBytes:textured.textureBytes,sourceBytes:textured.sourceBytes,transportBytes:textured.transportBytes,uniqueImages:textured.uniqueImages,offlineMs:texturedMs}};
 });}

// Affine receiver geometry remains local on GPU; bake uses world-space points
// and inverse-transpose normals, with independent analytic irradiance reference.
export function auditAffineReceiverAtlas(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,materials,textures,sample,delta}=f;
 const g=planeGeometry(),matrix=new Float32Array([2,1,0,0,1,2,0,0,0,0,.5,0,4,0,0,1]),receivers=[{mesh:g,translation:[-4,0,0]},{mesh:g,matrix}];
 const page=bakeReceiverAtlas({receivers,geometry:boxBakeGeometry([]),tileWidth:8,padding:2,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[0,0,0],samples:4,includeDirect:true});
 const expected=[2,4/Math.sqrt(5)],maxError=page.items.map((t,i)=>{let error=0;for(let y=0;y<t.height;y++)for(let x=0;x<t.width;x++)for(let k=0;k<3;k++)error=Math.max(error,Math.abs(page.bake.rgb[((t.y+y)*page.width+t.x+x)*3+k]-expected[i]));return error;});
 check(maxError.every(e=>e<1e-6)&&page.uniqueMeshes===1&&page.bake.coveredTexels===128,'Affine receiver CPU irradiance',{maxError,expected});
 const texture=(width,height,rgb)=>auditAtlasTexture(r,textures,{width,height,rgb});
 const atlas=texture(page.width,page.height,page.bake.rgb),individual=expected.map(v=>texture(8,8,new Float32Array(8*8*3).fill(v))),options={lightingModel:'lambert',color:[1,1,1,1]},base=material(options),m=mesh(g);
 const refs=[];for(const t of individual)refs.push(await auditAtlasMaterial(r,materials,options,t));const shared=await auditAtlasMaterial(r,materials,options,atlas,true);
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const es=page.items.map((t,i)=>{const e=actant('Affine atlas receiver '+i);if(t.matrix)e.transform.setLocalMatrix(t.matrix);else e.transform.setPosition(...t.translation);e.addComponent('render',{mesh:m,material:base,castShadows:false,lod:false,impostor:false});return e;});
 cam.transform.setPosition(0,16,12);cam.getComponent('camera').target=[0,0,0];
 const off=await sample();es.forEach((e,i)=>e.updateComponent('render',{material:refs[i]}));const ref=await sample(),referenceBatches=r.opaqueBatches.length;
 es.forEach((e,i)=>{e.updateComponent('render',{material:shared});r.setLightmapChart(e,page.items[i].rect);});const on=await sample(),sharedBatches=r.opaqueBatches.length,hdr=delta(ref.pixels,on.pixels),changed=delta(off.pixels,on.pixels);
 // Moving one affine receiver must invalidate its chart, without affecting the other.
 const rects=()=>es.map(e=>{const c=e.getComponent('render'),b=r.opaqueBatches.find(b=>b.items.includes(c));if(!b?.atlasData)throw Error('Missing affine chart data');const i=b.items.indexOf(c);return Array.from(b.atlasData.subarray(i*4,i*4+4));});
 const originalRects=rects(),movedMatrix=matrix.slice();movedMatrix[12]+=1;es[1].transform.setLocalMatrix(movedMatrix);const moved=await sample(),movedRects=rects();es[1].transform.setLocalMatrix(matrix);const restoredMatrix=await sample(),matrixRestore=delta(on.pixels,restoredMatrix.pixels),restoredRects=rects();
 check(originalRects.every(a=>a[0]>0)&&movedRects[0].every((v,k)=>v===originalRects[0][k])&&movedRects[1].every(v=>v===0)&&restoredRects.every((a,i)=>a.every((v,k)=>v===originalRects[i][k])),'Affine chart invalidation',{originalRects,movedRects,restoredRects});
 es.forEach(e=>{r.setLightmapChart(e,null);e.updateComponent('render',{material:base});});const restored=await sample(),restore=delta(off.pixels,restored.pixels);
 check(changed.channels>0&&hdr.maxCodeDelta<=2&&matrixRestore.channels===0&&restore.channels===0&&referenceBatches===2&&sharedBatches===1&&on.stats.drawCalls===ref.stats.drawCalls-1,'Affine receiver native HDR or batching',{hdr,changed,matrixRestore,restore,referenceBatches,sharedBatches});
 return {mode:'Positive determinant affine world transform; native shared HDR atlas',expected,maxError,coveredTexels:page.bake.coveredTexels,pageSize:[page.width,page.height],atlasBytes:atlas.bytes,referenceBatches,sharedBatches,referenceDraws:ref.stats.drawCalls,sharedDraws:on.stats.drawCalls,hdr,changed,moveChanged:delta(on.pixels,moved.pixels),originalRects,movedRects,restoredRects,matrixRestore,restore};
 });}

// Preparation contract for mixed shadows. Alpha is verified via native textureLoad;
// ordinary lighting still reads RGB only. No dynamic-only caster claim yet.
export function auditStaticShadowMask(engine,camera){return fixture(engine,camera,async f=>{
 const {r,actant,mesh,materials,textures,sample,delta}=f;
 const settings={geometry:boxBakeGeometry([{pos:[2,10001,0],scale:[4,.2,5],color:[0,0,0,1]}]),center:[0,10000,0],size:[4,4],width:8,samples:16,sun:{direction:[0,-1,0],color:[1,1,1],intensity:2},sky:()=>[.25,.5,.75]};
 const indirect=bakePlanar(settings),masked=bakePlanar({...settings,shadowMask:true});
 check(masked.directVisible===32&&masked.rgb.every((v,i)=>v===indirect.rgb[i]),'Static mask offline visibility or RGB',{visible:masked.directVisible});
 const existing=new Set(r.textureManager.handles),regular=r.createLightmap(8,8,indirect.rgb),packed=r.createLightmap(8,8,masked.rgb,{shadowMask:masked.shadowMask});
 for(const t of new Set([regular,packed]))if(!existing.has(t))textures.push(t);
 // HDR textures do not carry COPY_SRC in the texture manager. Read via an
 // audit-only compute shader instead of changing runtime allocation flags.
 const d=r.device,u=GPUBufferUsage,shader=d.createShaderModule({code:`
 @group(0) @binding(0) var atlas:texture_2d<f32>;
 @group(0) @binding(1) var<storage,read_write> output:array<vec2u>;
 @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){
   let c=textureLoad(atlas,vec2i(i32(id.x%8u),i32(id.x/8u)),0);
   output[id.x]=vec2u(pack2x16float(c.rg),pack2x16float(c.ba));
 }`});
 const pipeline=await d.createComputePipelineAsync({layout:'auto',compute:{module:shader,entryPoint:'main'}});
 let output,staging,data;
 try{
  output=r.resources.buffer('static mask audit output',512,u.STORAGE|u.COPY_SRC);
  staging=r.resources.buffer('static mask audit staging',512,u.MAP_READ|u.COPY_DST);
  const group=d.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:packed.createView()},{binding:1,resource:{buffer:output}}]});
  const encoder=d.createCommandEncoder(),pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end();encoder.copyBufferToBuffer(output,0,staging,0,512);d.queue.submit([encoder.finish()]);
  await staging.mapAsync(GPUMapMode.READ);data=new Uint16Array(staging.getMappedRange()).slice();staging.unmap();
 }finally{if(staging)r.resources.release(staging);if(output)r.resources.release(output);}
 let rgbMismatches=0,maskMismatches=0,lit=0;
 for(let i=0;i<64;i++){for(let c=0;c<3;c++)rgbMismatches+=Number(data[i*4+c]!==half(masked.rgb[i*3+c]));const a=data[i*4+3];maskMismatches+=Number(a!==(masked.shadowMask[i]?0x3c00:0));lit+=Number(a===0x3c00);}
 check(rgbMismatches===0&&maskMismatches===0&&lit===32&&regular.bytes===packed.bytes,'Static mask GPU storage',{rgbMismatches,maskMismatches,lit,regular:regular.bytes,packed:packed.bytes});
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const a=await r.createLightmappedMaterial({lightingModel:'lambert',lightmap:{texture:regular}});materials.push(a);
 const b=await r.createLightmappedMaterial({lightingModel:'lambert',lightmap:{texture:packed}});materials.push(b);
 const floor=actant('Shadow mask preparation receiver');floor.transform.setPosition(0,10000,0);floor.addComponent('render',{mesh:mesh(planeGeometry()),material:a,castShadows:false,lod:false});
 const ref=await sample();floor.updateComponent('render',{material:b});const on=await sample();floor.updateComponent('render',{material:a});const restored=await sample(),hdr=delta(ref.pixels,on.pixels),restore=delta(ref.pixels,restored.pixels);
 const additionalDraws=on.stats.drawCalls-ref.stats.drawCalls,additionalDispatches=on.stats.dispatches-ref.stats.dispatches;
 check(ref.pixels.some((v,i)=>i%4!==3&&v>0)&&hdr.channels===0&&restore.channels===0&&additionalDraws===0&&additionalDispatches===0,'Static mask must preserve current indirect runtime',{hdr,restore,additionalDraws,additionalDispatches});
 return {mode:'Offline binary static solar visibility in RGBA16F alpha; native GPU readback, indirect RGB unchanged; no dynamic shadow integration',visible:lit,blocked:64-lit,referenceBytes:regular.bytes,packedBytes:packed.bytes,auditScratchBytes:1024,rgbMismatches,maskMismatches,hdr,restore,additionalDraws,additionalDispatches};
});}

// Explicit single-sun mixed coverage. Check energy at interior pixels, not
// equality of offline hard-mask and realtime filtered shadow boundaries.
export function auditMixedShadowMask(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,sh,p,actant,mesh,material,materials,textures,sample,delta,center}=f;
 const sun=actant('Mixed directional').addComponent('light',{type:'directional',bakeMode:'mixed',direction:[0,-1,0],color:[1,1,1],intensity:2,castShadows:true,shadowCascades:1,shadowDistance:12,shadowStrength:1,shadowFilter:'pcf',shadowSoftness:0});
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const g=planeGeometry(),plane=mesh(g),box=mesh(boxGeometry()),plain=material({unlit:true,color:[.2,.2,.2,1]}),mobile=material({unlit:true,color:[.3,.3,.3,1]});
 const wall=actant('Static mask blocker');wall.transform.setPosition(1,10002,0);wall.transform.setScale(1.5,.5,1.5);wall.addComponent('render',{mesh:box,material:plain,lod:false,receiveShadows:false});
 const baked=bakePlanar({geometry:boxBakeGeometry([{pos:[1,10002,0],scale:[1.5,.5,1.5],color:[0,0,0,1]}]),center:[0,10000,0],size:[4,4],width:32,samples:16,sun,sky:()=>[.2,.2,.2],shadowMask:true});
 const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(32,32,baked.rgb,{shadowMask:baked.shadowMask});if(!existing.has(atlas))textures.push(atlas);
 const mat=await r.createLightmappedMaterial({lightingModel:'lambert',lightmap:{texture:atlas,instanced:true,shadowMask:true}});materials.push(mat);
 const floor=actant('Mixed shadow receiver');floor.transform.setPosition(0,10000,0);const receiver=floor.addComponent('render',{mesh:plane,material:mat,castShadows:false,lod:false});r.setLightmapChart(floor,[1,1,0,0]);
 const aim=x=>{cam.transform.setPosition(x,10001,5);cam.getComponent('camera').target=[x,10000,0];};
 const config={mode:'shadowMask',snapshot:engine.captureBakeDependencies(),light:sun,receivers:[{receiver,atlas,rect:[1,1,0,0]}]};
 aim(1);sun.intensity=0;const indirectRight=center((await sample()).pixels);aim(-1);const indirectLeft=center((await sample()).pixels);sun.intensity=2;
 aim(1);const fullRight=await sample();engine.setDirectBake(config);const bakedRight=await sample();
 aim(-1);const lit=await sample();const actor=actant('Moving mask caster');actor.transform.setPosition(-1,10002,0);actor.transform.setScale(1.5,.5,1.5);actor.addComponent('render',{mesh:box,material:mobile,mobility:'dynamic',lod:false,receiveShadows:false});
 const mixed=await sample();sh.cache=true;await sample();engine.setDirectBake(null);const full=await sample();engine.setDirectBake(config);const again=await sample();sh.cache=false;
 actor.transform.setPosition(5,10002,0);const moved=await sample();
 const right=center(bakedRight.pixels),left=center(lit.pixels),shadow=center(mixed.pixels),near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=2);
 check(bakedRight.stats.directBake?.mask&&bakedRight.stats.shadowDrawCalls===0&&near(right,indirectRight)&&left.every((v,i)=>v>indirectLeft[i])&&near(shadow,indirectLeft)&&mixed.stats.shadowDrawCalls===1&&full.stats.shadowDrawCalls===2&&near(center(full.pixels),shadow)&&delta(mixed.pixels,again.pixels).channels===0&&near(center(moved.pixels),left),'Mixed mask energy or caster suppression',{right,left,shadow,indirectRight,indirectLeft,full:center(full.pixels),draws:[bakedRight.stats.shadowDrawCalls,mixed.stats.shadowDrawCalls,full.stats.shadowDrawCalls],state:mixed.stats.directBake});
 const records={full:[],mixed:[]};
 if(p.supported){for(const order of [['full','mixed'],['mixed','full']])for(const k of order){engine.setDirectBake(k==='mixed'?config:null);p.interval=0;r.render(cam);await waitForGPUProfile(r);p.interval=1;for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial,cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const t=p.sample;if(t?.frame!==frame||t.gpuMs==null||t.truncated)throw Error('Mixed mask timing incomplete');records[k].push({cpu,gpu:t.gpuMs,validation:r.stats.directBake?.validationMs??0});}}}
 p.interval=0;engine.setDirectBake(config);
 const timing=p.supported?Object.fromEntries(Object.entries(records).map(([k,v])=>[k,{cpuMs:summarizeSamples(v.map(x=>x.cpu)),gpuMs:summarizeSamples(v.map(x=>x.gpu)),validationMs:summarizeSamples(v.map(x=>x.validation))}])):null;
 const uncovered=actant('Uncovered dynamic receiver');uncovered.transform.setPosition(8,10000,0);uncovered.addComponent('render',{mesh:plane,material:material({lightingModel:'lambert'}),mobility:'dynamic',castShadows:false,receiveShadows:true,lod:false});const fallback=await sample();check(!fallback.stats.directBake?.active&&fallback.stats.directBake?.reason==='uncovered shadow receiver'&&fallback.stats.shadowDrawCalls===2,'Mixed mask must retain static shadows for uncovered receiver',fallback.stats.directBake);
 return {mode:'Explicit single directional mask, static opaque receivers, dynamic caster-only map; conservative full realtime fallback',indirectRight,indirectLeft,staticShadow:right,lit:left,dynamicShadow:shadow,fullStatic:center(fullRight.pixels),fullDynamic:center(full.pixels),draws:{static:fullRight.stats.shadowDrawCalls,baked:bakedRight.stats.shadowDrawCalls,mixed:mixed.stats.shadowDrawCalls,full:full.stats.shadowDrawCalls},mapBytes:{baked:bakedRight.stats.shadowMapBytes,mixed:mixed.stats.shadowMapBytes,full:full.stats.shadowMapBytes},atlasBytes:atlas.bytes,validationMs:mixed.stats.directBake.validationMs,fallback:fallback.stats.directBake.reason,timing,restore:delta(mixed.pixels,again.pixels)};
});}

// Same existing isolated HDR lifecycle; no extra runtime pass or test-only shader.
export function auditSpecularAA(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,actant,mesh,material,sample,delta,center}=f;
 cam.transform.setPosition(0,10000,5);cam.getComponent('camera').target=[0,10000,0];
 actant('Specular AA directional').addComponent('light',{type:'directional',direction:[0,0,-1],color:[1,1,1],intensity:1,castShadows:false});
 actant('Black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const quad=(s)=>mesh({vertices:new Float32Array([-1,-1,0,0,-s,1,0,0,1,-1,0,0,-s,1,1,0,1,1,0,0,s,1,1,1,-1,1,0,0,s,1,0,1]),indices:new Uint16Array([0,1,2,0,2,3]),radius:Math.SQRT2});
 const curved=quad(.6),flat=quad(0),opts={color:[.5,.5,.5,1],metallic:1,roughness:.045},off=material({...opts,specularAA:false}),on=material({...opts,specularAA:true});
 const receiver=actant('Specular AA normal gradient');receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:curved,material:off,castShadows:false,receiveShadows:false,lod:false});
 const a=await sample();receiver.updateComponent('render',{material:on});const b=await sample();receiver.updateComponent('render',{material:off});const c=await sample();
 receiver.updateComponent('render',{mesh:flat});const d=await sample();receiver.updateComponent('render',{material:on});const e=await sample();
 const varied=delta(a.pixels,b.pixels),restored=delta(a.pixels,c.pixels),flatDiff=delta(d.pixels,e.pixels),before=center(a.pixels),after=center(b.pixels);
 const peak=px=>{let max=0;for(let i=0;i<px.length;i+=4)max=Math.max(max,px[i]);return max;};
 const additionalDraws=b.stats.drawCalls-a.stats.drawCalls,additionalDispatches=b.stats.dispatches-a.stats.dispatches;
 check(varied.channels>0&&before[0]>0&&after[0]>0&&restored.channels===0&&flatDiff.channels===0&&additionalDraws===0&&additionalDispatches===0,'Specular AA native HDR',{varied,restored,flatDiff,before,after,additionalDraws,additionalDispatches});
 return {mode:'Native PBR HDR, frozen camera; normal gradient versus flat normal',varied,restored,flatDiff,centerBefore:before,centerAfter:after,peakHalfBefore:peak(a.pixels),peakHalfAfter:peak(b.pixels),additionalDraws,additionalDispatches,materialBytes:[off.buffer.size,on.buffer.size]};
});}

// Actual embedded glTF textures, compared on the same geometry and camera.
export function auditIndependentAO(engine,camera){return fixture(engine,camera,async f=>{
 const {r,cam,p,actant,mesh,sample,delta,center,textures}=f;
 const ambient=actant('Independent AO ambient').addComponent('light',{type:'ambient',color:[1,1,1],intensity:1});
 const sun=actant('Independent AO direct').addComponent('light',{type:'directional',direction:[0,-1,0],color:[1,1,1],intensity:0,castShadows:false});
 const model=await engine.loadGLB(new URL('./assets/material-ao.glb',import.meta.url),{streaming:false,autoLOD:false,autoImpostor:false});
 const variants=[],receiver=actant('Independent AO receiver');
 try{
  model.root.setEnabled(false);const [separate,packed,only]=model.materials;
  check(model.warnings.length===0&&separate.data[9]===3&&packed.data[9]===1&&only.data[9]===2&&separate.aoMap===only.aoMap,'GLB AO import',model.warnings);
  const ao=separate.aoMap,texels=await Promise.all([separate.textures[2],ao,packed.textures[2]].map(async t=>Array.from(await readRGBA8Mip(r,t,0))));receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:mesh(planeGeometry()),material:separate,castShadows:false,receiveShadows:false,lod:false});
  const use=m=>receiver.updateComponent('render',{material:m});
  const a=await sample();use(packed);const b=await sample();use(only);const c=await sample();use(separate);
  r.setMaterialTextures(separate,{aoMap:null});const noAO=await sample();r.setMaterialTextures(separate,{aoMap:ao});const restored=await sample();
  const packedDiff=delta(a.pixels,b.pixels),onlyDiff=delta(a.pixels,c.pixels),restoreDiff=delta(a.pixels,restored.pixels);
  const actual=center(a.pixels),packedActual=center(b.pixels),expected=half(.5+.5*64/255),noAOHalf=center(noAO.pixels);
  const exactTexels=texels.every((v,i)=>v.join(',')===[[255,128,0,255],[64,255,255,255],[64,128,0,255]][i].join(','));
  const timing=p.supported?{}:null;
  if(timing){const records={packed:[],separate:[]};for(const order of [['packed','separate'],['separate','packed']])for(const mode of order){
   use(mode==='packed'?packed:separate);p.interval=0;for(let i=0;i<2;i++){r.render(cam);await waitForGPUProfile(r);}p.interval=1;
   for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial;await waitForGPUProfile(r);const t=p.sample;check(t?.frame===frame&&t.gpuMs!=null&&!t.truncated,'AO timing incomplete',frame);records[mode].push(t.gpuMs);}
  }p.interval=0;use(separate);for(const [mode,v] of Object.entries(records))timing[mode]=summarizeSamples(v); }
  ambient.intensity=0;sun.intensity=1;const direct=await sample();r.setMaterialTextures(separate,{aoMap:null});const directOff=await sample();r.setMaterialTextures(separate,{aoMap:ao});const directDiff=delta(direct.pixels,directOff.pixels);
  sun.intensity=0;await r.prepareLightmapPipeline(true);const previous=new Set(r.textureManager.handles),atlas=r.createLightmap(1,1,new Float32Array([1,1,1]));if(!previous.has(atlas))textures.push(atlas);
  for(const base of [separate,packed])variants.push(r.createLightmapVariant(base,atlas));
  use(variants[0]);r.setLightmapChart(receiver,[1,1,0,0]);const lmA=await sample();use(variants[1]);r.setLightmapChart(receiver,[1,1,0,0]);const lmB=await sample();const lightmappedDiff=delta(lmA.pixels,lmB.pixels);
  const additionalDraws=a.stats.drawCalls-b.stats.drawCalls,additionalDispatches=a.stats.dispatches-b.stats.dispatches;
  check(exactTexels&&packedDiff.channels===0&&onlyDiff.channels===0&&restoreDiff.channels===0&&directDiff.channels===0&&lightmappedDiff.channels===0&&actual.every(v=>Math.abs(v-expected)<=2)&&noAOHalf.every(v=>Math.abs(v-half(1))<=2)&&additionalDraws===0&&additionalDispatches===0,'Independent AO HDR',{texels,exactTexels,actual,packedActual,expected,noAOHalf,packedDiff,onlyDiff,restoreDiff,directDiff,lightmappedDiff,additionalDraws,additionalDispatches,timing});
  return {mode:'Embedded GLB linear AO versus packed ORM, frozen native HDR',texels,exactTexels,actual,packedActual,expected,noAOHalf,timing,packedDiff,onlyDiff,restoreDiff,directDiff,lightmappedDiff,additionalDraws,additionalDispatches,materialBytes:separate.buffer.size,lightmapMaterialBytes:variants[0].buffer.size,aoTextureBytes:ao.bytes};
 }finally{receiver.destroy();for(const m of variants){r.materials.delete(m);r.resources.release(m.buffer);}model.destroy();}
});}

// Emission is a surface HDR term, independent of albedo and baked irradiance.
export function auditEmissiveHDR(engine,camera){return fixture(engine,camera,async f=>{
 const {r,actant,mesh,material,sample,center,delta,textures}=f;
 actant('Emission black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const model=await engine.loadGLB(new URL('./assets/material-emissive.glb',import.meta.url),{streaming:false,autoLOD:false,autoImpostor:false});
 const receiver=actant('Emissive HDR receiver'),variants=[];
 try{
  model.root.setEnabled(false);const [mapped,constant,off]=model.materials;
  check(!model.warnings.length&&mapped.emissiveMap?.format==='rgba8unorm-srgb','GLB emissive import',model.warnings);
  receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:mesh(planeGeometry()),material:mapped,castShadows:false,receiveShadows:false,lod:false});
  const use=m=>receiver.updateComponent('render',{material:m});
  const a=await sample();use(constant);const b=await sample();use(off);const c=await sample();use(mapped);const restored=await sample();
  const texels=Array.from(await readRGBA8Mip(r,mapped.emissiveMap,0)),exactTexels=texels.join(',')==='255,0,255,255';
  const expected=[half(2),0,half(.5)],actual=center(a.pixels),dark=center(c.pixels),constantDiff=delta(a.pixels,b.pixels),restoreDiff=delta(a.pixels,restored.pixels);
  const scalar=material({color:[.5,.25,0,1],emissive:2});use(scalar);const legacy=center((await sample()).pixels);
  await r.prepareLightmapPipeline(true);const previous=new Set(r.textureManager.handles),atlas=r.createLightmap(1,1,new Float32Array([1,1,1]));if(!previous.has(atlas))textures.push(atlas);
  const v=r.createLightmapVariant(mapped,atlas);variants.push(v);use(v);r.setLightmapChart(receiver,[1,1,0,0]);const baked=await sample();const lightmapDiff=delta(a.pixels,baked.pixels);
  const additionalDraws=a.stats.drawCalls-c.stats.drawCalls,additionalDispatches=a.stats.dispatches-c.stats.dispatches;
  const result={mode:'Native GLB emissive strength, sRGB map, black albedo and lightmap',texels,exactTexels,actual,expected,dark,legacy,constantDiff,restoreDiff,lightmapDiff,additionalDraws,additionalDispatches,materialBytes:mapped.buffer.size,lightmapMaterialBytes:v.buffer.size,textureBytes:mapped.emissiveMap.bytes};
  check(exactTexels&&actual.every((x,i)=>x===expected[i])&&dark.every(x=>x===0)&&legacy.every((x,i)=>x===[half(1),half(.5),0][i])&&!constantDiff.channels&&!restoreDiff.channels&&!lightmapDiff.channels&&!additionalDraws&&!additionalDispatches,'Emissive HDR',result);return result;
 }finally{receiver.destroy();for(const m of variants){r.materials.delete(m);r.resources.release(m.buffer);}model.destroy();}
});}

// A constant tangent-space normal lets us vary UV scale/handedness independently of texture filtering.
export function auditTangentBasis(engine,camera){return fixture(engine,camera,async f=>{
 const {r,actant,mesh,material,textures,sample,center,delta}=f;
 actant('Tangent black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const sun=actant('Tangent directional').addComponent('light',{type:'directional',direction:[-1,0,0],color:[1,1,1],intensity:Math.PI,castShadows:false});
 const make=(u,v)=>{const g=planeGeometry();for(let i=0;i<g.vertices.length;i+=8){g.vertices[i+6]*=u;g.vertices[i+7]*=v;}return mesh(g);};
 const base=make(1,1),tiny=make(1e-6,1e-6),mirror=make(-1e-6,1e-6),mirrorV=make(1e-6,-1e-6),degenerate=make(0,0);
 const previous=new Set(r.textureManager.handles),normal=r.createTexture(1,1,new Uint8Array([255,255,128,255]),{colorSpace:'linear'});if(!previous.has(normal))textures.push(normal);
 const mat=material({lightingModel:'lambert',normalMap:normal,metallic:0,specularAA:false});
 const receiver=actant('Tangent basis receiver');receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:base,material:mat,castShadows:false,receiveShadows:false,lod:false});
 const use=async m=>{receiver.updateComponent('render',{mesh:m});return sample();};
 const a=await use(base),b=await use(tiny),c=await use(mirror),d=await use(degenerate),e=await use(base);
 sun.direction=[0,0,1];const v=await use(base),w=await use(tiny),x=await use(mirrorV),y=await use(mirror);
 const expected=half(1/Math.hypot(1,1,1/255));
 const result={mode:'Native Lambert normal-map basis, uniform texture, scaled and mirrored UV',expected,reference:center(a.pixels),tiny:center(b.pixels),mirrorU:center(c.pixels),degenerate:center(d.pixels),referenceV:center(v.pixels),tinyV:center(w.pixels),mirrorV:center(x.pixels),mirrorUForV:center(y.pixels),scaledDiff:delta(a.pixels,b.pixels),scaledVDiff:delta(v.pixels,w.pixels),restored:delta(a.pixels,e.pixels),additionalDraws:b.stats.drawCalls-a.stats.drawCalls,additionalDispatches:b.stats.dispatches-a.stats.dispatches,vertexBytes:base.vertex.size};
 const near=rgb=>rgb.every(k=>Math.abs(k-expected)<=2),black=rgb=>rgb.every(k=>k===0);
 check([result.reference,result.tiny,result.referenceV,result.tinyV,result.mirrorUForV].every(near)&&[result.mirrorU,result.mirrorV,result.degenerate].every(black)&&result.scaledDiff.maxCodeDelta<=2&&result.scaledVDiff.maxCodeDelta<=2&&!result.restored.channels&&!result.additionalDraws&&!result.additionalDispatches,'Derivative tangent basis HDR',result);return result;
});}

// Compare the dynamic coating to explicit dry material parameters under identical light.
export function auditWetness(engine,camera){return fixture(engine,camera,async f=>{
 const {r,env,actant,mesh,material,textures,sample,center,delta}=f;
 actant('Wetness ambient').addComponent('light',{type:'ambient',color:[1,1,1],intensity:.25});
 actant('Wetness directional').addComponent('light',{type:'directional',direction:[0,-1,0],color:[1,1,1],intensity:1,castShadows:false});
 const dry=material({roughness:.8,weatherExposure:1}),sheltered=material({roughness:.8}),equivalent=material({color:[.65,.65,.65,1],roughness:.08}),darkOnly=material({color:[.65,.65,.65,1],roughness:.8});
 const receiver=actant('Weather exposure receiver');receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:mesh(planeGeometry()),material:dry,castShadows:false,receiveShadows:false,lod:false});
 const use=async m=>{receiver.updateComponent('render',{material:m});return sample();};
 const a=await sample();env.weather.transitionTo({wetness:.5},{duration:0});const mid=await sample();env.weather.transitionTo('wet',{duration:0});const wet=await sample();const dryProtected=await use(sheltered);
 env.weather.disable();const reference=await use(equivalent),dark=await use(darkOnly),restore=await use(dry);
 // Test the same coating when IBL is disabled and a lightmap provides irradiance.
 await r.prepareLightmapPipeline(true);const previous=new Set(r.textureManager.handles),atlas=r.createLightmap(1,1,new Float32Array([1,1,1]));if(!previous.has(atlas))textures.push(atlas);
 const baked=r.createLightmapVariant(dry,atlas),bakedReference=r.createLightmapVariant(equivalent,atlas);f.materials.push(baked,bakedReference);
 receiver.updateComponent('render',{material:baked});r.setLightmapChart(receiver,[1,1,0,0]);env.weather.transitionTo('wet',{duration:0});const b=await sample();env.weather.disable();receiver.updateComponent('render',{material:bakedReference});r.setLightmapChart(receiver,[1,1,0,0]);const c=await sample();
 const result={mode:'Native PBR wet coating versus explicit dry reference, frozen camera',dry:center(a.pixels),mid:center(mid.pixels),wet:center(wet.pixels),reference:center(reference.pixels),changed:delta(a.pixels,wet.pixels),midChanged:delta(a.pixels,mid.pixels),roughnessEffect:delta(wet.pixels,dark.pixels),protectedDiff:delta(a.pixels,dryProtected.pixels),referenceDiff:delta(wet.pixels,reference.pixels),restore:delta(a.pixels,restore.pixels),lightmappedDiff:delta(b.pixels,c.pixels),additionalDraws:wet.stats.drawCalls-a.stats.drawCalls,additionalDispatches:wet.stats.dispatches-a.stats.dispatches,materialBytes:dry.buffer.size,lightmapMaterialBytes:baked.buffer.size};
 check(result.changed.channels>0&&result.midChanged.channels>0&&result.roughnessEffect.channels>0&&!result.protectedDiff.channels&&result.referenceDiff.maxCodeDelta<=2&&!result.restore.channels&&result.lightmappedDiff.maxCodeDelta<=2&&!result.additionalDraws&&!result.additionalDispatches,'Wetness HDR',result);return result;
});}

// Standing water uses the same PBR lighting and weather clock, with no second surface pass.
export function auditPuddles(engine,camera){return fixture(engine,camera,async f=>{
 const {r,env,p,cam,actant,mesh,material,materials,textures,sample,center,delta}=f;
 actant('Puddle ambient').addComponent('light',{type:'ambient',color:[1,1,1],intensity:.25});
 actant('Puddle sun').addComponent('light',{type:'directional',direction:[0,-1,0],color:[1,1,1],intensity:1,castShadows:false});
 const previous=new Set(r.textureManager.handles),normal=r.createTexture(1,1,new Uint8Array([218,128,218,255]),{colorSpace:'linear'});if(!previous.has(normal))textures.push(normal);
 const exposed=material({roughness:.8,weatherExposure:1,normalMap:normal,specularAA:false}),protectedMat=material({roughness:.8,normalMap:normal,specularAA:false}),reference=material({color:[.65,.65,.65,1],roughness:.045});
 const receiver=actant('Puddle receiver');receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:mesh(planeGeometry()),material:exposed,castShadows:false,receiveShadows:false,lod:false});
 const weather=(options)=>env.weather.transitionTo(options,{duration:0});const use=m=>receiver.updateComponent('render',{material:m});
 weather('wet');const wet=await sample(),beforeBytes=r.resources.bytes;weather('puddles');const full=await sample(),afterBytes=r.resources.bytes,repeat=await sample();
 weather({puddles:.5});const mid=await sample();weather('wet');const restore=await sample();
 weather('puddles');use(protectedMat);const protectedWet=await sample();env.weather.disable();const protectedDry=await sample();use(reference);const ref=await sample();
 use(exposed);const dry=await sample();weather({puddles:1,wetness:0});const noMoisture=await sample();
 receiver.transform.setRotation(.7,0,0);weather('wet');const slopeWet=await sample();weather('puddles');const slopePuddle=await sample();receiver.transform.setRotation(0,0,0);
 const timing=p.supported?{}:null;
 if(timing){const records={wet:[],puddles:[]};for(const order of [['wet','puddles'],['puddles','wet']])for(const mode of order){
  weather(mode);p.interval=0;for(let i=0;i<2;i++){r.render(cam);await waitForGPUProfile(r);}p.interval=1;
  for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial;await waitForGPUProfile(r);const t=p.sample;check(t?.frame===frame&&t.gpuMs!=null&&!t.truncated,'Puddle timing incomplete',frame);records[mode].push(t.gpuMs);}
 }p.interval=0;for(const [mode,v] of Object.entries(records))timing[mode]=summarizeSamples(v);}
 await r.prepareLightmapPipeline(true);const existing=new Set(r.textureManager.handles),atlas=r.createLightmap(1,1,new Float32Array([1,1,1]));if(!existing.has(atlas))textures.push(atlas);
 const baked=r.createLightmapVariant(exposed,atlas),bakedRef=r.createLightmapVariant(reference,atlas);materials.push(baked,bakedRef);
 weather('puddles');use(baked);r.setLightmapChart(receiver,[1,1,0,0]);const lm=await sample();env.weather.disable();use(bakedRef);r.setLightmapChart(receiver,[1,1,0,0]);const lmRef=await sample();
 const result={mode:'Native horizontal standing-water coating versus explicit PBR reference',wet:center(wet.pixels),mid:center(mid.pixels),puddles:center(full.pixels),reference:center(ref.pixels),changed:delta(wet.pixels,full.pixels),midChanged:delta(wet.pixels,mid.pixels),repeat:delta(full.pixels,repeat.pixels),restore:delta(wet.pixels,restore.pixels),referenceDiff:delta(full.pixels,ref.pixels),protectedDiff:delta(protectedWet.pixels,protectedDry.pixels),dryDiff:delta(dry.pixels,noMoisture.pixels),slopeDiff:delta(slopeWet.pixels,slopePuddle.pixels),slopeCenter:center(slopeWet.pixels),lightmappedDiff:delta(lm.pixels,lmRef.pixels),additionalDraws:full.stats.drawCalls-wet.stats.drawCalls,additionalDispatches:full.stats.dispatches-wet.stats.dispatches,additionalBytes:afterBytes-beforeBytes,timing};
 check(result.changed.channels>0&&result.midChanged.channels>0&&!result.repeat.channels&&!result.restore.channels&&result.referenceDiff.maxCodeDelta<=2&&!result.protectedDiff.channels&&!result.dryDiff.channels&&!result.slopeDiff.channels&&result.slopeCenter.some(x=>x>0)&&result.lightmappedDiff.maxCodeDelta<=2&&!result.additionalDraws&&!result.additionalDispatches&&!result.additionalBytes,'Puddle HDR',result);return result;
});}

export function auditSnowCover(engine,camera){return fixture(engine,camera,async f=>{
 const {r,env,actant,mesh,material,materials,textures,sample,center,delta}=f;
 actant('Snow ambient').addComponent('light',{type:'ambient',color:[1,1,1],intensity:.25});
 actant('Snow sun').addComponent('light',{type:'directional',direction:[0,-1,0],color:[1,1,1],intensity:1,castShadows:false});
 const base={color:[.2,.1,.05,1],roughness:.2,metallic:.6},exposed=material({...base,weatherExposure:1}),protectedMat=material(base),ref=material({color:[.85,.9,.95,1],roughness:.85,metallic:0});
 const receiver=actant('Snow receiver');receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:mesh(planeGeometry()),material:exposed,castShadow:false,receiveShadows:false,lod:false});
 const weather=snowCover=>env.weather.transitionTo({snowCover},{duration:0}),use=m=>receiver.updateComponent('render',{material:m});
 weather(0);const dry=await sample(),before=r.resources.bytes;weather(1);const snow=await sample(),after=r.resources.bytes,repeat=await sample();weather(.5);const mid=await sample();weather(0);const restore=await sample();use(ref);const reference=await sample();
 use(protectedMat);const protectedDry=await sample();weather(1);const protectedSnow=await sample();
 use(exposed);receiver.transform.setRotation(1.2,0,0);weather(0);const slopeDry=await sample();weather(1);const slopeSnow=await sample();receiver.transform.setRotation(0,0,0);
 await r.prepareLightmapPipeline(true);const old=new Set(r.textureManager.handles),atlas=r.createLightmap(1,1,new Float32Array([1,1,1]));if(!old.has(atlas))textures.push(atlas);
 const baked=r.createLightmapVariant(exposed,atlas),bakedRef=r.createLightmapVariant(ref,atlas);materials.push(baked,bakedRef);use(baked);r.setLightmapChart(receiver,[1,1,0,0]);const lm=await sample();weather(0);use(bakedRef);r.setLightmapChart(receiver,[1,1,0,0]);const lmRef=await sample();
 const result={mode:'Native snow coating vs explicit PBR reference',dry:center(dry.pixels),mid:center(mid.pixels),snow:center(snow.pixels),reference:center(reference.pixels),changed:delta(dry.pixels,snow.pixels),midChanged:delta(dry.pixels,mid.pixels),repeat:delta(snow.pixels,repeat.pixels),restore:delta(dry.pixels,restore.pixels),referenceDiff:delta(snow.pixels,reference.pixels),protectedDiff:delta(protectedDry.pixels,protectedSnow.pixels),slopeDiff:delta(slopeDry.pixels,slopeSnow.pixels),slopeCenter:center(slopeDry.pixels),lightmappedDiff:delta(lm.pixels,lmRef.pixels),additionalDraws:snow.stats.drawCalls-dry.stats.drawCalls,additionalDispatches:snow.stats.dispatches-dry.stats.dispatches,additionalBytes:after-before};
 check(result.changed.channels>0&&result.midChanged.channels>0&&!result.repeat.channels&&!result.restore.channels&&result.referenceDiff.maxCodeDelta<=2&&!result.protectedDiff.channels&&!result.slopeDiff.channels&&result.slopeCenter.some(x=>x>0)&&result.lightmappedDiff.maxCodeDelta<=2&&!result.additionalDraws&&!result.additionalDispatches&&!result.additionalBytes,'Snow cover HDR',result);return result;
});}

export function auditWater(engine,camera){return fixture(engine,camera,async f=>{
 const {r,env,p,cam,actant,mesh,material,sample,center,delta}=f,previousTime=r.lastGameTime;
 // Black diffuse isolates environment specular; a directional HDR gradient reveals wave motion.
 env.enabled=true;env.background=false;env.size=8;env.source=([x,y,z])=>[1+3*(x+1),1+3*(y+1),1+3*(z+1)];env.dirty=true;
 actant('Water black ambient').addComponent('light',{type:'ambient',color:[0,0,0],intensity:0});
 const options={color:[0,0,0,1],roughness:.12},plain=material(options),water=material({...options,water:true});
 const receiver=actant('Water receiver');receiver.transform.setPosition(0,10000,0);receiver.addComponent('render',{mesh:mesh(planeGeometry()),material:plain,castShadows:false,receiveShadows:false,lod:false});
 const use=m=>receiver.updateComponent('render',{material:m}),at=async t=>{r.lastGameTime=t;return sample();};
 try{
  const reference=await at(0),before=r.resources.bytes,plainPhase=await at(1);use(water);const on=await at(0),after=r.resources.bytes,repeat=await at(0),phase=await at(1),loop=await at(8);
  use(plain);const restored=await at(0);use(water);env.enabled=false;const noReflection=await at(0),noReflectionPhase=await at(1);env.enabled=true;const reflectionRestore=await at(0);
  const timing=p.supported?{}:null;
  if(timing){const records={plain:[],water:[]};for(const order of [['plain','water'],['water','plain']])for(const k of order){use(k==='plain'?plain:water);r.lastGameTime=0;p.interval=0;for(let i=0;i<2;i++){r.render(cam);await waitForGPUProfile(r);}p.interval=1;for(let i=0;i<6;i++){p.last=-Infinity;r.render(cam);const frame=r.renderSerial;await waitForGPUProfile(r);const t=p.sample;check(t?.frame===frame&&t.gpuMs!=null&&!t.truncated,'Water timing incomplete',frame);records[k].push(t.gpuMs);}}p.interval=0;for(const [k,v] of Object.entries(records))timing[k]=summarizeSamples(v);}
  const result={mode:'Opaque PBR water, black diffuse, native HDR reflection and game clock',center:center(on.pixels),withoutReflection:center(noReflection.pixels),changed:delta(reference.pixels,on.pixels),phase:delta(on.pixels,phase.pixels),repeat:delta(on.pixels,repeat.pixels),loop:delta(on.pixels,loop.pixels),restore:delta(reference.pixels,restored.pixels),ordinaryPhase:delta(reference.pixels,plainPhase.pixels),reflectionOffPhase:delta(noReflection.pixels,noReflectionPhase.pixels),reflectionRestore:delta(on.pixels,reflectionRestore.pixels),additionalDraws:on.stats.drawCalls-reference.stats.drawCalls,additionalDispatches:on.stats.dispatches-reference.stats.dispatches,additionalBytes:after-before,materialBytes:[plain.buffer.size,water.buffer.size],timing};
  check(result.center.some(x=>x>0)&&result.withoutReflection.every(x=>x===0)&&result.changed.channels>0&&result.phase.channels>0&&!result.repeat.channels&&!result.loop.channels&&!result.restore.channels&&!result.ordinaryPhase.channels&&!result.reflectionOffPhase.channels&&!result.reflectionRestore.channels&&!result.additionalDraws&&!result.additionalDispatches&&!result.additionalBytes,'Water HDR',result);return result;
 }finally{r.lastGameTime=previousTime;}
});}
