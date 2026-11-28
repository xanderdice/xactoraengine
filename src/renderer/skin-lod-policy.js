import { cameraViewTarget } from '../core/camera.js';
import {estimateThresholds} from './lod-policy.js';
// Hysteresis: only move to a cheaper level below 90% of the threshold,
// return to higher detail above 110%. A new mesh has no hysteresis history.
export function chooseSkinLOD(pixels,thresholds,previous=null){if(previous===null)return thresholds.reduce((n,t)=>n+Number(pixels<t),0);let l=Math.min(previous,thresholds.length);while(l>0&&pixels>thresholds[l-1]*1.1)l--;while(l<thresholds.length&&pixels<thresholds[l]*.9)l++;return l;}
export function skinLODThresholds(asset,lod){const levels=asset.levels??[];if(lod?.mode==='manual')return lod.manualThresholds.slice(0,levels.length);return estimateThresholds(asset,levels,lod?.adaptiveProfile??lod?.profile??'balanced');}
export function skinLODCamera(camera,height){if(!camera||!height)return null;const c=camera.getComponent('camera');if(!c)return null;const m=camera.transform.update(),x=m[12],y=m[13],z=m[14],t=cameraViewTarget(camera,m),dx=t[0]-x,dy=t[1]-y,dz=t[2]-z,len=Math.hypot(dx,dy,dz);return len?{x,y,z,dx:dx/len,dy:dy/len,dz:dz/len,scale:height/Math.tan((c.fov??60)*Math.PI/360)}:null;}
// Cache the world scale bound across camera moves; caller supplies current matrix.
export function skinWorldScale(m){const x=m[0]**2+m[1]**2+m[2]**2,y=m[4]**2+m[5]**2+m[6]**2,z=m[8]**2+m[9]**2+m[10]**2,ab=Math.abs(m[0]*m[4]+m[1]*m[5]+m[2]*m[6]),ac=Math.abs(m[0]*m[8]+m[1]*m[9]+m[2]*m[10]),bc=Math.abs(m[4]*m[8]+m[5]*m[9]+m[6]*m[10]);return Math.sqrt(Math.max(x+ab+ac,y+ab+bc,z+ac+bc));}
export function skinProjectedPixels(m,radius,camera,worldScale=skinWorldScale(m)){const r=radius*worldScale,depth=(m[12]-camera.x)*camera.dx+(m[13]-camera.y)*camera.dy+(m[14]-camera.z)*camera.dz;return depth>r?r*camera.scale/Math.max(.0001,depth-r):Infinity;}

// Screen-space heuristic, not a guaranteed perceptual error bound (normal
// deltas may change shading). Both the whole mesh and the displacement must
// be small. Re-enable at a larger threshold to avoid rapid switching.
export function suppressMorphLOD(pixels,relativeExtent,profile,previous=false){
 const limit=profile==='performance'?48:profile==='quality'||profile==='realistic'?16:32;
 const tolerance=profile==='performance'?.75:profile==='quality'||profile==='realistic'?.25:.5;
 const hysteresis=previous?1.2:1;
 return Number.isFinite(pixels)&&Number.isFinite(relativeExtent)&&pixels>=0&&relativeExtent>=0&&pixels<=limit*hysteresis&&pixels*relativeExtent<=tolerance*hysteresis;
}
