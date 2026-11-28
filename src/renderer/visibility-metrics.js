// The first 20 bytes are WebGPU DrawIndexedIndirect. The extra word is
// exclusively a diagnostic counter (frustum candidates before Hi-Z).
export const INDIRECT_BYTES = 24;
export const INDIRECT_FRUSTUM_OFFSET = 20;
export function indirectData(indexCount) { return new Uint32Array([indexCount,0,0,0,0,0]); }
export function summarizeGeometry(batches, counts, frustumMeasured, lodCounts=[]) {
    const result={registeredInstances:0,visibleInstances:0,registeredTriangles:0,submittedTriangles:0,registeredVertices:0,submittedVertices:0,submittedIndices:0,frustumInstances:frustumMeasured?0:null};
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
        const b=batches[i], lc=lodCounts[i];if(!lc){result.lodInstances[0]+=counts[2*i];continue;}
        for(let j=0;j<lc.length;j++){
            const n=lc[j],m=b.levels[j],saved=n*(b.indexCount-m.indexCount);
            if(b.impostor&&j===lc.length-1){result.impostorInstances+=n;result.impostorTrianglesSaved+=saved/3;}else{result.lodInstances[j]+=n;}result.submittedIndices-=saved;result.submittedTriangles-=saved/3;
            result.submittedVertices-=n*(b.vertexCount-m.vertexCount);result.lodTrianglesSaved+=saved/3;
        }
    }
    result.culledInstances=result.registeredInstances-result.visibleInstances;
    result.frustumRejected=frustumMeasured?result.registeredInstances-result.frustumInstances:null;
    result.occlusionRejected=frustumMeasured?result.frustumInstances-result.visibleInstances:null;
    return result;
}
