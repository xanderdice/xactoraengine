// Fixed, repository-owned regression suite. No operator paths, commands or source.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=['editor','editor-projects','editor-resources','editor-inspector','editor-library','editor-preview','script-editor','scripts','worker-scene','physics-ab','game-export','scene-settings','hdr-compression','api-contract','engine-independence','lightmap-baker','lightmaps','animation','animation-blending','memory-lifecycle','asset-input','native-compression','environment-video','product-audit'].map(name=>'tests/'+name+'.test.js');
export async function auditProduct(signal){
    const started=performance.now(),failures=[],protocolErrors=[];
    let summary=null,stderr='',error=null,timedOut=false;
    const env={...process.env,NODE_OPTIONS:''};delete env.NODE_TEST_CONTEXT;
    const child=spawn(process.execPath,['--test','--test-reporter=./tools/product-reporter.js',...files],{
        cwd:root,windowsHide:true,signal,env,stdio:['ignore','pipe','pipe']});
    const timeout=setTimeout(()=>{timedOut=true;child.kill();},300000);
    child.stderr.setEncoding('utf8');child.stderr.on('data',chunk=>stderr+=chunk);
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    const completion=new Promise(resolve=>{
        child.on('error',failure=>{error=failure.message;});
        child.once('close',(code,termination)=>resolve({code,termination}));
    });
    try{
        for await(const line of lines){
            try{
                const event=JSON.parse(line);
                if(event.type==='failure')failures.push(event);
                else if(event.type==='summary')summary=event;
                else protocolErrors.push(line);
            }catch{protocolErrors.push(line);}
        }
        const {code,termination}=await completion;
        if(timedOut)error='Product audit timed out';
        else if(code!==0&&!error)error=`Product audit exited: ${code??termination}`;
        const counts=summary?.counts??{},tests=counts.tests??null,successful=counts.passed??null,failed=counts.failed??null,
            skipped=counts.skipped??null,cancelled=counts.cancelled??null,todo=counts.todo??null;
        return {passed:error===null&&summary?.success===true&&tests>0&&successful===tests&&failed===0&&skipped===0&&cancelled===0&&todo===0&&!failures.length&&!protocolErrors.length,
            scope:'Fixed local Node regression suite with temporary fixtures; GPU doubles where applicable, no user project touched',platform:process.platform,node:process.version,
            files,tests,successful,failed,skipped,cancelled,todo,durationMs:performance.now()-started,failures,
            ...(error?{error}:{}),...(stderr?{stderr}:{}),...(protocolErrors.length?{protocolErrors}:{})};
    }finally{clearTimeout(timeout);lines.close();}
}
