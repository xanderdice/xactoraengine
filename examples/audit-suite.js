// Shared registry/runner for individual and sequential audits. No synthetic
// clicks, no nested locks, no global console monkey patching.
export const isAuditId=id=>/Audit$/.test(id)||id==='postBenchmark'||id==='visible';
const errorText=e=>typeof e?.message==='string'?e.message:String(e);
function snapshot(v){try{return typeof v==='string'?JSON.parse(v):JSON.parse(JSON.stringify(v));}catch{return String(v);}}
export class AuditSuite{
 constructor(output=console){this.output=output;this.current=null;this.entries=new Map();}
 register(id,label,action,skip=()=>null,{experimentalFailure=null}={}){if(this.entries.has(id))throw Error('Duplicate audit '+id);this.entries.set(id,{id,label,action,skip,experimentalFailure});}
 log(...args){this.output.log(...args);if(this.current)this.current.results.push({label:String(args[0]),data:args.length===2?snapshot(args[1]):args.slice(1).map(snapshot)});}
 error(...args){this.output.error(...args);if(this.current)this.current.errors.push(args.map(errorText).join(' '));}
 async runOne(entry){const start=performance.now(),record={id:entry.id,label:entry.label,status:'completed',results:[],errors:[]};this.current=record;
  try{const reason=entry.skip();if(reason){record.status='skipped';record.reason=reason;}else{await entry.action();if(record.errors.length||!record.results.length){record.status='failed';if(!record.errors.length)record.errors.push('Audit finished without result');}}}catch(e){record.status='failed';record.errors.push(errorText(e));this.output.error(e);}finally{this.current=null;record.ms=performance.now()-start;}
  // Preserve the raw failed status. Only the specifically documented diagnostic
  // can be nonblocking; unrelated failures in that audit still block.
  record.knownExperimentalFailure=record.status==='failed'&&record.errors.length===1&&entry.experimentalFailure?.(record.errors[0])===true;
  return record;
 }
 async runAll({onProgress=()=>{},beforeEach=()=>{},afterEach=()=>{}}={}){const entries=[...this.entries.values()],records=[];for(const [i,entry] of entries.entries()){onProgress(i+1,entries.length,entry);beforeEach();records.push(await this.runOne(entry));afterEach();}return {total:records.length,completed:records.filter(r=>r.status==='completed').length,failed:records.filter(r=>r.status==='failed').length,skipped:records.filter(r=>r.status==='skipped').length,blockingFailures:records.filter(r=>r.status==='failed'&&!r.knownExperimentalFailure).length,experimentalFailures:records.filter(r=>r.knownExperimentalFailure).length,records};}
}
