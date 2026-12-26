// Screen-space LOD policy. Error is an estimate, not a Hausdorff bound.
// Pixel diameter thresholds, ordered from near to far. Error ratios refine the
// thresholds per cooked mesh; they are not absolute world-space distances.
export const LOD_PROFILES=Object.freeze({
    quality:{errorPixels:1.5,impostorPixels:48,diameters:[480,240,120]},
    balanced:{errorPixels:3,impostorPixels:64,diameters:[675,338,165]},
    performance:{errorPixels:5.5,impostorPixels:80,diameters:[900,450,225]}
});
export const LOD_COLORS=Object.freeze([[.12,.85,.25,1],[.15,.45,1,1],[1,.65,.08,1],[.8,.2,1,1],[1,.12,.22,1]].map(Object.freeze));
export function estimateThresholds(base,levels,profile='balanced',errorPixels=LOD_PROFILES[profile]?.errorPixels){
    if(!LOD_PROFILES[profile]||!Number.isFinite(errorPixels)||errorPixels<=0)throw Error('Perfil LOD inválido');
    const policy=LOD_PROFILES[profile],scale=errorPixels/policy.errorPixels;
    let previous=Infinity;
    return levels.map((mesh,i)=>{
        const reference=[.03,.08,.16][Math.min(i,2)];
        const ratio=mesh.lodErrorRatio;
        // Keep per-mesh error correction bounded so it cannot delay a
        // transition by multiple times the nominal screen-space size.
        const correction=Number.isFinite(ratio)&&ratio>0?
            Math.max(.85,Math.min(1.15,reference/ratio)):1;
        const pixels=policy.diameters[Math.min(i,2)]*scale*correction;
        const threshold=Math.max(2,Math.min(previous*.7,pixels));
        previous=threshold;
        return threshold;
    });
}
export function resolveThresholds(spec,{profile='balanced',mode='auto',manualThresholds=[100,35,12],manualImpostor=12,manualErrorPixels=3}={}){
    const count=spec.meshes.length-1-Number(!!spec.impostor),base=spec.meshes[0],levels=spec.meshes.slice(1,count+1);
    let t=spec.automatic?(mode==='manual'?manualThresholds.slice(0,count):estimateThresholds(base,levels,profile,mode==='manual-pixels'?manualErrorPixels:LOD_PROFILES[profile].errorPixels)):spec.thresholds.slice(0,count);
    if(spec.impostor){
        const preferred=spec.impostorManual??((mode==='manual'||mode==='manual-pixels')?manualImpostor:LOD_PROFILES[profile].impostorPixels);
        // Absolute distance mode uses metres for mesh transitions, and either an explicit
        // distance or a pixel threshold for the final impostor. Never mix units in a cap.
        t.push(spec.distanceMode?(spec.impostorDistance??preferred):Math.min(preferred,(t.at(-1)??Infinity)*.8));
    }
    return t;
}
// Inverse of the radial screen-space projection (camera-to-bounds-centre distance).
export function transitionDepth(radius,verticalPixels,fovDegrees,threshold){
    if(![radius,verticalPixels,fovDegrees,threshold].every(Number.isFinite)||radius<0||verticalPixels<=0||fovDegrees<=0||fovDegrees>=180||threshold<=0)throw Error('Proyección LOD inválida');
    return radius+radius*verticalPixels/Math.tan(fovDegrees*Math.PI/360)/threshold;
}

// One GPU selection rule for color LOD and the independent shadow geometry pass.
export const lodSelectionWGSL=/* wgsl */ `
struct Params { thresholds:vec4f, scale:f32, stride:u32, levels:u32, flags:u32 }
fn selectInstanceLOD(inst:Instance,depth:f32,eye:vec3f,params:Params)->u32 {
 if(params.levels<2u){return 0u;}
 let distance=length(eye-inst.bounds.xyz);
 let diameter=inst.bounds.w*params.scale/max(0.0001,distance-inst.bounds.w);
 var level=0u;
 if((inst.flags.y<0.5 || inst.flags.y==3.0) && inst.flags.w!=1.0 && distance>inst.bounds.w){
  let hasImpostor=(params.flags&1u)!=0u;
  let distanceMode=(params.flags&2u)!=0u;
  let impostorDistance=(params.flags&4u)!=0u;
  let meshTransitions=params.levels-1u-select(0u,1u,hasImpostor);
  for(var i=0u;i<meshTransitions;i++){
   // Separate comparisons: WGSL template-list discovery can misparse inline less-than arguments.
   let meshThreshold=params.thresholds[i];
   let meshPixelMatch=diameter < meshThreshold;
   let meshDistanceMatch=distance >= meshThreshold;
   if(select(meshPixelMatch,meshDistanceMatch,distanceMode)){level=i+1u;}
  }
  if(hasImpostor && inst.flags.w!=2.0 && level==meshTransitions){
   let impostorThreshold=params.thresholds[meshTransitions];
   let impostorPixelMatch=diameter < impostorThreshold;
   let impostorDistanceMatch=distance >= impostorThreshold;
   if(select(impostorPixelMatch,impostorDistanceMatch,impostorDistance)){level+=1u;}
  }
 }
 return level;
}
`;
