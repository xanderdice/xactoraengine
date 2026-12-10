// Internal CPU diagnostic: run with two extracted trusted engine roots, in either order.
// No GPU, simulation, or checkpoint thresholds; compares stationary endpoint capture.
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import {loadPhysicsModules} from '../editor/audits/physics-comparison.js';
const args=process.argv.slice(2),roster=args[0]==='--roster';
const roots=roster?args.slice(1):args;
if(roots.length!==2)throw Error('Two engine roots required');
const fixtures=await Promise.all(roots.map(async root=>{
    const {World,Physics,PhysicsPresentation}=await loadPhysicsModules(pathToFileURL(resolve(root)+sep));
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),parent=w.createActant();
    for(let i=0;i<5000;i++){
        const a=w.createActant();parent.addChild(a);
        a.transform.setPosition(i%70,2,Math.floor(i/70));a.addComponent('rigidbody',{type:'dynamic'});
    }
    if(roster)p.stepBodies.push(...w.query('rigidbody'));
    return {p,v,bodies:roster?p.stepBodies:undefined};
}));
const samples=fixtures.map(()=>[]);
for(let i=0;i<140;i++)for(const j of [i%2,1-i%2]){
    const {p,v,bodies}=fixtures[j],start=performance.now();
    for(let k=0;k<10;k++){
        v.capture(p,k,bodies,roster?[]:undefined);if(v.records.length!==5000)throw Error('Incomplete capture');
        v.complete();if(v.records.length!==0)throw Error('Stationary endpoint retained');
    }
    if(i>=40)samples[j].push((performance.now()-start)/10);
}
console.log(JSON.stringify(roots.map((root,i)=>{
    const a=samples[i].sort((x,y)=>x-y);return {root,p50:a[50],p95:a[94],samples:a.length};
})));
