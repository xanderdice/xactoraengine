// Source identity is scoped to a live model instance, never a persistent GUID
// replacement. Lookup is for binding, not the per-frame presentation path.
const sources=new WeakMap();
export const validGLBSourceKey=key=>typeof key==='string'&&/^(?:root|(?:node|skin|morph):\d+|primitive:\d+:\d+)$/.test(key);
function belongs(root,actant){
    for(let a=actant;a;a=a.parent)if(a===root)return true;
    return false;
}
export function registerGLBSourceActant(root,actant,key){
    if(!root||!actant||root.destroyed||actant.destroyed||root.world!==actant.world||!validGLBSourceKey(key)||sources.has(actant)||
        (key==='root')!==(root===actant)||!belongs(root,actant)||root!==actant&&sources.get(root)?.root!==root)throw Error('Invalid GLB source identity');
    sources.set(actant,{root,key});
    return actant;
}
export function getGLBSourceIdentity(actant){
    const source=sources.get(actant);
    if(!source||actant.destroyed||source.root.destroyed||source.root.world.guids.get(source.root.guid)!==source.root||!belongs(source.root,actant))return null;
    return {rootGuid:source.root.guid,key:source.key};
}
export function resolveGLBSourceActant(world,identity){
    if(typeof identity?.rootGuid!=='string'||!validGLBSourceKey(identity.key))throw Error('Invalid GLB source identity');
    const root=world.guids.get(identity.rootGuid);
    if(!root||sources.get(root)?.root!==root||root.destroyed)throw Error('Unknown GLB source root');
    const stack=[root];let result=null;
    while(stack.length){
        const a=stack.pop(),source=sources.get(a);
        if(source&&source.root!==root)continue;
        if(!a.destroyed&&source?.key===identity.key){
            if(result)throw Error('Ambiguous GLB source identity');
            result=a;
        }
        for(const child of a.children)stack.push(child);
    }
    if(!result)throw Error('Unknown GLB source key');
    return result;
}
