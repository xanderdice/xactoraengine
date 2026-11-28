import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const mod=path=>import(pathToFileURL(join(process.cwd(),path)));
const {EditorProjects,editorRequest}=await mod('tools/editor-projects.js');
const {projectRequest,PREVIEW_SIZE}=await mod('editor/projects.js');
const {encodeAsset}=await mod('editor/project-resources.js');
const {World}=await mod('src/core/world.js');
const {serializeScene}=await mod('src/core/scene.js');
const dir=await mkdtemp(join(tmpdir(),'xe42-bench-')),service=new EditorProjects(dir),world=new World();
const p=await service.run('create',{base:dir,name:'Preview',document:serializeScene(world.createEntity('Main'),{format:'entities'})});
const {id}=await service.run('assetCreate',{project:p.path,kind:'material',name:'Stone'}),{key}=await service.run('previewRead',{project:p.path,id});
const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');
const original=globalThis.fetch;let bodyBytes={};globalThis.fetch=(path,options)=>{bodyBytes[options.body instanceof Blob?'binary':'legacy']=options.body instanceof Blob?options.body.size:Buffer.byteLength(options.body);return original(new URL(path,`http://127.0.0.1:${server.address().port}`),options);};
const pixels=new Uint8Array(PREVIEW_SIZE**2*4);for(let i=0;i<pixels.length;i++)pixels[i]=i%251;
const samples={legacy:[],binary:[]};
try{for(let i=0;i<60;i++)for(const kind of i%2?['binary','legacy']:['legacy','binary']){
 const start=performance.now(),data={project:p.path,id,key,...(kind==='binary'?{file:new Blob([pixels])}:{base64:encodeAsset(pixels)})},prep=performance.now()-start;
 const result=await projectRequest('previewWrite',data);if(!result.stored)throw Error('not stored');const total=performance.now()-start;
 if(i>=10)samples[kind].push({prep,total});await unlink(join(service.previewDir,key));service.previewKeys.delete(key);
}
const percentile=(arr,p)=>arr.slice().sort((a,b)=>a-b)[Math.ceil(arr.length*p)-1];
for(const [kind,values] of Object.entries(samples))console.log(kind,bodyBytes[kind],JSON.stringify(Object.fromEntries(['prep','total'].map(k=>[k,[.5,.95,.99].map(p=>percentile(values.map(v=>v[k]),p))]))));
}finally{globalThis.fetch=original;await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
