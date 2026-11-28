// Offline planar and UV2 diffuse irradiance baker; no GPU or gameplay dependency.
import {compose,dot,multiply} from '../src/core/math.js';
import {parseGLB,primitiveGeometry,nodeMatrix,prepareGLBSkins,glbTextureSource,decodeGLBImage} from '../src/assets/glb.js';
import {glbBakeHash} from '../src/assets/glb-lightmaps.js';
import {toLinear} from '../src/gpu/textures.js';
import {cookTriangleMesh,meshShape,meshTriangles} from '../src/physics/triangle-mesh.js';
import {rayTriangle} from '../src/physics/heightfield.js';
import {boxGeometry} from '../src/renderer/geometry.js';
import {proceduralSky,diffuseSH,bakeCube,half,MAX_LOCAL_PROBES} from '../src/renderer/environment.js';
const PI=Math.PI,EPS=.002;
const unit=v=>{const n=Math.hypot(...v);if(!n||!Number.isFinite(n))throw Error('Invalid direction');return v.map(x=>x/n);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const tangent=n=>Math.abs(n[1])<.99?unit([n[2],0,-n[0]]):unit([n[1],-n[0],0]);
const cosineDirections=samples=>Array.from({length:samples},(_,i)=>{const q=(i+.5)/samples,r=Math.sqrt(q),a=i*2.399963229728653;return [r*Math.cos(a),Math.sqrt(1-q),r*Math.sin(a)];});
const orient=(d,n,u,v)=>u.map((a,k)=>a*d[0]+n[k]*d[1]-v[k]*d[2]);
// Shared world-space transform policy for transport and receiver geometry.
function bakeTransform(item){
 const {translation=[0,0,0],matrix}=item;
 if(!translation||translation.length!==3||!Array.from(translation).every(Number.isFinite))throw Error('Invalid receiver atlas mesh or translation');
 if(matrix===undefined)return {translation:Array.from(translation),matrix:null,normalColumns:null};
 if(item.translation!==undefined||matrix?.length!==16||!Array.from(matrix).every(Number.isFinite))throw Error('Invalid receiver atlas matrix or translation');
 const transform=Float32Array.from(matrix);
 if(!transform.every(Number.isFinite)||transform[3]!==0||transform[7]!==0||transform[11]!==0||transform[15]!==1)throw Error('Invalid receiver atlas affine matrix');
 const a=Array.from(transform.subarray(0,3)),b=Array.from(transform.subarray(4,7)),c=Array.from(transform.subarray(8,11));
 const normalColumns=[cross(b,c),cross(c,a),cross(a,b)],det=dot(a,normalColumns[0]);
 if(!(det>1e-12)||!Number.isFinite(det))throw Error('Receiver atlas matrix must have positive nondegenerate determinant');
 return {translation:Array.from(transform.subarray(12,15)),matrix:transform,normalColumns};
}
function bakePoint(out,dst,vertices,src,t){
 const m=t.matrix,x=vertices[src],y=vertices[src+1],z=vertices[src+2];
 if(m)for(let k=0;k<3;k++)out[dst+k]=m[k]*x+m[4+k]*y+m[8+k]*z+m[12+k];
 else for(let k=0;k<3;k++)out[dst+k]=vertices[src+k]+t.translation[k];
}
// Explicit rigid diffuse transport surfaces, not a realtime render mesh.
// One preflight and allocation, no per-face JS arrays or duplicated UV/normal data.
// Bounds match the existing BVH limits. Constant or sampled linear RGB per triangle.
export function meshBakeGeometry(surfaces,{maxBytes=8*1024*1024,maxTriangles=65536}={}){
 if(!Array.isArray(surfaces)||surfaces.length>65536||!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isInteger(maxTriangles)||maxTriangles<1||maxTriangles>65536)throw Error('Invalid transport geometry budget');
 const meshes=new Map(),items=[];let n=0,indexCount=0;
 for(const surface of surfaces){
  const {mesh,color,faceColors}=surface??{};
  if(!mesh||!color||color.length!==3||!Array.from(color).every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Invalid transport mesh or albedo');
  let count=meshes.get(mesh);
  if(count===undefined){const {vertices,indices}=mesh;count=vertices?.length/8;
   if(!(vertices instanceof Float32Array)||!Number.isInteger(count)||count<3||count>maxTriangles*3||!vertices.every(Number.isFinite)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||indices.length>maxTriangles*3||!indices.every(i=>i<count))throw Error('Invalid transport mesh');
   meshes.set(mesh,count);
  }
  if(faceColors!==undefined&&(!(faceColors instanceof Float32Array)||faceColors.length!==mesh.indices.length||!faceColors.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))throw Error('Invalid transport face albedo');
  n+=count;indexCount+=mesh.indices.length;
  if(n>maxTriangles*3||indexCount>maxTriangles*3||n*12+indexCount*8>maxBytes)throw Error('Transport geometry budget exceeded');
  items.push({mesh,color,faceColors,...bakeTransform(surface)});
 }
 const positions=new Float32Array(n*3),indices=new Uint32Array(indexCount),colors=new Float32Array(indexCount);let vertex=0,index=0;
 for(const item of items){const g=item.mesh,count=meshes.get(g);for(let j=0;j<count;j++)bakePoint(positions,(vertex+j)*3,g.vertices,j*8,item);
  for(const i of g.indices)indices[index++]=vertex+i;
  if(item.faceColors)colors.set(item.faceColors,index-g.indices.length);else for(let j=index-g.indices.length;j<index;j+=3)colors.set(item.color,j);
  vertex+=count;
 }
 if(!positions.every(Number.isFinite))throw Error('Nonfinite transformed transport geometry');
 return {positions,indices,colors};
}
export function boxBakeGeometry(boxes){
 const mesh=boxGeometry();return meshBakeGeometry(Array.from(boxes,b=>({mesh,matrix:compose(b.pos,[0,b.yaw??0,0],b.scale),color:b.color.slice(0,3)})));
}
// Offline GLB transport extraction. Reuse the native parser, primitive decoder,
// node transforms and validated scene order. No GPU upload or persistent scene
// mutation. Unsupported material/animation content fails closed rather than
// silently omitting an occluder. Source and world-space payload budgets are
// independent; temporary accessor/BVH memory is not included in these totals.
// Three interior quadrature samples per triangle, linear-light bilinear mip 0,
// repeat wrapping. This matches the runtime's base sampling convention, not
// anisotropic/mip filtering or spatially varying transport within a triangle.
function texturedFaceColors(mesh,image,color){
 const {width:w,height:h,data}=image,out=new Float32Array(mesh.indices.length),wrap=(x,n)=>((x%n)+n)%n;
 for(let f=0;f<mesh.indices.length;f+=3){
  const a=mesh.indices[f]*8+6,b=mesh.indices[f+1]*8+6,c=mesh.indices[f+2]*8+6,v=mesh.vertices;
  const sum=[0,0,0];
  for(const k of [a,b,c]){
   const u=(v[a]+v[b]+v[c]+3*v[k])/6,t=(v[a+1]+v[b+1]+v[c+1]+3*v[k+1])/6;
   const x=(u-Math.floor(u))*w-.5,y=(t-Math.floor(t))*h-.5,ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
   for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
    const i=(wrap(iy+dy,h)*w+wrap(ix+dx,w))*4,weight=(dx?fx:1-fx)*(dy?fy:1-fy)/3;
    for(let ch=0;ch<3;ch++)sum[ch]+=toLinear(data[i+ch]/255)*color[ch]*weight;
   }
  }
  for(let ch=0;ch<3;ch++)out[f+ch]=Math.min(1,sum[ch]);
 }
 return out;
}
export function prepareStaticGLBTransport(input,options={}){return prepareGLBTransport(parseGLB(input),options);}
// Browser/offline tool: decode only referenced base-color images, once per image.
// The same extraction path validates materials and builds the transport payload.
export async function prepareTexturedStaticGLBTransport(input,{maxTextureBytes=16*1024*1024,...options}={}){
 if(!Number.isSafeInteger(maxTextureBytes)||maxTextureBytes<1)throw Error('Invalid GLB bake texture budget');
 const asset=parseGLB(input),j=asset.json,scene=j.scenes?.[j.scene??0],decodedImages=new Map();let textureBytes=0;
 if(!scene)throw Error('GLB bake requires a scene');
 const {order}=prepareGLBSkins(asset,scene);
 for(const i of order){const node=j.nodes[i];if(node.mesh===undefined)continue;
  for(const p of j.meshes?.[node.mesh]?.primitives??[]){const info=j.materials?.[p.material]?.pbrMetallicRoughness?.baseColorTexture;if(!info)continue;
   const {index,image,bytes}=glbTextureSource(asset,info);
   if(decodedImages.has(index))continue;
   if(!['image/png','image/jpeg'].includes(image.mimeType))throw Error('Unsupported GLB bake material image format');
   const pixels=await decodeGLBImage(bytes,image.mimeType,{maxBytes:maxTextureBytes-textureBytes,direct:true});textureBytes+=pixels.data.byteLength;decodedImages.set(index,pixels);
  }
 }
 return {...prepareGLBTransport(asset,{...options,decodedImages,maxTextureBytes},order),imageDecoders:[...new Set([...decodedImages.values()].map(im=>im.decoder))]};
}
function prepareGLBTransport(asset,{maxSourceBytes=8*1024*1024,maxTransportBytes=8*1024*1024,maxTriangles=65536,decodedImages,maxTextureBytes=16*1024*1024}={},preparedOrder){
 if(!Number.isSafeInteger(maxTextureBytes)||maxTextureBytes<1||!Number.isSafeInteger(maxSourceBytes)||maxSourceBytes<1||!Number.isSafeInteger(maxTransportBytes)||maxTransportBytes<1||!Number.isInteger(maxTriangles)||maxTriangles<1||maxTriangles>65536)throw Error('Invalid GLB bake budget');
 const j=asset.json,scene=j.scenes?.[j.scene??0],nodes=j.nodes??[],meshes=j.meshes??[];
 if(!scene)throw Error('GLB bake requires a scene');
 if(j.animations?.length||nodes.some(n=>n.skin!==undefined)||meshes.some(m=>m.primitives?.some(p=>p.targets?.length)))throw Error('GLB bake requires rigid static geometry');
 const order=preparedOrder??prepareGLBSkins(asset,scene).order,parents=new Map(),matrices=new Map(),decoded=new Map(),sampled=new Map(),usedImages=new Set(),surfaces=[];
 let sourceBytes=0,vertexCount=0,indexCount=0,textureBytes=0;
 for(const i of order){const n=nodes[i],local=nodeMatrix(n);bakeTransform({matrix:local});
  const parent=matrices.get(parents.get(i)),matrix=parent?multiply(parent,local):local;matrices.set(i,matrix);
  for(const child of n.children??[])parents.set(child,i);
  if(n.mesh===undefined)continue;
  const primitives=meshes[n.mesh]?.primitives;if(!Array.isArray(primitives)||!primitives.length)throw Error('Invalid GLB bake mesh');
  for(let k=0;k<primitives.length;k++){const p=primitives[k],m=p.material===undefined?{}:j.materials?.[p.material],f=m?.pbrMetallicRoughness??{},base=f.baseColorFactor??[1,1,1,1],metal=f.metallicFactor??1;
   if(!m||(m.alphaMode??'OPAQUE')!=='OPAQUE'||Object.keys(m.extensions??{}).length||(f.baseColorTexture&&!decodedImages)||f.metallicRoughnessTexture||m.normalTexture||m.occlusionTexture||m.emissiveTexture||m.emissiveFactor?.some(v=>v!==0)||p.attributes?.COLOR_0!==undefined||!Array.isArray(base)||base.length!==4||!base.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(metal)||metal<0||metal>1)throw Error('Unsupported GLB bake material: opaque diffuse proxy required');
   const position=j.accessors?.[p.attributes?.POSITION],count=position?.count,indices=p.indices===undefined?null:j.accessors?.[p.indices],length=p.indices===undefined?count:indices?.count;
   if(!Number.isInteger(count)||count<3||count>maxTriangles*3||!Number.isInteger(length)||length<3||length%3||length>maxTriangles*3)throw Error('Invalid GLB bake geometry size');
   for(const [attribute,type] of [['NORMAL','VEC3'],['TEXCOORD_0','VEC2'],['TEXCOORD_1','VEC2']])if(p.attributes?.[attribute]!==undefined){const a=j.accessors?.[p.attributes[attribute]];if(a?.count!==count||a.type!==type)throw Error('Invalid GLB bake attribute size');}
   if(position.type!=='VEC3'||indices&&indices.type!=='SCALAR')throw Error('Invalid GLB bake attribute type');
   vertexCount+=count;indexCount+=length;
   if(vertexCount>maxTriangles*3||indexCount>maxTriangles*3||vertexCount*12+indexCount*8>maxTransportBytes)throw Error('Transport geometry budget exceeded');
   const key=n.mesh+':'+k;let mesh=decoded.get(key);
   if(!mesh){const bytes=count*(32+(p.attributes?.TEXCOORD_1!==undefined?8:0))+length*(count<=65536?2:4);
    if(sourceBytes+bytes>maxSourceBytes)throw Error('GLB bake source budget exceeded');
    mesh=primitiveGeometry(asset,p,{lightmapUV2:true});sourceBytes+=mesh.vertices.byteLength+mesh.indices.byteLength+(mesh.uv2?.byteLength??0);decoded.set(key,mesh);
   }
   const color=base.slice(0,3).map(v=>v*(1-metal));let faceColors;
   if(f.baseColorTexture){
    const {index,texture,image}=glbTextureSource(asset,f.baseColorTexture),sampler=texture.sampler===undefined?{}:j.samplers?.[texture.sampler];
    if(!['image/png','image/jpeg'].includes(image.mimeType)||p.attributes?.TEXCOORD_0===undefined||!sampler||[sampler.wrapS,sampler.wrapT].some(v=>v!==undefined&&v!==10497)||(sampler.magFilter!==undefined&&sampler.magFilter!==9729)||(sampler.minFilter!==undefined&&![9729,9987].includes(sampler.minFilter)))throw Error('Unsupported GLB bake material UV or sampler');
    const im=decodedImages.get(index);
    if(!im||!Number.isInteger(im.width)||!Number.isInteger(im.height)||im.width<1||im.height<1||!(im.data instanceof Uint8Array)||im.data.length!==im.width*im.height*4)throw Error('Invalid GLB bake material image');
    if(!usedImages.has(index)){textureBytes+=im.data.byteLength;if(textureBytes>maxTextureBytes)throw Error('GLB decoded image budget exceeded');usedImages.add(index);}
    faceColors=sampled.get(key);if(!faceColors){if(sourceBytes+mesh.indices.length*4>maxSourceBytes)throw Error('GLB bake source budget exceeded');faceColors=texturedFaceColors(mesh,im,color);sourceBytes+=faceColors.byteLength;sampled.set(key,faceColors);}
   }
   surfaces.push({node:i,primitive:k,material:p.material,mesh,matrix,color,...(faceColors?{faceColors}:{})});
  }
 }
 if(!surfaces.length)throw Error('GLB bake requires at least one rigid primitive');
 const geometry=meshBakeGeometry(surfaces,{maxBytes:maxTransportBytes,maxTriangles});
 return {surfaces,geometry,uniqueMeshes:decoded.size,sourceBytes,textureBytes,uniqueImages:usedImages.size,transportBytes:geometry.positions.byteLength+geometry.indices.byteLength+geometry.colors.byteLength,triangles:indexCount/3};
}
// One BVH traversal implementation shared by planar lightmaps and local probes.
function makeBakeTrace(geometry,maxDistance){
 if(geometry.colors.length!==geometry.indices.length||!geometry.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Invalid bake albedo');
 const shape=geometry.indices.length?meshShape(cookTriangleMesh(geometry.positions,geometry.indices)):null;
 const bounds=shape?{min:shape.center.map((v,i)=>v-shape.half[i]),max:shape.center.map((v,i)=>v+shape.half[i])}:null,metrics={};
 function trace(o,d,any=false){if(!shape)return null;let best=null;for(const t of meshTriangles(shape,bounds,o,d,maxDistance,metrics)){const h=rayTriangle(o,d,t,best?.distance??maxDistance);if(h&&h.distance>EPS*.1){if(any)return h;best={...h,face:metrics.face};}}return best;}
 return trace;
}
export function bakePlanar({geometry,center,size,width,height=width,samples=64,sun,sky=proceduralSky,skyScale=1,maxDistance=Infinity,skyBounce=false,includeDirect=false,shadowMask=false,axes=null,bounces=1,radiositySamples=64}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>262144||!Number.isInteger(samples)||samples<1||samples>1024||center.length!==3||!center.every(Number.isFinite)||size.length!==2||!size.every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(skyScale)||skyScale<0||!(maxDistance>0))throw Error('Invalid planar bake settings');
 // U and V follow increasing atlas coordinates. U cross V is the
 // receiving normal; default preserves the historical X/-Z floor chart.
 let u=[1,0,0],v=[0,0,-1],normal=[0,1,0];
 if(axes!==null){
  if(!Array.isArray(axes)||axes.length!==2||axes.some(a=>!a||a.length!==3||!Array.from(a).every(Number.isFinite)))throw Error('Invalid planar chart axes');
  u=unit(Array.from(axes[0]));v=unit(Array.from(axes[1]));
  if(Math.abs(dot(u,v))>1e-6)throw Error('Planar chart axes must be orthogonal');
  normal=unit(cross(u,v));
  // Re-orthogonalize V to keep cosine sampling and chart area consistent.
  v=cross(normal,u);
 }
 return bakeSurface({geometry,width,height,samples,sun,sky,skyScale,maxDistance,skyBounce,includeDirect,shadowMask,bounces,radiositySamples},(x,y)=>{
  const sx=((x+.5)/width-.5)*size[0],sy=((y+.5)/height-.5)*size[1];
  return {o:axes===null?[center[0]+sx,center[1]+EPS,center[2]-sy]:u.map((a,k)=>center[k]+a*sx+v[k]*sy+normal[k]*EPS),normal};
 },[normal,u,v,axes===null]);
}
function prepareBakeLighting({geometry,sun,sky,skyScale,maxDistance,skyBounce,bounces,radiositySamples,captureSky=false}){
 if(!Number.isInteger(bounces)||bounces<1||bounces>4||!Number.isInteger(radiositySamples)||radiositySamples<8||radiositySamples>256)throw Error('Invalid radiosity settings');
 if((bounces>1||captureSky&&skyBounce)&&geometry.indices.length/3*radiositySamples>2097152)throw Error('Radiosity work budget exceeded');
 const trace=makeBakeTrace(geometry,maxDistance);
 const light=unit(sun.direction.map(v=>-v)),energy=sun.color.map(v=>v*sun.intensity);
 if(!energy.every(v=>Number.isFinite(v)&&v>=0))throw Error('Invalid sun radiance');
 // Diffuse radiosity: build a bounded, deterministic face-to-face transport
 // table once, then propagate radiance in Jacobi iterations. No recursive
 // paths. The first bounce retains the historical exact hit-point lighting.
 let extra=null,skyReflected=null,radiosityRays=0;
 if(bounces>1||captureSky&&skyBounce){
  const faces=geometry.indices.length/3;
  const links=bounces>1?new Int32Array(faces*radiositySamples).fill(-1):null,base=new Float64Array(faces*3);
  if(captureSky&&skyBounce)skyReflected=new Float64Array(base.length);
  const dirs=cosineDirections(radiositySamples);
  for(let f=0;f<faces;f++){
   const p=[0,1,2].map(i=>Array.from(geometry.positions.subarray(geometry.indices[f*3+i]*3,geometry.indices[f*3+i]*3+3)));
   const a=p[1].map((v,k)=>v-p[0][k]),b=p[2].map((v,k)=>v-p[0][k]),faceNormal=cross(a,b);
   if(!Math.hypot(...faceNormal))continue;
   const n=unit(faceNormal),o=n.map((v,k)=>(p[0][k]+p[1][k]+p[2][k])/3+v*EPS),u=tangent(n),v=cross(n,u),cosine=Math.max(0,dot(n,light)),sunlit=cosine&&!trace(o,light,true);
   const incoming=[0,0,0];
   for(let i=0;i<dirs.length;i++){
    const d=orient(dirs[i],n,u,v),h=trace(o,d);radiosityRays++;
    if(h){if(links&&h.face!==f&&dot(h.normal,d)<0)links[f*radiositySamples+i]=h.face;}
    else if(skyBounce&&d[1]>0){const c=sky(d);if(captureSky&&!c.every(v=>Number.isFinite(v*skyScale)&&v>=0&&v*skyScale<=65504))throw Error('Invalid probe sky radiance');for(let k=0;k<3;k++)incoming[k]+=c[k]*skyScale/radiositySamples;}
   }
   for(let k=0;k<3;k++){base[f*3+k]=geometry.colors[f*3+k]*(incoming[k]+(sunlit?energy[k]*cosine/PI:0));if(skyReflected)skyReflected[f*3+k]=geometry.colors[f*3+k]*incoming[k];}
  }
  if(bounces>1){
  extra=new Float64Array(base.length);let previous=base,next=new Float64Array(base.length);
  for(let iteration=1;iteration<bounces;iteration++){
   next.fill(0);
   for(let f=0;f<faces;f++)for(let i=0;i<radiositySamples;i++){const hit=links[f*radiositySamples+i];if(hit>=0)for(let k=0;k<3;k++)next[f*3+k]+=previous[hit*3+k]*geometry.colors[f*3+k]/radiositySamples;}
   for(let j=0;j<extra.length;j++)extra[j]+=next[j];
   const old=previous;previous=next;next=old;
  }
  }
 }

 return {trace,light,energy,extra,skyReflected,radiosityRays};
}
function bakeSurface({geometry,width,height,samples,sun,sky,skyScale,maxDistance,skyBounce,includeDirect,shadowMask,bounces,radiositySamples},surface,planarFrame=null,shared=null){
 if(!Number.isInteger(bounces)||bounces<1||bounces>4||!Number.isInteger(radiositySamples)||radiositySamples<8||radiositySamples>256)throw Error('Invalid radiosity settings');
 if(bounces>1&&geometry.indices.length/3*radiositySamples>2097152)throw Error('Radiosity work budget exceeded');
 if(typeof shadowMask!=='boolean'||shadowMask&&includeDirect)throw Error('Shadow mask requires indirect-only irradiance');
 const reused=Boolean(shared?.lighting),lighting=shared?.lighting??prepareBakeLighting({geometry,sun,sky,skyScale,maxDistance,skyBounce,bounces,radiositySamples});
 if(shared&&!reused)shared.lighting=lighting;
 const {trace,light,energy,extra}=lighting,radiosityRays=reused?0:lighting.radiosityRays;
 const rgb=new Float32Array(width*height*3),bounce=new Float32Array(rgb.length),direct=includeDirect?new Float32Array(rgb.length):null,visibility=shadowMask?new Uint8Array(width*height):null;
 let skyRays=0,hitRays=0,bounceRays=0,skyBounceRays=0,skyBounceVisible=0,directVisible=0;
 const localDirs=cosineDirections(samples);
 const frame=(normal,u,v,defaultAxes=false)=>{
  const dirs=defaultAxes?localDirs:localDirs.map(d=>orient(d,normal,u,v));
  return {dirs,skyColors:dirs.map(d=>sky(d).map(v=>v*skyScale)),directCosine:Math.max(0,dot(normal,light))};
 };
 const fixed=planarFrame?frame(...planarFrame):null;
 // Independently scrambled cosine-weighted samples on the hit hemisphere.
 // A sky ray is traced from the hit, even when it cannot see the sun.
 const secondary=skyBounce?Array.from({length:samples},(_,i)=>{const q=((i+.5)*.7548776662466927)%1,a=2*PI*(((i+.5)*.5698402909980532)%1),r=Math.sqrt(q);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-q)];}):null;
 function skyDirection(n,i){const t=Math.abs(n[1])<.99?unit([n[2],0,-n[0]]):[1,0,0],b=cross(n,t),q=secondary[i];return n.map((v,k)=>v*q[2]+t[k]*q[0]+b[k]*q[1]);}
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const point=surface(x,y);if(!point)continue;
  const {o,normal}=point,j=(y*width+x)*3,sum=[0,0,0],reflected=[0,0,0];
  const u=fixed?null:tangent(normal);
  const {dirs,skyColors,directCosine}=fixed??frame(normal,u,cross(normal,u));
  for(let i=0;i<samples;i++){const d=dirs[i],h=trace(o,d);if(!h){skyRays++;for(let c=0;c<3;c++)sum[c]+=skyColors[i][c];continue;}
   hitRays++;const n=h.normal;if(dot(n,d)>=0)continue;
   const p=o.map((v,k)=>v+d[k]*h.distance+n[k]*EPS),cosine=Math.max(0,dot(n,light));
   if(cosine&&!trace(p,light,true)){bounceRays++;for(let c=0;c<3;c++)reflected[c]+=geometry.colors[h.face*3+c]*energy[c]*cosine/PI;}
   if(extra)for(let c=0;c<3;c++)reflected[c]+=extra[h.face*3+c];
   if(skyBounce){const q=skyDirection(n,i);skyBounceRays++;if(q[1]>0&&!trace(p,q,true)){skyBounceVisible++;const radiance=sky(q);for(let c=0;c<3;c++)reflected[c]+=geometry.colors[h.face*3+c]*radiance[c]*skyScale;}}

  }
  if((direct||visibility)&&directCosine>0&&!trace(o,light,true)){directVisible++;if(visibility)visibility[j/3]=1;if(direct)for(let c=0;c<3;c++)direct[j+c]=energy[c]*directCosine;}
  for(let c=0;c<3;c++){bounce[j+c]=reflected[c]*PI/samples;rgb[j+c]=(sum[c]+reflected[c])*PI/samples+(direct?.[j+c]??0);}
 }
 return {width,height,rgb,bounce,skyRays,hitRays,bounceRays,skyBounceRays,skyBounceVisible,...(extra?{bounces,radiosityRays}:{}),...(direct?{direct,directVisible}:visibility?{shadowMask:visibility,directVisible}:{})};
}

