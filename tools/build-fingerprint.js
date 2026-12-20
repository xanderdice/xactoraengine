// Deterministic source fingerprint: no timestamps or machine-specific paths.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join,sep} from 'node:path';

export function buildFingerprint(root){
    const hash=createHash('sha256');
    function visit(folder){
        for(const entry of readdirSync(join(root,folder),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
            if(entry.name==='audits'&&folder==='editor/public')continue;
            const name=folder+'/'+entry.name;
            if(entry.isDirectory())visit(name);
            else if(entry.isFile()&&/\.(js|css|html|webp)$/.test(entry.name)){
                hash.update(name.split(sep).join('/')).update('\0');
                hash.update(readFileSync(join(root,name))).update('\0');
            }
        }
    }
    visit('src');
    visit('editor/public');
    for(const name of ['tools/build.js','tools/build-fingerprint.js','package.json']){
        hash.update(name).update('\0').update(readFileSync(join(root,name))).update('\0');
    }
    return hash.digest('hex');
}
