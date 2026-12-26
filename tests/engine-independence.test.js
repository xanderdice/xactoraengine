import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
test('runtime modules and representative execution work in a distribution with no editor directory',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'xe-independent-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    await cp(new URL('src/',root),join(dir,'src'),{recursive:true});
    await writeFile(join(dir,'package.json'),'{"type":"module"}');
    await mkdir(join(dir,'tests','fixtures'),{recursive:true});
    const suites=['scene','scripts','environment','hdr-compression','shadows','postprocessing','adaptive-quality'];
    for(const name of suites)await cp(new URL('tests/'+name+'.test.js',root),join(dir,'tests',name+'.test.js'));
    for(const name of ['engine-independence.mjs','simulation-worker-node.js'])await cp(new URL('tests/fixtures/'+name,root),join(dir,'tests','fixtures',name));
    const env={...process.env};delete env.NODE_TEST_CONTEXT;
    for(const args of [['tests/fixtures/engine-independence.mjs'],['--test',...suites.map(name=>'tests/'+name+'.test.js')]]){
        const run=spawnSync(process.execPath,args,{cwd:dir,env,encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024});
        assert.equal(run.error,undefined,run.error?.message);assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
        t.diagnostic(run.stdout.split('\n').filter(line=>line==='ENGINE_INDEPENDENCE_OK'||/^# (tests|pass|fail) /.test(line)).join('\n'));
    }
});

test('publication-facing engine modules have no editor or tooling imports',async()=>{
    const {readFile}=await import('node:fs/promises');
    for(const file of ['assets/project-game.js','core/simulation-worker-runtime.js','core/worker-scene-session.js']){
        const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
        assert.doesNotMatch(source,/\b(?:from\s*|import\s*\()\s*['"`][^'"`]*(?:editor|tools)\//,file);
    }
});


test('engine overlay contains no editor interaction or selection state',async()=>{
    const {readFile}=await import('node:fs/promises');
    const source=await readFile(new URL('../src/renderer/gizmos.js',import.meta.url),'utf8');
    assert.doesNotMatch(source,/\b(?:gizmoSnapDefaults|meshRayDistance|selectionGroup|editTarget|editGroup|pickFilter|snapPosition|snapRotation|snapScale)\b/);
    assert.doesNotMatch(source,/^\s*(?:hit|pick|begin|move|moveGroup|end|cancel|setSelection|drawHandles|drawGrid|drawIcon)\s*\(/m);
    const {Gizmos}=await import('../src/renderer/gizmos.js');
    const overlay=new Gizmos({});
    for(const key of ['selected','selectionGroup','editTarget','editGroup','hover','drag','cursor','root'])assert.equal(key in overlay,false,key);
});
