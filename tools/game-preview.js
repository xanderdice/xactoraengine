import {createServer} from 'node:http';
import {readFile, realpath, stat, rm} from 'node:fs/promises';
import {rmSync} from 'node:fs';
import {resolve, sep, extname} from 'node:path';
import {randomUUID} from 'node:crypto';

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.mat':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.wasm':'application/wasm','.wgsl':'text/plain; charset=utf-8'};
// An ephemeral, read-only package origin. It never delegates to editorRequest.
export async function serveGamePreview(directory,packagePath,editorOrigins){
    const root=await realpath(packagePath),id=randomUUID();
    let closing;
    const cleanup=()=>rmSync(directory,{recursive:true,force:true});
    const server=createServer(async(req,res)=>{
        try{
            if(req.headers.host!==`127.0.0.1:${server.address()?.port}`)throw Error('Invalid host');
            const url=new URL(req.url,'http://127.0.0.1');
            if(url.pathname==='/__preview/close'&&req.method==='POST'){
                if(req.headers.origin!==origin)throw Error('Invalid origin');
                res.writeHead(204,{'Cache-Control':'no-store'});res.once('finish',()=>setImmediate(()=>void close().catch(console.error)));res.end();return;
            }
            if(req.method!=='GET'&&req.method!=='HEAD')throw Error('Read only');
            const path=decodeURIComponent(url.pathname),file=resolve(root,'.'+(path==='/'?'/index.html':path));
            if(!file.startsWith(root+sep))throw Error('Invalid path');
            const canonical=await realpath(file);
            if(!canonical.startsWith(root+sep)||!(await stat(canonical)).isFile())throw Error('Invalid file');
            const body=await readFile(canonical);
            res.writeHead(200,{'Content-Type':types[extname(canonical).toLowerCase()]??'application/octet-stream','Cache-Control':'no-store',
                'X-Content-Type-Options':'nosniff','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
                'Cross-Origin-Resource-Policy':path==='/'||path==='/index.html'?'cross-origin':'same-origin',
                'Content-Security-Policy':`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors ${editorOrigins.join(' ')||"'none'"}`});
            res.end(req.method==='HEAD'?undefined:body);
        }catch{if(!res.headersSent)res.writeHead(404);res.end();}
    });
    function close(){
        if(closing)return closing;
        closing=(async()=>{try{await new Promise((ok,reject)=>{server.close(error=>error?reject(error):ok());server.closeAllConnections();});}finally{process.removeListener('exit',cleanup);await rm(directory,{recursive:true,force:true});}})();
        return closing;
    }
    await new Promise((ok,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);ok();});});
    const origin=`http://127.0.0.1:${server.address().port}`;
    process.once('exit',cleanup);
    return {id,url:origin+'/',close,get closed(){return !!closing;}};
}
