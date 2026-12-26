// Fixed, repository-owned regression suite. No operator paths, commands or source.
import { readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { inspectProductFixtures, fixturesForFailure, withExternalProductFixtures, productFixtureDirectory } from './product-fixtures.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(new URL('../tests/',import.meta.url)).filter(name=>name.endsWith('.test.js')).sort().map(name=>'tests/'+name);
export async function auditProduct(signal){
    return withExternalProductFixtures(root,files,installed=>runProductAudit(signal,installed));
}

async function runProductAudit(signal,installed){
    const started=performance.now(),failures=[],protocolErrors=[];
    const missingFixtures=inspectProductFixtures(root,files);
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
                if(event.type==='failure'){
                    const required=fixturesForFailure(event,missingFixtures);
                    if(required.length)event.missingFixtures=required.map(fixture=>fixture.path);
                    // Node's file-level 'test failed' omits the underlying exception.
                    // Do not label it as ENOENT without direct evidence.
                    const message=event.error?.message??'';
                    event.diagnosis=message.includes('ENOENT')?'missing-file-error':
                        message==='test failed'&&required.length?'unresolved-file-failure-with-missing-fixtures':'other';
                    failures.push(event);
                }
                else if(event.type==='summary')summary=event;
                else protocolErrors.push(line);
            }catch{protocolErrors.push(line);}
        }
        const {code,termination}=await completion;
        if(timedOut)error='Product audit timed out';
        else if(code!==0&&!error)error=`Product audit exited: ${code??termination}`;
        const diagnosisCounts=Object.fromEntries(['missing-file-error','unresolved-file-failure-with-missing-fixtures','other'].map(kind=>[kind,failures.filter(failure=>failure.diagnosis===kind).length]));
        const counts=summary?.counts??{},tests=counts.tests??null,successful=counts.passed??null,failed=counts.failed??null,
            skipped=counts.skipped??null,cancelled=counts.cancelled??null,todo=counts.todo??null;
        return {passed:error===null&&summary?.success===true&&tests>0&&successful===tests&&failed===0&&skipped===0&&cancelled===0&&todo===0&&!failures.length&&!protocolErrors.length,
            scope:'Fixed local Node regression suite with temporary fixtures; GPU doubles where applicable, no user project touched',platform:process.platform,node:process.version,
            files,tests,successful,failed,skipped,cancelled,todo,durationMs:performance.now()-started,failures,diagnosisCounts,
            fixtureStatus:{passed:missingFixtures.length===0,missing:missingFixtures,externalDirectoryConfigured:Boolean(process.env.XACTORA_TEST_ASSETS),externalDirectory:productFixtureDirectory(root),installed:installed.map(item=>item.path),
                explanation:missingFixtures.length?'The source distribution excludes binary GLB test fixtures. Operator GLB capture tests do not install the distinct repository regression fixtures. Install the separate xactora-test-assets directory beside the engine or set XACTORA_TEST_ASSETS, mirroring repository paths; test assertions were not skipped.':null},
            ...(error?{error}:{}),...(stderr?{stderr}:{}),...(protocolErrors.length?{protocolErrors}:{})};
    }finally{clearTimeout(timeout);lines.close();}
}
