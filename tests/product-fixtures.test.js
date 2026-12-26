import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm,readFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,win32} from 'node:path';
import {inspectProductFixtures,fixturesForFailure,withExternalProductFixtures,productFixtureDirectory} from '../tools/product-fixtures.js';

test('fixture preflight groups missing GLBs by path and dependent tests without suppressing tests',async()=>{
    const root=await mkdtemp(join(tmpdir(),'xactora-fixtures-'));
    try{
        await mkdir(join(root,'tests'));
        const ref="new " + "URL('../assets/robot.glb',import.meta.url)";
        await writeFile(join(root,'tests','one.test.js'),ref+'\n'+ref);
        await writeFile(join(root,'tests','two.test.js'),ref);
        const files=['tests/one.test.js','tests/two.test.js'];
        const expected=[{path:'assets/robot.glb',requiredBy:files}];
        assert.deepEqual(inspectProductFixtures(root,files),expected);
        assert.ok(expected.every(item=>!item.path.includes('\\'))); // Portable JSON paths
        await mkdir(join(root,'assets'));
        await writeFile(join(root,'assets','robot.glb'),'fixture');
        assert.deepEqual(inspectProductFixtures(root,files),[]);
    }finally{await rm(root,{recursive:true,force:true});}
});


test('fixture attribution matches the exact test path, not a similarly named suffix',()=>{
    const missing=[{path:'assets/robot.glb',requiredBy:['tests/robot.test.js']}];
    assert.deepEqual(fixturesForFailure({file:'C:\\repo\\tests\\robot.test.js'},missing),missing);
    assert.deepEqual(fixturesForFailure({file:'/repo/tests/other-robot.test.js'},missing),[]);
    assert.deepEqual(fixturesForFailure({file:null},missing),[]);
    assert.deepEqual(fixturesForFailure({file:'tests/robot.test.js'},missing),missing);
});

// Windows uses native backslashes in filesystem paths; reports must not.
test('fixture reports use portable paths and exact test attribution',()=>{
    const missing=[{path:'assets/robot.glb',requiredBy:['tests/robot.test.js']}];
    assert.equal(win32.join('assets','robot.glb'),'assets\\robot.glb');
    assert.deepEqual(fixturesForFailure({file:'C:\\repo\\tests\\robot.test.js'},missing),missing);
    assert.deepEqual(fixturesForFailure({file:'C:\\repo\\tests\\not-robot.test.js'},missing),[]);
});


test('external GLB fixtures are temporary, preserve existing files and clean up after failures',async()=>{
    const root=await mkdtemp(join(tmpdir(),'xactora-external-fixtures-'));
    const external=await mkdtemp(join(tmpdir(),'xactora-external-source-'));
    try{
        await mkdir(join(root,'tests'));
        await mkdir(join(external,'assets'));
        await writeFile(join(root,'tests','one.test.js'),"new " + "URL('../assets/robot.glb',import.meta.url)");
        await writeFile(join(external,'assets','robot.glb'),'external-robot');
        const files=['tests/one.test.js'];
        await assert.rejects(withExternalProductFixtures(root,files,async installed=>{
            assert.deepEqual(installed.map(item=>item.path),['assets/robot.glb']);
            assert.equal(await readFile(join(root,'assets','robot.glb'),'utf8'),'external-robot');
            throw Error('intentional test failure');
        },{directory:external}),/intentional test failure/);
        await assert.rejects(access(join(root,'assets','robot.glb')));
        await writeFile(join(root,'assets','robot.glb'),'local-robot');
        await withExternalProductFixtures(root,files,async installed=>{
            assert.deepEqual(installed,[]);
            assert.equal(await readFile(join(root,'assets','robot.glb'),'utf8'),'local-robot');
        },{directory:external});
        assert.equal(await readFile(join(root,'assets','robot.glb'),'utf8'),'local-robot');
    }finally{
        await rm(root,{recursive:true,force:true});
        await rm(external,{recursive:true,force:true});
    }
});


test('modified temporary fixtures are preserved instead of deleted',async()=>{
    const root=await mkdtemp(join(tmpdir(),'xactora-modified-fixtures-'));
    const external=await mkdtemp(join(tmpdir(),'xactora-modified-source-'));
    try{
        await mkdir(join(root,'tests'));
        await mkdir(join(external,'assets'));
        await writeFile(join(root,'tests','one.test.js'),"new " + "URL('../assets/robot.glb',import.meta.url)");
        await writeFile(join(external,'assets','robot.glb'),'external-robot');
        await assert.rejects(withExternalProductFixtures(root,['tests/one.test.js'],async()=>{
            await writeFile(join(root,'assets','robot.glb'),'modified-during-audit');
        },{directory:external}),/changed during audit; preserved/);
        assert.equal(await readFile(join(root,'assets','robot.glb'),'utf8'),'modified-during-audit');
        assert.equal(await readFile(join(external,'assets','robot.glb'),'utf8'),'external-robot');
    }finally{
        await rm(root,{recursive:true,force:true});
        await rm(external,{recursive:true,force:true});
    }
});

test('default fixture directory is a sibling of the source distribution',()=>{
    const root=join(tmpdir(),'xactora-fixture-root','xactora-engine-0.10.127');
    const configured=process.env.XACTORA_TEST_ASSETS;
    try{
        delete process.env.XACTORA_TEST_ASSETS;
        assert.equal(productFixtureDirectory(root),join(tmpdir(),'xactora-fixture-root','xactora-test-assets'));
    }finally{
        if(configured===undefined)delete process.env.XACTORA_TEST_ASSETS;
        else process.env.XACTORA_TEST_ASSETS=configured;
    }
});
