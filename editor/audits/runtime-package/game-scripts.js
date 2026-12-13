import {registerModuleScripts} from '../../../src/core/scripts.js';
const entries=[["asset-c1e9b0a2-44d8-40d0-9964-3f2c2a12ff40","./assets/Motion.js"]];
export function registerSimulationScripts(registry){return registerModuleScripts(registry,entries.map(([id,path])=>[id,new URL(path,import.meta.url)]));}