// Existing non-overlapping UV2 charts, world-space mesh vertices (position,
// normal, UV0; stride 8). No unwrap or runtime dependency. Texel-centre
// rasterization with deterministic edge ownership and bounded dilation.
export function bakeMeshUV2({receiver,geometry,width,height=width,samples=64,sun,sky=proceduralSky,skyScale=1,maxDistance=Infinity,skyBounce=false,includeDirect=false,shadowMask=false,padding=2,bounces=1,radiositySamples=64,dilationRegions=null},shared=null){
 const {vertices,indices,uv2}=receiver??{},count=vertices?.length/8;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>262144||!Number.isInteger(samples)||samples<1||samples>1024||!Number.isFinite(skyScale)||skyScale<0||!(maxDistance>0)||!Number.isInteger(padding)||padding<0||padding>16||!(vertices instanceof Float32Array)||!Number.isInteger(count)||count<3||!vertices.every(Number.isFinite)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||indices.length>196608||!indices.every(i=>i<count)||!(uv2 instanceof Float32Array)||uv2.length!==count*2||!uv2.every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Invalid UV2 bake settings');
 if(dilationRegions!==null&&(!(dilationRegions instanceof Uint32Array)||dilationRegions.length!==width*height))throw Error('Invalid UV2 dilation regions');
 const edge=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]),top=(a,b)=>b[1]>a[1]||b[1]===a[1]&&b[0]<a[0];
 const owner=new Int32Array(width*height).fill(-1),positions=new Float64Array(owner.length*3),normals=new Float32Array(positions.length);let coveredTexels=0,emptyTriangles=0,visits=0;
 for(let i=0;i<indices.length;i+=3){
  let ids=Array.from(indices.subarray(i,i+3)),uv=ids.map(k=>[uv2[k*2]*width,uv2[k*2+1]*height]);
  const p=ids.map(k=>Array.from(vertices.subarray(k*8,k*8+3))),face=unit(cross(p[1].map((v,k)=>v-p[0][k]),p[2].map((v,k)=>v-p[0][k])));
  let area=edge(uv[0],uv[1],...uv[2]);if(Math.abs(area)<1e-10)throw Error('Degenerate UV2 triangle');
  if(area<0){[ids[1],ids[2]]=[ids[2],ids[1]];[uv[1],uv[2]]=[uv[2],uv[1]];area=-area;}
  const [a,b,c]=uv,minX=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])-.5)),maxX=Math.min(width-1,Math.floor(Math.max(a[0],b[0],c[0])-.5)),minY=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])-.5)),maxY=Math.min(height-1,Math.floor(Math.max(a[1],b[1],c[1])-.5));
  visits+=Math.max(0,maxX-minX+1)*Math.max(0,maxY-minY+1);if(visits>16777216)throw Error('UV2 raster work budget exceeded');
  let hits=0;
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const e=[edge(b,c,x+.5,y+.5),edge(c,a,x+.5,y+.5),edge(a,b,x+.5,y+.5)];
   if(e.some((v,k)=>v<0||v===0&&!top(uv[(k+1)%3],uv[(k+2)%3])))continue;
   const texel=y*width+x,j=texel*3;if(owner[texel]!==-1)throw Error('Overlapping UV2 texel');owner[texel]=i/3;hits++;coveredTexels++;
   const w=e.map(v=>v/area),n=unit([0,1,2].map(k=>ids.reduce((v,id,l)=>v+w[l]*vertices[id*8+3+k],0)));
   if(dot(n,face)<=0)throw Error('UV2 receiver normal opposes face');
   for(let k=0;k<3;k++){positions[j+k]=ids.reduce((v,id,l)=>v+w[l]*vertices[id*8+k],0)+face[k]*EPS;normals[j+k]=n[k];}
  }
  if(!hits)emptyTriangles++;
 }
 if(!coveredTexels)throw Error('UV2 chart covers no texels');
 const result=bakeSurface({geometry,width,height,samples,sun,sky,skyScale,maxDistance,skyBounce,includeDirect,shadowMask,bounces,radiositySamples},(x,y)=>{const i=y*width+x,j=i*3;return owner[i]<0?null:{o:Array.from(positions.subarray(j,j+3)),normal:unit(Array.from(normals.subarray(j,j+3)))};},null,shared);
 // Expand only into empty texels, never overwrite a receiving surface.
 let paddedTexels=0;
 for(let step=0;step<padding;step++){
  const next=owner.slice();let changed=0;
  for(let i=0;i<owner.length;i++)if(owner[i]<0&&(!dilationRegions||dilationRegions[i])){const x=i%width;for(const n of [x?i-1:-1,x+1<width?i+1:-1,i-width,i+width])if(n>=0&&n<owner.length&&owner[n]>=0&&(!dilationRegions||dilationRegions[n]===dilationRegions[i])){next[i]=owner[n];for(const data of [result.rgb,result.bounce,result.direct])if(data)data.set(data.subarray(n*3,n*3+3),i*3);if(result.shadowMask)result.shadowMask[i]=result.shadowMask[n];changed++;break;}}
  owner.set(next);paddedTexels+=changed;if(!changed)break;
 }
 return {...result,coveredTexels,paddedTexels,emptyTriangles,triangles:indices.length/3};
}

