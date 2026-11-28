// Conservative current-frame occlusion by one solid axis-aligned box face.
// No GPU readback or temporal visibility history. Never infer solid occluders
// from arbitrary mesh bounds or physics colliders (they may contain holes).
export function boxOcclusionCone(m,eye,planes,pixelScale){
 if(!m||!eye||!planes||!(pixelScale>0)||!Number.isFinite(pixelScale)||!m.every(Number.isFinite)||!eye.every(Number.isFinite))return null;
 if(m[1]||m[2]||m[4]||m[6]||m[8]||m[9]||m[3]||m[7]||m[11]||m[15]!==1)return null;
 const lo=[],hi=[];let axis=-1,distance=0,sign=0,face=0;
 for(let i=0;i<3;i++){const h=Math.abs(m[i*5])*.5;if(!(h>0))return null;lo[i]=m[12+i]-h;hi[i]=m[12+i]+h;const f=eye[i]<lo[i]?lo[i]:eye[i]>hi[i]?hi[i]:eye[i],d=Math.abs(f-eye[i]);if(d>distance){axis=i;distance=d;face=f;sign=Math.sign(f-eye[i]);}}
 if(axis<0)return null;
 const uv=[0,1,2].filter(i=>i!==axis);
 // Whole face must be within near/far clipping range. Side clipping is fine.
 for(const u of [lo[uv[0]],hi[uv[0]]])for(const v of [lo[uv[1]],hi[uv[1]]]){const p=[];p[axis]=face;p[uv[0]]=u;p[uv[1]]=v;for(const i of [16,20])if(!(planes[i]*p[0]+planes[i+1]*p[1]+planes[i+2]*p[2]+planes[i+3]>1e-4))return null;}
 const sides=[];
 for(const i of uv){for(const edge of [lo[i],hi[i]]){const dir=edge===lo[i]?1:-1,n=[0,0,0];n[i]=dir*distance;n[axis]=-dir*(edge-eye[i])*sign;const l=Math.hypot(...n);if(!(l>0))return null;sides.push(n.map(x=>x/l));}}
 return {eye:[...eye],axis,sign,distance,sides,pixelScale};
}
export function sphereOccludedByBoxCones(cones,m,radius){
 if(!Number.isFinite(radius)||radius<0)return false;
 for(const c of cones){const x=m[12]-c.eye[0],y=m[13]-c.eye[1],z=m[14]-c.eye[2];if(!Number.isFinite(x+y+z))return false;const d=Math.hypot(x,y,z),margin=radius+4*d/c.pixelScale+1e-5*(1+d+Math.abs(m[12])+Math.abs(m[13])+Math.abs(m[14]));
  if(c.sign*(c.axis===0?x:c.axis===1?y:z)<=c.distance+margin)continue;
  if(c.sides.every(n=>n[0]*x+n[1]*y+n[2]*z>margin))return true;
 }
 return false;
}
