import {assetIdValid} from '../assets/asset-input.js';
import {subsystemQualityProfiles} from '../gpu/resource-policy.js';
import {weatherQualityDefaults} from '../renderer/environment.js';
import {applyPostPreset, POST_PRESETS} from '../renderer/post-presets.js';
import {LUT_LOOKS} from '../renderer/color-lut.js';
import {volumeDefaults} from '../renderer/volumetric.js';
import {fogPreset} from '../renderer/fog.js';

// Authored scene globals. The same descriptors drive validation, defaults and UI.
const number=(value,min,max)=>({value,min,max});
const choice=(value,options)=>({value,options});
const vector=(value,min=-1e6,max=1e6)=>({value,min,max});
const color=value=>({...vector(value,0,64),color:true});
const fog=fogPreset();
const preset=()=>choice('global',subsystemQualityProfiles);
const manual=(descriptor,when)=>({...descriptor,when});
const integer=(value,min,max)=>({...number(value,min,max),integer:true});
const groups={
    background:{type:choice('solid',['solid','procedural','hdr']),color:color([.035,.055,.09,1]),asset:{value:'',asset:'hdr'},intensity:number(1,0,64)},
    lighting:{mode:choice('ambient',['none','ambient','ibl']),color:color([.12,.14,.19]),intensity:number(1,0,64),qualityPreset:preset(),cubeSize:manual(choice(64,[32,64,128]),'qualityPreset')},
    fog:{enabled:{value:false},mode:choice(fog.mode,['global','distance','dense']),color:color(fog.color),density:number(fog.density,0,10),start:number(fog.start,0,.98),end:number(fog.end,.001,1),intensity:number(1,0,1)},
    weather:{enabled:{value:false},preset:choice('clear',['clear','clouds','wet','puddles','overcast','rain','snow','mist']),qualityPreset:preset(),rainCount:manual(integer(weatherQualityDefaults.rainCount,0,8192),'qualityPreset'),snowCount:manual(integer(weatherQualityDefaults.snowCount,0,8192),'qualityPreset'),cloudOctaves:manual(integer(weatherQualityDefaults.cloudOctaves,1,3),'qualityPreset')},
    wind:{enabled:{value:false},velocity:vector([0,0,0],-100,100),gust:number(0,0,1),period:number(8,.1,3600),turbulence:number(0,0,100),wavelength:number(32,.1,1e6)}
};
// Native post-effect keys are the persisted names. Preset-controlled fields are
// visible in manual mode; activation and creative LUT selection are independent.
const postEffect=(fields,always={})=>({enabled:{value:false},preset:preset(),...always,...Object.fromEntries(Object.entries(fields).map(([name,descriptor])=>[name,manual(descriptor,'preset')]))});
const postDefault=(effect,key,min,max)=>number(POST_PRESETS.performance[effect][key],min,max);
const postGroups={
    streak:postEffect({quality:choice('low',['low','high']),length:integer(POST_PRESETS.performance.streak.length,1,5),threshold:postDefault('streak','threshold',.01,100),intensity:postDefault('streak','intensity',0,2)}),
    flare:postEffect({hdr:{value:POST_PRESETS.performance.flare.hdr},intensity:postDefault('flare','intensity',0,5)}),
    vignette:postEffect({intensity:postDefault('vignette','intensity',0,1)}),
    autoExposure:postEffect({key:postDefault('autoExposure','key',.02,.8),min:postDefault('autoExposure','min',.01,32),max:postDefault('autoExposure','max',.01,64),speedUp:postDefault('autoExposure','speedUp',.05,20),speedDown:postDefault('autoExposure','speedDown',.05,20),compensation:postDefault('autoExposure','compensation',-4,4)}),
    grading:postEffect({contrast:postDefault('grading','contrast',.5,2),saturation:postDefault('grading','saturation',0,2),intensity:postDefault('grading','intensity',0,1)}),
    lut:postEffect({resolution:choice(POST_PRESETS.performance.lut.resolution,[17,33])},{look:choice('natural',Object.keys(LUT_LOOKS)),intensity:number(.65,0,1)}),
    aa:postEffect({quality:choice('low',['low','high']),intensity:postDefault('aa','intensity',0,1)}),
    sharpen:postEffect({intensity:postDefault('sharpen','intensity',0,1)})
};
export const sceneSettingsSchema=Object.freeze({environment:Object.freeze(groups),physics:Object.freeze({gravity:vector([0,-9.81,0])}),rendering:Object.freeze({tonemap:choice('neutral',['none','neutral','aces','reinhard','agx']),exposure:number(1,.001,100),ambientOcclusion:{value:false},ambientOcclusionMode:choice('horizon',['horizon','ssao']),ambientOcclusionPreset:preset(),ambientOcclusionQuality:manual(choice(POST_PRESETS.performance.ao.quality,['low','medium','high']),'ambientOcclusionPreset'),ambientOcclusionRadius:manual(number(POST_PRESETS.performance.ao.radius,.01,10),'ambientOcclusionPreset'),ambientOcclusionStrength:manual(number(POST_PRESETS.performance.ao.strength,0,4),'ambientOcclusionPreset'),bloom:{value:false},bloomPreset:preset(),bloomQuality:manual(choice(POST_PRESETS.performance.bloom.quality,['low','high']),'bloomPreset'),bloomIntensity:manual(number(POST_PRESETS.performance.bloom.intensity,0,4),'bloomPreset'),bloomThreshold:manual(number(POST_PRESETS.performance.bloom.threshold,0,64),'bloomPreset'),bloomRadius:manual(number(POST_PRESETS.performance.bloom.radius,.01,10),'bloomPreset'),bloomMode:manual(choice(POST_PRESETS.performance.bloom.mode,['classic','physical']),'bloomPreset'),...postGroups}),shadows:Object.freeze({enabled:{value:true},qualityPreset:preset(),resolution:manual(choice(1024,[128,256,512,1024,2048,4096]),'qualityPreset'),maxCascades:manual(integer(2,1,3),'qualityPreset'),maxViews:manual(integer(6,1,8),'qualityPreset'),filter:manual(choice('light',['light','pcf','pcss']),'qualityPreset'),cache:{value:true},coarseCulling:{value:true}}),globalIllumination:Object.freeze({enabled:{value:false},qualityPreset:preset(),samples:manual(integer(8,4,16),'qualityPreset'),resolutionDivisor:manual(choice(4,[2,4]),'qualityPreset'),radius:number(1.5,.05,10),intensity:number(1,0,4),debug:{value:false}}),volumetricLighting:Object.freeze({enabled:{value:false},qualityPreset:preset(),steps:manual(integer(volumeDefaults.steps,4,32),'qualityPreset'),resolutionDivisor:manual(choice(volumeDefaults.resolutionDivisor,[2,4]),'qualityPreset'),maxLocalLights:manual(integer(volumeDefaults.maxLocalLights,0,4),'qualityPreset'),density:number(volumeDefaults.density,0,2),intensity:number(volumeDefaults.intensity,0,16),anisotropy:number(volumeDefaults.anisotropy,-.9,.9),maxDistance:number(volumeDefaults.maxDistance,.1,1000)}),lightmapping:Object.freeze({bakingLights:choice('autobake',['off','autobake'])})});
function freezeSchema(node){for(const value of Object.values(node))if(value&&typeof value==='object')freezeSchema(value);return Object.freeze(node);}
freezeSchema(sceneSettingsSchema);
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
function read(schema,input,path){
    if(!plain(input)||Object.keys(input).some(k=>!Object.hasOwn(schema,k)))throw Error('Invalid scene settings '+path);
    const out={};
    for(const [key,d] of Object.entries(schema)){
        const value=input[key]??d.value,name=path+'.'+key;
        if(Object.hasOwn(input,key)&&input[key]===null)throw Error('Invalid scene setting '+name);
        if(!Object.hasOwn(d,'value')){out[key]=read(d,input[key]??{},name);continue;}
        const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&(!d.integer||Number.isInteger(n))&&n>=d.min&&n<=d.max;
        if(d.options?!d.options.includes(value):d.asset?value!==''&&!assetIdValid(value):Array.isArray(d.value)?!Array.isArray(value)||value.length!==d.value.length||!value.every(validNumber):typeof d.value==='number'?!validNumber(value):typeof value!==typeof d.value)throw Error('Invalid scene setting '+name);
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
    const s=sceneSettings(input),r=engine.renderer;
    if(r?.environment){
        validateSceneSettingsAssets(s,assets);
        const {background:b,lighting:l,fog,weather,wind}=s.environment,e=r.environment;
        const source=b.asset?assets.get(b.asset):null;
        if(source){if(e.preparedHDR!==source)e.usePreparedHDR(source);}else if(e.preparedHDR||e.source!==e.proceduralSource)e.useProcedural();
        if(e.enabled!==(l.mode==='ibl')&&e.probes?.some(p=>p.reflection))e.dirty=true;
        e.enabled=l.mode==='ibl';e.background=b.type!=='solid';e.backgroundOnly=e.background;e.backgroundIntensity=b.intensity;
        e.configureLightingQuality?.(l.qualityPreset,l.cubeSize);
        e.ambient.color=l.color;e.ambient.intensity=l.mode==='ambient'?l.intensity:0;e.intensity=l.intensity;
        r.clearColor=b.color;r.fog=fog;
        e.weather.configureQuality(weather.qualityPreset,r.resourcePolicy,{rainCount:weather.rainCount,snowCount:weather.snowCount,cloudOctaves:weather.cloudOctaves});
        if(weather.enabled)e.weather.transitionTo(weather.preset,{duration:0});else e.weather.disable();
        e.wind.configure(wind);r.tonemap=s.rendering.tonemap;r.exposure=s.rendering.exposure;
        const p=s.rendering,post=r.postprocessing;
        applyPostPreset(post,p.ambientOcclusionPreset,'ao');applyPostPreset(post,p.bloomPreset,'bloom');
        if(p.ambientOcclusionPreset==='manual')Object.assign(post.ao,{quality:p.ambientOcclusionQuality,radius:p.ambientOcclusionRadius,strength:p.ambientOcclusionStrength});
        if(p.bloomPreset==='manual')Object.assign(post.bloom,{quality:p.bloomQuality,intensity:p.bloomIntensity,threshold:p.bloomThreshold,radius:p.bloomRadius,mode:p.bloomMode});
        for(const key of Object.keys(postGroups)){
            const authored=p[key],effect=post[key];
            applyPostPreset(post,authored.preset,key);
            for(const [name,d] of Object.entries(postGroups[key]))if(name!=='preset'&&(!d.when||authored.preset==='manual'))effect[name]=authored[name];
        }
        post.ao.mode=p.ambientOcclusionMode;post.configureGI?.(s.globalIllumination);post.configureVolume?.(s.volumetricLighting);
        post.ao.enabled=p.ambientOcclusion;post.bloom.enabled=p.bloom;if(r.shadows.configureQuality)r.shadows.configureQuality(s.shadows);else r.shadows.enabled=s.shadows.enabled;r.bakingLights=s.lightmapping.bakingLights;
    }
    if(engine.physics)engine.physics.gravity=s.physics.gravity.slice();
    return s;
}
