import {__xactoraModule} from '../build/xactora-engine.min.js';
import {editorStyles} from './editor-styles.js';
import {configureViewportLayout,geometryStatDisplay} from '../editor/public/visual-tools.js';
const {openProjectGame}=__xactoraModule('src/assets/project-game.js');
import {nodeDocument,insertNode} from '../editor/public/authoring.js';
import {proceduralSource} from './procedural-source.js';
const {releaseStaticMesh}=__xactoraModule('src/gpu/resources.js');
const {transitionDepth,LOD_COLORS}=__xactoraModule('src/renderer/lod-policy.js');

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

// Actual WebGPU LOD selection and geometry counters, isolated from the authored scene.
// A separate camera looks at an off-scene fixture, so occlusion cannot explain savings.
async function auditDistanceLOD(engine){
    const r=engine.renderer;
    const previous={profile:r.lod.profile,mode:r.lod.mode,enabled:r.lod.enabled,
        errorPixels:r.lod.manualErrorPixels,thresholds:r.lod.manualThresholds,
        impostor:r.lod.manualImpostor,occlusion:r.occlusion.enabled,impostors:r.impostors.enabled,debug:r.lod.debug};
    let actor,camera,mesh,levels=[],sharedActors=[];
    try{
        const cells=24,vertices=new Float32Array((cells+1)**2*8),indices=[];
        for(let y=0;y<=cells;y++)for(let x=0;x<=cells;x++){
            const i=y*(cells+1)+x;
            vertices.set([x/cells*2-1,y/cells*2-1,0,0,0,1,x/cells,y/cells],i*8);
            if(x<cells&&y<cells){const b=i+cells+1;indices.push(i,i+1,b,i+1,b+1,b);}
        }
        const geometry={vertices,indices:Uint16Array.from(indices),radius:Math.SQRT2};
        mesh=r.createMesh(geometry);
        const cooked=await r.lodJobs.generate(geometry,{ratios:[.4,.15],minTriangles:64});
        if(cooked.length<2)throw Error('LOD worker did not cook two geometry levels');
        cooked[0].lodErrorRatio=.03;cooked[1].lodErrorRatio=.08;
        levels=r.installLOD(mesh,cooked);
        if(levels.length<2)throw Error('LOD GPU budget did not admit two levels');
        actor=engine.createActant('GPU LOD distance fixture');
        actor.transform.setPosition(0,10000,0);
        const material=r.createMaterial({});
        actor.addComponent('render',{mesh,material,castShadows:false,impostor:true});
        camera=engine.createActant('GPU LOD distance camera');
        camera.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:1000});
        r.occlusion.enabled=false;r.impostors.enabled=false;r.lod.enabled=true;
        // Sample the actual GPU at each available band's midpoint. Fixed pixel
        // probes from earlier profiles cannot assert which LOD should be selected.
        const thresholdsFor=()=>r.lod.effectiveThresholds(mesh.lod);
        const sample=async(profile,pixels,target=[0,10000,0])=>{
            r.lod.configure({profile,mode:'auto'});
            const thresholds=thresholdsFor();
            camera.transform.setPosition(0,10000,transitionDepth(mesh.radius,r.height,60,pixels));
            camera.updateComponent('camera',{target});
            const g=await r.captureGeometryNow(camera);
            return {profile,pixels,thresholds,triangles:g.submittedTriangles,saved:g.lodTrianglesSaved,
                lodInstances:g.lodInstances,impostors:g.impostorInstances};
        };
        r.lod.configure({profile:'performance',mode:'auto'});
        const effective=r.lod.effectiveThresholds(mesh.lod);
        const pixels=[effective[0]*1.2,(effective[0]+effective[1])/2,effective[1]*.5];
        const progression=[];
        for(const size of pixels)progression.push(await sample('performance',size));
        const rotation=await sample('performance',pixels[1],[.25,10000,0]);
        const quality=await sample('quality',pixels[1]);
        const sameLevel=(entry,index)=>entry.lodInstances[index]===1&&entry.lodInstances.reduce((a,b)=>a+b,0)===1;
        // Validate automatic discovery and GPU atlas capture for a single complex mesh.
        r.impostors.enabled=true;
        r.impostors.revision=-1;
        r.impostors.discover();
        const autoQueued=r.impostors.pending.has(r.impostors.key(mesh,material));
        r.impostors.tick();
        const atlas=r.impostors.stats();
        const impostor=await sample('performance',8);
        const impostorSaved=(await r.captureGeometryNow(camera)).impostorTrianglesSaved;
        // Probe both sides of the actual GPU impostor boundary for each quality
        // profile, then approach the object again to verify mesh restoration.
        const transitions=[];
        for(const profile of ['quality','balanced','performance']){
            r.lod.configure({profile,mode:'auto'});
            const boundary=r.lod.effectiveThresholds(r.impostors.spec({mesh,material,items:[actor],impostorEligible:1})).at(-1);
            const near=await sample(profile,boundary*1.05);
            const far=await sample(profile,boundary*.95);
            const restored=await sample(profile,boundary*1.05);
            transitions.push({profile,boundary,near,far,restored,
                passed:near.impostors===0&&near.lodInstances.reduce((a,b)=>a+b,0)===1&&
                    far.impostors===1&&far.triangles===2&&
                    restored.impostors===0&&restored.triangles===near.triangles});
        }
        // Three independent Actants share exactly the same GPU mesh and material.
        // Verify the GPU selects their LODs independently, then swap their depths.
        actor.transform.setPosition(10000,10000,0);
        r.lod.configure({profile:'performance',mode:'auto'});
        const sizes=[1080,675,40];
        for(let index=0;index<3;index++){
            const instance=engine.createActant(`Shared LOD instance ${index}`);
            instance.addComponent('render',{mesh,material,castShadows:false,impostor:true});
            sharedActors.push(instance);
        }
        const captureShared=async order=>{
            for(let index=0;index<sharedActors.length;index++){
                const depth=transitionDepth(mesh.radius,r.height,60,sizes[order[index]]);
                sharedActors[index].transform.setPosition(0,10000,-depth);
            }
            camera.transform.setPosition(0,10000,0);
            camera.updateComponent('camera',{target:[0,10000,-1]});
            const geometry=await r.captureGeometryNow(camera);
            return {order,triangles:geometry.submittedTriangles,lodInstances:geometry.lodInstances,
                impostors:geometry.impostorInstances,saved:geometry.lodTrianglesSaved,
                impostorSaved:geometry.impostorTrianglesSaved};
        };
        const sharedFirst=await captureShared([0,1,2]);
        const sharedSwapped=await captureShared([2,0,1]);
        const sharedExpected=1152+450+2;
        const sharedPassed=[sharedFirst,sharedSwapped].every(result=>
            result.triangles===sharedExpected&&result.lodInstances[0]===1&&
            result.lodInstances[1]===1&&result.impostors===1);
        // Read actual GPU fragment colors, not only indirect draw counters.
        // Isolate each instance for a center-pixel probe: overlapping objects
        // at different depths would otherwise obscure the farther fragments.
        const debugColors=[];
        r.lod.debug=true;
        const expectedColors=[LOD_COLORS[0],LOD_COLORS[1],LOD_COLORS[4]];
        for(const order of [[0,1,2],[2,0,1]]){
            const samples=[];
            for(let index=0;index<sharedActors.length;index++){
                for(let other=0;other<sharedActors.length;other++){
                    const depth=transitionDepth(mesh.radius,r.height,60,sizes[order[other]]);
                    sharedActors[other].transform.setPosition(other===index?0:10000,10000,-depth);
                }
                r.render(camera);
                const x=Math.floor(r.width/2),y=Math.floor(r.height/2);
                const raw=await r.readHDR({x,y,width:1,height:1});
                const expected=expectedColors[order[index]];
                // Compare half-float channels via a small decoder to tolerate
                // normal float16 rounding and backend representation.
                const decode=value=>{
                    const sign=value&0x8000?-1:1,exponent=(value>>10)&31,mantissa=value&1023;
                    return sign*(exponent===0?mantissa*2**-24:exponent===31?Infinity:(1+mantissa/1024)*2**(exponent-15));
                };
                const actual=Array.from(raw,decode);
                samples.push({instance:index,level:order[index],actual,
                    passed:expected.every((channel,k)=>Math.abs(channel-actual[k])<.035)});
            }
            debugColors.push({order,samples,passed:samples.every(s=>s.passed)});
        }
        r.lod.debug=previous.debug;
        const sharedInstances={sameMesh:true,first:sharedFirst,swapped:sharedSwapped,
            debugColors,passed:sharedPassed&&debugColors.every(entry=>entry.passed)};
        return {effectiveThresholds:effective,progression,rotation,quality,transitions,sharedInstances,
            impostor:{...impostor,saved:impostorSaved,autoQueued,atlas},
            passed:progression.every((entry,index)=>sameLevel(entry,index))&&
                progression[0].triangles>progression[1].triangles&&
                progression[1].triangles>progression[2].triangles&&
                sameLevel(rotation,1)&&rotation.triangles===progression[1].triangles&&
                quality.lodInstances.reduce((a,b)=>a+b,0)===1&&
                autoQueued&&atlas.impostorAssets>0&&atlas.impostorAtlasBytes>0&&
                impostor.impostors>0&&impostorSaved>0&&transitions.every(x=>x.passed)&&sharedInstances.passed};
    }finally{
        for(const instance of sharedActors)instance.destroy();
        actor?.destroy();camera?.destroy();
        if(mesh){for(const child of levels)releaseStaticMesh(r,child);releaseStaticMesh(r,mesh);}
        r.lod.enabled=previous.enabled;
        r.lod.configure({profile:previous.profile,mode:previous.mode,
            thresholds:previous.thresholds,impostor:previous.impostor,errorPixels:previous.errorPixels});
        r.occlusion.enabled=previous.occlusion;r.impostors.enabled=previous.impostors;r.lod.debug=previous.debug;
    }
}

