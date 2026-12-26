// Single resolver for runtime, editor, and publication; never classify GPUs by model name.
import {resourcePlan} from '../gpu/resource-policy.js';

export function resolveGeometryLODProfile(geometry,plan){
    const selected=geometry?.profile??'global';
    if(selected==='performance'||selected==='balanced'||selected==='quality')return selected;
    if(selected==='realistic')return 'quality';
    const project=plan?.profile??'auto';
    const inherited=selected==='auto'?'auto':project;
    const mode=resourcePlan(inherited,plan?.memoryHint).lodProfile;
    return mode==='quality'?'quality':mode==='performance'?'performance':'balanced';
}
