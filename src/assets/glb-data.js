import {readAssetBytes,openAssetRangeSource} from './asset-input.js';
import {CooperativeWork} from '../core/cooperative-work.js';
import {identity} from '../core/math.js';
import {createSkeleton,createAnimationClip,skeletonByteLength} from '../animation/pose.js';
import {createMorphTrack,morphWeights} from '../animation/morph.js';

// CPU-only GLB parsing and animation preparation, shared by renderer and headless consumers.
const components={5120:[1,'getInt8',127],5121:[1,'getUint8',255],5122:[2,'getInt16',32767],5123:[2,'getUint16',65535],5125:[4,'getUint32',4294967295],5126:[4,'getFloat32',1]};
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function glbHeader(d,length){
    if(length<20||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==length)throw Error('GLB 2.0 inválido');
}
function glbChunk(d,offset,length,hasJSON){
    const n=d.getUint32(0,true),type=d.getUint32(4,true);
    if(n%4||offset+n>length)throw Error('GLB chunk inválido');
    if(!hasJSON&&type!==0x4e4f534a)throw Error('GLB JSON debe ser primero');
    if(hasJSON&&type===0x4e4f534a)throw Error('GLB JSON duplicado');
    return {n,type};
}
function validateGLB(json,binLength){
    if(json?.asset?.version!=='2.0'||(json.buffers?.length??0)>1||json.buffers?.[0]?.uri||json.buffers?.[0]?.byteLength>binLength)throw Error('Solo GLB 2.0 autocontenido');
    for(const ext of json.extensionsRequired??[])if(!['KHR_materials_unlit','KHR_texture_basisu','KHR_materials_emissive_strength','KHR_materials_specular','KHR_materials_pbrSpecularGlossiness'].includes(ext))throw Error(`Extensión GLB no soportada: ${ext}`);
}
export function parseGLB(input){
    const bytes=input instanceof Uint8Array?input:new Uint8Array(input),d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    glbHeader(d,bytes.length);
    let json,bin=new Uint8Array(),hasJSON=false,hasBin=false,p=12;
    while(p<bytes.length){if(p+8>bytes.length)throw Error('GLB chunk incompleto');const {n,type}=glbChunk(new DataView(bytes.buffer,bytes.byteOffset+p,8),p+8,bytes.length,hasJSON);p+=8;
        if(type===0x4e4f534a){hasJSON=true;json=JSON.parse(new TextDecoder().decode(bytes.subarray(p,p+n)));}else if(type===0x004e4942){if(hasBin)throw Error('BIN duplicado');hasBin=true;bin=bytes.subarray(p,p+n);}p+=n;}
    validateGLB(json,bin.length);return {json,bin};
}
// Local immutable Blob and HTTP representations pinned by a strong validator.
// Read headers and JSON only, never the BIN here.
async function readGLBRange(source,start,end){
    return source instanceof Blob?new Uint8Array(await source.slice(start,end).arrayBuffer()):source.read(start,end);
}
export async function parseGLBRanges(source,maxBytes,work){
    if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error('GLB invalid input limit');
    if(source.size>maxBytes)throw Error(`GLB input exceeds byte limit (${maxBytes})`);
    const read=async(start,length,fn)=>{
        work.check();work.adjustInputBytes(length);
        try{const data=await work.wait('glbRangeRead',()=>readGLBRange(source,start,start+length));work.check();if(data.byteLength!==length)throw Error('GLB range truncated');return fn(data);}
        finally{work.adjustInputBytes(-length);}
    };
    await read(0,12,data=>glbHeader(new DataView(data.buffer,data.byteOffset,data.byteLength),source.size));
    let json,binLength=0,binOffset=0,hasJSON=false,hasBin=false,p=12;
    while(p<source.size){
        if(p+8>source.size)throw Error('GLB chunk incompleto');
        const {n,type}=await read(p,8,data=>glbChunk(new DataView(data.buffer,data.byteOffset,data.byteLength),p+8,source.size,hasJSON));p+=8;
        if(type===0x4e4f534a){hasJSON=true;json=await read(p,n,data=>work.run('parseGLB',()=>JSON.parse(new TextDecoder().decode(data))));}
        else if(type===0x004e4942){if(hasBin)throw Error('BIN duplicado');hasBin=true;binLength=n;binOffset=p;}
        p+=n;
    }
    validateGLB(json,binLength);return {json,rangeSource:source,binLength,binOffset,viewData:null};
}
export {parseGLBRanges as parseGLBBlob};
// A full read remains mandatory for consumers that verify whole-file identity.
export async function readGLBInput(input,maxBytes,work,seekable=true){
    let source,openedResponse;
    if(seekable){
        if(input instanceof Blob&&input.size>=20)source=input;
        else if(typeof input==='string'||input instanceof URL){({source,response:openedResponse}=await openAssetRangeSource(input,{maxBytes,label:'GLB',signal:work.signal,work}));}
    }
    if(source){
        let asset;
        try{asset=await parseGLBRanges(source,maxBytes,work);}finally{await source.closeProbe?.();}
        work.input={bytes:source.size,limit:maxBytes,mode:source instanceof Blob?'blob-ranges':'http-ranges'};
        return {asset};
    }
    const inputBytes=await readAssetBytes(input,{maxBytes,label:'GLB',signal:work.signal,work,openedResponse});
    work.input={bytes:inputBytes.byteLength,limit:maxBytes};
    return {asset:work.run('parseGLB',()=>parseGLB(inputBytes)),inputBytes};
}
export function viewRange(asset,index){
    const v=asset.json.bufferViews?.[index],start=v?.byteOffset??0;
    if(!v||v.buffer!==0||!Number.isSafeInteger(v.byteLength)||v.byteLength<0||!Number.isSafeInteger(start)||start<0||start+v.byteLength>Math.min(asset.binLength??asset.bin.length,asset.json.buffers?.[0]?.byteLength??0))throw Error('GLB bufferView inválido');
    return {start,end:start+v.byteLength};
}
export function viewBytes(asset,index){
    const {start,end}=viewRange(asset,index);
    if(asset.rangeSource){const bytes=asset.viewData?.get(index);if(!bytes)throw Error('GLB range not prepared');return bytes;}
    return asset.bin.subarray(start,end);
}
// The same union is used for local reads and worker packing.
export function glbViewRanges(asset,indices){
    const ranges=[];
    for(const index of new Set(indices)){
        if(index===undefined)continue;
        const {start,end}=viewRange(asset,index);ranges.push({start,end,views:[[index,start]]});
    }
    ranges.sort((a,b)=>a.start-b.start);
    const merged=[];let bytes=0;
    for(const range of ranges){
        const previous=merged.at(-1);
        if(previous&&range.start<=previous.end){previous.end=Math.max(previous.end,range.end);previous.views.push(...range.views);}
        else merged.push(range);
    }
    for(const range of merged){range.offset=bytes;bytes+=range.end-range.start;}
    return {ranges:merged,bytes};
}
export function accessorViews(asset,indices){
    return indices.flatMap(index=>{const a=asset.json.accessors?.[index];return [a?.bufferView,a?.sparse?.indices?.bufferView,a?.sparse?.values?.bufferView];}).filter(v=>v!==undefined);
}
// Read only for the synchronous consumer; decoded outputs are owned independently.
export async function withGLBViews(asset,indices,work,consume){
    if(!asset.rangeSource)return consume();
    const {ranges,bytes}=glbViewRanges(asset,indices),data=new Map(),reserved=bytes+ranges.reduce((n,r)=>n+r.start%4,0);
    work.check();work.adjustInputBytes(reserved);
    try{
        for(const range of ranges){
            // Prefix alignment for typed-array borrowing, at most three bytes.
            const prefix=range.start%4;
            const raw=await work.wait('glbRangeRead',()=>readGLBRange(asset.rangeSource,asset.binOffset+range.start-prefix,asset.binOffset+range.end));work.check();
            if(raw.byteLength!==range.end-range.start+prefix)throw Error('GLB range truncated');
            for(const [index,start] of range.views)data.set(index,raw.subarray(prefix+start-range.start,prefix+start-range.start+asset.json.bufferViews[index].byteLength));
        }
        asset.viewData=data;return await consume();
    }finally{asset.viewData=null;data.clear();work.adjustInputBytes(-reserved);}
}

