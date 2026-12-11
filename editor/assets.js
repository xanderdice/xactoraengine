import { isPrefabAsset } from './scenes.js';
import { VirtualRows } from './virtual-rows.js';
import { t } from './i18n.js';
import { isMaterialAsset, textureMime } from '../src/assets/material-document.js';
import { isAudioAsset } from '../src/audio/audio.js';
const THUMBNAIL_BYTES=8*1024*1024;
export const isPreview3D=asset=>asset?.assetId&&!asset.folder&&(/\.(glb|mesh\.json|animation\.json)$/i.test(asset.id)||isMaterialAsset(asset.id));
// A view of the existing asset registry; no duplicate mesh/material ownership.
export function describeAsset(id, asset, renderer) {
    const mesh = renderer.meshes.has(asset), material = renderer.materials.has(asset);
    const buffers = mesh ? [asset.vertex,asset.index,asset.uv2] : material ? [asset.buffer] : [];
    const bytes = buffers.reduce((sum, buffer) => sum + (buffer?.size ?? 0), 0);
    return {id, kind:mesh?'models':material?'materials':'Otros', bytes,
        icon:mesh?(asset.solidBox?'box':id==='sphere'?'sphere':'mesh'):material?'material':'file',
        properties:mesh?{'Vértices':asset.vertexCount,'Triángulos':asset.indexCount/3,'Radio (m)':asset.radius}:
            material?{'Modo alfa':asset.alphaMode,'Metallic':asset.data?.[4],'Roughness':asset.data?.[5]}:{}};
}
export function formatBytes(bytes) {
    return bytes >= 1048576 ? `${(bytes/1048576).toFixed(2)} MiB` : bytes >= 1024 ? `${(bytes/1024).toFixed(1)} KiB` : `${bytes} B`;
}
export function thumbnailCanvas(source){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;canvas.dataset.previewKind='3d';canvas.getContext('2d').drawImage(source,0,0,64,64);return canvas;
}
export class AssetBrowser {
    constructor(panel, assets, renderer, onSelect, previewTexture) {
        this.assets=assets;this.renderer=renderer;this.onSelect=onSelect;this.folder='';this.view='grid';this.selectedIds=new Set();this.residentId=null;this.anchor=null;this.disk=null;this.items=[];this.generation=0;
        const get=id=>panel.querySelector('#'+id);
        this.previewTexture=previewTexture;this.previews=new Map();this.previewTargets=new Map();this.previewQueue=new Map();this.previewEpoch=0;this.previewRunning=false;this.visiblePreviews=new Set();
        this.observer=previewTexture&&typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
            for(const entry of entries){const id=entry.target.dataset.previewId;if(this.previewTargets.get(id)!==entry.target)continue;
                if(entry.isIntersecting)this.visiblePreviews.add(id);else this.visiblePreviews.delete(id);
                if(entry.target.dataset.previewKind==='3d'){
                    if(entry.isIntersecting&&!this.previews.has(id))this.onPreviewVisible?.(id);
                }else if(entry.isIntersecting&&!this.previews.has(id))this.previewQueue.set(id,entry.target);else this.previewQueue.delete(id);}
            void this.loadPreviews();
        },{root:get('assets')}):null;
        this.list=get('assets');this.path=get('assetPath');this.search=get('assetSearch');this.count=get('assetCount');
        this.virtual=new VirtualRows(this.list);
        this.buttons=[...panel.querySelectorAll('[data-asset-view]')];
        this.search.oninput=()=>this.render();
        for(const b of this.buttons)b.onclick=()=>{this.view=b.dataset.assetView;this.render();};
        this.render();
    }
    entries(){if(this.disk)return this.items;return [...this.assets].map(([id,asset])=>describeAsset(id,asset,this.renderer));}
    async setDisk(load,onError){this.invalidatePreviews();this.disk=load;this.onError=onError;this.selectedIds.clear();this.residentId=null;this.anchor=null;this.folder='';this.items=[];this.render();await this.navigate('');}
    async navigate(folder){
        this.beforeNavigate?.();
        if(this.disk){const generation=++this.generation;try{const items=await this.disk(folder);if(generation!==this.generation)return false;this.invalidatePreviews();this.items=items;}catch(error){if(generation===this.generation)this.onError(error);return false;}}
        const hadSelection=this.selectedIds.size>0||this.residentId!==null;this.folder=folder;this.selectedIds.clear();this.residentId=null;this.anchor=null;this.search.value='';this.render();this.list.scrollTop=0;this.list.scrollLeft=0;this.onNavigate?.(hadSelection);return true;
    }
    refresh(){return this.navigate(this.folder);}
    async refreshSelection(){if(!this.disk)return;const folder=this.folder,generation=++this.generation,items=await this.disk(folder);if(generation!==this.generation)return;this.invalidatePreviews();this.items=items;const valid=new Set(items.filter(a=>!a.folder).map(a=>a.id));for(const id of this.selectedIds)if(!valid.has(id))this.selectedIds.delete(id);if(!valid.has(this.anchor))this.anchor=null;this.render();}
    async refreshScriptLinks(load){
        const items=this.items,serial=(this.scriptLinkSerial??0)+1;this.scriptLinkSerial=serial;
        const scripts=items.filter(item=>!item.folder&&/\.js$/i.test(item.id));if(!scripts.length)return;
        const linked=new Set(await load(scripts.map(item=>item.assetId)));
        if(this.items!==items||this.scriptLinkSerial!==serial)return;
        let changed=false;
        for(const item of scripts){const value=linked.has(item.assetId);if(!!item.linked!==value){item.linked=value;changed=true;}}
        if(changed)this.render();
    }
    get selected(){return this.selectedIds.values().next().value??null;}
    get selectedEntries(){return this.items.filter(a=>!a.folder&&this.selectedIds.has(a.id));}
    get selection(){if(this.residentId!==null){const id=this.residentId,asset=this.assets.get(id);if(!asset)return null;return {...describeAsset(id,asset,this.renderer),assetId:id,residentKind:this.renderer.meshes.has(asset)?'mesh':'material'};}if(this.selectedIds.size>1)return {disk:true,multiple:true};if(this.disk){const entry=this.items.find(a=>!a.folder&&a.id===this.selected);return entry?{...entry,disk:true}:null;}const asset=this.assets.get(this.selected);return asset?describeAsset(this.selected,asset,this.renderer):null;}
    selectResident(id){
        const asset=this.assets.get(id);if(!this.renderer.meshes.has(asset)&&!this.renderer.materials.has(asset))throw Error('Asset inexistente');
        this.selectedIds.clear();this.anchor=null;this.residentId=id;this.updateSelection();
    }
    select(id,ev={}){
        this.residentId=null;
        if(Array.isArray(id)){
            const valid=new Set(this.items.filter(a=>!a.folder).map(a=>a.id));
            if(!this.disk||!id.length||!id.every(value=>valid.has(value)))throw Error('Asset inexistente');
            this.selectedIds=new Set(id);this.anchor=id.at(-1);this.updateSelection();return;
        }
        if(this.disk?!this.items.some(a=>!a.folder&&a.id===id):!this.assets.has(id))throw Error('Asset inexistente');
        const ids=this.selectedIds;
        if(this.disk&&ev.shiftKey&&this.anchor!==null){
            const items=this.virtual.items,a=items.findIndex(item=>item.id===this.anchor&&!item.folder),b=items.findIndex(item=>item.id===id&&!item.folder);
            if(a>=0&&b>=0){ids.clear();for(let i=Math.min(a,b);i<=Math.max(a,b);i++)if(!items[i].folder)ids.add(items[i].id);this.updateSelection();return;}
        }
        if(this.disk&&(ev.ctrlKey||ev.metaKey)){if(ids.has(id)){if(ids.size>1)ids.delete(id);}else ids.add(id);}else{ids.clear();ids.add(id);}
        this.anchor=id;this.updateSelection();
    }
    clear(){if(this.selectedIds.size||this.residentId!==null){this.residentId=null;this.selectedIds.clear();this.anchor=null;this.updateSelection();}}
    updateSelection(){for(const row of this.virtual.window.children){const pressed=String(this.selectedIds.has(row.dataset.assetPath));if(row.getAttribute('aria-pressed')!==pressed)row.setAttribute('aria-pressed',pressed);}}
    resetPreviewRows(){this.observer?.disconnect();this.previewQueue.clear();this.previewTargets.clear();this.visiblePreviews.clear();}
    invalidatePreviews(){this.previewEpoch++;this.resetPreviewRows();this.previews.clear();this.onPreviewInvalidated?.();}
    async loadPreviews(){
        if(this.previewRunning)return;
        this.previewRunning=true;
        try{
            while(this.previewQueue.size){
                const [id,target]=this.previewQueue.entries().next().value;this.previewQueue.delete(id);
                if(this.previews.has(id)||!target.isConnected)continue;
                const epoch=this.previewEpoch;let canvas=null;
                try{({canvas}=await this.previewTexture(id,{maxEdge:64,maxBytes:THUMBNAIL_BYTES}));canvas.className='asset-preview-thumb';}catch(error){console.warn('Asset thumbnail:',id,error.message??error);}
                if(epoch!==this.previewEpoch)continue;
                this.cachePreview(id,canvas);
            }
        }finally{this.previewRunning=false;}
    }
    cachePreview(id,canvas){
        // One shared bounded cache for raster and captured 3D previews.
        this.previews.get(id)?.remove();this.previews.delete(id);
        if(this.previews.size>=64){
            const oldest=[...this.previews.keys()].find(key=>!this.visiblePreviews.has(key))??this.previews.keys().next().value;
            this.previews.get(oldest)?.remove();this.previews.delete(oldest);
        }
        if(canvas)canvas.className='asset-preview-thumb';this.previews.set(id,canvas);
        if(canvas)this.previewTargets.get(id)?.append(canvas);
    }
    cache3D(id,source){
        this.cachePreview(id,thumbnailCanvas(source));
    }
    invalidate3D(ids=null){
        for(const [id,canvas] of this.previews)if(canvas?.dataset.previewKind==='3d'&&(ids===null||ids.has(id))){canvas.remove();this.previews.delete(id);}
        this.onPreviewInvalidated?.(ids);
    }
    detailHeader(){
        const head=document.createElement('div');head.className='asset-columns';
        for(const [index,title] of ['Nombre','Tipo','Tamaño'].entries()){
            const col=document.createElement('span');col.className='asset-column';col.textContent=t(title);
            const handle=document.createElement('span');handle.className='asset-column-resize';handle.tabIndex=0;
            handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label',t(title));
            handle.setAttribute('aria-valuemin','64');handle.setAttribute('aria-valuemax','4096');
            const resize=width=>{const value=Math.max(64,Math.min(4096,width));this.list.style.setProperty('--asset-column-'+index,value+'px');handle.setAttribute('aria-valuenow',String(Math.round(value)));};
            let drag=null;
            handle.onpointerdown=ev=>{if(ev.button!==0)return;ev.preventDefault();handle.focus();drag={id:ev.pointerId,x:ev.clientX,width:col.getBoundingClientRect().width};handle.setPointerCapture(ev.pointerId);};
            handle.onpointermove=ev=>{if(drag?.id===ev.pointerId)resize(drag.width+ev.clientX-drag.x);};
            handle.onlostpointercapture=()=>{drag=null;};
            handle.onkeydown=ev=>{if(!['ArrowLeft','ArrowRight'].includes(ev.key))return;ev.preventDefault();ev.stopPropagation();resize(col.getBoundingClientRect().width+(ev.key==='ArrowRight'?16:-16));};
            col.append(handle);head.append(col);
        }
        this.list.append(head);
        for(const col of head.children)col.lastChild.setAttribute('aria-valuenow',String(Math.round(col.getBoundingClientRect().width)));
    }
    render(){
        if(!this.list.isConnected)this.resetPreviewRows();
        const {scrollTop,scrollLeft}=this.list;
        const entries=this.entries(),query=this.search.value.trim().toLowerCase(),type=query.match(/^(?:tipo|type):(\S+)(?:\s+|$)/);
        const name=type?query.slice(type[0].length):query;
        const matches=a=>(!name||a.id.toLowerCase().includes(name))&&(!type||[a.kind,a.icon,t(a.kind)].some(value=>value?.toLowerCase()===type[1]));
        const items=this.disk||this.folder||query?entries.filter(a=>(this.disk||!this.folder||a.kind===this.folder)&&matches(a)):[...new Set(entries.map(a=>a.kind))].map(kind=>({id:kind,kind:'Carpeta',icon:'folder',folder:true,bytes:null}));
        this.count.textContent=String(entries.length);this.path.hidden=!this.folder;this.path.replaceChildren();this.path.title=this.folder?'Assets / '+this.folder:'';
        if(this.folder){const parts=this.folder.split('/');for(const [i,part] of ['Assets',...parts].entries()){const destination=parts.slice(0,i).join('/'),b=document.createElement('button');b.type='button';b.textContent=part;b.ondblclick=()=>this.navigate(destination);b.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();this.navigate(destination);}};this.path.append(b);}}
        for(const b of this.buttons)b.setAttribute('aria-pressed',String(b.dataset.assetView===this.view));
        this.list.className='panel-body asset-'+this.view;this.list.replaceChildren();
        if(this.view==='detail')this.detailHeader();
        const header=this.view==='detail'?this.list.firstElementChild:null;
        const visibleItems=this.folder?[{id:"..",kind:"Carpeta superior",icon:"parent",folder:true,parent:true,bytes:null},...items]:items;
        this.virtual.set(visibleItems,{rowRem:this.view==='grid'?7:2.2,cellRem:this.view==='grid'?7:0,gap:this.view==='grid'?6:2,header,resetRows:()=>this.resetPreviewRows(),render:item=>{
            const row=document.createElement('button');row.type='button';row.className='asset-item';if(item.assetId)row.dataset.assetId=item.assetId;if(!item.folder)row.dataset.assetPath=item.id;row.setAttribute('aria-pressed',String(!item.folder&&this.selectedIds.has(item.id)));
            const name=document.createElement('span');name.className='asset-name';const thumb=document.createElement('span');thumb.className='asset-thumb';thumb.dataset.icon=item.icon;thumb.setAttribute('aria-hidden','true');const label=document.createElement('span');label.textContent=item.id;name.append(thumb,label);
            const kind=document.createElement('span');kind.className='asset-kind';kind.textContent=t(item.kind);const size=document.createElement('span');size.className='asset-size';size.textContent=item.bytes===null?'—':formatBytes(item.bytes);row.append(name,kind,size);
            const dragKind=/\.glb$/i.test(item.id)?'model':/\.mesh\.json$/i.test(item.id)?'meshdescriptor':isPrefabAsset(item.id)?'prefab':isMaterialAsset(item.id)?'material':isAudioAsset(item.id)?'audio':/\.js$/i.test(item.id)?'script':textureMime(item.id)?'texture':null;
            if(item.assetId&&!item.folder&&dragKind){row.draggable=true;row.ondragstart=ev=>{
                if(this.selectedIds.size>1&&this.selectedIds.has(item.id)){ev.preventDefault();return;}
                ev.dataTransfer.setData('application/x-webgpu-'+dragKind,item.assetId);
                if(dragKind==='model'||dragKind==='prefab')ev.dataTransfer.setData('application/x-webgpu-asset',item.assetId);
                ev.dataTransfer.effectAllowed='copy';
            };}
            row.title=item.id+' · '+kind.textContent+' · '+size.textContent;
            if(item.linked){const badge=document.createElement('span');badge.className='asset-linked';badge.dataset.icon='linked';thumb.append(badge);row.title+=' · '+t(/\.js$/i.test(item.id)?'Script asignado a escena o prefab':'Vinculado a un modelo');row.setAttribute('aria-label',row.title);}
            if(item.folder){
                const open=()=>this.navigate(item.parent?this.folder.split('/').slice(0,-1).join('/'):this.folder?this.folder+'/'+item.id:item.id);
                row.ondblclick=open;row.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();open();}};
                if(item.parent){row.id='assetUp';row.setAttribute('aria-label',t('Carpeta superior'));label.textContent='...';}
            }else {row.onclick=ev=>this.onSelect(item.id,ev);if(/\.js$/i.test(item.id)&&this.onOpenScript)row.ondblclick=()=>this.onOpenScript(item.assetId);}
            const mime=textureMime(item.id);
            if(this.view==='grid'&&item.assetId&&!item.folder){
                const id=item.assetId;thumb.dataset.previewId=id;this.previewTargets.set(id,thumb);
                if(this.previews.has(id)){const cached=this.previews.get(id);if(cached)thumb.append(cached);}
                if(isPreview3D(item)){thumb.dataset.previewKind='3d';this.observer?.observe(thumb);}
                else if(this.observer&&mime&&mime!=='image/ktx2'&&item.bytes<=THUMBNAIL_BYTES)this.observer.observe(thumb);
            }
            return row;
        }});
        if(!items.length){const empty=document.createElement('p');empty.textContent=t('No hay assets.');this.list.append(empty);}
        this.list.scrollTop=scrollTop;this.list.scrollLeft=this.view==='detail'?scrollLeft:0;this.virtual.update();
    }
}
export function renderAssetProperties(container,title,properties){
    const section=document.createElement('details');section.className='component';section.open=true;
    const summary=document.createElement('summary');summary.textContent=t(title);section.append(summary);
    const list=document.createElement('dl');list.className='asset-properties';
    for(const [name,value] of Object.entries(properties)){
        if(value===undefined||Number.isNaN(value))continue;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=t(name);dd.textContent=typeof value==='number'?Number(value.toFixed(4)):name==='Tipo'?t(value):value;list.append(dt,dd);
    }
    section.append(list);container.append(section);
}
export function renderAssetInspector(container, asset){
    container.replaceChildren();const heading=document.createElement('h3');heading.textContent=asset.id;container.append(heading);
    renderAssetProperties(container,'Asset',{'Tipo':asset.kind,[asset.disk?'Tamaño':'Tamaño de buffers GPU']:formatBytes(asset.bytes),...(asset.assetId?{'ID':asset.assetId}:{}),...asset.properties});
}
