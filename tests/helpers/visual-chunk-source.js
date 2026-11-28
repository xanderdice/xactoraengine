import {boxGeometry} from '../../src/renderer/geometry.js';
export const shared=()=>{const g=boxGeometry();return [g,g];};
export const delayed=async(x,z)=>{await new Promise(r=>setTimeout(r,x===10?2000:1));return boxGeometry();};
export const oversized=()=>({vertices:new Float32Array(1024)});
export const fail=()=>{throw Error('intentional generator failure');};
