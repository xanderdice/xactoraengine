// Compact immutable local-space triangle mesh. Build once, share across translated static colliders.
import {overlaps} from './spatial.js';
const LEAF=8;
export function cookTriangleMesh(positions,indices,{maxTriangles=65536}={}){
    if(!(positions instanceof Float32Array)||positions.length<9||positions.length%3||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||!indices.length||indices.length%3||indices.length/3>maxTriangles||positions.length/3>maxTriangles*3)throw Error('Invalid triangle mesh payload');
    const vertices=positions.slice(), faces=indices.slice(), count=faces.length/3;
    if(!vertices.every(Number.isFinite)||!faces.every(i=>i<vertices.length/3))throw Error('Invalid triangle mesh vertex/index');
    const order=new Uint32Array(count), boxes=new Float64Array(count*6), centers=new Float64Array(count*3);
    for(let i=0;i<count;i++){
        order[i]=i;const a=faces[i*3]*3,b=faces[i*3+1]*3,c=faces[i*3+2]*3;
        const u=[0,1,2].map(j=>vertices[b+j]-vertices[a+j]),v=[0,1,2].map(j=>vertices[c+j]-vertices[a+j]);
        if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])<=1e-12)throw Error('Degenerate triangle');
        for(let j=0;j<3;j++){const lo=Math.min(vertices[a+j],vertices[b+j],vertices[c+j]),hi=Math.max(vertices[a+j],vertices[b+j],vertices[c+j]);boxes[i*6+j]=lo;boxes[i*6+3+j]=hi;centers[i*3+j]=(lo+hi)*.5;}
    }
    const nodeBounds=[],links=[];
    function build(start,end){const id=links.length/4,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];links.push(0,0,0,0);
        for(let k=start;k<end;k++)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],boxes[order[k]*6+j]);hi[j]=Math.max(hi[j],boxes[order[k]*6+3+j]);}
        nodeBounds.push(...lo,...hi);
        if(end-start<=LEAF){links[id*4+2]=start;links[id*4+3]=end-start;return id;}
        let axis=0;for(let j=1;j<3;j++)if(hi[j]-lo[j]>hi[axis]-lo[axis])axis=j;
        order.subarray(start,end).sort((a,b)=>centers[a*3+axis]-centers[b*3+axis]||a-b);
        const mid=(start+end)>>>1;links[id*4]=build(start,mid);links[id*4+1]=build(mid,end);return id;
    }
    build(0,count);const bvh=new Float32Array(nodeBounds),nodes=new Uint32Array(links);
    return Object.freeze({vertices,indices:faces,order,bvh,nodes,triangleCount:count,bytes:vertices.byteLength+faces.byteLength+order.byteLength+bvh.byteLength+nodes.byteLength});
}
export function meshShape(asset,offset=[0,0,0]){
    if(!asset?.bvh||!asset?.nodes||offset.length!==3||!offset.every(Number.isFinite))throw Error('Invalid cooked triangle mesh');
    const center=offset.map((v,j)=>v+(asset.bvh[j]+asset.bvh[j+3])*.5),half=offset.map((_,j)=>(asset.bvh[j+3]-asset.bvh[j])*.5);
    return {trimesh:true,asset,offset,center,half};
}
function rayBox(o,d,lo,hi,max){let near=0,far=max;for(let j=0;j<3;j++){if(Math.abs(d[j])<1e-12){if(o[j]<lo[j]||o[j]>hi[j])return false;continue;}let a=(lo[j]-o[j])/d[j],b=(hi[j]-o[j])/d[j];if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);if(near>far)return false;}return true;}
export function* meshTriangles(s,b,o=null,d=null,max=Infinity,metrics=null){
    const {asset:a,offset}=s,local={min:b.min.map((v,j)=>v-offset[j]),max:b.max.map((v,j)=>v-offset[j])},origin=o?.map((v,j)=>v-offset[j]),stack=[0];
    while(stack.length){const n=stack.pop(),k=n*6,l=n*4,lo=a.bvh.subarray(k,k+3),hi=a.bvh.subarray(k+3,k+6);if(metrics)metrics.nodes=(metrics.nodes??0)+1;
        if(!overlaps(local,{min:lo,max:hi})||origin&&!rayBox(origin,d,lo,hi,max))continue;
        const count=a.nodes[l+3];if(!count){stack.push(a.nodes[l],a.nodes[l+1]);continue;}
        for(let i=a.nodes[l+2];i<a.nodes[l+2]+count;i++){const face=a.order[i]*3,ia=a.indices[face]*3,ib=a.indices[face+1]*3,ic=a.indices[face+2]*3;
            let outside=false;for(let j=0;j<3;j++){const x=a.vertices[ia+j],y=a.vertices[ib+j],z=a.vertices[ic+j];if(Math.min(x,y,z)>local.max[j]||Math.max(x,y,z)<local.min[j]){outside=true;break;}}if(outside)continue;
            const t=[ia,ib,ic].map(v=>offset.map((x,k)=>x+a.vertices[v+k]));if(metrics){metrics.triangles=(metrics.triangles??0)+1;metrics.face=face/3;}yield t;}
    }
}
