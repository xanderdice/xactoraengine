// Screen-space LOD policy. Error is an estimate, not a Hausdorff bound.
export const LOD_PROFILES=Object.freeze({quality:{errorPixels:1.5,impostorPixels:12},balanced:{errorPixels:3,impostorPixels:24},performance:{errorPixels:5,impostorPixels:36}});
export const LOD_COLORS=Object.freeze([[.12,.85,.25,1],[.15,.45,1,1],[1,.65,.08,1],[.8,.2,1,1],[1,.12,.22,1]].map(Object.freeze));
export function estimateThresholds(base,levels,profile='balanced'){
    const p=LOD_PROFILES[profile];if(!p)throw Error('Perfil LOD inválido');
    let previous=Infinity;
    return levels.map((m,i)=>{
        const relative=m.lodErrorRatio;
        // Imported/manual geometry without a measured error uses a conservative default.
        const fallback=100*Math.pow(.35,i)*p.errorPixels/3;
        const raw=Number.isFinite(relative)&&relative>0?p.errorPixels/relative:fallback;
        const threshold=Math.min(previous*.7,Math.max(2,Math.min(256,raw)));
        previous=threshold;return threshold;
    });
}
export function resolveThresholds(spec,{profile='balanced',mode='auto',manualThresholds=[100,35,12],manualImpostor=12}={}){
    const count=spec.meshes.length-1-Number(!!spec.impostor),base=spec.meshes[0],levels=spec.meshes.slice(1,count+1);
    let t=spec.automatic?(mode==='manual'?manualThresholds.slice(0,count):estimateThresholds(base,levels,profile)):spec.thresholds.slice(0,count);
    if(spec.impostor){
        const preferred=spec.impostorManual??(mode==='manual'?manualImpostor:LOD_PROFILES[profile].impostorPixels);
        // Absolute distance mode uses metres for mesh transitions, and either an explicit
        // distance or a pixel threshold for the final impostor. Never mix units in a cap.
        t.push(spec.distanceMode?(spec.impostorDistance??preferred):Math.min(preferred,(t.at(-1)??Infinity)*.8));
    }
    return t;
}
// Exact inverse of the conservative GPU projection, expressed as view-space depth.
export function transitionDepth(radius,verticalPixels,fovDegrees,threshold){
    if(![radius,verticalPixels,fovDegrees,threshold].every(Number.isFinite)||radius<0||verticalPixels<=0||fovDegrees<=0||fovDegrees>=180||threshold<=0)throw Error('Proyección LOD inválida');
    return radius+radius*verticalPixels/Math.tan(fovDegrees*Math.PI/360)/threshold;
}

// One GPU selection rule for color LOD and the independent shadow geometry pass.
export const lodSelectionWGSL=/* wgsl */ `
struct Params { thresholds:vec4f, scale:f32, stride:u32, levels:u32, flags:u32 }
fn selectInstanceLOD(inst:Instance,depth:f32,eye:vec3f,params:Params)->u32 {
 if(params.levels<2u){return 0u;}
 let diameter=inst.bounds.w*params.scale/max(0.0001,depth-inst.bounds.w);
 var level=0u;
 if((inst.flags.y<0.5 || inst.flags.y==3.0) && inst.flags.w!=1.0 && depth>inst.bounds.w){
  let hasImpostor=(params.flags&1u)!=0u;
  let distanceMode=(params.flags&2u)!=0u;
  let impostorDistance=(params.flags&4u)!=0u;
  let meshTransitions=params.levels-1u-select(0u,1u,hasImpostor);
  var distance=0.0;if(distanceMode || impostorDistance){distance=length(eye-inst.bounds.xyz);}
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
