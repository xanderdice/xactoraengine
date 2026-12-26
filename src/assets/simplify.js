// Deterministic vertex clustering, a lightweight preliminary simplifier.
// Preserves coarse normal and UV discontinuities; not an error-bounded QEM solver.
export function simplifyGeometry(g, cells,{vertexKeys=null,representative=false}={}){
    if(g.uv2)return g;
    const v=g.vertices, ix=g.indices, min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<v.length;i+=8)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[i+k]);max[k]=Math.max(max[k],v[i+k]);}
    const step=Math.max(...max.map((x,k)=>x-min[k]))/cells;
    if(!(step>0))return g;
    const groups=new Map(), remap=new Uint32Array(v.length/8), accum=[];
    for(let i=0;i<v.length;i+=8){
        const p=[0,1,2].map(k=>Math.floor((v[i+k]-min[k])/step+0.5));
        const normal=[3,4,5].map(k=>Math.round(v[i+k]*2));
        const uv=[6,7].map(k=>Math.floor(v[i+k]*cells/2+0.5));
        const key=[...p,...normal,...uv].join(':')+(vertexKeys?':'+vertexKeys[i/8]:'');let id=groups.get(key);
        if(id===undefined){id=accum.length;groups.set(key,id);accum.push(new Float64Array(9));}
        remap[i/8]=id;const a=accum[id];for(let k=0;k<8;k++)a[k]+=v[i+k];a[8]++;
    }
    const indices=[],seen=new Set();
    for(let i=0;i<ix.length;i+=3){const a=remap[ix[i]],b=remap[ix[i+1]],c=remap[ix[i+2]];if(a===b||b===c||a===c)continue;const key=[a,b,c].sort((x,y)=>x-y).join(':');if(seen.has(key))continue;seen.add(key);indices.push(a,b,c);}
    if(!indices.length)return g;
    // Estimate the largest original-vertex displacement to its cluster centroid.
    // Does not bound surface, normal, UV or silhouette error; conservative profile still needed.
    let maxDisplacement=0;
    const reps=representative?new Int32Array(accum.length).fill(-1):null;
    const scores=representative?new Float64Array(accum.length).fill(Infinity):null;
    if(reps)for(let i=0;i<remap.length;i++){const id=remap[i],a=accum[id],j=i*8,d=(v[j]-a[0]/a[8])**2+(v[j+1]-a[1]/a[8])**2+(v[j+2]-a[2]/a[8])**2;if(d<scores[id]){scores[id]=d;reps[id]=i;}}
    for(let i=0;i<remap.length;i++){
        const a=accum[remap[i]],j=i*8;
        const k=reps?reps[remap[i]]*8:-1;
        maxDisplacement=Math.max(maxDisplacement,Math.hypot(v[j]-(reps?v[k]:a[0]/a[8]),v[j+1]-(reps?v[k+1]:a[1]/a[8]),v[j+2]-(reps?v[k+2]:a[2]/a[8])));
    }
    const compact=new Map(),vertices=[],source=[];
    for(let i=0;i<indices.length;i++){
        const old=indices[i];if(!compact.has(old)){compact.set(old,compact.size);const a=accum[old],n=Math.hypot(a[3],a[4],a[5])||1;if(reps){source.push(reps[old]);vertices.push(...v.subarray(reps[old]*8,reps[old]*8+8));}else vertices.push(a[0]/a[8],a[1]/a[8],a[2]/a[8],a[3]/n,a[4]/n,a[5]/n,a[6]/a[8],a[7]/a[8]);}indices[i]=compact.get(old);
    }
    return {vertices:new Float32Array(vertices),indices:compact.size>65535?new Uint32Array(indices):new Uint16Array(indices),radius:g.radius,...(reps?{sourceVertices:Uint32Array.from(source)}:{}),lodErrorRatio:maxDisplacement/Math.max(2*g.radius,1e-8)};
}
// Exact affine rectangular chart reduction. Reject curved, warped, seamed or
// non-manifold inputs instead of guessing a lightmap parameterization.
function rectangularLightmapLOD(g){
    const v=g.vertices,uv=g.uv2,ix=g.indices,n=v.length/8;
    if(!Number.isInteger(n)||n<4||n>262144||uv.length!==n*2||ix.length%3||ix.length<=6||ix.length>6*n)return null;
    let u0=1,u1=0,v0=1,v1=0;
    for(let i=0;i<uv.length;i+=2){const x=uv[i],y=uv[i+1];if(!(x>=0&&x<=1&&y>=0&&y<=1))return null;u0=Math.min(u0,x);u1=Math.max(u1,x);v0=Math.min(v0,y);v1=Math.max(v1,y);}
    const du=u1-u0,dv=v1-v0;if(!(du>0&&dv>0))return null;
    const corners=[-1,-1,-1,-1];
    for(let i=0;i<n;i++){const x=uv[i*2],y=uv[i*2+1];if((x===u0||x===u1)&&(y===v0||y===v1)){const k=Number(x===u1)+2*Number(y===v1);if(corners[k]!==-1)return null;corners[k]=i;}}
    if(corners.includes(-1))return null;
    const [a,b,c]=corners.map(i=>i*8),dx=[0,1,2].map(k=>v[b+k]-v[a+k]),dy=[0,1,2].map(k=>v[c+k]-v[a+k]);
    if(!(Math.hypot(dx[1]*dy[2]-dx[2]*dy[1],dx[2]*dy[0]-dx[0]*dy[2],dx[0]*dy[1]-dx[1]*dy[0])>0)||!Math.hypot(v[a+3],v[a+4],v[a+5]))return null;
    // Position and base UV must be affine in UV2, with a constant normal.
    for(let i=0;i<n;i++){const x=(uv[i*2]-u0)/du,y=(uv[i*2+1]-v0)/dv;for(let k=0;k<8;k++){
        const expected=k>=3&&k<=5?v[a+k]:v[a+k]+(v[b+k]-v[a+k])*x+(v[c+k]-v[a+k])*y;
        if(!Number.isFinite(expected)||v[i*8+k]!==expected)return null;
    }}
    const edges=new Map();let sign=0,area=0;
    for(let i=0;i<ix.length;i+=3){const a=ix[i],b=ix[i+1],c=ix[i+2];if(a>=n||b>=n||c>=n||a<0||b<0||c<0)return null;
        const ax=uv[a*2],ay=uv[a*2+1],d=(uv[b*2]-ax)*(uv[c*2+1]-ay)-(uv[b*2+1]-ay)*(uv[c*2]-ax);
        if(!d||sign&&Math.sign(d)!==sign)return null;sign=Math.sign(d);area+=Math.abs(d);
        for(const [x,y] of [[a,b],[b,c],[c,a]]){const key=Math.min(x,y)*n+Math.max(x,y),dir=x<y?1:-1,old=edges.get(key);if(old===undefined)edges.set(key,dir);else if(old===-dir)edges.set(key,0);else return null;}
    }
    if(Math.abs(area-2*du*dv)>2*du*dv*1e-9)return null;
    for(const [key,dir] of edges)if(dir){const a=Math.floor(key/n)*2,b=(key%n)*2;if(!((uv[a]===uv[b]&&(uv[a]===u0||uv[a]===u1))||(uv[a+1]===uv[b+1]&&(uv[a+1]===v0||uv[a+1]===v1))))return null;}
    const vertices=new Float32Array(32),uv2=new Float32Array(8);
    corners.forEach((i,k)=>{vertices.set(v.subarray(i*8,i*8+8),k*8);uv2.set(uv.subarray(i*2,i*2+2),k*2);});
    return {vertices,uv2,indices:new Uint16Array(sign>0?[0,1,3,0,3,2]:[0,3,1,0,2,3]),radius:g.radius,lodErrorRatio:0};
}
export function generateLODs(g,{ratios=[.55,.28,.12],minTriangles=64,vertexKeys=null,representative=false,adaptiveLast=false}={}){
    if(!Array.isArray(ratios)||ratios.length>3||ratios.some((v,i)=>!(v>0&&v<1)||(i>0&&v>=ratios[i-1])))throw Error('Ratios LOD inválidos');
    if(!ratios.length)return [];
    if(g.indices.length/3<minTriangles){
        const empty=[];
        Object.defineProperty(empty,'diagnostic',{value:`Malla con ${g.indices.length/3} triángulos; mínimo ${minTriangles}`});
        return empty;
    }
    if(g.uv2){const level=rectangularLightmapLOD(g);return level?[level]:[];}
    const best=ratios.map(()=>null);
    let lastFallback=null;
    const lastTarget=g.indices.length*ratios.at(-1);
    // Keep only the best candidate per ratio (bounded working memory).
    for(const cells of [48,32,24,16,12,8,6,4,3,2,1]){
        const m=simplifyGeometry(g,cells,{vertexKeys,representative});if(m===g||m.indices.length>=g.indices.length||m.indices.length<12)continue;
        // A skin-only last level may be useful even when the target ratio is
        // unattainable. Retain one extra candidate, not the whole search history.
        if(adaptiveLast&&ratios.length===3&&m.indices.length>=lastTarget*.35&&
            (!lastFallback||Math.abs(m.indices.length-lastTarget)<Math.abs(lastFallback.indices.length-lastTarget)))lastFallback=m;
        for(let i=0;i<ratios.length;i++){const target=g.indices.length*ratios[i],n=m.indices.length;
            if(n<=target*1.35&&n>=target*.35&&(!best[i]||Math.abs(n-target)<Math.abs(best[i].indices.length-target)))best[i]=m;
        }
    }
    const results=[];let previous=g.indices.length;
    for(let i=0;i<best.length;i++){
        let m=best[i];
        if(!m&&i===2&&adaptiveLast&&lastFallback&&lastFallback.indices.length<=previous*.75)m=lastFallback;
        if(m&&m.indices.length<previous){results.push(m);previous=m.indices.length;}
    }
    if(results.length<ratios.length){
        Object.defineProperty(results,'diagnostic',{value:g.uv2
            ? 'La malla UV2 solo admite reducción rectangular exacta'
            : `Solo ${results.length}/${ratios.length} niveles: la agrupación de vértices no produjo más mallas progresivas válidas`});
    }
    return results;
}
