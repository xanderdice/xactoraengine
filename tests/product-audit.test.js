import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
test('native product reporter preserves complete failure context before arbitrarily long successful output',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'xe-product-reporter-'));
    try{
        const file=join(dir,'failure.test.mjs');
        await writeFile(file,`import test from 'node:test';\n test('first failure',()=>{throw Error('begin:'+ 'x'.repeat(20000)+':end');});\n test('second failure',()=>{throw Error('second',{cause:Error('inner')});});\n test('later success',()=>console.log('z'.repeat(50000)));`);
        const cwd=fileURLToPath(new URL('../',import.meta.url));
        const env={...process.env};delete env.NODE_TEST_CONTEXT;
        const result=spawnSync(process.execPath,['--test','--test-reporter=./tools/product-reporter.js',file],{cwd,env,encoding:'utf8',windowsHide:true,maxBuffer:2*1024*1024});
        assert.equal(result.status,1,result.stderr);
        const events=result.stdout.trim().split(/\r?\n/).map(JSON.parse),failures=events.filter(e=>e.type==='failure'),summary=events.find(e=>e.type==='summary');
        assert.equal(failures.length,2);assert.equal(failures[0].name,'first failure');assert.equal(failures[0].file,file);
        assert.match(failures[0].error.cause.message,/^begin:x{20000}:end$/);assert.match(failures[0].error.cause.stack,/failure.test.mjs/);
        assert.equal(failures[1].error.cause.cause.message,'inner');assert.equal(summary.counts.failed,2);assert.equal(summary.counts.passed,1);
    }finally{await rm(dir,{recursive:true,force:true});}
});
