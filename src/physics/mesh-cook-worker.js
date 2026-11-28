import {cookTriangleMesh} from './triangle-mesh.js';
self.onmessage=({data})=>{
    try{const asset=cookTriangleMesh(data.positions,data.indices,{maxTriangles:data.maxTriangles});self.postMessage({asset},[asset.vertices.buffer,asset.indices.buffer,asset.order.buffer,asset.bvh.buffer,asset.nodes.buffer]);}
    catch(error){self.postMessage({error:String(error.message||error)});}
};
