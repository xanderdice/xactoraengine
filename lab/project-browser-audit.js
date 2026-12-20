import {editorStyles} from './editor-styles.js';
import {projectBrowser} from '../editor/public/project-browser.js';
import {readProject,writeProject} from '../editor/public/projects.js';

// Use the real dialog markup and controller with a deterministic catalogue.
// The product suite exercises the actual filesystem service in temp folders.
export async function auditProjectBrowser(){
    const response=await fetch('/editor/public/index.html');if(!response.ok)throw Error('Editor markup unavailable');
    const markup=new DOMParser().parseFromString(await response.text(),'text/html'),dialog=document.importNode(markup.querySelector('#projectDialog'),true),checks={},calls=[],saved=new Map(),storage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)};
    const base='/Documents/xactora proyects',path=base+'/Sample',catalogue={base,projects:[{name:'Sample',path,file:'Sample.xac',description:'<script>safe</script>',startScene:'Main.json',modified:'2026-01-01T00:00:00Z'}],unavailable:[]};
    writeProject(storage,{name:'Sample',path,scene:'Second.json'});
    // Isolate the real editor CSS from the lab's own layout and test resize.
    const css=await editorStyles(),frame=document.createElement('iframe');frame.style.cssText='display:block;width:900px;height:600px;border:0';let browser;
    try{
        const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Project layout fixture load timeout')),5000);frame.onload=()=>{clearTimeout(timer);resolve();};});
        frame.srcdoc='<!doctype html><html><head></head><body></body></html>';document.body.append(frame);await loaded;
        const d=frame.contentDocument,w=frame.contentWindow,style=d.createElement('style');style.textContent=css;d.head.append(style);d.body.append(dialog);
        const $=id=>dialog.querySelector('#'+id),form=$('projectForm'),fields=form.elements;
        let reject=false;browser=projectBrowser(dialog,{request:async op=>{if(op!=='projectCatalogue')throw Error('Unexpected request');return catalogue;},lastProject:()=>readProject(storage),submit:async(mode,data)=>{calls.push({mode,...data});if(reject)throw Error('Collision');}});
        await browser.open('open');checks.catalogue=$('projectBasePath').textContent===base&&$('projectList').children.length===1&&$('projectList').textContent.includes('Último abierto');checks.safeText=$('projectList').textContent.includes('<script>safe</script>')&&!$('projectList').querySelector('script');
        $('projectSearch').value='missing';$('projectSearch').oninput();checks.search=$('projectList').children.length===0;$('projectSearch').value='sample';$('projectSearch').oninput();$('projectList').firstChild.click();
        checks.selection=fields.path.value===path&&!$('projectConfirm').disabled&&fields.name.disabled&&fields.base.disabled;
        await form.onsubmit(new Event('submit',{cancelable:true}));checks.open=!dialog.open&&calls[0]?.mode==='open'&&calls[0].path===path;
        await browser.open('create');fields.name.value='New Game';fields.name.oninput();checks.destination=$('projectDestination').textContent===base+'/New Game'&&fields.path.disabled&&!fields.name.disabled&&!$('projectConfirm').disabled;
        reject=true;await form.onsubmit(new Event('submit',{cancelable:true}));checks.error=dialog.open&&form.querySelector('.dialog-error').textContent==='Collision'&&!$('projectConfirm').disabled;
        reject=false;await form.onsubmit(new Event('submit',{cancelable:true}));checks.create=!dialog.open&&calls.at(-1).mode==='create'&&calls.at(-1).base===base&&calls.at(-1).name==='New Game';
        checks.storage=readProject(storage).path===path&&readProject(storage).scene==='Second.json';
        catalogue.projects.push(...Array.from({length:50},(_,i)=>({name:'Project '+i,path:base+'/Project '+i,file:'Project.xac',description:'Fixture',startScene:'Main.json',modified:'2026-01-01T00:00:00Z'})));
        $('projectSearch').value='';await browser.open('open');
        const list=$('projectList'),heading=dialog.querySelector('.project-dialog-heading'),actions=dialog.querySelector('.project-actions');
        const layout=()=>{const r=dialog.getBoundingClientRect(),f=actions.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=w.innerWidth+1&&r.bottom<=w.innerHeight+1&&f.bottom<=r.bottom&&list.clientHeight>0&&list.scrollHeight>list.clientHeight&&dialog.scrollHeight<=dialog.clientHeight+1&&form.scrollHeight<=form.clientHeight+1;};
        checks.desktopLayout=layout();const top=heading.getBoundingClientRect().top,bottom=actions.getBoundingClientRect().bottom;list.scrollTop=list.scrollHeight;
        checks.listOnlyScroll=list.scrollTop>0&&heading.getBoundingClientRect().top===top&&actions.getBoundingClientRect().bottom===bottom;
        // A dragged position must be clamped after the browser becomes smaller.
        dialog.style.left='150px';dialog.style.top='40px';dialog.style.right=dialog.style.bottom='auto';
        frame.style.width='360px';frame.style.height='480px';await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        checks.narrowLayout=layout();checks.dragHandle=w.getComputedStyle(heading).cursor==='default'&&w.getComputedStyle(heading).touchAction==='none';
        return {scope:'Real editor dialog DOM and catalogue controller with deterministic requests; filesystem and restart tested separately by product suite',checks,passed:Object.values(checks).every(Boolean)};
    }finally{browser?.dispose();dialog.close();frame.remove();}
}
