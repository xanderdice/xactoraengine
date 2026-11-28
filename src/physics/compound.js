// Immutable local-space compound shape assets. Each instance owns only transformed proxies.
const assets=new WeakSet();
const vec=(value,label,positive=false)=>{
    if(!value||value.length!==3||!Array.from(value).every(v=>Number.isFinite(v)&&(!positive||v>0)))throw Error('Invalid compound '+label);
    return Object.freeze(Array.from(value));
};
export function cookCompound(parts){
    if(!Array.isArray(parts)||parts.length<1||parts.length>32)throw Error('Compound requires 1–32 primitive parts');
    const descriptors=parts.map(p=>{
        if(!p||!['box','sphere'].includes(p.type))throw Error('Unsupported compound primitive');
        const offset=vec(p.offset??[0,0,0],'offset');
        if(p.type==='box')return Object.freeze({type:'box',offset,halfExtents:vec(p.halfExtents??[.5,.5,.5],'half extents',true)});
        const radius=p.radius??.5;if(!Number.isFinite(radius)||radius<=0)throw Error('Invalid compound radius');
        return Object.freeze({type:'sphere',offset,radius});
    });
    const asset=Object.freeze({parts:Object.freeze(descriptors),partCount:descriptors.length});assets.add(asset);return asset;
}
export function compoundShape(asset,m){
    if(!assets.has(asset))throw Error('Compound collider requires a cooked asset');
    const center=[m[12],m[13],m[14]],half=[0,0,0],scale=Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10]));
    const parts=asset.parts.map((p,partIndex)=>{
        const o=p.offset,offset=[m[0]*o[0]+m[4]*o[1]+m[8]*o[2],m[1]*o[0]+m[5]*o[1]+m[9]*o[2],m[2]*o[0]+m[6]*o[1]+m[10]*o[2]];
        const radius=p.type==='sphere'?p.radius*scale:undefined,h=p.halfExtents;
        const ph=radius!==undefined?[radius,radius,radius]:[0,1,2].map(i=>Math.abs(m[i])*h[0]+Math.abs(m[4+i])*h[1]+Math.abs(m[8+i])*h[2]);
        for(let i=0;i<3;i++)half[i]=Math.max(half[i],Math.abs(offset[i])+ph[i]);
        return {offset,half:ph,radius,partIndex};
    });
    return {center,half,parts,asset};
}
export function partShapes(s,center=s.center){
    return s.parts?s.parts.map(p=>({center:center.map((v,i)=>v+p.offset[i]),half:p.half,radius:p.radius,partIndex:p.partIndex})):[s];
}
