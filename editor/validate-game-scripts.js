// Offline export preflight. Never evaluate modules: linking checks syntax,
// static imports and exported names using Node's native ES module implementation.
import { SourceTextModule, SyntheticModule, createContext } from 'node:vm';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep, extname, dirname, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const [root]=process.argv.slice(2),base=resolve(root),context=createContext(Object.create(null)),modules=new Map();
function insidePackage(file){
    const rel=relative(base,file);
    if(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Import outside game package: '+rel);
    return rel;
}
function dependencies(source){
    const parsed=new SourceTextModule(source,{context});
    return parsed.moduleRequests?.map(request=>request.specifier)??parsed.dependencySpecifiers;
}
async function adapt(path){
    const file=resolve(base,path);insidePackage(file);
    const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await readFile(file));
    if(!source.includes('xactora'))return;
    let imports;
    try{imports=dependencies(source);}catch{return;} // Unlinked files may be drafts; linked files are checked below.
    if(!imports.includes('xactora'))return;
    const matches=[...source.matchAll(/(['"])xactora\1/g)];
    if(matches.length>128)throw Error('Too many xactora import candidates: '+path);
    const relativeModule=path=>{const url=relative(dirname(file),join(base,path)).split(sep).join('/');return url.startsWith('.')?url:'./'+url;};
    const header=/^(\uFEFF?[ \t]*)import[ \t]*\{[ \t]*Script[ \t]*\}[ \t]*from[ \t]*(['"])xactora\2[ \t]*;/.exec(source);
    let result=source;
    for(const match of matches.reverse()){
        let marker='./__xe_static_import_probe__.js';while(imports.includes(marker)||source.includes(marker))marker='./_'+marker.slice(2);
        const start=match.index,end=start+match[0].length;
        let actual=false;
        try{actual=dependencies(source.slice(0,start)+JSON.stringify(marker)+source.slice(end)).includes(marker);}catch{}
        if(!actual)continue;
        const specifier=relativeModule(header&&start<header[0].length?'src/core/scripts.js':'src/engine.js');
        result=result.slice(0,start)+JSON.stringify(specifier)+result.slice(end);
    }
    if(dependencies(result).includes('xactora'))throw Error('Unsupported xactora import spelling: '+path);
    if(result!==source)await writeFile(file,result);
}
async function moduleAt(url){
    const file=fileURLToPath(url),rel=insidePackage(file);
    if(modules.has(url.href))return modules.get(url.href);
    const pending=(async()=>{
        const source=await readFile(file,'utf8');
        let module;
        if(extname(file)==='.json'){
            const value=JSON.parse(source);
            module=new SyntheticModule(['default'],function(){this.setExport('default',value);},{context,identifier:url.href});
        }else if(extname(file).toLowerCase()==='.js')module=new SourceTextModule(source,{context,identifier:url.href});
        else throw Error('Unsupported module: '+rel);
        return module;
    })();
    modules.set(url.href,pending);return pending;
}
async function linker(specifier,ref,extra){
    if(!specifier.startsWith('./')&&!specifier.startsWith('../'))throw Error('Expected relative module import: '+specifier);
    const url=new URL(specifier,ref.identifier);
    if(url.protocol!=='file:'||url.search||url.hash)throw Error('Unsupported static module URL: '+specifier);
    if(extname(fileURLToPath(url))==='.json'&&extra?.attributes?.type!=='json')throw Error('JSON import requires type json: '+specifier);
    return moduleAt(url);
}
try{
    let input='';
    for await(const chunk of process.stdin){input+=chunk;if(input.length>8*1024*1024)throw Error('Script manifest exceeds limit');}
    const {entries,scripts}=JSON.parse(input);
    if(![entries,scripts].every(list=>Array.isArray(list)&&list.every(path=>typeof path==='string')))throw Error('Invalid script manifest');
    for(const path of scripts)await adapt(path);
    for(const path of entries){
        const entry=await moduleAt(pathToFileURL(resolve(base,path)));
        const probe=new SourceTextModule('import value from "entry"; export { value };',{context});
        await probe.link((name,ref,extra)=>ref===probe?entry:linker(name,ref,extra));
    }
}catch(error){console.error(error.message);process.exitCode=1;}
