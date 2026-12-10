import {readAssetBytes} from './asset-input.js';
import {identity} from '../core/math.js';
import {createSkeleton,createAnimationClip} from '../animation/pose.js';
import {createMorphTrack,morphWeights} from '../animation/morph.js';

// CPU-only GLB parsing and animation preparation, shared by renderer and headless consumers.
const components={5120:[1,'getInt8',127],5121:[1,'getUint8',255],5122:[2,'getInt16',32767],5123:[2,'getUint16',65535],5125:[4,'getUint32',4294967295],5126:[4,'getFloat32',1]};
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
export function parseGLB(input){
    const bytes=input instanceof Uint8Array?input:new Uint8Array(input),d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes.length<20||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==bytes.length)throw Error('GLB 2.0 inválido');
    let json,bin=new Uint8Array(),p=12;
    while(p<bytes.length){if(p+8>bytes.length)throw Error('GLB chunk incompleto');const n=d.getUint32(p,true),type=d.getUint32(p+4,true);p+=8;if(n%4||p+n>bytes.length)throw Error('GLB chunk inválido');const chunk=bytes.subarray(p,p+n);if(!json&&type!==0x4e4f534a)throw Error('GLB JSON debe ser primero');if(type===0x4e4f534a){if(json)throw Error('GLB JSON duplicado');json=JSON.parse(new TextDecoder().decode(chunk));}else if(type===0x004e4942){if(bin.length)throw Error('BIN duplicado');bin=chunk;}p+=n;}
    if(json?.asset?.version!=='2.0'||(json.buffers?.length??0)>1||json.buffers?.[0]?.uri||json.buffers?.[0]?.byteLength>bin.length)throw Error('Solo GLB 2.0 autocontenido');
    for(const ext of json.extensionsRequired??[])if(!['KHR_materials_unlit','KHR_texture_basisu','KHR_materials_emissive_strength','KHR_materials_specular','KHR_materials_pbrSpecularGlossiness'].includes(ext))throw Error(`Extensión GLB no soportada: ${ext}`);
    return {json,bin};
}
export function viewBytes(asset,index){const v=asset.json.bufferViews?.[index];if(!v||v.buffer!==0||!Number.isSafeInteger(v.byteLength)||v.byteLength<0||!Number.isSafeInteger(v.byteOffset??0)||(v.byteOffset??0)<0||(v.byteOffset??0)+v.byteLength>Math.min(asset.bin.length,asset.json.buffers?.[0]?.byteLength??0))throw Error('GLB bufferView inválido');return asset.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);}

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