// Borrow only immutable-for-this-call float attributes; default callers own their data.
const littleEndian=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
export function accessor(asset,index,{borrowFloat32=false,borrowStridedFloat32=false,borrowIndices=false}={}){
    const a=asset.json.accessors?.[index],c=components[a?.componentType],n=sizes[a?.type];
    if(!a||!c||!n||!Number.isSafeInteger(a.count)||a.count<1||a.count*n>16777216)throw Error('GLB accessor no soportado');
    if(a.type==='MAT4'&&a.componentType!==5126)throw Error('GLB MAT4 requiere Float32');
    if(borrowFloat32&&littleEndian&&a.componentType===5126&&!a.sparse&&a.bufferView!==undefined){
        const v=asset.json.bufferViews?.[a.bufferView],stride=v?.byteStride??n*4,offset=a.byteOffset??0;
        if(stride===n*4||borrowStridedFloat32&&Number.isSafeInteger(stride)&&stride>=n*4&&stride%4===0){
            const bytes=viewBytes(asset,a.bufferView);
            if(!Number.isSafeInteger(offset)||offset<0||offset+(a.count-1)*stride+n*4>bytes.length)throw Error('GLB accessor fuera de límites');
            if(bytes.buffer instanceof ArrayBuffer&&(bytes.byteOffset+offset)%4===0)return {data:new Float32Array(bytes.buffer,bytes.byteOffset+offset,(a.count-1)*(stride/4)+n),...(stride===n*4?{}:{stride:stride/4}),count:a.count,size:n,componentType:a.componentType,normalized:!!a.normalized};
        }
    }
    // Geometry may read packed unsigned indices without mutating the source.
    if(borrowIndices&&littleEndian&&a.type==='SCALAR'&&!a.normalized&&!a.sparse&&a.bufferView!==undefined&&[5121,5123,5125].includes(a.componentType)){
        const v=asset.json.bufferViews?.[a.bufferView],width=c[0],offset=a.byteOffset??0;
        if((v?.byteStride??width)===width){
            const bytes=viewBytes(asset,a.bufferView);
            if(!Number.isSafeInteger(offset)||offset<0||offset+a.count*width>bytes.length)throw Error('GLB accessor fuera de límites');
            if(bytes.buffer instanceof ArrayBuffer&&(bytes.byteOffset+offset)%width===0){
                const Type=width===1?Uint8Array:width===2?Uint16Array:Uint32Array;
                return {data:new Type(bytes.buffer,bytes.byteOffset+offset,a.count),count:a.count,size:n,componentType:a.componentType,normalized:false,borrowed:true};
            }
        }
    }
    asset.work?.reserveDecoded(a.count*n*4);
    const out=a.type==='SCALAR'&&!a.normalized&&a.componentType!==5126?new Uint32Array(a.count):new Float32Array(a.count*n);
    const decode=(d,offset)=>{const value=d[c[1]](offset,true);return a.normalized&&a.componentType!==5126?Math.max(-1,value/c[2]):value;};
    const dataView=(view,offset,count,stride,width)=>{const bytes=viewBytes(asset,view);if(!Number.isSafeInteger(offset)||offset<0||offset+(count-1)*stride+width>bytes.length)throw Error('GLB accessor fuera de límites');return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);};
    if(a.bufferView!==undefined){const v=asset.json.bufferViews?.[a.bufferView],stride=v?.byteStride??n*c[0],offset=a.byteOffset??0;
        if(!Number.isSafeInteger(stride)||stride<n*c[0]||stride%c[0])throw Error('GLB accessor stride inválido');const d=dataView(a.bufferView,offset,a.count,stride,n*c[0]);
        for(let i=0;i<a.count;i++)for(let j=0;j<n;j++)out[i*n+j]=decode(d,offset+i*stride+j*c[0]);
    }else if((a.byteOffset??0)!==0)throw Error('GLB accessor sin bufferView con offset');
    // glTF sparse accessors replace selected entries of the base (or implicit zero base).
    if(a.sparse){const sp=a.sparse,ic=components[sp.indices?.componentType],io=sp.indices?.byteOffset??0,vo=sp.values?.byteOffset??0;
        if(!Number.isSafeInteger(sp.count)||sp.count<1||sp.count>a.count||![5121,5123,5125].includes(sp.indices?.componentType)||!sp.values||asset.json.bufferViews?.[sp.indices.bufferView]?.byteStride!==undefined||asset.json.bufferViews?.[sp.values.bufferView]?.byteStride!==undefined)throw Error('GLB sparse accessor inválido');
        const di=dataView(sp.indices.bufferView,io,sp.count,ic[0],ic[0]),dv=dataView(sp.values.bufferView,vo,sp.count,n*c[0],n*c[0]);let previous=-1;
        for(let i=0;i<sp.count;i++){const k=di[ic[1]](io+i*ic[0],true);if(k<=previous||k>=a.count)throw Error('GLB sparse índices inválidos');previous=k;for(let j=0;j<n;j++)out[k*n+j]=decode(dv,vo+(i*n+j)*c[0]);}
    }
    return {data:out,count:a.count,size:n,componentType:a.componentType,normalized:!!a.normalized};
}
// glTF is RH (+Z asset forward, -X right). Convert once at import.
function mirrorMatrixX(m){for(const i of [1,2,3,4,8,12])m[i]=m[i]===0?0:-m[i];return m;}
export function mirrorTrackX(data,width){for(let i=0;i<data.length;i+=width){if(width===3)data[i]=-data[i];else{data[i+1]=-data[i+1];data[i+2]=-data[i+2];}}return data;}

