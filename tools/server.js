import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {realpath,stat,readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {serveFile} from './media-stream.js';
import {EditorProjects,editorRequest} from './editor-projects.js';
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const {version}=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
const port=Number(process.env.PORT??8918);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.wgsl':'text/plain; charset=utf-8','.glb':'model/gltf-binary','.ktx2':'image/ktx2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const headers={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"};
const projects=new EditorProjects(undefined,root);
projects.previewOrigins=[`http://127.0.0.1:${port}`,`http://localhost:${port}`];
const server=createServer(async(req,res)=>{
 try{
  if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host))throw Error('Forbidden');
  const url=new URL(req.url,`http://127.0.0.1:${port}`),path=decodeURIComponent(url.pathname);
  if(path==='/__editor/project'){await editorRequest(req,res,projects);return;}
  if(path==='/__editor/media'){await projects.serveAsset(req,res,url);return;}
  if(!['GET','HEAD'].includes(req.method))throw Error('Read only');
  if(path==='/__engine/version'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({version}));return;}
  if(path==='/'){res.writeHead(302,{Location:'/editor/'});res.end();return;}
  if(path.startsWith('/projects/')&&!path.startsWith('/projects/demo/'))throw Error('Forbidden');
  if(!/^\/(src|editor|game|projects|lab|vendor|examples)\//.test(path)||path.includes('\\')||path.split('/').some(s=>s==='..'||s.startsWith('.')&&s!=='.xactora-textures'))throw Error('Forbidden');
  let file=resolve(root,'.'+path);if(!file.startsWith(root+sep))throw Error('Forbidden');
  if((await stat(file)).isDirectory())file=resolve(file,'index.html');
  const canonical=await realpath(file),area=path.split('/')[1];
  if(!canonical.startsWith(resolve(root,area)+sep))throw Error('Forbidden');
  await serveFile(req,res,canonical,{...headers,'Content-Type':types[extname(canonical)]??'application/octet-stream'});
 }catch(error){if(!res.headersSent)res.writeHead(404);res.end('Not found');}
});
server.listen(port,'127.0.0.1',()=>{const address=`http://127.0.0.1:${port}/editor/`;console.log(`Xactora Engine ${version}: ${address}`);if(process.argv.includes('--open')&&process.platform==='win32'){const browser=spawn('rundll32.exe',['url.dll,FileProtocolHandler',address],{detached:true,stdio:'ignore',windowsHide:true});browser.on('error',error=>console.error(error.message));browser.unref();}});

for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{Promise.resolve(projects.preview?.close()).catch(console.error).finally(()=>process.exit(0));});
