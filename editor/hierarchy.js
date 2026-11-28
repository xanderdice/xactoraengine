import { VirtualRows } from './virtual-rows.js';
import { sceneModelRoot } from '../src/engine.js';
import { t } from './i18n.js';
import { componentLabel } from './inspector.js';
function entityIcon(entity,cursor) {
    if(sceneModelRoot(entity)===entity)return 'mesh';
    if(entity===cursor)return 'cursor';
    const light=entity.getComponent('light');
    if(light)return light.type==='spot'?'spot':light.type==='point'?'light':'sun';
    if(entity.getComponent('camera'))return 'camera';
    const mesh=entity.getComponent('render')?.mesh;
    return mesh?(mesh.solidBox?'box':'mesh'):'group';
}
// Imported model internals are not exposed as editable tree branches.
export function isHierarchyBranch(entity){
    return entity.children.size>0&&sceneModelRoot(entity)!==entity;
}
export function setHierarchyCollapsed(entity,collapsed,collapse){
    const pending=[entity];
    while(pending.length){
        const node=pending.pop();
        if(!isHierarchyBranch(node))continue;
        if(collapse)collapsed.add(node.guid);else collapsed.delete(node.guid);
        for(const child of node.children)pending.push(child);
    }
}
export function dropPlacement(target, source, fraction, root) {
    if(target===source)return null;
    if(target===root||fraction>=.25&&fraction<=.75)return {parent:target,before:null,mode:'child'};
    const siblings=[...target.parent.children].filter(e=>e!==source),index=siblings.indexOf(target);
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
        if(remaining.has('script')){const name=scriptNames.get(e.getComponent('script')?.asset);if(name)values.push(name);}
        const text=values.map(normalize);
        return words.every(word=>text.some(value=>value.includes(word)));
    };
}
const windows=new WeakMap();
export function renderHierarchy(tree,root,options){
    const {collapsed,selected,select,frame,move}=options,filter=hierarchyMatcher(options.filter,options.search),matching=new Set();let count=0,dragged=null;
    function matches(e){if(e!==options.cursor)count++;let visible=!filter||filter(e);if(isHierarchyBranch(e))for(const c of e.children)if(matches(c))visible=true;if(visible)matching.add(e);return visible;}
    matches(root);
    const items=[];
    function flatten(e,depth){if(!matching.has(e))return;items.push({e,depth});if(isHierarchyBranch(e)&&(!collapsed.has(e.guid)||filter))for(const c of e.children)flatten(c,depth+1);}
    flatten(root,0);
    let virtual=windows.get(tree);if(!virtual){tree.replaceChildren();virtual=new VirtualRows(tree);windows.set(tree,virtual);}
    virtual.set(items,{rowRem:2,reveal:options.reveal?items.findIndex(v=>v.e===selected):-1,render:({e,depth})=>{
            const row=document.createElement('div'),toggle=document.createElement('button'),label=document.createElement('button');
            row.className='tree-row'+(e===selected?' selected':'')+(!e.active?' inactive':'');row.dataset.guid=e.guid;row.style.paddingLeft=depth*.9+'rem';row.setAttribute('role','treeitem');row.setAttribute('aria-level',String(depth+1));row.setAttribute('aria-selected',String(e===selected));
            const branch=isHierarchyBranch(e);
            toggle.className='tree-toggle';toggle.disabled=!branch||!!filter;toggle.dataset.icon=collapsed.has(e.guid)&&!filter?'chevron':'down';toggle.setAttribute('aria-label',t('Expandir/contraer')+' '+e.name);
            toggle.onclick=()=>{collapsed.has(e.guid)?collapsed.delete(e.guid):collapsed.add(e.guid);renderHierarchy(tree,root,{...options,reveal:false});};
            label.className='tree-label';label.dataset.icon=entityIcon(e,options.cursor);label.textContent=e.name||t('(sin nombre)');label.title=e.name;label.onclick=()=>select(e);label.ondblclick=()=>frame(e);row.oncontextmenu=ev=>{if(options.context){ev.preventDefault();ev.stopPropagation();options.context(e,ev);}};row.draggable=e!==root&&e!==options.cursor;
            if(branch)row.setAttribute('aria-expanded',String(!collapsed.has(e.guid)||!!filter));
            const placement=ev=>{const rect=row.getBoundingClientRect();return dragged&&dragged!==options.cursor&&e!==options.cursor?dropPlacement(e,dragged,(ev.clientY-rect.top)/rect.height,root):null;};
            row.ondragstart=ev=>{dragged=e;ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',e.guid);};
            row.ondragend=()=>{dragged=null;for(const r of tree.querySelectorAll('[data-drop]'))delete r.dataset.drop;};
            row.ondragover=ev=>{const p=placement(ev);if(p){ev.preventDefault();ev.dataTransfer.dropEffect='move';row.dataset.drop=p.mode;}};
            row.ondragleave=()=>delete row.dataset.drop;
            row.ondrop=ev=>{const p=placement(ev);delete row.dataset.drop;if(!p)return;ev.preventDefault();ev.stopPropagation();const child=dragged;dragged=null;move(child,p.parent,p.before);};
            label.onkeydown=ev=>{if(options.context&&(ev.key==='ContextMenu'||ev.shiftKey&&ev.key==='F10')){ev.preventDefault();const r=label.getBoundingClientRect();options.context(e,{clientX:r.left,clientY:r.bottom});return;}if(!ev.altKey||e===root||e===options.cursor||!['ArrowUp','ArrowDown'].includes(ev.key))return;ev.preventDefault();const siblings=[...e.parent.children],i=siblings.indexOf(e),before=ev.key==='ArrowUp'?siblings[i-1]:siblings[i+2]??null;if(ev.key==='ArrowUp'&&i===0||ev.key==='ArrowDown'&&i===siblings.length-1)return;if(before!==options.cursor)move(e,e.parent,before);};
            row.append(toggle,label);return row;
    }});return count;
}
