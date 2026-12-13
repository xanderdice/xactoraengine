import {assetIdValid} from '../assets/asset-input.js';
import {freezeSchema,fieldValid} from './settings-schema.js';
import {backgroundFields,lightingFields,weatherFields,applyEnvironmentSettings} from '../renderer/environment.js';
import {fogFields} from '../renderer/fog.js';
import {windFields} from '../renderer/wind.js';
import {physicsFields} from '../physics/physics.js';
import {renderingFields,applyRenderingSettings,giFields} from '../renderer/post-presets.js';
import {shadowFields} from '../renderer/shadows.js';
import {volumeFields} from '../renderer/volumetric.js';
import {lightmappingFields} from '../renderer/material-policy.js';

// Scene owns composition, persistence and cross-system invariants, not effect defaults.
export const sceneSettingsSchema=freezeSchema({
    environment:{background:backgroundFields,lighting:lightingFields,fog:fogFields,weather:weatherFields,wind:windFields},
    physics:physicsFields,
    rendering:renderingFields,
    shadows:shadowFields,
    globalIllumination:giFields,
    volumetricLighting:volumeFields,
    lightmapping:lightmappingFields
});
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
function read(schema,input,path){
    if(!plain(input)||Object.keys(input).some(k=>!Object.hasOwn(schema,k)))throw Error('Invalid scene settings '+path);
    const out={};
    for(const [key,d] of Object.entries(schema)){
        const value=input[key]??d.value,name=path+'.'+key;
        if(Object.hasOwn(input,key)&&input[key]===null)throw Error('Invalid scene setting '+name);
        if(!Object.hasOwn(d,'value')){out[key]=read(d,input[key]??{},name);continue;}
        if(d.assetKind?value!==''&&!assetIdValid(value):!fieldValid(d,value))throw Error('Invalid scene setting '+name);
        out[key]=Array.isArray(value)?value.slice():value;
    }return out;
}
export function sceneSettings(input={}){
    // Read old scenes without keeping a second authority for shadow activation.
    if(plain(input?.rendering)&&Object.hasOwn(input.rendering,'shadows')){
        const {shadows,...rendering}=input.rendering;if(typeof shadows!=='boolean')throw Error('Invalid legacy shadow setting');
        input={...input,rendering,shadows:input.shadows??{enabled:shadows}};
    }
    const out=read(sceneSettingsSchema,input,'settings');
    if(out.rendering.autoExposure.max<out.rendering.autoExposure.min)throw Error('Invalid auto exposure interval');
    if(out.environment.fog.end<=out.environment.fog.start)throw Error('Invalid fog interval');
    if(out.environment.background.type==='procedural'&&out.environment.background.asset)throw Error('Procedural background cannot use an HDR asset');
    if(out.environment.background.type==='hdr'&&!out.environment.background.asset)throw Error('HDR background requires an asset');
    return out;
}
export function validateSceneSettingsAssets(settings,assets){
    const id=settings.environment.background.asset;
    if(id&&assets?.get(id)?.kind!=='environmentHDR')throw Error('Missing HDR environment asset '+id);
}
// Main owns GPU settings; the headless Worker only consumes physics.
export function applySceneSettings(engine,input={},assets=new Map()){
    return applyValidatedSceneSettings(engine,sceneSettings(input),assets);
}
// Internal consumers have already validated the document.
export function applyValidatedSceneSettings(engine,s,assets){
    const r=engine.renderer;
    if(r?.environment){
        validateSceneSettingsAssets(s,assets);
        applyEnvironmentSettings(r,s.environment,assets);
        applyRenderingSettings(r,s.rendering,s.globalIllumination,s.volumetricLighting);
        if(r.shadows.configureQuality)r.shadows.configureQuality(s.shadows);else r.shadows.enabled=s.shadows.enabled;
        r.bakingLights=s.lightmapping.bakingLights;
    }
    if(engine.physics)engine.physics.gravity=s.physics.gravity.slice();
    return s;
}
