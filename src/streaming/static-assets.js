import {geometryBounds} from '../renderer/geometry.js';
import {releaseStaticMesh} from '../gpu/resources.js';
import {VisualChunkJobs} from './chunk-jobs.js';
import {partitionStaticGeometry} from './static-partition.js';
import {staticLODBytes} from '../gpu/resource-policy.js';
import {useSimplifiedProxy} from './simplified-pages.js';
import {pageTree,prepareExactHLOD,useExactProxy} from './hierarchical-pages.js';
import {StreamingVisibility,worldBounds,boundsDistance2,classifyStreamingBounds,requestPriority,cameraReach} from './visibility-priority.js';
const MiB=1048576;
function groupPages(pages){const groups=new Map();for(const p of pages){const key=p.group??p;let list=groups.get(key);if(!list)groups.set(key,list=[]);list.push(p);}return groups;}
export class StaticAssetStreaming{
 constructor(renderer,world,procedural){this.r=renderer;this.world=world;this.procedural=procedural;this.visibility=procedural?.visibility??new StreamingVisibility(renderer,world);this.assets=new Set();this.sources=new Set();this.resident=new Map();this.bytes=0;this.sourceBytes=0;this.loaded=0;this.unloaded=0;this.failures=0;this.lastError=null;this.jobs=null;this.closed=false;this.preparing=false;this.dirty=true;this.candidates=[];this.plans=[];this.plansByPage=new Map();this.hlodEnabled=true;this.simplifiedEnabled=true;this.lastMs=0;this.uploadedBytes=0;this.partitionWorkers=0;this.partitionFallbacks=0;this.transitionBlocked=0;this.transitions=0;this.cacheHits=0;this.cacheExpired=0;this.cacheEvicted=0;this.nextCacheExpiry=Infinity;}
 cpuBudget(){return this.r.resourcePolicy.streamingSourceBudget(this.procedural?.sourceBytes??0);}
 budget(){return this.r.resourcePolicy.streamingBudget(this.bytes,this.procedural?.bytes??0);}
 async prepare(geometry,options={},signal){
  signal?.throwIfAborted();
  if(this.closed)throw Error('Static asset streaming closed');if(this.preparing||geometry.uv2)return {geometry};const limit=this.cpuBudget()-this.sourceBytes;
  if(staticLODBytes(geometry)>limit||geometry.indices.length/3<(options.minTriangles??8192))return {geometry};
  this.preparing=true;try{let result;
   if(typeof Worker==='function'){
    if(!this.jobs)this.jobs=new VisualChunkJobs({module:new URL('./static-partition.js',import.meta.url),exportName:'prepareStaticPartition',resolve:x=>x,workers:1,maxBytes:Math.max(1,this.cpuBudget())});
    if(!this.jobs.unavailable){const input={geometry,options};const transfer=[...new Set([geometry.vertices.buffer,geometry.indices.buffer])];result=(await this.jobs.submit(0,0,{chunkSize:1,input,transfer,maxBytes:limit,signal})).payload;this.partitionWorkers++;}
   }
   if(!result){if(staticLODBytes(geometry)>MiB)return {geometry};this.partitionFallbacks++;let partition=partitionStaticGeometry(geometry,{...options,maxBytes:limit});if(partition&&options.hlod!==false)partition=prepareExactHLOD(partition,limit);result={partition,geometry};}
   signal?.throwIfAborted();if(this.closed)throw Error('Static asset streaming closed');if(!result.partition)return {geometry:result.geometry};const p=result.partition;
   const asset={...p,detailBytes:p.bytes,bytes:p.sourceBytes??p.bytes,tree:p.tree??pageTree(p.pages),refs:0,proxies:[]};
   for(const page of asset.pages){page.asset=asset;page.bytes=staticLODBytes(page.geometry);page.users=new Map();page.mesh=null;}
   for(const descriptor of p.groups??[]){const children=descriptor.ids.map(id=>asset.pages[id]),proxy={...descriptor,asset,users:new Map(),mesh:null,proxy:true};const group={children,proxy};proxy.group=group;delete proxy.simplified;for(const page of children)page.group=group;asset.proxies.push(proxy);if(descriptor.simplified){const simplified={...descriptor.simplified,asset,users:new Map(),mesh:null,proxy:true,group};group.simplified=simplified;asset.proxies.push(simplified);}}
   delete asset.groups;this.assets.add(asset);this.sourceBytes+=asset.bytes;return {asset};
  }finally{this.preparing=false;}}
 // UV2 geometry is kept whole; splitting or HLOD could invalidate its charts.
 prepareWhole(geometry,atlases){
  if(this.closed||!geometry?.uv2)return null;
  const detailBytes=staticLODBytes(geometry),bytes=detailBytes+[...atlases].reduce((n,a)=>n+a.rgb.byteLength,0);
  if(detailBytes>Math.min(8*MiB,Math.floor(this.r.resourcePolicy.plan.trackedTarget/32))||bytes>this.cpuBudget()-this.sourceBytes)return null;
  const {low,high}=geometryBounds(geometry);
  const page={geometry,low,high,bytes:detailBytes,users:new Map(),mesh:null};
  const asset={pages:[page],proxies:[],refs:0,detailBytes,bytes,tree:{low,high,id:0},atlases};page.asset=asset;
  for(const a of atlases)a.assetRefs=(a.assetRefs??0)+1;
  this.assets.add(asset);this.sourceBytes+=bytes;return asset;
 }
 discard(asset){if(!asset||asset.refs||!this.assets.delete(asset))return;this.sourceBytes-=asset.bytes;for(const a of asset.atlases??[])if(--a.assetRefs===0)a.rgb=null;asset.atlases?.clear();for(const page of [...asset.pages,...asset.proxies]){this.release(page);page.geometry=null;page.group=null;}asset.pages.length=0;asset.proxies.length=0;asset.tree=null;this.dirty=true;}
 register(actant,asset,config){if(this.closed||!this.assets.has(asset))throw Error('Invalid streamed static asset');const s={actant,asset,config,leaves:new Map(),wanted:new Map(),activePages:new Set(),version:-1,active:false};asset.refs++;this.sources.add(s);this.dirty=true;return s;}
 detach(page,s,retain=false){const e=page.users.get(s);if(!e)return;e.destroy();page.users.delete(s);s.activePages.delete(page);
  const atlas=s.config.lightmap?.atlas,group=page.lightmaps?.get(atlas);
  if(group&&--group.refs===0){this.procedural.releaseLightmaps(group);page.lightmaps.delete(atlas);}
  if(!retain&&!page.users.size)this.release(page);}
 release(page){if(!page.mesh)return;for(const s of page.users.keys())this.detach(page,s,true);const mesh=page.mesh;releaseStaticMesh(this.r,mesh);this.bytes-=page.bytes;this.resident.delete(page);page.mesh=null;this.unloaded++;}
 // Map values are deadlines for unreferenced GPU pages, zero for admitted pages.
 // Never retain another representation of active coverage at its expense.
 evictCached(required=Infinity){let freed=0;if(required<=0)return freed;for(const [page,until] of this.resident){if(!until)continue;this.release(page);this.cacheEvicted++;freed+=page.bytes;if(freed>=required)break;}if(freed)this.dirty=true;return freed;}
 expireCache(now){if(now<this.nextCacheExpiry)return;this.nextCacheExpiry=Infinity;for(const [page,until] of this.resident){if(!until)continue;if(until<=now){this.release(page);this.cacheExpired++;this.dirty=true;}else this.nextCacheExpiry=Math.min(this.nextCacheExpiry,until);}}
 unregister(s){if(!this.sources.delete(s))return;for(const [page,until] of this.resident)if(until&&page.asset===s.asset)this.release(page);for(const page of s.activePages)this.detach(page,s);s.wanted.clear();s.leaves.clear();s.asset.refs--;this.discard(s.asset);this.dirty=true;this.plans=[];this.plansByPage.clear();if(!this.sources.size){this.candidates=[];this.accepted?.clear();this.cursor=0;this.lastEye=null;}}
 attach(page,s){if(page.users.has(s)||!s.actant.active)return;const e=this.world.createActant(page.proxy?(page.geometricError>0?'HLOD simplified proxy':'HLOD exact proxy'):'Streamed geometry');let group,created=false;
  const {lightmap,...config}=s.config;
  try{
   if(lightmap){page.lightmaps??=new Map();group=page.lightmaps.get(lightmap.atlas);if(!group){group={owner:{},atlases:new Map(),variants:new Map(),materials:[],fallbacks:0,sourceBytes:0,refs:0};page.lightmaps.set(lightmap.atlas,group);created=true;}
    try{config.material=this.procedural.regionalMaterial(s.config,group,0);}
    catch(error){this.failures++;this.lastError=String(error.message??error);if(created){this.procedural.releaseLightmaps(group);page.lightmaps.delete(lightmap.atlas);group=null;created=false;}}
   }
   s.actant.addChild(e);e.addComponent('render',{...config,mesh:page.mesh,lod:false,impostor:false,mobility:'static'});
   if(lightmap&&config.material!==s.config.material)this.r.setLightmapChart(e,lightmap.rect,lightmap.matrix);
   page.users.set(s,e);s.activePages.add(page);if(group)group.refs++;
  }catch(err){e.destroy();if(created){this.procedural.releaseLightmaps(group);page.lightmaps.delete(lightmap.atlas);}throw err;}
 }
 select(s,transform,eye,reach,snapshot,profile){
  const leaves=new Map();const visit=node=>{const b=worldBounds(node,transform),d=boundsDistance2(b,eye);if(d>reach*reach*1.21)return;if(node.id!==undefined){const page=s.asset.pages[node.id];if(d<=reach*reach||s.leaves.has(page)){const hint=classifyStreamingBounds(snapshot,b);leaves.set(page,{d,hint,priority:requestPriority(d,hint)});}}else{visit(node.left);visit(node.right);}};visit(s.asset.tree);
  const wanted=new Map(leaves);for(const exact of this.hlodEnabled?s.asset.proxies:[]){const group=exact.group;if(exact!==group.proxy)continue;let proxy=exact;if(!group.children.every(p=>leaves.has(p)))continue;const bounds=worldBounds(proxy,transform),d=boundsDistance2(bounds,eye);if(!useExactProxy(bounds,d,snapshot?.pixelScale,profile,s.wanted.has(exact)||s.wanted.has(group.simplified)))continue;if(this.simplifiedEnabled&&group.simplified&&useSimplifiedProxy(group.simplified.geometricError,transform,bounds,snapshot,profile,s.wanted.has(group.simplified)))proxy=group.simplified;for(const p of group.children)wanted.delete(p);const hint=classifyStreamingBounds(snapshot,bounds);wanted.set(proxy,{d,hint,priority:requestPriority(d,hint)});}
  s.leaves=leaves;s.wanted=wanted;
 }
 // Reserve both representations only during a transition; preserve old coverage
 // until every requested replacement is ready. If overlap does not fit, keep old.
 replan(cap,eye,reach,now){
  this.dirty=false;this.lastBudget=cap;this.transitionBlocked=0;const tasks=[];const accepted=new Set(),entries=new Map();let bytes=0;
  for(const s of this.sources){const groups=groupPages(s.wanted.keys()),old=groupPages(s.activePages);for(const [key,target] of groups){const current=old.get(key)??[];tasks.push({s,target,current,d:Math.min(...target.map(p=>s.wanted.get(p).d)),transition:current.length>0&&(current.find(p=>p.proxy)!==target.find(p=>p.proxy))});}}
  // Cached procedural tiles cannot displace requested imported coverage.
  const demand=new Set();let requestedBytes=0;for(const task of tasks)for(const page of task.target)if(!demand.has(page)){demand.add(page);requestedBytes+=page.bytes;}
  if(requestedBytes>cap){this.procedural?.evictCached(requestedBytes-cap);cap=this.budget();this.lastBudget=cap;}
  tasks.sort((a,b)=>a.d-b.d);this.plans=[];
  const fits=list=>bytes+[...new Set(list)].reduce((n,p)=>n+(accepted.has(p)?0:p.bytes),0)<=cap;
  const reserve=p=>{if(!accepted.has(p)){accepted.add(p);bytes+=p.bytes;}};
  const add=(p,s)=>{reserve(p);const v=s.wanted.get(p);let e=entries.get(p);if(!e)entries.set(p,e={page:p,...v});else{if(v.priority<e.priority||v.priority===e.priority&&v.hint<e.hint){e.priority=v.priority;e.hint=v.hint;}e.d=Math.min(e.d,v.d);}};
  // First budget the stable visible coverage. Only spend remaining headroom
  // on overlap; an early transition must not evict later existing groups.
  const deferred=[];
  for(const task of tasks){const {s,target,current,transition}=task;
   if(transition&&fits(current)){for(const p of current)reserve(p);const plan={...task,target:[],fallback:true};this.plans.push(plan);deferred.push({plan,target});continue;}
   const allowed=[];for(const p of target.sort((a,b)=>s.wanted.get(a).d-s.wanted.get(b).d))if(fits([p])){add(p,s);allowed.push(p);}
   this.plans.push({...task,target:allowed,transition:false});if(transition)this.transitionBlocked++;
  }
  for(const {plan,target} of deferred){if(fits(target)){for(const p of target)add(p,plan.s);plan.target=target;plan.fallback=false;}else this.transitionBlocked++;}
  const retainBySource=new Map();for(const plan of this.plans){let keep=retainBySource.get(plan.s);if(!keep)retainBySource.set(plan.s,keep=new Set());for(const p of plan.target)keep.add(p);if(plan.transition||plan.fallback)for(const p of plan.current)keep.add(p);}
  // Cache only spatial exits just beyond the existing 10% distance hysteresis.
  // A pure frustum/occlusion hint is never a reason to detach a shadow caster.
  const cacheable=new Set();
  for(const s of this.sources)for(const p of s.activePages)if(!retainBySource.get(s)?.has(p)){
   if(s.actant.active&&!s.wanted.has(p)&&!demand.has(p)&&!p.proxy){const d=boundsDistance2(worldBounds(p,s.actant.transform.update()),eye);if(d>reach*reach*1.21&&d<=reach*reach*1.5625)cacheable.add(p);}
   this.detach(p,s,true);
  }
  let coldBytes=0;const ttl=this.r.resourcePolicy.streamingCacheTTL(),coldCap=Math.min(Math.max(0,cap-bytes),this.lastCacheBudget=this.r.resourcePolicy.streamingCacheBudget());
  this.nextCacheExpiry=Infinity;
  for(const [page,previous] of this.resident){
   if(accepted.has(page)){if(previous){this.cacheHits++;this.resident.set(page,0);}continue;}
   const until=previous||(cacheable.has(page)?now+ttl:0);
   if(ttl>0&&until>now&&!page.users.size&&!demand.has(page)&&coldBytes+page.bytes<=coldCap){this.resident.set(page,until);coldBytes+=page.bytes;this.nextCacheExpiry=Math.min(this.nextCacheExpiry,until);}
   else{if(previous)this.cacheEvicted++;this.release(page);}
  }
  this.plansByPage.clear();for(const plan of this.plans)for(const page of plan.target){let list=this.plansByPage.get(page);if(!list)this.plansByPage.set(page,list=[]);list.push(plan);}
  this.accepted=accepted;this.candidates=[...entries.values()].sort((a,b)=>a.priority-b.priority||a.d-b.d);this.cursor=0;this.syncAttachments();
 }
 syncAttachments(plans=this.plans){for(const plan of plans){const {s,target,current,transition,fallback}=plan;if(fallback||!s.actant.active||transition&&!target.every(p=>p.mesh))continue;
  const attached=[];try{for(const p of target)if(p.mesh&&!p.users.has(s)){this.attach(p,s);attached.push(p);}}
  catch(error){for(const p of attached)this.detach(p,s,true);this.failures++;this.lastError=String(error.message??error);continue;}
  if(transition){for(const p of current)if(!target.includes(p))this.detach(p,s,true);plan.transition=false;plan.current=[];this.transitions++;this.dirty=true;}
 }}
 update(camera,{allowUpload=true,now=performance.now()}={}){if(this.closed||!this.sources.size)return false;const begin=performance.now();try{
  this.expireCache(now);
  for(const s of this.sources){if(s.actant.destroyed)this.unregister(s);else if(!s.actant.active&&s.active)for(const [page,until] of this.resident)if(until&&page.asset===s.asset)this.release(page);}
  if(!this.sources.size)return false;const reach=cameraReach(camera?.getComponent('camera'),this.r);if(!camera?.active||!reach){if(this.lastCacheBudget!==this.r.resourcePolicy.streamingCacheBudget()||this.bytes>this.budget())this.evictCached();return false;}
  const m=camera.transform.update(),eye=[m[12],m[13],m[14]];
  if(this.lastEye&&Math.hypot(eye[0]-this.lastEye[0],eye[1]-this.lastEye[1],eye[2]-this.lastEye[2])>reach)this.evictCached();this.lastEye=eye;
  const snapshot=this.visibility.snapshot(camera),profile=this.r.lod?.adaptiveProfile??this.r.resourcePolicy.plan.lodProfile,signature=eye.join(',')+','+reach+','+(snapshot?.revision??0)+','+profile+','+this.hlodEnabled+','+this.simplifiedEnabled,changed=signature!==this.signature;this.signature=signature;
  for(const s of this.sources){const active=s.actant.active,transform=s.actant.transform.update(),version=s.actant.transform.version;if(!changed&&version===s.version&&active===s.active)continue;s.version=version;s.active=active;this.dirty=true;if(active)this.select(s,transform,eye,reach,snapshot,profile);else{s.wanted.clear();s.leaves.clear();}}
  const cap=this.budget();if(this.dirty||cap!==this.lastBudget||this.lastCacheBudget!==this.r.resourcePolicy.streamingCacheBudget())this.replan(cap,eye,reach,now);
  if(!allowUpload)return false;while(this.cursor<this.candidates.length){const e=this.candidates[this.cursor++],page=e.page;if(page.mesh)continue;if(this.bytes+page.bytes>this.budget()){this.dirty=true;break;}
   try{page.mesh=this.r.createMesh(page.geometry,{rigidGLB:!page.proxy});page.mesh.boundsCenter=page.low.map((v,i)=>(v+page.high[i])*.5);page.mesh.boundsRadius=Math.hypot(...page.high.map((v,i)=>(v-page.low[i])*.5));this.resident.set(page,0);this.bytes+=page.bytes;this.loaded++;this.uploadedBytes+=page.bytes;this.syncAttachments(this.plansByPage.get(page)??[]);}catch(error){this.release(page);this.failures++;this.lastError=String(error.message??error);}return true;
  }return false;
 }finally{this.lastMs=performance.now()-begin;}}
 retryFailed(){this.failures=0;this.lastError=null;this.dirty=true;}
 meshesFor(sources){return [...new Set(sources.flatMap(s=>[...s.activePages].map(p=>p.mesh)))];}
 report(){const pages=[...this.resident.keys()],proxies=pages.filter(p=>p.proxy),all=[...this.assets];const atlases=new Set();let fallbackReceivers=0,cachedPages=0,cachedBytes=0;for(const p of pages){if(this.resident.get(p)>0){cachedPages++;cachedBytes+=p.bytes;}for(const group of p.lightmaps?.values()??[])for(const h of group.atlases.values())if(h)atlases.add(h);for(const [s,e] of p.users)if(s.config.lightmap&&!e.getComponent('render')?.material.lightmap)fallbackReceivers++;}return {lightmaps:{residentAtlases:atlases.size,residentBytes:[...atlases].reduce((n,h)=>n+h.bytes,0),fallbackReceivers},assets:this.assets.size,sources:this.sources.size,totalPages:all.reduce((n,a)=>n+a.pages.length,0),detailSourceBytes:all.reduce((n,a)=>n+a.detailBytes,0),sourceBytes:this.sourceBytes,sourceBudget:this.cpuBudget(),residentPages:this.resident.size,cache:{pages:cachedPages,bytes:cachedBytes,budgetBytes:this.r.resourcePolicy.streamingCacheBudget(),hits:this.cacheHits,expired:this.cacheExpired,evicted:this.cacheEvicted,ttlMs:this.r.resourcePolicy.streamingCacheTTL()},geometryBytes:this.bytes,geometryBudget:this.budget(),residentTriangles:pages.reduce((n,p)=>n+p.geometry.indices.length/3,0),desiredPages:this.accepted?.size??0,loadedPages:this.loaded,unloadedPages:this.unloaded,uploadedBytes:this.uploadedBytes,failures:this.failures,lastError:this.lastError,partitionWorkers:this.partitionWorkers,partitionFallbacks:this.partitionFallbacks,hlod:{simplifiedSourceBytes:all.reduce((n,a)=>n+(a.simplifiedSourceBytes??0),0),simplifiedProxies:all.reduce((n,a)=>n+a.proxies.filter(p=>p.geometricError>0).length,0),residentSimplifiedProxies:proxies.filter(p=>p.geometricError>0).length,activeSimplifiedInstances:proxies.filter(p=>p.geometricError>0).reduce((n,p)=>n+p.users.size,0),availableProxies:all.reduce((n,a)=>n+a.proxies.length,0),residentProxies:proxies.length,proxySourceBytes:all.reduce((n,a)=>n+(a.proxySourceBytes??0),0),transitions:this.transitions,transitionBlocked:this.transitionBlocked,activeProxyInstances:proxies.reduce((n,p)=>n+p.users.size,0),activeRenderPages:[...this.sources].reduce((n,s)=>n+s.activePages.size,0),activeTriangles:[...this.sources].reduce((n,s)=>n+[...s.activePages].reduce((q,p)=>q+p.geometry.indices.length/3,0),0)},priority:{outside:this.candidates.filter(e=>e.hint===1).length,occluded:this.candidates.filter(e=>e.hint===2).length,occluderScans:this.visibility.scanCount},updateMs:this.lastMs};}
 close(){this.closed=true;this.jobs?.close();for(const s of [...this.sources])this.unregister(s);for(const a of [...this.assets])this.discard(a);this.candidates=[];this.plans=[];this.plansByPage.clear();this.accepted?.clear();}
}
