// One isolated worker per order, sequentially; no benchmark state or binary assets
// survive the worker lifetime. No server extensions, external files or commands.
function runOrder(order,onProgress){
    return new Promise((resolve,reject)=>{
        const worker=new Worker(new URL('./physics-ab-worker.js',import.meta.url),{type:'module'});
        let done=false;
        const finish=(error,result)=>{
            if(done)return;done=true;clearTimeout(timer);
            document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hidden);
            worker.terminate();if(error)reject(error);else resolve(result);
        };
        const hidden=()=>finish(Error('Comparación A/B interrumpida por navegación o pestaña oculta'));
        const visibility=()=>{if(document.hidden)hidden();};
        const timer=setTimeout(()=>finish(Error('Tiempo máximo de comparación A/B excedido')),600000);
        document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hidden,{once:true});
        worker.onmessage=({data})=>{if(data.progress){onProgress(data.progress);return;}if(data.passed!==true)finish(Error(data.error??'Comparación A/B inválida'));else finish(null,data);};
        worker.onerror=event=>finish(Error(event.message||'Error del Worker A/B'));
        worker.onmessageerror=()=>finish(Error('Respuesta A/B inválida'));
        try{if(document.hidden)hidden();else worker.postMessage(order);}catch(error){finish(error);}
    });
}
export async function auditPhysicsAB(onProgress=()=>{}){
    const report={scope:'Actual browser CPU module Workers; identical fixtures, alternating order, no GPU; reference module closure verified by SHA-256; performance diagnostic, exact state parity required; not directly comparable to Node timings',startedAt:new Date().toISOString(),runs:[],passed:false};
    try{
        for(const order of [['reference','candidate'],['candidate','reference']]){
            const label=order.map(k=>k==='reference'?'Referencia':'Candidata').join(' / ');onProgress(label);
            const run=await runOrder(order,message=>onProgress(`${label} · ${message}`));
            if(run.roles?.base!==run.order[order.indexOf('reference')]||run.roles?.candidate!==run.order[order.indexOf('candidate')])throw Error('Identidades A/B incoherentes');
            if(run.integration.length!==3||run.runtimeIntegration.length!==2||run.contactAndRay.length!==8||!run.integration.every(x=>x.exact)||!run.runtimeIntegration.every(x=>x.exact)||!run.contactAndRay.at(-1).exact)throw Error('Comparación A/B incompleta');
            report.runs.push(run);
        }
        const [first,second]=report.runs;
        if(first.order[0]!==second.order[1]||first.order[1]!==second.order[0]||first.versions.some((v,i)=>v.verifiedModuleTreeSHA256!==second.versions[1-i].verifiedModuleTreeSHA256))throw Error('Las dos pasadas A/B no usan las mismas versiones');
        report.passed=true;
    }catch(error){report.error=String(error.message??error);}
    report.endedAt=new Date().toISOString();return report;
}
