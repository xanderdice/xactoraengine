import {editorStyles} from './editor-styles.js';
import {configureViewportLayout,geometryStatDisplay} from '../editor/visual-tools.js';
import {openProjectGame} from '../src/assets/project-game.js';
import {nodeDocument,insertNode} from '../editor/authoring.js';
import {proceduralSource} from './procedural-source.js';

// Exercise the actual editor stylesheet in a separate layout; never resize
// the operator's scene or change its settings.
async function layout(){
    const fixture=document.createElement('div'),shadow=fixture.attachShadow({mode:'open'});
    try{
        const style=document.createElement('style');style.textContent=await editorStyles();
        const host=document.createElement('div'),canvas=document.createElement('canvas');
        host.className='canvas-container';host.style.cssText='width:640px;height:360px';canvas.width=320;canvas.height=180;
        host.append(canvas);shadow.append(style,host);document.body.append(fixture);
        const sample=()=>[canvas.clientWidth,canvas.clientHeight],fit=(w,h)=>Math.abs(w/h-16/9)<.01;
        configureViewportLayout(canvas,[320,180]);const wide=sample();host.style.width='300px';host.style.height='600px';const tall=sample();
        configureViewportLayout(canvas,[180,320]);const portrait=sample();configureViewportLayout(canvas,null);const auto=sample();
        const expanded=await expandedLayout(style.textContent);
        return {wide,tall,portrait,auto,expanded,passed:expanded.passed&&fit(...wide)&&fit(...tall)&&Math.abs(portrait[0]/portrait[1]-9/16)<.01&&auto[0]===300&&auto[1]===600};
    }finally{fixture.remove();}
}

// A separate browsing context tests the actual root selector at desktop and
// narrow sizes, including restoration and switching away from the viewport.
async function expandedLayout(css){
    const frame=document.createElement('iframe');frame.style.cssText='display:block;width:900px;height:500px;border:0';
    try{
        const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Layout fixture load timeout')),5000);frame.onload=()=>{clearTimeout(timer);resolve();};});
        frame.srcdoc='<!doctype html><html><head></head><body><main><section id="viewport"><aside id="panelactant"></aside><div id="centerWorkspace"><section id="panelvieport"><button id="expandView">Expand</button></section><section id="assetPanel"></section></div><aside id="panelatributes"></aside></section></main><header><nav id="menubar"><details class="menu"><summary>Menu</summary><div class="dropdown"><button>Open project</button></div></details></nav></header><footer>Status</footer></body></html>';
        document.body.append(frame);await loaded;
        const d=frame.contentDocument,w=frame.contentWindow,style=d.createElement('style');style.textContent=css;d.head.append(style);
        const viewport=d.getElementById('viewport'),visible=selector=>w.getComputedStyle(d.querySelector(selector)).display!=='none';
        const normal=visible('header')&&visible('footer');const menu=d.querySelector('details'),dropdown=d.querySelector('.dropdown');menu.open=true;const r=dropdown.getBoundingClientRect(),menuAbove=dropdown.contains(d.elementFromPoint(r.left+10,r.top+10))&&w.getComputedStyle(dropdown).zIndex==='auto'&&w.getComputedStyle(d.querySelector('header')).zIndex==='auto';menu.open=false;viewport.classList.add('expanded');
        const expanded=!visible('header')&&!visible('footer')&&visible('#expandView')&&!visible('#panelactant')&&!visible('#assetPanel');
        viewport.hidden=true;const workspace=visible('header')&&visible('footer');viewport.hidden=false;
        frame.style.width='480px';await new Promise(resolve=>requestAnimationFrame(resolve));const narrow=!visible('header')&&!visible('footer')&&visible('#expandView');
        viewport.classList.remove('expanded');const restored=visible('header')&&visible('footer');
        return {normal,expanded,workspace,narrow,restored,menuAbove,passed:normal&&expanded&&workspace&&narrow&&restored&&menuAbove};
    }finally{frame.remove();}
}

export async function auditViewport(){
    const row={scope:'Actual editor canvas layout, plus native GPU scene mesh counts before/after Hi-Z; sampled primary-pass geometry, not total GPU primitives'};
    try{row.layout=await layout();}catch(error){row.layout={passed:false,error:String(error.message??error)};}
    const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);let game;
    try{
        const source=proceduralSource(),doc=await source.readScene(),root=doc.entities[doc.root];
        delete doc.entities.cube;root.children=root.children.filter(id=>id!=='cube');doc.entities.camera.position=[0,0,-4];doc.entities.camera.components.camera.far=35;doc.settings.shadows.enabled=false;
        const box=(name,position,scale,occluder=false)=>insertNode(doc,nodeDocument(name,doc.root,{render:{enabled:true,mesh:'box',material:'matte',castShadows:false,lod:false,impostor:false,occluder,occlusionCull:true}},{position,scale}));
        box('Wall',[0,0,6],[12,12,1],true);for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)box('Hidden cube',[x*.65,y*.65,16],[.25,.25,.25]);
        game=await openProjectGame(canvas,null,{source:{...source,manifest:{...source.manifest,settings:{fps:60,resolution:[320,180],adaptiveQuality:false}},readScene:async()=>doc},systems:{scripts:false,physics:false,audio:false}});
        const r=game.engine.renderer;r.culling=true;r.geometryMetricsInterval=600;
        const sample=async enabled=>{r.occlusion.enabled=enabled;r.geometrySampleTime=-Infinity;const before=r.renderSerial;await game.step();await r.geometryPending;const g=r.geometryMetrics;if(!g||g.frame<=before||r.geometryMetricsError)throw Error(r.geometryMetricsError??'Fresh GPU sample missing');return {geometry:g,display:geometryStatDisplay(r,performance.now(),before+1)};};
        row.frustum=await sample(false);row.hiz=await sample(true);const a=row.frustum.geometry,b=row.hiz.geometry;
        row.geometryPassed=a.submittedTriangles===312&&a.submittedVertices===624&&a.visibleInstances===26&&b.submittedTriangles===12&&b.submittedVertices===24&&b.occlusionRejected===25&&b.visibleInstances===1&&b.occlusion===true&&row.frustum.display.triangles==='312'&&row.hiz.display.triangles==='12'&&!Object.hasOwn(row.hiz.display,'vertices');
    }catch(error){row.error=String(error.message??error);row.geometryPassed=false;}
    finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.cleanup=String(error.message??error);row.released=false;}canvas.remove();}
    row.passed=row.layout.passed&&row.geometryPassed&&row.released;return row;
}
