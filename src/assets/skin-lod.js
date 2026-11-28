import {generateLODs} from './simplify.js';
// Retain original vertices (not averaged skin weights or morph deltas). Partition
// clusters by dominant bone to avoid collapsing across major articulation boundaries.
export function subsetMorph(morph,source){
 if(!morph)return null;
 const n=source.length,old=morph.data,offset=morph.vertexCount+1;let entries=0;
 for(const v of source)entries+=old[v+1]-old[v];
 const data=new Uint32Array(n+1+entries*7);let cursor=0;
 for(let i=0;i<n;i++){const v=source[i],start=old[v],end=old[v+1];data[i]=cursor;data.set(old.subarray(offset+start*7,offset+end*7),n+1+cursor*7);cursor+=end-start;}data[n]=cursor;
 return {data,radii:morph.radii.slice(),vertexCount:n,targetCount:morph.targetCount,entries,denseBytes:n*morph.targetCount*24};
}
export function skinLODBytes(l){return l.geometry.vertices.byteLength+l.geometry.indices.byteLength+l.geometry.vertices.length/8*20+(l.morph?.data.byteLength??0);}
export function generateSkinLODs(geometry,joints,weights,morph=null,{ratios=[.5,.2,.05],minTriangles=128,maxBytes=16*1024*1024}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<0||!Number.isInteger(minTriangles)||minTriangles<1)throw Error('Invalid skin LOD budget');
 const n=geometry.vertices.length/8;if(joints.length!==n*4||weights.length!==n*4||morph&&morph.vertexCount!==n)throw Error('Invalid skin LOD inputs');
 const result=[];const report=result.diagnostics={requestedRatios:ratios.slice(),baseTriangles:geometry.indices.length/3,candidateTriangles:[],generatedTriangles:[],budgetBytes:maxBytes,usedBytes:0,reason:null};
 if(!maxBytes||geometry.indices.length/3<minTriangles){report.reason=!maxBytes?'budget':'smallMesh';return result;}
 const keys=new Uint8Array(n);for(let i=0;i<n;i++){let k=0;for(let j=1;j<4;j++)if(weights[i*4+j]>weights[i*4+k])k=j;keys[i]=joints[i*4+k];}
 let used=0;
 const candidates=generateLODs(geometry,{ratios,minTriangles,vertexKeys:keys,representative:true,adaptiveLast:true});report.candidateTriangles=candidates.map(g=>g.indices.length/3);
 for(const g of candidates){const source=g.sourceVertices;let entries=0;if(morph)for(const v of source)entries+=morph.data[v+1]-morph.data[v];const estimate=g.vertices.byteLength+g.indices.byteLength+source.length*20+(morph?(source.length+1+entries*7)*4:0);if(used+estimate>maxBytes){report.reason='budget';break;}const js=new Uint8Array(source.length*4),ws=new Float32Array(source.length*4);for(let i=0;i<source.length;i++){js.set(joints.subarray(source[i]*4,source[i]*4+4),i*4);ws.set(weights.subarray(source[i]*4,source[i]*4+4),i*4);}const l={geometry:g,joints:js,weights:ws,morph:subsetMorph(morph,source)};const bytes=skinLODBytes(l);if(used+bytes>maxBytes){report.reason='budget';break;}used+=bytes;result.push(l);}
 report.generatedTriangles=result.map(l=>l.geometry.indices.length/3);report.usedBytes=used;
 report.reason??=result.length<ratios.length?'candidateLimit':'complete';
 return result;
}
