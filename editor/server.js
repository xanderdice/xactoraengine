import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {realpath,stat,readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {serveFile} from './media-stream.js';
import {EditorProjects,editorRequest} from './editor-projects.js';
import {buildFingerprint} from '../tools/build-fingerprint.js';
import {productFixtureDirectory} from '../tools/product-fixtures.js';
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const {version}=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
const port=Number(process.env.PORT??8918);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.wgsl':'text/plain; charset=utf-8','.glb':'model/gltf-binary','.ktx2':'image/ktx2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const headers={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"};
const editorPath=process.argv.includes('--build')?'/build/editor.html':'/editor/public/';
// The native laboratory is also available from the source editor.
// Never silently compile at editor startup. The build is an explicit operator step.
const required=['editor.html','xactora-engine.min.js'];
const missing=[];
for(const name of required){
 const file=await stat(resolve(root,'build',name)).catch(()=>null);
 if(!file?.isFile())missing.push(name);
}
if(!missing.length){
 const compiled=await readFile(resolve(root,'build','xactora-engine.min.js'),'utf8');
 if(!compiled.startsWith(`// Xactora Engine — generated; do not edit.\n// Xactora source SHA256: ${buildFingerprint(root)}\n`))missing.push('runtime desactualizado');
}
if(missing.length){
 console.error(`Motor compilado no disponible (${missing.join(', ')}). Ejecutá START.bat para compilar e iniciar el editor.`);
 process.exitCode=1;
 throw Error('Xactora Engine requires a compiled runtime; run START.bat');
}
const projects=new EditorProjects(undefined,root);
const server=createServer(async(req,res)=>{
 try{
  if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host))throw Error('Forbidden');
  const url=new URL(req.url,`http://127.0.0.1:${port}`),path=decodeURIComponent(url.pathname);
  // Play runs on localhost, a different browser origin from the editor.
  // Authored scripts cannot invoke the privileged project-write endpoint.
  if(path==='/__editor/project'&&req.headers.host!==`127.0.0.1:${port}`)throw Error('Forbidden');
  if(path==='/favicon.ico'&&['GET','HEAD'].includes(req.method)){res.writeHead(204,{'Cache-Control':'public, max-age=86400'});res.end();return;}
  if(path==='/__editor/project'){await editorRequest(req,res,projects);return;}
  if(path.startsWith('/__play/')){await projects.servePlay(req,res,url);return;}
  if(req.headers.host===`localhost:${port}`&&!['/editor/public/play.html','/editor/public/play.js','/build/xactora-engine.min.js'].includes(path))throw Error('Play origin cannot access editor resources');
  if(path==='/__editor/media'){await projects.serveAsset(req,res,url);return;}
  if(!['GET','HEAD'].includes(req.method))throw Error('Read only');
  if(path==='/__engine/version'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({version}));return;}
  if(path==='/'||path==='/editor/'||path==='/editor'){res.writeHead(302,{Location:editorPath});res.end();return;}
  if(path==='/src/core/game-ui.css'){
   await serveFile(req,res,resolve(root,'src/core/game-ui.css'),{...headers,'Content-Type':types['.css'],'Cache-Control':'no-store'});
   return;
  }
  // Serve only the exact viewport regression GLB from the external fixture pack.
  // No arbitrary filesystem paths or project assets are exposed.
  if(path==='/editor/public/audits/assets/lod-sample.glb'){
   const local=resolve(root,'editor/public/audits/assets/lod-sample.glb');
   const external=resolve(productFixtureDirectory(root),'editor/public/audits/assets/lod-sample.glb');
   const selected=(await stat(local).catch(()=>null))?.isFile()?local:external;
   const canonical=await realpath(selected);
   const boundary=selected===local?resolve(root,'editor/public/audits/assets'):resolve(productFixtureDirectory(root),'editor/public/audits/assets');
   if(!canonical.startsWith(await realpath(boundary)+sep))throw Error('Forbidden');
   await serveFile(req,res,canonical,{...headers,'Content-Type':types['.glb'],'Cache-Control':'no-store'});
   return;
  }
  if(path.startsWith('/src/'))throw Error('Source modules are not served to the browser');
  if(path.startsWith('/projects/')&&!path.startsWith('/projects/demo/'))throw Error('Forbidden');
  if(path.startsWith('/build/')&&!['/build/editor.html','/build/xactora-engine.min.js'].includes(path))throw Error('Forbidden');
  if(!/^\/(src|editor\/public|game|projects|lab|vendor|examples|build)\//.test(path)||path.includes('\\')||path.split('/').some(s=>s==='..'||s.startsWith('.')&&s!=='.xactora-textures'))throw Error('Forbidden');
  let file=resolve(root,'.'+path);if(!file.startsWith(root+sep))throw Error('Forbidden');
  if((await stat(file)).isDirectory())file=resolve(file,'index.html');
  const canonical=await realpath(file),area=path.startsWith('/editor/public/')?'editor/public':path.split('/')[1];
  if(!canonical.startsWith(resolve(root,area)+sep))throw Error('Forbidden');
  if(path==='/build/editor.html'){
   // Hash only the single inline module in the exact HTML response, retaining
   // the existing CSP (no unsafe-inline scripts or blob workers).
   const bytes=await readFile(canonical),html=bytes.toString('utf8'),scripts=[...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
   if(scripts.length!==1)throw Error('Invalid built editor');
   const hash=createHash('sha256').update(scripts[0][1]).digest('base64');
   res.writeHead(200,{...headers,'Content-Security-Policy':headers['Content-Security-Policy'].replace("script-src 'self';",`script-src 'self' 'sha256-${hash}';`),'Content-Type':types['.html'],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Length':bytes.length});res.end(req.method==='HEAD'?undefined:bytes);return;
  }
  await serveFile(req,res,canonical,{...headers,'Content-Type':types[extname(canonical)]??'application/octet-stream'});
 }catch(error){if(!res.headersSent)res.writeHead(404);res.end('Not found');}
});
server.listen(port,'127.0.0.1',()=>{const address=`http://127.0.0.1:${port}${editorPath}`;console.log(`Xactora Engine ${version}: ${address}`);if(process.argv.includes('--open')&&process.platform==='win32'){const browser=spawn('rundll32.exe',['url.dll,FileProtocolHandler',address],{detached:true,stdio:'ignore',windowsHide:true});browser.on('error',error=>console.error(error.message));browser.unref();}});

for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close(()=>process.exit(0));server.closeAllConnections();});
