import {__xactoraModule} from '../build/xactora-engine.min.js';
import {renderSceneSettings,renderProjectRuntimeSettings} from '../editor/public/scenes.js';
const {gameSettings}=__xactoraModule('src/assets/project-settings.js');
const {sceneSettings}=__xactoraModule('src/core/scene-settings.js');
import {openGameInterface} from '../editor/public/game-interface.js';
import {hierarchyItems,setHierarchyLabel,projectFields,properties,actionButton,rangeSelection,primitiveRecipe,subassetProperties} from '../editor/public/panel-tools.js';
import {newDocument,nodeDocument,insertNode} from '../editor/public/authoring.js';
import {setLanguage} from '../editor/public/i18n.js';
export async function auditPanels(){
    const host=document.createElement('section');document.body.append(host);const checks={};
    try{
        const doc=newDocument(),parent=insertNode(doc,nodeDocument('Parent',doc.root)),child=insertNode(doc,nodeDocument('Cámara',parent,{camera:{enabled:true}}));doc.entities[child].tags=['Stage'];
        const collapsed=new Set([parent]);checks.collapse=!hierarchyItems(doc,'',['name'],collapsed).some(x=>x.id===child);checks.search=hierarchyItems(doc,'camara stage',['name','tags'],collapsed).some(x=>x.id===child)&&collapsed.has(parent);
        const fx=document.createElement('button');fx.className='tree-label';host.append(fx);
        const label=components=>{setHierarchyLabel(fx,{name:'Actor',components});return fx.dataset.icon;};
        checks.hierarchyFX=label({render:{}})==='box'&&label({particleSystem:{enabled:false}})==='fx'&&label({volumeEffect:{}})==='fx'&&label({render:{},particleSystem:{},volumeEffect:{}})==='fx'&&fx.textContent==='Actor'&&fx.childElementCount===0&&fx.title==='particleSystem / volumeEffect'&&label({render:{}})==='box'&&fx.title==='';fx.remove();
        checks.range=rangeSelection([parent,child],child,parent).join(',')===[parent,child].join(',');checks.creation=primitiveRecipe('camera').components.camera.enabled===true&&primitiveRecipe('spot').components.light.type==='spot';checks.subasset=subassetProperties({version:1,source:'asset-a',index:1,name:'Walk',channels:4}).Canales===4;const updates=[];projectFields(host,{name:'Fixture',file:'Fixture.xac',version:2,coordinates:'LH-Y-up-Z-forward',assetCount:2,description:'Old',startScene:'A.json'},[{name:'A.json'},{name:'B.json'}],patch=>updates.push(patch));
        const desc=host.querySelector('textarea'),select=host.querySelector('select');desc.value='New';desc.dispatchEvent(new Event('change'));select.value='B.json';select.dispatchEvent(new Event('change'));
        checks.description=updates[0]?.description==='New';checks.startScene=updates[1]?.startScene==='B.json';
        const body=properties(host,'Metadata',{Name:'<script>text</script>',Size:'10 B'});checks.safeText=body.querySelector('dd').textContent==='<script>text</script>'&&!body.querySelector('script');let called=false;const button=actionButton(host,'Action',()=>{called=true;});button.click();checks.button=called&&button.type==='button';
        const hud=openGameInterface({info:{},images:[],save:async()=>{},reportError:e=>{throw e;}});try{const add=[...hud.querySelectorAll('button')].find(b=>b.textContent==='Añadir widget');add.click();checks.hudWidget=!!hud.querySelector('.xe-hud-widget')&&hud.querySelector('.xe-hud-widget').textContent==='Texto';checks.hudTouch=!!hud.querySelector('.hud-authoring-preview');checks.hudAxes=['X','Y'].every(axis=>hud.querySelector(`label > span[data-axis="${axis}"]`)?.textContent===axis);}finally{hud.close();}
        const settingsHost=document.createElement('div');host.append(settingsHost);
        const staticId='asset-00000000-0000-4000-8000-000000000001',videoId='asset-00000000-0000-4000-8000-000000000002';
        const inputs=()=>{const section=[...settingsHost.querySelectorAll('details.component')].find(e=>e.querySelector(':scope > summary')?.textContent.toLowerCase()==='background'||e.querySelector(':scope > summary')?.textContent.toLowerCase()==='fondo');if(!section)throw Error('Background section missing');return [...section.querySelectorAll('select')].slice(0,2);};
        let settings=sceneSettings({environment:{background:{type:'hdr',asset:staticId}}}),commits=0;
        const draw=async()=>{renderSceneSettings(settingsHost,{name:'Fixture.json',bytes:1024,modified:'2026-12-14',count:4},settings,(path,value)=>{const next=structuredClone(settings);let node=next;for(const key of path.slice(0,-1))node=node[key];node[path.at(-1)]=value;settings=sceneSettings(next);commits++;},()=>[{id:staticId,path:'sky.hdr'},{id:videoId,path:'sky.webm'}]);await new Promise(resolve=>setTimeout(resolve,0));};
        await draw();checks.sceneVectorLabels=[...settingsHost.querySelectorAll('.vector')].every(vector=>{const axes=[...vector.querySelectorAll('.axis-control')];return axes.length>0&&axes.every(e=>e.firstElementChild.textContent===e.firstElementChild.dataset.axis&&e.querySelector('input').getAttribute('aria-label').endsWith(' '+e.firstElementChild.dataset.axis));})&&!!settingsHost.querySelector('.vector .axis-control');let [mode,asset]=inputs();mode.value='procedural';mode.onchange();checks.backgroundProcedural=settings.environment.background.type==='procedural'&&!settings.environment.background.asset&&commits===1;
        await draw();[mode,asset]=inputs();mode.value='video';mode.onchange();checks.backgroundDraft=commits===1&&[...asset.options].some(x=>x.value===videoId)&&![...asset.options].some(x=>x.value===staticId);asset.value=videoId;asset.onchange();checks.backgroundVideo=settings.environment.background.type==='video'&&settings.environment.background.asset===videoId&&commits===2;
        await draw();[mode,asset]=inputs();mode.value='hdr';mode.onchange();checks.backgroundHDRFilter=commits===2&&[...asset.options].some(x=>x.value===staticId)&&![...asset.options].some(x=>x.value===videoId);asset.value=staticId;asset.onchange();checks.backgroundHDR=settings.environment.background.type==='hdr'&&settings.environment.background.asset===staticId&&commits===3;
        await draw();
        const projectHost=document.createElement('div');host.append(projectHost);let quality=gameSettings();const drawProject=()=>{projectHost.replaceChildren();renderProjectRuntimeSettings(projectHost,quality,(key,value)=>{quality=gameSettings({...quality,[key]:value});});};drawProject();const scaleControl=()=>projectHost.querySelector('[data-project-setting=resolutionScale]'),aaControl=()=>[...settingsHost.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='temporal'));
        const scale=scaleControl(),aaMode=aaControl(),aa=aaMode.closest('details.component');
        scale.value=String(Math.SQRT1_2);scale.onchange();aa.querySelector('input[type=checkbox]').checked=true;aa.querySelector('input[type=checkbox]').onchange();aaMode.value='temporal';aaMode.onchange();
        checks.projectScale=quality.resolutionScale===Math.SQRT1_2&&scale.closest('details.component').querySelector('summary').textContent==='quality'&&!settingsHost.querySelector('[data-project-setting=resolutionScale]')&&!Object.hasOwn(settings.rendering,'resolutionScale');const sections=[...settingsHost.children];checks.sceneDataFirst=sections[0]?.querySelector(':scope > summary')?.textContent==='Archivo de escena'&&sections[0].querySelector('dd')?.textContent==='Fixture.json';checks.renderingAfterData=sections[1]?.querySelector(':scope > summary')?.textContent==='rendering';checks.noLooseSceneName=!settingsHost.querySelector(':scope > h3');checks.sceneAA=settings.rendering.aa.enabled&&settings.rendering.aa.mode==='temporal';
        await draw();drawProject();checks.sceneGraphicsPersisted=Number(scaleControl().value)===Math.SQRT1_2&&aaControl().value==='temporal';
        const atmosphere=()=>[...settingsHost.querySelectorAll('details.component')].find(e=>e.querySelector(':scope > summary')?.textContent==='atmosphere');
        const atmosphereControl=atmosphere().querySelector('input[type=checkbox]');atmosphereControl.checked=true;atmosphereControl.onchange();await draw();
        const atmosphereField=key=>[...atmosphere().querySelectorAll('label')].find(e=>e.querySelector('span')?.textContent===key)?.querySelector('input,select');
        checks.atmosphereLinkedDefault=atmosphereField('sunSource').value==='directional'&&!atmosphereField('sunElevation');
        atmosphereField('visualPreset').value='cinematic';atmosphereField('visualPreset').onchange();await draw();
        atmosphereField('qualityPreset').value='performance';atmosphereField('qualityPreset').onchange();await draw();
        checks.atmospherePresetsIndependent=settings.environment.atmosphere.visualPreset==='cinematic'&&settings.environment.atmosphere.qualityPreset==='performance'&&!atmosphereField('hazeDensity');
        const volumeSection=()=>[...settingsHost.querySelectorAll('details.component')].find(e=>e.querySelector(':scope > summary')?.textContent==='volumetricLighting');
        checks.atmosphereManagedMedium=volumeSection().textContent.includes('La atmósfera controla el medio')&&![...volumeSection().querySelectorAll('label span')].some(e=>e.textContent==='density'||e.textContent==='anisotropy');
        atmosphereField('hazeEnabled').checked=false;atmosphereField('hazeEnabled').onchange();await draw();
        checks.atmosphereIndependentMedium=[...volumeSection().querySelectorAll('label span')].some(e=>e.textContent==='density');
        atmosphereField('sunSource').value='manual';atmosphereField('sunSource').onchange();await draw();
        const elevation=atmosphereField('sunElevation');
        elevation.value='45';elevation.onchange();await draw();checks.atmospherePersisted=settings.environment.atmosphere.enabled&&settings.environment.atmosphere.sunElevation===45;
        checks.atmosphereSeparate=atmosphere().textContent.includes('manual conserva un sol independiente')&&atmosphere().textContent.includes('Sin consumidor procedural');
        const savedBackground=settings.environment.background;settings.environment.background={...savedBackground,type:'procedural',asset:''};await draw();checks.atmosphereProcedural=atmosphere().textContent.includes('La atmósfera puede afectar');settings.environment.background=savedBackground;await draw();
        // Translate only the detached fixture, preserving the lab's actual document language.
        setLanguage('en',null);
        try{await draw();drawProject();checks.graphicsHelpEnglish=settingsHost.textContent.includes('Atmosphere: procedural sky, IBL and haze')&&settingsHost.textContent.includes('output-grid reconstruction')&&projectHost.textContent.includes('Internal project scale');}
        finally{setLanguage('es',null);}
        return {scope:'Real DOM: project controls, hierarchy, HUD, atomic background and compatible asset selection; no operator projects modified',checks,passed:Object.values(checks).every(Boolean)};
    }finally{host.remove();}
}
