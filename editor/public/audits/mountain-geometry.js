// Deterministic alpine valley. Visual and physical meshes share the same sample lattice.
export const TILE=64, SAMPLES=33, EXTENT=5;
const lerp=(a,b,t)=>a+(b-a)*t;
export function hash(x,z){let h=Math.imul(x,374761393)+Math.imul(z,668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;}
function noise(x,z){const a=Math.floor(x),b=Math.floor(z);let u=x-a,v=z-b;u=u*u*(3-2*u);v=v*v*(3-2*v);return lerp(lerp(hash(a,b),hash(a+1,b),u),lerp(hash(a,b+1),hash(a+1,b+1),u),v);}
export function mountainHeight(x,z){const valley=x-18*Math.sin(z*.012),wall=1-Math.exp(-Math.pow(Math.abs(valley)/75,2)),back=1/(1+Math.exp((z+125)/25));let ridge=0,amp=1,f=.011;for(let i=0;i<5;i++){ridge+=amp*(1-Math.abs(2*noise(x*f+17,z*f-31)-1));amp*=.48;f*=2.08;}return 2+4*noise(x*.04,z*.04)+(wall*.92+back*.55)*(34+ridge*51)+3*noise(x*.17,z*.17);}
export function tileHeights(tx,tz){const a=new Float32Array(SAMPLES*SAMPLES),step=TILE/(SAMPLES-1);for(let z=0;z<SAMPLES;z++)for(let x=0;x<SAMPLES;x++)a[z*SAMPLES+x]=mountainHeight(tx*TILE+x*step,tz*TILE+z*step);return a;}
const interpolateCell=(a,b,c,d,u,v)=>u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
export function terrainSurface(x,z){const step=TILE/(SAMPLES-1),ix=Math.floor(x/step),iz=Math.floor(z/step),u=x/step-ix,v=z/step-iz;const h=(a,b)=>Math.fround(mountainHeight(a*step,b*step)),a=h(ix,iz),b=h(ix+1,iz),c=h(ix,iz+1),d=h(ix+1,iz+1);return interpolateCell(a,b,c,d,u,v);}
export function terrainGeometry(tx,tz){const heights=tileHeights(tx,tz),v=new Float32Array(SAMPLES*SAMPLES*8),indices=new Uint16Array((SAMPLES-1)**2*6),step=TILE/(SAMPLES-1);let radius=0,k=0;for(let z=0;z<SAMPLES;z++)for(let x=0;x<SAMPLES;x++){const wx=tx*TILE+x*step,wz=tz*TILE+z*step,y=heights[z*SAMPLES+x],dx=mountainHeight(wx+step,wz)-mountainHeight(wx-step,wz),dz=mountainHeight(wx,wz+step)-mountainHeight(wx,wz-step),n=Math.hypot(dx,2*step,dz),lx=x*step-TILE/2,lz=z*step-TILE/2;v.set([lx,y,lz,-dx/n,2*step/n,-dz/n,wx*.5,wz*.5],(z*SAMPLES+x)*8);radius=Math.max(radius,Math.hypot(lx,y,lz));if(x<SAMPLES-1&&z<SAMPLES-1){const a=z*SAMPLES+x,b=a+1,c=a+SAMPLES,d=c+1;indices.set([a,c,b,b,c,d],k);k+=6;}}return {vertices:v,indices,radius,gridSize:SAMPLES};}

// Deterministic, tile-local placement. Reuses the already prepared terrain lattice;
// no global list, additional height evaluation or per-instance geometry.
export function vegetationPlacements(g,tx,tz,{grassCount=128,rockCount=6}={}){
 const n=g.gridSize,step=TILE/(n-1),v=g.vertices,seed=Math.imul(tx,73856093)^Math.imul(tz,19349663),out=[];
 for(let i=0;i<grassCount+rockCount;i++){
  const rock=i>=grassCount,h=k=>hash(seed^Math.imul(i+1,83492791),k),lx=Math.min(TILE-1e-5,h(11)*TILE),lz=Math.min(TILE-1e-5,h(23)*TILE),u=lx/step,w=lz/step,ix=Math.floor(u),iz=Math.floor(w),a=(iz*n+ix)*8,b=a+8,c=a+n*8,d=c+8;
  const y=interpolateCell(v[a+1],v[b+1],v[c+1],v[d+1],u-ix,w-iz),ny=interpolateCell(v[a+4],v[b+4],v[c+4],v[d+4],u-ix,w-iz);
  if(!rock&&ny<.86)continue;
  const t=h(7),s=rock?.6+t*3.5:.65+t*.9;
  out.push({rock,position:[tx*TILE+lx,y+(rock?s*.07:-.02),tz*TILE+lz],scale:rock?[s,s*.55,s*.8]:[s,s,s],rotation:[0,h(19)*Math.PI*2,0],color:rock?[.27,.29,.25,1]:[.07+t*.06,.16+t*.11,.028+t*.025,1]});
 }return out;
}
