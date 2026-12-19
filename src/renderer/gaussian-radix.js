// Stable LSD radix sort, 4 bits per pass. One histogram per 256 records;
// scan the group histograms in digit-major order, then scatter disjoint ranks.
export const SPLAT_RADIX_GROUP=256,SPLAT_RADIX_BINS=16,SPLAT_RADIX_PASSES=8;
export const splatRadixStages=Object.freeze(Array.from({length:SPLAT_RADIX_PASSES},(_,i)=>i*4));
export const gaussianSortWGSL=/* wgsl */`
struct Key { depth:u32,index:u32 }
struct RadixParams { groups:u32,shift:u32,pad:vec2u }
@group(0) @binding(0) var<storage,read> src:array<Key>;
@group(0) @binding(1) var<storage,read_write> dst:array<Key>;
@group(0) @binding(2) var<storage,read_write> histogram:array<u32>;
@group(0) @binding(3) var<uniform> p:RadixParams;
var<workgroup> bins:array<atomic<u32>,16>;
var<workgroup> totals:array<u32,256>;
var<workgroup> masks:array<atomic<u32>,128>;
fn digit(key:Key)->u32{return (key.depth>>p.shift)&15u;}
@compute @workgroup_size(256)
fn countDigits(@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3u){
 if(lane<16u){atomicStore(&bins[lane],0u);}
 workgroupBarrier();
 atomicAdd(&bins[digit(src[group.x*256u+lane])],1u);
 workgroupBarrier();
 if(lane<16u){histogram[lane*p.groups+group.x]=atomicLoad(&bins[lane]);}
}
// Each lane scans one contiguous section of one digit. Prefixing the 256
// section totals gives both the global digit base and all group offsets.
@compute @workgroup_size(256)
fn scanDigits(@builtin(local_invocation_index) lane:u32){
 let d=lane/16u;let span=(p.groups+15u)/16u;
 let start=min((lane%16u)*span,p.groups);let end=min(start+span,p.groups);
 var sum=0u;
 for(var block=start;block<end;block++){let i=d*p.groups+block;let n=histogram[i];histogram[i]=sum;sum+=n;}
 totals[lane]=sum;
 workgroupBarrier();
 var offset=0u;
 for(var i=0u;i<lane;i++){offset+=totals[i];}
 for(var block=start;block<end;block++){let i=d*p.groups+block;histogram[i]+=offset;}
}
// A bit mask per digit and 32-lane segment supplies a deterministic local
// rank using population counts. No subgroup extensions or atomic scatter order.
@compute @workgroup_size(256)
fn scatterDigits(@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3u){
 if(lane<128u){atomicStore(&masks[lane],0u);}
 workgroupBarrier();
 let key=src[group.x*256u+lane];let d=digit(key);
 let word=lane/32u;let bit=lane%32u;let base=d*8u;
 atomicOr(&masks[base+word],1u<<bit);
 workgroupBarrier();
 var rank=0u;
 for(var w=0u;w<word;w++){rank+=countOneBits(atomicLoad(&masks[base+w]));}
 rank+=countOneBits(atomicLoad(&masks[base+word])&((1u<<bit)-1u));
 dst[histogram[d*p.groups+group.x]+rank]=key;
}
`;

// Dispatch boundaries make each histogram/scan/scatter visible to the next
// stage. Eight even ping-pong passes leave the sorted keys in the input buffer.
export function encodeSplatRadix(pass,pipelines,sortGroups,alignment,groups){
 for(let i=0;i<splatRadixStages.length;i++){
  pass.setPipeline(pipelines.countDigits);pass.setBindGroup(0,sortGroups[i&1],[i*alignment]);pass.dispatchWorkgroups(groups);
  pass.setPipeline(pipelines.scanDigits);pass.dispatchWorkgroups(1);
  pass.setPipeline(pipelines.scatterDigits);pass.dispatchWorkgroups(groups);
 }
}
