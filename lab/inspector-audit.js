import {renderComponents,patchComponents} from '../editor/inspector.js';
import {renderMaterialFields} from '../editor/material.js';
import {newMaterialDocument,materialDocument} from '../src/assets/material-document.js';
import {scriptBindings} from '../src/core/scripts.js';
// Exercise the real DOM controls in the same browser as the native GPU audit.
// Detached fixtures never mutate the operator's scene or load project scripts.
export async function auditInspector(){
    const host=document.createElement('div');host.hidden=true;document.body.append(host);
    const a={components:{light:{enabled:true,type:'point',color:[.1,.2,.3]}}},b={components:{light:{enabled:true,type:'point',color:[.4,.5,.6]}}},doc={entities:{a,b}},checks={};
    const id='asset-00000000-0000-4000-8000-000000000001';
    const control=(label,tag='input')=>[...host.querySelectorAll('label')].find(el=>el.firstElementChild?.textContent===label)?.querySelector(tag);
    const draw=(ids)=>{host.replaceChildren();renderComponents(host,ids.map(id=>doc.entities[id]),{project:true,edit:(type,key,v,axis)=>patchComponents(doc,ids,type,key,typeof v==='function'?v(doc.entities[ids[0]].components[type]):v,axis),pick:(kind,current,apply)=>apply(id),add(){},remove(){},copy(){},paste(){}});};
    try{
        draw(['a','b']);const range=control('range');checks.optional=range?.type==='number'&&range.valueAsNumber===10;
        range.value='18';range.dispatchEvent(new Event('change'));checks.groupRange=a.components.light.range===18&&b.components.light.range===18;
        const y=host.querySelector('[aria-label="color Y"]');checks.mixed=y?.value==='';y.value='.7';y.dispatchEvent(new Event('change'));checks.groupAxis=JSON.stringify(a.components.light.color)===JSON.stringify([.1,.7,.3])&&JSON.stringify(b.components.light.color)===JSON.stringify([.4,.7,.6]);
        draw(['a','b']);const clear=control('range')?.closest('.inline-property')?.querySelector('button');clear?.click();checks.inheritance=!Object.hasOwn(a.components.light,'range')&&!Object.hasOwn(b.components.light,'range');
        a.components={script:{enabled:true,asset:id}};draw(['a']);[...host.querySelectorAll('button')].find(x=>x.textContent==='Añadir script')?.click();checks.bindings=scriptBindings(a.components.script).length===2&&!Object.hasOwn(a.components.script,'asset');
        host.replaceChildren();let saved;renderMaterialFields(host,newMaterialDocument(),[],async next=>{saved=materialDocument(next);return true;},v=>v,()=>{},null);
        const roughness=control('roughness');roughness.value='.25';await host.querySelector('fieldset').onchange();checks.material=saved?.roughness===.25&&saved.metallic===0;
        return {scope:'Real browser DOM: optional fields, group axis edits, inherited values, script bindings, material codec; no project changes',checks,passed:Object.values(checks).every(Boolean)};
    }finally{host.remove();}
}
