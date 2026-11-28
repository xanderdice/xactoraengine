export function seededCityRandom(){let seed=19;return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function* cityBuildings(rand=seededCityRandom()){
 for(let z=-25;z<=25;z++)for(let x=-25;x<=25;x++){
  if(Math.abs(x)<4&&Math.abs(z)<4)continue;
  const h=.3+rand()*4;
  yield {name:'Instance',pos:[x*1.6,h/2,z*1.6],scale:[.65+rand()*.55,h,.65+rand()*.55],color:[.18+rand()*.65,.25+rand()*.55,.35+rand()*.5,1],yaw:rand()*Math.PI,occluder:h>3.7};
 }
}
export const CITY_EXTRAS=[{name:'Shadow test wall',pos:[-2,1.5,-1],scale:[2,3,.45],color:[.65,.58,.48,1],occluder:true},{name:'Shadow test cube',pos:[2,1,1],scale:[1.2,2,1.2],color:[.75,.42,.22,1]}];
export const LAB_BOXES=[
 ['Lab back wall',[0,1.8,-5.9],[9,3.6,.2],[.78,.77,.73,1]],
 ['Lab red wall',[-4.4,1.5,-2],[.2,3,7.6],[.65,.055,.035,1]],
 ['Lab green wall',[4.4,1.5,-2],[.2,3,7.6],[.055,.48,.12,1]],
 ['Lab pedestal',[-2.3,.36,-2.8],[2.1,.72,2],[.62,.63,.66,1]],
 ['Lab suspended slab',[1.5,2.5,-2.3],[2.8,.25,1.7],[.64,.65,.66,1]],
 ['Lab slab support',[2.65,1.2,-2.3],[.3,2.4,.3],[.54,.55,.58,1]],
 ['Lab steps',[-2.3,.13,-.6],[2.1,.26,1.3],[.62,.63,.66,1]],
 ['Lab normal map sample',[.1,.22,-3.9],[1.7,.44,1.4],[.8,.8,.8,1]]
].map(([name,pos,scale,color])=>({name,pos,scale,color}));
export const BAKE_SCENES={city:{center:[0,0,0],size:[90,90],hour:14,resolution:128,samples:48},lighting:{center:[0,0,-1.5],size:[9,9],hour:10.5,resolution:64,samples:128}};
export function bakeSun(hour){const a=(hour-6)/24*2*Math.PI,day=Math.max(0,Math.sin(a));return {direction:[-.4,-Math.sin(a),-Math.cos(a)],color:[1,.6+.35*day,.35+.55*day],intensity:4*day,skyScale:.045+.955*day};}
export function floorUV2(g){g.uv2=Float32Array.from({length:g.vertices.length/4},(_,i)=>.5+(i%2?-g.vertices[Math.floor(i/2)*8+2]:g.vertices[Math.floor(i/2)*8]));return g;}
