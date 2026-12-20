import {engineAPI} from './engine-api.js';
const {gameHUD,hudTypes,hudAnchors,hudActions,mountGameHUD,touchLayout}=engineAPI;
import {componentSection,selectControl,labelControl} from './fields.js';
import {field} from './inspector.js';
import {actionButton} from './panel-tools.js';
// Draft only. The existing project service validates and persists both documents.
export function gameInterfaceDraft(info){return {widgets:gameHUD(info.hud).map(w=>({asset:'',action:'event',value:0,...w})),layout:touchLayout(info.touchLayout)};}
export function interfaceDocument(draft){return {hud:gameHUD(draft.widgets),touchLayout:touchLayout(draft.layout)};}
export function openGameInterface({info,images,resolveImage,save,reportError}){
    const draft=gameInterfaceDraft(info),dialog=document.createElement('dialog'),title=document.createElement('h2'),body=document.createElement('div'),select=selectControl(document,[]),preview=document.createElement('div'),controls=document.createElement('div'),message=document.createElement('p');let overlay=null,saving=false;
    title.textContent='Interfaz del juego';preview.className='hud-authoring-preview';controls.className='panel-tools';message.setAttribute('role','status');dialog.append(title,select,body,preview,controls,message);document.body.append(dialog);
    const refresh=()=>{try{const checked=interfaceDocument(draft);overlay?.dispose();overlay=mountGameHUD(preview,checked.hud,{interactive:false,resolveImage,onError:reportError});preview.style.setProperty('--move-end',checked.touchLayout.moveEnd*100+'%');preview.style.setProperty('--jump-start',checked.touchLayout.jumpStart*100+'%');preview.style.setProperty('--jump-top',checked.touchLayout.jumpTop*100+'%');message.textContent='';}catch(e){message.textContent=e.message;}};
    function render(id=select.value){select.replaceChildren(...draft.widgets.map(w=>new Option(w.id,w.id)));if(id)select.value=id;if(!select.value&&draft.widgets.length)select.selectedIndex=0;body.replaceChildren();const widget=draft.widgets.find(w=>w.id===select.value);
        if(widget){const section=componentSection(body,'Widget');for(const [key,options] of [['type',hudTypes],['text'],['anchor',hudAnchors],['x'],['y'],['width'],...(widget.type==='button'?[['action',hudActions]]:widget.type==='progress'?[['value']]:[])])field(section,key,widget[key],v=>{widget[key]=v;if(key==='type')render(widget.id);else refresh();},options,{axis:key==='x'||key==='y'?key.toUpperCase():null});
            if(widget.type==='image'){const picker=selectControl(document,[['','Elegir imagen…'],...images.map(x=>[x.id,x.path])],widget.asset);labelControl(section,'Imagen',picker);picker.onchange=()=>{widget.asset=picker.value;refresh();};}}
        const layout=componentSection(body,'Controles táctiles');for(const key of Object.keys(draft.layout))field(layout,key,draft.layout[key],v=>{draft.layout[key]=v;refresh();});refresh();
    }
    select.onchange=()=>render();actionButton(controls,'Añadir widget',()=>{if(draft.widgets.length>=32)return;const id='widget-'+crypto.randomUUID();draft.widgets.push({id,type:'text',text:'Texto',anchor:'top-left',x:.04,y:.04,width:.3,asset:'',action:'event',value:0});render(id);});actionButton(controls,'Quitar widget',()=>{draft.widgets=draft.widgets.filter(w=>w.id!==select.value);render();});
    const submit=actionButton(controls,'Guardar',async()=>{if(saving)return;saving=true;submit.disabled=true;try{await save(interfaceDocument(draft));dialog.close();}catch(e){message.textContent=e.message;reportError(e);}finally{saving=false;submit.disabled=false;}});actionButton(controls,'Cancelar',()=>{if(!saving)dialog.close();});dialog.oncancel=e=>{if(saving)e.preventDefault();};dialog.onclose=()=>{overlay?.dispose();dialog.remove();};render();dialog.showModal();return dialog;
}
