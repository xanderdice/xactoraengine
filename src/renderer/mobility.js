import {windStrength} from './wind.js';
// Authored documents and live Actants must agree on which ancestors imply motion.
export function impliesMotion(body, script, character, render) {
    return (body && body.type !== 'static') || !!script || !!character || render?.mobility === 'dynamic';
}

// Render policy is independent of physical simulation. Rigid moving geometry still batches.
export function renderMobility(c,ignoreStaticOverride=false) {
    if(c.mesh?.skinAsset)return 'deforming';
    for (let e=c.actant;e;e=e.parent) {
        if (e.getComponent('animator') || e.getComponent('skeleton') || e.getComponent('skin') || e.getComponent('morph')) return 'deforming';
    }
    if (c.mobility==='dynamic') return 'dynamic';
    if (c.mobility==='static'&&!ignoreStaticOverride) return 'static';
    for (let e=c.actant;e;e=e.parent) {
        if (impliesMotion(e.getComponent('rigidbody'), e.getComponent('script'),
            e.getComponent('character'), e.getComponent('render'))) return 'dynamic';
    }
    return 'static';
}
// 0 = both; 1 = original mesh only; 2 = mesh LOD only. Shared with the WGSL instance flags.
export function lodFlags(c) {
    const motion=renderMobility(c);
    if(c.material?.alphaMode==='blend')return 1;
    if(c.lod===false || motion==='deforming') return 1;
    if(motion==='dynamic' && c.lod!==true && c.impostor!==true) return 1;
    if(c.material?.lightmap || c.material?.water || c.material?.customPipeline || c.material?.alphaMode==='mask' || c.impostor===false || motion==='dynamic' && c.impostor!==true) return 2;
    return 0;
}

// Read-only policy explanation for tools. The renderer remains the single source
// of truth: use the same mobility and LOD flags as instance packing.
export function inspectRenderPolicy(component) {
    const mobility = renderMobility(component);
    const flag = lodFlags(component);
    const material = component.material;
    let reason = 'LOD geométrico e impostores permitidos';
    if (material?.alphaMode === 'blend') reason = 'Material transparente: se conserva la geometría original';
    else if (component.lod === false) reason = 'LOD desactivado explícitamente';
    else if (mobility === 'deforming') reason = 'Geometría deformable: se conserva la geometría original';
    else if (mobility === 'dynamic' && component.lod !== true && component.impostor !== true)
        reason = 'Movilidad dinámica: LOD e impostores requieren habilitación explícita';
    else if (flag === 2) {
        if (mobility === 'dynamic' && component.impostor !== true)
            reason = 'LOD geométrico permitido; impostores requieren habilitación explícita';
        else if (component.impostor === false) reason = 'LOD geométrico permitido; impostores desactivados';
        else reason = 'LOD geométrico permitido; material incompatible con impostores';
    }
    return {
        mobility,
        lodFlag: flag,
        geometricLOD: flag !== 1,
        impostors: flag === 0,
        reason
    };
}

// Bake participation is a lighting policy, not a change to realtime rendering.
// Auto infers candidates from authored hierarchy; externally animated lights must
// declare dynamic. Never treat a moving/deforming hierarchy as baked coverage.
export function lightBakeMode(light){
    const mode=light.bakeMode??'auto';
    if(!['auto','static','mixed','dynamic'].includes(mode))throw Error('Invalid light bakeMode');
    if(mode==='dynamic'||renderMobility(light,true)!=='static')return 'dynamic';
    return mode==='auto'?'static':mode;
}
// Preparation/audit only. Exact dependency values, including direct component
// mutations; conservative invalidation on floating-origin changes is acceptable.
// This is a light signature, not proof of complete scene or receiver coverage.
export function inspectBakeLights(world,mode='autobake'){
    const counts={static:0,mixed:0,dynamic:0},lights=[];
    for(const light of world.query('light')){
        const effective=lightBakeMode(light),type=light.type;
        counts[effective]++;
        const candidate=mode==='autobake'&&effective!=='dynamic'&&['directional','spot','point'].includes(type)&&(light.intensity??1)>0;
        const signature=candidate?lightSignature(world,light,effective):null;
        lights.push({id:light.actant.id,name:light.actant.name,type,requested:light.bakeMode??'auto',mode:effective,candidate,signature});
    }
    return {mode,counts,candidates:lights.filter(l=>l.candidate).length,lights};
}

