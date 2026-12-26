import {engineAPI} from './engine-api.js';
const {sceneSettings}=engineAPI;
import {transformKeys,cursorPosition} from './authoring.js';

// Scene documents contain JSON values; compare without serializing entire trees.
export function sameValue(a,b){
    if(Object.is(a,b))return true;
    if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return false;
    const arrays=Array.isArray(a);
    if(arrays!==Array.isArray(b))return false;
    if(arrays){
        if(a.length!==b.length)return false;
        for(let i=0;i<a.length;i++)if(!sameValue(a[i],b[i]))return false;
        return true;
    }
    if(Object.getPrototypeOf(a)!==Object.prototype||Object.getPrototypeOf(b)!==Object.prototype)return false;
    const keys=Object.keys(a);
    if(keys.length!==Object.keys(b).length)return false;
    for(const key of keys)if(!Object.hasOwn(b,key)||!sameValue(a[key],b[key]))return false;
    return true;
}
const same=sameValue;
const poseKeys=['enabled',...transformKeys];
// Classify only changes the existing API can commit without closing the scene.
// Editor viewport pose is saved independently of the simulation document.
export function planSceneEdit(previous,next,cursorId=null){
    const {entities:a,settings:as,metadata:am,...restA}=previous;
    const {entities:b,settings:bs,metadata:bm,...restB}=next;
    if(!same(restA,restB)||!same(Object.keys(a),Object.keys(b)))return {kind:'reload'};
    const before=sceneSettings(as),after=sceneSettings(bs),settingsChanged=!same(before,after),entries=[];
    for(const [guid,node] of Object.entries(a)){
        const candidate=b[guid];if(node===candidate||same(node,candidate))continue;
        if(node.model||node.matrix||candidate.model||candidate.matrix)return {kind:'reload'};
        const effectTypes=['particleSystem','volumeEffect'];
        const other=n=>({...Object.fromEntries(Object.entries(n).filter(([key])=>!poseKeys.includes(key)&&key!=='components')),components:Object.fromEntries(Object.entries(n.components).filter(([type])=>!effectTypes.includes(type)))});
        if(!same(other(node),other(candidate)))return {kind:'reload'};
        const patch=Object.fromEntries(poseKeys.filter(key=>!same(node[key],candidate[key])).map(key=>[key,candidate[key]]));
        const effects=Object.fromEntries(effectTypes.filter(type=>!same(node.components[type],candidate.components[type])).map(type=>[type,candidate.components[type]??null]));
        if(Object.keys(effects).length)patch.effects=effects;
        // Root edits are not accepted by the paused Worker inspector.
        if(patch.effects&&guid===previous.root)return {kind:'reload'};
        if(Object.keys(patch).length)entries.push({guid,patch});
    }
    if(!same(cursorPosition(previous),cursorPosition(next))){if(!cursorId)return {kind:'reload'};entries.push({guid:cursorId,patch:{position:cursorPosition(next)}});}
    if(settingsChanged){
        // Physics belongs to the Worker. Asset changes require ProjectResources.
        const references=s=>[s.environment.background.asset,s.environment.lighting.asset];
        if(entries.length||!same(before.physics,after.physics)||!same(references(before),references(after)))return {kind:'reload'};
        return {kind:'graphics',before,after};
    }
    return entries.length?{kind:'transforms',entries}:{kind:'none'};
}
// Only properties consumed by the hierarchy or its search affect mounted rows.
export function hierarchyChanged(previous,next){
    const a=previous.entities,b=next.entities;
    if(previous.root!==next.root||!same(Object.keys(a),Object.keys(b)))return true;
    for(const [id,node] of Object.entries(a)){const other=b[id];
        if(node===other)continue;
        if(['name','enabled','parent','children','tags','model'].some(key=>!same(node[key],other[key]))||!same(Object.keys(node.components),Object.keys(other.components))||!same(node.components.script,other.components.script))return true;
    }return false;
}
