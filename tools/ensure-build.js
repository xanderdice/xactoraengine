// START.bat entry: rebuild only when the generated runtime is missing or stale.
import {spawnSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildFingerprint} from './build-fingerprint.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const runtime=resolve(root,'build/xactora-engine.min.js');
const editor=resolve(root,'build/editor.html');
const signature=`// Xactora Engine — generated; do not edit.\n// Xactora source SHA256: ${buildFingerprint(root)}\n`;

function validFile(path){
    try{return statSync(path).isFile();}catch{return false;}
}
function isCurrent(){
    if(!validFile(runtime)||!validFile(editor))return false;
    return readFileSync(runtime,'utf8').startsWith(signature);
}

if(!isCurrent()){
    console.log('Motor compilado ausente o desactualizado. Generando build...');
    const result=spawnSync(process.execPath,['--experimental-vm-modules',resolve(root,'tools/build.js')],{
        cwd:root,
        stdio:'inherit'
    });
    if(result.error)throw result.error;
    if(result.status!==0)throw Error(`La compilacion del motor no pudo completarse (codigo ${result.status ?? 'sin codigo'}).`);
    if(!isCurrent())throw Error('El build termino sin producir un runtime valido y actualizado.');
}else{
    console.log('Motor compilado actualizado. Se reutiliza build/.');
}
