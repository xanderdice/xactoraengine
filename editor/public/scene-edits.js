import {engineAPI} from './engine-api.js';
const {sceneSettings}=engineAPI;
import {transformKeys,cursorPosition} from './authoring.js';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const poseKeys=['enabled',...transformKeys];
// Classify only changes the existing API can commit without closing the scene.
// Editor viewport pose is saved independently of the simulation document.
export function planSceneEdit(previous,next,cursorId=null){
    if(same(previous,next))return {kind:'none'};
    const {entities:a,settings:as,editorViewport:av,editorCursor:ac,...restA}=previous;
    const {entities:b,settings:bs,editorViewport:bv,editorCursor:bc,...restB}=next;
    if(!same(restA,restB)||!same(Object.keys(a),Object.keys(b)))return {kind:'reload'};
    const before=sceneSettings(as),after=sceneSettings(bs),settingsChanged=!same(before,after),entries=[];
    for(const [guid,node] of Object.entries(a)){
        const candidate=b[guid];if(same(node,candidate))continue;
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
        if(['name','enabled','parent','children','tags','model'].some(key=>!same(node[key],other[key]))||!same(Object.keys(node.components),Object.keys(other.components))||!same(node.components.script,other.components.script))return true;
    }return false;
}