export async function auditViewport(){
    const row={scope:'Actual editor canvas layout, plus native GPU scene mesh counts before/after Hi-Z; sampled primary-pass geometry, not total GPU primitives'};
    try{row.layout=await layout();}catch(error){row.layout={passed:false,error:String(error.message??error)};}
    const canvas=document.createElement('canvas');canvas.style.cssText='width:320px;height:180px;display:block';document.body.append(canvas);let game;
    try{
        const glbId='asset-23df6c2e-8824-4df5-a747-983ac91a35fe';
        const source=proceduralSource(),doc=await source.readScene(),root=doc.entities[doc.root];
        source.manifest.assets[glbId]='lod-sample.glb';
        source.readAsset=async(id,budget,signal)=>{
            if(id!==glbId)throw Error('Unexpected viewport audit asset');
            const path=source.manifest.assets[id];
            const response=await fetch('/editor/public/audits/assets/'+path,{signal});
            if(!response.ok)throw Error(`Required viewport regression fixture unavailable: /editor/public/audits/assets/${path} (HTTP ${response.status}). A separately uploaded GLB is not this test fixture.`);
            const bytes=new Uint8Array(await response.arrayBuffer());
            if(bytes.length>budget)throw Error('GLB fixture exceeds import budget');
            return {path,bytes};
        };
        delete doc.entities.cube;root.children=root.children.filter(id=>id!=='cube');doc.entities.camera.position=[0,0,-4];doc.entities.camera.components.camera.far=35;doc.settings.shadows.enabled=false;
        doc.settings.occlusion.persistentCache=false;
        doc.settings.occlusion.adaptive=false;
        const box=(name,position,scale,castShadows=false)=>insertNode(doc,nodeDocument(name,doc.root,{render:{enabled:true,mesh:'box',material:'matte',castShadows,lod:false,impostor:false}},{position,scale}));
        const wall=box('Wall',[0,0,6],[12,12,1],true);for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)box('Hidden cube',[x*.65,y*.65,16],[.25,.25,.25]);
        game=await openProjectGame(canvas,null,{source:{...source,manifest:{...source.manifest,settings:{fps:60,resolution:[320,180],adaptiveQuality:false}},readScene:async()=>structuredClone(doc)},systems:{scripts:false,physics:false,audio:false}});
        const r=game.engine.renderer;r.culling=true;r.geometryMetricsInterval=600;
        const sample=async enabled=>{r.occlusion.enabled=enabled;r.geometrySampleTime=-Infinity;const before=r.renderSerial;await game.step();await r.geometryPending;const g=r.geometryMetrics;if(!g||g.frame<=before||r.geometryMetricsError)throw Error(r.geometryMetricsError??'Fresh GPU sample missing');return {geometry:g,display:geometryStatDisplay(r,performance.now(),before+1)};};
        const mode=(mode,bake='')=>r.occlusion.configure({...doc.settings.occlusion,mode,bake},doc.settings.world,r.worldChunkSize);
        mode('realtime');
        row.frustum=await sample(false);row.hiz=await sample(true);
        const a=row.frustum.geometry,b=row.hiz.geometry;
        mode('hybrid');
        row.hybrid=await sample(true);
        const bake=await r.occlusion.bake({maxCells:16});
        row.cells={covered:bake.covered,visited:bake.visited,skipped:r.stats.cellSkippedDraws,rejected:r.stats.cellRejected};
        for(const position of [[8,0,-4],[0,0,-4]]){
            await game.editActant('camera',{position});await r.geometryPending;
        }
        row.returned=await sample(true);
        row.cells.hits=r.stats.visibilityCellHits;
        mode('baked',bake.data);
        row.baked=await sample(true);
        row.cellPassed=row.cells.covered>0&&row.cells.hits>0&&row.cells.skipped===1&&row.cells.rejected===25&&
            [row.hybrid,row.returned,row.baked].every(v=>v.geometry.submittedTriangles===12&&v.geometry.occlusionRejected===25);
        // Different shadow policies split the two main-pass batches. Shadows
        // themselves are disabled. Move the wall behind the targets to test invalidation.
        await game.editActant(wall,{position:[0,0,26]});
        await r.geometryPending;
        row.revealed=await sample(true);
        const c=row.revealed.geometry;
        mode('realtime');
        row.realtimeRevealed=await sample(true);
        row.geometryPassed=row.realtimeRevealed.geometry.occlusion&&row.realtimeRevealed.geometry.submittedTriangles===312&&a.nonEmptyMeshDraws===2&&b.nonEmptyMeshDraws===1&&row.hiz.display.draws==='1'&&row.hiz.display.rejected==='25'&&
            row.cellPassed&&c.occlusionRejected===0&&c.nonEmptyMeshDraws===2&&c.submittedTriangles===312&&
            a.submittedTriangles===312&&a.submittedVertices===624&&a.visibleInstances===26&&b.submittedTriangles===12&&b.submittedVertices===24&&b.occlusionRejected===25&&b.visibleInstances===1&&b.occlusion===true&&row.frustum.display.triangles==='312'&&row.hiz.display.triangles==='12'&&!Object.hasOwn(row.hiz.display,'vertices');
        // Reload the same geometry far from zero, then leave the shifted scene.
        Object.assign(doc.settings.world,{floatingOrigin:true,originThreshold:64});
        for(const node of Object.values(doc.entities)){
            if(node.components.render||node.components.camera)node.position[0]+=4096;
        }
        await game.load(source.manifest.startScene);
        row.origin={offset:game.engine.origin,geometry:(await sample(true)).geometry};
        doc.settings.world.floatingOrigin=false;
        await game.load(source.manifest.startScene);
        row.origin.restored=game.engine.origin;
        // Exercise the authored flag in a shared batch. No automatic source
        // or change of wall position can account for this transition.
        for(const node of Object.values(doc.entities)){
            if(node.components.render||node.components.camera)node.position[0]-=4096;
        }
        Object.assign(doc.entities[wall].components.render,{occluder:true,castShadows:false});
        Object.assign(doc.settings.occlusion,{automaticOccluders:false,adaptive:true});
        await game.load(source.manifest.startScene);
        const moveCamera=async x=>{
            await game.editActant('camera',{position:[x,0,-4]});
            await r.geometryPending;
            return sample(true);
        };
        const outside=await moveCamera(17),behind=await moveCamera(0),back=await moveCamera(17);
        row.manualWall={outside,behind,back};
        row.manualWallPassed=[outside,back].every(({geometry:g,display:d})=>
            g.frustumInstances===26&&g.occlusionRejected===0&&g.submittedTriangles===312&&d.triangles==='312')&&
            behind.geometry.frustumInstances===26&&behind.geometry.occlusionRejected===25&&
            behind.geometry.submittedTriangles===12&&behind.display.triangles==='12'&&behind.display.rejected==='25';
        row.originPassed=row.origin.offset[0]===4096&&row.origin.geometry.submittedTriangles===12&&
            row.origin.geometry.occlusionRejected===25&&row.origin.restored.every(v=>v===0);
        // Flattened project mesh references use the same importer as editor drops.
        // 676 instances of a 1,536-triangle mesh, not a million unique triangles.
        for(const id of [...root.children]){
            if(id===wall||!doc.entities[id].components.render)continue;
            delete doc.entities[id];
        }
        root.children=root.children.filter(id=>doc.entities[id]);
        let firstGLB;
        for(let i=0;i<676;i++){
            const render={enabled:true,mesh:glbId+':mesh:0',material:'matte',castShadows:false,lod:false,impostor:false};
            const id=insertNode(doc,nodeDocument('Rigid GLB',doc.root,{render},{
                position:[0,(i%26-12.5)*.1,16+Math.floor(i/26)*.1],scale:[14,.05,.05]
            }));
            if(i===0)firstGLB=id;
        }
        await game.load(source.manifest.startScene);
        const baseline=(await sample(false)).geometry;
        mode('hybrid');
        const hybrid=(await sample(true)).geometry;
        mode('realtime');
        const realtime=(await sample(true)).geometry;
        await game.editActant(wall,{position:[0,0,30]});
        await r.geometryPending;
        const revealed=(await sample(true)).geometry;
        row.rigidGLB={baseline,hybrid,realtime,revealed};
        row.rigidGLBPassed=baseline.submittedTriangles===676*1536+12&&
            [hybrid,realtime].every(g=>g.occlusionRejected===676&&g.submittedTriangles===12)&&
            realtime.hiZ&&revealed.occlusionRejected===0&&revealed.submittedTriangles===baseline.submittedTriangles;
        // Admit all automatic candidates so the selection budget cannot hide a
        // redundant depth source. The explicit wall contributes one source.
        Object.assign(doc.settings.occlusion,{automaticOccluders:true,processing:'manual',
            maxOccluders:1024,minCoverage:0,adaptive:false});
        mode('hybrid');
        await game.editActant(wall,{position:[0,0,6]});
        const mixedSample=async x=>{
            await game.editActant(firstGLB,{position:[x,-1.25,16]});
            await r.geometryPending;
            const {geometry}=await sample(true);
            return {selectedSources:r.stats.occluders,hidden:r.stats.cellRejected,
                triangles:geometry.submittedTriangles,hiZ:geometry.hiZ};
        };
        const partial=await mixedSample(15),full=await mixedSample(0);
        row.mixedGLB={partial,full};
        row.distanceLOD=await auditDistanceLOD(game.engine);
        row.mixedGLBPassed=partial.selectedSources===2&&partial.hidden===675&&
            partial.triangles===1536+12&&partial.hiZ&&full.selectedSources===1&&
            full.hidden===676&&full.triangles===12&&!full.hiZ;
    }catch(error){row.error=String(error.message??error);row.geometryPassed=false;}
    finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.cleanup=String(error.message??error);row.released=false;}canvas.remove();}
    row.passed=row.layout.passed&&row.distanceLOD?.passed&&row.geometryPassed&&row.originPassed&&row.manualWallPassed&&row.rigidGLBPassed&&row.mixedGLBPassed&&row.released;return row;
}
