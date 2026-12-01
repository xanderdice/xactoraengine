import {scriptBindings} from '../src/core/scripts.js';
import { VirtualRows } from './virtual-rows.js';
import { sceneModelRoot } from '../src/engine.js';
import { t } from './i18n.js';
import { componentLabel } from './inspector.js';
function actantIcon(actant,cursor) {
    if(sceneModelRoot(actant)===actant)return 'mesh';
    if(actant===cursor)return 'cursor';
    const light=actant.getComponent('light');
    if(light)return light.type==='spot'?'spot':light.type==='point'?'light':'sun';
    if(actant.getComponent('camera'))return 'camera';
    const mesh=actant.getComponent('render')?.mesh;
    return mesh?(mesh.solidBox?'box':'mesh'):'group';
}
// Imported model internals are not exposed as editable tree branches.
export function isHierarchyBranch(actant){
    return actant.children.size>0&&sceneModelRoot(actant)!==actant;
}
export function setHierarchyCollapsed(actant,collapsed,collapse){
    const pending=[actant];
    while(pending.length){
        const node=pending.pop();
        if(!isHierarchyBranch(node))continue;
        if(collapse)collapsed.add(node.guid);else collapsed.delete(node.guid);
        for(const child of node.children)pending.push(child);
    }
}
export function dropPlacement(target, source, fraction, root) {
    const sources=Array.isArray(source)?source:[source];
    for(let node=target;node;node=node.parent)if(sources.includes(node))return null;
    if(target===root||fraction>=.25&&fraction<=.75)return {parent:target,before:null,mode:'child'};
    const siblings=[...target.parent.children].filter(e=>!sources.includes(e)),index=siblings.indexOf(target);
    return {parent:target.parent,before:fraction<.25?target:siblings[index+1]??null,mode:fraction<.25?'before':'after'};
}
// Compile once per tree refresh; no indexing or work in the runtime loop.
export function hierarchyMatcher(query,{fields=['name','tags','guid'],smart=true,scriptNames=new Map()}={}){
    const normalize=smart?s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,''):s=>s.toLowerCase();
    const filter=normalize(query.trim());if(!filter)return null;
    const words=smart?filter.split(/\s+/):[filter],remaining=new Set(fields);
    return e=>{
        const values=[];
        if(remaining.has('name'))values.push(e.name);
        if(remaining.has('guid'))values.push(e.guid);
        if(remaining.has('tags')&&e._tags)values.push(...e._tags.list());
        if(remaining.has('component'))for(const type of e.components.keys()){const label=componentLabel(type);values.push(type,label,t(label));}
        if(remaining.has('script'))for(const binding of scriptBindings(e.getComponent('script'))){const name=scriptNames.get(binding.asset);if(name)values.push(name);}
        const text=values.map(normalize);
        return words.every(word=>text.some(value=>value.includes(word)));
    };
}
// Branch state is inherited; the GUID sets belong only to the editor session.
export function branchMarked(actant,marks){
    if(marks.size)for(let e=actant;e;e=e.parent)if(marks.has(e.guid))return true;
    return false;
}
const windows=new WeakMap();
export function hierarchyRange(tree,anchor,end){
    const items=windows.get(tree)?.virtual.items??[],a=items.findIndex(item=>item.e===anchor),b=items.findIndex(item=>item.e===end);
    return a<0||b<0?[end]:items.slice(Math.min(a,b),Math.max(a,b)+1).map(item=>item.e);
}
export function selectHierarchy(tree,selected,reveal=false,selection=null){
    const entry=windows.get(tree);if(!entry)return false;
    const {virtual,options}=entry;options.selected=selected;options.selection=selection;
    if(reveal)virtual.update(virtual.items.findIndex(item=>item.e===selected));
    for(const row of virtual.window.children){const active=selection?selection.has(row.dataset.guid):row.dataset.guid===selected?.guid;if(row.getAttribute('aria-selected')!==String(active)){row.classList.toggle('selected',active);row.setAttribute('aria-selected',String(active));}}
    return true;
}
export function renderHierarchy(tree,root,options){
    const {collapsed,selected,select,frame,move}=options,filter=hierarchyMatcher(options.filter,options.search);let count=0,dragged=null;
    const items=[];
    if(filter){
        const matching=new Set();
        function matches(e){if(e!==options.cursor)count++;let visible=filter(e);if(isHierarchyBranch(e))for(const c of e.children)if(matches(c))visible=true;if(visible)matching.add(e);return visible;}
        function flatten(e,depth){if(!matching.has(e))return;items.push({e,depth});if(isHierarchyBranch(e))for(const c of e.children)flatten(c,depth+1);}
        matches(root);flatten(root,0);
    }else{
        function walk(e,depth,visible){if(e!==options.cursor)count++;if(visible)items.push({e,depth});if(isHierarchyBranch(e))for(const c of e.children)walk(c,depth+1,visible&&!collapsed.has(e.guid));}
        walk(root,0,true);
    }
    let entry=windows.get(tree);if(!entry){tree.replaceChildren();entry={virtual:new VirtualRows(tree)};windows.set(tree,entry);}entry.options=options;
    const {virtual}=entry;
    virtual.set(items,{rowRem:2,reveal:options.reveal?items.findIndex(v=>v.e===selected):-1,render:({e,depth})=>{
            const row=document.createElement('div'),toggle=document.createElement('button'),label=document.createElement('button');
            const active=options.selection?options.selection.has(e.guid):e===options.selected;
            row.className='tree-row'+(active?' selected':'')+(!e.active?' inactive':'');row.dataset.guid=e.guid;row.style.paddingLeft=depth*.9+'rem';row.setAttribute('role','treeitem');row.setAttribute('aria-level',String(depth+1));row.setAttribute('aria-selected',String(active));
            const branch=isHierarchyBranch(e);
            toggle.className='tree-toggle';toggle.disabled=!branch||!!filter;toggle.dataset.icon=collapsed.has(e.guid)&&!filter?'chevron':'down';toggle.setAttribute('aria-label',t('Expandir/contraer')+' '+e.name);
            toggle.onclick=()=>{collapsed.has(e.guid)?collapsed.delete(e.guid):collapsed.add(e.guid);renderHierarchy(tree,root,{...options,reveal:false});};
            label.className='tree-label';label.dataset.icon=actantIcon(e,options.cursor);label.textContent=e.name||t('(sin nombre)');label.title=e.name;
            if(options.hidden&&branchMarked(e,options.hidden)){row.dataset.viewHidden='';label.title+=' · '+t('Oculto en viewport');}
            if(options.locked&&branchMarked(e,options.locked)){row.dataset.viewLocked='';label.title+=' · '+t('Edición bloqueada en la selección');}
            if(label.title!==e.name)label.setAttribute('aria-label',label.title);label.onclick=ev=>select(e,ev);label.ondblclick=()=>frame(e);row.oncontextmenu=ev=>{if(options.context){ev.preventDefault();ev.stopPropagation();options.context(e,ev);}};row.draggable=e!==root&&e!==options.cursor;
            if(branch)row.setAttribute('aria-expanded',String(!collapsed.has(e.guid)||!!filter));
            const placement=ev=>{const rect=row.getBoundingClientRect();return dragged&&e!==options.cursor?dropPlacement(e,dragged,(ev.clientY-rect.top)/rect.height,root):null;};
            row.ondragstart=ev=>{dragged=options.selection?.has(e.guid)?options.dragRoots():[e];ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',e.guid);};
            row.ondragend=()=>{dragged=null;for(const r of tree.querySelectorAll('[data-drop]'))delete r.dataset.drop;};
            row.ondragover=ev=>{const p=placement(ev);if(p){ev.preventDefault();ev.dataTransfer.dropEffect='move';row.dataset.drop=p.mode;}};
            row.ondragleave=()=>delete row.dataset.drop;
            row.ondrop=ev=>{const p=placement(ev);delete row.dataset.drop;if(!p)return;ev.preventDefault();ev.stopPropagation();const child=dragged;dragged=null;move(child.length===1?child[0]:child,p.parent,p.before);};
            label.onkeydown=ev=>{if(options.context&&(ev.key==='ContextMenu'||ev.shiftKey&&ev.key==='F10')){ev.preventDefault();const r=label.getBoundingClientRect();options.context(e,{clientX:r.left,clientY:r.bottom});return;}if(options.selection?.size>1||!ev.altKey||e===root||e===options.cursor||!['ArrowUp','ArrowDown'].includes(ev.key))return;ev.preventDefault();const siblings=[...e.parent.children],i=siblings.indexOf(e),before=ev.key==='ArrowUp'?siblings[i-1]:siblings[i+2]??null;if(ev.key==='ArrowUp'&&i===0||ev.key==='ArrowDown'&&i===siblings.length-1)return;if(before!==options.cursor)move(e,e.parent,before);};
            row.append(toggle,label);return row;
    }});return count;
}
