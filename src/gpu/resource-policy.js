// Advisory budgets for tracked allocations, not a measurement of physical VRAM.
const MiB=1048576;
const profiles=['auto','performance','balanced','realistic','manual'];
export function resourcePlan(profile='auto',memoryHint=globalThis.navigator?.deviceMemory){
 if(!profiles.includes(profile))throw Error('Perfil de calidad inválido');
 const known=Number.isFinite(memoryHint)&&memoryHint>0;
 const tier=known&&memoryHint<=2?'small':known&&memoryHint>=8?'large':'medium';
 const mode=profile==='auto'?(tier==='small'?'performance':'balanced'):profile==='manual'?'balanced':profile;
 const limits={small:[128,48,16],medium:[256,96,32],large:[512,192,64]}[tier];
 const multiplier=mode==='performance'?.75:mode==='realistic'?1.25:1;
 return {profile,tier,memoryHint:known?memoryHint:null,trackedTarget:Math.floor(limits[0]*multiplier)*MiB,textureBudget:Math.floor(limits[1]*multiplier)*MiB,lodBudget:Math.floor(limits[2]*multiplier)*MiB,animationPreset:mode,lodProfile:mode==='realistic'?'quality':mode,targetFPS:tier==='small'?30:60};
}
export class ResourcePolicy {
 constructor(resources,memoryHint=globalThis.navigator?.deviceMemory){this.resources=resources;this.memoryHint=memoryHint??null;this.plan=resourcePlan('auto',this.memoryHint);this.pendingLODBytes=0;this.pendingImportBytes=0;this.pendingDecodedBytes=0;this.deniedLOD=0;this.textureWarning=null;}
 configure(profile){const next=resourcePlan(profile,this.memoryHint);this.plan=profile==='manual'?{...this.plan,profile}:next;return this.plan;}
 streamingSourceBudget(other=0){return Math.max(0,Math.floor(this.plan.trackedTarget/4)-other);}
 // Independent budgets for encoded sources and explicitly accounted decoded arrays.
 audioVoiceBudget(){return this.plan.tier==='small'?16:this.plan.tier==='large'?64:32;}
 decodedImportBudget(){return Math.floor(this.plan.trackedTarget/2);}
 adjustImportBytes(delta,decoded=false){
  const key=decoded?'pendingDecodedBytes':'pendingImportBytes';
  const next=this[key]+delta;
  if(!Number.isSafeInteger(next)||next<0)throw Error('Invalid import reservation');
  if(delta>0&&next>(decoded?this.decodedImportBudget():this.streamingSourceBudget()))throw Error(decoded?'GLB aggregate decoded budget exceeded':'GLB aggregate input budget exceeded');
  this[key]=next;
 }
 // A short revisit window (ten existing 100 ms visibility refresh intervals).
 // Cold pages consume the existing streaming allowance, never an extra budget.
 streamingCacheTTL(){return 1000;}
 streamingCacheBudget(){return Math.floor(this.plan.trackedTarget/64);}
 streamingBudget(own,other=0){return Math.max(0,Math.min(Math.floor(this.plan.trackedTarget/8)-other,this.plan.trackedTarget-this.resources.bytes+own-this.pendingLODBytes));}
 availableLOD(){return Math.max(0,Math.floor(Math.min(this.plan.lodBudget-this.resources.optionalLODBytes-this.pendingLODBytes,this.plan.trackedTarget-this.resources.bytes-this.pendingLODBytes)));}
 reserveLOD(estimate,requested=Infinity){if(!Number.isSafeInteger(estimate)||estimate<0||!(requested===Infinity||Number.isSafeInteger(requested)&&requested>=0))throw Error('Invalid LOD reservation');let remaining=Math.min(estimate,requested,this.availableLOD());if(!remaining){this.deniedLOD++;return null;}this.pendingLODBytes+=remaining;const policy=this;let closed=false;return {get remaining(){return remaining;},canFit(bytes){return !closed&&Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=remaining&&policy.resources.bytes+policy.pendingLODBytes<=policy.plan.trackedTarget&&policy.resources.optionalLODBytes+policy.pendingLODBytes<=policy.plan.lodBudget;},commit(buffers){if(closed)throw Error('LOD reservation closed');const unique=[...new Set(buffers.filter(Boolean))];let bytes=0;for(const b of unique){const info=policy.resources.live.get(b);if(!info||info.optionalLOD)throw Error('Invalid LOD allocation');bytes+=info.bytes;}if(bytes>remaining)throw Error('LOD reservation exceeded');for(const b of unique)policy.resources.markOptionalLOD(b);remaining-=bytes;policy.pendingLODBytes-=bytes;},close(){if(closed)return;closed=true;policy.pendingLODBytes-=remaining;remaining=0;}};}
 report(){return {...this.plan,trackedBytes:this.resources.bytes,importSourcePendingBytes:this.pendingImportBytes,importSourceBudget:this.streamingSourceBudget(),importDecodedPendingBytes:this.pendingDecodedBytes,importDecodedBudget:this.decodedImportBudget(),lodResidentBytes:this.resources.optionalLODBytes,lodPendingBytes:this.pendingLODBytes,lodAvailableBytes:this.availableLOD(),deniedLOD:this.deniedLOD,overTrackedTarget:this.resources.bytes>this.plan.trackedTarget,overLODBudget:this.resources.optionalLODBytes>this.plan.lodBudget,textureWarning:this.textureWarning};}
}
export const alignedBytes=n=>Math.ceil(n/4)*4;
export const staticLODBytes=g=>alignedBytes(g.vertices.byteLength)+alignedBytes(g.indices.byteLength)+(g.uv2?alignedBytes(g.uv2.byteLength):0);
