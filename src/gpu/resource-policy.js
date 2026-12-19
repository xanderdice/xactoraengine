import {choice,freezeSchema} from '../core/settings-schema.js';
// Advisory budgets for tracked allocations, not a measurement of physical VRAM.
const MiB=1048576;
const CONSTRAINED_MEMORY_GB=4;
const CONSTRAINED_LOGICAL_CORES=4;
const MIN_PARALLEL_CORES=6;
const MIN_PARALLEL_MEMORY_GB=4;

// Uploads use either constraint; the initial light quality profile requires both.
export function isConstrainedHardware(memoryHint,cores,match='either') {
 const limitedMemory=memoryHint>0&&memoryHint<=CONSTRAINED_MEMORY_GB;
 const limitedCPU=cores>0&&cores<=CONSTRAINED_LOGICAL_CORES;
 return match==='both' ? limitedMemory&&limitedCPU : limitedMemory||limitedCPU;
}
export const qualityProfiles=Object.freeze(['performance','balanced','realistic','auto','manual']);
export const subsystemQualityProfiles=Object.freeze([...qualityProfiles,'global']);
export function resolveQualityPreset(preset,policy){
 if(!subsystemQualityProfiles.includes(preset))throw Error('Invalid subsystem quality preset');
 if(preset==='global')return policy?.plan.animationPreset??resourcePlan('auto',policy?.memoryHint).animationPreset;
 if(preset==='auto')return resourcePlan('auto',policy?.memoryHint).animationPreset;
 return preset;
}
export function resourcePlan(profile='auto',memoryHint=globalThis.navigator?.deviceMemory){
 if(!qualityProfiles.includes(profile))throw Error('Perfil de calidad inválido');
 const known=Number.isFinite(memoryHint)&&memoryHint>0;
 const tier=known&&memoryHint<=2?'small':known&&memoryHint>=8?'large':'medium';
 const mode=profile==='auto'?(tier==='small'?'performance':'balanced'):profile==='manual'?'balanced':profile;
 const limits={small:[128,48,16],medium:[256,96,32],large:[512,192,64]}[tier];
 const multiplier=mode==='performance'?.75:mode==='realistic'?1.25:1;
 return {profile,tier,memoryHint:known?memoryHint:null,trackedTarget:Math.floor(limits[0]*multiplier)*MiB,textureBudget:Math.floor(limits[1]*multiplier)*MiB,lodBudget:Math.floor(limits[2]*multiplier)*MiB,animationPreset:mode,lodProfile:mode==='realistic'?'quality':mode,targetFPS:tier==='small'?30:60};
}
// Tracked allocations and outstanding LOD reservations share one target.
// A missing policy is unbounded (resource-only clients and test fixtures).
export function fitsTrackedBudget(resources,policy,additional=0){
 return resources.bytes+(policy?.pendingLODBytes??0)+additional<=(policy?.plan?.trackedTarget??Infinity);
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
  if(delta>0&&next>(decoded?this.decodedImportBudget():this.streamingSourceBudget()))throw Error(decoded?'Asset aggregate decoded budget exceeded':'Asset aggregate input budget exceeded');
  this[key]=next;
  this.refreshPhysicsAdmission();
 }
 // One admission signal for the authoritative scene Worker. No new hardware
 // requirement: lack of isolation or memory hints keeps the serial solver.
 openPhysicsAdmission(cores,resourceWorkers=0){
  if(globalThis.crossOriginIsolated!==true||typeof SharedArrayBuffer!=='function'||this.physicsControl)return null;
  if(physicsWorkerPlan({cores,memoryHint:this.memoryHint,availableBytes:4*MiB,requiredBytes:1}).lanes!==2)return null;
  const control=new Int32Array(new SharedArrayBuffer(4));
  this.physicsControl=control;this.physicsCores=cores;this.physicsAdmissionInputs=null;this.refreshPhysicsAdmission(resourceWorkers);
  return control;
 }
 refreshPhysicsAdmission(resourceWorkers=this.physicsResourceWorkers??0){
  if(!this.physicsControl)return;
  this.physicsResourceWorkers=resourceWorkers;
  const availableBytes=Math.max(0,Math.min(4*MiB,this.streamingSourceBudget(this.pendingImportBytes),this.decodedImportBudget()-this.pendingDecodedBytes));
  const competing=resourceWorkers+Number(this.pendingImportBytes>0||this.pendingDecodedBytes>0),previous=this.physicsAdmissionInputs;
  if(previous&&previous.cores===this.physicsCores&&previous.memoryHint===this.memoryHint&&previous.competing===competing&&previous.availableBytes===availableBytes)return;
  const plan=physicsWorkerPlan({cores:this.physicsCores,memoryHint:this.memoryHint,resourceWorkers:competing,availableBytes,requiredBytes:1});
  this.physicsAdmissionInputs={cores:this.physicsCores,memoryHint:this.memoryHint,competing,availableBytes};
  const admitted=plan.lanes===2?availableBytes:0;if(Atomics.load(this.physicsControl,0)!==admitted)Atomics.store(this.physicsControl,0,admitted);
 }
 closePhysicsAdmission(control){if(control&&this.physicsControl===control){Atomics.store(control,0,0);this.physicsControl=null;this.physicsAdmissionInputs=null;}}
 // A short revisit window (ten existing 100 ms visibility refresh intervals).
 // Cold pages consume the existing streaming allowance, never an extra budget.
 streamingCacheTTL(){return 1000;}
 streamingCacheBudget(){return Math.floor(this.plan.trackedTarget/64);}
 streamingBudget(own,other=0){return Math.max(0,Math.min(Math.floor(this.plan.trackedTarget/8)-other,this.plan.trackedTarget-this.resources.bytes+own-this.pendingLODBytes));}
 availableLOD(){return Math.max(0,Math.floor(Math.min(this.plan.lodBudget-this.resources.optionalLODBytes-this.pendingLODBytes,this.plan.trackedTarget-this.resources.bytes-this.pendingLODBytes)));}
 reserveLOD(estimate,requested=Infinity){if(!Number.isSafeInteger(estimate)||estimate<0||!(requested===Infinity||Number.isSafeInteger(requested)&&requested>=0))throw Error('Invalid LOD reservation');let remaining=Math.min(estimate,requested,this.availableLOD());if(!remaining){this.deniedLOD++;return null;}this.pendingLODBytes+=remaining;const policy=this;let closed=false;return {get remaining(){return remaining;},canFit(bytes){return !closed&&Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=remaining&&fitsTrackedBudget(policy.resources,policy)&&policy.resources.optionalLODBytes+policy.pendingLODBytes<=policy.plan.lodBudget;},commit(buffers){if(closed)throw Error('LOD reservation closed');const unique=[...new Set(buffers.filter(Boolean))];let bytes=0;for(const b of unique){const info=policy.resources.live.get(b);if(!info||info.optionalLOD)throw Error('Invalid LOD allocation');bytes+=info.bytes;}if(bytes>remaining)throw Error('LOD reservation exceeded');for(const b of unique)policy.resources.markOptionalLOD(b);remaining-=bytes;policy.pendingLODBytes-=bytes;},close(){if(closed)return;closed=true;policy.pendingLODBytes-=remaining;remaining=0;}};}
 report(){return {...this.plan,trackedBytes:this.resources.bytes,importSourcePendingBytes:this.pendingImportBytes,importSourceBudget:this.streamingSourceBudget(),importDecodedPendingBytes:this.pendingDecodedBytes,importDecodedBudget:this.decodedImportBudget(),lodResidentBytes:this.resources.optionalLODBytes,lodPendingBytes:this.pendingLODBytes,lodAvailableBytes:this.availableLOD(),deniedLOD:this.deniedLOD,overTrackedTarget:this.resources.bytes>this.plan.trackedTarget,overLODBudget:this.resources.optionalLODBytes>this.plan.lodBudget,textureWarning:this.textureWarning};}
}
export const alignedBytes=n=>Math.ceil(n/4)*4;
export const staticLODBytes=g=>alignedBytes(g.vertices.byteLength)+alignedBytes(g.indices.byteLength)+(g.uv2?alignedBytes(g.uv2.byteLength):0);
// A lane includes the simulation coordinator;
// leave CPU capacity for Main/browser and avoid competing resource workers.
// Explicit transfer/trace bytes are not a measurement of worker heap/RAM.
export function physicsWorkerPlan({cores,memoryHint,resourceWorkers=0,availableBytes,requiredBytes}){
 if(!Number.isSafeInteger(resourceWorkers)||resourceWorkers<0||!Number.isSafeInteger(availableBytes)||availableBytes<0||!Number.isSafeInteger(requiredBytes)||requiredBytes<1)throw Error('Invalid physics worker budget');
 let reason='admitted';
 if(availableBytes<requiredBytes)reason='explicit-byte-budget';
 else if(!Number.isFinite(cores)||cores<MIN_PARALLEL_CORES||!Number.isFinite(memoryHint)||memoryHint<MIN_PARALLEL_MEMORY_GB)reason='hardware-hint';
 else if(resourceWorkers>0||cores-resourceWorkers<MIN_PARALLEL_CORES)reason='resource-contention';
 return {lanes:reason==='admitted'?2:1,reason,cores:cores??null,memoryHint:memoryHint??null,resourceWorkers,availableBytes,requiredBytes};
}

export const qualityField=freezeSchema(choice('auto',qualityProfiles));
export const subsystemQualityField=freezeSchema(choice('global',subsystemQualityProfiles));
