// WGSL instance layout, in floats. The world matrix occupies slots 0–15.
export const INSTANCE=Object.freeze({
    color:16, x:20, y:21, z:22, radius:23,
    receiveShadows:24, occluder:25, windLOD:26, lod:27
});
export const INSTANCE_FLOATS=INSTANCE.lod+1;
export const INSTANCE_BYTES=INSTANCE_FLOATS*Float32Array.BYTES_PER_ELEMENT;

// Visibility storage starts with the compacted indices, followed by one
// two-bit state per instance and, for rigid batches, six local bounds floats.
export const CELL_DEPTH=1, CELL_HIDDEN=2;
export const CELL_BITS=2, CELLS_PER_WORD=32/CELL_BITS, BOUNDS_WORDS=6;
export const maskWords=count=>Math.ceil(count/CELLS_PER_WORD);
export const visibilityWords=(count,bounds)=>count+maskWords(count)+(bounds?BOUNDS_WORDS:0);

// The first 20 bytes are WebGPU DrawIndexedIndirect. The extra word is
// exclusively a diagnostic counter (frustum candidates before Hi-Z).
export const INDIRECT_BYTES = 24;
export const INDIRECT_FRUSTUM_OFFSET = 20;
export function indirectData(indexCount) { return new Uint32Array([indexCount,0,0,0,0,0]); }
export function summarizeGeometry(batches, counts, frustumMeasured, lodCounts=[]) {
    const result={nonEmptyMeshDraws:0,registeredInstances:0,visibleInstances:0,registeredTriangles:0,submittedTriangles:0,registeredVertices:0,submittedVertices:0,submittedIndices:0,frustumInstances:frustumMeasured?0:null};
    for(let i=0;i<batches.length;i++) {
        const b=batches[i], n=counts[2*i], triangles=Math.floor(b.indexCount/3);
        result.registeredInstances+=b.count;result.visibleInstances+=n;
        result.registeredTriangles+=b.count*triangles;result.submittedTriangles+=n*triangles;
        result.registeredVertices+=b.count*b.vertexCount;result.submittedVertices+=n*b.vertexCount;
        result.submittedIndices+=n*b.indexCount;
        if(frustumMeasured)result.frustumInstances+=counts[2*i+1];
    }
    result.lodInstances=[0,0,0,0];result.impostorInstances=0;result.impostorTrianglesSaved=0;result.lodTrianglesSaved=0;
    for(let i=0;i<batches.length;i++){
        const b=batches[i], lc=lodCounts[i];if(!lc){
            const n=counts[2*i];
            result.lodInstances[0]+=n;
            if(n&&b.indexCount)result.nonEmptyMeshDraws+=b.orderedDraws??1;
            continue;
        }
        for(let j=0;j<lc.length;j++){
            const n=lc[j],m=b.levels[j],saved=n*(b.indexCount-m.indexCount);
            if(n&&m.indexCount)result.nonEmptyMeshDraws++;
            if(b.impostor&&j===lc.length-1){result.impostorInstances+=n;result.impostorTrianglesSaved+=saved/3;}else{result.lodInstances[j]+=n;}result.submittedIndices-=saved;result.submittedTriangles-=saved/3;
            result.submittedVertices-=n*(b.vertexCount-m.vertexCount);result.lodTrianglesSaved+=saved/3;
        }
    }
    result.culledInstances=result.registeredInstances-result.visibleInstances;
    result.frustumRejected=frustumMeasured?result.registeredInstances-result.frustumInstances:null;
    result.occlusionRejected=frustumMeasured?result.frustumInstances-result.visibleInstances:null;
    return result;
}
