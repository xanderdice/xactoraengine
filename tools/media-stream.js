import {open} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {ASSET_LIMIT} from '../src/assets/asset-input.js';

// Same file identity contract as the existing positional texture reader.
export const fileVersion=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
// Only callers with already validated paths may serve a file. Stream from the
// open handle, not its pathname, and verify its identity before the final chunk.
export async function serveFile(req,res,file,headers={},maxBytes=ASSET_LIMIT){
    if(!['GET','HEAD'].includes(req.method))throw Error('Invalid file request');
    const handle=await open(file,'r');
    try{
        const stat=await handle.stat({bigint:true}),length=Number(stat.size),version=fileVersion(stat),etag='"'+version+'"';
        if(!stat.isFile()||!Number.isSafeInteger(length)||length<0||length>maxBytes)throw Error('File exceeds asset file limit');
        const base={'Content-Type':'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',...headers,ETag:etag};
        let start=0,end=length-1,status=200;
        if(req.headers.range&&(!req.headers['if-range']||req.headers['if-range']===etag)){
            const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
            if(m&&(m[1]||m[2])){if(!m[1])start=Math.max(0,length-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}}
            if(!m||!m[1]&&!m[2]||m.slice(1).some(n=>n&&!Number.isSafeInteger(Number(n)))||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=length){res.writeHead(416,{...base,'Content-Range':`bytes */${length}`});res.end();return;}
            status=206;base['Content-Range']=`bytes ${start}-${end}/${length}`;
        }
        res.writeHead(status,{...base,'Content-Length':end-start+1});
        if(req.method==='HEAD'||!length){res.end();return;}
        async function* verified(){
            let pending=null,received=0;
            for await(const chunk of handle.createReadStream({start,end,autoClose:false})){
                received+=chunk.length;if(pending)yield pending;pending=chunk;
            }
            if(received!==end-start+1||fileVersion(await handle.stat({bigint:true}))!==version)throw Error('File changed during read');
            if(pending)yield pending;
        }
        await pipeline(verified(),res);
    }finally{await handle.close();}
}
export const mediaType=file=>/\.mp4$/i.test(file)?'video/mp4':'video/webm';
