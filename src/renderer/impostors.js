import {createVertexVariants,meshPipeline,vertexLayouts} from '../gpu/vertex-layout.js';
import {SPECULAR_MODE} from './material-policy.js';
import {releaseStaticMesh} from '../gpu/resources.js';
import { lodFlags } from './mobility.js';
import { materialWGSL, normalWGSL, ormWGSL } from './shaders.js';
import { lookAt, multiply, orthographic } from '../core/math.js';
import { buf, makeGroup } from '../gpu/bindings.js';

const FORMATS=['rgba8unorm-srgb','rgba8unorm','rgba8unorm'];
const FACES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const TILE=64, GUTTER=4, MIPS=3, SLOTS=4;
const VERTEX=vertexLayouts[32];
export function atlasSlot(slot){if(!Number.isInteger(slot)||slot<0||slot>=SLOTS)throw Error('Impostor slot inválido');return [slot%2*3,Math.floor(slot/2)*2];}
export function atlasMipRegion(slot,level){
 if(!Number.isInteger(level)||level<0||level>=MIPS)throw Error('Impostor mip inválido');
 const [x,y]=atlasSlot(slot);return [x*TILE>>level,y*TILE>>level,3*TILE>>level,2*TILE>>level];
}
export function atlasBytes(tile=TILE){let n=0;for(let i=0;i<MIPS;i++)n+=(6*tile>>i)*(4*tile>>i)*12;return n;}
export function captureMatrix(radius,face){
    if(!(radius>0)||!FACES[face])throw Error('Impostor captura inválida');
    const d=FACES[face],eye=d.map(x=>x*radius*2);
    return multiply(orthographic(-radius,radius,-radius,radius,radius*.5,radius*3.5),lookAt(eye,[0,0,0],face===2||face===3?[0,0,1]:[0,1,0]));
}
export function appendImpostor(base,quad,threshold=12){
    const spec=base.lod??{meshes:[base],thresholds:[]};
    if(!Number.isFinite(threshold)||threshold<=0||spec.meshes.length>=5||spec.meshes.at(-1).indexCount<=quad.indexCount)return null;
    const limit=spec.thresholds.at(-1)??Infinity;
    return {meshes:[...spec.meshes,quad],thresholds:[...spec.thresholds,spec.distanceMode?(spec.impostorDistance??threshold):Math.min(threshold,limit*.5)],impostor:true};
}
const bakeWGSL=materialWGSL+normalWGSL+ormWGSL+/* wgsl */`
@group(0) @binding(0) var<uniform> vp:mat4x4f;
struct Out { @builtin(position) clip:vec4f,@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f }
@vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f)->Out{var o:Out;o.clip=vp*vec4f(p,1);o.p=p;o.n=n;o.uv=uv;return o;}
struct Targets {@location(0) albedo:vec4f,@location(1) normal:vec4f,@location(2) orm:vec4f}
@fragment fn fs(v:Out)->Targets{var o:Targets;o.albedo=vec4f(textureSample(baseTexture,baseSampler,v.uv).rgb,1);o.normal=vec4f(surfaceNormal(v.n,v.p,v.uv)*.5+.5,1);o.orm=vec4f(surfaceORM(v.uv),1);return o;}
`;
const mipWGSL=/* wgsl */`
@group(0) @binding(0) var albedo:texture_2d<f32>;
@group(0) @binding(1) var normals:texture_2d<f32>;
@group(0) @binding(2) var orm:texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));return vec4f(p[i],0,1);}
struct Targets {@location(0) albedo:vec4f,@location(1) normal:vec4f,@location(2) orm:vec4f}
@fragment fn fs(@builtin(position) p:vec4f)->Targets{
 let origin=vec2i(p.xy)*2;var a=vec3f(0);var n=vec3f(0);var m=vec3f(0);var coverage=0.0;
 for(var y=0;y<2;y++){for(var x=0;x<2;x++){let q=origin+vec2i(x,y);let s=textureLoad(albedo,q,0);a+=s.rgb*s.a;n+=textureLoad(normals,q,0).rgb*s.a;m+=textureLoad(orm,q,0).rgb*s.a;coverage+=s.a;}}
 let divisor=max(coverage,0.0001);var o:Targets;o.albedo=vec4f(a/divisor,coverage*.25);o.normal=vec4f(n/divisor,coverage*.25);o.orm=vec4f(m/divisor,coverage*.25);return o;
}`;
export class ImpostorManager {
 constructor(r){
     this.r=r;
     this._enabled=true;
     this.auto=true;
     this.threshold=null;
     this.minInstances=2;
     this.singleInstanceTriangles=256;
     this.minTriangles=64;
     this.budgetBytes=16*1024*1024;
     this.jobsPerFrame=1;
     this.pages=[];
     this.records=new Map();
     this.pending=new Map();
     this.failed=new Set();
     this.revision=-1;
     this.baked=0;
     this.error=null;
 }
 get enabled(){return this._enabled;}
 set enabled(value){value=!!value;if(this._enabled===value)return;this._enabled=value;if(!value)this.clear();this.revision=-1;}
 async init(module){
     const d=this.r.device,targets=FORMATS.map(format=>({format}));
     const a=await module(bakeWGSL,'Impostor baker'),b=await module(mipWGSL,'Impostor atlas mips');
     this.baker=await createVertexVariants(this.r,{layout:d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'uniform'}}]}),this.r.pipeline.getBindGroupLayout(1)]}),vertex:{module:a,entryPoint:'vs',buffers:[VERTEX]},fragment:{module:a,entryPoint:'fs',targets},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}});
     this.mip=await d.createRenderPipelineAsync({layout:'auto',vertex:{module:b,entryPoint:'vs'},fragment:{module:b,entryPoint:'fs',targets}});
 }
 key(mesh,material){return `${mesh.id}:${material.id}`;}
 request(mesh,material){
     if(material.data?.[SPECULAR_MODE]>0||material.lightmap||material.water||material.emissiveMap||material.customPipeline||(material.alphaMode??'opaque')!=='opaque'||!this.enabled||!this.r.meshes.has(mesh)||!this.r.materials.has(material)||mesh.radius<=0||mesh.indexCount<=6)return false;
     const key=this.key(mesh,material);
     if(this.records.has(key)||this.pending.has(key))return true;
     this.failed.delete(key);
     this.pending.set(key,{key,mesh,material});
     return true;
 }
 discover(){
     const r=this.r;
     if(!this.enabled||!this.auto||this.revision===r.world.revision)return;
     this.revision=r.world.revision;
     const counts=new Map();
     for(const b of r.batches.values()){
         if(b.mesh.indexCount/3<this.minTriangles)continue;
         const n=b.impostorEligible??b.items.reduce((a,c)=>a+Number(lodFlags(c)===0),0);
         const key=this.key(b.mesh,b.material),v=counts.get(key)??{mesh:b.mesh,material:b.material,n:0};
         v.n+=n;
         counts.set(key,v);
     }
     for(const [key,v] of counts){
         const triangles=v.mesh.indexCount/3;
         const eligible=v.n>=this.minInstances||(v.n===1&&triangles>=this.singleInstanceTriangles);
         if(eligible&&!this.failed.has(key))this.request(v.mesh,v.material);
     }
 }
 createPage(){
     const r=this.r;
     if((this.pages.length+1)*atlasBytes()>this.budgetBytes)return null;
     if(r.device.limits.maxTextureDimension2D<TILE*6)return null;
     const u=GPUTextureUsage;
     const textures=FORMATS.map(format=>r.resources.texture('impostor atlas '+format,{size:[TILE*6,TILE*4],format,mipLevelCount:MIPS,usage:u.RENDER_ATTACHMENT|u.TEXTURE_BINDING|u.COPY_DST},atlasBytes()/3));
     const page={textures,slots:Array(SLOTS).fill(null)};
     this.pages.push(page);
     return page;
 }
 getSlot(){let page=this.pages.find(p=>p.slots.includes(null));if(!page)page=this.createPage();return page?{page,slot:page.slots.indexOf(null)}:null;}
 createScratch(){
     if(this.scratch)return this.scratch;
     const r=this.r,u=GPUTextureUsage,size=[TILE*3,TILE*2],bytes=size[0]*size[1]*4;
     const textures=FORMATS.map(format=>r.resources.texture('impostor bake scratch',{size,format,usage:u.RENDER_ATTACHMENT|u.COPY_SRC},bytes));
     const depth=r.resources.texture('impostor bake depth',{size,format:'depth32float',usage:u.RENDER_ATTACHMENT},bytes);
     const matrices=FACES.map(()=>r.resources.buffer('impostor view',64,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST));
     const groups=matrices.map(matrix=>makeGroup(r.device,this.baker,0,[buf(matrix)]));
     return this.scratch={textures,depth,matrices,groups,bytes:bytes*4+384};
 }
 quad(){
     if(!this.proxy)this.proxy=this.r.createMesh({vertices:new Float32Array([-1,-1,0,0,0,1,0,0, 1,-1,0,0,0,1,1,0, 1,1,0,0,0,1,1,1, -1,1,0,0,0,1,0,1]),indices:new Uint16Array([0,1,2,0,2,3]),radius:Math.SQRT2});
     return this.proxy;
 }
 bake(job,slotInfo){const r=this.r,d=r.device,{page,slot}=slotInfo,{mesh,material,key}=job;const [x,y]=atlasSlot(slot),scratch=this.createScratch();const encoder=d.createCommandEncoder({label:'Impostor bake'});const pass=encoder.beginRenderPass({label:'Six-view impostor capture',colorAttachments:scratch.textures.map(t=>({view:t.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]})),depthStencilAttachment:{view:scratch.depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}});pass.setPipeline(meshPipeline(r,this.baker,mesh));pass.setBindGroup(1,material.group);pass.setVertexBuffer(0,mesh.vertex);pass.setIndexBuffer(mesh.index,mesh.indexFormat);
  for(let i=0;i<6;i++){
      d.queue.writeBuffer(scratch.matrices[i],0,captureMatrix(mesh.radius,i));
      pass.setBindGroup(0,scratch.groups[i]);
      pass.setViewport(i%3*TILE+GUTTER,Math.floor(i/3)*TILE+GUTTER,TILE-GUTTER*2,TILE-GUTTER*2,0,1);
      pass.drawIndexed(mesh.indexCount);
  }
  pass.end();
  for(let i=0;i<3;i++)encoder.copyTextureToTexture({texture:scratch.textures[i]},{texture:page.textures[i],origin:[x*TILE,y*TILE,0]},[TILE*3,TILE*2,1]);
  for(let i=1;i<MIPS;i++){
      const view=(t,level)=>t.createView({baseMipLevel:level,mipLevelCount:1});
      const p=encoder.beginRenderPass({label:'Impostor atlas mip',colorAttachments:page.textures.map(t=>({view:view(t,i),loadOp:'load',storeOp:'store'}))});
      p.setPipeline(this.mip);
      p.setScissorRect(...atlasMipRegion(slot,i));
      p.setBindGroup(0,makeGroup(d,this.mip,0,page.textures.map(t=>view(t,i-1))));
      p.draw(3);
      p.end();
  }
  const data=material.data.slice();
  data[8]=-1;
  data[9]=1;
  data.set([mesh.radius,x,y,TILE],12);
  const buffer=r.resources.buffer('impostor material',data.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,data);
  const group=r.bindMaterial({buffer,textures:page.textures});
  d.queue.submit([encoder.finish()]);
  const rec={key,mesh,material,page,slot,buffer,group};
  page.slots[slot]=rec;
  this.records.set(key,rec);
  this.baked++;
  return rec;
 }
 tick(){
     if(!this.enabled||!this.r.lod.enabled)return;
     this.discover();
     let n=0;
     const limit=Math.min(this.jobsPerFrame,this.pending.size);
     for(const [key,job] of this.pending){
         if(n>=limit)break;
         this.pending.delete(key);
         n++;
         if(!this.r.meshes.has(job.mesh)||!this.r.materials.has(job.material)||job.material.emissiveMap)continue;
         if(this.r.textureStreamingEnabled&&this.r.materialStreamingEnabled&&job.material.textureStreaming&&job.material.textures.some(h=>!h.pinned&&h.baseMip>h.requestedMip)){this.pending.set(key,job);continue;}
         try{
             const slot=this.getSlot();
             if(!slot){
                 this.failed.add(key);
                 this.error='Presupuesto o límite de atlas alcanzado';
                 continue;
             }
             this.bake(job,slot);
         }catch(e){
             this.failed.add(key);
             this.error=String(e.message||e);
             break;
         }
     }
     if(!this.pending.size)this.releaseScratch();
 }
 spec(b){
     const base=b.mesh.lod;
     if(!this.enabled||b.material.emissiveMap||b.items&&!(b.impostorEligible??b.items.some(c=>lodFlags(c)===0)))return base;
     const rec=this.records.get(this.key(b.mesh,b.material));
     if(!rec)return base;
     if(rec.baseSpec!==base||rec.threshold!==this.threshold||!rec.initialized){
         rec.baseSpec=base;
         rec.threshold=this.threshold;
         rec.initialized=true;
         rec.spec=appendImpostor(b.mesh,this.quad(),this.threshold??24);
         if(rec.spec){
             rec.spec.impostorGroup=rec.group;
             rec.spec.automatic=base?.automatic??true;
             rec.spec.impostorManual=this.threshold;
             rec.spec.distanceMode=base?.distanceMode??false;
             rec.spec.impostorDistance=base?.impostorDistance??null;
         }
     }
     return rec.spec??base;
 }
 invalidate(material){for(const [key,rec] of this.records)if(rec.material===material){this.r.resources.release(rec.buffer);rec.page.slots[rec.slot]=null;this.records.delete(key);}this.revision=-1;}
 releaseScratch(){if(!this.scratch)return;for(const t of [...this.scratch.textures,this.scratch.depth,...this.scratch.matrices])this.r.resources.release(t);this.scratch.groups.length=0;this.scratch=null;}
 clear(){
     for(const rec of this.records.values())this.r.resources.release(rec.buffer);
     for(const page of this.pages)for(const t of page.textures)this.r.resources.release(t);
     this.pages=[];
     this.records.clear();
     this.pending.clear();
     this.failed.clear();
     this.releaseScratch();
     this.revision=-1;
     this.error=null;
     if(this.proxy){releaseStaticMesh(this.r,this.proxy);this.proxy=null;}
 }
 stats(){
     return {impostorAssets:this.records.size,impostorPages:this.pages.length,impostorAtlasSlotsUsed:this.records.size,impostorAtlasSlotsCapacity:this.pages.length*SLOTS,impostorAtlasBytes:this.pages.length*atlasBytes(),impostorScratchBytes:this.scratch?.bytes??0,impostorPending:this.pending.size,impostorBakes:this.baked,impostorError:this.error};
 }
}
