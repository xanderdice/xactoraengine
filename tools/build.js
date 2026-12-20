import {readFileSync,readdirSync,writeFileSync,mkdirSync,renameSync,rmSync,mkdtempSync} from 'node:fs';
import {resolve,dirname,relative,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SourceTextModule} from 'node:vm';
import {spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {buildFingerprint} from './build-fingerprint.js';

// A deliberately restricted compiler for Xactora's own immutable, acyclic
// named-module graph. Native VM linking validates the original ESM contracts.
// No generic JS minifier: preserve source strings, regexes, WGSL and ASI.
const root=fileURLToPath(new URL('../',import.meta.url));
const read=id=>readFileSync(resolve(root,id),'utf8').replace(/\r\n?/g,'\n');
const idOf=(id,path)=>relative(root,resolve(root,dirname(id),path)).split(sep).join('/');
const files=(dir)=>readdirSync(resolve(root,dir),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en')).flatMap(e=>e.isDirectory()?files(`${dir}/${e.name}`):e.name.endsWith('.js')?[`${dir}/${e.name}`]:[]);
const quote=JSON.stringify;
const imports=/^[ \t]*import\s*(\{[^}]+\}|\*\s+as\s+[\w$]+)\s*from\s*(['"])([^'"\r\n]+)\2\s*;/gm;
const reexports=/^[ \t]*export\s*(\{[^}]+\}|\*)\s*(?:from\s*(['"])([^'"\r\n]+)\2\s*)?;/gm;
const declarations=/^[ \t]*export[ \t]+(?=(?:async[ \t]+)?(?:function\b|class\b|const\b))/gm;
const identifier=/^[A-Za-z_$][\w$]*$/;
function names(text){return text.split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const [a,b=a,...rest]=x.split(/\s+as\s+/);if(rest.length||!identifier.test(a)||!identifier.test(b))throw Error(`Unsupported binding ${x}`);return [a,b];});}
function graph(ids){
 const modules=new Map(ids.map(id=>[id,{id,source:read(id)}]));
 for(const m of modules.values())m.native=new SourceTextModule(m.source,{identifier:m.id});
 const target=(m,path)=>{if(!path.startsWith('.'))throw Error(`External static import: ${m.id}: ${path}`);const id=m.id==='editor/public/engine-api.js'&&path==='../../build/xactora-engine.min.js'?mainEntry:idOf(m.id,path);if(m.id.startsWith('src/')&&!id.startsWith('src/'))throw Error(`Engine cannot depend on application modules: ${m.id}: ${id}`);if(!modules.has(id))throw Error(`Missing module: ${id}`);return id;};
 for(const m of modules.values()){
  const edges=[...m.source.matchAll(imports),...m.source.matchAll(reexports)].filter(x=>x[3]).map(x=>target(m,x[3]));
  const native=(m.native.moduleRequests??m.native.dependencySpecifiers).map(x=>target(m,typeof x==='string'?x:x.specifier));
  if(JSON.stringify([...new Set(edges)].sort())!==JSON.stringify([...new Set(native)].sort()))throw Error(`Unsupported static module syntax: ${m.id}`);
  m.edges=edges;
 }
 const visiting=new Set(),done=new Set();function visit(id){if(visiting.has(id))throw Error(`Cyclic imports not supported: ${id}`);if(done.has(id))return;visiting.add(id);for(const d of modules.get(id).edges)visit(d);visiting.delete(id);done.add(id);}for(const id of ids)visit(id);
 return {modules,target};
}
const workerEntries=['src/core/simulation-worker-entry.js','src/physics/contact-worker.js','src/physics/mesh-cook-worker.js','src/assets/lod-worker.js','src/streaming/chunk-worker.js'];
const resourceEntries=['src/assets/glb.js','src/gpu/textures.js','src/streaming/static-partition.js'];
const internalEntry='src/core/scene-manager.js';
const mainEntry='src/index.js';
function emit(m,g,editor=false){
 const prefix=[],suffix=new Map(),stars=[];let code=m.source;
 const get=id=>`__xeGet(${quote(id)})`;
 // Static dependencies execute in declaration order, including re-exports.
 const statements=[...code.matchAll(imports)].map(match=>({match,kind:'import'})).concat([...code.matchAll(reexports)].map(match=>({match,kind:'export'}))).sort((a,b)=>a.match.index-b.match.index);
 let offset=0,body='';
 for(const {match,kind} of statements){const [statement,bindings,,path]=match;body+=code.slice(offset,match.index);offset=match.index+statement.length;
  if(kind==='import'){
   const id=g.target(m,path),namespace=bindings.startsWith('*');
   if(editor&&id.startsWith('src/')){
    if(m.id!=='editor/public/engine-api.js'||id!==mainEntry||!namespace)throw Error(`Editor must import only the engine entry: ${m.id}`);
    prefix.push(`const ${bindings.trim().split(/\s+/).at(-1)}=__xeEngine;`);
   }else if(namespace)prefix.push(`const ${bindings.trim().split(/\s+/).at(-1)}=${get(id)};`);
   else{const list=names(bindings.slice(1,-1));prefix.push(`const {${list.map(([a,b])=>a===b?a:`${a}:${b}`).join(',')}}=${get(id)};`);}
  }
  else{const id=path?g.target(m,path):null;if(editor&&id?.startsWith('src/'))throw Error(`Editor cannot re-export internal engine modules: ${m.id}`);if(id)prefix.push(`${get(id)};`);if(bindings==='*'){if(!id)throw Error('Invalid star export');stars.push(id);}else for(const [a,b] of names(bindings.slice(1,-1)))suffix.set(b,id?`${get(id)}[${quote(a)}]`:a);}
 }
 code=body+code.slice(offset);
 code=code.replace(declarations,'');
 if(editor&&/import\.meta\.url/.test(code))throw Error(`Unhandled editor module URL: ${m.id}`);
 if(!editor){
  // Worker and internal resource entries load the same physical bundle URL.
  code=code.replace(/new URL\((['"])(\.[^'"\r\n]+)\1\s*,\s*import\.meta\.url\)/g,(_,q,path)=>{const id=g.target(m,path);if(!workerEntries.includes(id)&&!resourceEntries.includes(id))throw Error(`Unsupported internal URL ${id}`);return `__xeURL(${quote(id)})`;});
  if(m.id==='src/core/simulation-worker-runtime.js')code=code.replace("await import('./scene-manager.js')",get(internalEntry));
  if(m.id==='src/streaming/chunk-worker.js')code=code.replace('await import(module)','await __xeImportResource(module)');
  if(resourceEntries.includes(m.id))code=code.replace(/import\.meta\.url/g,`__xeURL(${quote(m.id)}).href`);
  if(m.id==='src/streaming/chunk-jobs.js')code=code.replace(/import\.meta\.url/g,'__xeBase.href');
  if(/import\s*\(\s*['"]\./.test(code))throw Error(`Unhandled internal dynamic import: ${m.id}`);
  if(/import\.meta\.url/.test(code))throw Error(`Unhandled module URL: ${m.id}`);
 }
 const exports=Object.getOwnPropertyNames(m.native.namespace);
 for(const id of stars)for(const key of Object.getOwnPropertyNames(g.modules.get(id).native.namespace))if(exports.includes(key)&&!suffix.has(key))suffix.set(key,`${get(id)}[${quote(key)}]`);
 for(const key of exports)if(!suffix.has(key)){if(!identifier.test(key)||key==='default')throw Error(`Unsupported export: ${m.id}: ${key}`);suffix.set(key,key);}
 return `${quote(m.id)}:()=>{\n${prefix.join('\n')}\n${code}\nreturn Object.freeze({${exports.map(key=>`${quote(key)}:${suffix.get(key)}`).join(',')}});\n}`;
}
const cacheCode=`const __xeCache=new Map();\nfunction __xeGet(id){if(__xeCache.has(id))return __xeCache.get(id);const factory=Object.hasOwn(__xeFactories,id)&&__xeFactories[id];if(!factory)throw Error('Unknown Xactora module: '+id);const api=factory();__xeCache.set(id,api);return api;}\n`;
async function build(){
 const sourceIds=files('src').filter(id=>id!=='src/xactoraengine.global.js');
 const editorIds=files('editor/public').filter(id=>!id.startsWith('editor/public/audits/')&&id!=='editor/public/play.js');
 const g=graph([...sourceIds,...editorIds]);
 const reachable=new Set();
 function include(id){
  if(reachable.has(id))return;
  reachable.add(id);
  for(const dependency of g.modules.get(id).edges)include(dependency);
 }
 for(const id of [mainEntry,internalEntry,...workerEntries,...resourceEntries])include(id);
 // The laboratory validates internal engine components against the same compiled runtime.
 for(const id of ["src/assets/glb.js", "src/assets/material-document.js", "src/assets/project-game.js", "src/assets/project-settings.js", "src/assets/texture-transfer.js", "src/core/camera.js", "src/core/cooperative-work.js", "src/core/frame-diagnostics.js", "src/core/scene-settings.js", "src/core/scripts.js", "src/core/world.js", "src/engine.js", "src/gpu/bindings.js", "src/gpu/resource-policy.js", "src/gpu/resources.js", "src/gpu/textures.js", "src/index.js", "src/renderer/environment-video.js", "src/renderer/environment.js", "src/renderer/gaussian-radix.js", "src/renderer/geometry.js", "src/renderer/particle-settings.js", "src/renderer/particles.js", "src/renderer/postprocessing-shaders.js", "src/renderer/volume-settings.js", "src/streaming/static-assets.js", "src/streaming/visual.js"])include(id);
 const engineIds=sourceIds.filter(id=>reachable.has(id));
 for(const m of g.modules.values())if(m.native.status==='unlinked')await m.native.link((path,ref)=>g.modules.get(g.target(g.modules.get(ref.identifier),path)).native);
 const api=Object.getOwnPropertyNames(g.modules.get(mainEntry).native.namespace);
 const engine=`// Xactora Engine — generated; do not edit.\n// Xactora source SHA256: ${buildFingerprint(root)}\nconst __xeBase=new URL(import.meta.url);__xeBase.searchParams.delete('xeModule');__xeBase.hash='';\nfunction __xeURL(id){const url=new URL(__xeBase);url.searchParams.set('xeModule',id);return url;}\nconst __xeWorkers=new Set(${quote(workerEntries)}),__xeResources=new Set(${quote(resourceEntries)});\nasync function __xeImportResource(input){const url=new URL(input,__xeBase);const id=url.searchParams.get('xeModule');if(id&&__xeResources.has(id)&&url.href===__xeURL(id).href)return __xeGet(id);return import(url.href);}\nconst __xeFactories={\n${engineIds.map(id=>emit(g.modules.get(id),g)).join(',\n')}\n};\n${cacheCode}\nexport {__xeGet as __xactoraModule};\nconst __xeEntry=new URL(import.meta.url).searchParams.get('xeModule');\nif(__xeEntry&&!__xeWorkers.has(__xeEntry))throw Error('Unknown Xactora entry');\nconst __xePublic=__xeGet(__xeEntry??${quote(mainEntry)});\nexport const {${api.join(',')}}=__xeEntry?{}:__xePublic;\nif(!__xeEntry&&typeof window!=='undefined'){window.xactoraengine=xactoraengine;window.xactoraengineReady??=Promise.resolve(__xePublic);}\n`;
 // Editor consumes the public module namespace; no access to engine internals.
 const editor=`if(location.protocol==='file:'){\nconst dialog=document.createElement('dialog');\nconst title=document.createElement('h2');title.textContent='Iniciar Xactora Engine';\nconst message=document.createElement('p');message.textContent='El editor necesita el servidor local. Ejecutá START.bat desde la carpeta de Xactora Engine. No abras editor.html directamente.';\ndialog.append(title,message);document.body.append(dialog);dialog.showModal();dialog.addEventListener('cancel',event=>event.preventDefault());\n}else{\nconst __xeEngine=await import('./xactora-engine.min.js');\nconst __xeFactories={\n${editorIds.map(id=>emit(g.modules.get(id),g,true)).join(',\n')}\n};\n${cacheCode}\n__xeGet('editor/public/main.js');\n}\n`;
 const logo='data:image/webp;base64,'+readFileSync(resolve(root,'editor/public/xactoraengine.webp')).toString('base64');
 let html=read('editor/public/index.html').replace('href="xactoraengine.webp"',`href="${logo}"`);
 html=html.replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,path)=>`<style>\n${read(idOf('editor/public/index.html',path)).replaceAll('url("xactoraengine.webp")',`url("${logo}")`)}\n</style>`);
 // HTML raw-text parser must not terminate the embedded module early.
 if(/<\/script/i.test(editor))throw Error('Embedded editor contains a script closing tag');
 if(!html.includes('<script type="module" src="main.js"></script>'))throw Error('Editor entry not found');
 html=html.replace('<script type="module" src="main.js"></script>',()=>`<script type="module">${editor}</script>`);
 const out=resolve(root,process.argv[2]??'build');mkdirSync(out,{recursive:true});
 const stage=mkdtempSync(join(out,'.stage-'));try{
  writeFileSync(join(stage,'xactora-engine.min.js'),engine);writeFileSync(join(stage,'editor.html'),html);
  for(const [label,code] of [['engine',engine],['editor',editor]]){const r=spawnSync(process.execPath,['--input-type=module','--check'],{input:code,encoding:'utf8',maxBuffer:8*1024*1024});if(r.status!==0)throw Error(`${label}: ${r.stderr}`);}
  for(const name of ['xactora-engine.min.js','editor.html'])renameSync(join(stage,name),join(out,name));
  for(const [name,code] of [['xactora-engine.min.js',engine],['editor.html',html]])console.log(`${name}: ${Buffer.byteLength(code)} bytes; gzip estimate ${gzipSync(code).length} bytes; SHA256 ${createHash('sha256').update(code).digest('hex')}`);
  console.log(`Build complete: ${engineIds.length} engine modules, ${editorIds.length} editor modules. Source-safe compaction; no external dependencies.`);
 }finally{rmSync(stage,{recursive:true,force:true});}
}
await build();
