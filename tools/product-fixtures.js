// Inventory repository-owned binary fixtures without reading their contents.
// Missing test resources are an infrastructure failure, not a renderer failure.
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,sep} from 'node:path';

export function inspectProductFixtures(root,files){
    const missing=new Map();
    for(const file of files){
        const source=resolve(root,file);
        const text=readFileSync(source,'utf8');
        // Only literal import.meta.url references: computed paths cannot be
        // validated statically and are left to the normal test runner.
        const references=text.matchAll(/new URL\(['"]([^'"]+\.glb)['"],\s*import\.meta\.url\)/g);
        for(const [,url] of references){
            const path=resolve(dirname(source),url);
            const relativePath=relative(root,path);
            if(isAbsolute(relativePath)||relativePath==='..'||relativePath.startsWith('..'+sep)||existsSync(path))continue;
            // Report repository paths consistently on Windows and Unix.
            const rel=relativePath.split(sep).join('/');
            const item=missing.get(rel)??{path:rel,requiredBy:[]};
            if(!item.requiredBy.includes(file))item.requiredBy.push(file);
            missing.set(rel,item);
        }
    }
    return [...missing.values()].sort((a,b)=>a.path.localeCompare(b.path));
}

// Associate a runner failure with the fixtures used by its test file.
// A matching fixture is a diagnostic, not proof that it caused the failure.
export function fixturesForFailure(failure,missingFixtures){
    const file=failure.file?.replaceAll('\\','/');
    if(!file)return [];
    return missingFixtures.filter(fixture=>fixture.requiredBy.some(test=>file===test||file.endsWith('/'+test)));
}

// External fixtures live beside the source distribution by default.
// An explicit XACTORA_TEST_ASSETS overrides that location for CI.
export function productFixtureDirectory(root){
    return resolve(process.env.XACTORA_TEST_ASSETS || resolve(root,'..','xactora-test-assets'));
}

// External fixtures mirror their repository-relative paths under the fixture directory.
// Install only absent files for the duration of the Node audit; never package them.
export async function withExternalProductFixtures(root,files,run,{directory=productFixtureDirectory(root)}={}){
    if(!directory)return run([]);
    const {copyFile,mkdir,rm,stat} = await import('node:fs/promises');
    const {join} = await import('node:path');
    const installed=[];
    try{
        for(const fixture of inspectProductFixtures(root,files)){
            const source=resolve(directory,...fixture.path.split('/'));
            const destination=resolve(root,...fixture.path.split('/'));
            try{
                const info=await stat(source);
                if(!info.isFile())continue;
            }catch(error){
                if(error.code==='ENOENT')continue;
                throw error;
            }
            await mkdir(dirname(destination),{recursive:true});
            // COPYFILE_EXCL prevents overwriting a fixture created by another process.
            try{
                await copyFile(source,destination,1);
                const installedStat=await stat(destination);
                installed.push({path:fixture.path,source,size:installedStat.size,mtimeMs:installedStat.mtimeMs});
            }catch(error){if(error.code!=='EEXIST')throw error;}
        }
        return await run(installed);
    }finally{
        // Never delete a fixture that another process changed during the audit.
        // The external directory remains untouched in all cases.
        for(const fixture of installed){
            const destination=resolve(root,...fixture.path.split('/'));
            let current;
            try{current=await stat(destination);}
            catch(error){if(error.code==='ENOENT')continue;throw error;}
            if(current.size===fixture.size&&current.mtimeMs===fixture.mtimeMs){
                await rm(destination,{force:true});
            }else{
                throw new Error(`Temporary test fixture changed during audit; preserved: ${fixture.path}`);
            }
        }
    }
}