export function nodeMatrix(n){
    if(n.matrix){if(n.matrix.length!==16||!n.matrix.every(Number.isFinite))throw Error('GLB matriz inválida');return mirrorMatrixX(new Float32Array(n.matrix));}
    const [x,y,z,w]=n.rotation??[0,0,0,1],[a,b,c]=n.scale??[1,1,1],[p,q,r]=n.translation??[0,0,0],m=identity();m.set([(1-2*y*y-2*z*z)*a,(2*x*y+2*z*w)*a,(2*x*z-2*y*w)*a,0,(2*x*y-2*z*w)*b,(1-2*x*x-2*z*z)*b,(2*y*z+2*x*w)*b,0,(2*x*z+2*y*w)*c,(2*y*z-2*x*w)*c,(1-2*x*x-2*y*y)*c,0,p,q,r,1]);return mirrorMatrixX(m);
}
// glTF skin matrices are in scene-root space: jointGlobal * inverseBind.
// Include non-joint ancestors in the runtime rig so their TRS is not lost.
function morphCount(j,node){const mesh=j.meshes?.[node.mesh];if(!mesh)return 0;const count=mesh.primitives?.[0]?.targets?.length??0;if(mesh.primitives.some(p=>(p.targets?.length??0)!==count))throw Error('GLB morph target count mismatch');return count;}

