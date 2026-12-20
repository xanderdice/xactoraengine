import {chunkSizeField} from '../streaming/world-grid.js';
import {qualityField} from '../gpu/resource-policy.js';
import {DEFAULT_PRESENTATION_FPS,DEFAULT_FIXED_HZ,validPresentationFPS} from '../core/clock.js';
import {adaptiveQualityFields,adaptiveTargetFPS} from '../renderer/adaptive-quality.js';
import {choice,number,integer,freezeSchema,fieldValid} from '../core/settings-schema.js';
// Persistent game contract: timing bounds are package policy, not Clock limits.
// Resolution is a nullable pair, never a list of UI choices.
export const runtimeSettingsSchema=freezeSchema({runtime:{runtimePolicy:choice('continuity',['continuity','best-effort']),fps:number(DEFAULT_PRESENTATION_FPS,0,Infinity),physicsHz:integer(DEFAULT_FIXED_HZ,15,120),scriptHz:integer(DEFAULT_FIXED_HZ,15,120)},quality:{quality:qualityField,resolution:{value:null},...adaptiveQualityFields},world:{worldChunkSize:chunkSizeField}});
export const validGameResolution=value=>value===null||Array.isArray(value)&&value.length===2&&value.every(n=>Number.isInteger(n)&&n>0&&n<=4096);
const descriptors=Object.assign({},...Object.values(runtimeSettingsSchema));
export function runtimeFieldValue(settings,key){
 if(key==='resolution')return settings.resolution??null;
 if(key==='scriptHz')return settings.scriptHz??settings.physicsHz??descriptors.scriptHz.value;
 if(key==='adaptiveQuality')return settings.adaptiveQuality??((settings.quality??descriptors.quality.value)==='auto');
 if(key==='minResolutionScale')return settings.minResolutionScale??Math.min(descriptors[key].value,settings.resolutionScale??descriptors.resolutionScale.value);
 return settings[key]??descriptors[key].value;
}
export function runtimeFieldValid(key,value){return Object.hasOwn(descriptors,key)&&(key==='fps'?validPresentationFPS(value):key==='resolution'?validGameResolution(value):fieldValid(descriptors[key],value));}
export function runtimeSettingKey(key){return Object.hasOwn(descriptors,key)||key==='touch';}
// Preserve sparse advanced fields and the public game-manifest shape.
export function gameSettings(input={}){
    const {quality=descriptors.quality.value,fps=descriptors.fps.value,resolution=null,touch=true,deferPrefabs=false}=input;
    if(!runtimeFieldValid('quality',quality))throw Error('Perfil de calidad inválido');
    if(!runtimeFieldValid('fps',fps)||typeof touch!=='boolean'||typeof deferPrefabs!=='boolean'||!validGameResolution(resolution))throw Error('Invalid game settings');
    const advanced={};
    for(const key of Object.keys(descriptors)){
        if(key==='quality'||key==='fps'||key==='resolution'||input[key]===undefined)continue;
        if(!runtimeFieldValid(key,input[key]))throw Error('Invalid game setting '+key);
        advanced[key]=input[key];
    }
    if(runtimeFieldValue(advanced,'scriptHz')>runtimeFieldValue(advanced,'physicsHz')||runtimeFieldValue(advanced,'minResolutionScale')>runtimeFieldValue(advanced,'resolutionScale'))throw Error('Invalid game timing or resolution interval');
    return {quality,fps,resolution,touch,...(deferPrefabs?{deferPrefabs:true}:{}),...advanced};
}

// One application path for package runtime and interactive presentation.
export function applyPresentationQuality(engine,input,{refreshProfile=true}={}){
    const settings=gameSettings(input),r=engine.renderer;
    r.projectChunkSize=runtimeFieldValue(settings,'worldChunkSize');
    if(r.occlusion?.world&&!r.occlusion.world.worldChunkSize){
        engine.visualStreaming?.applyWorld?.(r.occlusion.world,r.projectChunkSize);
        r.worldChunkSize=r.projectChunkSize;
    }
    if(refreshProfile){engine.setQuality(settings.quality);engine.setFPS(settings.fps);}
    if(settings.resolution||refreshProfile)r.setCanvasResolution(...(settings.resolution??[null,null]));
    if(!engine.quality)return; // injected headless engine
    r.setResolutionScale(runtimeFieldValue(settings,'resolutionScale'));
    engine.quality.configure({
        enabled:runtimeFieldValue(settings,'adaptiveQuality'),
        targetFPS:adaptiveTargetFPS(settings.fps),
        adaptResolution:runtimeFieldValue(settings,'adaptResolution'),
        adaptShadows:runtimeFieldValue(settings,'adaptShadows'),
        adaptLOD:runtimeFieldValue(settings,'adaptLOD'),
        adaptPost:runtimeFieldValue(settings,'adaptPost'),
        minResolutionScale:runtimeFieldValue(settings,'minResolutionScale'),
        lightStart:(engine.quality.policy?.level??0)>=3
    });
}
