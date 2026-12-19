// A volume is one animated local field, not an emitter. All dimensions are local half extents.
const presets=Object.freeze({
 fire:{shape:8,size:[.48,1,.48],color:[4,1.25,.18,.9],density:3,speed:1.5},
 smoke:{shape:9,size:[.65,1,.65],color:[.48,.48,.48,.8],density:2,speed:.45},
 fireball:{shape:10,size:[.8,.8,.8],color:[5,1.1,.12,.95],density:4,speed:1.2},
 explosion:{shape:11,size:[1,1,1],color:[5,1.35,.18,.9],density:4,speed:1},
 plasma:{shape:12,size:[.75,.75,.75],color:[.25,1.4,5,.85],density:3,speed:1},
 steam:{shape:9,size:[.5,1.2,.5],color:[.9,.94,1,.48],density:1.5,speed:.7},
 portal:{shape:13,size:[.85,.85,.2],color:[.35,.65,5,.85],density:3,speed:1.2},
 vortex:{shape:13,size:[.85,.85,.85],color:[.55,.2,4,.85],density:3,speed:1},
 energyShield:{shape:14,size:[1,1,1],color:[.2,1.2,4,.65],density:3,speed:.5},
 electricOrb:{shape:15,size:[.7,.7,.7],color:[.25,2,6,.8],density:3,speed:1.8},
 blackSmoke:{shape:9,size:[.8,1.3,.8],color:[.09,.085,.08,.9],density:4,speed:.4},
 torch:{shape:8,size:[.22,.55,.22],color:[5,1.7,.22,.95],density:4,speed:2},
 campfire:{shape:8,size:[.85,.9,.85],color:[4,1,.12,.9],density:3,speed:1.4}
});
export const volumePresetNames=Object.freeze(Object.keys(presets));
export const volumeDefaultPreset='fire';
export const volumeQualityPresets=Object.freeze(['global','performance','balanced','realistic']);
export function volumeEffectSettings(options={}){
 const preset=options.preset??volumeDefaultPreset;
 if(!Object.hasOwn(presets,preset))throw Error('Invalid volume effect preset');
 const defaults=presets[preset],{size=defaults.size,color=defaults.color,density=defaults.density,speed=defaults.speed,seed=1,qualityPreset='global'}=options;
 const bounded=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
 if(!size||size.length!==3||!Array.from(size).every(v=>bounded(v,.01,1000))||!color||color.length!==4||!Array.from(color).every((v,i)=>bounded(v,0,i===3?1:64))||!bounded(density,0,16)||!bounded(speed,0,16)||!Number.isSafeInteger(seed)||!bounded(seed,0,16777215)||!volumeQualityPresets.includes(qualityPreset))throw Error('Invalid volume effect settings');
 return {preset,size:Array.from(size),color:Array.from(color),density,speed,seed,qualityPreset,shape:defaults.shape};
}
// Bounded number of density evaluations, independent of screen resolution.
export function volumeSampleCount(profile){return profile==='performance'?2:profile==='realistic'?6:4;}
