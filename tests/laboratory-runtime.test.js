import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';

const root=new URL('../',import.meta.url);
const lab=new URL('../lab/',import.meta.url);
const auditFiles=[new URL('../editor/public/audits/texture-audit.js',import.meta.url),new URL('../editor/public/audits/static-streaming-audit.js',import.meta.url)];

test('laboratory and its asset audits use compiled engine, never browser source imports',async()=>{
 const files=(await readdir(lab)).filter(name=>name.endsWith('.js')).map(name=>new URL(name,lab));
 for(const file of [...files,...auditFiles]){
  const code=await readFile(file,'utf8');
  assert.doesNotMatch(code,/^\s*import\s+[^;]*?from\s*['"][^'"]*\/src\//m,file.pathname);
  if(code.includes('__xactoraModule('))assert.match(code,/import\s*\{__xactoraModule\}\s*from\s*['"][^'"]*\/build\/xactora-engine\.min\.js['"]/,file.pathname);
 }
 const server=await readFile(new URL('../editor/server.js',import.meta.url),'utf8');
 assert.match(server,/if\(path\.startsWith\('\/src\/'\)\)throw Error/);
});
