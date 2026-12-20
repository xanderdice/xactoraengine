import {__xactoraModule} from '../build/xactora-engine.min.js';
const sourceAPI=__xactoraModule('src/index.js');
import {auditPackagedRuntime} from './packaged-runtime-audit.js';

// Test the actual two output files served by the unchanged same-origin
// project service. The packaged fixture still uses external project scripts.
export async function auditBuild(){
 const row={scope:'Generated engine module, actual packaged fixture and native WebGPU/Worker presentation; HTML/CSP structure, not interactive built editor or physical memory totals',checks:{}};
 try{
  const response=await fetch('/build/editor.html');if(!response.ok)throw Error(`Build editor HTTP ${response.status}: run START.bat in the project root, then rerun the laboratory (${response.url})`);
  const html=await response.text(),document=new DOMParser().parseFromString(html,'text/html'),scripts=[...document.querySelectorAll('script')];
  row.checks.editorHTML=scripts.length===1&&scripts[0].type==='module'&&!scripts[0].src&&scripts[0].textContent.includes("await import('./xactora-engine.min.js')")&&!document.querySelector('link[rel=stylesheet]')&&!!document.querySelector('#preferencesDialog');
  const csp=response.headers.get('Content-Security-Policy')??'';
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scripts[0].textContent)));
  row.checks.csp=csp.includes(`'sha256-${btoa(String.fromCharCode(...digest))}'`)&&csp.includes("worker-src 'self'")&&!/script-src[^;]*unsafe-inline/.test(csp);
  const api=await import('../build/xactora-engine.min.js');
  row.checks.api=Object.keys(sourceAPI).every(key=>typeof sourceAPI[key]===typeof api[key])&&api.Engine===api.xactoraengine&&api.Actant===api.__xactoraModule('src/core/world.js').Actant;
  row.checks.fileProtocolGuard=scripts[0].textContent.includes("if(location.protocol==='file:')")&&scripts[0].textContent.includes("START.bat");
  row.checks.singleEngineImport=scripts[0].textContent.includes("const __xeEngine=await import('./xactora-engine.min.js')")&&!scripts[0].textContent.includes('__xeEngine(')&&!scripts[0].textContent.includes('__xeGet("src/');
  row.runtime=await auditPackagedRuntime(api.openProjectGame);
  row.passed=Object.values(row.checks).every(Boolean)&&row.runtime.passed;
 }catch(error){row.passed=false;row.error=String(error.message??error);}
 return row;
}
