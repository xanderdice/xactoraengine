import {choice,freezeSchema} from '../core/settings-schema.js';
import {windStrength} from './wind.js';
import {renderMobility,lightBakeMode,inspectBakeLights,validateBakeDependencies} from './mobility.js';
// Float32 offsets shared by CPU material consumers; mirror Material in WGSL.
export const SPECULAR_COLOR=20,SPECULAR_FACTOR=23,SPECULAR_MODE=24,SPECULAR_MAP=25,SPECULAR_COLOR_MAP=26,LIGHTMAP_RECT=28;
export const MATERIAL_BYTES=LIGHTMAP_RECT*4,LIGHTMAP_MATERIAL_BYTES=MATERIAL_BYTES+16;
export function specularPolicy({workflow='metallicRoughness',metallic=0,specularFactor=1,specularColor=[1,1,1],ormMap=null,specularMap=null,specularColorMap=null,unlit=false,lightingModel='pbr',water=false}={}){
    const sg=workflow==='specularGlossiness';
    if(!['metallicRoughness','specularGlossiness'].includes(workflow)||!Number.isFinite(specularFactor)||specularFactor<0||specularFactor>1||specularColor?.length!==3||!Array.from(specularColor).every(v=>Number.isFinite(v)&&v>=0&&v<=(sg?1:65504)))throw Error('Invalid specular material');
    if(sg&&(metallic!==0||ormMap||specularMap||specularFactor!==1))throw Error('Invalid specular-glossiness workflow');
    const mode=sg?2:Number(!!specularMap||!!specularColorMap||specularFactor!==1||Array.from(specularColor).some(v=>v!==1));
    if(mode&&(unlit||lightingModel==='lambert'||water))throw Error('Specular workflow requires lit PBR');
    return mode;
}
export function lightmapRect(texture,rect){
    const a=Array.from(rect??[1,1,0,0]);
    if(a.length!==4||!a.every(Number.isFinite)||a[0]<=0||a[1]<=0||a[2]<0||a[3]<0||a[0]+a[2]>1+1e-9||a[1]+a[3]>1+1e-9||Math.round(a[0]*texture.width)<1||Math.round(a[1]*texture.height)<1||a.some((v,i)=>Math.abs(v*(i%2?texture.height:texture.width)-Math.round(v*(i%2?texture.height:texture.width)))>1e-5))throw Error('Lightmap rect must align to texels and fit atlas');
    return a;
}
export function bakedReceiver(c,mesh,mode,wind){return mode!=='off'&&!!(c.material.lightmap&&mesh.uv2&&!mesh.skinAsset&&!wind&&renderMobility(c)==='static');}
export function writeLightmapChart(c,m,out,offset){
    const chart=c.lightmapChart;let valid=!!(chart&&c.material.bakeLightingValid!==false&&chart.material===c.material&&chart.mesh===c.mesh&&chart.matrix?.length===16&&chart.rect?.length===4);
    if(valid){const origin=c.actant.world.origin,previous=chart.origin??origin;
        for(let i=0;i<16;i++){const shift=i===12||i===14?origin[i-12]-previous[i-12]:0;if(m[i]+shift!==chart.matrix[i]){valid=false;break;}}
    }
    if(valid)out.set(chart.rect,offset);else out.fill(0,offset,offset+4);
    return valid;
}
const compatibleBakeReceiver=(c,staticReceiver)=>staticReceiver&&!!c.mesh.uv2&&!c.mesh.skinAsset&&!c.material.customPipeline&&c.material.alphaMode==='opaque';
function readyBakeReceiver(r,c,rect){
    const m=c.material;
    return r.bakingLights!=='off'&&!!m.lightmap&&r.textureManager.handles.has(m.lightmap)&&(!m.instanceAtlas||writeLightmapChart(c,c.actant.transform.update(),rect,0));
}
function matchesBakeClaim(c,claim,rect){
    const m=c.material;
    if(claim.atlas!==m.lightmap||m.data[14]!==1||Math.abs(m.data[15])!==1&&m.data[15]!==-2||claim.rect?.length!==4)return false;
    const current=m.instanceAtlas?rect:m.data.subarray(LIGHTMAP_RECT,LIGHTMAP_RECT+4);
    return current.every((v,i)=>v===Math.fround(claim.rect[i]));
}
// Preparation/audit only. Explicit per-light diffuse coverage declarations from
// the asset producer, not inferred from the existence of an indirect lightmap.
// All active lit receivers are considered, even off-camera/outside local range:
// conservative until an exact spatial coverage contract exists. No render edits.
export function inspectBakeCoverage(r,{snapshot=null,directDiffuse=[]}={}){
    if(!Array.isArray(directDiffuse)||directDiffuse.length&&!snapshot)throw Error('Direct diffuse declarations require a bake dependency snapshot');
    const dependencies=snapshot?validateBakeDependencies(r,snapshot):null;
    const roles=inspectBakeLights(r.world,r.bakingLights),lights=new Map(),receivers=new Map();
    for(const l of roles.lights)if(l.candidate)lights.set(l.id,{id:l.id,name:l.name,mode:l.mode,declared:0});
    let movable=0,eligible=0,atlasReady=0;
    const rect=new Float32Array(4);
    for(const c of r.world.query('render')){
        const m=c.material,mesh=c.mesh;
        if(!r.meshes.has(mesh)||!r.materials.has(m)||m.data?.[7]===1&&!m.customPipeline)continue;
        const staticReceiver=renderMobility(c)==='static'&&!windStrength(c);
        const compatible=compatibleBakeReceiver(c,staticReceiver);
        const ready=compatible&&readyBakeReceiver(r,c,rect);
        if(!staticReceiver)movable++;
        if(compatible)eligible++;
        if(ready)atlasReady++;
        receivers.set(c.actant.id,{component:c,ready});
    }
    let rejected=0;const seen=new Map();
    for(const claim of directDiffuse){
        const c=claim?.receiver,l=claim?.light,m=c?.material,entry=receivers.get(c?.actant?.id),light=lights.get(l?.actant?.id);
        // Full-strength coverage only: mixing/scaling a direct term cannot
        // replace its realtime counterpart without a matching energy model.
        if(!dependencies?.valid||!entry?.ready||entry.component!==c||!light||l.actant.world!==r.world||l.actant.getComponent('light')!==l){rejected++;continue;}
        if(m.instanceAtlas)writeLightmapChart(c,c.actant.transform.update(),rect,0);
        if(!matchesBakeClaim(c,claim,rect)){rejected++;continue;}
        let covered=seen.get(light.id);if(!covered)seen.set(light.id,covered=new Set());
        if(covered.has(c.actant.id)){rejected++;continue;}
        covered.add(c.actant.id);light.declared++;
    }
    const total=receivers.size;
    return {mode:r.bakingLights,dependencies,receivers:total,movable,eligible,atlasReady,rejected,
        lights:Array.from(lights.values(),l=>({...l,uncovered:total-l.declared,allDiffuseDeclared:total>0&&l.declared===total,realtimeRequired:true})),
        // A diffuse atlas cannot prove specular or moving-caster coverage.
        realtimeSuppression:false};
}
// Explicit total-irradiance bake for a single directional light and Lambert
// receivers. Never infer coverage from indirect-only atlases. This optional
// path revalidates dependencies, charts and moving casters before suppression.
export function directBakeState(r,config){
    const fail=reason=>({active:false,reason,covered:0,omitSun:false,omitShadow:false});
    if(!config||r.bakingLights==='off')return fail('off');
    const {snapshot,light,receivers}=config,mask=config.mode==='shadowMask';
    if(r.environment.weather?.enabled||r.environment.probes?.length)return fail('unsupported lighting state');
    let sun=null;
    for(const l of r.world.query('light')){
        if(l.type==='directional'){if(sun||l!==light)return fail('unsupported lighting state');sun=l;}
        else if(mask&&l.castShadows===true)return fail('other shadow light');
    }
    if(!sun)return fail('unsupported lighting state');
    if(light.castShadows===true&&!r.shadows.enabled)return fail('shadows disabled');
    if(mask&&(light.castShadows!==true||(light.shadowStrength??r.shadows.strength??1)!==1||(r.shadows.maxViews??1)<1))return fail('unsupported mask shadow policy');
    if(lightBakeMode(light)==='dynamic'||!((light.intensity??1)>0)||!receivers.length||!validateBakeDependencies(r,snapshot).valid)return fail('stale or incomplete coverage');
    // Runtime needs only this light's claims, not the full public audit report.
    // Still validate mutable component fields and the exact snapshot every frame.
    const claims=new Map(receivers.map(c=>[c.receiver,c]));
    if(claims.size!==receivers.length)return fail('stale or incomplete coverage');
    const rect=new Float32Array(4);let covered=0,uncoveredShadow=false,uncovered=0,movingCasters=0;
    const staticCasters=mask?new Set():null,casterGroups=mask?new Map():null;
    for(const c of r.world.query('render')){
        const m=c.material;if(!r.meshes.has(c.mesh)||!r.materials.has(m))continue;
        const claim=claims.get(c);
        if(mask&&c.castShadows!==false&&m.alphaMode!=='blend'){
            const stationary=renderMobility(c,true)==='static'&&!windStrength(c);
            if(stationary&&(m.alphaMode!=='opaque'||m.customPipeline))return fail('unsupported static caster');
            if(!stationary&&renderMobility(c)==='static'&&!windStrength(c))return fail('static override on moving caster');
            const key=materialBatch(c).key,previous=casterGroups.get(key);
            if(previous!==undefined&&previous!==stationary)return fail('mixed caster batch');
            casterGroups.set(key,stationary);
            if(stationary)staticCasters.add(c);else movingCasters++;
        }
        if(claim){
            if(!compatibleBakeReceiver(c,renderMobility(c)==='static'&&!windStrength(c))||!readyBakeReceiver(r,c,rect)||!matchesBakeClaim(c,claim,rect))return fail('stale or incomplete coverage');
            if((mask?(!m.shadowMask||m.data[15]!==-2||m.lightmap.format!=='rgba16float'||renderMobility(c,true)!=='static'):(!m.directBake||m.data[7]!==-1||m.data[8]||m.data[9]||m.data[4]!==0||m.data[15]!==-1))||m.data[14]!==1||!m.instanceAtlas||c.lod!==false||c.receiveShadows===false&&light.castShadows===true)return fail('incompatible receiver');
            covered++;
        }else{
            // Moving or deforming casters require complete realtime lighting.
            if(!mask&&light.castShadows===true&&c.castShadows!==false&&m.alphaMode!=='blend'&&(renderMobility(c)!=='static'||windStrength(c)))return fail('moving caster');
            if(m.directBake||m.shadowMask)return fail('unregistered direct receiver');
            if(m.data[7]===1&&!m.customPipeline)continue;
            uncovered++;uncoveredShadow||=c.receiveShadows!==false;
        }
    }
    if(mask&&uncoveredShadow)return fail('uncovered shadow receiver');
    if(covered!==claims.size)return fail('stale or incomplete coverage');
    return mask?{active:true,reason:null,covered,omitSun:false,omitShadow:movingCasters===0,mask:true,staticCasters,movingCasters}: {active:true,reason:null,covered,omitSun:uncovered===0,omitShadow:!uncoveredShadow};
}
// glTF-compatible alpha policy. Blend may share storage with ordered draws.
export function alphaPolicy(mode='opaque',cutoff=.5){
    if(typeof mode!=='string')throw Error('alphaMode inválido');
    mode=mode.toLowerCase();
    if(!['opaque','mask','blend'].includes(mode)||!Number.isFinite(cutoff)||cutoff<0||cutoff>1)throw Error('Material: alphaMode opaque/mask/blend y alphaCutoff entre 0 y 1');
    return {mode,cutoff,code:['opaque','mask','blend'].indexOf(mode)};
}
export function materialBatch(c,mesh=c.mesh,groupBlend=false){
    const mode=c.material.alphaMode??'opaque';
    const castShadows=mode!=='blend'&&c.castShadows!==false;const wind=windStrength(c)>0;
    return {castShadows,wind,key:`${mesh.id}:${c.material.id}:${Number(castShadows)}${mode==='blend'?(groupBlend?':ordered':':'+c.actant.id):''}${wind?':wind':''}`};
}
// Packed flags.y: negative wind, 0 ordinary, 1 explicit, 2 automatic box, 3 automatic GLB.
// A GLB contributes its actual triangles, never its enclosing box.
export function occluderFlag(c,bend){
    if(c.occluder===false||c.mesh?.skinAsset||(c.material?.alphaMode??'opaque')!=='opaque'||(bend??windStrength(c)))return 0;
    if(c.occluder===true)return 1;
    if(c.occluder!==undefined||c.material?.customPipeline||c.material?.water)return 0;
    if(c.mesh?.solidBox)return !c.mesh.lod||c.lod===false?2:0;
    return c.mesh?.rigidGLB&&c.mobility!=='dynamic'?3:0;
}
export const canOcclude=(c,bend)=>occluderFlag(c,bend)>0;
export const depthSourceEnabled=(r,c)=>c.occluder===true||r.occlusion?.settings?.automaticOccluders!==false;
export function sortTransparent(batches,view){
    const depth=b=>{const m=b.data;return -(view[2]*m[20]+view[6]*m[21]+view[10]*m[22]+view[14]);};
    return batches.sort((a,b)=>depth(b)-depth(a)||a.items[0].actant.id-b.items[0].actant.id);
}
// Explicit layouts shared across opaque and blend; no duplicate bind groups or shader code.
export function pbrLayout(device,stage=GPUShaderStage,basePipeline=null,instanceAtlas=false){
    const V=stage.VERTEX,F=stage.FRAGMENT;
    const uniform=(binding,visibility)=>({binding,visibility,buffer:{type:'uniform'}});
    const storage=(binding,visibility)=>({binding,visibility,buffer:{type:'read-only-storage'}});
    const texture=(binding,viewDimension='2d',sampleType='float')=>({binding,visibility:F,texture:{sampleType,viewDimension}});
    const sampler=(binding,type='filtering')=>({binding,visibility:F,sampler:{type}});
    const material=[uniform(0,V|F),texture(1),sampler(2),texture(3),texture(4),texture(5),texture(6),texture(7),texture(8)];
    const scene=[uniform(0,V|F),storage(1,V|F),storage(2,V),storage(3,F),uniform(4,F)];
    if(instanceAtlas)return device.createPipelineLayout({bindGroupLayouts:[device.createBindGroupLayout({entries:[...scene,storage(5,V)]}),basePipeline.getBindGroupLayout(1),basePipeline.getBindGroupLayout(2),basePipeline.getBindGroupLayout(3)]});
    if(basePipeline)return device.createPipelineLayout({bindGroupLayouts:[basePipeline.getBindGroupLayout(0),device.createBindGroupLayout({entries:[...material,texture(9),sampler(10)]}),basePipeline.getBindGroupLayout(2),basePipeline.getBindGroupLayout(3)]});
    return device.createPipelineLayout({bindGroupLayouts:[
        scene,
        material,
        [uniform(0,F),texture(1,'2d-array','depth'),sampler(2,'comparison')],
        [uniform(0,F),storage(1,F),uniform(2,F),texture(3,'cube-array'),sampler(4)]
    ].map(entries=>device.createBindGroupLayout({entries}))});
}

// Narrow hook: custom linear base color, not position, opacity or resources.
export function customSurfaceShader(source,hook){
    if(typeof hook!=='string'||!hook.trim()||hook.length>65536||!/^\s*fn\s+customSurface\s*\(/.test(hook))throw Error('WGSL: se requiere fn customSurface(base:vec3f,worldPosition:vec3f,uv:vec2f,normal:vec3f)->vec3f');
    const original='fn customSurface(base:vec3f,worldPosition:vec3f,uv:vec2f,normal:vec3f)->vec3f{return base;}';
    if(!source.includes(original))throw Error('WGSL: hook no encontrado');
    return source.replace(original,()=>hook);
}

export const lightmappingFields=freezeSchema({bakingLights:choice('autobake',['off','autobake'])});
