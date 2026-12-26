import { cameraViewTarget } from '../core/camera.js';
import {lookAt,perspective,multiply,frustumPlanes} from '../core/math.js';
import {boxOcclusionCone,sphereOccludedByBoxCones} from '../renderer/box-occlusion.js';
import {canOcclude,depthSourceEnabled} from '../renderer/material-policy.js';
// Streaming visibility is deliberately a scheduling hint, not a residency veto.
// Bounded CPU work, no GPU readback, no new depth targets, no physics decisions.
export const StreamingHint=Object.freeze({visible:0,outside:1,occluded:2});
export const requestPriority=(distanceSquared,hint)=>distanceSquared*(hint===2?4:hint===1?2:1);
// Conservative frustum corner reach shared by both visual sources.
export function cameraReach(c,r){
 const fov=c?.fov??60,far=c?.far,aspect=Math.max(1,(r.width||1)/(r.height||1));
 if(!c?.enabled||!Number.isFinite(far)||far<=0||!Number.isFinite(fov)||fov<=0||fov>=180)return 0;
 const tan=Math.tan(fov*Math.PI/360),reach=far*Math.hypot(1,tan,tan*aspect);return Number.isFinite(reach)?reach:0;
}
export {worldBounds} from '../core/math.js';
export function boundsDistance2(b,p){let d=0;for(let a=0;a<3;a++){const delta=Math.max(b.low[a]-p[a],p[a]-b.high[a],0);d+=delta*delta;}return d;}
function validBounds(b){return b?.low?.length===3&&b?.high?.length===3&&b.low.every((v,i)=>Number.isFinite(v)&&Number.isFinite(b.high[i])&&v<=b.high[i]);}
export function classifyStreamingBounds(snapshot,b){
 if(!snapshot?.planes||!validBounds(b))return StreamingHint.visible;
 const {planes,eye,cones}=snapshot,d=boundsDistance2(b,eye),radius=Math.hypot(...b.high.map((v,i)=>(v-b.low[i])*.5));
 // Keep imminent/near objects at normal priority even if behind camera.
 if(d<=radius*radius)return StreamingHint.visible;
 for(let i=0;i<24;i+=4){let x=planes[i+3],margin=1e-5;for(let a=0;a<3;a++){const n=planes[i+a],p=n>=0?b.high[a]:b.low[a];x+=n*p;margin+=Math.abs(n*p)*1e-5;}if(x < -margin)return StreamingHint.outside;}
 if(snapshot.cells?.containsHiddenBounds(eye,b))return StreamingHint.occluded;
 if(cones.length){const m=new Float64Array(16);for(let a=0;a<3;a++)m[12+a]=(b.low[a]+b.high[a])*.5;if(sphereOccludedByBoxCones(cones,m,radius))return StreamingHint.occluded;}
 return StreamingHint.visible;
}
export function chunkDirectionHint(snapshot,x,z,size){
 if(!snapshot?.planes)return 0;const {eye,forward}=snapshot,h=Math.hypot(forward[0],forward[2]);if(h<.25)return 0;
 const dx=(x+.5)*size-eye[0],dz=(z+.5)*size-eye[2],radius=size*Math.SQRT1_2;
 if(Math.hypot(dx,dz)<=size*2)return 0;
 // Unknown height: only a coarse horizontal back-facing hint. Never claim occlusion.
 return dx*forward[0]+dz*forward[2] < -radius*h ? StreamingHint.outside:0;
}
export function sameBoxCones(a,b){
 if(a===b)return true;
 if(!a||!b||a.length!==b.length)return false;
 for(let i=0;i<a.length;i++){
  const x=a[i],y=b[i];
  if(x.axis!==y.axis||x.sign!==y.sign||x.distance!==y.distance||x.pixelScale!==y.pixelScale||x.eye.length!==y.eye.length||x.sides.length!==y.sides.length)return false;
  for(let j=0;j<x.eye.length;j++)if(x.eye[j]!==y.eye[j])return false;
  for(let j=0;j<x.sides.length;j++){
   if(x.sides[j].length!==y.sides[j].length)return false;
   for(let k=0;k<x.sides[j].length;k++)if(x.sides[j][k]!==y.sides[j][k])return false;
  }
 }
 return true;
}
export class StreamingVisibility{
 constructor(renderer,world){this.r=renderer;this.world=world;this.revision=0;this.scanCount=0;this.lastScan=-Infinity;this.cached=null;this.occluderCandidates=[];}
 snapshot(camera,now=performance.now()){
  const c=camera?.getComponent('camera');if(!camera?.active||!c?.enabled)return null;
  const m=camera.transform.update(),eye=[m[12],m[13],m[14]],target=Array.from(cameraViewTarget(camera,m)),fov=c.fov??60,near=c.near??.1,far=c.far??1000,width=this.r.width||1,height=this.r.height||1,enabled=this.r.culling!==false,occlusion=enabled&&this.r.occlusion?.enabled===true;
  const forward=target.map((v,i)=>v-eye[i]),length=Math.hypot(...forward);if(!eye.every(Number.isFinite)||!target.every(Number.isFinite)||!Number.isFinite(length)||!length||!Number.isFinite(fov)||fov<=0||fov>=180||!Number.isFinite(near)||!Number.isFinite(far)||near<=0||far<=near||width<=0||height<=0)return null;
  const cells=occlusion?this.r.occlusion.cells:null;
  const sig=[...eye,...target,fov,near,far,width,height,enabled,occlusion,cells?.generation,cells?.current?.row.length].join(',');const changed=this.cached?.signature!==sig;
  if(!changed&&(!occlusion||now-this.lastScan<100))return this.cached;
  const planes=enabled?frustumPlanes(multiply(perspective(fov*Math.PI/180,width/height,near,far),lookAt(eye,target))):null,pixelScale=height/(2*Math.tan(fov*Math.PI/360));const cones=[];
  if(occlusion&&planes){
   const valid=item=>item.enabled&&item.actant.active&&item.mesh?.solidBox&&this.r.meshes.has(item.mesh)&&this.r.materials.has(item.material)&&depthSourceEnabled(this.r,item)&&canOcclude(item)&&!item.material.customPipeline;
   if(now-this.lastScan>=100||!this.cached?.occlusion){this.lastScan=now;this.occluderCandidates=[];let visited=0;for(const item of this.world.components.get('render')??[]){if(++visited>128||this.occluderCandidates.length>=8)break;if(valid(item))this.occluderCandidates.push(item);}this.scanCount++;}
   for(const item of this.occluderCandidates){if(!valid(item))continue;const cone=boxOcclusionCone(item.actant.transform.update(),eye,planes,pixelScale);if(cone)cones.push(cone);}
  }else this.occluderCandidates=[];
  if(!changed&&sameBoxCones(this.cached?.cones,cones))return this.cached;
  return this.cached={signature:sig,occlusion,cells,revision:++this.revision,planes,eye,forward:forward.map(v=>v/length),cones,pixelScale};
 }
}
