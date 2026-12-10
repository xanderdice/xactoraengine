import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import {loadPhysicsModules,compareContactAndRay} from '../editor/audits/physics-comparison.js';
const roots=process.argv.slice(2);if(roots.length!==2)throw Error('Two engine roots required');
const modules=await Promise.all(roots.map(root=>loadPhysicsModules(pathToFileURL(resolve(root)+sep))));
compareContactAndRay(modules,row=>console.log(JSON.stringify(row)));
