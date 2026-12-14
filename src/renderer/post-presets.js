import {number,integer,choice,manual,freezeSchema} from '../core/settings-schema.js';
import {LUT_LOOKS} from './color-lut.js';
import {resolveQualityPreset,subsystemQualityField} from '../gpu/resource-policy.js';
// Presets are deliberately conservative starting points, not hardware benchmarks.
export const POST_PRESETS = Object.freeze({
 performance: Object.freeze({ao:{quality:'low',radius:.8,strength:.5},bloom:{quality:'low',mode:'physical',threshold:1,intensity:.10,radius:1},streak:{quality:'low',length:4,threshold:1.5,intensity:.10},flare:{hdr:true,intensity:.45},vignette:{intensity:.12},autoExposure:{key:.18,min:.5,max:2,speedUp:1.2,speedDown:2.5,compensation:0},grading:{contrast:1,saturation:1,intensity:1},lut:{resolution:17},aa:{quality:'low',intensity:.8},sharpen:{intensity:.25}}),
 balanced: Object.freeze({ao:{quality:'medium',radius:1,strength:.65},bloom:{quality:'low',mode:'physical',threshold:1,intensity:.16,radius:1.4},streak:{quality:'low',length:5,threshold:1.2,intensity:.16},flare:{hdr:true,intensity:.65},vignette:{intensity:.18},autoExposure:{key:.18,min:.25,max:4,speedUp:1.2,speedDown:3,compensation:0},grading:{contrast:1.04,saturation:1,intensity:1},lut:{resolution:17},aa:{quality:'low',intensity:.9},sharpen:{intensity:.35}}),
 realistic: Object.freeze({ao:{quality:'high',radius:1.2,strength:.7},bloom:{quality:'high',mode:'physical',threshold:1,intensity:.12,radius:1.5},streak:{quality:'high',length:5,threshold:1.5,intensity:.12},flare:{hdr:true,intensity:.55},vignette:{intensity:.12},autoExposure:{key:.18,min:.125,max:8,speedUp:.8,speedDown:2.5,compensation:0},grading:{contrast:1.03,saturation:.98,intensity:1},lut:{resolution:33},aa:{quality:'high',intensity:1},sharpen:{intensity:.25}})
});
for(const preset of Object.values(POST_PRESETS))for(const values of Object.values(preset))Object.freeze(values);
export function applyPostPreset(post,name,effect=null){
 const effective=resolveQualityPreset(name,post.r?.resourcePolicy);
 const keys=effect===null?Object.keys(POST_PRESETS.performance):[effect];
 for(const key of keys)if(!Object.hasOwn(POST_PRESETS.performance,key))throw Error('Unknown post effect: '+key);
 for(const key of keys){if(effective!=='manual')Object.assign(post[key],POST_PRESETS[effective][key]);post[key].preset=name;}
}
// The first triangular kernel is matched to the second integer stride: linear interpolation, no secondary peaks.
export function streakStride(length){return Number.isFinite(length)?Math.round(Math.max(1,Math.min(5,length))):5;}

export const GI_PROFILES=Object.freeze({performance:{samples:4,resolutionDivisor:4},balanced:{samples:8,resolutionDivisor:4},realistic:{samples:16,resolutionDivisor:2}});
export const giFields=freezeSchema({
    enabled:{value:false},
    qualityPreset:subsystemQualityField,
    samples:manual(integer(GI_PROFILES.balanced.samples,4,16),'qualityPreset'),
    resolutionDivisor:manual(choice(GI_PROFILES.balanced.resolutionDivisor,[2,4]),'qualityPreset'),
    radius:number(1.5,.05,10),
    intensity:number(1,0,4),
    debug:{value:false}
});