// Offline probes share the same BVH and bounded face radiosity as lightmaps.
// First-hit sunlight is evaluated exactly; sky bounce and higher orders use
// face-averaged radiance. The runtime consumes ordinary existing SH volumes.
export function bakeLocalProbes({geometry,volumes,sun,sky=proceduralSky,skyScale=1,maxDistance=Infinity,shSamples=2048,reflectionSize=32,reflectionSamples=64,includeSH=true,includeReflection=false,skyBounce=false,bounces=1,radiositySamples=64}={}){
 if(!Array.isArray(volumes)||!volumes.length||volumes.length>MAX_LOCAL_PROBES||!Number.isFinite(skyScale)||skyScale<0||!(maxDistance>0)||!Number.isInteger(shSamples)||shSamples<64||shSamples>8192||!Number.isInteger(reflectionSamples)||reflectionSamples<1||reflectionSamples>128||!includeSH&&!includeReflection)throw Error('Invalid local probe bake settings');
 for(const {center,halfExtent,blendDistance} of volumes){if(!center||center.length!==3||!Array.from(center).every(Number.isFinite)||!halfExtent||halfExtent.length!==3||!Array.from(halfExtent).every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(blendDistance)||blendDistance<=0||blendDistance>Math.min(...halfExtent))throw Error('Invalid local probe volume');}
 const {trace,light,energy,extra,skyReflected,radiosityRays}=prepareBakeLighting({geometry,sun,sky,skyScale,maxDistance,skyBounce,bounces,radiositySamples,captureSky:true});
 const probes=volumes.map(({center,halfExtent,blendDistance})=>{
  const sample=d=>{const h=trace(center,d);if(!h){const c=sky(d).map(v=>v*skyScale);if(!c.every(v=>Number.isFinite(v)&&v>=0&&v<=65504))throw Error('Invalid probe sky radiance');return c;}
   const n=h.normal;if(dot(n,d)>=0)return [0,0,0];const cosine=Math.max(0,dot(n,light)),p=center.map((v,k)=>v+d[k]*h.distance+n[k]*EPS),lit=cosine&&!trace(p,light,true);
   return energy.map((v,k)=>{const i=h.face*3+k;return Math.min(65504,(lit?geometry.colors[i]*v*cosine/PI:0)+(skyReflected?.[i]??0)+(extra?.[i]??0));});};
  return {center:Array.from(center),halfExtent:Array.from(halfExtent),blendDistance,...(includeSH?{sh:diffuseSH(sample,shSamples)}:{}),...(includeReflection?{reflection:bakeCube(sample,reflectionSize,reflectionSamples)}:{})};
 });
 return {probes,radiosityRays,transportPreparations:1,shBytes:probes.reduce((n,p)=>n+(p.sh?.byteLength??0),0)};
}
// Preserve the existing single-probe API and its reflection default.
export function bakeLocalProbe({center,halfExtent,blendDistance,includeReflection=true,...settings}){
 return bakeLocalProbes({...settings,volumes:[{center,halfExtent,blendDistance}],includeReflection}).probes[0];
}

