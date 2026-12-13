import {openGameInterface} from '../editor/game-interface.js';
import {hierarchyItems,projectFields,properties,actionButton} from '../editor/panel-tools.js';
import {newDocument,nodeDocument,insertNode} from '../editor/authoring.js';
export function auditPanels(){
    const host=document.createElement('section');document.body.append(host);const checks={};
    try{
        const doc=newDocument(),parent=insertNode(doc,nodeDocument('Parent',doc.root)),child=insertNode(doc,nodeDocument('Cámara',parent,{camera:{enabled:true}}));doc.entities[child].tags=['Stage'];
        const collapsed=new Set([parent]);checks.collapse=!hierarchyItems(doc,'',['name'],collapsed).some(x=>x.id===child);checks.search=hierarchyItems(doc,'camara stage',['name','tags'],collapsed).some(x=>x.id===child)&&collapsed.has(parent);
        const updates=[];projectFields(host,{name:'Fixture',file:'Fixture.xac',version:2,coordinates:'LH-Y-up-Z-forward',assetCount:2,description:'Old',startScene:'A.json'},[{name:'A.json'},{name:'B.json'}],patch=>updates.push(patch));
        const desc=host.querySelector('textarea'),select=host.querySelector('select');desc.value='New';desc.dispatchEvent(new Event('change'));select.value='B.json';select.dispatchEvent(new Event('change'));
        checks.description=updates[0]?.description==='New';checks.startScene=updates[1]?.startScene==='B.json';
        const body=properties(host,'Metadata',{Name:'<script>text</script>',Size:'10 B'});checks.safeText=body.querySelector('dd').textContent==='<script>text</script>'&&!body.querySelector('script');let called=false;const button=actionButton(host,'Action',()=>{called=true;});button.click();checks.button=called&&button.type==='button';
        const hud=openGameInterface({info:{},images:[],save:async()=>{},reportError:e=>{throw e;}});try{const add=[...hud.querySelectorAll('button')].find(b=>b.textContent==='Añadir widget');add.click();checks.hudWidget=!!hud.querySelector('.xe-hud-widget')&&hud.querySelector('.xe-hud-widget').textContent==='Texto';checks.hudTouch=!!hud.querySelector('.hud-authoring-preview');}finally{hud.close();}
        return {scope:'Real DOM: project metadata controls, safe text, hierarchy search and collapsed branches; no operator projects modified',checks,passed:Object.values(checks).every(Boolean)};
    }finally{host.remove();}
}
