import {qualityField} from '../gpu/resource-policy.js';
import {timingFields} from '../core/clock.js';
import {adaptiveQualityFields} from '../renderer/adaptive-quality.js';
import {choice,freezeSchema,fieldValid} from '../core/settings-schema.js';
// The project composes engine-owned fields with its presentation choices.
export const runtimeSettingsSchema=freezeSchema({runtime:timingFields,quality:{quality:qualityField,resolution:choice('auto',['auto','360x640','640x360','720x1280','1280x720']),...adaptiveQualityFields}});
const descriptors=Object.assign({},...Object.values(runtimeSettingsSchema));
export function runtimeFieldValue(settings,key){
 if(key==='resolution')return settings.resolution?.join('x')??'auto';
 if(key==='scriptHz')return settings.scriptHz??settings.physicsHz??descriptors.scriptHz.value;
 if(key==='adaptiveQuality')return settings.adaptiveQuality??((settings.quality??descriptors.quality.value)==='auto');
 if(key==='minResolutionScale')return settings.minResolutionScale??Math.min(descriptors[key].value,settings.resolutionScale??descriptors.resolutionScale.value);
 return settings[key]??descriptors[key].value;
}
export function runtimeFieldValid(key,value){return Object.hasOwn(descriptors,key)&&fieldValid(descriptors[key],value);}
export function runtimeSettingKey(key){return Object.hasOwn(descriptors,key)||key==='touch';}
// Preserve sparse advanced fields and the public game-manifest shape.
export function gameSettings(input={}){
    const {quality=descriptors.quality.value,fps=descriptors.fps.value,resolution=null,touch=true,deferPrefabs=false}=input;
    if(!runtimeFieldValid('quality',quality))throw Error('Perfil de calidad inválido');
    if(!runtimeFieldValid('fps',fps)||typeof touch!=='boolean'||typeof deferPrefabs!=='boolean'||resolution!==null&&(!Array.isArray(resolution)||resolution.length!==2||!resolution.every(n=>Number.isInteger(n)&&n>0&&n<=4096)))throw Error('Invalid game settings');
    const advanced={};
    for(const key of Object.keys(descriptors)){
        if(key==='quality'||key==='fps'||key==='resolution'||input[key]===undefined)continue;
        if(!runtimeFieldValid(key,input[key]))throw Error('Invalid game setting '+key);
        advanced[key]=input[key];
    }
    if(runtimeFieldValue(advanced,'scriptHz')>runtimeFieldValue(advanced,'physicsHz')||runtimeFieldValue(advanced,'minResolutionScale')>runtimeFieldValue(advanced,'resolutionScale'))throw Error('Invalid game timing or resolution interval');
    return {quality,fps,resolution,touch,...(deferPrefabs?{deferPrefabs:true}:{}),...advanced};
}