function lightSignature(world,light,mode=lightBakeMode(light),absolute=false){
    const matrix=Array.from(light.actant.transform.update());
    if(absolute){matrix[12]+=world.origin[0];matrix[14]+=world.origin[2];}
    return JSON.stringify([light.type,mode,absolute?null:Array.from(world.origin),matrix,Array.from(light.direction??[]),Array.from(light.color??[1,1,1]),light.intensity??1,light.range??10,light.innerAngle??20,light.outerAngle??35,light.castShadows===true,light.shadowStrength??1,light.shadowAngularRadius??null]);
}
// In-memory dependency snapshot for preparation/validation, never a portable
// cache key or proof of the contents of an authored atlas. Runtime validation is opt-in.
const bakeSnapshots=new WeakMap();
// Keep large numeric arrays separate from the small identity record. Validation
// compares live arrays directly; no per-receiver matrix/material copies or row
// spreading. Capture and comparison share the same field selection.
function sameValues(a,b,ignoreTail=0){
    if(!b||b.length!==a.length)return false;
    for(let i=0;i<a.length-ignoreTail;i++)if(!Object.is(a[i],b[i]))return false;
    return true;
}
// Import-time lighting context, independent of regional geometry residency.
// Directional and ambient changes always invalidate; dynamic local lights stay realtime.
const lightingIdentities=new WeakMap();
let nextLightingIdentity=0;
function lightingIdentity(value){
    if(!value)return null;
    if(!lightingIdentities.has(value))lightingIdentities.set(value,++nextLightingIdentity);
    return lightingIdentities.get(value);
}
export function captureBakeLighting(r){
    const w=r.world,e=r.environment,weather=e?.weather?.enabled?e.weather.current:null,lights=[];
    for(const l of w.query('light')){
        const mode=lightBakeMode(l);
        if(l.type==='directional'||mode!=='dynamic'&&['spot','point'].includes(l.type))lights.push(l.actant.id,lightSignature(w,l,mode,true));
    }
    return [...lights,...(e?.ambient?.color??[.12,.14,.19]),e?.ambient?.intensity??1,!!e?.enabled,e?.enabled?(e.preparedHDR?.videoSource!==undefined?'dynamic-video':lightingIdentity(e.source)):null,e?.enabled?e.intensity:0,weather?.sunScale??1,weather?.ambientScale??1,weather?.environmentScale??1,r.shadows?.strength,e?.enabled?lightingIdentity(e.probes):null];
}
// Probe guards ignore the final probe-set identity, not the lighting itself.
export const matchesBakeLighting=(saved,current,ignoreProbeSet=false)=>!current?.includes('dynamic-video')&&sameValues(saved,current,Number(ignoreProbeSet));
const whiteColor=Object.freeze([1,1,1,1]);
function geometryRecord(c,expected){
    const m=c.material,mesh=c.mesh;
    const matrix=c.actant.transform.update(),color=c.color??whiteColor;
    if(expected){
        const h=expected[0];
        if(h[0]!==c.actant.id||h[1]!==mesh||h[2]!==mesh.vertex||h[3]!==mesh.index||h[4]!==mesh.uv2||h[5]!==m||h[6]!==m.customPipeline||h[7]!==m.alphaMode||!Object.is(h[8],m.alphaCutoff)||h[9]!==(c.castShadows!==false)||h[10]!==(c.receiveShadows!==false)||h[11]!==m.aoMap)return false;
        const mat=expected[1],col=expected[2],data=expected[3],tex=expected[4];
        if(matrix.length!==mat.length||color.length!==col.length||Math.min(14,m.data.length)!==data.length||Math.min(3,m.textures.length)!==tex.length)return false;
        for(let i=0;i<mat.length;i++)if(!Object.is(matrix[i],mat[i]))return false;
        for(let i=0;i<col.length;i++)if(!Object.is(color[i],col[i]))return false;
        for(let i=0;i<data.length;i++)if(!Object.is(m.data[i],data[i]))return false;
        for(let i=0;i<tex.length;i++)if(!Object.is(m.textures[i],tex[i]))return false;
        return true;
    }
    return [[c.actant.id,mesh,mesh.vertex,mesh.index,mesh.uv2,m,m.customPipeline,m.alphaMode,m.alphaCutoff,c.castShadows!==false,c.receiveShadows!==false,m.aoMap],matrix.slice(),Array.from(color),m.data.slice(0,14),m.textures.slice(0,3)];
}
function dependencyState(r,referenceIds,saved=null){
    const w=r.world,geometry=saved?null:[],lights=[];
    let geometryCount=0,geometryValid=true;
    for(const c of w.query('render')){
        if(!r.meshes.has(c.mesh)||!r.materials.has(c.material)||renderMobility(c)!=='static'||windStrength(c))continue;
        if(saved){if(geometryValid)geometryValid=geometryCount<saved.geometry.length&&geometryRecord(c,saved.geometry[geometryCount]);}
        else geometry.push(geometryRecord(c));
        geometryCount++;
    }
    for(const l of w.query('light')){
        const mode=lightBakeMode(l),candidate=mode!=='dynamic'&&['directional','spot','point'].includes(l.type)&&(l.intensity??1)>0;
        if(candidate||referenceIds.includes(l.actant.id))lights.push([l.actant.id,l,lightSignature(w,l,mode)]);
    }
    const e=r.environment,weather=e.weather;
    const environment=[[...(e.ambient?.color??[.12,.14,.19]),e.ambient?.intensity??1,e.source,e.enabled,e.intensity,e.probes,r.shadows?.strength,weather?.enabled??false,JSON.stringify(weather?.current??null),JSON.stringify(weather?.target??null)]],origin=[Array.from(w.origin)];
    if(!saved)return {geometry,lights,environment,origin};
    const changes=[];
    if(!geometryValid||geometryCount!==saved.geometry.length)changes.push('geometry');
    if(!sameRows(saved.lights,lights))changes.push('lights');
    if(!sameRows(saved.environment,environment))changes.push('environment');
    if(!sameRows(saved.origin,origin))changes.push('origin');
    return {valid:changes.length===0,changes,geometry:geometryCount,lights:lights.length,directCoverage:false};
}
function sameRows(a,b){return a.length===b.length&&a.every((row,i)=>sameValues(row,b[i]));}
export function captureBakeDependencies(r,{referenceLights=[]}={}){
    if(r.environment?.enabled&&r.environment.preparedHDR?.videoSource!==undefined)throw Error('Cannot bake a dynamic video environment');
    if(!Array.isArray(referenceLights)||referenceLights.some(l=>l?.actant?.world!==r.world||l.actant.getComponent('light')!==l||!l.enabled||!l.actant.active))throw Error('Bake references must be active light components in this world');
    const ids=[...new Set(referenceLights.map(l=>l.actant.id))],state=dependencyState(r,ids);
    const snapshot=Object.freeze({schema:1,geometry:state.geometry.length,lights:state.lights.length,referenceLights:ids.length});
    bakeSnapshots.set(snapshot,{renderer:r,ids,state});return snapshot;
}
export function validateBakeDependencies(r,snapshot){
    const saved=bakeSnapshots.get(snapshot);
    if(!saved||saved.renderer!==r)throw Error('Bake snapshot belongs to another renderer or is not a live snapshot');
    return dependencyState(r,saved.ids,saved.state);
}
