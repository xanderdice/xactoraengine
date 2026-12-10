import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import {loadPhysicsModules,compareIntegration} from '../editor/audits/physics-comparison.js';
const args=process.argv.slice(2),moving=args[0]==='--moving';
const roots=moving?args.slice(1):args;if(roots.length!==2)throw Error('Two engine roots required');
const modules=await Promise.all(roots.map(root=>loadPhysicsModules(pathToFileURL(resolve(root)+sep))));
compareIntegration(modules,row=>console.log(JSON.stringify(row)),moving);
