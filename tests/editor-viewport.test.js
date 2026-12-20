import test from 'node:test';
import assert from 'node:assert/strict';
import {configureViewportLayout,applyViewportQuality,geometryStatDisplay,graphicsDiagnostics} from '../editor/public/visual-tools.js';
import {summarizeGeometry} from '../src/renderer/visibility-metrics.js';

test('fixed viewport fits the same aspect as the renderer, including portrait and return to auto',()=>{
    const values=new Map(),host={dataset:{},style:{setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)}};
    const canvas={parentElement:host};
    configureViewportLayout(canvas,[1280,720]);assert.equal(host.dataset.aspect,'');assert.equal(values.get('--aspect'),16/9);
    configureViewportLayout(canvas,[720,1280]);assert.equal(values.get('--aspect'),9/16);
    configureViewportLayout(canvas,null);assert.equal(Object.hasOwn(host.dataset,'aspect'),false);assert.equal(values.has('--aspect'),false);
});

test('viewport displays submitted geometry, not registered totals, with Hi-Z and LOD reductions',()=>{
    const mesh={count:26,indexCount:36,vertexCount:24},sample=(visible,occlusion)=>({frame:7,timestamp:1000,occlusion,culling:true,...summarizeGeometry([mesh],[visible,26],true)});
    let renderer={geometryMetrics:sample(26,false)};
    assert.equal(geometryStatDisplay(renderer,1200,7).triangles,'312');assert.equal(Object.hasOwn(geometryStatDisplay(renderer,1200,7),'vertices'),false);
    renderer.geometryMetrics=sample(1,true);const hidden=geometryStatDisplay(renderer,1200,7);assert.equal(hidden.triangles,'12');assert.equal(hidden.draws,'1');assert.equal(hidden.rejected,'25');assert.match(hidden.title,/25 instancias descartadas/);
    renderer.geometryMetrics={frame:8,timestamp:1000,occlusion:false,culling:true,...summarizeGeometry([{count:4,indexCount:3000,vertexCount:800,levels:[{indexCount:3000,vertexCount:800},{indexCount:300,vertexCount:90}]}],[4,4],true,[[1,3]])};
    const lod=geometryStatDisplay(renderer,1200,7,'en');assert.equal(lod.draws,'2');assert.equal(lod.triangles,'1,300');assert.match(lod.title,/Excludes extra passes and helpers/);
});

test('viewport never replaces a missing, old or failed GPU measurement with a guessed zero',()=>{
    const renderer={geometryMetrics:null};assert.equal(geometryStatDisplay(renderer,200).triangles,'—');
    renderer.geometryMetrics={frame:1,timestamp:100,submittedTriangles:0,submittedVertices:0,culling:true,occlusion:true};assert.equal(geometryStatDisplay(renderer,200,1).triangles,'0');
    assert.equal(geometryStatDisplay(renderer,200,2).triangles,'—');assert.equal(geometryStatDisplay(renderer,3000,1).triangles,'—');
    renderer.geometryMetricsError='Readback failed';assert.equal(geometryStatDisplay(renderer,200,1).title,'Readback failed');assert.equal(geometryStatDisplay(renderer,200,1).triangles,'—');
});

 test('triangle display is independent of the optional vertex counter',()=>{
    const renderer={geometryMetrics:{frame:1,timestamp:100,submittedTriangles:12}};
    assert.equal(geometryStatDisplay(renderer,200,1).triangles,'12');
    renderer.geometryMetrics.submittedTriangles=NaN;assert.equal(geometryStatDisplay(renderer,200,1).triangles,'—');
});

