import {captureBakeLighting} from '../renderer/mobility.js';
import {lightmapRect,LIGHTMAP_MATERIAL_BYTES,SPECULAR_MODE} from '../renderer/material-policy.js';
import {releaseGLBResources} from './glb-instances.js';

// Exact asset identity, shared by the offline producer and the import path.
export async function glbBakeHash(input){
 const hash=await globalThis.crypto.subtle.digest('SHA-256',input);
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
// Validate the entire authored indirect-only package before GPU allocation.
export async function validateGLBLightmaps(input,asset,order,plan,r,regional=false){
 if(plan?.version!==2||plan.kind!=='indirect'||!Array.isArray(plan.pages)||!plan.pages.length||plan.pages.length>65536||plan.sourceHash!==await glbBakeHash(input))throw Error('Invalid or stale GLB lightmap package');
 const j=asset.json,allowed=new Set(order),keys=new Map(),meshKeys=new Set(),layouts=new Map();let bytes=0,geometryBytes=0;
 if(j.animations?.length||order.some(i=>j.nodes[i].skin!==undefined))throw Error('GLB lightmap requires rigid static content');
 // Generated layouts contain only UV2 and replacement corner indices.
 if(plan.layouts!==undefined){
  if(!Array.isArray(plan.layouts)||plan.layouts.length>65536)throw Error('Invalid GLB lightmap layouts');
  for(const item of plan.layouts){
   const {node,primitive,indices,uv2}=item,n=j.nodes?.[node],p=j.meshes?.[n?.mesh]?.primitives?.[primitive],key=n?.mesh+':'+primitive,count=uv2?.length/2;
   if(!Number.isInteger(node)||!Number.isInteger(primitive)||!allowed.has(node)||!p||p.targets?.length||p.attributes?.TEXCOORD_1!==undefined||layouts.has(key)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||indices.length>196608||!(uv2 instanceof Float32Array)||!Number.isInteger(count)||count<3||count>indices.length||!uv2.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!indices.every(i=>i<count))throw Error('Invalid GLB lightmap layout');
   geometryBytes+=count*40+indices.byteLength;if(geometryBytes>8*1024*1024)throw Error('GLB lightmap layout geometry budget exceeded');
   if(count*32>r.device.limits.maxBufferSize||uv2.byteLength>r.device.limits.maxBufferSize||indices.byteLength>r.device.limits.maxBufferSize)throw Error('GLB lightmap layout device budget exceeded');
   layouts.set(key,item);
  }
 }
 for(const page of plan.pages){
  const {width,height,rgb,receivers}=page;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>r.device.limits.maxTextureDimension2D||height>r.device.limits.maxTextureDimension2D||width*height>262144||!(rgb instanceof Float32Array)||rgb.length!==width*height*3||!rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=65504)||!Array.isArray(receivers)||!receivers.length)throw Error('Invalid GLB lightmap page');
  bytes+=width*height*8;if(bytes>32*1024*1024||!regional&&bytes>r.textureManager.budgetBytes-r.textureManager.bytes)throw Error('GLB lightmap budget exceeded');
  for(const item of receivers){
   const {node,primitive,matrix}=item,n=j.nodes?.[node],p=j.meshes?.[n?.mesh]?.primitives?.[primitive],m=j.materials?.[p?.material]??{},key=node+':'+primitive;
   if(keys.has(key)||keys.size>=65536||!Number.isInteger(node)||!Number.isInteger(primitive)||!allowed.has(node)||!p||p.targets?.length||(p.attributes?.TEXCOORD_1===undefined&&!layouts.has(n.mesh+':'+primitive))||(m.alphaMode??'OPAQUE')!=='OPAQUE'||m.extensions?.KHR_materials_unlit||matrix?.length!==16||!Array.from(matrix).every(Number.isFinite))throw Error('Invalid GLB lightmap receiver');
   lightmapRect(page,item.rect);keys.set(key,item);meshKeys.add(n.mesh+':'+primitive);
  }
 }
 if([...layouts.keys()].some(key=>!meshKeys.has(key)))throw Error('Unused GLB lightmap layout');
 return {pages:plan.pages,keys,meshKeys,bytes,layouts,lighting:captureBakeLighting(r)};
}
// Validate the original corner mapping before allocating any GPU resources.
// A generated vertex can only duplicate one original vertex, preserving all
// positions, normals, UV0, winding and triangle order. Commit as one operation.
export function installGLBLightmapLayouts(prepared,geometries,r){
 const staged=new Map();let additionalBytes=0;
 for(const [key,{indices,uv2}] of prepared.layouts){
  const source=geometries.get(key),count=uv2.length/2;
  if(!source||source.uv2||indices.length!==source.indices.length)throw Error('GLB lightmap layout topology mismatch');
  const remap=new Int32Array(count).fill(-1);
  for(let i=0;i<indices.length;i++){
   const to=indices[i],from=source.indices[i];
   if(remap[to]!==-1&&remap[to]!==from)throw Error('GLB lightmap layout changes topology');
   remap[to]=from;
  }
  if(remap.includes(-1))throw Error('GLB lightmap layout has unused vertices');
  const vertices=new Float32Array(count*8);
  for(let i=0;i<count;i++)vertices.set(source.vertices.subarray(remap[i]*8,remap[i]*8+8),i*8);
  const g={...source,vertices,indices:indices.slice(),uv2:uv2.slice()};
  additionalBytes+=vertices.byteLength+indices.byteLength+uv2.byteLength-source.vertices.byteLength-source.indices.byteLength;
  staged.set(key,g);
 }
 if(r.resourcePolicy&&r.resources.bytes+r.resourcePolicy.pendingLODBytes+Math.max(0,additionalBytes)+prepared.bytes>r.resourcePolicy.plan.trackedTarget)throw Error('GLB lightmap layout tracked budget exceeded');
 for(const [key,g] of staged)geometries.set(key,g);
}
// Prepare whole primitive pages without changing UV2 or triangle topology.
// Atlas CPU bytes are charged conservatively per mesh even when shared.
export async function prepareRegionalGLBLightmaps(manager,bake,geometries,j,work){
 const assets=new Map(),claims=new Map(),byMesh=new Map();
 try{
  await manager.r.prepareLightmapPipeline(true);work.check();
  for(const page of bake.pages){
   const atlas={width:page.width,height:page.height,rgb:page.rgb.slice(),lighting:bake.lighting};
   for(const item of page.receivers){
    const key=j.nodes[item.node].mesh+':'+item.primitive;
    let set=byMesh.get(key);if(!set)byMesh.set(key,set=new Set());set.add(atlas);
    claims.set(item.node+':'+item.primitive,{atlas,rect:Array.from(item.rect),matrix:Array.from(item.matrix)});
   }
   await work.checkpoint();
  }
  for(const [key,pages] of byMesh){
   const asset=work.run('lightmapRegion',()=>manager.prepareWhole(geometries.get(key),pages));
   if(!asset)throw Error('GLB lightmap regional source budget exceeded');assets.set(key,asset);await work.checkpoint();
  }
  return {assets,claims};
 }catch(error){for(const a of assets.values())manager.discard(a);throw error;}
}
export function matchesGLBLightmapPlacement(e,matrix){
 const m=e?.transform.update(),o=e?.world.origin;
 return !!m&&m.every((v,i)=>v+(i===12?o[0]:i===14?o[2]:0)===matrix[i]);
}
// Same existing atlas pipeline and material variant as regional streaming.
// Commit only after all pages and variants are ready; any failure restores all
// original components and releases only this package's resources.
export async function applyGLBLightmaps(r,prepared,entities,materials,owner,work,constantLOD=false){
 const variants=new Map(),changes=[],lodMaterials=new Map();
 try{
  if(prepared.bytes>r.textureManager.budgetBytes-r.textureManager.bytes)throw Error('GLB lightmap budget exceeded after base textures');
  const fits=bytes=>!r.resourcePolicy||r.resources.bytes+r.resourcePolicy.pendingLODBytes+bytes<=r.resourcePolicy.plan.trackedTarget;
  await r.prepareLightmapPipeline(true);work.check();
  for(const page of prepared.pages){
   await work.checkpoint();if(!fits(page.width*page.height*8))throw Error('GLB lightmap tracked budget exceeded');const atlas=work.run('lightmapUpload',()=>r.createLightmap(page.width,page.height,page.rgb,{format:'auto',owner}));
   const byBase=new Map(),uniform=constantLOD&&page.rgb.every((v,i)=>v===page.rgb[i%3]);
   for(const item of page.receivers){
    const e=entities.get(item.node+':'+item.primitive),c=e?.getComponent('render'),base=c?.material;
    if(!c?.mesh?.uv2||!matchesGLBLightmapPlacement(e,item.matrix))throw Error('GLB lightmap receiver placement mismatch');
    let variant=byBase.get(base);if(!variant){if(!fits(LIGHTMAP_MATERIAL_BYTES))throw Error('GLB lightmap material budget exceeded');variant=work.run('lightmapMaterial',()=>r.createLightmapVariant(base,atlas));variant.bakeLighting=prepared.lighting;byBase.set(base,variant);variants.set(variant,variant);}
    changes.push({e,base,variant,rect:item.rect});
    // Only flat, untextured dielectric receivers can opt into automatic affine UV2 LOD.
    if(uniform&&!base.data[SPECULAR_MODE]&&base.textures[0]===r.white&&base.data[4]===0&&!base.data[8]&&!base.data[9]&&!base.emissiveMap){
     let allowed=lodMaterials.get(c.mesh);if(!allowed)lodMaterials.set(c.mesh,allowed=new Map());allowed.set(variant,variant.lightmap);
    }
   }
  }
  for(const {e,variant,rect} of changes){e.updateComponent('render',{material:variant});r.setLightmapChart(e,rect);}
  for(const [key,value] of variants)materials.set(key,value);
  return lodMaterials;
 }catch(error){
  for(const {e,base} of changes)e.updateComponent('render',{material:base,lightmapChart:null});
  releaseGLBResources(r,[],variants.values(),[],owner);throw error;
 }
}
