// Native test events, not a truncated console transcript. No test code is evaluated here.
function describeError(error,parents=new Set()) {
    if (error === undefined || error === null) return null;
    if (typeof error !== 'object') return {message:String(error),stack:null};
    if(parents.has(error))return {message:'Circular error cause',stack:error.stack??null};
    parents.add(error);
    const details={name:error.name??null,message:String(error.message??error),stack:error.stack??null,
        code:error.code??null,failureType:error.failureType??null,cause:describeError(error.cause,parents),
        ...(Array.isArray(error.errors)?{errors:error.errors.map(e=>describeError(e,parents))}:{})};
    parents.delete(error);return details;
}
export default async function* report(source) {
    const counts={};let summary=false;
    for await (const {type,data} of source) {
        if (type==='test:fail') yield JSON.stringify({type:'failure',name:data.name,file:data.file??null,
            line:data.line??null,column:data.column??null,nesting:data.nesting,error:describeError(data.details?.error)})+'\n';
        else if (type==='test:summary'&&!data.file){summary=true;yield JSON.stringify({type:'summary',counts:data.counts,success:data.success})+'\n';}
        // Node 20 emits the runner's final counters as diagnostics.
        else if(type==='test:diagnostic'&&!data.file&&data.nesting===0){
            const match=/^(tests|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(data.message);
            if(match)counts[({pass:'passed',fail:'failed'})[match[1]]??match[1]]=Number(match[2]);
        }
    }
    if(!summary&&['tests','passed','failed','cancelled','skipped','todo'].every(key=>Number.isSafeInteger(counts[key])))yield JSON.stringify({type:'summary',counts,success:counts.failed===0&&counts.cancelled===0})+'\n';
}