// Offline single-page shelf packing. Input chart data is RGB irradiance, never receiver albedo.
// Deterministic height/width sort, one or more dilated edge texels, no runtime dependency.
// Shared deterministic shelf layout for generated charts and finished atlases.
function placeCharts(charts,width,height,padding){
 const sorted=charts.map((c,index)=>{if(!Number.isInteger(c.width)||!Number.isInteger(c.height)||c.width<1||c.height<1||c.width+2*padding>width||c.height+2*padding>height)throw Error('Invalid lightmap chart');return {c,index};}).sort((a,b)=>b.c.height-a.c.height||b.c.width-a.c.width||a.index-b.index);
 const placements=new Array(charts.length);let x=0,y=0,row=0,used=0;
 for(const {c,index} of sorted){const w=c.width+2*padding,h=c.height+2*padding;if(x+w>width){x=0;y+=row;row=0;}if(y+h>height)throw Error('Lightmap atlas full');placements[index]={x:x+padding,y:y+padding,width:c.width,height:c.height,rect:[c.width/width,c.height/height,(x+padding)/width,(y+padding)/height]};x+=w;row=Math.max(row,h);used+=w*h;}
 return {placements,used};
}
// Offline rigid-mesh charting. Connected coplanar faces share a projection;
// noncoplanar faces are split, never flatten or simplify the actual geometry.
// Input is the engine's interleaved position/normal/UV0 mesh, not skin/morph data.
export function generateLightmapUV2(mesh,{width=128,height=width,texelsPerUnit=16,padding=3,maxGeometryBytes=8*1024*1024}={}){
 const {vertices,indices,radius}=mesh??{},count=vertices?.length/8;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>262144||!Number.isFinite(texelsPerUnit)||texelsPerUnit<=0||!Number.isInteger(padding)||padding<2||padding>16||!Number.isSafeInteger(maxGeometryBytes)||maxGeometryBytes<1||!(vertices instanceof Float32Array)||!Number.isInteger(count)||count<3||vertices.byteLength+indices?.byteLength>maxGeometryBytes||!vertices.every(Number.isFinite)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||indices.length>196608||!indices.every(i=>i<count)||!Number.isFinite(radius)||radius<=0)throw Error('Invalid automatic UV2 settings');
 const faces=indices.length/3,normals=[],neighbors=Array.from({length:faces},()=>[]),edges=new Map(),position=id=>Array.from(vertices.subarray(id*8,id*8+3));
 for(let f=0;f<faces;f++){
  const [a,b,c]=indices.subarray(f*3,f*3+3),p=position(a),q=position(b),r=position(c);normals.push(unit(cross(q.map((v,k)=>v-p[k]),r.map((v,k)=>v-p[k]))));
  for(const [i,j] of [[a,b],[b,c],[c,a]]){const key=`${Math.min(i,j)}:${Math.max(i,j)}`;let list=edges.get(key);if(!list)edges.set(key,list=[]);list.push([f,i<j]);}
 }
 for(const list of edges.values())if(list.length===2&&list[0][1]!==list[1][1]){const a=list[0][0],b=list[1][0];neighbors[a].push(b);neighbors[b].push(a);}
 const assigned=new Uint8Array(faces),charts=[];
 for(let seed=0;seed<faces;seed++)if(!assigned[seed]){
  const n=normals[seed],u=tangent(n),v=cross(n,u),origin=position(indices[seed*3]),queue=[seed],coords=new Map();assigned[seed]=1;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const local=id=>position(id).map((x,k)=>x-origin[k]);
  for(let at=0;at<queue.length;at++){
   const f=queue[at];for(const id of indices.subarray(f*3,f*3+3))if(!coords.has(id)){const d=local(id),x=dot(d,u),y=dot(d,v);coords.set(id,[x,y]);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
   for(const b of neighbors[f])if(!assigned[b]&&dot(n,normals[b])>=1-1e-10&&indices.subarray(b*3,b*3+3).every(id=>Math.abs(dot(n,local(id)))<=1e-6*Math.max(1,radius))){assigned[b]=1;queue.push(b);}
  }
  const w=Math.max(2,Math.ceil((maxX-minX)*texelsPerUnit)),h=Math.max(2,Math.ceil((maxY-minY)*texelsPerUnit));
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w+2*padding>width||h+2*padding>height)throw Error('Automatic UV2 chart exceeds atlas');
  charts.push({width:w,height:h,faces:queue,coords,minX,minY,maxX,maxY});
 }
 const {placements,used}=placeCharts(charts,width,height,padding),vertexCount=charts.reduce((n,c)=>n+c.coords.size,0),Index=vertexCount<=65536?Uint16Array:Uint32Array,bytes=vertexCount*40+indices.length*Index.BYTES_PER_ELEMENT;
 if(bytes>maxGeometryBytes)throw Error('Automatic UV2 geometry budget exceeded');
 const out=new Float32Array(vertexCount*8),uv2=new Float32Array(vertexCount*2),ids=new Index(indices.length);let next=0;
 for(let c=0;c<charts.length;c++){
  const chart=charts[c],p=placements[c],remap=new Map();
  for(const [id,[x,y]] of chart.coords){const i=next++;remap.set(id,i);out.set(vertices.subarray(id*8,id*8+8),i*8);uv2[i*2]=(p.x+(x-chart.minX)/(chart.maxX-chart.minX)*p.width)/width;uv2[i*2+1]=(p.y+(y-chart.minY)/(chart.maxY-chart.minY)*p.height)/height;}
  for(const f of chart.faces)for(let k=0;k<3;k++)ids[f*3+k]=remap.get(indices[f*3+k]);
 }
 return {geometry:{vertices:out,indices:ids,uv2,radius},width,height,padding,charts:charts.length,usedTexels:used,sourceVertices:count,generatedVertices:vertexCount,geometryBytes:bytes};
}
// Reuse the existing rasterizer and transport. Never return an atlas with an
// unsampled triangle; insufficient resolution or overlapping charts fail closed.
export function bakeAutomaticUV2({receiver,layout={},...settings}){
 const generated=generateLightmapUV2(receiver,layout);
 const baked=bakeMeshUV2({...settings,receiver:generated.geometry,width:generated.width,height:generated.height,padding:generated.padding});
 if(baked.emptyTriangles)throw Error('Automatic UV2 has unsampled triangles; increase texel density');
 return {...generated,bake:baked};
}
export function packLightmapAtlas(charts,{width,height=width,padding=1,maxBytes=32*1024*1024}={}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>4096||height>4096||!Number.isInteger(padding)||padding<0||padding>16||!Number.isSafeInteger(maxBytes)||maxBytes<1||width*height*12>maxBytes||!Array.isArray(charts)||!charts.length)throw Error('Invalid lightmap atlas budget or dimensions');
 for(const c of charts)if(!(c.rgb instanceof Float32Array)||c.rgb.length!==c.width*c.height*3||!c.rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=65504))throw Error('Invalid lightmap chart');
 const {placements,used}=placeCharts(charts,width,height,padding);
 const rgb=new Float32Array(width*height*3);
 for(let i=0;i<charts.length;i++){const c=charts[i],p=placements[i];for(let v=-padding;v<c.height+padding;v++)for(let u=-padding;u<c.width+padding;u++){const sx=Math.max(0,Math.min(c.width-1,u)),sy=Math.max(0,Math.min(c.height-1,v)),a=(sy*c.width+sx)*3,b=((p.y+v)*width+p.x+u)*3;rgb[b]=c.rgb[a];rgb[b+1]=c.rgb[a+1];rgb[b+2]=c.rgb[a+2];}}
 return {width,height,rgb,placements,usedTexels:used,gpuBytes:width*height*8};
}

