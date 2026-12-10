// Run the same two CPU benchmarks in fresh Node processes, alternating order.
// The candidate and references must be local, trusted extracted versions.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {resolve,join,relative,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {cpus,totalmem,platform,release,arch} from 'node:os';
import {spawnSync} from 'node:child_process';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function inventory(path){
    const files=[];
    function visit(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){
        const file=join(dir,entry.name);
        if(entry.isDirectory())visit(file);
        else if(entry.isFile())files.push([relative(path,file).replaceAll('\\','/'),sha(readFileSync(file))]);
    }}
    visit(join(path,'src'));files.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
    return {version:JSON.parse(readFileSync(join(path,'package.json'),'utf8')).version,agentsSHA256:sha(readFileSync(join(path,'AGENTS.md'))),coreTreeSHA256:sha(files.map(([name,hash])=>name+'\0'+hash+'\n').join('')),files:files.length};
}
function run(benchmark,a,b){
    const processResult=spawnSync(process.execPath,[join(root,'tests',benchmark),a,b],{encoding:'utf8',maxBuffer:4*1024*1024});
    if(processResult.error||processResult.status!==0)throw Error(`${benchmark}: ${processResult.error??processResult.stderr??processResult.status}`);
    return processResult.stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
}
const references=process.argv.slice(2).map(path=>resolve(path));
if(!references.length||new Set([root,...references]).size!==references.length+1){
    console.error('Uso: node tools/compare-physics.js "ruta a .175" "ruta a .177"');process.exit(1);
}
const roots=[...references,root],versions=roots.map(inventory);
const report={scope:'Physical host CPU, Node ES modules, same fixtures, no browser or GPU; not a checkpoint gate',startedAt:new Date().toISOString(),hardware:{platform:platform(),release:release(),arch:arch(),node:process.version,cpu:cpus()[0]?.model,logicalProcessors:cpus().length,totalMemoryBytes:totalmem()},versions,comparisons:[],passed:false};
const output=resolve(`xactora-physics-ab-${versions.at(-1).version}.json`);
try{
    for(let i=0;i<roots.length;i++)for(let j=i+1;j<roots.length;j++){
        const comparison={versions:[versions[i].version,versions[j].version],runs:[]};report.comparisons.push(comparison);
        for(const [a,b] of [[i,j],[j,i]]){
            console.error(`CPU ${versions[a].version} / ${versions[b].version}`);
            const integration=run('physics-integration-benchmark.mjs',roots[a],roots[b]);
            const contactAndRay=run('physics-step-benchmark.mjs',roots[a],roots[b]);
            if(integration.length!==3||contactAndRay.length!==8||!integration.every(r=>r.exact)||!contactAndRay.at(-1).exact)throw Error('Incomplete parity evidence');
            comparison.runs.push({order:[versions[a].version,versions[b].version],integration,contactAndRay});
        }
    }
    report.passed=true;
}catch(error){report.error=String(error.message??error);process.exitCode=1;}
finally{report.endedAt=new Date().toISOString();writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.error(output);}
