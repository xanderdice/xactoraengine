import {loadPhysicsModules,compareIntegration,compareContactAndRay,verifyPhysicsModules,orientPhysicsRows} from './physics-comparison.js';
// Fixed, same-origin reference. Never execute a source selected by the user.
const roots={reference:new URL('./reference-physics-09184/',import.meta.url),candidate:new URL('../../',import.meta.url)};
self.onmessage=async ({data:order})=>{
    try{
        if(!Array.isArray(order)||order.length!==2||order[0]===order[1]||order.some(k=>!Object.hasOwn(roots,k)))throw Error('Invalid comparison order');
        const response=await fetch(new URL('./physics-ab-manifest.json',import.meta.url),{cache:'no-store'});
        if(!response.ok)throw Error('Physics comparison manifest missing');
        const manifest=await response.json(),versions=[];
        for(const key of order)versions.push(await verifyPhysicsModules(roots[key],manifest[key]));
        const modules=await Promise.all(order.map(key=>loadPhysicsModules(roots[key])));
        const progress=phase=>row=>self.postMessage({progress:`${phase} · ${row.n??row.steps}`});
        const integration=compareIntegration(modules,progress('Integración'));
        const runtimeIntegration=compareIntegration(modules,progress('Ciclo fijo en movimiento'),true);
        const contactAndRay=compareContactAndRay(modules,progress('Contactos / raycasts'));
        const referenceFirst=order[0]==='reference';
        for(const rows of [integration,runtimeIntegration,contactAndRay])orientPhysicsRows(rows,referenceFirst);
        self.postMessage({passed:true,order:versions.map(v=>v.version),versions,roles:{base:manifest.reference.version,candidate:manifest.candidate.version},integration,runtimeIntegration,contactAndRay});
    }catch(error){self.postMessage({passed:false,error:String(error.message??error)});}
};