// Offline page bake for multiple rigid receivers. Local geometry can be reused
// by affine transformed instances; one world-space rasterization, BVH and radiosity
// solve. Caller supplies all static transport geometry (including occluders).
// Authored UV2 stays intact; missing UV2 is charted once per shared mesh.
// Native mip-0 lightmap sampling clamps each receiver to its own texel
// centers. Outer gutters are therefore unnecessary for uncompressed HDR.
// Internal UV2 chart padding remains independent. Explicit legacy gutters
// can be requested, but the logical texture budget is checked before baking.
export function planReceiverAtlas({count,width,height=width,tileWidth=32,tileHeight=tileWidth,outerPadding=0,maxAtlasOverhead=0,maxAtlasBytes=262144*8}={}){
 if(!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(tileWidth)||!Number.isSafeInteger(tileHeight)||tileWidth<1||tileHeight<1||!Number.isInteger(outerPadding)||outerPadding<0||outerPadding>16||!Number.isFinite(maxAtlasOverhead)||maxAtlasOverhead<0||!Number.isSafeInteger(maxAtlasBytes)||maxAtlasBytes<1)throw Error('Invalid receiver atlas settings or capacity');
 const w=tileWidth+2*outerPadding,h=tileHeight+2*outerPadding,individualAtlasBytes=count*tileWidth*tileHeight*8;
 if(!Number.isSafeInteger(individualAtlasBytes))throw Error('Invalid receiver atlas capacity');
 const explicit=width!==undefined||height!==undefined;
 if(!explicit){
  let best=null;
  for(let cols=1;cols<=Math.min(count,Math.floor(4096/w));cols++){
   const x=cols*w,y=Math.ceil(count/cols)*h,area=x*y,aspect=Math.max(x/y,y/x);
   if(y>4096||area>262144)continue;
   if(!best||area<best.area||area===best.area&&aspect<best.aspect)best={x,y,area,aspect};
  }
  if(!best)return {accepted:false,reason:'capacity',individualAtlasBytes,sharedAtlasBytes:null};
  width=best.x;height=best.y;
 }
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>4096||height>4096||width*height>262144||count>Math.floor(width/w)*Math.floor(height/h))return {accepted:false,reason:'capacity',individualAtlasBytes,sharedAtlasBytes:null};
 const sharedAtlasBytes=width*height*8,overhead=(sharedAtlasBytes-individualAtlasBytes)/individualAtlasBytes;
 const reason=sharedAtlasBytes>maxAtlasBytes?'budget':overhead>maxAtlasOverhead?'overhead':null;
 return {accepted:reason===null,reason,width,height,outerPadding,individualAtlasBytes,sharedAtlasBytes,overhead,maxAtlasBytes,maxAtlasOverhead};
}
const receiverGeometryBytes=g=>g.vertices.byteLength+g.indices.byteLength+g.uv2.byteLength;
function prepareReceiverMesh(mesh,{tileWidth,tileHeight,padding,texelsPerUnit,maxGeometryBytes}){
 const g=mesh.uv2==null?generateLightmapUV2(mesh,{width:tileWidth,height:tileHeight,padding,texelsPerUnit,maxGeometryBytes}).geometry:mesh;
 const {vertices,indices,uv2}=g,n=vertices?.length/8;
 if(!(vertices instanceof Float32Array)||!Number.isInteger(n)||n<3||!vertices.every(Number.isFinite)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||!indices.every(k=>k<n)||!(uv2 instanceof Float32Array)||uv2.length!==n*2||!uv2.every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Invalid receiver atlas UV2 mesh');
 if(receiverGeometryBytes(g)>maxGeometryBytes)throw Error('Receiver atlas geometry budget exceeded');
 return g;
}
export function bakeReceiverAtlas({receivers,geometry,width,height=width,tileWidth=32,tileHeight=tileWidth,padding=3,outerPadding=0,maxAtlasOverhead=0,maxAtlasBytes=262144*8,texelsPerUnit=8,maxGeometryBytes=8*1024*1024,...settings}={},shared=null){
 if(!Number.isInteger(padding)||padding<2||padding>16||!Number.isSafeInteger(maxGeometryBytes)||maxGeometryBytes<1||!Array.isArray(receivers)||!receivers.length)throw Error('Invalid receiver atlas settings or capacity');
 const plan=planReceiverAtlas({count:receivers.length,width,height,tileWidth,tileHeight,outerPadding,maxAtlasOverhead,maxAtlasBytes});
 if(!plan.accepted)throw Error('Receiver atlas '+plan.reason+' exceeded; use independent maps or an explicit budget');
 ({width,height}=plan);
 const {placements,used}=placeCharts(receivers.map(()=>({width:tileWidth,height:tileHeight})),width,height,outerPadding),prepared=new Map(),items=[];
 let vertexCount=0,indexCount=0,preparedBytes=0,generatedMeshes=0;
 for(let i=0;i<receivers.length;i++){
  const item=receivers[i]??{},mesh=item.mesh;
  if(!mesh)throw Error('Invalid receiver atlas mesh or translation');
  const t=bakeTransform(item);
  let g=prepared.get(mesh);
  if(!g){
   g=prepareReceiverMesh(mesh,{tileWidth,tileHeight,padding,texelsPerUnit,maxGeometryBytes:maxGeometryBytes-preparedBytes});
   if(g!==mesh)generatedMeshes++;
   preparedBytes+=receiverGeometryBytes(g);prepared.set(mesh,g);
  }
  vertexCount+=g.vertices.length/8;indexCount+=g.indices.length;
  if(indexCount>196608||preparedBytes+vertexCount*40+indexCount*4>maxGeometryBytes)throw Error('Receiver atlas geometry budget exceeded');
  items.push({geometry:g,translation:t.translation,...(t.matrix?{matrix:t.matrix,normalColumns:t.normalColumns}:{}),...placements[i]});
 }
 const vertices=new Float32Array(vertexCount*8),uv2=new Float32Array(vertexCount*2),indices=new Uint32Array(indexCount);let vertex=0,index=0;
 for(const item of items){const g=item.geometry,n=g.vertices.length/8,[sx,sy,ox,oy]=item.rect;
  vertices.set(g.vertices,vertex*8);
  for(let j=0;j<n;j++){
   const dst=(vertex+j)*8,src=j*8;
   bakePoint(vertices,dst,g.vertices,src,item);
   if(item.matrix){
    const [a,b,c]=item.normalColumns,nx=g.vertices[src+3],ny=g.vertices[src+4],nz=g.vertices[src+5];
    const normal=unit(a.map((v,k)=>v*nx+b[k]*ny+c[k]*nz));
    for(let k=0;k<3;k++)vertices[dst+3+k]=normal[k];
   }
   uv2[(vertex+j)*2]=g.uv2[j*2]*sx+ox;uv2[(vertex+j)*2+1]=g.uv2[j*2+1]*sy+oy;
  }
  for(const id of g.indices)indices[index++]=vertex+id;vertex+=n;delete item.normalColumns;
 }
 // Dilation cannot cross receiver boundaries, even when an authored
 // chart has holes or unused texels near another receiver's chart.
 const dilationRegions=new Uint32Array(width*height);
 for(let i=0;i<items.length;i++){const t=items[i];for(let y=t.y-outerPadding;y<t.y+t.height+outerPadding;y++)dilationRegions.fill(i+1,y*width+t.x-outerPadding,y*width+t.x+t.width+outerPadding);}
 const bake=bakeMeshUV2({...settings,receiver:{vertices,indices,uv2},geometry,width,height,padding,dilationRegions},shared);
 if(bake.emptyTriangles)throw Error('Receiver atlas has unsampled triangles; increase texel density');
 return {width,height,items,plan,uniqueMeshes:prepared.size,generatedMeshes,usedTexels:used,geometryBytes:preparedBytes,combinedGeometryBytes:vertices.byteLength+indices.byteLength+uv2.byteLength,bake};
}

// Offline scene pages. Group by actual geometry and material identity, never
// merge incompatible draw batches. Exact rectangular grids avoid unused texels.
// All pages share one static transport BVH/radiosity solve; no runtime system.
// The caller selects eligible receivers and retains their node/primitive IDs.
export function bakeReceiverPages({receivers,geometry,tileWidth=32,tileHeight=tileWidth,padding=3,texelsPerUnit=8,maxAtlasBytes=262144*8,maxTotalAtlasBytes=32*1024*1024,maxGeometryBytes=8*1024*1024,maxPreparedGeometryBytes=8*1024*1024,maxBakeOutputBytes=128*1024*1024,...settings}={}){
 if(!Array.isArray(receivers)||!receivers.length||receivers.length>65536||!Number.isInteger(padding)||padding<2||padding>16||!Number.isFinite(texelsPerUnit)||texelsPerUnit<=0||![maxTotalAtlasBytes,maxGeometryBytes,maxPreparedGeometryBytes,maxBakeOutputBytes].every(v=>Number.isSafeInteger(v)&&v>0))throw Error('Invalid receiver page settings');
 const single=planReceiverAtlas({count:1,tileWidth,tileHeight,maxAtlasBytes});
 if(!single.accepted)throw Error('Receiver page '+single.reason+' exceeded');
 const totalAtlasBytes=single.sharedAtlasBytes*receivers.length,texels=totalAtlasBytes/8,outputBytes=texels*(24+(settings.includeDirect?12:0)+(settings.shadowMask?1:0));
 if(totalAtlasBytes>maxTotalAtlasBytes||outputBytes>maxBakeOutputBytes)throw Error('Receiver pages total budget exceeded');
 // Explicitly reject options that would contradict the memory-neutral planner.
 if(settings.width!==undefined||settings.height!==undefined||settings.outerPadding!==undefined||settings.maxAtlasOverhead!==undefined)throw Error('Receiver pages use automatic memory-neutral dimensions');
 const prepared=new Map(),groups=new Map(),plans=[];let preparedBytes=0,generatedMeshes=0,groupCount=0;
 for(let i=0;i<receivers.length;i++){
  const item=receivers[i];if(!item?.mesh)throw Error('Invalid receiver page mesh');
  bakeTransform(item);
  let g=prepared.get(item.mesh);
  if(!g){g=prepareReceiverMesh(item.mesh,{tileWidth,tileHeight,padding,texelsPerUnit,maxGeometryBytes:maxPreparedGeometryBytes-preparedBytes});prepared.set(item.mesh,g);preparedBytes+=receiverGeometryBytes(g);if(g!==item.mesh)generatedMeshes++;}
  let byMaterial=groups.get(item.mesh);if(!byMaterial)groups.set(item.mesh,byMaterial=new Map());
  let group=byMaterial.get(item.material);if(!group){group={mesh:g,material:item.material,indices:[]};byMaterial.set(item.material,group);groupCount++;}
  group.indices.push(i);
 }
 const maxCols=Math.floor(4096/tileWidth),maxRows=Math.floor(4096/tileHeight);
 for(const byMaterial of groups.values())for(const group of byMaterial.values()){
  const g=group.mesh,perReceiver=g.vertices.length/8*40+g.indices.length*4;
  const capacity=Math.min(Math.floor(maxAtlasBytes/single.sharedAtlasBytes),Math.floor(262144/(tileWidth*tileHeight)),Math.floor(196608/g.indices.length),Math.floor((maxGeometryBytes-receiverGeometryBytes(g))/perReceiver));
  if(capacity<1)throw Error('Receiver page geometry budget exceeded');
  for(let start=0;start<group.indices.length;){
   const limit=Math.min(capacity,group.indices.length-start);let count=0;
   // Largest full rectangle <= limit (bounded 4096 columns). Remainder gets
   // another page; no empty slots, no resampling, no texture budget increase.
   for(let cols=1;cols<=Math.min(maxCols,limit);cols++){
    const n=cols*Math.min(maxRows,Math.floor(limit/cols));if(n>count)count=n;if(count===limit)break;
   }
   const plan=planReceiverAtlas({count,tileWidth,tileHeight,maxAtlasBytes});
   if(!plan.accepted)throw Error('Receiver page '+plan.reason+' exceeded');
   plans.push({group,indices:group.indices.slice(start,start+count),plan});start+=count;
  }
 }
 const shared={},pages=[],tileKeys=new Set();let coveredTexels=0,directVisible=0,radiosityRays=0;
 for(const {group,indices,plan} of plans){
  const page=bakeReceiverAtlas({...settings,receivers:indices.map(i=>({...receivers[i],mesh:group.mesh})),geometry,width:plan.width,height:plan.height,tileWidth,tileHeight,padding,texelsPerUnit,maxAtlasBytes,maxGeometryBytes},shared);
  if(!page.bake.rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=65504))throw Error('Invalid receiver page irradiance');
  // Conservative estimate of the existing texture cache's independent-map
  // deduplication in native RGBA16F. Equal encoded tiles always share a key;
  // collisions can only reject a candidate, never admit extra texture bytes.
  for(const tile of page.items){let key=2166136261;for(let y=0;y<tile.height;y++)for(let x=0;x<tile.width;x++){
   const at=(tile.y+y)*page.width+tile.x+x;for(let c=0;c<3;c++)key=Math.imul(key^half(page.bake.rgb[at*3+c]),16777619);
   key=Math.imul(key^(page.bake.shadowMask? page.bake.shadowMask[at]:1),16777619);
  }tileKeys.add(key>>>0);}
  page.material=group.material;page.receiverIndices=indices;pages.push(page);coveredTexels+=page.bake.coveredTexels;directVisible+=page.bake.directVisible??0;radiosityRays+=page.bake.radiosityRays??0;
 }
 const independentDedupLowerBound=tileKeys.size*single.sharedAtlasBytes,admitted=totalAtlasBytes<=independentDedupLowerBound;
 return {pages,admitted,reason:admitted?null:'independent-dedup',independentDedupLowerBound,groups:groupCount,receivers:receivers.length,uniqueMeshes:prepared.size,generatedMeshes,preparedGeometryBytes:preparedBytes,totalAtlasBytes,individualAtlasBytes:totalAtlasBytes,bakeOutputBytes:outputBytes,coveredTexels,directVisible,radiosityRays,transportPreparations:1};
}