test('editor menu follows the isolated workspace in DOM without numerical stacking overrides',async()=>{
    const {readFile}=await import('node:fs/promises'),html=await readFile(new URL('../editor/public/index.html',import.meta.url),'utf8'),css=await readFile(new URL('../editor/public/style.css',import.meta.url),'utf8'),main=await readFile(new URL('../editor/public/main.js',import.meta.url),'utf8');
    assert.ok(html.indexOf('</main>')<html.indexOf('<header>'));
    assert.match(css,/main\s*\{[^}]*isolation:isolate/);
    for(const selector of ['header','\\.dropdown'])assert.doesNotMatch(css.match(new RegExp('(?:^|\\n)'+selector+'\\s*\\{([^}]+)\\}'))[1],/z-index/);
    assert.doesNotMatch(main,/statVertices/);
});

 test('graphics diagnostics distinguish unavailable samples, inactive effects and limited history',()=>{
    const absent=graphicsDiagnostics();assert.equal(absent.temporalActive,null);assert.equal(absent.temporalHistorySize,null);assert.equal(absent.opaqueBundleUsed,null);
    const stats={temporalSupported:true,temporalActive:true,temporalHistoryUsed:true,temporalUpscaling:false,temporalResolutionLimited:true,temporalWidth:640,temporalHeight:360,temporalBytes:3686544,opaqueBundleUsed:false,visibilityDispatches:0,giBudgetDenied:false,volumeSteps:8};
    const original=structuredClone(stats),report=graphicsDiagnostics(stats,{source:'gpu',effectiveScale:.5,postCaps:{gi:{samples:4}}});
    assert.deepEqual(report.temporalHistorySize,[640,360]);assert.equal(report.temporalResolutionLimited,true);assert.equal(report.temporalUpscaling,false);assert.equal(report.opaqueBundleUsed,false);assert.equal(report.visibilityDispatches,0);assert.equal(report.giBudgetDenied,false);assert.equal(report.temporalBytes,3686544);assert.equal(report.effectiveScale,.5);assert.deepEqual(report.postCaps,{gi:{samples:4}});assert.deepEqual(stats,original);
    assert.equal(graphicsDiagnostics({temporalActive:false,temporalWidth:0,temporalHeight:0}).temporalHistorySize,null);
});

test('viewport applies the entire project presentation contract without local overrides',async()=>{
    const {applyPresentationQuality}=await import('../src/assets/project-settings.js');
    const settings={quality:'balanced',fps:30,resolution:[720,1280],resolutionScale:.5,minResolutionScale:.25,adaptiveQuality:true,adaptResolution:false,adaptShadows:false,adaptLOD:false,adaptPost:false};
    const calls=[],engine={setQuality:v=>calls.push(['quality',v]),setFPS:v=>calls.push(['fps',v]),renderer:{setCanvasResolution:(...v)=>calls.push(['resolution',v]),setResolutionScale:v=>calls.push(['scale',v])},quality:{configure:v=>calls.push(['adaptive',v])}};
    const values=new Map(),host={dataset:{},style:{setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)}};
    applyPresentationQuality(engine,settings);const expected=calls.splice(0);
    applyViewportQuality(engine,{parentElement:host},settings);assert.deepEqual(calls,expected);assert.equal(values.get('--aspect'),9/16);
    calls.length=0;applyViewportQuality(engine,{parentElement:host},{...settings,resolution:null,fps:0,quality:'manual',adaptiveQuality:false});assert.deepEqual(calls[0],['quality','manual']);assert.deepEqual(calls[1],['fps',0]);assert.deepEqual(calls[2],['resolution',[null,null]]);assert.equal(Object.hasOwn(host.dataset,'aspect'),false);assert.equal(values.has('--aspect'),false);
});

test('empty batches and empty LOD levels add no mesh draws after culling',()=>{
    const mesh={count:25,indexCount:36,vertexCount:24},wall={...mesh,count:1};
    const sample=n=>summarizeGeometry([wall,mesh],[1,1,n,25],true);
    assert.equal(sample(25).nonEmptyMeshDraws,2);
    assert.equal(sample(0).nonEmptyMeshDraws,1);
    assert.equal(sample(0).submittedTriangles,12);
    assert.equal(sample(1).nonEmptyMeshDraws,2);
    const lod={...mesh,levels:[mesh,{indexCount:6,vertexCount:4}]};
    assert.equal(summarizeGeometry([lod],[0,25],true,[[0,0]]).nonEmptyMeshDraws,0);
    assert.equal(summarizeGeometry([lod],[3,25],true,[[0,3]]).nonEmptyMeshDraws,1);
});
