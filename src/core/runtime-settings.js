import {qualityProfiles} from '../gpu/resource-policy.js';
// Project/runtime authoring metadata, also used by the standalone validator.
const range=(value,min,max,integer=false)=>Object.freeze({value,min,max,integer});
const options=(value,values)=>Object.freeze({value,options:Object.freeze(values)});
export const runtimeSettingsSchema=Object.freeze({
 runtime:Object.freeze({fps:options(60,[30,60,120,0]),physicsHz:range(60,15,120,true),scriptHz:range(60,15,120,true)}),
 quality:Object.freeze({quality:options('auto',[...qualityProfiles]),resolution:options('auto',['auto','360x640','640x360','720x1280','1280x720']),resolutionScale:range(1,.25,1),minResolutionScale:range(.55,.25,1),adaptiveQuality:Object.freeze({value:true}),adaptResolution:Object.freeze({value:true}),adaptShadows:Object.freeze({value:true}),adaptLOD:Object.freeze({value:true}),adaptPost:Object.freeze({value:true})})
});
const descriptors=Object.assign({},...Object.values(runtimeSettingsSchema));
export function runtimeFieldValue(settings,key){
 if(key==='resolution')return settings.resolution?.join('x')??'auto';
 if(key==='scriptHz')return settings.scriptHz??settings.physicsHz??descriptors.scriptHz.value;
 if(key==='adaptiveQuality')return settings.adaptiveQuality??((settings.quality??'auto')==='auto');
 if(key==='minResolutionScale')return settings.minResolutionScale??Math.min(descriptors[key].value,settings.resolutionScale??1);
 return settings[key]??descriptors[key].value;
}
export function runtimeFieldValid(key,value){const d=descriptors[key];return !!d&&(d.options?d.options.includes(value):typeof d.value==='number'?Number.isFinite(value)&&(!d.integer||Number.isInteger(value))&&value>=d.min&&value<=d.max:typeof value===typeof d.value);}
export function runtimeSettingKey(key){return Object.hasOwn(descriptors,key)||key==='touch';}
