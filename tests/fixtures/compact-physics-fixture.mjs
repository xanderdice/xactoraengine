// Developer-only prototype. The actual World/Physics/Worker remain unchanged.
// Pack authoritative position arrays before the first tick; no position mirror.
// This backing must not be exposed in a game build or recycled across actors.
import {configureSimulation as configureAdaptive} from '../../editor/public/audits/physics-islands-audit.js';
export function packPositions(actors){
    if(new Set(actors).size!==actors.length||actors.some(a=>a.destroyed||!(a.transform.position instanceof Float32Array)||a.transform.position.length!==3))throw Error('Unsupported prototype position');
    const positions=new Float32Array(actors.length*3);
    for(let i=0;i<actors.length;i++){
        const t=actors[i].transform;
        const view=positions.subarray(i*3,i*3+3);
        view.set(t.position);t.position=view;
    }
    return positions.byteLength;
}
export function configureSimulation(engine,options){
    const configured=configureAdaptive(engine,options);
    const {actants,metrics}=configured;
    // Ordinary Array velocities are retained: converting would change public
    // type, aliasing and some solver semantics.
    const positionBytes=options.compactPositions?packPositions(actants):actants.length*3*4;
    let velocityBytes=null,velocityBackings=null;
    if(options.typedVelocities){
        // Separate experiment: both sides receive the same Float64Array type
        // before any script observes it. Never convert a live user-owned Array.
        const packed=options.compactPositions?new Float64Array(actants.length*3):null;
        for(let i=0;i<actants.length;i++){
            const rb=actants[i].getComponent('rigidbody');
            const v=packed?packed.subarray(i*3,i*3+3):new Float64Array(3);
            v.set(rb.velocity);rb.velocity=v;
        }
        velocityBytes=actants.length*3*8;velocityBackings=packed?1:actants.length;
    }
    return {...configured,metrics:()=>({...metrics(),positionBytes,positionBackings:options.compactPositions?1:actants.length,velocityBytes,velocityBackings})};
}
