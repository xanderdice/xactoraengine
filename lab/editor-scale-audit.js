import {VirtualRows,MAX_SCROLL_HEIGHT} from '../editor/public/virtual-rows.js';
import {renderPreferences} from '../editor/public/preferences-panel.js';
import {defaults,normalizePreferences} from '../editor/public/preferences.js';
import {editorStyles} from './editor-styles.js';
// Actual browser layout with a synthetic random-access provider. This does not
// create a million ECS objects or imply that the project codec accepts them.
export async function auditEditorScale(){
    const response=await fetch('/editor/public/index.html');if(!response.ok)throw Error('Editor markup unavailable');
    const markup=new DOMParser().parseFromString(await response.text(),'text/html'),frame=document.createElement('iframe');frame.style.cssText='display:block;width:900px;height:600px;border:0';
    const checks={},samples=[];let rows,dialog;
    try{
        const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Scale fixture load timeout')),5000);frame.onload=()=>{clearTimeout(timer);resolve();};});frame.srcdoc='<!doctype html><html><head></head><body></body></html>';document.body.append(frame);await loaded;
        const d=frame.contentDocument,w=frame.contentWindow,style=d.createElement('style');style.textContent=await editorStyles();d.head.append(style);d.body.style.display='block';
        const host=d.createElement('div');host.className='panel-body';host.style.cssText='width:420px;height:300px;overflow:auto';d.body.append(host);rows=new VirtualRows(host);
        const render=(value,index)=>{const node=d.createElement('div');node.dataset.row=String(index);node.textContent=String(value);return node;};
        const nextFrame=()=>new Promise(resolve=>w.requestAnimationFrame(()=>w.requestAnimationFrame(resolve)));
        for(const {name,count,rowRem,cellRem,gap} of [{name:'scenes',count:500,rowRem:2.2,cellRem:0,gap:4},{name:'hierarchy',count:10_000_000,rowRem:2,cellRem:0,gap:0},{name:'assetsGrid',count:10_000_000,rowRem:7,cellRem:7,gap:6},{name:'assetsList',count:10_000_000,rowRem:2.2,cellRem:0,gap:2}]){
            const items=new Proxy({length:count},{get:(target,key)=>key==='length'?target.length:Number(key)});host.scrollTop=0;
            rows.set(items,{rowRem,cellRem,gap,render});await nextFrame();let maxNodes=rows.window.children.length;
            const has=index=>!!rows.window.querySelector(`[data-row="${index}"]`);
            const first=has(0),middle=Math.floor(count/2);rows.update(middle);await nextFrame();const middleFound=has(middle);maxNodes=Math.max(maxNodes,rows.window.children.length);
            host.scrollTop=host.scrollHeight;await nextFrame();const last=has(count-1);maxNodes=Math.max(maxNodes,rows.window.children.length);
            const end=rows.window.querySelector(`[data-row="${count-1}"]`),rect=end?.getBoundingClientRect(),bounds=host.getBoundingClientRect();
            const lastVisible=!!rect&&rect.bottom>bounds.top&&rect.top<bounds.bottom;
            const track=rows.body.offsetHeight,passed=first&&middleFound&&last&&lastVisible&&maxNodes<400&&track<=MAX_SCROLL_HEIGHT;
            samples.push({name,count,maxNodes,track,first,middleFound,last,lastVisible,passed});
        }
        checks.clusters=samples.every(row=>row.passed);
        dialog=d.importNode(markup.querySelector('#preferencesDialog'),true);d.body.append(dialog);
        let prefs={...defaults},commits=0;
        renderPreferences(dialog,{read:()=>prefs,change:(key,value)=>{prefs=normalizePreferences({...prefs,[key]:value});commits++;},reset:()=>{prefs={...defaults};return true;}});
        dialog.showModal();const size=()=>{const rect=dialog.getBoundingClientRect();return Math.abs(rect.width-w.innerWidth)<=1&&Math.abs(rect.height-w.innerHeight)<=1;};checks.preferencesDesktop=size();
        const nav=dialog.querySelector('#preferencesCategories'),content=dialog.querySelector('#preferencesContent'),fields=dialog.querySelector('#preferencesFields'),buttons=[...nav.querySelectorAll('button')];
        const keys=[];let selected=true,oneRow=true;
        for(const button of buttons){button.click();selected&&=buttons.filter(b=>b.getAttribute('aria-pressed')==='true').length===1&&button.getAttribute('aria-pressed')==='true';for(const row of fields.children){keys.push(row.dataset.preference);oneRow&&=row.localName==='label'&&row.querySelectorAll('input,select').length===1;}}
        checks.preferencesCategories=buttons.length===3&&selected&&oneRow&&keys.length===Object.keys(defaults).length&&new Set(keys).size===keys.length&&keys.every(key=>Object.hasOwn(defaults,key));
        const choose=key=>nav.querySelector(`[data-category="${key}"]`).click();
        choose('interface');const theme=fields.querySelector('[data-preference="theme"] select');theme.value='matrix';theme.dispatchEvent(new w.Event('change'));await nextFrame();choose('camera');choose('interface');checks.preferencesCommit=commits===1&&prefs.theme==='matrix'&&fields.querySelector('[data-preference="theme"] select').value==='matrix';
        dialog.querySelector('#resetPreferences').click();await nextFrame();checks.preferencesReset=prefs.theme===defaults.theme&&fields.querySelector('[data-preference="theme"] select').value===defaults.theme&&nav.querySelector('[data-category="interface"]').getAttribute('aria-pressed')==='true';
        checks.projectQualityOnly=!nav.querySelector('[data-category="graphics"]')&&JSON.stringify(normalizePreferences({gameQuality:'manual',viewportScale:.25,viewportFPS:30,viewportAdaptive:false}))===JSON.stringify(defaults)&&!Object.hasOwn(defaults,'viewportScale');
        frame.style.width='380px';frame.style.height='440px';await nextFrame();checks.preferencesNarrow=size()&&nav.getBoundingClientRect().right<=content.getBoundingClientRect().left+1&&content.scrollWidth<=content.clientWidth+1;
        choose('tools');frame.style.height='160px';await nextFrame();const footer=dialog.querySelector('form').getBoundingClientRect();
        const overflow=el=>el.scrollHeight>el.clientHeight&&w.getComputedStyle(el).overflowY==='auto';
        const both=overflow(nav)&&overflow(content);content.scrollTop=content.scrollHeight;const rightMoved=content.scrollTop>0&&nav.scrollTop===0;const rightTop=content.scrollTop;nav.scrollTop=nav.scrollHeight;
        checks.preferencesIndependentScroll=both&&rightMoved&&nav.scrollTop>0&&content.scrollTop===rightTop&&dialog.scrollTop===0&&footer.bottom<=w.innerHeight+1;
        choose('camera');checks.preferencesCategoryScrollReset=content.scrollTop===0&&nav.scrollTop>0;
        dialog.querySelector('#closePreferences').click();await nextFrame();checks.preferencesClose=!dialog.open;
        checks.assetToggle=markup.querySelectorAll('#assetViewToggle').length===1&&markup.querySelectorAll('[data-asset-view]').length===0;
        checks.projectPosition=markup.querySelector('#menubar').nextElementSibling?.id==='projectName';
        checks.statsCompact=!!markup.querySelector('#statsHeader #statFPS')&&!!markup.querySelector('#statsHeader #closeStats')&&!markup.querySelector('#viewStats dl #statFPS');
        checks.statsOnlyMetrics=!markup.querySelector('#viewStats #statResolution,#viewStats #statAA')&&[...markup.querySelectorAll('#viewStats dl dd')].map(el=>el.id).join(',')==='statFrame,statCPU,statGPU,statTriangles,statMeshDraws,statRejected,statLODInstances,statLODSaved,statImpostors,statImpostorSaved,statDraws,statVRAM,statHeap';
        return {scope:'Real browser DOM and scroll geometry; synthetic providers, not resident ECS or filesystem catalogue',checks,samples,passed:Object.values(checks).every(Boolean)};
    }finally{rows?.dispose();dialog?.close();frame.remove();}
}
