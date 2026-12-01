// Run: node tests/glb-single-pass-benchmark.mjs /path/to/extracted/version
// Actual project loader and core GLB importer; synthetic metadata, simulated GPU.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root=process.argv[2];
if(!root)throw Error('Provide the extracted version directory');
const {ProjectResources}=await import(pathToFileURL(resolve(root,'editor/project-resources.js')));
const {loadGLB,parseGLB}=await import(pathToFileURL(resolve(root,'src/assets/glb.js')));
const {World}=await import(pathToFileURL(resolve(root,'src/core/world.js')));
const original=await readFile(resolve(root,'editor/audits/assets/lod-sample.glb'));

function input(n){
    if(!n)return original;
    const {json,bin}=parseGLB(original);
    json.extras={benchmark:Array.from({length:n},(_,i)=>({index:i,name:'metadata '+i,values:[i,2,3,4]}))};
    const text=Buffer.from(JSON.stringify(json)),size=(text.length+3)&~3,out=Buffer.alloc(28+size+bin.length);
    out.writeUInt32LE(0x46546c67,0);out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);
    out.writeUInt32LE(size,12);out.writeUInt32LE(0x4e4f534a,16);out.fill(32,20,20+size);text.copy(out,20);
    out.writeUInt32LE(bin.length,20+size);out.writeUInt32LE(0x004e4942,24+size);out.set(bin,28+size);
    return out;
}

for(const n of [0,10000,50000]){
    const bytes=input(n),samples=[],counts=[];
    for(let i=0;i<35;i++){
        const world=new World(),renderer={
            meshes:new Set(),materials:new Set(),resources:{release(){}},
            createMaterial(o){const m={...o,buffer:{}};this.materials.add(m);return m;},
            createMesh(g){const m={indexCount:g.indices.length,vertexCount:g.vertices.length/8,vertex:{},index:{}};this.meshes.add(m);return m;}
        };
        const engine={world,root:world.root,renderer,createActant:name=>world.createActant(name),loadGLB(input,options){return loadGLB(this,input,options);}};
        const resources=new ProjectResources(engine,new Map(),async()=>({path:'model.glb',bytes}));
        let parses=0;const parse=JSON.parse;
        JSON.parse=function(s,...args){const out=parse.call(this,s,...args);if(out?.asset?.version==='2.0')parses++;return out;};
        const start=performance.now();
        try{await resources.load('model');}finally{JSON.parse=parse;}
        const ms=performance.now()-start;
        if(i>=5){samples.push(ms);counts.push(parses);}
        resources.dispose();
    }
    samples.sort((a,b)=>a-b);
    console.log(JSON.stringify({n,bytes:bytes.length,parses:[...new Set(counts)],p50:samples[14],p95:samples[28]}));
}