export function prepareGLBSkins(asset,scene,{strict=false}={}){
    const j=asset.json,nodes=j.nodes??[],parents=new Map(),order=[];
    function visit(i,p){if(!Number.isInteger(i)||!nodes[i]||parents.has(i))throw Error('GLB nodo inválido/cíclico');parents.set(i,p);order.push(i);for(const c of nodes[i].children??[])visit(c,i);}
    for(const i of scene.nodes??[])visit(i,-1);
    const rigs=new Map(),used=new Set();
    for(const i of order){const n=nodes[i];if(n.skin===undefined)continue;if(n.mesh===undefined)throw Error('GLB skin sin mesh');if(rigs.has(n.skin))continue;const skin=j.skins?.[n.skin];if(!skin?.joints?.length||new Set(skin.joints).size!==skin.joints.length)throw Error('GLB skin inválido');const included=new Set();for(const b of skin.joints){if(!parents.has(b))throw Error('GLB joint fuera de escena');for(let p=b;p!==-1;p=parents.get(p))included.add(p);}
        const ids=order.filter(i=>included.has(i)),map=new Map(ids.map((i,k)=>[i,k]));if(ids.length>256)throw Error('GLB skin supera 256 huesos y ancestros');
        const bones=ids.map(i=>{const n=nodes[i];if(n.matrix)throw Error('GLB skin: huesos y ancestros requieren TRS');return {name:`${n.name??'joint'}#${i}`,parent:map.get(parents.get(i))??-1,translation:n.translation&&mirrorTrackX(n.translation.slice(),3),rotation:n.rotation&&mirrorTrackX(n.rotation.slice(),4),scale:n.scale};});
        // glTF defaults to identity inverse bind matrices when omitted.
        const inverse=new Float32Array(ids.length*16);for(let k=0;k<ids.length;k++)identity(inverse.subarray(k*16,k*16+16));
        if(skin.inverseBindMatrices!==undefined){const a=accessor(asset,skin.inverseBindMatrices);if(a.size!==16||a.componentType!==5126||a.count!==skin.joints.length||a.normalized)throw Error('GLB inverseBindMatrices inválidas');for(let k=0;k<skin.joints.length;k++)inverse.set(mirrorMatrixX(a.data.subarray(k*16,k*16+16)),map.get(skin.joints[k])*16);}
        const skeleton=createSkeleton(bones,{inverseBindMatrices:inverse});const remap=skin.joints.map(i=>map.get(i));for(const i of ids)used.add(i);rigs.set(n.skin,{skeleton,remap,map,clips:[]});
    }
    const compatibility={ignoredMorphChannels:0,ignoredNodeChannels:0,frozenRigidMeshes:0,omittedClips:0,morphPrimitives:0,morphTargets:0,morphChannels:0,morphTangentTargets:0,authoredTangentPrimitives:0};
    const animations=(j.animations??[]).map((a,index)=>{let duration=0;const tracks=[],morphTracks=new Map();for(const c of a.channels??[]){const node=c.target?.node,path=c.target?.path;
        if(!Number.isInteger(node)||!nodes[node]||!['translation','rotation','scale','weights'].includes(path))throw Error('GLB animation target inválido');
        const s=a.samplers?.[c.sampler];if(!s)throw Error('GLB animation sampler inválido');
        if(path!=='weights'&&!used.has(node)&&strict)throw Error('GLB animación fuera del esqueleto no soportada');
        const times=accessor(asset,s.input);if(times.size!==1||times.componentType!==5126||times.normalized||!times.data.every((t,i)=>Number.isFinite(t)&&t>=0&&(i===0||t>times.data[i-1])))throw Error('GLB animation times inválidos');duration=Math.max(duration,times.data[times.count-1]);
        if(path==='weights'){if(!parents.has(node)){if(strict)throw Error('GLB morph fuera de escena');compatibility.ignoredMorphChannels++;continue;}const width=morphCount(j,nodes[node]),values=accessor(asset,s.output);if(!width||width>1024||morphTracks.has(node)||values.size!==1||values.componentType!==5126||values.normalized)throw Error('GLB morph animation accessor inválido');morphTracks.set(node,createMorphTrack(times.data,values.data,width,s.interpolation));compatibility.morphChannels++;continue;}
        if(!used.has(node)){compatibility.ignoredNodeChannels++;continue;}
        const values=accessor(asset,s.output),interpolation=s.interpolation??'LINEAR';if(values.componentType!==5126||values.normalized||values.size!==(path==='rotation'?4:3)||values.count!==times.count*(interpolation==='CUBICSPLINE'?3:1))throw Error('GLB animation accessor inválido');tracks.push({node,path,times:times.data,values:path==='scale'?values.data:mirrorTrackX(values.data,values.size),interpolation});}
        // A single key at t=0 is a valid constant clip. Only advertise playable skeletal clips.
        if(!tracks.length&&!morphTracks.size){compatibility.omittedClips++;return null;}return {name:a.name??`Animation ${index}`,sourceIndex:index,duration:duration||1,tracks,morphTracks};}).filter(Boolean);
    for(const rig of rigs.values())rig.clips=animations.map(a=>createAnimationClip(rig.skeleton,{name:a.name,duration:a.duration,tracks:a.tracks.filter(t=>rig.map.has(t.node)).map(t=>({...t,joint:rig.map.get(t.node)}))}));
    // A morph-only mesh reuses the same GPU deformation path with an identity bone.
    const morphNodes=new Map();let identityRig=null;for(const i of order){const node=nodes[i],count=morphCount(j,node);if(!count)continue;const mesh=j.meshes[node.mesh],defaults=morphWeights(node.weights??mesh.weights??new Float32Array(count),count),names=Array.from({length:count},(_,k)=>String(mesh.extras?.targetNames?.[k]??`target${k}`));let key=node.skin;if(key===undefined){key=`morph:${i}`;if(!identityRig){const skeleton=createSkeleton([{}]);identityRig={skeleton,clips:animations.map(a=>createAnimationClip(skeleton,{name:a.name,duration:a.duration}))};}rigs.set(key,identityRig);}const rig=rigs.get(key);morphNodes.set(i,{key,defaults,names,tracks:new Map(animations.flatMap((a,k)=>a.morphTracks.has(i)?[[rig.clips[k],a.morphTracks.get(i)]]:[]))});}
    const targets=new Set((j.animations??[]).flatMap(a=>(a.channels??[]).filter(c=>c.target?.path!=='weights').map(c=>c.target?.node)));for(const i of order){if(nodes[i].mesh===undefined||nodes[i].skin!==undefined)continue;for(let p=i;p!==-1;p=parents.get(p))if(targets.has(p)){if(strict)throw Error('GLB malla rígida animada no soportada');compatibility.frozenRigidMeshes++;break;}}
    return {rigs,order,animations,compatibility,morphNodes};
}

// Import only CPU animation assets; no geometry, texture or device allocation.
export async function loadGLBAnimationClips(input,{skinIndex,strict=false,maxInputBytes=64*1048576,signal}={}){const asset=parseGLB(await readAssetBytes(input,{maxBytes:maxInputBytes,label:'GLB',signal})),j=asset.json,scene=j.scenes?.[j.scene??0];if(!scene)throw Error('GLB sin escena');const {rigs,compatibility}=prepareGLBSkins(asset,scene,{strict}),keys=[...rigs.keys()].filter(k=>typeof k==='number');const key=skinIndex??(keys.length===1?keys[0]:undefined);if(!keys.includes(key))throw Error('Animation source needs one skeletal GLB skin or explicit skinIndex');const rig=rigs.get(key),clips=rig.clips.filter(c=>c.trackCount>0);if(!clips.length)throw Error('GLB sin clips esqueléticos');return Object.freeze({skinIndex:key,skeleton:rig.skeleton,clips:Object.freeze(clips),compatibility:Object.freeze({...compatibility})});}
