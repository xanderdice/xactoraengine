import {resolveQualityPreset} from '../gpu/resource-policy.js';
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