function* prepareGLBSkinSteps(asset,scene,{strict=false,releaseRawTracks=false}={}){
    const j=asset.json,nodes=j.nodes??[],parents=new Map(),order=[];
    function visit(i,p){if(!Number.isInteger(i)||!nodes[i]||parents.has(i))throw Error('GLB nodo inválido/cíclico');parents.set(i,p);order.push(i);for(const c of nodes[i].children??[])visit(c,i);}
    for(const i of scene.nodes??[])visit(i,-1);
    const rigs=new Map(),used=new Set();
    const compileSkeleton=(bones,inverse)=>{
        const bytes=skeletonByteLength(bones.length),scratch=16*Float32Array.BYTES_PER_ELEMENT;
        asset.work?.reserveDecoded(bytes+scratch);let skeleton;
        try{skeleton=createSkeleton(bones,{inverseBindMatrices:inverse});return skeleton;}
        finally{asset.work?.releaseDecoded(scratch+(skeleton?0:bytes));}
    };
    for(const i of order){const n=nodes[i];if(n.skin===undefined)continue;if(n.mesh===undefined)throw Error('GLB skin sin mesh');if(rigs.has(n.skin))continue;const skin=j.skins?.[n.skin];if(!skin?.joints?.length||new Set(skin.joints).size!==skin.joints.length)throw Error('GLB skin inválido');const included=new Set();for(const b of skin.joints){if(!parents.has(b))throw Error('GLB joint fuera de escena');for(let p=b;p!==-1;p=parents.get(p))included.add(p);}
        const ids=order.filter(i=>included.has(i)),map=new Map(ids.map((i,k)=>[i,k]));if(ids.length>256)throw Error('GLB skin supera 256 huesos y ancestros');
        const bones=ids.map(i=>{const n=nodes[i];if(n.matrix)throw Error('GLB skin: huesos y ancestros requieren TRS');return {name:`${n.name??'joint'}#${i}`,parent:map.get(parents.get(i))??-1,translation:n.translation&&mirrorTrackX(n.translation.slice(),3),rotation:n.rotation&&mirrorTrackX(n.rotation.slice(),4),scale:n.scale};});
        // glTF defaults to identity inverse bind matrices when omitted.
        const inverseBytes=ids.length*16*Float32Array.BYTES_PER_ELEMENT;
        asset.work?.reserveDecoded(inverseBytes);let skeleton;
        try{
            const inverse=new Float32Array(ids.length*16);for(let k=0;k<ids.length;k++)identity(inverse.subarray(k*16,k*16+16));
            if(skin.inverseBindMatrices!==undefined){
                const a=yield skin.inverseBindMatrices;
                try{
                    if(a.size!==16||a.componentType!==5126||a.count!==skin.joints.length||a.normalized)throw Error('GLB inverseBindMatrices inválidas');
                    for(let k=0;k<skin.joints.length;k++)inverse.set(mirrorMatrixX(a.data.subarray(k*16,k*16+16)),map.get(skin.joints[k])*16);
                }finally{asset.work?.releaseDecoded(a.data.byteLength);}
            }
            skeleton=compileSkeleton(bones,inverse);
        }finally{asset.work?.releaseDecoded(inverseBytes);}
        const remap=skin.joints.map(i=>map.get(i));for(const i of ids)used.add(i);rigs.set(n.skin,{skeleton,remap,map,clips:[]});
    }
    const compatibility={ignoredMorphChannels:0,ignoredNodeChannels:0,frozenRigidMeshes:0,omittedClips:0,morphPrimitives:0,morphTargets:0,morphChannels:0,morphTangentTargets:0,authoredTangentPrimitives:0};
    // The clip constructor copies keys. Charge that copy while the original
    // accessors are still live, including its bounded joint scratch.
    const compile=(skeleton,a,tracks=[])=>{
        const bytes=tracks.reduce((n,t)=>n+t.times.byteLength+t.values.byteLength,0)+skeleton.jointCount*4;
        asset.work?.reserveDecoded(bytes);let clip;
        try{clip=createAnimationClip(skeleton,{name:a.name,duration:a.duration,tracks});return clip;}
        finally{asset.work?.releaseDecoded(bytes-(clip?.byteLength??0));}
    };
    let rawTrackBytesReleased=0;
    const animations=[];for(const [index,a] of (j.animations??[]).entries()){let duration=0;const tracks=[],morphTracks=new Map();for(const c of a.channels??[]){const node=c.target?.node,path=c.target?.path;
        if(!Number.isInteger(node)||!nodes[node]||!['translation','rotation','scale','weights'].includes(path))throw Error('GLB animation target inválido');
        const s=a.samplers?.[c.sampler];if(!s)throw Error('GLB animation sampler inválido');
        if(path!=='weights'&&!used.has(node)&&strict)throw Error('GLB animación fuera del esqueleto no soportada');
        const times=yield s.input;if(times.size!==1||times.componentType!==5126||times.normalized||!times.data.every((t,i)=>Number.isFinite(t)&&t>=0&&(i===0||t>times.data[i-1])))throw Error('GLB animation times inválidos');duration=Math.max(duration,times.data[times.count-1]);
        if(path==='weights'){if(!parents.has(node)){if(strict)throw Error('GLB morph fuera de escena');compatibility.ignoredMorphChannels++;asset.work?.releaseDecoded(times.data.byteLength);continue;}const width=morphCount(j,nodes[node]),values=yield s.output;if(!width||width>1024||morphTracks.has(node)||values.size!==1||values.componentType!==5126||values.normalized)throw Error('GLB morph animation accessor inválido');morphTracks.set(node,createMorphTrack(times.data,values.data,width,s.interpolation));compatibility.morphChannels++;continue;}
        if(!used.has(node)){compatibility.ignoredNodeChannels++;asset.work?.releaseDecoded(times.data.byteLength);continue;}
        const values=yield s.output,interpolation=s.interpolation??'LINEAR';if(values.componentType!==5126||values.normalized||values.size!==(path==='rotation'?4:3)||values.count!==times.count*(interpolation==='CUBICSPLINE'?3:1))throw Error('GLB animation accessor inválido');tracks.push({node,path,times:times.data,values:path==='scale'?values.data:mirrorTrackX(values.data,values.size),interpolation});}
        // A single key at t=0 is a valid constant clip. Only advertise playable skeletal clips.
        if(!tracks.length&&!morphTracks.size){compatibility.omittedClips++;continue;}
        const animation={name:a.name??`Animation ${index}`,sourceIndex:index,duration:duration||1,tracks,morphTracks};
        for(const rig of rigs.values())rig.clips.push(compile(rig.skeleton,animation,tracks.filter(t=>rig.map.has(t.node)).map(t=>({...t,joint:rig.map.get(t.node)}))));
        // Only the runtime import may discard the raw TRS list. The public
        // CPU preparation retains its existing independently owned tracks.
        if(releaseRawTracks){
            const bytes=tracks.reduce((n,t)=>n+t.times.byteLength+t.values.byteLength,0);
            tracks.length=0;asset.work?.releaseDecoded(bytes);rawTrackBytesReleased+=bytes;
        }
        animations.push(animation);
    }
    // A morph-only mesh reuses the same GPU deformation path with an identity bone.
    const morphNodes=new Map();let identityRig=null;for(const i of order){const node=nodes[i],count=morphCount(j,node);if(!count)continue;const mesh=j.meshes[node.mesh],defaults=morphWeights(node.weights??mesh.weights??new Float32Array(count),count),names=Array.from({length:count},(_,k)=>String(mesh.extras?.targetNames?.[k]??`target${k}`));let key=node.skin;if(key===undefined){key=`morph:${i}`;if(!identityRig){const skeleton=compileSkeleton([{}]);identityRig={skeleton,clips:animations.map(a=>compile(skeleton,a))};}rigs.set(key,identityRig);}const rig=rigs.get(key);morphNodes.set(i,{key,defaults,names,tracks:new Map(animations.flatMap((a,k)=>a.morphTracks.has(i)?[[rig.clips[k],a.morphTracks.get(i)]]:[]))});}
    const targets=new Set((j.animations??[]).flatMap(a=>(a.channels??[]).filter(c=>c.target?.path!=='weights').map(c=>c.target?.node)));for(const i of order){if(nodes[i].mesh===undefined||nodes[i].skin!==undefined)continue;for(let p=i;p!==-1;p=parents.get(p))if(targets.has(p)){if(strict)throw Error('GLB malla rígida animada no soportada');compatibility.frozenRigidMeshes++;break;}}
    return {rigs,order,animations,compatibility,morphNodes,...(releaseRawTracks?{rawTrackBytesReleased}:{})};
}

