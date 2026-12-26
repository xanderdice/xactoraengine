import {__xactoraModule} from '../build/xactora-engine.min.js';
import {renderComponents,renderComponentAdd,componentDefaults,patchComponents,field} from '../editor/public/inspector.js';
import {renderMaterialFields} from '../editor/public/material.js';
const {newMaterialDocument,materialDocument}=__xactoraModule('src/assets/material-document.js');
import {setLanguage} from '../editor/public/i18n.js';
const {scriptBindings}=__xactoraModule('src/core/scripts.js');
// Exercise the real DOM controls in the same browser as the native GPU audit.
// Detached fixtures never mutate the operator's scene or load project scripts.
export async function auditInspector(){
    const host=document.createElement('div');host.hidden=true;document.body.append(host);
    const a={components:{light:{enabled:true,type:'point',color:[.1,.2,.3]}}},b={components:{light:{enabled:true,type:'point',color:[.4,.5,.6]}}},doc={entities:{a,b}},checks={};
    const id='asset-00000000-0000-4000-8000-000000000001';
    const control=(label,tag='input')=>[...host.querySelectorAll('label')].find(el=>el.firstElementChild?.textContent===label)?.querySelector(tag);
    let clipboard=null;
    const draw=(ids)=>{host.replaceChildren();const nodes=ids.map(id=>doc.entities[id]),actions={project:true,clipboardType:clipboard?.type,edit:(type,key,v,axis)=>patchComponents(doc,ids,type,key,typeof v==='function'?v(doc.entities[ids[0]].components[type]):v,axis),pick:(kind,current,apply)=>apply(id),add:type=>nodes.forEach(n=>{n.components[type]=componentDefaults(type);}),remove:type=>nodes.forEach(n=>{delete n.components[type];}),copy:(type,data)=>{clipboard={type,data:structuredClone(data)};},paste:type=>nodes.forEach(n=>{n.components[type]={...n.components[type],...structuredClone(clipboard.data)};})};renderComponentAdd(host,nodes,actions);renderComponents(host,nodes,actions);};
    try{
        draw(['a','b']);const range=control('range');checks.optional=range?.type==='number'&&range.value===''&&range.placeholder==='Sugerido: 10'&&!Object.hasOwn(a.components.light,'range')&&!Object.hasOwn(b.components.light,'range');
        range.value='18';range.dispatchEvent(new Event('change'));checks.groupRange=a.components.light.range===18&&b.components.light.range===18;
        const y=host.querySelector('[aria-label="color G"]');checks.mixed=y?.value==='';y.value='.7';y.dispatchEvent(new Event('change'));checks.groupAxis=JSON.stringify(a.components.light.color)===JSON.stringify([.1,.7,.3])&&JSON.stringify(b.components.light.color)===JSON.stringify([.4,.7,.6]);
        draw(['a','b']);const clear=control('range')?.closest('.inline-property')?.querySelector('button');clear?.click();checks.inheritance=!Object.hasOwn(a.components.light,'range')&&!Object.hasOwn(b.components.light,'range');
        a.components.light.enabled=false;draw(['a','b']);let header=host.querySelector('summary'),toggle=header.querySelector('.component-enabled');checks.headerMixed=toggle.indeterminate&&header.querySelector('[data-copy-component]').disabled;
        header.parentElement.open=false;toggle.click();checks.headerToggle=a.components.light.enabled&&b.components.light.enabled&&!header.parentElement.open;
        draw(['a']);header=host.querySelector('summary');header.parentElement.open=false;header.querySelector('[data-copy-component]').click();checks.headerCopy=clipboard?.type==='light'&&!header.parentElement.open;
        draw(['b']);header=host.querySelector('summary');header.parentElement.open=false;header.querySelector('[data-paste-component]').click();checks.headerPaste=JSON.stringify(b.components.light)===JSON.stringify(a.components.light)&&!header.parentElement.open;
        header.querySelector('[data-icon="trash"]').click();checks.headerRemove=!Object.hasOwn(b.components,'light')&&!header.parentElement.open;
        draw(['b']);const add=host.querySelector('.component-add'),choice=add.querySelector('select');choice.value='camera';choice.dispatchEvent(new Event('change'));checks.addExplicit=!b.components.camera&&host.firstElementChild===add.parentElement;
        add.querySelector('button:not([data-icon])').click();checks.addComponent=!!b.components.camera;
        draw(['b']);host.querySelector('.component-add [data-paste-component]').click();checks.pasteMissing=!!b.components.light;
        a.components.light.type='directional';draw(['a']);checks.directionalHelp=host.textContent.includes('primera luz direccional activa')&&host.textContent.includes('Si atmosphere.sunSource = directional, también controla el cielo y el IBL procedural vinculados.');
        setLanguage('en',null);try{draw(['a']);checks.directionalHelpEnglish=host.textContent.includes('first active directional light')&&host.textContent.includes('If atmosphere.sunSource = directional, it also controls the linked procedural sky and IBL.');}finally{setLanguage('es',null);}
        a.components={script:{enabled:true,asset:id}};draw(['a']);[...host.querySelectorAll('button')].find(x=>x.textContent==='Añadir script')?.click();checks.bindings=scriptBindings(a.components.script).length===2&&!Object.hasOwn(a.components.script,'asset');
        a.components = {particleSystem:{enabled:true, preset:'fire'}};
        b.components = {particleSystem:{enabled:true, preset:'smoke'}};
        draw(['a','b']);
        const velocity = host.querySelector('[aria-label="velocity X"]');
        velocity.value = '7';
        velocity.dispatchEvent(new Event('change'));
        const first = a.components.particleSystem.velocity;
        const second = b.components.particleSystem.velocity;
        checks.inheritedGroupAxis = first?.[0] === 7 && second?.[0] === 7 && first[1] !== second[1];
        a.components = {volumeEffect:componentDefaults('volumeEffect')};
        draw(['a']);
        const size = host.querySelector('[aria-label="size X"]');
        size.value = '2';
        size.dispatchEvent(new Event('change'));
        checks.inheritedSingleAxis = a.components.volumeEffect.size?.[0] === 2;
        host.replaceChildren();let position;const vector=field(host,'position',[1,2,3],v=>{position=v;});
        const axes=[...vector.querySelectorAll('.axis-control')];checks.vectorAxisLabels=axes.map(e=>e.firstElementChild.textContent).join('')==='XYZ'&&axes.every((e,i)=>e.firstElementChild.dataset.axis==='XYZ'[i]&&e.querySelector('input').getAttribute('aria-label')==='position '+'XYZ'[i]);
        const z=axes[2].querySelector('input');z.value='4';z.dispatchEvent(new Event('change'));checks.vectorAxisCommit=JSON.stringify(position)==='[1,2,4]';
        checks.colorChannelLabels=y.previousElementSibling?.dataset.axis==='G';
        host.replaceChildren();let saved;renderMaterialFields(host,newMaterialDocument(),[],async next=>{saved=materialDocument(next);return true;},v=>v,()=>{},null);
        const roughness=control('roughness');roughness.value='.25';await host.querySelector('fieldset').onchange();checks.material=saved?.roughness===.25&&saved.metallic===0;
        return {scope:'Real browser DOM: component headers and explicit add/paste, optional fields, group axis edits, inherited values, script bindings, material codec; no project changes',checks,passed:Object.values(checks).every(Boolean)};
    }finally{host.remove();}
}
