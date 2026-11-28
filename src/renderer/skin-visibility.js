// Conservative sphere/frustum test in world space. Matrix translation is the
// same origin used by GPU instance culling. Invalid bounds fail open.
export function skinSphereVisible(planes,m,radius){
 if(!Number.isFinite(radius)||radius<0||!Number.isFinite(m[12])||!Number.isFinite(m[13])||!Number.isFinite(m[14]))return true;
 const x=m[12],y=m[13],z=m[14],margin=1e-5*(1+radius+Math.abs(x)+Math.abs(y)+Math.abs(z));
 for(let i=0;i<24;i+=4)if(planes[i]*x+planes[i+1]*y+planes[i+2]*z+planes[i+3]<-radius-margin)return false;
 return true;
}