const postEffect=(fields,always={})=>({enabled:{value:false},preset:subsystemQualityField,...always,...Object.fromEntries(Object.entries(fields).map(([name,descriptor])=>[name,manual(descriptor,'preset')]))});
const postDefault=(effect,key,min,max)=>number(POST_PRESETS.performance[effect][key],min,max);
const postGroups={
    streak:postEffect({quality:choice('low',['low','high']),length:integer(POST_PRESETS.performance.streak.length,1,5),threshold:postDefault('streak','threshold',.01,100),intensity:postDefault('streak','intensity',0,2)}),
    flare:postEffect({hdr:{value:POST_PRESETS.performance.flare.hdr},intensity:postDefault('flare','intensity',0,5)}),
    vignette:postEffect({intensity:postDefault('vignette','intensity',0,1)}),
    autoExposure:postEffect({key:postDefault('autoExposure','key',.02,.8),min:postDefault('autoExposure','min',.01,32),max:postDefault('autoExposure','max',.01,64),speedUp:postDefault('autoExposure','speedUp',.05,20),speedDown:postDefault('autoExposure','speedDown',.05,20),compensation:postDefault('autoExposure','compensation',-4,4)}),
    grading:postEffect({contrast:postDefault('grading','contrast',.5,2),saturation:postDefault('grading','saturation',0,2),intensity:postDefault('grading','intensity',0,1)}),
    lut:postEffect({resolution:choice(POST_PRESETS.performance.lut.resolution,[17,33])},{look:choice('natural',Object.keys(LUT_LOOKS)),intensity:number(.65,0,1)}),
    aa:postEffect({quality:choice('low',['low','high']),intensity:postDefault('aa','intensity',0,1)},{mode:choice('spatial',['spatial','temporal'])}),
    sharpen:postEffect({intensity:postDefault('sharpen','intensity',0,1)})
};

export const renderingFields=freezeSchema({
    tonemap:choice('neutral',['none','neutral','aces','reinhard','agx']),
    exposure:number(1,.001,100),
    ambientOcclusion:{value:false},
    ambientOcclusionMode:choice('horizon',['horizon','ssao']),
    ambientOcclusionPreset:subsystemQualityField,
    ambientOcclusionQuality:manual(choice(POST_PRESETS.performance.ao.quality,['low','medium','high']),'ambientOcclusionPreset'),
    ambientOcclusionRadius:manual(number(POST_PRESETS.performance.ao.radius,.01,10),'ambientOcclusionPreset'),
    ambientOcclusionStrength:manual(number(POST_PRESETS.performance.ao.strength,0,4),'ambientOcclusionPreset'),
    bloom:{value:false},
    bloomPreset:subsystemQualityField,
    bloomQuality:manual(choice(POST_PRESETS.performance.bloom.quality,['low','high']),'bloomPreset'),
    bloomIntensity:manual(number(POST_PRESETS.performance.bloom.intensity,0,4),'bloomPreset'),
    bloomThreshold:manual(number(POST_PRESETS.performance.bloom.threshold,0,64),'bloomPreset'),
    bloomRadius:manual(number(POST_PRESETS.performance.bloom.radius,.01,10),'bloomPreset'),
    bloomMode:manual(choice(POST_PRESETS.performance.bloom.mode,['classic','physical']),'bloomPreset'),
    ...postGroups
});

export function applyRenderingSettings(r,p,gi,volume){
    r.tonemap=p.tonemap;r.exposure=p.exposure;
    const post=r.postprocessing;
    for(const [prefix,key] of [['ambientOcclusion','ao'],['bloom','bloom']]){
        const effect=post[key],presetKey=prefix+'Preset';
        applyPostPreset(post,p[presetKey],key);
        effect.enabled=p[prefix];
        if(p[presetKey]==='manual')for(const [name,d] of Object.entries(renderingFields)){
            if(d.manualPreset!==presetKey)continue;
            const suffix=name.slice(prefix.length);
            effect[suffix[0].toLowerCase()+suffix.slice(1)]=p[name];
        }
    }
    for(const key of Object.keys(postGroups)){
        const authored=p[key],effect=post[key];
        applyPostPreset(post,authored.preset,key);
        for(const [name,d] of Object.entries(postGroups[key]))if(name!=='preset'&&(!d.manualPreset||authored.preset==='manual'))effect[name]=authored[name];
    }
    post.ao.mode=p.ambientOcclusionMode;
    post.configureGI?.(gi);post.configureVolume?.(volume);
}
