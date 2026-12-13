import {serveFile,mediaType} from './media-stream.js';
import {isEnvironmentVideoAsset} from '../src/assets/environment-document.js';
import { EditorProjects, editorRequest } from './editor-projects.js';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep, extname } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const canonicalRoot=await realpath(root);
const projects = new EditorProjects(undefined,canonicalRoot);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.md': 'text/plain; charset=utf-8', '.wgsl': 'text/plain; charset=utf-8', '.wasm':'application/wasm', '.ktx2':'image/ktx2', '.webp':'image/webp', '.cube':'text/plain; charset=utf-8', '.glb':'model/gltf-binary' };
const {version} = JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
const launch = process.argv.includes('--open');
const port = Number(process.env.PORT ?? (launch ? 8918 : 8080));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT');
const server = createServer(async (req, res) => {
    try {
        const url = new URL(req.url, 'http://localhost');
        const pathname = decodeURIComponent(url.pathname);
        if(pathname === '/__editor/media'){await projects.serveAsset(req,res,url);return;}
        if(pathname === '/__editor/project') { await editorRequest(req,res,projects); return; }
        if (pathname === '/__engine/version') { res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify({version})); return; }
        if (pathname === '/favicon.ico') { res.writeHead(302, {Location:'/editor/xactoraengine.webp','Cache-Control':'no-store'}); res.end(); return; }
        if (pathname === '/') { res.writeHead(302, { Location: (url.searchParams.has('scene')?'/editor/audits/index.html':'/editor/') + url.search }); res.end(); return; }
        if(pathname==='/examples'||pathname.startsWith('/examples/')){const tail=url.pathname.slice('/examples'.length);res.writeHead(308,{Location:'/editor/audits'+(tail||'/')+url.search,'Cache-Control':'no-store'});res.end();return;}
        let file = resolve(root, '.' + pathname);
        if (!file.startsWith(resolve(root) + sep))
            throw Error('Forbidden');
        if ((await stat(file)).isDirectory()) {
            // Relative CSS, scripts and imports must resolve from the directory URL.
            if (!url.pathname.endsWith('/')) {
                const location = url.pathname.replace(/^\/+/, '/') + '/' + url.search;
                res.writeHead(308, { Location: location, 'Cache-Control': 'no-store' });
                res.end();
                return;
            }
            file = resolve(file, 'index.html');
        }
        const canonical=await realpath(file);
        if(!canonical.startsWith(canonicalRoot+sep))throw Error('Forbidden');
        // The Unified Update audit cancels an actual in-flight GLB response.
        // Only this bundled fixture supports controlled delivery; no arbitrary paths or delays.
        if(pathname==='/editor/audits/assets/static-world.glb'&&url.searchParams.get('auditSlow')==='1'){
            const body=await readFile(canonical);
            res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':body.byteLength,'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});
            res.write(body.subarray(0,4096));
            const timer=setTimeout(()=>res.end(body.subarray(4096)),1500);
            res.once('close',()=>clearTimeout(timer));return;
        }
        // Exercise conditional range transport only on the bundled small audit
        // fixture. Hash the exact response bytes, not filesystem timestamps.
        if(pathname==='/editor/audits/assets/animated-robot.glb'&&url.searchParams.get('auditRanges')==='1'){
            const body=await readFile(canonical);
            const tag='"'+createHash('sha256').update(body).digest('hex')+'"',headers={'Content-Type':'model/gltf-binary','Cache-Control':'no-store','Accept-Ranges':'bytes',ETag:tag,'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'};
            const range=req.headers.range;
            if(range&&(!req.headers['if-range']||req.headers['if-range']===tag)){
                const match=/^bytes=(\d+)-(\d+)$/.exec(range),start=Number(match?.[1]),end=Number(match?.[2]);
                if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>=body.length){res.writeHead(416,{...headers,'Content-Range':`bytes */${body.length}`});res.end();return;}
                res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${body.length}`,'Content-Length':end-start+1});res.end(body.subarray(start,end+1));return;
            }
            res.writeHead(200,{...headers,'Content-Length':body.length});res.end(body);return;
        }
        await serveFile(req,res,canonical,{'Content-Type':isEnvironmentVideoAsset(canonical)?mediaType(canonical):types[extname(file)]||'application/octet-stream','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
    }
    catch {
        if(!res.headersSent)res.writeHead(404);
        res.end('Not found');
    }
});
server.on('error', err => {
    console.error(`No se pudo iniciar Xactora Engine ${version}: ${err.message}. Revisá si ya está abierto o cambiá PORT.`); process.exitCode=1;
});
server.on('listening',()=>{
    const actualPort=server.address().port;
    projects.previewOrigins=[`http://127.0.0.1:${actualPort}`,`http://localhost:${actualPort}`];
    const url=`http://127.0.0.1:${actualPort}/${launch ? 'editor/' : ''}`;
    console.log(`Xactora Engine ${version}: ${url}`);
    console.log(`Carpeta: ${root}`);
    if(launch && process.platform==='win32'){
        execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],err=>{if(err)console.log(`Abrí manualmente ${url}`);});
    }
});
server.listen(port,'127.0.0.1');

for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{Promise.resolve(projects.preview?.close()).catch(console.error).finally(()=>process.exit(0));});