// Offline indirect package for loadGLB({bakedLightmaps}); retain exactly the
// generated chart layout used by the page bake, once per source mesh.
export async function bakeStaticGLBLightmaps(input,{selectReceiver=()=>true,transportOptions={},...settings}={}){
 if(settings.includeDirect||settings.shadowMask)throw Error('GLB lightmap package is indirect-only');
 const transport=await prepareTexturedStaticGLBTransport(input,transportOptions),receivers=transport.surfaces.filter(selectReceiver);
 if(!receivers.length)throw Error('GLB lightmap package requires receivers');
 const baked=bakeReceiverPages({...settings,receivers,geometry:transport.geometry});
 if(!baked.admitted)return {admitted:false,reason:baked.reason,package:null};
 const layouts=new Map();
 const pages=baked.pages.map(p=>({width:p.width,height:p.height,rgb:p.bake.rgb,receivers:p.receiverIndices.map((index,i)=>{const s=receivers[index],g=p.items[i].geometry;
  if(!s.mesh.uv2&&!layouts.has(s.mesh))layouts.set(s.mesh,{node:s.node,primitive:s.primitive,indices:g.indices,uv2:g.uv2});
  return {node:s.node,primitive:s.primitive,matrix:Array.from(s.matrix),rect:p.items[i].rect};})}));
 return {admitted:true,package:{version:2,kind:'indirect',sourceHash:await glbBakeHash(input),pages,...(layouts.size?{layouts:[...layouts.values()]}:{})},totalAtlasBytes:baked.totalAtlasBytes,receivers:receivers.length};
}
