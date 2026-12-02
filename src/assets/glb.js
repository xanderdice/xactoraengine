import {registerGLBSourceActant} from './glb-identity.js';
import {parseGLB,viewBytes,accessor,mirrorTrackX,nodeMatrix,prepareGLBSkins} from './glb-data.js';
export {parseGLB,viewBytes,accessor,nodeMatrix,prepareGLBSkins,loadGLBAnimationClips} from './glb-data.js';
import {readAssetBytes} from './asset-input.js';
import {readGLBLightmapPackage} from './glb-lightmap-package.js';
import {validateGLBLightmaps,applyGLBLightmaps,installGLBLightmapLayouts,prepareRegionalGLBLightmaps,matchesGLBLightmapPlacement} from './glb-lightmaps.js';
import {CooperativeWork} from '../core/cooperative-work.js';
import {skinLODBytes} from './skin-lod.js';
import {createGLBInstances,releaseGLBResources} from './glb-instances.js';
import {MorphState} from '../animation/morph.js';
import {packMorph,packMorphSteps} from '../renderer/morph.js';
import {packSkin} from '../renderer/skinning.js';
// Shared embedded texture source and pixel decoder for runtime import and offline bake.
export const materialMapColorSpace=slot=>['texture','emissiveMap','specularColorMap'].includes(slot)?'srgb':'linear';
export const glbTextureUVSupported=info=>(info.texCoord??0)===0&&!info.extensions?.KHR_texture_transform;
export function glbTextureSource(asset,info){
    if(!glbTextureUVSupported(info))throw Error('GLB requiere TEXCOORD_0 sin transform');
    const t=asset.json.textures?.[info.index],index=t?.extensions?.KHR_texture_basisu?.source??t?.source,im=asset.json.images?.[index];
    if(!im||im.uri)throw Error('GLB imagen externa o inválida');
    return {index,image:im,texture:t,bytes:viewBytes(asset,im.bufferView)};
}
// The runtime and authoring importer share the same glTF PBR interpretation.
export function glbMaterialRecipe(asset,index,{metadataOnly=false}={}){
    const m=asset.json.materials?.[index]??{},p=m.pbrMetallicRoughness??{};
    const spec=m.extensions?.KHR_materials_specular,sg=m.extensions?.KHR_materials_pbrSpecularGlossiness;
    if(spec&&sg||m.extensions?.KHR_materials_unlit&&(spec||sg))throw Error('Conflicting glTF material workflows');
    const orm=sg?undefined:p.metallicRoughnessTexture;
    const sameAO=m.occlusionTexture&&orm&&m.occlusionTexture.index===orm.index&&(!metadataOnly||glbTextureUVSupported(m.occlusionTexture)&&glbTextureUVSupported(orm));
    if(sameAO&&!metadataOnly)glbTextureSource(asset,m.occlusionTexture);
    const strength=m.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1,factor=m.emissiveFactor??[0,0,0];
    if(!Number.isFinite(strength)||strength<0||!Array.isArray(factor)||factor.length!==3||!factor.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Invalid GLB emissive factor/strength');
    const properties={emissiveColor:factor.map(x=>x*strength),alphaMode:m.alphaMode??'OPAQUE',alphaCutoff:m.alphaCutoff??.5,color:sg?(sg.diffuseFactor??[1,1,1,1]):p.baseColorFactor??[1,1,1,1],metallic:sg?0:p.metallicFactor??1,roughness:sg?1-(sg.glossinessFactor??1):p.roughnessFactor??1,unlit:!!m.extensions?.KHR_materials_unlit,normalScale:m.normalTexture?.scale??1,aoStrength:m.occlusionTexture?m.occlusionTexture.strength??1:0};
    const maps={emissiveMap:m.emissiveTexture,texture:sg?sg.diffuseTexture:p.baseColorTexture,normalMap:m.normalTexture,ormMap:orm,aoMap:sameAO?null:m.occlusionTexture};
    if(spec||sg){
        properties.workflow=sg?'specularGlossiness':'metallicRoughness';
        properties.specularFactor=sg?1:spec.specularFactor??1;
        properties.specularColor=(sg?sg.specularFactor:spec.specularColorFactor)??[1,1,1];
        maps.specularMap=spec?.specularTexture;
        maps.specularColorMap=sg?sg.specularGlossinessTexture:spec.specularColorTexture;
    }
    return {properties,maps};
}
// Preserve PNG source channels for both linear and sRGB maps; sampling performs sRGB conversion.
// Keep the Canvas fallback on browsers without native RGB frame access.
export async function decodeGLBImage(bytes,mimeType,{maxBytes=Infinity,work,direct=false}={}){
    if(direct&&mimeType==='image/png'&&typeof ImageDecoder!=='undefined'&&await ImageDecoder.isTypeSupported(mimeType)){
        const decoder=new ImageDecoder({data:bytes,type:mimeType,colorSpaceConversion:'none'});let frame;
        try{
            frame=(await decoder.decode({frameIndex:0})).image;
            const {width,height}=frame.visibleRect;
            if(width*height*4>maxBytes)throw Error('GLB decoded image budget exceeded');
            if(['RGBA','RGBX','BGRA','BGRX'].includes(frame.format)){
                work?.reserveDecoded(width*height*4);
                const data=new Uint8Array(width*height*4);
                await frame.copyTo(data,{layout:[{offset:0,stride:width*4}]});
                if(frame.format.startsWith('BG'))for(let i=0;i<data.length;i+=4){const r=data[i];data[i]=data[i+2];data[i+2]=r;}
                if(frame.format.endsWith('X'))for(let i=3;i<data.length;i+=4)data[i]=255;
                return {width,height,data,decoder:'image-decoder'};
            }
        }finally{frame?.close();decoder.close();}
    }
    const bitmap=await createImageBitmap(new Blob([bytes],{type:mimeType}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    try{const {width,height}=bitmap;if(width*height*4>maxBytes)throw Error('GLB decoded image budget exceeded');
        work?.reserveDecoded(width*height*4);
        const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(width,height):Object.assign(document.createElement('canvas'),{width,height}),ctx=canvas.getContext('2d',{willReadFrequently:true});
        const read=()=>{ctx.drawImage(bitmap,0,0);return ctx.getImageData(0,0,width,height).data;},data=work?work.run('textureReadPixels',read):read();
        return {width,height,data:new Uint8Array(data.buffer,data.byteOffset,data.byteLength),decoder:'canvas'};
    }finally{bitmap.close();}
}
export function primitiveGeometry(asset,p,{skinned=false,allowMorphFallback=false,lightmapUV2=false}={}){
    if((p.mode??4)!==4||(!allowMorphFallback&&p.targets?.length)||(!skinned&&(p.attributes?.JOINTS_0!==undefined||p.attributes?.WEIGHTS_0!==undefined)))throw Error('GLB: triángulos sin morph targets; skin requiere nodo con skin');
    const pos=accessor(asset,p.attributes?.POSITION),normal=p.attributes.NORMAL===undefined?null:accessor(asset,p.attributes.NORMAL),uv=p.attributes.TEXCOORD_0===undefined?null:accessor(asset,p.attributes.TEXCOORD_0);
    if(pos.size!==3||pos.componentType!==5126||(normal&&(normal.size!==3||normal.count!==pos.count))||(uv&&(uv.size!==2||uv.count!==pos.count)))throw Error('GLB atributos incompatibles');
    const indexAccessor=p.indices===undefined?null:accessor(asset,p.indices);if(indexAccessor&&(indexAccessor.size!==1||![5121,5123,5125].includes(indexAccessor.componentType)))throw Error('GLB tipo de índice inválido');if(!indexAccessor)asset.work?.reserveDecoded(pos.count*4);const ix=indexAccessor?.data??Uint32Array.from({length:pos.count},(_,i)=>i);
    if(!(ix instanceof Uint32Array)||ix.length%3||ix.some(i=>i>=pos.count))throw Error('GLB índices inválidos');
    asset.work?.reserveDecoded(pos.count*32);
    const vertices=new Float32Array(pos.count*8);let radius=0;
    for(let i=0;i<pos.count;i++){
        const j=i*3,k=i*8,t=i*2,x=-pos.data[j],y=pos.data[j+1],z=pos.data[j+2];
        if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw Error('GLB posición inválida');
        vertices[k]=x;vertices[k+1]=y;vertices[k+2]=z;
        radius=Math.max(radius,Math.hypot(x,y,z));
        if(normal){vertices[k+3]=-normal.data[j];vertices[k+4]=normal.data[j+1];vertices[k+5]=normal.data[j+2];}
        if(uv){vertices[k+6]=uv.data[t];vertices[k+7]=uv.data[t+1];}
    }
    for(let i=0;i<ix.length;i+=3){const b=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=b;}
    if(!normal){for(let i=0;i<ix.length;i+=3){const a=ix[i]*8,b=ix[i+1]*8,c=ix[i+2]*8,x=vertices[b]-vertices[a],y=vertices[b+1]-vertices[a+1],z=vertices[b+2]-vertices[a+2],u=vertices[c]-vertices[a],v=vertices[c+1]-vertices[a+1],w=vertices[c+2]-vertices[a+2];const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;for(let j=i;j<i+3;j++){const k=ix[j]*8;vertices[k+3]+=nx;vertices[k+4]+=ny;vertices[k+5]+=nz;}}for(let i=0;i<vertices.length;i+=8){const n=Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5]);if(n){for(let k=3;k<6;k++)vertices[i+k]/=n;}else vertices[i+4]=1;}}
    let uv2;
    if(lightmapUV2&&!skinned&&!p.targets?.length&&p.attributes.TEXCOORD_1!==undefined){
        const a=accessor(asset,p.attributes.TEXCOORD_1);
        if(a.size!==2||a.count!==pos.count||!(a.componentType===5126&&!a.normalized||[5121,5123].includes(a.componentType)&&a.normalized)||!a.data.every(Number.isFinite))throw Error('GLB TEXCOORD_1 inválido');
        uv2=a.data;
    }
    if(pos.count<=65536)asset.work?.reserveDecoded(ix.length*2);
    return {vertices,indices:pos.count<=65536?new Uint16Array(ix):ix,radius,...(uv2?{uv2}:{})};
}
function morphTarget(asset,t,n){const decode=key=>{if(t[key]===undefined)return null;const a=accessor(asset,t[key]);if(a.size!==3||a.count!==n||a.componentType!==5126||a.normalized||!a.data.every(Number.isFinite))throw Error('GLB morph accessor inválido');return mirrorTrackX(a.data,3);};return {position:decode('POSITION'),normal:decode('NORMAL')};}
export function morphPrimitive(asset,p,geometry,options){const n=geometry.vertices.length/8;return packMorph(n,p.targets.map(t=>morphTarget(asset,t,n)),options);}
export async function morphPrimitiveAsync(asset,p,geometry,options,work){const n=geometry.vertices.length/8,targets=[];for(const t of p.targets){targets.push(work.run('morphDecode',()=>morphTarget(asset,t,n)));const pending=work.checkpoint();if(pending)await pending;}return work.iterate('morphPack',packMorphSteps(n,targets,options));}
export function skinPrimitive(asset,p,geometry,rig){const a=p.attributes??{};if(a.JOINTS_1!==undefined||a.WEIGHTS_1!==undefined)throw Error('GLB skin admite cuatro influencias');const joints=accessor(asset,a.JOINTS_0),weights=accessor(asset,a.WEIGHTS_0),count=geometry.vertices.length/8;if(joints.size!==4||weights.size!==4||joints.count!==count||weights.count!==count||![5121,5123].includes(joints.componentType)||joints.normalized||!(weights.componentType===5126&&!weights.normalized||[5121,5123].includes(weights.componentType)&&weights.normalized))throw Error('GLB skin attributes inválidos');const remapped=Uint8Array.from(joints.data,i=>{if(!Number.isInteger(i)||i<0||i>=rig.remap.length)throw Error('GLB joint index inválido');return rig.remap[i];});packSkin(geometry,remapped,weights.data,rig.skeleton);return {joints:remapped,weights:weights.data};}
export async function loadGLB(engine,input,options={}){
    const work=new CooperativeWork(engine);let model,success=false;const signal=options.signal,abort=()=>work.abort(signal.reason);
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});engine._activeGLBImports?.add(work);
    try{model=await importGLB(engine,input,options,work);success=true;return model;}
    finally{work.releaseInput();work.releaseDecoded();signal?.removeEventListener('abort',abort);engine._activeGLBImports?.delete(work);const report={...work.report(),success};engine.lastGLBImport=report;if(model)model.importPerformance=report;}
}
async function importGLB(engine,input,{autoLOD=true,autoImpostor=true,lodOptions={},name='GLB model',strict=false,sharePose=true,animatedLOD,skinLODOptions={},streaming='auto',streamingOptions={},lightmapUV2=false,bakedLightmaps=null,specularAA=undefined,weatherExposure=0,materialOverrides=null,prepareImport=null,maxInputBytes=engine.renderer.resourcePolicy?.streamingSourceBudget()??64*1048576}={},work){
    const inputBytes=await readAssetBytes(input,{maxBytes:maxInputBytes,label:'GLB',signal:work.signal,work});work.input={bytes:inputBytes.byteLength,limit:maxInputBytes};
    const asset=work.run('parseGLB',()=>parseGLB(inputBytes)),j=asset.json,r=engine.renderer,meshCache=new Map(),materials=new Map(),images=new Map(),textureOwner={},bakeOwner=bakedLightmaps?{}:null,warnings=[],impostorActants=[],streamed=new Map();
    // Trusted authoring callers resolve borrowed materials from the admitted JSON.
    // Keep the source reservation and cancellation alive across this preparation.
    if(prepareImport!==null){
        if(typeof prepareImport!=='function'||materialOverrides!==null||bakedLightmaps||autoImpostor)throw Error('Invalid GLB import preparation');
        await work.checkpoint();
        const prepared=await prepareImport(j,work.signal);work.check();
        if(!prepared||typeof prepared.autoLOD!=='boolean'||!(prepared.materialOverrides===null||prepared.materialOverrides instanceof Map))throw Error('Invalid GLB import preparation result');
        ({materialOverrides,autoLOD}=prepared);
    }
    if(materialOverrides&&(!(materialOverrides instanceof Map)||bakedLightmaps||autoImpostor))throw Error('Material overrides require an unbaked import without automatic impostors');
    if(animatedLOD===undefined)animatedLOD=autoLOD;
    const borrowed=materialOverrides?new Set(materialOverrides.values()):null;
    const ownedMaterials=()=>borrowed?[...materials.values()].filter(m=>!borrowed.has(m)):materials.values();
    asset.work=work;
    await work.checkpoint();
    const scene=j.scenes?.[j.scene??0];if(!scene)throw Error('GLB sin escena');const {rigs,order,animations,compatibility,morphNodes}=work.run('rigAndClips',()=>prepareGLBSkins(asset,scene,{strict})),geometries=new Map(),skinData=new Map(),skinAssets=new Map(),skinMeshes=new Set(),actors=new Map(),morphData=new Map(),morphStates=new Map();
    await work.checkpoint();
    let bake=null,regional=null;const regionalRequested=streaming!==false&&streamingOptions.lightmaps===true&&!!engine.staticStreaming?.procedural;const bakeActants=bakedLightmaps?new Map():null;
    if(bakedLightmaps)try{bake=await validateGLBLightmaps(inputBytes,asset,order,await readGLBLightmapPackage(bakedLightmaps,work),r,regionalRequested);work.check();}catch(error){work.check();warnings.push('GLB lightmap fallback: '+error.message);}
    // Validate every used primitive before allocating GPU resources.
    for(const i of order){const node=j.nodes[i];if(node.mesh===undefined)continue;const primitives=j.meshes?.[node.mesh]?.primitives;if(!primitives)throw Error('GLB mesh inválida');for(let k=0;k<primitives.length;k++){const p=primitives[k],key=`${node.mesh}:${k}`,skinned=node.skin!==undefined;if(!geometries.has(key)){if(p.attributes.TANGENT!==undefined)compatibility.authoredTangentPrimitives++;if(p.targets?.length){compatibility.morphPrimitives++;compatibility.morphTargets+=p.targets.length;compatibility.morphTangentTargets+=p.targets.filter(t=>t.TANGENT!==undefined).length;}geometries.set(key,work.run('geometry',()=>primitiveGeometry(asset,p,{skinned,allowMorphFallback:true,lightmapUV2:lightmapUV2||bake?.meshKeys.has(key)})));}if(p.targets?.length&&!morphData.has(key))morphData.set(key,await morphPrimitiveAsync(asset,p,geometries.get(key),{maxBytes:Math.min(r.device?.limits.maxStorageBufferBindingSize??134217728,r.device?.limits.maxBufferSize??134217728)},work));if(skinned){const sk=`${node.skin}:${key}`;if(!skinData.has(sk))skinData.set(sk,work.run('skin',()=>skinPrimitive(asset,p,geometries.get(key),rigs.get(node.skin))));}else if(p.attributes.JOINTS_0!==undefined||p.attributes.WEIGHTS_0!==undefined)throw Error('GLB skin attributes sin skin');await work.checkpoint();}}
    if(bake?.layouts.size)try{work.run('lightmapLayouts',()=>installGLBLightmapLayouts(bake,geometries,r));}catch(error){work.check();bake=null;warnings.push('GLB lightmap fallback: '+error.message);}
    if(compatibility.authoredTangentPrimitives)warnings.push(`Tangentes GLB explícitas omitidas: ${compatibility.authoredTangentPrimitives}; el motor deriva tangentes de posición/UV`);
    if(compatibility.morphTangentTargets)warnings.push(`Morph tangents omitidos: ${compatibility.morphTangentTargets}; el motor deriva tangentes de posición/UV`);
    if(compatibility.ignoredMorphChannels)warnings.push(`Canales de morph omitidos: ${compatibility.ignoredMorphChannels}`);
    if(compatibility.ignoredNodeChannels)warnings.push(`Canales TRS fuera del esqueleto omitidos: ${compatibility.ignoredNodeChannels}`);
    if(compatibility.frozenRigidMeshes)warnings.push(`Mallas rígidas animadas conservadas en pose base: ${compatibility.frozenRigidMeshes}`);
    if(compatibility.omittedClips)warnings.push(`Clips sin canales esqueléticos compatibles omitidos: ${compatibility.omittedClips}`);
    if(rigs.size&&!r.skinning)throw Error('GLB skin requiere GPU Skinning');
    async function texture(info,colorSpace,normal=false){if(!info)return undefined;const {texture:t,index,image:im,bytes}=glbTextureSource(asset,info),key=`${index}:${colorSpace}:${normal}`;if(images.has(key))return images.get(key);let handle;
        if(im.mimeType==='image/ktx2'){await work.checkpoint();handle=await r.loadKTX2(bytes,{colorSpace,owner:textureOwner});work.check();}else{const {width,height,data:rgba}=await decodeGLBImage(bytes,im.mimeType,{work,direct:true});await work.checkpoint();handle=r.textureManager?.rgbaAsync?await r.textureManager.rgbaAsync(width,height,rgba,{colorSpace,normal,owner:textureOwner},work):work.run('textureUpload',()=>r.createTexture(width,height,rgba,{colorSpace,normal,owner:textureOwner}));}
        if(t.sampler!==undefined)warnings.push('Sampler GLB usa filtrado y wrap global del motor');images.set(key,handle);return handle;}
    async function material(index){if(materials.has(index))return materials.get(index);if(materialOverrides?.has(index)){const mat=materialOverrides.get(index);if(!r.materials.has(mat))throw Error('Invalid borrowed GLB material');materials.set(index,mat);return mat;}const {properties,maps}=glbMaterialRecipe(asset,index);
        const config={textureStreaming:true,specularAA,weatherExposure,...properties};
        for(const [slot,info] of Object.entries(maps))config[slot]=info===null?null:await texture(info,materialMapColorSpace(slot),slot==='normalMap');
        await work.checkpoint();const mat=work.run('material',()=>r.createMaterial(config));materials.set(index,mat);return mat;}
    // Auto-classify only fully static imports. Skins, morphs, animated hierarchies,
    // and blended primitives retain their established render path.
    const manager=engine.staticStreaming,eligible=manager&&streaming!==false&&!(j.animations?.length)&&!rigs.size;
    const root=engine.createActant(name),visited=new Set();registerGLBSourceActant(root,root,'root');root.setEnabled(false);
    // The caller may limit an import further; it cannot bypass the shared admission budget.
    let explicitRemaining=skinLODOptions.maxBytes??Infinity;
    async function buildSkinLOD(a,geometry,d,morph){
        const diagnostic=a.lodDiagnostic={baseTriangles:a.indexCount/3,requestedRatios:skinLODOptions.ratios??[.5,.2,.05],candidateTriangles:[],generatedTriangles:[],residentBytes:0,reason:null};
        if(!animatedLOD||!sharePose||!r.lodJobs){diagnostic.reason='disabled';return;}
        if(explicitRemaining<=0){diagnostic.reason='budget';return;}
        if(geometry.indices.length/3<(skinLODOptions.minTriangles??128)){diagnostic.reason='smallMesh';return;}
        const policy=r.resourcePolicy, estimate=(a.vertex.size+a.index.size+a.influence.size+(a.morphBuffer?.size??0))*Math.min(3,skinLODOptions.ratios?.length??3);
        let reservation;
        try{reservation=policy?.reserveLOD(estimate,explicitRemaining);if(policy&&!reservation){diagnostic.reason='budget';return;}
            const levels=await r.lodJobs.generateSkin(geometry,d.joints,d.weights,morph??null,{...skinLODOptions,maxBytes:reservation?.remaining??Math.min(estimate,explicitRemaining)});
            Object.assign(diagnostic,levels.diagnostics??{candidateTriangles:levels.map(l=>l.geometry.indices.length/3),reason:'unknown'});diagnostic.generatedTriangles=[];
            for(const l of levels){if(r.disposed){diagnostic.reason='disposed';break;}const bytes=skinLODBytes(l)+(4-l.geometry.indices.byteLength%4)%4;if(bytes>explicitRemaining||reservation&&!reservation.canFit(bytes)){diagnostic.reason='budget';break;}await work.checkpoint();const child=work.run('skinLODUpload',()=>r.skinning.createAsset(l.geometry,l.joints,l.weights,a.skeleton,l.morph));child.lodErrorRatio=l.geometry.lodErrorRatio;try{reservation?.commit([child.vertex,child.index,child.influence,child.morphBuffer]);r.skinning.addLOD(a,child);}catch(error){r.skinning.releaseAsset(child);throw error;}explicitRemaining-=bytes;diagnostic.generatedTriangles.push(child.indexCount/3);diagnostic.residentBytes+=child.vertex.size+child.index.size+child.influence.size+(child.morphBuffer?.size??0);}}
        catch(error){diagnostic.reason='error';warnings.push(`Skin LOD conserva niveles válidos: ${error.message}`);}finally{reservation?.close();}}

    async function visit(index,parent){await work.checkpoint();if(visited.has(index)||!j.nodes?.[index])throw Error('GLB nodo inválido/cíclico');visited.add(index);const node=j.nodes[index],e=work.run('actant',()=>{const e=engine.createActant(node.name??`Node ${index}`);parent.addChild(e);registerGLBSourceActant(root,e,`node:${index}`);e.transform.setLocalMatrix(nodeMatrix(node));return e;});if(node.mesh!==undefined){const primitives=j.meshes[node.mesh].primitives;let owner=e;const morphInfo=morphNodes.get(index),rigKey=node.skin??morphInfo?.key;let morphState=null;if(rigKey!==undefined){let actor=actors.get(rigKey);if(!actor){const rig=rigs.get(rigKey);actor=engine.createActant(`Skin ${rigKey}`);(node.skin!==undefined?root:e).addChild(actor);registerGLBSourceActant(root,actor,typeof rigKey==='number'?`skin:${rigKey}`:rigKey);actor.addComponent('animator',{skeleton:rig.skeleton,clip:rig.clips[0]??null,loop:true,_renderOnly:true});actors.set(rigKey,actor);}owner=actor;if(morphInfo){morphState=new MorphState(morphInfo.defaults,morphInfo.names,morphInfo.tracks);morphStates.set(index,morphState);}}
        for(let i=0;i<primitives.length;i++){const key=`${node.mesh}:${i}`,geometry=geometries.get(key),mat=await material(primitives[i].material);let mesh;
        if(regional?.assets.has(key)){
            const child=engine.createActant(`Primitive ${i}`);owner.addChild(child);registerGLBSourceActant(root,child,`primitive:${index}:${i}`);const claim=regional.claims.get(index+':'+i);
            child._streamAsset={asset:regional.assets.get(key),config:{material:mat,...(claim?{lightmap:claim}:{})}};
            if(claim)bakeActants.set(index+':'+i,child);continue;
        }
        if(eligible&&!geometry?.uv2&&(j.materials?.[primitives[i].material]?.alphaMode??'OPAQUE')==='OPAQUE'&&(!materialOverrides?.has(primitives[i].material)||mat.alphaMode==='opaque')){
            if(!streamed.has(key)){
                let result;try{result=await manager.prepare(geometry,streamingOptions,work.signal);}catch(error){work.check();if(manager.closed)throw error;warnings.push('Static partition fallback: '+String(error.message??error));result={geometry:primitiveGeometry(asset,primitives[i],{allowMorphFallback:true})};}
                streamed.set(key,result.asset??null);if(result.asset)geometries.delete(key);else geometries.set(key,result.geometry);
            }
            const pageAsset=streamed.get(key);if(pageAsset){const child=engine.createActant(`Primitive ${i}`);owner.addChild(child);registerGLBSourceActant(root,child,`primitive:${index}:${i}`);child._streamAsset={asset:pageAsset,config:{material:mat}};continue;}
        }
        const residentGeometry=geometries.get(key);if(rigKey!==undefined){const sk=`${node.skin??'morph'}:${key}`;let a=skinAssets.get(sk);if(!a){let d=skinData.get(sk);if(!d){const n=geometry.vertices.length/8;d={joints:new Uint8Array(n*4),weights:new Float32Array(n*4)};for(let k=0;k<n;k++)d.weights[k*4]=1;}await work.checkpoint();a=work.run('skinUpload',()=>r.skinning.createAsset(geometry,d.joints,d.weights,rigs.get(rigKey).skeleton,morphData.get(key)));skinAssets.set(sk,a);await buildSkinLOD(a,geometry,d,morphData.get(key));}mesh=r.skinning.createMesh(a,owner,morphState,{sharePose});skinMeshes.add(mesh);}else{mesh=meshCache.get(key);if(!mesh){await work.checkpoint();mesh=work.run('meshUpload',()=>r.createMesh(residentGeometry,{autoLOD,lodOptions}));meshCache.set(key,mesh);}}work.run('actant',()=>{const child=engine.createActant(`Primitive ${i}`);owner.addChild(child);registerGLBSourceActant(root,child,`primitive:${index}:${i}`);child.addComponent('render',{mesh,material:mat,impostor:rigKey===undefined&&autoImpostor});if(autoImpostor&&rigKey===undefined)impostorActants.push(child);if(bake?.keys.has(index+':'+i))bakeActants.set(index+':'+i,child);});await work.checkpoint();}}
        for(const c of node.children??[])await visit(c,e);}
    let destroyed=false;function destroy(){if(destroyed)return;destroyed=true;root.destroy();for(const a of streamed.values())manager?.discard(a);for(const m of skinMeshes)r.skinning.releaseMesh(m);releaseGLBResources(r,skinAssets.values(),ownedMaterials(),meshCache.values(),textureOwner,bakeOwner);}
    try{
        if(bake&&regionalRequested)try{regional=await prepareRegionalGLBLightmaps(manager,bake,geometries,j,work);for(const [key,a] of regional.assets)streamed.set(key,a);}catch(error){work.check();warnings.push('GLB lightmap regional fallback: '+error.message);}
        for(const i of scene.nodes??[])await visit(i,root);await work.checkpoint();
        if(regional&&[...regional.claims].some(([key,c])=>!matchesGLBLightmapPlacement(bakeActants.get(key),c.matrix))){for(const e of bakeActants.values())delete e._streamAsset.config.lightmap;warnings.push('GLB lightmap fallback: receiver placement mismatch');}
        if(bake&&!regional)try{
            const constantLOD=autoLOD&&(lodOptions.allowUV2===undefined||lodOptions.allowUV2==='constant');
            const allowed=await applyGLBLightmaps(r,bake,bakeActants,materials,bakeOwner,work,constantLOD);
            // Admit optional LOD only after the required atlas has been allocated.
            if(allowed.size)for(const [key,mesh] of meshCache){const variants=allowed.get(mesh);if(!variants)continue;mesh.lodReady=r.generateLOD(mesh,geometries.get(key),lodOptions).then(levels=>{if(levels.length&&mesh.lod)mesh.lod.constantLightmaps=variants;return levels;}).catch(error=>{mesh.lodError=String(error.message||error);return [];});}
        }catch(error){work.check();warnings.push('GLB lightmap fallback: '+error.message);}
        root.setEnabled(true);if(r.impostors)for(const child of impostorActants){const {mesh,material}=child.getComponent('render');if(!material.lightmap&&mesh.indexCount/3>=r.impostors.minTriangles)r.impostors.request(mesh,material);}
        const morphDescriptors=new Map([...morphStates].map(([node])=>[node,{name:j.nodes[node].name??`Node ${node}`,key:morphNodes.get(node).key}]));
        return work.run('finalize',()=>createGLBInstances(engine,{root,actors,morphStates,skinMeshes},{rigs,animations,morphNodes:morphDescriptors,compatibility,warnings,materials,ownedMaterials:materialOverrides?[...ownedMaterials()]:null,meshCache,skinAssets,sharePose,textureOwner,bakeOwner}));
    }catch(e){destroy();throw e;}
}
