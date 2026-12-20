import {absoluteProjectInput} from './projects.js';
import {bindFloatingDrag} from './navigation.js';

// A directory catalogue is metadata only. No scene, thumbnail or engine is
// opened until the user explicitly chooses a project.
export function projectBrowser(dialog,{request,submit,lastProject=()=>null,reportError=()=>{}}){
    const $=id=>dialog.querySelector('#'+id),form=$('projectForm'),fields=form.elements;
    const stopObserving=bindFloatingDrag(dialog,dialog.querySelector('.project-dialog-heading'));
    let mode='open',catalogue=null,pending=null;
    const message=text=>{form.querySelector('.dialog-error').textContent=text;};
    function update(){
        const creating=mode==='create';$('projectOpenPane').hidden=creating;$('projectCreatePane').hidden=!creating;
        fields.name.disabled=fields.base.disabled=!creating;fields.path.disabled=creating;
        $('dialogOpen').setAttribute('aria-pressed',String(!creating));$('dialogCreate').setAttribute('aria-pressed',String(creating));
        $('projectConfirm').textContent=pending==='submit'?(creating?'Creando…':'Abriendo…'):(creating?'Crear proyecto':'Abrir proyecto');
        for(const input of [fields.name,fields.base,fields.path])input.readOnly=!!pending;
        $('projectSearch').disabled=!!pending;
        $('projectConfirm').disabled=pending||(creating?!(fields.base.value.trim()&&fields.name.value.trim()):!fields.path.value.trim());
        for(const id of ['dialogOpen','dialogCreate','projectRefresh','projectCancel','demo'])$(id).disabled=pending;
        $('projectDestination').textContent=fields.base.value&&fields.name.value.trim()?fields.base.value.replace(/[\\/]$/,'')+(fields.base.value.startsWith('/')?'/':'\\')+fields.name.value.trim():'';
        for(const card of $('projectList').querySelectorAll('button')){card.disabled=!!pending;card.setAttribute('aria-pressed',String(card.dataset.path===fields.path.value));}
    }
    function render(){
        const host=$('projectList'),search=$('projectSearch').value.trim().toLocaleLowerCase(),last=lastProject();host.replaceChildren();
        const all=catalogue?.projects??[],items=all.filter(p=>[p.name,p.path,p.description].some(v=>v.toLocaleLowerCase().includes(search)));
        // Prefer the last project without losing the server's modification order.
        items.sort((a,b)=>Number(b.path===last?.path)-Number(a.path===last?.path));
        for(const item of items){
            const card=document.createElement('button'),icon=document.createElement('span'),content=document.createElement('div'),name=document.createElement('strong'),description=document.createElement('small'),details=document.createElement('small');
            card.type='button';card.className='project-card';card.dataset.path=item.path;card.title=item.path;icon.dataset.icon='folder';icon.setAttribute('aria-hidden','true');name.textContent=item.name+(item.path===last?.path?' · Último abierto':'');description.textContent=item.description||item.file;details.textContent=item.startScene+' · '+new Date(item.modified).toLocaleDateString();content.append(name,description,details);card.append(icon,content);
            card.onclick=()=>{if(pending)return;fields.path.value=item.path;message('');update();};card.ondblclick=()=>{if(!pending)form.requestSubmit();};host.append(card);
        }
        const unavailable=catalogue?.unavailable??[];$('projectListStatus').textContent=(items.length?`${items.length} de ${all.length} proyectos`:search?'No hay coincidencias.':'No hay proyectos todavía. Creá uno nuevo para empezar.')+(unavailable.length?` · ${unavailable.length} no disponibles: ${unavailable.map(p=>p.name+' ('+p.error+')').join('; ')}`:'');$('projectListStatus').title=$('projectListStatus').textContent;update();
    }
    async function refresh(){
        $('projectListStatus').textContent=$('projectListStatus').title='Buscando proyectos…';pending='catalogue';update();
        try{catalogue=await request('projectCatalogue');$('projectBasePath').textContent=$('projectBasePath').title=catalogue.base;if(!fields.base.value)fields.base.value=catalogue.base;render();}
        catch(error){$('projectListStatus').textContent=$('projectListStatus').title='No se pudo leer Documentos: '+error.message;reportError(error);}
        finally{pending=null;update();}
    }
    function selectMode(next){mode=next;message('');update();if(next==='create')fields.name.focus();else $('projectSearch').focus();}
    async function open(next='open',errorText=''){
        if(pending)return;
        selectMode(next);message(errorText);const last=lastProject();if(last&&!fields.path.value)fields.path.value=last.path;
        if(!dialog.open)dialog.showModal();await refresh();(mode==='create'?fields.name:$('projectSearch')).focus();
    }
    $('dialogOpen').onclick=()=>selectMode('open');$('dialogCreate').onclick=()=>selectMode('create');$('projectRefresh').onclick=()=>{if(!pending)void refresh();};$('projectSearch').oninput=render;fields.path.oninput=fields.name.oninput=fields.base.oninput=update;
    $('projectCancel').onclick=()=>{if(!pending)dialog.close();};dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
    form.onsubmit=async e=>{
        e.preventDefault();if(pending)return;
        const path=fields.path.value.trim(),base=fields.base.value.trim(),name=fields.name.value.trim();
        if(!absoluteProjectInput(mode==='create'?base:path,catalogue?.base??'')){message('Elegí una ruta absoluta del sistema operativo.');return;}
        if(mode==='create'&&!name){message('Ingresá el nombre del proyecto.');return;}
        pending='submit';message('');update();
        try{await submit(mode,{path,base,name});dialog.close();fields.name.value='';fields.path.value='';}
        catch(error){message(error.message);reportError(error);if(mode==='create')await refresh();}
        finally{pending=null;update();}
    };
    return {open,dispose:stopObserving};
}