// Both consumers drive the same validation and rig construction. Only the
// source admission differs; accessor outputs own their decoded arrays.
export function prepareGLBSkins(asset,scene,options){
    const steps=prepareGLBSkinSteps(asset,scene,options);
    let step;
    try{
        step=steps.next();
        while(!step.done)step=steps.next(accessor(asset,step.value));
        return step.value;
    }finally{if(!step?.done)steps.return();}
}
export async function prepareGLBSkinsAsync(asset,scene,options,work){
    if(!asset.rangeSource)return work.run('rigAndClips',()=>prepareGLBSkins(asset,scene,options));
    const steps=prepareGLBSkinSteps(asset,scene,options);
    let step;
    try{
        step=work.run('rigAndClips',()=>steps.next());
        while(!step.done){
            const index=step.value;
            const decoded=await withGLBViews(asset,accessorViews(asset,[index]),work,()=>work.run('rigAccessor',()=>accessor(asset,index)));
            step=work.run('rigAndClips',()=>steps.next(decoded));
        }
        return step.value;
    }finally{if(!step?.done)steps.return();}
}

// Import only CPU animation assets; no geometry, texture or device allocation.
export async function loadGLBAnimationClips(input,{skinIndex,strict=false,maxInputBytes=64*1048576,signal}={}){
    const work=new CooperativeWork({}),abort=()=>work.abort(signal.reason);
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
    try{
        const {asset}=await readGLBInput(input,maxInputBytes,work);
        input=null;asset.work=work;work.check();
        const j=asset.json,scene=j.scenes?.[j.scene??0];if(!scene)throw Error('GLB sin escena');
        const {rigs,compatibility}=await prepareGLBSkinsAsync(asset,scene,{strict,releaseRawTracks:true},work);
        work.check();
        const keys=[...rigs.keys()].filter(k=>typeof k==='number'),key=skinIndex??(keys.length===1?keys[0]:undefined);
        if(!keys.includes(key))throw Error('Animation source needs one skeletal GLB skin or explicit skinIndex');
        const rig=rigs.get(key),clips=rig.clips.filter(c=>c.trackCount>0);if(!clips.length)throw Error('GLB sin clips esqueléticos');
        return Object.freeze({skinIndex:key,skeleton:rig.skeleton,clips:Object.freeze(clips),compatibility:Object.freeze({...compatibility})});
    }finally{work.releaseInput();work.releaseDecoded();signal?.removeEventListener('abort',abort);}
}
