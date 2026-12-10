import {prepareReferenceLoop,startReferenceLoop} from './reference-loop.js';
import {BAKE_SCENES,seededCityRandom,cityBuildings,CITY_EXTRAS,LAB_BOXES,bakeSun} from './bake-layout.js';
import {installBakedFloor} from './baked-floor.js';
import {OrbitInput,OrbitTrace,DragFrameTrace,advanceOrbitTarget} from './orbit-input.js';
import {auditLightmaps} from './lightmap-audit.js';
import {auditDirectBake,auditLocalProbe,auditOrientedBake,auditMeshUV2Bake,auditAutomaticUV2,auditReceiverAtlas,auditReceiverPages,auditStaticGLBTransport,auditAffineReceiverAtlas,auditStaticShadowMask,auditMixedShadowMask,auditLightmapLOD,knownUV2LODFailure,auditOrderedVisibility,auditSpecularAA,auditIndependentAO,auditEmissiveHDR,auditTangentBasis,auditWetness,auditPuddles,auditSnowCover,auditWater,auditWorldAxes,auditSceneRoundtrip} from './baked-lighting-audit.js';
import {directBRDFWGSL} from '../../src/renderer/shaders.js';
import {auditWind} from './wind-audit.js';
import {auditParticles} from './particle-audit.js';
import {CooperativeWork} from '../../src/core/cooperative-work.js';
import {auditTerrainLOD} from './terrain-lod-audit.js';
import {auditSimplifiedStreaming} from './simplified-streaming-audit.js';
import {auditFrameTiming,auditRuntimeSmoke} from './frame-timing-audit.js';
import {auditHierarchicalStreaming} from './hierarchical-streaming-audit.js';
import {auditStaticStreaming} from './static-streaming-audit.js';
import {auditAsyncStreaming} from './async-streaming-audit.js';
import {auditVisualStreaming} from './visual-streaming-audit.js';
import {auditRetarget} from './retarget-audit.js';
import {loadGLBAnimationClips} from '../../src/assets/glb.js';
import {auditBlendSpace} from './blend-space-audit.js';
import {auditGraphBlend} from './graph-blend-audit.js';
import {auditBlendTree} from './blend-tree-audit.js';
import {AuditSuite,isAuditId} from './audit-suite.js';
import {auditAnimationStateMachine} from './animation-state-audit.js';
import {auditAnimationBlending} from './animation-blending-audit.js';
import {auditAnimationWall} from './animation-visibility-audit.js';
import {auditSkeletalLOD,auditSkeletalLODGPU} from './skeletal-lod-audit.js';
import {auditMorphLOD} from './morph-lod-audit.js';
import {auditSkinCulling} from './skin-culling-audit.js';
import {auditCPUAnimationCulling} from './cpu-animation-culling-audit.js';
import {auditSkinLOD} from './skin-lod-audit.js';
import {createGLBCrowd,auditGLBInstances,glbCrowdReport,auditGLBCrowdLOD,auditGLBCrowdMorphLOD,auditGLBCrowdTextures} from './glb-crowd.js';
import {auditCrowd,createCrowd} from './crowd-audit.js';
import {auditMorphGLB} from './morph-audit.js';
import {auditAnimatedGLB} from './animated-glb-audit.js';
import {auditSkinning} from './skinning-audit.js';
import {addRobot,robotIdle,robotWalk} from './animation-rig.js';
import {auditAnimation} from './animation-audit.js';
import {auditHinge} from './hinge-audit.js';
import {fogPreset,fogUniform,fogAmount} from '../../src/renderer/fog.js';
import {createMountain,terrainSurface} from './mountain.js';
import {auditFloatingOrigin} from './origin-audit.js';
import {auditVegetationStreaming} from './vegetation-streaming-audit.js';
import {sceneName,installTabs} from './scene-tabs.js';
import {auditMeshWorker} from './mesh-worker-audit.js';
import {auditMesh} from './mesh-audit.js';
import {auditTerrain} from './terrain-audit.js';
import { auditStreaming } from './streaming-audit.js';
import {auditAnchorJoints} from './anchor-joint-audit.js';
import { auditJoints } from './joint-audit.js';
import { auditOriented } from './oriented-audit.js';
import { auditCompound } from './compound-audit.js';
import { auditDynamics } from './dynamic-audit.js';
import { auditPhysics } from './physics-audit.js';
import { QualityPolicy } from '../../src/renderer/adaptive-quality.js';
import { benchmarkPost, summarizeSamples, waitForGPUProfile } from './post-benchmark.js';
import { AuditLock } from './audit-lock.js';
import { transitionDepth } from '../../src/renderer/lod-policy.js';
import { textureFormat } from '../../src/gpu/textures.js';
import { decodeHDR,half,proceduralSky } from '../../src/renderer/environment.js';
import { xactoraengine, Script, boxGeometry, sphereGeometry, createAnimationGraph, AnimationController } from '../../src/engine.js';
const delta=(a,b)=>{let n=0;for(let i=0;i<a.length;i++)n+=Number(a[i]!==b[i]);return n;};
window.demoVersion='0.9.221';
const $ = id => document.getElementById(id);
$('auditVersion').textContent=window.demoVersion;
const canvas = $('view');
const scene=sceneName(location.search),tabs=installTabs(scene);
const city=scene==='city',mountain=scene==='mountain',lighting=scene==='lighting';
let mountainInfo=null;
let engine;
const auditSuite=new AuditSuite();
const robotGraph=createAnimationGraph({initial:'idle',parameters:{moving:false},states:{idle:{clip:0},walk:{clip:1}},transitions:[{from:'idle',to:'walk',when:[{param:'moving'}],fade:.15},{from:'walk',to:'idle',when:[{param:'moving',value:false}],fade:.15}]});
const status = $('status');
const fail = err => {
    status.textContent = String(err?.message || err);
    status.className = 'error';
    auditSuite.error(err);
    window.demoError = String(err?.message || err);
};
try {
    engine = await xactoraengine.create(canvas, { fps: 60, fixedHz: 60, frameDiagnostics:new URLSearchParams(location.search).get('diagnostics')!=='0', stableVisibility:new URLSearchParams(location.search).get('stableVisibility')!=='0' });
    prepareReferenceLoop(engine,{interpolatePhysics:true});
    window.engine = engine;
    console.info(`Xactora Engine ${window.demoVersion} · ${scene}`);
    engine.onError = fail;
    const r = engine.renderer, post=r.postprocessing;
    // Demo starts at the auto tier target; explicit FPS controls remain independent.
    const textureFlags=new URLSearchParams(location.search),fpsOverride=textureFlags.get('fps');
    engine.setFPS(['0','30','60','120'].includes(fpsOverride)?Number(fpsOverride):r.resourcePolicy.plan.targetFPS);$('fps').value=String(engine.clock.fps);
    r.shadows.coarseCulling=textureFlags.get('shadowBatchCulling')!=='0';
    let bakedFloor=null;
    r.bakingLights=textureFlags.get('bakingLights')==='off'?'off':'autobake';$('bakingLights').value=r.bakingLights;
    $('bakingLights').onchange=async e=>{r.bakingLights=e.target.value;await bakedFloor?.apply();};
    for(const id of ['bakeMethod','bakeQuality']){const el=$(id);el.value=engine[id];el.onchange=()=>{engine[id]=el.value;};}
    window.frameDiagnostics=()=>engine.frameDiagnostics?.report()??{enabled:false};
    $('markHitch').onclick=()=>{engine.frameDiagnostics?.mark();$('message').textContent='Tirón marcado. Se conserva en el diagnóstico.';};
    $('downloadDiagnostics').onclick=()=>{const report={version:window.demoVersion,scene,diagnostics:window.frameDiagnostics(),cpuProfile:r.cpuProfiler.report(),drag:dragTrace.report(),quality:engine.quality.report(),hudEnabled,fps:engine.clock.fps,bakedFloor:bakedFloor?.report()??null};const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`webgpu-fluidez-${window.demoVersion}-${scene}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    $('markHitch').disabled=$('downloadDiagnostics').disabled=!engine.frameDiagnostics;
    const weatherControl=$('weatherPreset');
    window.weather=(preset='off',duration=5)=>{if(preset==='off')engine.weather.disable();else engine.weather.transitionTo(preset,{duration,time:engine.time.time});weatherControl.value=typeof preset==='string'?preset:'custom';bakedFloor?.sync();return engine.weather.report();};
    weatherControl.onchange=()=>window.weather(weatherControl.value);
    if(['clear','overcast','mist','wet','rain','puddles','snow','clouds'].includes(textureFlags.get('weather')))window.weather(textureFlags.get('weather'),0);
    r.cpuProfiler.configure(textureFlags.get('cpuProfile')!=='0');
    window.cpuProfile=()=>{const report=r.cpuProfiler.report();console.info('CPU frame profile JSON',JSON.stringify(report));return report;};
    r.textureStreamingEnabled=textureFlags.get('textureStreaming')==='1';
    r.materialStreamingEnabled=textureFlags.get('materialStreaming')==='1';
    $('materialStreaming').checked=r.materialStreamingEnabled;
    $('materialStreaming').onchange=e=>{r.materialStreamingEnabled=e.target.checked;r.textureIdleSince=null;$('message').textContent=e.target.checked?'Residencia de materiales inactivos (requiere streaming GPU)':'Residencia inactiva congelada hasta nueva demanda';};
    r.textureManager.compactSources=textureFlags.get('textureCompact')==='1';
    r.textureManager.autoBackingEnabled=textureFlags.get('textureBacking')==='1';
    $('textureBacking').checked=r.textureManager.autoBackingEnabled;
    $('textureBacking').onchange=e=>{r.textureManager.autoBackingEnabled=e.target.checked;r.textureManager.backingDemand=null;r.textureManager.backingLastTick=null;$('message').textContent=e.target.checked?'Respaldo CPU automático (requiere streaming GPU)':'Respaldo CPU congelado; se restaura al necesitar detalle';};
    $('textureStreaming').checked=r.textureStreamingEnabled;$('textureCompact').checked=r.textureManager.compactSources;
    $('textureStreaming').onchange=e=>{r.textureStreamingEnabled=e.target.checked;r.textureIdleSince=null;r.textureManager.backingDemand=null;r.textureManager.backingLastTick=null;$('message').textContent=e.target.checked?'Residencia adaptativa activa':'Residencia congelada; no se restauran mips automáticamente';};
    $('textureCompact').onchange=e=>{r.textureManager.compactSources=e.target.checked;$('message').textContent='Compactación CPU: se aplica a nuevas importaciones RGBA';};
    post.ao.enabled=true;post.bloom.enabled=true;
    r.geometryMetricsInterval = textureFlags.get('geometryMetrics')==='1'?600:0;
    $('geometryMetrics').checked=!!r.geometryMetricsInterval;
    r.profiler.interval=600; r.environment.enabled=true;
    const box = r.createMesh(boxGeometry()), sphere = r.createMesh(sphereGeometry(),{autoLOD:true});
    const checker = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++) {
            const i = (y * 64 + x) * 4, k = ((x >> 3) + (y >> 3)) % 2 ? 115 : 155;
            checker.set([k, k, k, 255], i);
        }
    const texture = r.createTexture(64, 64, checker);
    // Linear data maps: normal and packed occlusion/roughness/metallic.
    const normalPixels = new Uint8Array(64*64*4), ormPixels = new Uint8Array(64*64*4);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
        const i=(y*64+x)*4, a=x*Math.PI/4, b=y*Math.PI/4;
        const nx=.32*Math.sin(a),ny=.32*Math.sin(b),nz=Math.sqrt(1-nx*nx-ny*ny);
        normalPixels.set([Math.round((nx*.5+.5)*255),Math.round((ny*.5+.5)*255),Math.round((nz*.5+.5)*255),255],i);
        ormPixels.set([210+Math.round(45*Math.abs(Math.sin(a)*Math.sin(b))),150+Math.round(90*Math.abs(Math.sin(a))),0,255],i);
    }
    const normalMap=r.createTexture(64,64,normalPixels,{colorSpace:'linear',normal:true});
    const ormMap=r.createTexture(64,64,ormPixels,{colorSpace:'linear'});
    const groundMat = r.createMaterial({ texture, normalMap, ormMap, color: [.65, .72, .82, 1], roughness: .9, weatherExposure:1 });
    let importedTexture=null;
    const objects = r.createMaterial({ roughness: .55 });
    const metal = r.createMaterial({ metallic: .75, roughness: .25 });
    const ballMat = r.createMaterial({ color: [1, .25, .055, 1], roughness: .32 });
    const glow = r.createMaterial({ color: [.15, .6, 1, 1], emissive: 3 });
    function object(name, mesh, material, pos, scale, color) {
        const e = engine.createActant(name);
        e.transform.setPosition(...pos).setScale(...scale);
        e.addComponent('render', { mesh, material, color });
        return e;
    }
    let floorReceiver=null, floorMaterial=null, floorBakeOptions=null;
    if(lighting){
        // Open-front test room: geometry, not baked artistic shadows or fake bounce lights.
        const matte=r.createMaterial({roughness:.85,weatherExposure:1}), ceramic=r.createMaterial({roughness:.22}), chrome=r.createMaterial({metallic:1,roughness:.12}), brushed=r.createMaterial({metallic:1,roughness:.48});
        const solid=(name,pos,scale,color,mat=matte)=>object(name,box,mat,pos,scale,color).updateComponent('render',{lod:false,impostor:false});
        const floor=solid('Lab floor',[0,-.25,-1.5],[9,.5,9],[.68,.65,.61,1]).actant;
        floorReceiver=floor;floorMaterial=matte;floorBakeOptions={roughness:.85,weatherExposure:1};
        for(const b of LAB_BOXES)if(b.name!=='Lab normal map sample')solid(b.name,b.pos,b.scale,b.color);
        for(const [name,mat,pos,color] of [
            ['Ceramic',ceramic,[-2.3,1.42,-2.8],[.82,.78,.72,1]],
            ['Chrome',chrome,[0,.7,-.5],[.9,.9,.9,1]],
            ['Brushed metal',brushed,[2.4,.7,.1],[.8,.59,.25,1]],
            ['Matte',matte,[-2.4,.7,1.25],[.27,.45,.75,1]]
        ])object('Lab '+name,sphere,mat,pos,[1.4,1.4,1.4],color).updateComponent('render',{lod:false,impostor:false});
        const b=LAB_BOXES.at(-1);solid(b.name,b.pos,b.scale,b.color,groundMat);
    }
    if(lighting&&textureFlags.get('water')==='1'){
        const lake=r.createMaterial({water:true});object('Water sample',box,lake,[0,.015,2.0],[3,.02,2.6]).updateComponent('render',{castShadows:false,lod:false,impostor:false});
    }
    if(city){
    const ground = object('Ground', box, groundMat, [0, -.5, 0], [90, 1, 90]);
    ground.updateComponent('render', { castShadows: false });
    ground.addComponent('collider', { type: 'box' });
    floorReceiver=ground;floorMaterial=groundMat;floorBakeOptions={texture,normalMap,ormMap,color:[.65,.72,.82,1],roughness:.9,weatherExposure:1};
    }
    // Deterministic test distribution, sharing one geometry and one material.
    const rand=seededCityRandom();
    if(city){
    for(const b of cityBuildings(rand)){
        const e=object(b.name,box,objects,b.pos,b.scale,b.color);e.transform.setRotation(0,b.yaw,0);
        if(b.occluder)e.updateComponent('render',{occluder:true});
    }
    for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        object('Metal', sphere, metal, [Math.cos(a) * 4, 1, Math.sin(a) * 4], [1.5, 1.5, 1.5], [.5, .72, .9, 1]);
    }
    }
    const sun = engine.createActant('Sun');
    const sunlight = sun.addComponent('light', { type: 'directional', bakeMode:'dynamic', direction: [-.4, -.9, -.2], color: [1, .86, .7], intensity: 4, castShadows: true, shadowDistance: 24, shadowCascades: 1 });
    const ambient = engine.createActant('Ambient');
    const ambientLight = ambient.addComponent('light', { type: 'ambient', bakeMode:'dynamic', color: [.48, .62, 1], intensity: .25 });
    const light = object('Blue emitter', sphere, glow, [0, 3, 0], [.6, .6, .6]);
    const point = light.addComponent('light', { type: 'point', color: [.1, .45, 1], intensity: 75, range: 12, castShadows: false, lensFlare:true, flareIntensity:1, flareRadius:.31 });
    light.updateComponent('render', {castShadows:false,mobility:'dynamic'});
    const spotActant = engine.createActant('Warm Spot');
    spotActant.transform.setPosition(5,7,3);
    const spot = spotActant.addComponent('light', {type:'spot',bakeMode:'mixed',direction:[-.55,-1,-.3],color:[1,.68,.38],intensity:150,range:18,innerAngle:22,outerAngle:38,castShadows:true});
    if(city){
    for(const b of CITY_EXTRAS){const e=object(b.name,box,objects,b.pos,b.scale,b.color);if(b.occluder)e.updateComponent('render',{occluder:true});}
    }else{light.setEnabled(false);spotActant.setEnabled(false);}
    light.addComponent('audioSource', { spatial: true, volume: .15 });
    class OrbitLight extends Script {
        onInitialize() { this.angle = 0; }
        onUpdate() {
            this.angle += this.dt * this.attributes.speed;
            this.actant.transform.setPosition(Math.sin(this.angle) * 2, 3, Math.cos(this.angle) * 2);
        }
    }
    const orbit = engine.scripts.add(light, OrbitLight, { speed: .65 });
    $('scriptToggle').onchange = event => { orbit.enabled = event.target.checked; };
    const camera = engine.createActant('Camera');
    const target = [0, 1, 0];
    camera.addComponent('camera', { target, fov: 60, near: .1, far: 180 });
    camera.addComponent('audioListener', { target });
    engine.camera = camera;
    let az = .72, el = .46, distance = 23;
    function moveCamera() {
        const x=target[0]+Math.cos(el)*Math.sin(az)*distance,z=target[2]+Math.cos(el)*Math.cos(az)*distance,y=target[1]+Math.sin(el)*distance;
        camera.transform.setPosition(x,mountain?Math.max(y,terrainSurface(x,z)+1.7):y,z);
    }
    moveCamera();
    if(textureFlags.get('wind')==='1')engine.wind.configure({enabled:true,velocity:[2,0,.5],gust:.4,period:6,turbulence:.3,wavelength:32});
    let particlePreview=null;
    if(textureFlags.get('particles')==='1'){const emitter=engine.createActant('Particle preview');emitter.transform.setPosition(0,mountain?terrainSurface(0,-65)+3:3,mountain?-65:0);particlePreview=await engine.createParticleEmitter(emitter,{count:1024,size:.045,velocity:[0,2,0],spread:[1.3,1.4,1.3],acceleration:[0,-.8,0],color:[4,1,.15,.7],windResponse:1});}
    const keys = new Set();
    addEventListener('keydown', e => {
        if(auditLock.busy)return;
        if (!['INPUT', 'SELECT', 'BUTTON'].includes(e.target.tagName)){
            keys.add(e.key.toLowerCase());
            if(physicsLab&&e.code==='KeyJ'&&!e.repeat){const bob=physicsLab.pendulum.bob;bob.getComponent('rigidbody').velocity[2]+=2;engine.physics.wake(bob);engine.physics.applyAngularImpulse(bob,[0,0,.07]);}
            if(physicsLab&&e.code==='KeyK'&&!e.repeat){const bob=physicsLab.ballJoint.bob,p=bob.transform.position;engine.physics.applyImpulseAtPoint(bob,[0,0,.8],[p[0]+.3,p[1],p[2]]);}
            if(physicsLab&&e.code==='KeyL'&&!e.repeat){const bob=physicsLab.spring.bob;bob.getComponent('rigidbody').velocity[1]-=2;engine.physics.wake(bob);}
            if(physicsLab&&e.code==='KeyH'&&!e.repeat){const {anchor,bob}=physicsLab.hinge,q=bob.transform.position,a=anchor.transform.position;engine.physics.applyImpulseAtPoint(bob,[-(q[1]-a[1])*2,(q[0]-a[0])*2,0],q);engine.physics.applyAngularImpulse(bob,[0,0,.04]);}
            if(physicsLab&&e.code==='Space'){e.preventDefault();if(!e.repeat)engine.physics.jump(physicsLab.player);}
        }
    });
    addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => keys.clear());
    const auditLock=new AuditLock();
    let physicsLab=null;
    const orbitInput=new OrbitInput(),dragTrace=new DragFrameTrace();let cameraDirty=false,sweep=null;
    addEventListener('blur',()=>orbitInput.cancel());
    canvas.addEventListener('lostpointercapture',e=>orbitInput.cancel(e));
    // Both modes run in the real loop; manual mode samples actual mouse/touch input.
    const memorySample=()=>({bytes:r.resources.bytes,resources:r.resources.live.size,entities:engine.world.actants.size});
    function beginCameraTest(seconds,turns,manual){
        if(!engine.running||auditLock.busy||physicsLab||sweep)throw Error('Camera test requires an active orbit camera and no audit');
        if(!Number.isFinite(seconds)||seconds<1||seconds>600||!Number.isFinite(turns)||Math.abs(turns)>20)throw Error('Invalid camera test');
        if(!r.cpuProfiler.enabled)r.cpuProfiler.configure(true);else r.cpuProfiler.reset();
        orbitInput.cancel();if(manual)window.lastMouseSweep=null;else window.lastCameraSweep=null;sweep={seconds,turns,manual,az,elapsed:0,frames:engine.frameCount,memory:{first:memorySample(),last:null,peakBytes:r.resources.bytes,samples:1,next:1},trace:manual?new OrbitTrace():null,initialQuality:engine.quality.report(),lightmap:bakedFloor?.report().active??false,lightmapIntensity:Number($('lightmapIntensity').value)};
        return manual?`Mové la cámara con el mouse o touch durante ${seconds} s.`:'Prueba automática en ejecución.';
    }
    window.cameraSweep=(seconds=20,turns=2)=>beginCameraTest(seconds,turns,false);
    window.mouseSweep=(seconds=20)=>beginCameraTest(seconds,0,true);
    for(const [id,start] of [['cameraSweepButton',()=>window.cameraSweep()],['mouseSweepButton',()=>window.mouseSweep()],['longSweepButton',()=>window.cameraSweep(600,20)]]){
        $(id).hidden=scene==='character';$(id).onclick=()=>{try{$('message').textContent=start();}catch(e){$('message').textContent=e.message;}};
    }
    engine.frameSystems.add((dt,alpha,real,timing)=>{
        if(auditLock.busy||physicsLab){orbitInput.cancel();return;}
        if(orbitInput.id!==null||orbitInput.dx||orbitInput.dy)dragTrace.observe(orbitInput,timing,engine.clock.fps);
        if(sweep){
            sweep.trace?.observe(orbitInput);sweep.elapsed+=real;
            if(sweep.elapsed>=sweep.memory.next){const m=sweep.memory;m.last=memorySample();m.peakBytes=Math.max(m.peakBytes,m.last.bytes);m.samples++;m.next=Math.floor(sweep.elapsed)+1;}
            if(!sweep.manual){az=sweep.az+sweep.turns*2*Math.PI*Math.min(sweep.seconds,sweep.elapsed)/sweep.seconds;cameraDirty=true;}
            if(sweep.elapsed>=sweep.seconds){const completed=sweep;sweep=null;queueMicrotask(()=>{const memory=completed.memory;memory.last=memorySample();memory.peakBytes=Math.max(memory.peakBytes,memory.last.bytes);const result={scene,memory:{first:memory.first,last:memory.last,peakSampledBytes:memory.peakBytes,samples:memory.samples,mode:"tracked GPU bytes, sampled ~1 Hz; not driver VRAM"},mode:completed.manual?'manual':'automatic',seconds:completed.seconds,elapsed:completed.elapsed,turns:completed.turns,frames:engine.frameCount-completed.frames,lightmap:completed.lightmap,lightmapIntensity:completed.lightmapIntensity,input:completed.trace?.report()??null,profile:r.cpuProfiler.report(),timing:engine.clock.report(),hudEnabled,initialQuality:completed.initialQuality,finalQuality:engine.quality.report()};if(completed.manual)window.lastMouseSweep=result;else window.lastCameraSweep=result;console.info('Camera sweep live JSON',JSON.stringify(result));$('message').textContent='Prueba de cámara completa. Se incluye en el próximo informe.';});}
        }
        if(orbitInput.dx||orbitInput.dy){az+=orbitInput.dx*.005;el=Math.max(mountain?-.3:.05,Math.min(1.45,el+orbitInput.dy*.005));cameraDirty=true;}
        orbitInput.clear();
        if(advanceOrbitTarget(target,keys,az,dt))cameraDirty=true;
        if(cameraDirty){cameraDirty=false;moveCamera();}
    });
    canvas.addEventListener('pointerdown',e=>{
        if(auditLock.busy||physicsLab||sweep&&!sweep.manual||!orbitInput.begin(e))return;
        try{canvas.setPointerCapture(e.pointerId);}catch{orbitInput.cancel();}
    });
    canvas.addEventListener('pointerup',e=>{if(orbitInput.move(e))orbitInput.end(e);});
    canvas.addEventListener('pointercancel',e=>orbitInput.cancel(e));
    canvas.addEventListener('pointermove',e=>{if(!auditLock.busy&&!physicsLab&&(!sweep||sweep.manual))orbitInput.move(e);});
    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        if(auditLock.busy||physicsLab||sweep&&!sweep.manual)return;
        distance = Math.max(3, Math.min(mountain?260:100, distance * Math.exp(e.deltaY * .001)));
        cameraDirty=true;
    }, { passive: false });
    const balls = [];
    function spawn() {
        for (let i = 0; i < 8; i++) {
            const e = object('Dynamic sphere', sphere, ballMat, [(rand() - .5) * 5, 5 + rand() * 6, (rand() - .5) * 5], [.65, .65, .65]);
            e.addComponent('collider', { type: 'sphere' });
            e.addComponent('rigidbody', { type: 'dynamic', restitution: .45, velocity: [(rand() - .5) * 1, 0, (rand() - .5) * 1] });
            balls.push(e);
        }
        while (balls.length > 64)
            balls.shift().destroy();
    }
    if(city)spawn();
    function closePhysicsLab(){
        if(!physicsLab)return;
        engine.animation.removeController(physicsLab.rig,physicsLab.controller);
        const skinMesh=physicsLab.rig.getComponent('render')?.mesh;
        for(const e of physicsLab.entities)e.destroy();
        if(skinMesh){r.skinning.releaseMesh(skinMesh);r.skinning.releaseAsset(skinMesh.skinAsset);}
        target.splice(0,3,...physicsLab.target);az=physicsLab.az;el=physicsLab.el;distance=physicsLab.distance;
        physicsLab=null;keys.clear();moveCamera();$('characterState').textContent='';$('physicsLab').textContent='Escena de personaje';
    }
    $('physicsLab').onclick=()=>{
        if(physicsLab){closePhysicsLab();return;}
        closeShowcase();const entities=[],saved={target:[...target],az,el,distance};
        const prop=(name,pos,scale,color,trigger=false)=>{const e=object(name,box,objects,pos,scale,color);entities.push(e);e.addComponent('collider',{type:'box',trigger});return e;};
        const y=city?200:0;
        prop('Physics floor',[0,y-.5,0],[24,1,24],[.42,.48,.52,1]);
        prop('Low step',[0,y+.10,-2.3],[3,.2,1.5],[.3,.7,.35,1]);
        prop('High wall',[0,y+1,-5],[8,2,.35],[.8,.28,.18,1]);
        prop('Side wall',[4,y+1,0],[.35,2,8],[.65,.4,.2,1]);
        const tr=engine.createActant('Trigger zone');entities.push(tr);tr.transform.setPosition(-3,y+.8,-1);tr.addComponent('collider',{type:'box',halfExtents:[1,.8,1],trigger:true});
        // Flat visible marker, not a solid collider.
        const marker=object('Trigger marker',box,glow,[-3,y+.015,-1],[2,.02,2]);entities.push(marker);marker.updateComponent('render',{castShadows:false});
        const player=engine.createActant('Character');entities.push(player);player.transform.setPosition(0,y,1);player.addComponent('character',{radius:.35,height:1.8,speed:4,stepHeight:.28});
        const rig=engine.createActant('Animated character visual');player.addChild(rig);const animator=addRobot(engine,objects,rig);
        const clips=[robotIdle,robotWalk],controller=new AnimationController(robotGraph,{duration:s=>clips[s.clip].duration,play:(s,fade)=>rig.updateComponent('animator',{clip:clips[s.clip],loop:s.loop,speed:s.speed,seek:s.seek,fadeDuration:fade,playRevision:(animator.playRevision??0)+1})});engine.animation.addController(rig,controller);
        // Two native constraints use the same physics world as the player.
        const anchor=object('Pendulum anchor',box,metal,[-2.8,y+3.2,-2.7],[.25,.25,.25]);entities.push(anchor);
        const bob=object('Pendulum bob',sphere,ballMat,[-1,y+3.2,-2.7],[.55,.55,.55]);entities.push(bob);bob.addComponent('collider',{type:'sphere',radius:.5});bob.addComponent('rigidbody',{type:'dynamic',mass:2,angular:true,angularDamping:.15});bob.addComponent('joint',{type:'distance',connected:anchor,length:1.8});engine.physics.applyAngularImpulse(bob,[0,0,.15]);
        const stripe=object('Spin marker',box,metal,[0,0,.48],[.12,.65,.10]);bob.addChild(stripe);stripe.updateComponent('render',{castShadows:false});
        const rod=object('Pendulum link',box,metal,[-1.9,y+3.2,-2.7],[.055,1.8,.055]);entities.push(rod);rod.updateComponent('render',{mobility:'dynamic',lod:false,impostor:false});
        const ropeAnchor=object('Rope anchor',box,metal,[2.3,y+3.4,2.7],[.25,.25,.25]);entities.push(ropeAnchor);
        const ropeBob=object('Rope bob',sphere,objects,[2.3,y+2.6,2.7],[.5,.5,.5],[.2,.65,1,1]);entities.push(ropeBob);ropeBob.addComponent('collider',{type:'sphere'});ropeBob.addComponent('rigidbody',{type:'dynamic',mass:1,velocity:[1.5,0,0]});ropeBob.addComponent('joint',{type:'rope',connected:ropeAnchor,length:1.7});
        const ropeLink=object('Rope distance indicator',box,metal,[2.3,y+3,2.7],[.025,.8,.025]);entities.push(ropeLink);ropeLink.updateComponent('render',{mobility:'dynamic',lod:false,impostor:false});
        // Reuse the primitive meshes/materials for the local-anchor and spring examples.
        const jointExample=(name,pos,color,kind)=>{const anchor=object(name+' anchor',box,metal,pos,[.22,.22,.22]);entities.push(anchor);
            const ball=kind==='ball',start=ball?[pos[0]+.9,pos[1],pos[2]]:[pos[0],pos[1]-1.8,pos[2]];
            const bob=object(name+' bob',sphere,objects,start,[.65,.65,.65],color);entities.push(bob);bob.addComponent('collider',{type:'sphere'});bob.addComponent('rigidbody',{type:'dynamic',mass:1.5,angular:ball,angularDamping:.15});
            bob.addComponent('joint',ball?{type:'ball',connected:anchor,anchor:[-.9,0,0]}:{type:'spring',connected:anchor,length:1.2,stiffness:40,damping:6});
            if(ball){const stripe=object('Local anchor marker',box,metal,[0,0,.48],[.12,.65,.10]);bob.addChild(stripe);stripe.updateComponent('render',{castShadows:false});}
            const rod=object(name+' link',box,metal,pos,[.045,1,.045]);entities.push(rod);rod.updateComponent('render',{mobility:'dynamic',lod:false,impostor:false});return {anchor,bob,rod};};
        const ballJoint=jointExample('Ball joint',[-3.8,y+3.6,3.2],[.3,1,.4,1],'ball'),spring=jointExample('Spring',[2.4,y+4,-2.7],[.8,.3,1,1],'spring');
        const hinge=jointExample('Hinge',[-2.8,y+3.6,0],[1,.78,.15,1],'ball');
        hinge.bob.updateComponent('joint',{type:'hinge',axis:[0,0,1],minAngle:-.7,maxAngle:.7});
        physicsLab={...saved,entities,player,animator,controller,rig,trigger:tr,y,ballJoint,spring,hinge,pendulum:{anchor,bob,rod},rope:{anchor:ropeAnchor,bob:ropeBob,rod:ropeLink}};keys.clear();az=0;el=.45;distance=9;
        target.splice(0,3,0,y+1,1);moveCamera();$('physicsLab').textContent='Volver a ciudad';$('physicsLab').blur();$('message').textContent='WASD caminar (robot animado) · Espacio saltar · J péndulo · K articulación verde · L resorte violeta · H bisagra amarilla · azul: cuerda (enlaces rectos).';
    };
    let crowdPreview=null;
    function closeCrowd(){if(!crowdPreview)return;engine.camera=camera;crowdPreview.destroy();crowdPreview=null;$('crowdPreview').textContent='Mostrar multitud';$('glbCrowdPreview').textContent='Multitud del GLB cargado';}
    $('crowdPreview').onclick=()=>{if(crowdPreview){closeCrowd();return;}try{crowdPreview=createCrowd(engine,objects,Number($('crowdCount').value));engine.camera=crowdPreview.camera;$('crowdPreview').textContent='Volver al personaje';$('message').textContent='Multitud visual: 4 fases de animación, sin físicas individuales.';}catch(err){closeCrowd();auditSuite.error(err);$('message').textContent=err.message;}};
    $('crowdAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditCrowd(engine,camera,objects);auditSuite.log('Animated instancing GPU audit JSON',JSON.stringify(result));$('message').textContent='Instancing animado OK: 100, 500 y 1000 actores · 4 grupos por prueba.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('skinAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditSkinning(engine,camera,objects);auditSuite.log('Skinning GPU audit JSON',JSON.stringify(result));$('message').textContent=`GPU Skinning: ${result.vertices} vértices · error máximo ${result.maxError.toExponential(2)}.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('animationAudit').onclick=()=>{try{const result=auditAnimation();auditSuite.log('Animation CPU audit JSON',JSON.stringify(result));$('message').textContent=`Animación: ${result.actors} personajes · ${result.uniquePoses} pose compartida · P95 ${result.cpuP95Ms.toFixed(3)} ms.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('skeletalLODAudit').onclick=()=>{try{const result=auditSkeletalLOD();auditSuite.log('Skeletal LOD CPU audit JSON',JSON.stringify(result));$('message').textContent='LOD esquelético: '+result.boneReductionPercent.toFixed(2)+'% menos matrices en la prueba.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('skeletalLODEnabled').onchange=e=>{engine.animation.skeletalLODEnabled=e.target.checked;};
    $('skeletalLODGpuAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditSkeletalLODGPU(engine,camera,metal);auditSuite.log('Skeletal LOD GPU audit JSON',JSON.stringify(result));$('message').textContent='LOD esquelético GPU: precisión validada.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbCrowdSkeletalLODAudit').onclick=async()=>{const running=engine.running;engine.stop();try{if(!importedModel)throw Error('Importá un GLB primero');const result=await auditGLBCrowdMorphLOD(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,camera,'skeletal');auditSuite.log('GLB crowd Skeletal LOD audit JSON',JSON.stringify(result));$('message').textContent='LOD esquelético multitud: '+result.samples[0].bonesP50+' → '+result.samples[1].bonesP50+' matrices (mediana).';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('animationPreset').onchange=()=>{engine.animation.preset=$('animationPreset').value;};
    $('meshAudit').onclick=()=>{try{const result=auditMesh();auditSuite.log('Mesh collider CPU audit JSON',JSON.stringify(result));$('message').textContent=`Mesh BVH OK: ${result.candidateTriangles} candidatos de ${result.triangles} triángulos.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('terrainAudit').onclick=()=>{try{const result=auditTerrain();auditSuite.log('Terrain CPU audit JSON',JSON.stringify(result));$('message').textContent=`Terrain OK: ${result.peakHeightfieldBytes} bytes de alturas, ${result.peakImplicitTriangles} triángulos implícitos.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('streamingAudit').onclick=()=>{try{const result=auditStreaming();auditSuite.log('Physics streaming CPU audit JSON',JSON.stringify(result));$('message').textContent=`Streaming OK: ${result.peakResidentChunks} regiones residentes de ${result.virtualChunks} virtuales.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('jointAudit').onclick=()=>{try{const result=auditJoints();auditSuite.log('Joint physics CPU audit JSON',JSON.stringify(result));$('message').textContent=`Joints OK: error ${(result.maxDistanceError*1000).toFixed(3)} mm · ${result.ticks} ticks.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('hingeAudit').onclick=()=>{try{const result=auditHinge();auditSuite.log('Hinge physics CPU audit JSON',JSON.stringify(result));$('message').textContent=`Bisagra OK: error eje ${(result.maxAxisError*180/Math.PI).toFixed(3)}° · anclaje ${(result.maxAnchorError*1000).toFixed(3)} mm.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('anchorJointAudit').onclick=()=>{try{const result=auditAnchorJoints();auditSuite.log('Anchor joint CPU audit JSON',JSON.stringify(result));$('message').textContent=`Anclajes OK: error ${(result.maxAnchorError*1000).toFixed(3)} mm · resorte ${(result.finalSpringError*1000).toFixed(3)} mm.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('orientedAudit').onclick=()=>{try{const result=auditOriented();auditSuite.log('Oriented collider CPU audit JSON',JSON.stringify(result));$('message').textContent=`OBB y convex OK: ${result.groundedTicks} ticks en rampa · ${result.convexPlanes} planos.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('compoundAudit').onclick=()=>{try{const result=auditCompound();auditSuite.log('Compound collider CPU audit JSON',JSON.stringify(result));$('message').textContent=`Compound: ${result.sharedInstances} instancias · ${result.uniqueArchAssets} asset compartido · huecos correctos.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('dynamicAudit').onclick=()=>{try{const result=auditDynamics();auditSuite.log('Dynamic physics CPU audit JSON',JSON.stringify(result));$('message').textContent=`Solver: ${result.stackBodies} cajas · ${result.maxPairs} pares · P95 ${result.cpuStepP95Ms.toFixed(3)} ms.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    $('physicsAudit').onclick=()=>{try{const result=auditPhysics();auditSuite.log('Physics CPU audit JSON',JSON.stringify(result));$('message').textContent=`Físicas OK: ${result.staticColliders} colliders, máximo ${result.maxNarrowTestsPerTick} pruebas estrechas por tick.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}};
    engine.frameSystems.add(()=>{if(!physicsLab)return;for(const {anchor,bob,rod} of [physicsLab.pendulum,physicsLab.rope,physicsLab.ballJoint,physicsLab.spring,physicsLab.hinge]){const a=anchor.transform.position,b=bob.transform.position,d=Array.from(b,(x,i)=>x-a[i]),len=Math.hypot(...d);if(len>1e-6){rod.transform.setPosition(...Array.from(a,(x,i)=>(x+b[i])*.5)).setScale(rod.transform.scale[0],len,rod.transform.scale[2]).setRotation(Math.asin(d[2]/len),0,-Math.atan2(d[0],d[1]));}}const {player}=physicsLab,p=player.transform.position,c=player.getComponent('character');target.splice(0,3,p[0],p[1]+1,p[2]);moveCamera();$('characterState').textContent=`En suelo: ${c.grounded?'sí':'no'} · flags: ${c.collisionFlags??0} · Y: ${(p[1]-physicsLab.y).toFixed(2)} m · Estado: ${physicsLab.controller.state}${physicsLab.controller.fadeRemaining>0?' (transición)':''}`;});
    engine.fixedSystems.add(() => {
        if(!physicsLab)return;
        let dx = 0, dz = 0;
        if (keys.has('w'))
            dz += 1;
        if (keys.has('s'))
            dz -= 1;
        if (keys.has('a'))
            dx -= 1;
        if (keys.has('d'))
            dx += 1;
        physicsLab.controller.set('moving',!!(dx||dz));if(dx||dz)physicsLab.rig.transform.setRotation(0,Math.atan2(dx,dz),0);engine.physics.setCharacterMove(physicsLab.player,dx,dz);for(const ev of engine.physics.triggerEvents)if(ev.actant===physicsLab.player&&ev.type!=='stay')$('message').textContent=`Trigger: ${ev.type}`;
    });
    function timeOfDay() {
        const hour=Number($('time').value),solar=bakeSun(hour),day=solar.intensity/4;
        sunlight.direction=solar.direction;sunlight.intensity=solar.intensity;sunlight.color=solar.color;
        ambientLight.intensity = .06 + .24 * day;
        r.environment.intensity=Number($('iblStrength').value)*(.045+.955*day);
        r.clearColor = [.008 + .1 * day, .012 + .17 * day, .035 + .3 * day, 1];
        bakedFloor?.sync();
    }
    if(mountain){$('time').value=15.5;$('shadowDistance').max=160;$('shadowDistance').value=100;sunlight.shadowDistance=100;camera.getComponent('camera').far=460;$('cameraFar').value=460;target.splice(0,3,0,terrainSurface(0,-65)+1,-65);az=.13;el=-.055;distance=75;moveCamera();Object.assign(r.fog,fogPreset('global','balanced'),{enabled:true,intensity:.72});mountainInfo=await createMountain(engine,object,sphere,{heightfieldLOD:new URLSearchParams(location.search).get('terrainLOD')==='1',vegetationStreaming:new URLSearchParams(location.search).get('vegetationStreaming')==='1',wind:textureFlags.get('wind')==='1'});mountainInfo.setVegetationDensity(.7);$('fogEnabled').checked=true;$('fogDensity').value=r.fog.density;$('vegetationDensity').value=.7;r.tonemap='agx';$('tone').value='agx';post.bloom.intensity=.06;post.ao.strength=.35;}
    if(lighting){$('time').value=10.5;target.splice(0,3,0,1.1,-1.5);az=.12;el=.28;distance=11.5;moveCamera();r.tonemap='agx';$('tone').value='agx';Object.assign(post.ao,{mode:'horizon',quality:r.resourcePolicy.plan.tier==='small'?'low':'high',radius:1.5,strength:1,preset:'manual'});post.bloom.enabled=false;}
    if(textureFlags.get('aoMode')==='ssao'||textureFlags.get('aoMode')==='horizon')post.ao.mode=textureFlags.get('aoMode');
    timeOfDay();
    $('mountainControls').hidden=!mountain;
    $('lightingGuide').hidden=!(lighting||city);
    if(floorReceiver){bakedFloor=installBakedFloor({renderer:r,actant:floorReceiver,mesh:box,material:floorMaterial,options:floorBakeOptions,scene,config:BAKE_SCENES[scene],preview:$('lightmapPreview'),strength:$('lightmapIntensity'),compatible:()=>Math.abs(Number($('time').value)-BAKE_SCENES[scene].hour)<.001&&Number($('iblStrength').value)===1&&$('ibl').checked&&!engine.weather.enabled&&!r.environment.dominantSource&&r.environment.source===proceduralSky,message:$('lightmapState'),format:textureFlags.get('lightmapFormat')==='rgba16float'?'rgba16float':'auto'});
        $('lightmapPreview').checked=textureFlags.get('lightmaps')!=='0';const strength=textureFlags.get('lightmapStrength');if(strength!==null&&strength.trim()!==''&&Number.isFinite(Number(strength))&&Number(strength)>=0&&Number(strength)<=2)$('lightmapIntensity').value=strength;else if(textureFlags.get('lightmaps')==='1')$('lightmapIntensity').value='1';await bakedFloor.apply();}

    function syncFog(){const f=r.fog;$('fogMode').value=f.mode;$('fogPreset').value=f.preset;$('fogDensity').value=f.density;$('fogStrength').value=f.intensity;$('fogStart').value=f.start;$('fogEnd').value=f.end;$('fogManual').hidden=f.preset!=='manual';$('fogDistanceFields').hidden=f.mode!=='distance';$('fogDensityField').hidden=f.mode==='distance';}
    $('cameraFar').onchange=$('cameraFar').oninput=e=>{const far=Number(e.target.value);if(far>=20)camera.getComponent('camera').far=far;};
    $('fogEnabled').onchange=e=>r.fog.enabled=e.target.checked;
    $('fogStrength').oninput=e=>r.fog.intensity=Number(e.target.value);
    $('fogDensity').oninput=e=>r.fog.density=Number(e.target.value);
    $('fogStart').oninput=e=>r.fog.start=Number(e.target.value);
    $('fogEnd').oninput=e=>r.fog.end=Number(e.target.value);
    $('fogMode').onchange=e=>{const intensity=r.fog.intensity;Object.assign(r.fog,fogPreset(e.target.value,r.fog.preset==='manual'?'balanced':r.fog.preset),{intensity});syncFog();};
    $('fogPreset').onchange=e=>{const v=e.target.value;if(v==='manual')r.fog.preset=v;else {const intensity=r.fog.intensity;Object.assign(r.fog,fogPreset(r.fog.mode,v),{intensity});}syncFog();};
    syncFog();
    $('terrainDetailPreset').onchange=e=>{try{mountainInfo?.setDetailPreset(e.target.value);}catch(err){$('message').textContent=err.message;}};
    $('vegetationDensity').oninput=e=>mountainInfo?.setVegetationDensity(e.target.value);
    $('vegetationPreset').onchange=e=>{const v=e.target.value;if(v!=='manual'){$('vegetationDensity').value=v==='performance'?.25:v==='realistic'?1:.7;mountainInfo?.setVegetationDensity($('vegetationDensity').value);}};
    $('staticStreamingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditStaticStreaming(r);auditSuite.log('Static GLB streaming GPU allocation audit JSON',JSON.stringify(result));$('message').textContent='Streaming GLB estático: partición y residencia verificadas.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('deviceLifecycleAudit').onclick=async()=>{
        // Separate device and canvas: never destroy the live demo's GPU.
        const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
        const probe=await xactoraengine.create(canvas,{quality:'manual'}),errors=[];
        probe.onError=error=>errors.push(error.message);
        try{
            const smoke=await auditRuntimeSmoke(probe);await probe.device.queue.onSubmittedWorkDone();
            if(errors.length)throw Error('Runtime smoke GPU error: '+errors.join('; '));
            auditSuite.log('Runtime game smoke GPU audit JSON',JSON.stringify(smoke));
            const before=probe.renderer.resources.report();
            probe.startPreview();probe.device.destroy();await probe.device.lost;
            let rejected=false;try{probe.startPreview();}catch(error){rejected=error===probe.deviceLoss;}
            if(probe.running||!rejected||errors.length!==1||!probe.deviceLoss)throw Error('GPU lifecycle loss contract failed');
            const a=probe.dispose(),b=probe.dispose();if(a!==b)throw Error('GPU lifecycle concurrent disposal mismatch');await a;
            const after=probe.renderer.resources.report();if(after.allocatedBytes!==0||after.resources!==0)throw Error('GPU lifecycle tracked resource leak');
            auditSuite.log('GPU lifecycle audit JSON',JSON.stringify({mode:'isolated native GPU device, explicit destroy/lost',beforeBytes:before.allocatedBytes,afterBytes:after.allocatedBytes,beforeResources:before.resources,afterResources:after.resources,restartRejected:rejected,errorNotifications:errors.length,sharedDisposal:a===b}));
        }finally{await probe.dispose();}
    };
    $('frameTimingAudit').onclick=()=>{try{const result=auditFrameTiming();auditSuite.log('Frame timing CPU audit JSON',JSON.stringify(result));$('message').textContent='Reloj de animación independiente de FPS: OK';}catch(e){auditSuite.error(e);$('message').textContent=String(e.message??e);}};
    $('terrainLODAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditTerrainLOD(r,objects);auditSuite.log('Terrain LOD allocation audit JSON',JSON.stringify(result));$('message').textContent=result.supported?'Terrain LOD: '+result.triangleReductionPercent.toFixed(2)+'% menos triángulos en fixture':'Terreno exacto: fallback sin Worker';}catch(e){auditSuite.error(e);$('message').textContent=String(e.message??e);}finally{if(running)startReferenceLoop.call(engine);}};
    $('simplifiedStreamingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditSimplifiedStreaming(r);auditSuite.log('Simplified HLOD GPU allocation audit JSON',JSON.stringify(result));$('message').textContent=result.supported?'HLOD simplificado y SSE: OK':'HLOD exacto: fallback sin Worker';}catch(e){auditSuite.error(e);$('message').textContent=String(e.message??e);}finally{if(running)startReferenceLoop.call(engine);}};
    $('hierarchicalStreamingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditHierarchicalStreaming(r);auditSuite.log('Hierarchical world streaming GPU allocation audit JSON',JSON.stringify(result));$('message').textContent='HLOD y prioridad de streaming: OK';}catch(e){auditSuite.error(e);$('message').textContent=String(e.message??e);}finally{if(running)startReferenceLoop.call(engine);}};
    $('asyncStreamingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditAsyncStreaming(engine,camera,objects);auditSuite.log('Async visual streaming GPU audit JSON',JSON.stringify(result));$('message').textContent=result.workerSupported?'Streaming visual: Workers y liberación verificados.':'Streaming visual: fallback síncrono verificado (Workers no disponibles).';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('visualStreamingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditVisualStreaming(engine,camera,objects);auditSuite.log('Visual streaming GPU audit JSON',JSON.stringify(result));$('message').textContent=`Streaming visual: ${result.peakResidentChunks} regiones de ${result.virtualChunks}, recursos liberados.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('windAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditWind(engine,camera,box,objects);auditSuite.log('Wind deformation GPU audit JSON',JSON.stringify(result));$('message').textContent='Viento GPU: HDR, zonas, Hi-Z y caché de sombras verificados.';}catch(e){auditSuite.error(e);$('message').textContent=String(e.message??e);}finally{if(running)startReferenceLoop.call(engine);}};
    for(const [id,label,fn,mode] of [['orderedVisibilityAudit','Ordered visibility GPU audit JSON',auditOrderedVisibility,null],['lightmapLODAudit','Lightmap LOD GPU audit JSON',auditLightmapLOD,null],['automaticUV2Audit','Automatic UV2 GPU audit JSON',auditAutomaticUV2,null],['receiverAtlasAudit','Receiver atlas GPU audit JSON',auditReceiverAtlas,null],['receiverPagesAudit','Receiver pages GPU audit JSON',auditReceiverPages,null],['staticGLBTransportAudit','Static GLB transport GPU audit JSON',auditStaticGLBTransport,null],['affineReceiverAtlasAudit','Affine receiver atlas GPU audit JSON',auditAffineReceiverAtlas,null],['staticShadowMaskAudit','Static shadow mask GPU audit JSON',auditStaticShadowMask,null],['mixedShadowMaskAudit','Mixed shadow mask GPU audit JSON',auditMixedShadowMask,null],['meshUV2BakeAudit','Mesh UV2 bake GPU audit JSON',auditMeshUV2Bake,null],['orientedBakeAudit','Oriented bake GPU audit JSON',auditOrientedBake,null],['multiBounceAudit','Multi-bounce radiosity GPU audit JSON',auditOrientedBake,'multi'],['directBakeAudit','Direct bake GPU audit JSON',auditDirectBake,'direct'],['bakedShadowAudit','Baked shadow GPU audit JSON',auditDirectBake,'shadow'],['dynamicBakeAudit','Dynamic bake GPU audit JSON',auditDirectBake,'dynamic'],['lightProbeAudit','Light probe SH GPU audit JSON',auditLocalProbe,'diffuse'],['reflectionProbeAudit','Reflection probe GPU audit JSON',auditLocalProbe,'reflection']]){
        $(id).onclick=async()=>{const running=engine.running;engine.stop();try{auditSuite.log(label,JSON.stringify(await fn(engine,camera,mode)));$('message').textContent=label+' OK';}catch(error){auditSuite.error(error);$('message').textContent=error.message;}finally{if(running)startReferenceLoop.call(engine);}};
    }
    $('lightmapAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditLightmaps(engine,camera);result.bakedScene=await bakedFloor?.compare(camera)??null;auditSuite.log('Lightmap GPU audit JSON',JSON.stringify(result));auditSuite.log('Regional lightmap GPU audit JSON',JSON.stringify(result.regionalLightmaps));auditSuite.log('Regional native HDR GPU audit JSON',JSON.stringify(result.regionalNativeHDR));$('message').textContent='Lightmaps HDR: irradiancia, atlas, UV2 y fallback verificados.';}catch(error){auditSuite.error(error);$('message').textContent=error.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('particleAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditParticles(engine,camera,box,objects);auditSuite.log('Snowfall GPU audit JSON',JSON.stringify(result.snow));auditSuite.log('Particles GPU audit JSON',JSON.stringify(result));$('message').textContent='Partículas GPU: fase, viento, profundidad y liberación verificadas.';}catch(e){auditSuite.error(e);$('message').textContent=e.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('floatingOriginAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditFloatingOrigin(r,objects);auditSuite.log('Floating origin CPU and allocation audit JSON',JSON.stringify(result));$('message').textContent='Floating Origin: posición global, física y chunks preservados.';}catch(e){auditSuite.error(e);$('message').textContent=e.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('vegetationStreamingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditVegetationStreaming(engine,camera,objects);auditSuite.log('Vegetation streaming GPU audit JSON',JSON.stringify(result));$('message').textContent='Vegetación: mallas compartidas y retorno determinista OK.';}catch(e){auditSuite.error(e);$('message').textContent=e.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('mountainAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const geometry=await r.captureGeometryNow(camera);const stream=engine.physics.streaming;stream.update();stream.update();const pos=camera.transform.position,expected=terrainSurface(pos[0],pos[2]),hit=engine.physics.raycast([pos[0],expected+500,pos[2]],[0,-1,0],{maxDistance:1000});const result={...mountainInfo,scene,geometry,gpu:r.stats.gpuMs??null,physics:stream.report(),visualStreaming:engine.visualStreaming.report(),expectedHeight:expected,hitHeight:hit?expected+500-hit.distance:null};if(!hit||Math.abs(result.hitHeight-expected)>.005)throw Error('Mountain height mismatch or missing region: '+JSON.stringify(result));auditSuite.log('Mountain audit JSON',JSON.stringify(result));$('message').textContent='Montaña: '+result.tiles+' tiles · '+result.vegetation+' grupos de pasto · '+result.physics.heightfields+' heightfields.';}catch(e){auditSuite.error(e);$('message').textContent=e.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('workerMeshAudit').onclick=async()=>{try{const result=await auditMeshWorker();auditSuite.log('Mesh worker CPU audit JSON',JSON.stringify(result));$('message').textContent='BVH Worker OK';}catch(e){auditSuite.error(e);$('message').textContent=e.message;}};
    $('gpuProfiler').onchange=e=>{r.profiler.interval=e.target.checked?600:0;};
    $('ibl').onchange=e=>{r.environment.enabled=e.target.checked;bakedFloor?.sync();};
    $('sky').onchange=e=>r.environment.background=e.target.checked;
    $('iblStrength').oninput=timeOfDay;
    $('resetHDR').onclick=()=>{r.environment.useProcedural();bakedFloor?.sync();$('message').textContent='Cielo procedural restaurado';};
    $('hdrFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const h=decodeHDR(await file.arrayBuffer());r.environment.setHDR(h.width,h.height,h.pixels);r.environment.enabled=true;$('ibl').checked=true;bakedFloor?.sync();$('message').textContent=`HDRI cargado: ${h.width}×${h.height}`;}catch(err){$('message').textContent=err.message;}};
    $('fps').onchange = e => engine.setFPS(Number(e.target.value));
    $('scale').onchange = e => r.setResolutionScale(Number(e.target.value));
    function syncQualityControls(){const p=r.resourcePolicy.report();$('qualityProfile').value=p.profile;$('adaptive').checked=engine.quality.enabled;$('adaptiveTarget').value=String(engine.quality.targetFPS);$('animationPreset').value=engine.animation.preset;$('lodProfile').value=r.lod.profile;$('lodMode').value=r.lod.mode;const value=String(r.textureManager.budgetBytes/1048576),select=$('textureBudget');if(![...select.options].some(o=>o.value===value))select.add(new Option(value+' MiB (perfil)',value));select.value=value;}
    $('qualityProfile').onchange=()=>{engine.setQuality($('qualityProfile').value);syncQualityControls();$('message').textContent='Perfil global aplicado';};
    $('resourceAudit').onclick=()=>{const p=r.resourcePolicy.report();auditSuite.log('Resource policy audit JSON',JSON.stringify({...p,textureActualBudget:r.textureManager.budgetBytes,textureResidentBytes:r.textureManager.bytes,skinLODBytes:r.skinning.lodAssetBytes,adaptive:engine.quality.report(),animationPreset:engine.animation.preset,lodProfile:r.lod.profile}));$('message').textContent='Presupuesto global y reservas LOD en consola.';};
    syncQualityControls();
    function configureQuality(){engine.quality.configure({enabled:$('adaptive').checked,targetFPS:Number($('adaptiveTarget').value)});}
    $('adaptive').onchange=configureQuality;$('adaptiveTarget').onchange=configureQuality;
    $('adaptiveAudit').onclick=()=>{
        const policy=new QualityPolicy(),events=[];let now=0;
        const feed=(ms,count)=>{for(let i=0;i<count;i++){now+=600;const event=policy.observe({ms,budget:1000/60,now});if(event)events.push(event);}};
        feed(25,30);const overloadedLevel=policy.level;feed(4,80);const recoveredLevel=policy.level;
        const result={simulation:true,overloadedLevel,recoveredLevel,events,live:engine.quality.report()};
        auditSuite.log('Adaptive quality audit JSON',JSON.stringify(result));
        if(overloadedLevel!==4||recoveredLevel!==0)throw Error('Adaptive quality simulation mismatch');
        $('message').textContent=overloadedLevel===4&&recoveredLevel===0?'Política CPU OK: reduce y recupera calidad. Activá calidad automática para medir el equipo.':'Error en simulación de calidad';
    };
    $('tone').onchange = e => r.tonemap = e.target.value;
    $('exposure').oninput = e => r.exposure = Number(e.target.value);
    const postFields=[
        ['postEnabled',post,'enabled','checked'],['ssao',post.ao,'enabled','checked'],['aoMode',post.ao,'mode','value'],['aoQuality',post.ao,'quality','value'],['aoRadius',post.ao,'radius','number'],['aoStrength',post.ao,'strength','number'],
        ['bloom',post.bloom,'enabled','checked'],['bloomMode',post.bloom,'mode','value'],['bloomQuality',post.bloom,'quality','value'],['bloomThreshold',post.bloom,'threshold','number'],['bloomStrength',post.bloom,'intensity','number'],['bloomRadius',post.bloom,'radius','number'],
        ['streak',post.streak,'enabled','checked'],['streakStrength',post.streak,'intensity','number'],['streakLength',post.streak,'length','number'],['streakQuality',post.streak,'quality','value'],['streakThreshold',post.streak,'threshold','number'],
        ['flare',post.flare,'enabled','checked'],['flareStrength',post.flare,'intensity','number'],['flareHDR',post.flare,'hdr','checked'],['vignette',post.vignette,'enabled','checked'],['vignetteStrength',post.vignette,'intensity','number'],
        ['autoExposure',post.autoExposure,'enabled','checked'],['adaptComp',post.autoExposure,'compensation','number'],['adaptMin',post.autoExposure,'min','number'],['adaptMax',post.autoExposure,'max','number'],['adaptUp',post.autoExposure,'speedUp','number'],['adaptDown',post.autoExposure,'speedDown','number'],
        ['grading',post.grading,'enabled','checked'],['gradingStrength',post.grading,'intensity','number'],['gradingContrast',post.grading,'contrast','number'],['gradingSaturation',post.grading,'saturation','number'],['lut',post.lut,'enabled','checked'],['lutStrength',post.lut,'intensity','number'],['lutResolution',post.lut,'resolution','number'],['aa',post.aa,'enabled','checked'],['aaStrength',post.aa,'intensity','number'],['aaQuality',post.aa,'quality','value'],['sharpen',post.sharpen,'enabled','checked'],['sharpenStrength',post.sharpen,'intensity','number'],['postDebug',post,'debug','value']];
    const postEffects={ssao:'ao',bloom:'bloom',streak:'streak',flare:'flare',vignette:'vignette',autoExposure:'autoExposure',grading:'grading',lut:'lut',aa:'aa',sharpen:'sharpen'};
    function syncPostUI(){
        for(const [id,obj,key,kind] of postFields)$(id)[kind==='checked'?'checked':'value']=obj[key];
        for(const [id,key] of Object.entries(postEffects)){$(id+'Preset').value=post[key].preset;$(id+'Manual').hidden=post[key].preset!=='manual';}
        const presets=new Set(Object.values(postEffects).map(key=>post[key].preset));$('postPreset').value=presets.size===1?[...presets][0]:'manual';
    }
    for(const [id,obj,key,kind] of postFields){
        $(id).onchange=e=>{obj[key]=kind==='number'?Number(e.target.value):e.target[kind];};
        if(kind==='number')$(id).oninput=$(id).onchange;
    }
    $('postPreset').onchange=e=>{post.preset(e.target.value);syncPostUI();};
    for(const [id,key] of Object.entries(postEffects))$(id+'Preset').onchange=e=>{post.preset(e.target.value,key);syncPostUI();};
    $('lutLook').onchange=e=>{try{post.lut.setLook(e.target.value);post.lut.enabled=true;syncPostUI();}catch(err){$('message').textContent=err.message;}};
    $('lutFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>24*1024*1024)throw Error('LUT demasiado grande');const lut=post.lut.loadCube(await file.text());post.lut.enabled=true;$('lutLook').querySelector('option[value="custom"]').disabled=false;$('lutLook').value='custom';syncPostUI();$('message').textContent=`LUT cargada: ${lut.title}, ${lut.size}³`; }catch(err){$('message').textContent=err.message;}finally{e.target.value='';}};
    syncPostUI();
    $('time').oninput = timeOfDay;
    $('lod').onchange=e=>r.lod.enabled=e.target.checked;
    $('impostors').onchange=e=>r.impostors.enabled=e.target.checked;
    function applyLOD(){try{r.lod.configure({mode:$('lodMode').value,profile:$('lodProfile').value,thresholds:['lod1','lod2','lod3'].map(id=>Number($(id).value)),impostor:Number($('impostorThreshold').value)});$('lodManual').hidden=r.lod.mode!=='manual';$('lodProfile').disabled=r.lod.mode==='manual';$('message').textContent='Configuración LOD aplicada.';}catch(e){$('message').textContent=e.message;}}
    $('lodMode').onchange=applyLOD;$('lodProfile').onchange=applyLOD;$('applyLOD').onclick=applyLOD;
    function debugLOD(enabled){r.lod.debug=enabled;$('lodDebug').checked=enabled;$('lodLegend').hidden=!enabled;}
    $('lodDebug').onchange=e=>debugLOD(e.target.checked);
    // Dedicated scene, with equal-size spheres at depths chosen from the active policy.
    // It is opt-in and does not affect the city or its audit counts after closing.
    let showcase=null;
    function closeShowcase(){
        if(!showcase)return;
        for(const e of showcase.entities)e.destroy();
        engine.camera=camera;debugLOD(showcase.debug);showcase=null;
        $('lodShowcase').textContent='Vista de prueba LOD';
    }
    $('lodShowcase').onclick=async()=>{
        const button=$('lodShowcase');button.disabled=true;
        try{
            if(showcase){closeShowcase();return;}
            if(!r.lod.enabled)throw Error('Activá GPU LOD antes de abrir la vista de prueba');await sphere.lodReady;if(!sphere.lod)throw Error('LOD aún no disponible');
            r.resize();r.impostors.request(sphere,metal);const key=r.impostors.key(sphere,metal);for(let i=0;i<100&&!r.impostors.records.has(key)&&r.impostors.pending.size;i++)r.impostors.tick();
            const spec=r.impostors.spec({mesh:sphere,material:metal})??sphere.lod,t=r.lod.effectiveThresholds(spec),diameters=[Math.max(90,t[0]*1.5),...t.map((v,i)=>i===t.length-1?v*.65:(v+t[i+1])*.5)];
            const entities=[],fov=60,cam=engine.createActant('LOD showcase camera');entities.push(cam);cam.transform.setPosition(0,10000,0);const depths=diameters.map(d=>transitionDepth(1,r.height,fov,d));cam.addComponent('camera',{target:[0,10000,-1],fov,near:.1,far:Math.max(1000,...depths.map(d=>d*2))});
            for(let i=0;i<depths.length;i++){const z=depths[i],ndc=-.75+1.5*i/Math.max(1,depths.length-1),x=ndc*z*Math.tan(Math.PI/6)*r.width/r.height;const e=object(i===depths.length-1&&spec.impostor?'Impostor':'LOD '+i,sphere,metal,[x,10000,-z],[2,2,2]);e.updateComponent('render',{castShadows:false});entities.push(e);}
            showcase={entities,debug:r.lod.debug};engine.camera=cam;debugLOD(true);button.textContent='Volver a ciudad';$('message').textContent='Vista de LOD: de izquierda a derecha, cada nivel. El último impostor es rojo si está disponible. No es una prueba de FPS; para recalcular tras cambiar la configuración, cerrá y volvé a abrir la vista.';
        }catch(e){$('message').textContent=e.message;auditSuite.error(e);}finally{button.disabled=false;}
    };
    $('impostorAudit').onclick=async()=>{
        const button=$('impostorAudit');button.disabled=true;
        const saved={running:engine.running,lod:r.lod.enabled,enabled:r.impostors.enabled,threshold:r.impostors.threshold,occlusion:r.occlusion.enabled,shadows:r.shadows.enabled,culling:r.culling,background:r.environment.background,policy:{mode:r.lod.mode,profile:r.lod.profile},debug:r.lod.debug};
        engine.stop();let test,cam;try{
            r.lod.configure({mode:'auto',profile:'balanced'});r.lod.debug=false;
            await sphere.lodReady;r.lod.enabled=true;r.impostors.enabled=true;r.impostors.threshold=12;r.shadows.enabled=false;r.occlusion.enabled=false;r.culling=true;r.environment.background=false;
            test=object('Impostor audit',sphere,metal,[0,10000,0],[2,2,2]);test.updateComponent('render',{castShadows:false});
            cam=engine.createActant('Impostor audit camera');cam.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:1000});r.resize();
            r.impostors.request(sphere,metal);const key=r.impostors.key(sphere,metal);
            for(let i=0;i<100&&!r.impostors.records.has(key);i++)r.impostors.tick();
            if(!r.impostors.records.has(key))throw Error(r.impostors.error||'Impostor no generado');
            const spec=r.impostors.spec({mesh:sphere,material:metal});const threshold=r.lod.effectiveThresholds(spec).at(-1);const samples=[],distance=transitionDepth(1,r.height,60,threshold*.65);cam.getComponent('camera').far=Math.max(1000,distance*2);
            for(const direction of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){
                cam.transform.setPosition(direction[0]*distance,10000+direction[1]*distance,direction[2]*distance);
                test.setEnabled(false);r.render(cam);const background=await r.readHDR();test.setEnabled(true);
                const proxy=await r.captureGeometryNow(cam),pixels=await r.readHDR();let covered=0;
                for(let i=0;i<pixels.length;i+=4)if(pixels[i]!==background[i]||pixels[i+1]!==background[i+1]||pixels[i+2]!==background[i+2])covered++;
                if(proxy.visibleInstances!==1||proxy.impostorInstances!==1||proxy.submittedTriangles!==2||covered===0)throw Error('Impostor: selección o cobertura incorrecta '+direction.join(',')+' '+JSON.stringify({proxy,covered,threshold,distance}));
                test.updateComponent('render',{impostor:false});const mesh=await r.captureGeometryNow(cam);test.updateComponent('render',{impostor:true});
                if(mesh.impostorInstances!==0||mesh.visibleInstances!==1||mesh.submittedTriangles<=2)throw Error('Impostor: fallback incorrecto');
                samples.push({direction,coveredPixels:covered,impostorTriangles:proxy.submittedTriangles,meshTriangles:mesh.submittedTriangles});
            }
            const result={...r.impostors.stats(),samples};auditSuite.log('Impostor GPU audit JSON',JSON.stringify(result));$('message').textContent='Impostores GPU OK: seis vistas, 2 triángulos por instancia.';
        }catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{test?.destroy();cam?.destroy();r.lod.enabled=saved.lod;r.impostors.enabled=saved.enabled;r.impostors.threshold=saved.threshold;r.occlusion.enabled=saved.occlusion;r.shadows.enabled=saved.shadows;r.culling=saved.culling;r.environment.background=saved.background;r.lod.configure(saved.policy);r.lod.debug=saved.debug;button.disabled=false;if(saved.running)startReferenceLoop.call(engine);}
    };
    let importedModel=null,importedModelInfo=null;
    $('glbCrowdPreview').onclick=()=>{if(crowdPreview){closeCrowd();return;}try{if(!importedModel)throw Error('Importá un GLB primero');crowdPreview=createGLBCrowd(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,{fixedRate:false});engine.camera=crowdPreview.camera;engine.animation.update(0,engine.camera);r.render(engine.camera);auditSuite.log('GLB crowd preview JSON',JSON.stringify(glbCrowdReport(engine,crowdPreview)));$('glbCrowdPreview').textContent='Volver al personaje';$('message').textContent='Multitud GLB: assets compartidos, 4 fases, sin físicas ni sombras individuales.';}catch(err){closeCrowd();auditSuite.error(err);$('message').textContent=err.message;}};
    $('morphLODEnabled').onchange=e=>{r.skinning.morphLODEnabled=e.target.checked;};
    $('morphLODAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditMorphLOD(engine,camera,metal);auditSuite.log('Morph LOD GPU audit JSON',JSON.stringify(result));$('message').textContent='Morph LOD: '+result.slotReductionPercent+'% menos buffers en la prueba distante.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbCrowdMorphLODAudit').onclick=async()=>{const running=engine.running;engine.stop();try{if(!importedModel)throw Error('Importá un GLB primero');const result=await auditGLBCrowdMorphLOD(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,camera);auditSuite.log('GLB crowd Morph LOD GPU audit JSON',JSON.stringify(result));$('message').textContent='Morph LOD multitud: '+result.samples[1].suppressedMeshesP50+' mallas simplificadas (mediana).';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbCrowdTransparencyAudit').onclick=async()=>{const running=engine.running;engine.stop();try{if(!importedModel)throw Error('Importá un GLB primero');const result=await auditGLBCrowdMorphLOD(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,camera,'transparent');auditSuite.log('GLB crowd transparency GPU audit JSON',JSON.stringify(result));$('message').textContent='Transparencias: '+result.samples[0].transparentBatches+' → '+result.samples[1].transparentBatches+' grupos; '+result.samples[0].transparentDraws+' → '+result.samples[1].transparentDraws+' draws; diferencia HDR máxima '+result.pixelComparison.maxCodeDelta+'.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('skinCullingEnabled').onchange=e=>{r.skinning.cullingEnabled=e.target.checked;};
    $('cpuAnimationCullingEnabled').onchange=e=>{engine.animation.cpuCullingEnabled=e.target.checked;};
    $('animationWallAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditAnimationWall(engine,camera,metal);auditSuite.log('Animation wall and temporal LOD GPU audit JSON',JSON.stringify(result));$('message').textContent='Movimiento y reentrada animada verificados.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('cpuAnimationCullingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditCPUAnimationCulling(engine,camera,metal);auditSuite.log('CPU animation culling audit JSON',JSON.stringify(result));$('message').textContent='CPU Animation Culling: poses diferidas y reentrada verificadas.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbCrowdCPUCullingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{if(!importedModel)throw Error('Importá un GLB primero');const result=await auditGLBCrowdMorphLOD(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,camera,'cpu');auditSuite.log('GLB crowd CPU culling audit JSON',JSON.stringify(result));$('message').textContent='Comparación de descarte CPU GLB terminada.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('skinCullingAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditSkinCulling(engine,camera,metal);auditSuite.log('Animation culling GPU audit JSON',JSON.stringify(result));$('message').textContent='Animation Culling: '+result.culledMeshes+' mallas descartadas; reentrada correcta.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('skinLODEnabled').onchange=e=>{r.skinning.lodEnabled=e.target.checked;};
    $('skinLODAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditSkinLOD(engine,camera,metal);auditSuite.log('Animated LOD GPU audit JSON',JSON.stringify(result));$('message').textContent='LOD animado OK: '+result.levels.join(' → ')+' triángulos.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbCrowdLODAudit').onclick=async()=>{const running=engine.running;engine.stop();try{if(!importedModel)throw Error('Importá un GLB primero');const result=await auditGLBCrowdLOD(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,camera);auditSuite.log('GLB crowd LOD GPU audit JSON',JSON.stringify(result));$('message').textContent='LOD multitud GLB: '+result.triangleReductionPercent.toFixed(2)+'% menos triángulos; lejos: '+result.farTriangleReductionPercent.toFixed(2)+'%.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbInstanceAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditGLBInstances(engine,camera);auditSuite.log('GLB instances GPU audit JSON',JSON.stringify(result));$('message').textContent='Instancias GLB OK: assets, morphs independientes y liberación.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};

    function updateMorphControls(rebuild=false){const nodes=$('glbMorphNode'),targets=$('glbMorphTarget'),weight=$('glbMorphWeight'),reset=$('glbMorphReset');if(rebuild){nodes.replaceChildren(...(importedModel?.morphs.length?importedModel.morphs.map(m=>new Option(m.name,String(m.node))):[new Option('Sin morphs','')]));refreshMorphTargets();}const disabled=!importedModel?.morphs.length;for(const e of [nodes,targets,weight,reset])e.disabled=disabled;}
    function refreshMorphTargets(){const morph=importedModel?.morphs.find(m=>m.node===Number($('glbMorphNode').value));$('glbMorphTarget').replaceChildren(...(morph?morph.targets.map((t,i)=>new Option(t,String(i))):[new Option('Sin morphs','')]));refreshMorphWeight();}
    function refreshMorphWeight(){if(importedModel?.morphs.length)$('glbMorphWeight').value=importedModel.getMorphWeights(Number($('glbMorphNode').value))[Number($('glbMorphTarget').value)]??0;}
    $('glbMorphNode').onchange=refreshMorphTargets;$('glbMorphTarget').onchange=refreshMorphWeight;
    $('glbMorphWeight').oninput=()=>{if(!importedModel?.morphs.length)return;const node=Number($('glbMorphNode').value),weights=importedModel.getMorphWeights(node);weights[Number($('glbMorphTarget').value)]=Number($('glbMorphWeight').value);importedModel.setMorphWeights(node,weights);};
    $('glbMorphReset').onclick=()=>{if(!importedModel?.morphs.length)return;importedModel.resetMorphWeights(Number($('glbMorphNode').value));refreshMorphWeight();};

    function clearImportedModel(){importedModel?.destroy();importedModel=null;importedModelInfo=null;$('glbAnimation').replaceChildren(new Option('Sin animaciones',''));$('glbAnimation').disabled=true;updateMorphControls(true);}
    async function importModel(input,name){const model=await engine.loadGLB(input,{name});clearImportedModel();importedModel=model;const pos=mountain?[target[0],terrainSurface(target[0],target[2]),target[2]]:city?[0,1,0]:[-1.5,0,1];model.root.transform.setPosition(...pos);const select=$('glbAnimation');select.replaceChildren(...(model.animations.length?model.animations.map((a,i)=>new Option(a.name,String(i))):[new Option('Sin animaciones','')]));select.disabled=!model.animations.length;updateMorphControls(true);$('message').textContent=`GLB: ${model.meshes.length} mallas · ${model.animators.length} animadores · ${model.animations.length} clips. ${model.warnings.join(' · ')}`;const levels=await model.lodReady;importedModelInfo={file:name,importPerformance:model.importPerformance,compatibility:model.compatibility,streaming:model.streaming,meshes:model.meshes.length,animators:model.animators.length,animations:model.animations,morphNodes:model.morphs.map(m=>({node:m.node,name:m.name,targets:m.targets.length})),morphBufferBytes:[...new Set(model.meshes.map(m=>m.skinAsset?.morphBuffer).filter(Boolean))].reduce((n,b)=>n+b.size,0),lods:levels.map(l=>l.length),skinLOD:model.meshes.map(m=>m.skinAsset?[m.skinAsset.indexCount/3,...(m.skinAsset.levels??[]).map(l=>l.indexCount/3)]:[]),skinPaletteJoints:model.meshes.map(m=>m.skinAsset?{skeletonJoints:m.skinAsset.skeleton.jointCount,levels:[m.skinAsset,...(m.skinAsset.levels??[])].map(a=>a.paletteLayout?.count??a.skeleton.jointCount)}:null),skinLODDiagnostics:model.meshes.map(m=>m.skinAsset?.lodDiagnostic??null),warnings:model.warnings,errors:model.meshes.map(m=>m.lodError??null)};auditSuite.log('GLB import JSON',JSON.stringify(importedModelInfo));}
    $('glbFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{await importModel(file,file.name);}catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{e.target.value='';}};
    $('glbRetargetFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(!importedModel)throw Error('Importá primero el personaje receptor');const source=await loadGLBAnimationClips(file),added=[],omitted=[];for(const clip of source.clips){const name=file.name.replace(/\.glb$/i,'')+' / '+clip.name;try{const entry=importedModel.addRetargetedAnimation(clip,{name});added.push({index:entry.index,name,...entry.report});}catch(err){omitted.push({name,error:err.message});}}const info={file:file.name,sourceJoints:source.skeleton.jointCount,compatibility:source.compatibility,added,omitted};(importedModelInfo.retargetImports??=[]).push(info);auditSuite.log('GLB retarget import JSON',JSON.stringify(info));if(added.length){const select=$('glbAnimation');select.replaceChildren(...importedModel.animations.map((a,i)=>new Option(a.name,String(i))));select.value=String(added[0].index);importedModel.playAnimation(added[0].index,{fade:.25});}$('message').textContent=`Retarget: ${added.length} clips agregados, ${omitted.length} omitidos. ${omitted[0]?.error??''}`;}catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{e.target.value='';}};
    $('glbSample').onclick=async()=>{try{await importModel(new URL('./assets/animated-robot.glb',import.meta.url),'Animated GLB robot');}catch(err){$('message').textContent=err.message;auditSuite.error(err);}};
    $('glbClear').onclick=()=>clearImportedModel();
    $('glbMorphSample').onclick=async()=>{try{await importModel(new URL('./assets/morph-robot.glb',import.meta.url),'Morph GLB robot');}catch(err){$('message').textContent=err.message;auditSuite.error(err);}};
    $('glbMorphAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditMorphGLB(engine,camera);auditSuite.log('Morph GLB GPU audit JSON',JSON.stringify(result));$('message').textContent=`Morph GPU OK: ${result.targets.length} targets, error ${Math.max(result.animatedError,result.facialError,result.manualError,result.resetError).toExponential(2)}`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};

    $('glbAnimation').onchange=e=>{if(importedModel&&e.target.value!=='')importedModel.playAnimation(Number(e.target.value),{fade:.25});};
    $('retargetAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditRetarget(engine,camera);auditSuite.log('Animation retarget GPU audit JSON',JSON.stringify(result));$('message').textContent=`Retarget GPU: ${result.mappedJoints} huesos, error ${result.maxError.toExponential(2)}.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('blendSpaceAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditBlendSpace(engine,camera);auditSuite.log('Blend space 2D GPU audit JSON',JSON.stringify(result));$('message').textContent='Blend Tree 2D: mezcla direccional verificada.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('graphBlendAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditGraphBlend(engine,camera);auditSuite.log('Unified animation graph GPU audit JSON',JSON.stringify(result));$('message').textContent='Grafo unificado: transiciones árbol/clip verificadas.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('blendTreeAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditBlendTree(engine,camera);auditSuite.log('Blend tree GPU audit JSON',JSON.stringify(result));$('message').textContent='Blend tree: mezcla, fase y compartición verificadas.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('animationStateAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditAnimationStateMachine(engine,camera);auditSuite.log('Animation state machine GPU audit JSON',JSON.stringify(result));$('message').textContent='Máquina de estados: transiciones, triggers y salida verificados.';}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('animationBlendAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditAnimationBlending(engine,camera);auditSuite.log('Animation blending GPU audit JSON',JSON.stringify(result));$('message').textContent=`Blending: error máximo ${result.maxError.toExponential(2)}.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('glbAnimatedAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditAnimatedGLB(engine,camera);auditSuite.log('Animated GLB GPU audit JSON',JSON.stringify(result));$('message').textContent=`GLB animado: ${result.vertices} vértices · error máximo ${Math.max(result.restError,result.animatedError).toExponential(2)}.`;}catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{if(running)startReferenceLoop.call(engine);}};
    $('lodAudit').onclick=async()=>{
        const button=$('lodAudit');button.disabled=true;const saved={running:engine.running,lod:r.lod.enabled,occlusion:r.occlusion.enabled,culling:r.culling,shadows:r.shadows.enabled,impostorThreshold:r.impostors.threshold,policy:{mode:r.lod.mode,profile:r.lod.profile}};engine.stop();let test,cam;
        try{
            r.lod.configure({mode:'auto',profile:'balanced'});await sphere.lodReady;if(!sphere.lod)throw Error(sphere.lodError||'No se generaron niveles');
            test=object('LOD test',sphere,metal,[0,10000,0],[2,2,2]);test.updateComponent('render',{castShadows:false,impostor:false});
            cam=engine.createActant('LOD audit camera');cam.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:1000});r.occlusion.enabled=false;r.culling=true;r.shadows.enabled=false;
            r.impostors.threshold=0.01;
            const result={levels:sphere.lod.meshes.map(m=>m.indexCount/3),thresholds:r.lod.effectiveThresholds(sphere.lod),profile:r.lod.profile,mode:r.lod.mode,samples:[]};
            for(const level of new Set([0,1,sphere.lod.meshes.length-1])){
                const thresholds=result.thresholds,diameter=level===0?thresholds[0]*2:level===thresholds.length?thresholds.at(-1)*.5:(thresholds[level-1]+thresholds[level])/2;
                r.resize();const distance=transitionDepth(1,r.height,60,diameter);cam.getComponent('camera').far=Math.max(1000,distance*2);
                cam.transform.setPosition(0,10000,distance);r.lod.enabled=false;const off=await r.captureGeometryNow(cam);r.lod.enabled=true;const on=await r.captureGeometryNow(cam);
                if(on.visibleInstances!==off.visibleInstances||on.lodInstances.reduce((a,b)=>a+b,0)!==on.visibleInstances||on.submittedTriangles>off.submittedTriangles||on.lodInstances[level]!==1)throw Error(`LOD ${level}: selección o contadores inesperados ${JSON.stringify({off,on,distance,diameter,thresholds})}`);
                result.samples.push({level,distance,off,on});
            }
            auditSuite.log('LOD GPU audit JSON',JSON.stringify(result));$('message').textContent=`LOD GPU OK: ${result.levels.join(' → ')} triángulos por esfera.`;
        }catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{test?.destroy();cam?.destroy();r.lod.enabled=saved.lod;r.occlusion.enabled=saved.occlusion;r.culling=saved.culling;r.shadows.enabled=saved.shadows;r.impostors.threshold=saved.impostorThreshold;r.lod.configure(saved.policy);button.disabled=false;if(saved.running)startReferenceLoop.call(engine);}
    };
    $('cull').onchange = e => r.culling = e.target.checked;
    $('occlusion').onchange = e => r.occlusion.enabled = e.target.checked;
    $('lightCulling').onchange = e => r.lightCulling = e.target.checked;
    $('clustered').onchange=e=>r.clusters.enabled=e.target.checked;
    const stressLights=[];
    function makeStressLights(overlap=false,baseY=0){
        const result=[];
        for(let i=0;i<96;i++){
            const e=engine.createActant('Cluster test light');
            e.transform.setPosition(overlap?0:(i%12-5.5)*5,baseY+3,overlap?0:(Math.floor(i/12)-3.5)*5);
            e.addComponent('light',{type:'point',range:overlap?1000:6,intensity:overlap?.2:15,color:[.25+(i%3===0?.75:0),.25+(i%3===1?.75:0),.25+(i%3===2?.75:0)],castShadows:false});result.push(e);
        }return result;
    }
    $('clusterStress').onchange=e=>{for(const light of stressLights.splice(0))light.destroy();if(e.target.checked)stressLights.push(...makeStressLights());};
    $('geometryMetrics').onchange = e => {r.geometryMetricsInterval=e.target.checked?600:0;if(!e.target.checked)r.geometryMetrics=null;};
    const cascadeControl=$('shadowCascades');
    const requestedCascades=Number(textureFlags.get('shadowCascades')??(r.resourcePolicy.plan.tier==='small'?1:2));
    let legacyDistance=sunlight.shadowDistance;
    let cascadeDistance=Math.min(camera.getComponent('camera').far,mountain?160:city?48:36);
    function setCascades(count,initial=false){
        const previous=sunlight.shadowCascades;
        sunlight.shadowCascades=[1,2,3].includes(count)?count:2;
        cascadeControl.value=String(sunlight.shadowCascades);
        if(initial||((previous===1)!==(sunlight.shadowCascades===1))){sunlight.shadowDistance=sunlight.shadowCascades===1?legacyDistance:cascadeDistance;$('shadowDistance').value=sunlight.shadowDistance;}
    }
    setCascades(requestedCascades,true);cascadeControl.onchange=e=>setCascades(Number(e.target.value));
    $('shadowEnabled').onchange = e => r.shadows.enabled = e.target.checked;
    $('shadowRes').onchange = e => r.shadows.resolution = Number(e.target.value);
    $('shadowDistance').oninput = e => {sunlight.shadowDistance=Number(e.target.value);if(sunlight.shadowCascades===1)legacyDistance=sunlight.shadowDistance;else cascadeDistance=sunlight.shadowDistance;};
    $('shadowSoftness').oninput = e => r.shadows.softness = Number(e.target.value);
    const shadowFilter=$('shadowFilter'),shadowAngle=$('shadowAngle');
    shadowFilter.value=(textureFlags.get('shadowFilter')??'pcf')==='pcss'?'pcss':'pcf';
    const angle=Number(textureFlags.get('shadowAngle')??(lighting ? .27 : 3));
    shadowAngle.value=String(Number.isFinite(angle)?Math.min(12,Math.max(0,angle)):3);
    function applyShadowFilter(){sunlight.shadowFilter=shadowFilter.value;sunlight.shadowAngularRadius=Number(shadowAngle.value);}
    shadowFilter.onchange=applyShadowFilter;shadowAngle.oninput=applyShadowFilter;applyShadowFilter();
    $('shadowStrength').oninput = e => r.shadows.strength = Number(e.target.value);
    $('spotShadows').onchange = e => spot.castShadows = e.target.checked;
    $('pointShadows').onchange = e => point.castShadows = e.target.checked;
    $('shadowCache').onchange = e => r.shadows.cache = e.target.checked;
    $('spawn').onclick = spawn;
    $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    $('ray').onclick = () => {
        const m = camera.transform.update(), o = [m[12], m[13], m[14]], h = engine.physics.raycast(o, target.map((v, i) => v - o[i]));
        $('message').textContent = h ? `Impacto: ${h.actant.name} a ${h.distance.toFixed(2)} m` : 'Sin impacto';
    };
    $('sound').onclick = async () => {
        try {
            const c = await engine.audio.unlock(), buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), a = buffer.getChannelData(0);
            for (let i = 0; i < a.length; i++) {
                const t = i / c.sampleRate;
                a[i] = Math.sin(t * 440 * 2 * Math.PI) * Math.exp(-t * 3) * .5;
            }
            engine.audio.play(light, buffer);
            $('message').textContent = 'Sonido 3D emitido desde la esfera azul';
        }
        catch (err) {
            $('message').textContent = err.message;
        }
    };
    let previous = performance.now(), frames = 0;const hudEnabled=textureFlags.get('hud')!=='0';
    const metricNodes=new Map(), metricsRoot=$('metrics');
    engine.frameSystems.add(() => {
        const now = performance.now();
        if (!hudEnabled || now - previous < 600)
            return;
        const a = {...r.stats,frames:engine.frameCount,frameTimeMs:engine.frameTimeMs,cpuGameMs:engine.cpuGameMs,physics:engine.physics.stats,animation:engine.animation.stats,quality:engine.quality.report(),resourcePolicy:r.resourcePolicy.report(),textures:r.textureManager.report(),memory:{allocatedBytes:r.resources.bytes}}, fps = (a.frames - frames) * 1000 / (now - previous);
        previous = now;
        frames = a.frames;
        const values = [[fps.toFixed(1), 'FPS observados'], [a.instances ?? 0, 'Instancias registradas'], [a.drawCalls ?? 0, 'Draw calls enviados'], [(a.memory.allocatedBytes / 1048576).toFixed(1), 'MiB estimados'], [(a.cpuSubmitMs ?? 0).toFixed(2), 'CPU submit ms'], [`${a.renderWidth ?? 0}×${a.renderHeight ?? 0}`, 'Resolución interna'], [`${a.shadowViews ?? 0} / ${a.shadowCachedViews ?? 0}`, 'Mapas / reutilizados'], [a.shadowDrawCalls ?? 0, 'Draw calls sombras'], [((a.shadowMapBytes ?? 0)/1048576).toFixed(1), 'MiB mapas sombra'], [a.occluders ?? 0,'Oclusores'], [a.hiZMips ?? 0,'Niveles Hi-Z'], [((a.hiZBytes ?? 0)/1048576).toFixed(2),'MiB Hi-Z'], [a.occlusionDrawCalls ?? 0,'Draw calls prepass'], [a.occlusionCached?'Sí':'No','Hi-Z reutilizado']];
        values.push([a.lutSize?`${a.lutSize}³`:'OFF','LUT residente'],[((a.lutBytes??0)/1024).toFixed(1),'KiB LUT'],[a.aaActive?'ON':'OFF','AA espacial'],[a.sharpenActive?'ON':'OFF','Sharpening'],[((a.screenBytes??0)/1048576).toFixed(2),'MiB filtro espacial'],[a.postDrawCalls??0,'Pases post (incl. final)'],[a.postDispatches??0,'Compute post'],[((a.postBytes??0)/1048576).toFixed(3),'MiB post adicionales']);
        if(mountain){const st=engine.physics.streaming.report();values.push([st.residentChunks,'Regiones físicas residentes'],[(st.heightfieldBytes/1024).toFixed(1),'KiB heightfields'],[`${mountainInfo.tiles} / ${mountainInfo.totalTiles}`,'Tiles visuales residentes / total'],[`${mountainInfo.activeVegetation} / ${mountainInfo.vegetation}`,'Grupos de pasto activos / total'],[r.fog.enabled?r.fog.mode:'OFF','Niebla atmosférica'],[mountainInfo.detailResolution+'²','Mapas de detalle'],[(mountainInfo.detailBytes/1048576).toFixed(2),'MiB mapas de detalle']);}
        const anim=a.animation;values.push([anim.animators,'Animadores'],[anim.poseEvaluations,'Poses calculadas / frame'],[anim.sharedHits,'Poses compartidas / frame'],[anim.poseBytes,'Bytes matrices de poses'],[anim.bonesEvaluated,'Huesos recalculados / frame'],[anim.tracksEvaluated,'Canales evaluados / frame'],[anim.skeletalLODActors,'Animadores con LOD esquelético'],[anim.blendingActors,'Animadores en transición'],[(anim.stepMs+anim.deferredMs).toFixed(3),'CPU animación ms (incl. diferida)'],[anim.deferredUnevaluated,'Animadores sin pose evaluada'],[a.skinCPUEarlyRejected??0,'Mallas descartadas antes de pose'],[a.skinWallRejected??0,'Mallas ocultas por pared antes de pose'],[a.skinMeshes??0,'Salidas GPU Skinning'],[a.skinSharedActors??0,'Mallas en instancing animado'],[a.skinSharedSlots??0,'Buffers compartidos de pose'],[a.skinSharedOutputBytes??0,'Bytes salidas compartidas'],[a.skinVertices??0,'Vértices deformados / frame'],[a.skinCulledMeshes??0,'Mallas animadas descartadas'],[a.skinShadowOnlyMeshes??0,'Mallas animadas solo sombras'],[a.skinMorphLODMeshes??0,'Mallas con Morph LOD'],[a.skinMorphLODSkippedEntries??0,'Deltas morph evitados / frame'],[a.skinUploadBytes??0,'Bytes de deformación transferidos / frame'],[a.skinPaletteBytes??0,'Bytes paletas GPU residentes'],[a.skinFullPaletteEquivalentBytes??0,'Bytes paletas completas equivalentes'],[a.skinPaletteUploadBytes??0,'Bytes paletas transferidos / frame'],[a.skinFullPaletteUploadEquivalentBytes??0,'Bytes transferencia paleta completa equivalente'],[a.skinBytes??0,'Bytes GPU Skinning'],[(a.skinLODLevels??[]).join('/'),'Mallas animadas LOD 0/1/2/3'],[a.skinLODAssetBytes??0,'Bytes assets LOD animado'],[a.skinLODSelectedTriangles??0,'Triángulos LOD animado seleccionados'],[a.morphMeshes??0,'Mallas Morph GPU'],[a.morphBytes??0,'Bytes Morph GPU']);
        const ph=a.physics;values.push([(ph.stepMs??0).toFixed(3),'CPU física ms / tick'],[ph.staticColliders??0,'Colliders estáticos'],[ph.dynamicBodies??0,'Cuerpos dinámicos'],[ph.sleepingBodies??0,'Cuerpos dormidos'],[ph.characters??0,'Personajes'],[ph.narrowTests??0,'Pruebas de colisión / tick'],[ph.dynamicPairs??0,'Contactos dinámicos'],[ph.dynamicCandidateTests??0,'Candidatos dinámicos'],[ph.joints??0,'Articulaciones'],[ph.angularBodies??0,'Cuerpos angulares'],[((ph.jointMaxError??0)*1000).toFixed(2),'Error joint mm'],[ph.ballJoints??0,'Ball joints'],[ph.springJoints??0,'Resortes'],[ph.hingeJoints??0,'Bisagras'],[((ph.hingeAxisError??0)*180/Math.PI).toFixed(3),'Error eje °'],[((ph.hingeLimitError??0)*180/Math.PI).toFixed(3),'Exceso límite °'],[((ph.springMaxDeviation??0)*1000).toFixed(2),'Desvío resorte mm']);
        const rp=a.resourcePolicy;values.push([rp.profile,'Perfil global'],[`${(rp.lodResidentBytes/1048576).toFixed(2)} / ${(rp.lodBudget/1048576).toFixed(0)} MiB`,'LOD global residente / presupuesto'],[`${(rp.lodPendingBytes/1048576).toFixed(2)} MiB`,'Reservas LOD pendientes'],[`${(rp.trackedBytes/1048576).toFixed(1)} / ${(rp.trackedTarget/1048576).toFixed(0)} MiB`,'GPU registrada / objetivo']);
        const q=a.quality;values.push([q.enabled?`${q.level}/4`:'OFF','Nivel calidad adaptativa'],[`${Math.round(q.effectiveScale*100)}%`,'Escala adaptativa prevista'],[q.source,'Fuente control adaptativo'],[`${q.shadowResolution??0}`,'Resolución sombras prevista'],[q.lodProfile??'—','Perfil LOD previsto'],[q.postLow.join(', ')||'—','Post reducido por adaptación']);
        const timing=a.gpuTiming; const ms=v=>v==null?'—':v.toFixed(3);
        values.unshift([ms(a.frameTimeMs),'Frame time ms'],[ms(a.cpuGameMs),'CPU gameplay ms'],[(r.profiler.interval||q.active)?(a.gpuTimingSupported?ms(a.gpuMs):'No compatible'):'OFF','GPU render ms']);
        if((r.profiler.interval||q.active)&&timing){for(const [name,value] of Object.entries(timing.passes))values.push([ms(value),`GPU ms · ${name}`]);values.push([`${Math.max(0,Math.round(now-timing.timestamp))} ms`,'Antigüedad timing GPU']);}
        values.push([a.environmentEnabled?'IBL':'Ambient','Iluminación ambiental'],[((a.environmentBytes??0)/1048576).toFixed(3),'MiB cubemap HDR']);
        const tm=a.textures; values.push([(tm.residentBytes/1048576).toFixed(3),'MiB texturas residentes'],[(tm.sourceBytes/1048576).toFixed(3),'MiB fuente texturas CPU'],[tm.textures,'Texturas únicas'],[(tm.budgetBytes/1048576).toFixed(2),'Presupuesto texturas MiB']);
        const g=r.geometryMetrics, fmt=n=>n==null?'—':n.toLocaleString('es-AR');
        values.push([a.impostorAssets??0,'Assets impostor'],[a.impostorPages??0,'Páginas atlas'],[`${a.impostorAtlasSlotsUsed??0} / ${a.impostorAtlasSlotsCapacity??0}`,'Slots atlas ocupados / total'],[a.impostorPending??0,'Bakes pendientes'],[((a.impostorAtlasBytes??0)/1048576).toFixed(3),'MiB atlas impostores'],[fmt(g?.impostorInstances),'Instancias impostor'],[fmt(g?.impostorTrianglesSaved),'Triángulos evitados por impostores']);
        values.push([`${a.localLights ?? 0} / ${a.localLightsRegistered ?? 0}`, 'Luces locales activas / total'],[a.localLightsCulled??0,'Luces descartadas'],[a.localLightsOverflow??0,'Luces fuera del presupuesto']);
        values.push([a.clusteredLighting?'Activo':'Directo','Modo de iluminación'],[a.clusterCount??0,'Clusters 3D'],[a.localLightCapacity??0,'Capacidad luces GPU'],[((a.clusterListBytes??0)/1048576).toFixed(2),'MiB listas de luces']);
        if(r.geometryMetricsInterval>0) values.push([fmt(g?.visibleInstances),'Instancias visibles GPU'],[fmt(g?.frustumRejected),'Descartadas por frustum'],[fmt(g?.occlusionRejected),'Descartadas por Hi-Z'],[fmt(g?.registeredTriangles),'Triángulos registrados'],[fmt(g?.submittedTriangles),'Triángulos enviados (principal)'],[fmt(g?.submittedVertices),'Vértices de malla enviados'],[fmt(g?.submittedIndices),'Índices enviados'],[g?.lodInstances?.join(' / ')??'—','Instancias LOD 0 / 1 / 2 / 3'],[fmt(g?.lodTrianglesSaved),'Triángulos evitados por LOD'],[g?`${(100*(1-g.submittedTriangles/Math.max(1,g.registeredTriangles))).toFixed(1)}%`:'—','Triángulos evitados'],[g?`${Math.round(now-g.timestamp)} ms`:'—','Antigüedad muestra GPU']);
        if(sphere.lod){const spec=r.impostors.spec({mesh:sphere,material:metal})??sphere.lod;const thresholds=r.lod.effectiveThresholds(spec);$('lodDistances').textContent='Esfera de radio 1 m · '+thresholds.map((px,i)=>`${spec.impostor&&i===thresholds.length-1?'Impostor':'LOD '+(i+1)}: ${px.toFixed(1)} px / ${transitionDepth(1,r.height,60,px).toFixed(1)} m`).join(' · ');}
        // Stable DOM: update only changed text; avoid reparsing/recreating the HUD.
        const active=new Set();
        for(const [value,key] of values){
            active.add(key);let node=metricNodes.get(key);
            if(!node){const cell=document.createElement('div'),strong=document.createElement('strong'),label=document.createElement('span');label.textContent=key;cell.append(strong,label);metricsRoot.append(cell);node={cell,strong};metricNodes.set(key,node);}
            const text=String(value);if(node.strong.textContent!==text)node.strong.textContent=text;
        }
        for(const [key,node] of metricNodes)if(!active.has(key)){node.cell.remove();metricNodes.delete(key);}
        if(engine.frameDiagnostics)engine.frameDiagnostics.hud(performance.now()-now);
    });
    $('visible').onclick = async () => {
        try {
            const g=await r.captureGeometryNow(camera);$('message').textContent = `Visibles GPU: ${g.visibleInstances}; triángulos: ${g.submittedTriangles}; vértices de malla: ${g.submittedVertices}`; auditSuite.log('Geometry GPU audit',JSON.stringify({...g,scene}));
        }
        catch (err) {
            auditSuite.error(err);$('message').textContent = err.message;
        }
    };
    $('glbTextureResidencyAudit').onclick=async()=>{const running=engine.running;engine.stop();try{const result=await auditGLBCrowdTextures(engine,importedModel,Number($('glbCrowdCount').value),Number($('glbAnimation').value)||0,camera);auditSuite.log('GLB crowd texture residency JSON',JSON.stringify(result));$('message').textContent=`Residencia GLB: ${result.farReductionFromFullPercent.toFixed(2)}% de reducción frente a resolución completa del GLB.`;}catch(e){auditSuite.error(e);$('message').textContent=e.message;}finally{if(running)startReferenceLoop.call(engine);}};
    const tm=r.textureManager;
    const applyMip=()=>{const t=importedTexture||texture;const wanted=Math.min(Number($('textureMip').value),t.source.levels.length-1);const actual=tm.setMip(t,wanted);$('message').textContent=`Mip residente ${actual}: ${t.texture.width}×${t.texture.height}, ${t.bytes} bytes`;};
    $('textureMip').onchange=()=>{try{applyMip();}catch(e){$('message').textContent=e.message;}};
    $('textureBudget').onchange=()=>{try{tm.setBudget(Number($('textureBudget').value)*1048576);$('message').textContent='Presupuesto aplicado a texturas de materiales';}catch(e){$('message').textContent=e.message;}};
    $('basisInit').onclick=async()=>{const button=$('basisInit');button.disabled=true;try{await tm.enableBasis('/vendor/basis/');$('message').textContent='Basis Universal listo';}catch(e){$('message').textContent=e.message;button.disabled=false;}};
    $('ktxFile').onchange=async()=>{const f=$('ktxFile').files[0];if(!f)return;try{const t=await r.loadKTX2(await f.arrayBuffer(),{colorSpace:'srgb'});const old=importedTexture;r.setMaterialTextures(groundMat,{texture:t});importedTexture=t;if(old&&old!==t&&old!==texture)r.releaseTexture(old);$('textureMip').value='0';$('message').textContent=`KTX2: ${t.source.format.name}, ${t.texture.width}×${t.texture.height}, ${t.bytes} bytes`; }catch(e){$('message').textContent=e.message;auditSuite.error(e);}};
    $('resetTexture').onclick=()=>{r.setMaterialTextures(groundMat,{texture});if(importedTexture&&importedTexture!==texture)r.releaseTexture(importedTexture);importedTexture=null;tm.setMip(texture,0);$('textureMip').value='0';};
    $('textureAudit').onclick=async()=>{const btn=$('textureAudit');btn.disabled=true;const saved=engine.running;engine.stop();let t=null;try{
        if(tm.budgetBytes-tm.bytes<352000)throw Error('Seleccioná un presupuesto de al menos 1 MiB para la auditoría');
        const pixels=new Uint8Array(256*256*4),baseline=tm.report();for(let i=0;i<pixels.length;i++)pixels[i]=(i*13+(i>>>8)*7)%251;
        t=r.createTexture(256,256,pixels);const duplicate=r.createTexture(256,256,pixels);const full=t.bytes, deduplicated=t===duplicate;
        const work=new CooperativeWork(engine),workerTexture=await tm.rgbaAsync(256,256,pixels,{},work);const workerEqual=workerTexture===t;if(!workerEqual){r.releaseTexture(workerTexture);throw Error('Texture Worker differs from synchronous mip chain');}const preparation=work.report();
        const repeatWork=new CooperativeWork(engine),repeatTexture=await tm.rgbaAsync(256,256,pixels.slice(),{},repeatWork),repeatPreparation=repeatWork.report();
        if(repeatTexture!==t||t.source.levels[0].mask===undefined&&(repeatPreparation.texturePreparation.reusedSources!==1||repeatPreparation.texturePreparation.workerJobs!==0))throw Error('Texture preparation reuse failed');
        // Verify real mip bytes after GPU copies; readback exists only in this paused audit.
        async function verifyMips(h){
            const levels=h.source.levels.slice(h.baseMip);let size=0;
            const layout=levels.map(l=>{const row=Math.ceil(l.width*4/256)*256,offset=size;size+=row*l.height;return {l,row,offset};});
            const staging=r.resources.buffer('texture mip audit readback',size,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
            try{const enc=r.device.createCommandEncoder();for(let i=0;i<layout.length;i++){const {l,row,offset}=layout[i];enc.copyTextureToBuffer({texture:h.texture,mipLevel:i},{buffer:staging,bytesPerRow:row,offset},[l.width,l.height,1]);}r.device.queue.submit([enc.finish()]);await staging.mapAsync(GPUMapMode.READ);const raw=new Uint8Array(staging.getMappedRange());let checked=0;for(const {l,row,offset} of layout)for(let y=0;y<l.height;y++)for(let x=0;x<l.width*4;x++){if(raw[offset+y*row+x]!==l.data[y*l.width*4+x])throw Error('GPU mip copy differs from CPU source');checked++;}staging.unmap();return checked;}finally{r.resources.release(staging);}
        }
        const transferBefore=tm.report();let low,lowWidth,restored,restoredWidth,streamingResidency,mipTransfer,cpuBacking,materialResidency;
        r.device.pushErrorScope('validation');let mipError;
        try{
            tm.setMip(t,2);low=t.bytes;lowWidth=t.width;const lowChecked=await verifyMips(t);tm.setMip(t,0);restored=t.bytes;restoredWidth=t.width;const fullChecked=await verifyMips(t);
            const transfers=tm.report();mipTransfer={checkedBytes:lowChecked+fullChecked,uploadedBytes:transfers.uploadedBytes-transferBefore.uploadedBytes,copiedBytes:transfers.copiedBytes-transferBefore.copiedBytes,copySubmissions:transfers.copySubmissions-transferBefore.copySubmissions,legacyUploadBytes:low+restored};
            if(mipTransfer.uploadedBytes!==full-low||mipTransfer.copiedBytes!==low*2||mipTransfer.copySubmissions!==2)throw Error('GPU mip transfer accounting mismatch');
            if(!tm.updateStreaming(new Map([[t,20]]))||t.baseMip!==1)throw Error('Automatic texture reduction failed');const streamingLow=t.bytes;
            if(!tm.updateStreaming(new Map([[t,Infinity]]))||t.baseMip!==0||t.bytes!==full)throw Error('Automatic texture restoration failed');
            streamingResidency={fullBytes:full,lowBytes:streamingLow,restoredBytes:t.bytes,sourceBytes:t.source.levels.reduce((n,l)=>n+l.data.byteLength,0)};
            if(typeof CompressionStream==='function'&&typeof DecompressionStream==='function'){
                tm.setMip(t,2);const before=tm.report(),start=performance.now(),savedBytes=await tm.archiveSource(t),archiveMs=performance.now()-start,archived=tm.report();
                const restoreStart=performance.now();await tm.setMipAsync(t,0);const restoreMs=performance.now()-restoreStart,checkedBytes=await verifyMips(t),after=tm.report();
                if(before.sourceBytes-archived.sourceBytes!==savedBytes||after.sourceBytes!==before.sourceBytes||t.bytes!==full||checkedBytes!==full)throw Error('CPU mip backing restore mismatch');
                cpuBacking={supported:true,savedBytes,archiveMs,restoreMs,checkedBytes,sourceBefore:before.sourceBytes-baseline.sourceBytes,sourceArchived:archived.sourceBytes-baseline.sourceBytes,sourceRestored:after.sourceBytes-baseline.sourceBytes};
            }else cpuBacking={supported:false};
            // Isolated material lifecycle/demand; the existing manager performs native GPU allocations.
            const mat=r.createMaterial({texture:t,textureStreaming:true});
            try{
                const data=new Float32Array(28);data[22]=-2;data[23]=1;
                const batch={material:mat,data,mesh:{},items:[{}]},scope={textureStreamingEnabled:true,materialStreamingEnabled:true,textureStreamingTime:-Infinity,textureManager:tm,materials:new Set([mat]),batches:new Map([[0,batch]]),cameraF:new Float32Array(44),view:new Float32Array(16),proj:new Float32Array(16),height:600};scope.view[10]=1;scope.proj[5]=1;
                const update=now=>r.updateTextureStreaming.call(scope,now);
                update(0);scope.batches.clear();for(let i=100;i<=2000;i+=100)update(i);
                if(t.bytes!==full||scope.textureStreamingScan.idleWaitingHandles!==1)throw Error('Idle material grace period failed');
                if(!update(2100)||t.baseMip!==1||scope.textureStreamingScan.idleDemandHandles!==1)throw Error('Inactive material residency failed');
                const idleBytes=t.bytes,checkedIdle=await verifyMips(t);
                scope.batches.set(0,batch);if(!update(2200)||t.bytes!==full)throw Error('Reactivated material restoration failed');
                const checkedRestored=await verifyMips(t);
                materialResidency={mode:'synthetic material lifecycle; native GPU mip allocations and byte readback',fullBytes:full,idleBytes,restoredBytes:t.bytes,savedPercent:100*(1-idleBytes/full),checkedBytes:checkedIdle+checkedRestored,graceMs:2000};
            }finally{r.materials.delete(mat);r.resources.release(mat.buffer);}
        }finally{mipError=await r.device.popErrorScope();}if(mipError)throw Error(mipError.message);
        const ownerA={},ownerB={},ownerPixels=new Uint8Array(16*16*4).fill(37),ownerBaseline=tm.report();let ownership;
        try{const a=tm.rgba(16,16,ownerPixels,{owner:ownerA}),b=tm.rgba(16,16,ownerPixels,{owner:ownerB});const shared=a===b;if(!shared)throw Error('Texture owner deduplication failed');const variant=tm.rgba(16,16,ownerPixels,{owner:ownerB,baseMip:1}),sourceShared=variant!==a&&variant.source===a.source;if(!sourceShared)throw Error('Independent texture handles must share CPU backing');const variantGPUBytes=variant.bytes,loaded=tm.report();tm.releaseOwner(ownerA);const retained=tm.handles.has(b)&&tm.handles.has(variant);tm.releaseOwner(ownerB);const released=tm.report();if(!retained||released.residentBytes!==ownerBaseline.residentBytes||released.sourceBytes!==ownerBaseline.sourceBytes)throw Error('Texture ownership release failed');ownership={shared,retained,sourceShared,variantGPUBytes,allocatedGPUBytes:loaded.residentBytes-ownerBaseline.residentBytes,allocatedCPUBytes:loaded.sourceBytes-ownerBaseline.sourceBytes,afterReleaseGPUBytes:released.residentBytes-ownerBaseline.residentBytes,afterReleaseCPUBytes:released.sourceBytes-ownerBaseline.sourceBytes};}finally{tm.releaseOwner(ownerA);tm.releaseOwner(ownerB);}
        r.releaseTexture(t);t=null;const compactBefore=tm.report(),savedCompact=tm.compactSources;let compactBacking,compactHandle;
        try{tm.compactSources=true;const data=new Uint8Array(256*256*4);for(let i=0;i<data.length;i+=4){data[i]=(i>>>2)%251;data[i+1]=(i>>>4)%253;data[i+2]=(i>>>6)%255;data[i+3]=255;}
            const cw=new CooperativeWork(engine);compactHandle=await tm.rgbaAsync(256,256,data,{},cw);const sourceBytes=tm.report().sourceBytes-compactBefore.sourceBytes,fullBytes=compactHandle.bytes;
            if(sourceBytes>=fullBytes||tm.rgba(256,256,data)!==compactHandle)throw Error('Compact texture source mismatch');
            tm.setMip(compactHandle,1);tm.setMip(compactHandle,0);if(compactHandle.bytes!==fullBytes)throw Error('Compact texture restore failed');
            compactBacking={sourceBytes,fullBytes,savedPercent:100*(1-sourceBytes/fullBytes),restoredBytes:compactHandle.bytes,preparation:cw.report()};
        }finally{tm.compactSources=savedCompact;if(compactHandle)tm.release(compactHandle);}
        compactBacking.afterReleaseSourceBytes=tm.report().sourceBytes-compactBefore.sourceBytes;
        const compressed=[];for(const [vk,feature] of [[134,'texture-compression-bc'],[152,'texture-compression-etc2'],[158,'texture-compression-astc']]){
            if(!r.device.features.has(feature))continue;
            // GPU validates allocation and upload of native blocks; not a visual test of a production asset.
            const format=textureFormat(vk);const levels=[16,8,4,2,1].map(n=>({width:n,height:n,data:new Uint8Array(Math.ceil(n/4)**2*format.bytes)}));let c;
            r.device.pushErrorScope('validation');let error;
            try{c=tm.create({format,levels});r.setMaterialTextures(groundMat,{texture:c});r.render(camera);await r.device.queue.onSubmittedWorkDone();compressed.push({format:format.name,bytes:c.bytes,mips:c.mipLevelCount});}finally{r.setMaterialTextures(groundMat,{texture:importedTexture||texture});error=await r.device.popErrorScope();if(c)r.releaseTexture(c);}if(error)throw Error(error.message);
        }
        const end=tm.report(),result={deduplicated,workerEqual,preparation,repeatPreparation,streamingResidency,mipTransfer,cpuBacking,materialResidency,ownership,compactBacking,fullBytes:full,mip2Bytes:low,mip2Width:lowWidth,restoredBytes:restored,restoredWidth,baselineBytes:baseline.residentBytes,afterReleaseBytes:end.residentBytes,nativeFormats:compressed,supportedFormats:end.formats,basisReady:end.basisReady};auditSuite.log('Texture GPU audit JSON',JSON.stringify(result));$('message').textContent=`Texturas: ${full} → ${low} bytes; recuperados ${restored} bytes.`;
    }catch(e){$('message').textContent=e.message;auditSuite.error(e);}finally{if(t)r.releaseTexture(t);btn.disabled=false;if(saved)startReferenceLoop.call(engine);}};
    $('perfAudit').onclick=()=>{const a=engine.audit();const result={mode:"last recorded sample; not a sustained benchmark",frameTimeMs:a.frameTimeMs,cpuGameMs:a.cpuGameMs,cpuSubmitMs:a.cpuSubmitMs,gpuMs:a.gpuMs,gpuTiming:a.gpuTiming,gpuTimingSupported:a.gpuTimingSupported,quality:a.quality,...(r.cpuProfiler.enabled?{cpuProfile:r.cpuProfiler.report()}: {})};auditSuite.log('Performance GPU audit JSON',JSON.stringify({...result,scene}));$('message').textContent=a.gpuTimingSupported?'Timing GPU en consola (última muestra).':'Este dispositivo no permite timestamp-query.';};
    $('envAudit').onclick=async()=>{const button=$('envAudit');button.disabled=true;const saved={enabled:r.environment.enabled,background:r.environment.background,intensity:r.environment.intensity,running:engine.running,debug:r.lod.debug};engine.stop();r.lod.debug=false;try{r.environment.background=false;r.environment.intensity=1;r.environment.enabled=false;r.render(camera);const off=await r.readHDR();r.environment.enabled=true;r.render(camera);const on=await r.readHDR();let changed=0;for(let i=0;i<on.length;i+=4)if(on[i]!==off[i]||on[i+1]!==off[i+1]||on[i+2]!==off[i+2])changed++;const result={changedPixels:changed,totalPixels:on.length/4,cubeBytes:r.environment.bytes,mipLevels:r.environment.levels};auditSuite.log('Environment GPU audit JSON',JSON.stringify(result));$('message').textContent=`IBL: ${changed} píxeles modificados; ${result.mipLevels} mips.`;}catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{Object.assign(r.environment,{enabled:saved.enabled,background:saved.background,intensity:saved.intensity});r.lod.debug=saved.debug;button.disabled=false;if(saved.running)startReferenceLoop.call(engine);}};
    $('weatherAudit').onclick=async()=>{
        const env=r.environment,previous=env.weather,weather=new previous.constructor(),saved={running:engine.running,time:r.lastGameTime,debug:r.lod.debug,wind:engine.wind.settings,impostorAuto:r.impostors.auto,impostorJobs:r.impostors.jobsPerFrame};engine.stop();r.lod.debug=false;r.impostors.auto=false;r.impostors.jobsPerFrame=0;env.weather=weather;
        r.device.pushErrorScope('validation');let error;
        try{
            engine.wind.configure({enabled:true,velocity:[2,0,0],gust:0,turbulence:0});
            const sample=async (time,cam=camera)=>{r.lastGameTime=time;r.render(cam);await r.device.queue.onSubmittedWorkDone();r.render(cam);const pixels=await r.readHDR();return {pixels,dispatches:r.stats.dispatches,sun:r.cameraF[47],fogDensity:r.cameraF[63],fogMode:r.cameraF[64],ibl:env.data[36],wind:engine.wind.frameSettings.velocity[0],revision:env.revision,bytes:r.resources.bytes,mainDraws:r.stats.drawCalls-r.stats.shadowDrawCalls-r.occlusion.drawCalls,shadowDraws:r.stats.shadowDrawCalls};};
            
            const detail=(a,b)=>{let count=0,maxCodeDelta=0;const first=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i]){count++;maxCodeDelta=Math.max(maxCodeDelta,Math.abs(a[i]-b[i]));if(first.length<8){const px=Math.floor(i/4);first.push({x:px%r.width,y:Math.floor(px/r.width),channel:i%4,a:a[i],b:b[i]});}}return {count,maxCodeDelta,first};};
            const baseline=await sample(0);weather.transitionTo('clear',{duration:0,time:0});const clear=await sample(0);
            weather.transitionTo('overcast',{duration:10,time:0});const middle=await sample(5),overcast=await sample(10),repeat=await sample(10),repeat2=await sample(10);
            weather.disable();const restored=await sample(0);
            const changed=delta(clear.pixels,overcast.pixels),repeatDelta=delta(overcast.pixels,repeat.pixels),repeat2Delta=delta(overcast.pixels,repeat2.pixels),restoredDelta=delta(baseline.pixels,restored.pixels);
            // A failed strict comparison remains a failure. On demand, isolate
            // GPU compaction / LOD ordering from weather state with no changes
            // to the normal scene settings or the acceptance threshold.
            let visibilityDiagnostics=null;
            if(repeatDelta||repeat2Delta||restoredDelta){
                const settings={culling:r.culling,lod:r.lod.enabled,occlusion:r.occlusion.enabled,stableVisibility:r.stableVisibility};
                try{
                    weather.transitionTo('overcast',{duration:0,time:10});
                    visibilityDiagnostics=[];
                    for(const mode of ['original','noLOD','orderedGPU','orderedAll']){
                        r.lod.enabled=mode==='noLOD'||mode==='orderedAll'?false:settings.lod;
                        if(mode==='orderedGPU'){try{await r.prepareOrderedVisibility();}catch(error){visibilityDiagnostics.push({mode,error:String(error.message??error)});continue;}}
                        r.stableVisibility=mode==='orderedGPU'?true:mode==='orderedAll'?false:settings.stableVisibility;
                        if(mode==='orderedAll'){r.culling=false;r.occlusion.enabled=false;}
                        const a=await sample(10),b=await sample(10),c=await sample(10);
                        weather.disable();const clearA=await sample(0);weather.transitionTo('overcast',{duration:0,time:10});await sample(10);weather.disable();const clearB=await sample(0);weather.transitionTo('overcast',{duration:0,time:10});
                        visibilityDiagnostics.push({mode,first:detail(a.pixels,b.pixels),second:detail(a.pixels,c.pixels),restore:detail(clearA.pixels,clearB.pixels)});
                    }
                }finally{r.culling=settings.culling;r.lod.enabled=settings.lod;r.occlusion.enabled=settings.occlusion;r.stableVisibility=settings.stableVisibility;weather.disable();await sample(0);}
                auditSuite.log('Weather visibility diagnostics JSON',JSON.stringify(visibilityDiagnostics));
            }
            if(!changed||repeatDelta||repeat2Delta||restoredDelta||Math.abs(middle.fogDensity-.0015)>1e-7||Math.abs(overcast.fogDensity-.003)>1e-7||Math.abs(middle.wind-2.7)>1e-9||Math.abs(overcast.wind-3.4)>1e-9||clear.revision!==overcast.revision||clear.bytes!==overcast.bytes||clear.mainDraws!==overcast.mainDraws||Math.abs(overcast.sun-clear.sun*.35)>1e-5*Math.max(1,Math.abs(clear.sun))||Math.abs(overcast.ibl-clear.ibl*.65)>1e-5*Math.max(1,Math.abs(clear.ibl)))throw Error('Weather integration mismatch '+JSON.stringify({changed,repeatDelta,repeat2Delta,restoredDelta,repeatDetails:[detail(overcast.pixels,repeat.pixels),detail(overcast.pixels,repeat2.pixels)],restoreDetails:detail(baseline.pixels,restored.pixels),visibilityDiagnostics,midFog:middle.fogDensity,midWind:middle.wind,clearRevision:clear.revision,overcastRevision:overcast.revision,clearBytes:clear.bytes,overcastBytes:overcast.bytes,clearDraws:clear.mainDraws,overcastDraws:overcast.mainDraws,clearSun:clear.sun,overcastSun:overcast.sun,clearIBL:clear.ibl,overcastIBL:overcast.ibl}));
            const compact=({pixels,...rest})=>rest;const result={mode:'Frozen game clock, warmed serialized HDR readback; two strict repeats',stableVisibility:r.stableVisibility,changed,repeatDelta,repeat2Delta,restoredDelta,clear:compact(clear),middle:compact(middle),overcast:compact(overcast),additionalGPUBytes:overcast.bytes-clear.bytes};
            auditSuite.log('Weather GPU audit JSON',JSON.stringify(result));
            // Sky-only fixture: no visible geometry or changing illumination.
            const skyCamera=engine.createActant('Cloud audit camera'),skySaved={enabled:env.enabled,background:env.background,intensity:env.intensity,interval:r.profiler.interval};
            try{
                skyCamera.transform.setPosition(0,10000,0);skyCamera.addComponent('camera',{target:[0,10001,-1],fov:50,near:.1,far:100});
                env.enabled=true;env.background=true;env.intensity=1;
                const set=clouds=>weather.transitionTo({clouds},{duration:0,time:0});
                weather.transitionTo('clear',{duration:0,time:0});const off=await sample(0,skyCamera);
                set(.4);const mid=await sample(0,skyCamera);set(.85);const on=await sample(0,skyCamera),again=await sample(0,skyCamera),moved=await sample(30,skyCamera);
                set(0);const back=await sample(0,skyCamera);
                env.background=false;const hidden=await sample(0,skyCamera);set(.85);const hiddenOn=await sample(0,skyCamera);env.background=true;
                const cloud={mode:'Native sky-only HDR, frozen camera, same IBL and lighting',changed:delta(off.pixels,on.pixels),midChanged:delta(off.pixels,mid.pixels),phaseChanged:delta(on.pixels,moved.pixels),repeat:delta(on.pixels,again.pixels),restore:delta(off.pixels,back.pixels),hiddenDiff:delta(hidden.pixels,hiddenOn.pixels),additionalBytes:on.bytes-off.bytes,additionalDraws:on.mainDraws-off.mainDraws,additionalDispatches:on.dispatches-off.dispatches,cubeRevision:[off.revision,on.revision],timing:null};
                if(!cloud.changed||!cloud.midChanged||!cloud.phaseChanged||cloud.repeat||cloud.restore||cloud.hiddenDiff||cloud.additionalBytes||cloud.additionalDraws||cloud.additionalDispatches||off.revision!==on.revision)throw Error('Cloud integration mismatch '+JSON.stringify(cloud));
                if(r.profiler.supported){
                    await waitForGPUProfile(r);r.profiler.interval=1;const times=[[],[]];
                    for(let i=0;i<12;i++)for(const mode of i%2?[1,0]:[0,1]){
                        set(mode ? .85 : 0);r.lastGameTime=0;r.profiler.last=-Infinity;r.render(skyCamera);const frame=r.renderSerial;await waitForGPUProfile(r);const v=r.profiler.sample;
                        if(v?.frame!==frame||v.gpuMs==null||v.truncated)throw Error('Incomplete cloud GPU timing');times[mode].push(v.gpuMs);
                    }
                    cloud.timing={off:summarizeSamples(times[0]),on:summarizeSamples(times[1])};
                }
                auditSuite.log('Clouds GPU audit JSON',JSON.stringify(cloud));
            }finally{skyCamera.destroy();Object.assign(env,{enabled:skySaved.enabled,background:skySaved.background,intensity:skySaved.intensity});r.profiler.interval=skySaved.interval;weather.disable();await sample(0);}

        }finally{env.weather=previous;r.lastGameTime=saved.time;r.lod.debug=saved.debug;r.impostors.auto=saved.impostorAuto;r.impostors.jobsPerFrame=saved.impostorJobs;engine.wind.configure(saved.wind);error=await r.device.popErrorScope();if(saved.running)startReferenceLoop.call(engine);}if(error)throw Error(error.message);
    };
    $('clusterAudit').onclick=async()=>{
        const button=$('clusterAudit');button.disabled=true;
        const saved={enabled:r.clusters.enabled,cache:r.clusters.cache,scale:r.resolutionScale,running:engine.running,metrics:r.geometryMetricsInterval,debug:r.lod.debug,lod:r.lod.enabled,shadows:r.shadows.enabled};
        engine.stop();r.lod.debug=false;r.lod.enabled=false;r.shadows.enabled=false;r.geometryMetricsInterval=0;r.setResolutionScale(.25);let temporary=[],fixtures=[];
        const y=10000,auditCamera=engine.createActant('Cluster audit camera');auditCamera.transform.setPosition(15,y+14,23);auditCamera.addComponent('camera',{target:[0,y+1,0],fov:60,near:.1,far:180});
        async function sample(enabled,cam=auditCamera){
            r.clusters.enabled=enabled;engine.device.pushErrorScope('validation');
            try{r.render(cam);await engine.device.queue.onSubmittedWorkDone();r.render(cam);const pixels=await r.readHDR();const lists=await r.clusters.measure();return {pixels,lists,stats:{...r.stats}};}
            finally{const error=await engine.device.popErrorScope();if(error)throw Error(error.message);}
        }
        function compare(a,b){let differentChannels=0,maxCodeDelta=0,firstDifference=null;for(let i=0;i<a.length;i++){const delta=Math.abs(a[i]-b[i]);maxCodeDelta=Math.max(delta,maxCodeDelta);if(delta>1){differentChannels++;firstDifference??={channel:i,direct:a[i],other:b[i]};}}return {comparedChannels:a.length,differentChannels,maxCodeDelta,firstDifference};}
        try{
            // The controlled lighting test must not depend on terrain, LOD completion or impostor baking.
            fixtures.push(object('Cluster audit floor',box,objects,[0,y-.5,0],[60,1,40],[.6,.6,.6,1]));
            for(let i=0;i<12;i++)fixtures.push(object('Cluster audit sphere',sphere,metal,[(i%4-1.5)*5,y+1, (Math.floor(i/4)-1)*5],[2,2,2]));
            for(const e of fixtures)e.updateComponent('render',{castShadows:false,receiveShadows:false,lod:false,impostor:false});
            const result={scene};
            r.clusters.cache=true;
            async function check(name,cam,overlap,required){
                const direct=await sample(false,cam),repeat=await sample(false,cam),clustered=await sample(true,cam);
                const stability=compare(direct.pixels,repeat.pixels),comparison=compare(repeat.pixels,clustered.pixels);
                const cached=clustered.stats.clusterCached,dispatches=clustered.stats.clusterDispatches;
                r.clusters.cache=false;const uncached=await sample(true,cam);r.clusters.cache=true;
                const cacheComparison=compare(clustered.pixels,uncached.pixels);
                if(clustered.stats.clusteredLighting&&(!cached||dispatches!==0||uncached.stats.clusterDispatches!==1||cacheComparison.maxCodeDelta!==0))throw Error("Cluster cache mismatch "+name+": "+JSON.stringify({cached,dispatches,cacheComparison}));
                const details={cached,dispatches,uncachedDispatches:uncached.stats.clusterDispatches,cacheComparison,clusteredLighting:clustered.stats.clusteredLighting,activeLights:clustered.stats.localLights,capacity:clustered.stats.localLightCapacity,clusters:clustered.lists,...comparison,stability,directCpuMs:repeat.stats.cpuSubmitMs,clusterCpuMs:clustered.stats.cpuSubmitMs};result[name]=details;
                if(stability.differentChannels||comparison.differentChannels||required&&(!clustered.stats.clusteredLighting||clustered.stats.localLights<=32)||overlap&&clustered.lists.overflow===0)throw Error('Cluster mismatch '+name+': '+JSON.stringify(details));
            }
            for(const overlap of [false,true]){
                temporary=makeStressLights(overlap,y);await check(overlap?'overflow':'distributed',auditCamera,overlap,true);
                for(const e of temporary.splice(0))e.destroy();
            }
            for(const e of fixtures.splice(0))e.destroy();
            temporary=makeStressLights(false);await check('liveScene',camera,false,false);
            window.clusterAudit=result;auditSuite.log('Cluster GPU audit JSON',JSON.stringify(result));$('message').textContent='Cluster GPU OK: escena sintética y escena actual; HDR coincide dentro de 1 código Float16.';
        }catch(error){$('message').textContent=`Error Cluster: ${error.message}`;auditSuite.error(error);}
        finally{for(const e of [...temporary,...fixtures])e.destroy();auditCamera.destroy();r.clusters.enabled=saved.enabled;r.clusters.cache=saved.cache;r.setResolutionScale(saved.scale);r.geometryMetricsInterval=saved.metrics;r.lod.debug=saved.debug;r.lod.enabled=saved.lod;r.shadows.enabled=saved.shadows;button.disabled=false;if(saved.running)startReferenceLoop.call(engine);}
    };
    $('shadowAudit').onclick = async () => {
        const button=$('shadowAudit');button.disabled=true;
        const sh=r.shadows, saved={enabled:sh.enabled,resolution:sh.resolution,cache:sh.cache,point:point.castShadows,spot:spot.castShadows,sun:sunlight.castShadows,intensity:sunlight.intensity,cascades:sunlight.shadowCascades};
        const wasRunning=engine.running, oldOcclusion=r.occlusion.enabled;engine.stop();r.occlusion.enabled=false;
        async function frame(){
            engine.device.pushErrorScope('validation');
            try {r.render(camera);await engine.device.queue.onSubmittedWorkDone();}
            finally {const err=await engine.device.popErrorScope();if(err)throw Error(err.message);}
            return {...r.stats};
        }
        try {
            sh.enabled=true;sh.resolution=256;sh.cache=true;point.castShadows=true;spot.castShadows=true;sunlight.castShadows=true;sunlight.intensity=4;sunlight.shadowCascades=1;
            const first=await frame(), second=await frame();
            if(first.shadowViews!==8 || second.shadowCachedViews!==8 || second.shadowDrawCalls!==0)throw Error('Shadow cache / view count mismatch');
            sh.enabled=false;const off=await frame();
            if(off.shadowViews!==0 || off.shadowDrawCalls!==0 || off.shadowMapBytes!==4)throw Error('Shadow disable / release mismatch');
            window.shadowAudit={first,second,off};
            $('message').textContent=`Sombras GPU OK: ${first.shadowViews} mapas, ${first.shadowDrawCalls} draws → ${second.shadowDrawCalls} en caché; ${first.shadowMapBytes/1048576} MiB → ${off.shadowMapBytes} bytes al desactivar (solo textura auxiliar).`;
            auditSuite.log('Shadow GPU audit',window.shadowAudit);
        } catch(err){$('message').textContent=`Error auditoría: ${err.message}`;auditSuite.error(err);}
        finally {
            sh.enabled=saved.enabled;sh.resolution=saved.resolution;sh.cache=saved.cache;point.castShadows=saved.point;spot.castShadows=saved.spot;sunlight.castShadows=saved.sun;sunlight.intensity=saved.intensity;sunlight.shadowCascades=saved.cascades;
            r.occlusion.enabled=oldOcclusion;button.disabled=false;if(wasRunning)startReferenceLoop.call(engine);
        }
    };
    $('cascadeAudit').onclick=async()=>{
        const sh=r.shadows,env=r.environment,entities=[],lights=[...(engine.world.components.get('light')??[])].map(c=>[c,c.enabled]);
        const saved={running:engine.running,enabled:sh.enabled,resolution:sh.resolution,cache:sh.cache,coarseCulling:sh.coarseCulling,maxViews:sh.maxViews,background:env.background,weather:env.weather,fog:r.fog.enabled,occlusion:r.occlusion.enabled,lod:r.lod.enabled,debug:r.lod.debug,culling:r.culling,metrics:r.geometryMetricsInterval};
        engine.stop();r.device.pushErrorScope('validation');
        const create=name=>{const e=engine.createActant(name);entities.push(e);return e;};
        const add=(name,pos,scale,castShadows)=>{const e=object(name,box,objects,pos,scale,[.8,.8,.8,1]);entities.push(e);e.updateComponent('render',{castShadows,lod:false,impostor:false});return e;};
        
        try{
            for(const [c] of lights)c.actant.setComponentEnabled('light',false);
            env.weather=new saved.weather.constructor();env.background=false;r.fog.enabled=false;r.occlusion.enabled=false;r.lod.enabled=false;r.lod.debug=false;r.culling=true;r.geometryMetricsInterval=0;
            sh.enabled=true;sh.resolution=256;sh.cache=true;sh.maxViews=8;
            const cam=create('Cascade audit camera');cam.transform.setPosition(0,10005,4);cam.addComponent('camera',{target:[0,10000,-8],fov:60,near:.1,far:60});
            add('Cascade receiver',[0,9999.5,-12],[20,1,32],false);
            add('Near caster',[-1,10001,-3],[1.5,2,1.5],true);add('Far caster',[1,10001,-15],[1.5,2,1.5],true);
            const outside=add('Out of light volume',[0,-1000,0],[1,1,1],true);outside.updateComponent('render',{material:groundMat});
            const sun=create('Cascade audit sun').addComponent('light',{type:'directional',direction:[-.4,-1,-.3],color:[1,1,1],intensity:3,castShadows:true,shadowDistance:36,shadowCascades:2,shadowSplitLambda:.5});
            const sample=async()=>{r.render(cam);const pixels=await r.readHDR();return {pixels,stats:{...r.stats}};};
            sh.enabled=false;const off=await sample();sh.enabled=true;const on=await sample(),repeat=await sample();
            const changed=delta(off.pixels,on.pixels),repeatDelta=delta(on.pixels,repeat.pixels);
            const stats=on.stats,texels=stats.shadowCascadeTexelMeters;
            if(!changed||repeatDelta||stats.shadowCascades!==2||stats.shadowViews!==2||repeat.stats.shadowCachedViews!==2||repeat.stats.shadowDrawCalls!==0||!(texels[0]<texels[1]))throw Error('Cascade HDR/cache mismatch '+JSON.stringify({changed,repeatDelta,views:stats.shadowViews,cascades:stats.shadowCascades,cached:repeat.stats.shadowCachedViews,texels}));
            sh.cache=false;sh.coarseCulling=false;const full=await sample();sh.coarseCulling=true;const coarse=await sample();sh.cache=true;
            const broadPhase={differentChannels:delta(full.pixels,coarse.pixels),fullDraws:full.stats.shadowDrawCalls,coarseDraws:coarse.stats.shadowDrawCalls,fullDispatches:full.stats.shadowDispatches,coarseDispatches:coarse.stats.shadowDispatches,rejectedBatches:coarse.stats.shadowCoarseRejectedBatches,rejectedInstances:coarse.stats.shadowCoarseRejectedInstances};
            if(broadPhase.differentChannels||!broadPhase.rejectedBatches||broadPhase.coarseDraws>=broadPhase.fullDraws)throw Error('Shadow broad-phase mismatch '+JSON.stringify(broadPhase));
            sun.shadowCascades=1;const legacy=await sample();sun.shadowCascades=2;const returned=await sample();const returnDelta=delta(on.pixels,returned.pixels);
            if(legacy.stats.shadowViews!==1||returned.stats.shadowViews!==2||returnDelta)throw Error('Cascade switch mismatch '+JSON.stringify({returnDelta,legacyViews:legacy.stats.shadowViews,returnedViews:returned.stats.shadowViews}));
            sun.shadowFilter='pcss';sun.shadowAngularRadius=12;sun.shadowMaxPenumbra=12;
            const soft=await sample(),softRepeat=await sample();
            const softChanged=delta(returned.pixels,soft.pixels),softRepeatDelta=delta(soft.pixels,softRepeat.pixels);
            sun.shadowFilter='pcf';const restored=await sample();const softRestoreDelta=delta(returned.pixels,restored.pixels);
            if(!softChanged||softRepeatDelta||softRestoreDelta||soft.stats.shadowPCSSViews!==2||soft.stats.shadowCachedViews!==2||soft.stats.shadowDrawCalls!==0||soft.stats.shadowMapBytes!==returned.stats.shadowMapBytes)throw Error('PCSS HDR/cache mismatch '+JSON.stringify({softChanged,softRepeatDelta,softRestoreDelta,views:soft.stats.shadowPCSSViews,cached:soft.stats.shadowCachedViews,draws:soft.stats.shadowDrawCalls}));
            // Move an existing caster outside both light volumes. A forced
            // redraw must agree with the spatially retained depth views.
            outside.transform.setPosition(1,-1000,0);const spatial=await sample();
            sh.cache=false;const spatialReference=await sample();sh.cache=true;
            outside.transform.setPosition(2,10001,-5);const entered=await sample();
            sh.cache=false;const enteredReference=await sample();sh.cache=true;
            outside.transform.setPosition(0,-1000,0);const exited=await sample();
            sh.cache=false;const exitedReference=await sample();sh.cache=true;
            const spatialCache={cachedViews:spatial.stats.shadowSpatiallyCachedViews,draws:spatial.stats.shadowDrawCalls,referenceDraws:spatialReference.stats.shadowDrawCalls,differentChannels:delta(spatial.pixels,spatialReference.pixels),enterDifferentChannels:delta(entered.pixels,enteredReference.pixels),exitDifferentChannels:delta(exited.pixels,exitedReference.pixels),enterDraws:entered.stats.shadowDrawCalls,exitDraws:exited.stats.shadowDrawCalls};
            if(spatialCache.cachedViews!==2||spatialCache.draws!==0||!spatialCache.referenceDraws||spatialCache.differentChannels||spatialCache.enterDifferentChannels||spatialCache.exitDifferentChannels||!spatialCache.enterDraws||!spatialCache.exitDraws)throw Error('Spatial shadow cache mismatch '+JSON.stringify(spatialCache));
            // Noncaster-only structural changes must preserve depth maps. Compare
            // with a forced redraw for identical geometry, then toggle casting.
            const receiver=add('Streamed noncaster',[-2,10001,-7],[1,1,1],false);
            const addedReceiver=await sample();sh.cache=false;const addedReference=await sample();sh.cache=true;
            receiver.updateComponent('render',{castShadows:true});const addedCaster=await sample();
            sh.cache=false;const casterReference=await sample();sh.cache=true;
            receiver.updateComponent('render',{castShadows:false});const removedCaster=await sample();
            sh.cache=false;const removedCasterReference=await sample();sh.cache=true;
            receiver.destroy();const removedReceiver=await sample();sh.cache=false;const removedReference=await sample();sh.cache=true;
            const structuralCache={addCachedViews:addedReceiver.stats.shadowCachedViews,removeCachedViews:removedReceiver.stats.shadowCachedViews,addDraws:addedReceiver.stats.shadowDrawCalls,removeDraws:removedReceiver.stats.shadowDrawCalls,referenceDraws:addedReference.stats.shadowDrawCalls,addDifferentChannels:delta(addedReceiver.pixels,addedReference.pixels),removeDifferentChannels:delta(removedReceiver.pixels,removedReference.pixels),casterAddDraws:addedCaster.stats.shadowDrawCalls,casterRemoveDraws:removedCaster.stats.shadowDrawCalls,casterAddDifferentChannels:delta(addedCaster.pixels,casterReference.pixels),casterRemoveDifferentChannels:delta(removedCaster.pixels,removedCasterReference.pixels)};
            if(structuralCache.addCachedViews!==2||structuralCache.removeCachedViews!==2||structuralCache.addDraws||structuralCache.removeDraws||!structuralCache.referenceDraws||structuralCache.addDifferentChannels||structuralCache.removeDifferentChannels||!structuralCache.casterAddDraws||!structuralCache.casterRemoveDraws||structuralCache.casterAddDifferentChannels||structuralCache.casterRemoveDifferentChannels)throw Error('Structural shadow cache mismatch '+JSON.stringify(structuralCache));
            let softTiming=null;
            const profiler=r.profiler,interval=profiler.interval;
            if(profiler.supported){
                const records={pcf:[],pcss:[]};
                try{
                    await waitForGPUProfile(r);
                    for(const order of [['pcf','pcss'],['pcss','pcf']])for(const mode of order){
                        sun.shadowFilter=mode;profiler.interval=0;
                        r.render(cam);await waitForGPUProfile(r);profiler.interval=1;
                        for(let i=0;i<4;i++){
                            profiler.last=-Infinity;r.render(cam);const frame=r.renderSerial;await waitForGPUProfile(r);const t=profiler.sample;
                            if(t?.frame!==frame||t.gpuMs==null||t.truncated||t.passes['HDR opaque']==null)throw Error('PCSS timestamp incomplete');
                            records[mode].push({gpu:t.gpuMs,hdr:t.passes['HDR opaque']});
                        }
                    }
                    softTiming=Object.fromEntries(Object.entries(records).map(([k,a])=>[k,{gpuMs:summarizeSamples(a.map(v=>v.gpu)),hdrMs:summarizeSamples(a.map(v=>v.hdr))}]));
                }finally{profiler.interval=interval;sun.shadowFilter='pcf';}
            }
            auditSuite.log('Cascaded shadows GPU audit JSON', JSON.stringify({mode:'Isolated HDR fixture, native depth maps and cache; no sustained timing benchmark',changed,repeatDelta,returnDelta,legacyDifferentChannels:delta(legacy.pixels,on.pixels),splits:stats.shadowCascadeSplits,texels,legacyBytes:legacy.stats.shadowMapBytes,cascadeBytes:stats.shadowMapBytes,cachedViews:repeat.stats.shadowCachedViews,cachedDraws:repeat.stats.shadowDrawCalls,broadPhase,spatialCache,structuralCache,pcss:{changedChannels:softChanged,repeatDelta:softRepeatDelta,restoreDelta:softRestoreDelta,views:soft.stats.shadowPCSSViews,cachedViews:soft.stats.shadowCachedViews,shadowDraws:soft.stats.shadowDrawCalls,additionalMapBytes:soft.stats.shadowMapBytes-returned.stats.shadowMapBytes,timing:softTiming}}));
        }finally{
            for(const e of entities.reverse())e.destroy();for(const [c,enabled] of lights)c.actant.setComponentEnabled('light',enabled);
            Object.assign(sh,{enabled:saved.enabled,resolution:saved.resolution,cache:saved.cache,coarseCulling:saved.coarseCulling,maxViews:saved.maxViews});env.background=saved.background;env.weather=saved.weather;r.fog.enabled=saved.fog;r.occlusion.enabled=saved.occlusion;r.lod.enabled=saved.lod;r.lod.debug=saved.debug;r.culling=saved.culling;r.geometryMetricsInterval=saved.metrics;
            try{r.render(camera);await r.device.queue.onSubmittedWorkDone();}finally{const error=await r.device.popErrorScope();if(saved.running)startReferenceLoop.call(engine);if(error)throw Error(error.message);}
        }
    };
    $('occlusionAudit').onclick = async () => {
        const button=$('occlusionAudit');button.disabled=true;
        const wasRunning=engine.running, saved={enabled:r.occlusion.enabled,culling:r.culling,shadows:r.shadows.enabled,scale:r.resolutionScale,cache:r.occlusion.cache};
        engine.stop();const temporary=[];
        try {
            r.shadows.enabled=false;r.culling=true;r.occlusion.cache=true;
            // Isolated scene above the city, so the expected counts are exact.
            const auditCamera=engine.createActant('Hi-Z audit camera');temporary.push(auditCamera);
            auditCamera.transform.setPosition(0,10000,200);
            auditCamera.addComponent('camera',{target:[0,10000,180],fov:60,near:.1,far:35});
            // Scale test geometry in X to also work in portrait mode.
            const aspect=Math.max(.01,r.width/r.height), sx=Math.min(1,aspect);
            const wall=object('Hi-Z audit wall',box,objects,[0,10000,190],[12*sx,12,1]);temporary.push(wall);
            wall.updateComponent('render',{occluder:true,castShadows:false,lod:false,impostor:false});
            for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
                const e=object('Hi-Z hidden target',box,objects,[x*.65*sx,10000+y*.65,180],[.25*sx,.25,.25]);temporary.push(e);e.updateComponent('render',{castShadows:false,lod:false,impostor:false});
            }
            async function frame(){
                engine.device.pushErrorScope('validation');let visible,geometry;
                try{r.captureGeometry=true;r.render(auditCamera);geometry=await r.measureGeometry();visible=geometry.visibleInstances;}
                finally{const err=await engine.device.popErrorScope();if(err)throw Error(err.message);}
                return {...r.stats,visible,geometry};
            }
            r.occlusion.enabled=false;const frustum=await frame();
            r.occlusion.enabled=true;const hiz=await frame();const cached=await frame();
            if(!cached.occlusionCached||cached.visible!==hiz.visible||cached.occlusionDrawCalls!==0||cached.occlusionDispatches!==0)throw Error('Hi-Z cache mismatch');
            if(frustum.geometry.submittedTriangles!==312||hiz.geometry.submittedTriangles!==12||hiz.geometry.occlusionRejected!==25)throw Error('GPU geometry counters mismatch: '+JSON.stringify({frustum:frustum.geometry,hiz:hiz.geometry}));
            if(frustum.visible!==26||hiz.visible!==1)throw Error(`Expected 26 → 1; got ${frustum.visible} → ${hiz.visible}`);
            wall.transform.setPosition(0,10000,230);const revealed=await frame();
            if(revealed.visible!==25)throw Error(`Expected 25 revealed; got ${revealed.visible}`);
            wall.transform.setPosition(0,10000,190);r.setResolutionScale(saved.scale===.5?.75:.5);const resized=await frame();
            if(resized.visible!==1)throw Error(`Resize: expected 1, got ${resized.visible}`);
            wall.updateComponent('render',{occluder:false});
            // Main city's occluders still exist, but are outside this camera. The
            // pyramid should contain only far depth, so no false rejections.
            const emptyDepth=await frame();if(emptyDepth.visible!==26)throw Error(`Empty depth: ${emptyDepth.visible}`);
            r.occlusion.enabled=false;const off=await frame();
            if(off.hiZBytes!==0||off.occlusionDrawCalls!==0||off.occlusionDispatches!==0)throw Error('Hi-Z release mismatch');
            for(const e of temporary.splice(0).reverse())e.destroy();
            r.setResolutionScale(saved.scale);r.shadows.enabled=saved.shadows;
            async function cityFrame(on){r.occlusion.enabled=on;r.captureGeometry=true;r.render(camera);const geometry=await r.measureGeometry();return {...r.stats,visible:geometry.visibleInstances,geometry};}
            const cityFrustum=await cityFrame(false),cityFrustumWarm=await cityFrame(false),cityHiZ=await cityFrame(true),cityCached=await cityFrame(true);
            if(cityHiZ.visible>cityFrustum.visible||cityHiZ.visible!==cityCached.visible)throw Error('Scene visibility mismatch');
            window.occlusionAudit={frustum,hiz,cached,revealed,resized,emptyDepth,off,cityFrustum,cityFrustumWarm,cityHiZ,cityCached};
            $('message').textContent=`Hi-Z GPU OK: ${frustum.visible} → ${hiz.visible} visibles; al mover pared ${revealed.visible}; resize OK; memoria Hi-Z OFF = ${off.hiZBytes}. ${scene}: ${cityFrustum.visible} → ${cityHiZ.visible} visibles.`;
            auditSuite.log('Occlusion GPU audit',window.occlusionAudit);auditSuite.log('Occlusion GPU geometry JSON',JSON.stringify(Object.fromEntries(Object.entries(window.occlusionAudit).map(([k,v])=>[k,{...v.geometry,cpuSubmitMs:v.cpuSubmitMs,drawCalls:v.drawCalls,localLights:v.localLights,localLightsCulled:v.localLightsCulled}]))));
        }catch(err){$('message').textContent=`Error Hi-Z: ${err.message}`;auditSuite.error(err);}
        finally{for(const e of temporary.reverse())e.destroy();r.occlusion.enabled=saved.enabled;r.occlusion.cache=saved.cache;r.culling=saved.culling;r.shadows.enabled=saved.shadows;r.setResolutionScale(saved.scale);button.disabled=false;if(wasRunning)startReferenceLoop.call(engine);}
    };
    $('postAudit').onclick=async()=>{
        const wasRunning=engine.running, saved={enabled:post.enabled,ao:{...post.ao},bloom:{...post.bloom},streak:{...post.streak},flare:{...post.flare},vignette:{...post.vignette},autoExposure:{...post.autoExposure},grading:{...post.grading},lutEnabled:post.lut.enabled,aaEnabled:post.aa.enabled,sharpenEnabled:post.sharpen.enabled,debug:post.debug,lodDebug:r.lod.debug,shadows:r.shadows.enabled,occlusion:r.occlusion.enabled,culling:r.culling,metrics:r.geometryMetricsInterval,background:r.environment.background,environment:r.environment.enabled};
        engine.stop();const temp=[];
        const assert=(condition,message)=>{if(!condition)throw Error(message);};
        try{
            assert(post.available,post.error||'Postprocessing no disponible');
            post.enabled=true;post.debug='none';r.lod.debug=false;r.shadows.enabled=false;r.occlusion.enabled=false;r.culling=true;r.geometryMetricsInterval=0;r.environment.enabled=false;r.environment.background=false;
            const auditCam=engine.createActant('Post audit camera');temp.push(auditCam);auditCam.transform.setPosition(0,10002,10);auditCam.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:40});
            r.resize();const sx=Math.min(1,Math.max(.05,r.width/r.height));
            const testObject=(name,material,pos,scale)=>{const e=object(name,box,material,pos,scale);temp.push(e);e.updateComponent('render',{castShadows:false,lod:false,impostor:false});return e;};
            testObject('Post floor',groundMat,[0,9998.6,0],[12,1,12]);
            testObject('Post bright surface',glow,[2*sx,10000,0],[1.5*sx,1.5,1.5]);
            testObject('Post contact cube',objects,[-2*sx,9999.6,0],[2*sx,2,2]);
            const source=engine.createActant('Post flare source');temp.push(source);source.transform.setPosition(0,10000,0);source.addComponent('light',{type:'point',range:5,intensity:1,color:[1,1,1],lensFlare:true,flareIntensity:10});
            Object.assign(post.ao,{enabled:true,mode:'ssao',quality:'low',radius:2,strength:1});Object.assign(post.bloom,{enabled:true,quality:'low',mode:'classic',threshold:.1,intensity:.2});Object.assign(post.streak,{enabled:true,intensity:.2,length:5});Object.assign(post.flare,{enabled:true,hdr:false,intensity:1});post.vignette.enabled=false;post.autoExposure.enabled=false;post.grading.enabled=false;post.lut.enabled=false;post.aa.enabled=false;post.sharpen.enabled=false;post.streak.quality='low';post.streak.threshold=.1;
            async function postFrame(){engine.device.pushErrorScope('validation');try{r.render(auditCam);await engine.device.queue.onSubmittedWorkDone();}finally{const validation=await engine.device.popErrorScope();if(validation)throw Error(validation.message);}}
            await postFrame();
            const range=t=>{let min=65535,max=0;for(let i=0;i<t.data.length;i+=4){min=Math.min(min,t.data[i]);max=Math.max(max,t.data[i]);}return {width:t.width,height:t.height,minHalf:min,maxHalf:max};};
            const legacyAO=await post.readTarget('ao'),ao=range(legacyAO),bloom=range(await post.readTarget('bloom')),streak=range(await post.readTarget('streak')),visible=(await post.readTarget('visibility')).data[0];const active=post.stats();
            assert(ao.minHalf<0x3c00&&ao.maxHalf===0x3c00,'SSAO: no se encontró oclusión de contacto o fondo válido');assert(bloom.maxHalf>0&&streak.maxHalf>0,'Bloom/anamórfico: señal HDR vacía');assert(visible===0x3c00,'Lens flare: fuente visible no detectada');
            const aoTarget=post.targets.get('ao').texture;
            post.ao.mode='horizon';await postFrame();const horizonMap=await post.readTarget('ao'),horizonAO=range(horizonMap);const horizonStats=post.stats();
            let aoDifferent=0;for(let i=0;i<legacyAO.data.length;i+=4)aoDifferent+=Number(legacyAO.data[i]!==horizonMap.data[i]);
            assert(horizonAO.minHalf<0x3c00&&horizonAO.maxHalf===0x3c00&&aoDifferent>0,'Horizon AO: missing contact or unchanged output');
            assert(post.targets.get('ao').texture===aoTarget&&horizonStats.postBytes===active.postBytes&&horizonStats.postDrawCalls===active.postDrawCalls,'Horizon AO changed resource/pass count');
            post.ao.mode='ssao';await postFrame();const returnedAO=await post.readTarget('ao');let aoRestoreDelta=0;for(let i=0;i<legacyAO.data.length;i+=4)aoRestoreDelta+=Number(legacyAO.data[i]!==returnedAO.data[i]);
            assert(aoRestoreDelta===0,'Horizon AO: legacy restore mismatch');
            const horizon={...horizonAO,differentPixels:aoDifferent,restoreDelta:aoRestoreDelta,additionalBytes:horizonStats.postBytes-active.postBytes,additionalDraws:horizonStats.postDrawCalls-active.postDrawCalls,timing:null};
            const profiler=r.profiler,interval=profiler.interval;
            if(profiler.supported){const records={ssao:[],horizon:[]};try{
                await waitForGPUProfile(r);
                for(const order of [['ssao','horizon'],['horizon','ssao']])for(const mode of order){
                    post.ao.mode=mode;profiler.interval=0;r.render(auditCam);await waitForGPUProfile(r);profiler.interval=1;
                    for(let i=0;i<4;i++){profiler.last=-Infinity;r.render(auditCam);const frame=r.renderSerial;await waitForGPUProfile(r);const t=profiler.sample,ms=t?.passes[mode==='horizon'?'Horizon AO reduced resolution':'SSAO reduced resolution'];if(t?.frame!==frame||t.truncated||ms==null)throw Error('AO timestamp incomplete');records[mode].push(ms);}
                }
                horizon.timing=Object.fromEntries(Object.entries(records).map(([mode,values])=>[mode,summarizeSamples(values)]));
            }finally{profiler.interval=interval;post.ao.mode='ssao';}}
            const impulse=await post.auditStreakImpulse();assert(impulse.centerHalf>0&&impulse.secondaryPeaks===0&&impulse.activeRows===1,'Anamórfico: impulso discontinuo '+JSON.stringify(impulse));
            testObject('Post flare wall',objects,[0,10001,5],[4,4,.5]);await postFrame();const hidden=(await post.readTarget('visibility')).data[0];assert(hidden===0,'Lens flare: pared no oculta la fuente');
            post.autoExposure.enabled=true;await postFrame();const exposureStart=await post.readExposure();for(let i=0;i<12;i++)await postFrame();const exposureEnd=await post.readExposure();assert(Number.isFinite(exposureEnd.value)&&exposureEnd.target>0&&exposureEnd.luminance>0,'Exposición GPU inválida');assert(Math.abs(exposureEnd.value-exposureEnd.target)<=Math.abs(exposureStart.value-exposureEnd.target)+.0001,'Adaptación no converge');
            post.enabled=false;await postFrame();const off=post.stats();assert(off.postBytes===0&&off.postDrawCalls===1,'Post: recursos o pases no liberados');
            const result={ao,horizon,bloom,streak,flareVisibleHalf:visible,flareOccludedHalf:hidden,impulse,exposureStart,exposureEnd,active,off};window.postAudit=result;auditSuite.log('Post GPU audit JSON',JSON.stringify(result));$('message').textContent='Post GPU OK: SSAO, bloom, anamórfico, flare visible/oculto y liberación.';
        }catch(err){$('message').textContent='Error post: '+err.message;auditSuite.error(err);}
        finally{for(const e of temp.reverse())e.destroy();Object.assign(post.ao,saved.ao);Object.assign(post.bloom,saved.bloom);Object.assign(post.streak,saved.streak);Object.assign(post.flare,saved.flare);Object.assign(post.vignette,saved.vignette);Object.assign(post.autoExposure,saved.autoExposure);Object.assign(post.grading,saved.grading);post.lut.enabled=saved.lutEnabled;post.aa.enabled=saved.aaEnabled;post.sharpen.enabled=saved.sharpenEnabled;post.enabled=saved.enabled;post.debug=saved.debug;r.lod.debug=saved.lodDebug;r.shadows.enabled=saved.shadows;r.occlusion.enabled=saved.occlusion;r.culling=saved.culling;r.geometryMetricsInterval=saved.metrics;r.environment.background=saved.background;r.environment.enabled=saved.environment;if(wasRunning)startReferenceLoop.call(engine);}
    };
    $('lutAudit').onclick=async()=>{const running=engine.running;engine.stop();try{engine.device.pushErrorScope('validation');let result;try{result=await post.auditLUT();}finally{const e=await engine.device.popErrorScope();if(e)throw Error(e.message);}auditSuite.log('LUT GPU audit JSON',JSON.stringify(result));$('message').textContent='LUT GPU OK: interpolación 3D e intensidades 0/50/100%.';}catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{if(running)startReferenceLoop.call(engine);}};
    $('screenAudit').onclick=async()=>{const running=engine.running;engine.stop();try{engine.device.pushErrorScope('validation');let result;try{result=await post.auditScreen();}finally{const e=await engine.device.popErrorScope();if(e)throw Error(e.message);}auditSuite.log('Screen GPU audit JSON',JSON.stringify(result));$('message').textContent='AA y sharpening GPU OK.';}catch(err){$('message').textContent=err.message;auditSuite.error(err);}finally{if(running)startReferenceLoop.call(engine);}};
    $('postBenchmark').onclick=async()=>{try{$('message').textContent='Comparando GPU con post OFF / Rendimiento / Actual...';const result=await benchmarkPost(engine,camera,{resume:()=>startReferenceLoop.call(engine)});auditSuite.log('Post benchmark GPU JSON',JSON.stringify({...result,scene}));const p=result.profiles;$('message').textContent=`GPU P50: OFF ${p.off.gpuMs.p50.toFixed(3)} ms · Rendimiento ${p.performance.gpuMs.p50.toFixed(3)} ms · Actual ${p.current.gpuMs.p50.toFixed(3)} ms.`;}catch(err){$('message').textContent=err.message;auditSuite.error(err);}};
    $('fogAudit').onclick=async()=>{
        const running=engine.running,saved={fog:{...r.fog},background:r.environment.background,clear:r.clearColor,debug:r.lod.debug,occlusion:r.occlusion.enabled};let cam,plane,mesh,mat;engine.stop();r.lod.debug=false;r.occlusion.enabled=false;r.environment.background=false;r.clearColor=[0,0,1,1];
        try{
            cam=engine.createActant('Fog audit camera');cam.transform.setPosition(0,10000,0);cam.addComponent('camera',{target:[0,10000,-1],near:.1,far:100,fov:60});
            mesh=r.createMesh({vertices:new Float32Array([-1,-1,0,0,0,1,0,0,1,-1,0,0,0,1,1,0,1,1,0,0,0,1,1,1,-1,1,0,0,0,1,0,1]),indices:new Uint16Array([0,1,2,0,2,3]),radius:Math.SQRT2});mat=r.createMaterial({color:[1,0,0,1],unlit:true});plane=object('Fog audit plane',mesh,mat,[0,10000,-10],[5,5,1]);plane.updateComponent('render',{castShadows:false,lod:false,impostor:false});
            const results=[];
            for(const mode of ['off','global','distance','dense'])for(const depth of [10,90]){
                Object.assign(r.fog,{enabled:mode!=='off',mode:mode==='off'?'global':mode,density:.025,start:.4,end:.8,intensity:1,color:[0,0,1]});plane.transform.setPosition(0,10000,-depth);plane.transform.setScale(depth*.3,depth*.3,1);
                engine.device.pushErrorScope('validation');let pixels;try{r.render(cam);pixels=await r.readHDR();}finally{const err=await engine.device.popErrorScope();if(err)throw Error(err.message);}
                const i=(Math.floor(r.height/2)*r.width+Math.floor(r.width/2))*4,actual=[...pixels.subarray(i,i+3)],u=fogUniform(r.fog,100,r.clearColor,false),amount=fogAmount(depth,depth,u.color,u.params),expected=[half(1-amount),0,half(amount)];results.push({mode,depth,actual,expected});
                if(actual.some((v,i)=>Math.abs(v-expected[i])>8))throw Error('Fog GPU mismatch: '+JSON.stringify(results.at(-1)));
            }
            auditSuite.log('Fog GPU audit JSON',JSON.stringify({scene,results}));$('message').textContent='Niebla GPU OK: modos y distancias comprobados.';
        }catch(err){auditSuite.error(err);$('message').textContent=err.message;}finally{plane?.destroy();cam?.destroy();if(mat){r.materials.delete(mat);r.resources.release(mat.buffer);}if(mesh){r.meshes.delete(mesh);r.resources.release(mesh.vertex);r.resources.release(mesh.index);}Object.assign(r.fog,saved.fog);r.environment.background=saved.background;r.clearColor=saved.clear;r.lod.debug=saved.debug;r.occlusion.enabled=saved.occlusion;if(running)startReferenceLoop.call(engine);}
    };
    $('materialAudit').onclick=async()=>{
        const running=engine.running,debug=r.lod.debug,temp=[],mats=[],textures=[],savedTransparency=r.transparentBatchingEnabled,savedOcclusion=r.occlusion.enabled;let mesh;
        engine.stop();r.lod.debug=false;
        try{
            const camera=engine.createActant('Alpha audit camera');temp.push(camera);camera.transform.setPosition(0,10000,10);camera.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:30});
            mesh=r.createMesh({vertices:new Float32Array([-1,-1,0,0,0,1,0,0,1,-1,0,0,0,1,1,0,1,1,0,0,0,1,1,1,-1,1,0,0,0,1,0,1]),indices:new Uint16Array([0,1,2,0,2,3]),radius:Math.SQRT2});
            const mat=opts=>{const m=r.createMaterial({unlit:true,...opts});mats.push(m);return m;};
            const add=(name,m,z)=>{const e=object(name,mesh,m,[0,10000,z],[2,2,2]);temp.push(e);return e;};
            const background=add('Blue background',mat({color:[0,0,1,1]}),0);
            // Deliberately create nearer transparent surface first to verify sorting.
            const near=add('Green blend',mat({color:[0,1,0,.5],alphaMode:'blend'}),3);
            const far=add('Red blend',mat({color:[1,0,0,.5],alphaMode:'blend'}),2);
            const cut=r.createTexture(1,1,new Uint8Array([255,255,255,0]));textures.push(cut);
            const maskMaterial=mat({color:[1,1,1,1],texture:cut,alphaMode:'mask'});
            const mask=add('Alpha cutout',maskMaterial,4);mask.updateComponent('render',{occluder:true});
            async function sample(){engine.device.pushErrorScope('validation');try{r.render(camera);const a=await r.readHDR();const i=(Math.floor(r.height/2)*r.width+Math.floor(r.width/2))*4;return [...a.subarray(i,i+3)];}finally{const err=await engine.device.popErrorScope();if(err)throw Error(err.message);}}
            const blend=await sample();
            near.setEnabled(false);far.setEnabled(false);const hole=await sample();
            r.setMaterialTextures(maskMaterial,{texture:r.white});const solid=await sample();
            mask.setEnabled(false);
            const customMat=await r.createCustomMaterial(`fn customSurface(base:vec3f,worldPosition:vec3f,uv:vec2f,normal:vec3f)->vec3f{return vec3f(.25,.5,1.0);}`,{unlit:true});mats.push(customMat);
            const customActant=add('Custom surface',customMat,4);const custom=await sample();
            const expected={blend:[13312,14336,13312],hole:[0,0,15360],solid:[15360,15360,15360],custom:[13312,14336,15360]};
            const result={blend,hole,solid,custom,expected,sorted:true,maskedOccluder:false};
            // Exercise the exact shared BRDF on GPU at analytically solvable normal incidence.
            const u=GPUBufferUsage,output=engine.device.createBuffer({size:16,usage:u.STORAGE|u.COPY_SRC}),read=engine.device.createBuffer({size:16,usage:u.COPY_DST|u.MAP_READ});
            engine.device.pushErrorScope('validation');
            try{
                const module=engine.device.createShaderModule({code:directBRDFWGSL+`@group(0) @binding(0) var<storage,read_write> brdfResults:array<f32>; @compute @workgroup_size(1) fn main(){let n=vec3f(0,0,1);let base=vec3f(.5);let white=vec3f(1);brdfResults[0]=brdf(n,n,n,base,0.0,.5,white).x;brdfResults[1]=brdf(n,n,n,base,0.0,.045,white).x;brdfResults[2]=brdf(n,n,n,base,1.0,.5,white).x;brdfResults[3]=brdf(n,n,-n,base,0.0,.5,white).x;}`});
                const pipeline=await engine.device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}}),group=engine.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:output}}]});
                const encoder=engine.device.createCommandEncoder(),pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end();encoder.copyBufferToBuffer(output,0,read,0,16);engine.device.queue.submit([encoder.finish()]);await read.mapAsync(GPUMapMode.READ);
                const actual=Array.from(new Float32Array(read.getMappedRange()));read.unmap();
                const dielectric=rough=>.48/Math.PI+.01/(Math.PI*rough**4),reference=[dielectric(.5),dielectric(.045),.125/(Math.PI*.5**4),0];
                const relativeError=Math.max(...actual.map((x,i)=>Math.abs(x-reference[i])/Math.max(1,reference[i])));
                if(!Number.isFinite(relativeError)||relativeError>1e-4)throw Error('Direct BRDF analytic mismatch '+JSON.stringify({actual,reference,relativeError}));result.directBRDF={actual,reference,relativeError};
            }finally{output.destroy();read.destroy();const err=await engine.device.popErrorScope();if(err)throw Error(err.message);}
            for(const k of ['blend','hole','solid','custom'])if(result[k].some((x,i)=>Math.abs(x-expected[k][i])>2))throw Error('Material GPU '+k+': '+JSON.stringify(result));
            // Overlapping planes with different instance colors in an identical
            // material, interleaved with a second material. Compare old and new.
            customActant.setEnabled(false);const shared=mat({color:[1,1,1,.5],alphaMode:'blend'}),other=mat({color:[1,1,0,.5],alphaMode:'blend'});
            for(const [z,color] of [[1,[1,0,0,1]],[2,[0,1,0,1]],[4,[0,0,1,1]]]){const e=add('Shared blend '+z,shared,z);e.updateComponent('render',{color});}
            add('Interleaved blend',other,3);r.occlusion.enabled=false;r.transparentBatchingEnabled=false;const reference=await sample();
            r.transparentBatchingEnabled=true;const ordered=await sample();const runs=r.transparentOrder.runs.filter(run=>run.batch.material===shared);
            const grouped={reference,ordered,maxCodeDelta:Math.max(...reference.map((v,i)=>Math.abs(v-ordered[i]))),runs:runs.map(run=>run.count)};
            if(grouped.maxCodeDelta>2||!grouped.runs.some(n=>n>1)||grouped.runs.length!==2)throw Error('Ordered blend GPU mismatch: '+JSON.stringify(grouped));result.orderedBlend=grouped;
            auditSuite.log('World axes GPU audit JSON',JSON.stringify(await auditWorldAxes(engine,camera)));
            auditSuite.log('Scene roundtrip GPU audit JSON',JSON.stringify(await auditSceneRoundtrip(engine,camera)));
            result.specularAA=await auditSpecularAA(engine,camera);
            result.independentAO=await auditIndependentAO(engine,camera);
            result.emissiveHDR=await auditEmissiveHDR(engine,camera);
            result.tangentBasis=await auditTangentBasis(engine,camera);
            result.wetness=await auditWetness(engine,camera);
            const puddles=await auditPuddles(engine,camera);auditSuite.log('Puddles GPU audit JSON',JSON.stringify(puddles));auditSuite.log('Snow cover GPU audit JSON',JSON.stringify(await auditSnowCover(engine,camera)));auditSuite.log('Water GPU audit JSON',JSON.stringify(await auditWater(engine,camera)));
            auditSuite.log('Material GPU audit JSON',JSON.stringify(result));$('message').textContent='Material GPU OK: mezcla ordenada, máscara y WGSL personalizado.';
        }catch(err){$('message').textContent=err.message;auditSuite.error(err);}
        finally{for(const e of temp)e.destroy();for(const m of mats){r.materials.delete(m);r.resources.release(m.buffer);}for(const t of textures)r.releaseTexture(t);if(mesh){r.meshes.delete(mesh);r.resources.release(mesh.vertex);r.resources.release(mesh.index);}r.lod.debug=debug;r.transparentBatchingEnabled=savedTransparency;r.occlusion.enabled=savedOcclusion;if(running)startReferenceLoop.call(engine);}
    };
    if(scene==='character'){$('physicsLab').onclick();engine.animation.update(0,camera);}
    // Discover audit buttons from their IDs. Register the same protected action
    // for the single button and for the sequenced runner.
    const auditButtons=[...document.querySelectorAll('aside button[id]')].filter(b=>isAuditId(b.id));
    const controls=()=>[...document.querySelectorAll('aside button, aside input, aside select')];
    const actionIds=new Set([...auditButtons.map(b=>b.id),...['crowdPreview','glbCrowdPreview','glbInstanceAudit','skinCullingAudit','animationWallAudit','cpuAnimationCullingAudit','glbCrowdCPUCullingAudit','morphLODAudit','glbCrowdMorphLODAudit','glbCrowdTransparencyAudit','skeletalLODGpuAudit','glbCrowdSkeletalLODAudit','skeletalLODAudit','skinLODAudit','glbCrowdLODAudit','crowdAudit','fogAudit','mountainAudit','workerMeshAudit','physicsLab','physicsAudit','dynamicAudit','compoundAudit','orientedAudit','jointAudit','anchorJointAudit','hingeAudit','animationAudit','animationBlendAudit','skinAudit','glbAnimatedAudit','glbMorphAudit','glbMorphSample','glbSample','glbClear','streamingAudit','terrainAudit','meshAudit','materialAudit','postAudit','lutAudit','screenAudit','postBenchmark','lutFile','impostorAudit','lodAudit','visible','textureAudit','envAudit','clusterAudit','shadowAudit','occlusionAudit','perfAudit','lodShowcase','glbFile','glbRetargetFile','hdrFile','ktxFile','basisInit']]);
    const needsGLB=new Set(['glbTextureResidencyAudit','glbCrowdSkeletalLODAudit','glbCrowdMorphLODAudit','glbCrowdTransparencyAudit','glbCrowdCPUCullingAudit','glbCrowdLODAudit']);
    for(const id of actionIds){
        const button=$(id),hook=button.type==='file'?'onchange':'onclick',action=button[hook];
        if(typeof action!=='function')throw Error('Missing demo action '+id);
        const protectedAction=async event=>{
            sweep=null;orbitInput.cancel();
            const resumeQuality=engine.quality.suspend(),isAudit=isAuditId(id),autoBacking=r.textureManager.autoBackingEnabled,textureStreaming=r.textureStreamingEnabled,geometryMetrics=r.geometryMetricsInterval;const fog=r.fog.enabled,skinCulling=r.skinning.cullingEnabled,morphLOD=r.skinning.morphLODEnabled;
            const previewEnabled=particlePreview?.enabled,weatherEnabled=engine.weather.enabled;if(isAudit){r.geometryMetricsInterval=0;engine.weather.enabled=false;if(particlePreview)particlePreview.enabled=false;}
            if(['skinAudit','retargetAudit','blendSpaceAudit','graphBlendAudit','blendTreeAudit','animationStateAudit','animationBlendAudit','glbAnimatedAudit','glbMorphAudit','glbInstanceAudit','crowdAudit'].includes(id))r.skinning.cullingEnabled=false;
            if(!['mountainAudit','postBenchmark','perfAudit','visible','envAudit','lodShowcase'].includes(id))r.fog.enabled=false;
            try{if(isAudit){if(r.geometryPending)await r.geometryPending;const tm=r.textureManager;tm.autoBackingEnabled=false;tm.backingDemand=null;r.textureStreamingEnabled=false;if(tm.backingJob)await tm.backingJob;for(const h of tm.handles)if(h.source.levels.some(l=>l.archived))await tm.restoreSource(h);}if(['glbInstanceAudit','retargetAudit','blendSpaceAudit','graphBlendAudit','blendTreeAudit','animationStateAudit','animationBlendAudit','glbAnimatedAudit','glbMorphAudit','skinLODAudit','skinCullingAudit','animationWallAudit','cpuAnimationCullingAudit','crowdAudit','skinAudit'].includes(id))r.skinning.morphLODEnabled=false;if(!['crowdPreview','glbCrowdPreview'].includes(id))closeCrowd();if(id!=='lodShowcase')closeShowcase();if(city&&id!=='physicsLab')closePhysicsLab();await action(event);}finally{if(isAudit){r.geometryMetricsInterval=geometryMetrics;r.textureManager.autoBackingEnabled=autoBacking;r.textureManager.backingLastTick=null;r.textureStreamingEnabled=textureStreaming;}r.skinning.cullingEnabled=skinCulling;r.skinning.morphLODEnabled=morphLOD;r.fog.enabled=fog;if(isAudit){engine.weather.enabled=weatherEnabled;if(particlePreview)particlePreview.enabled=previewEnabled;}resumeQuality();}
        };
        if(isAuditId(id))auditSuite.register(id,button.textContent.trim(),()=>protectedAction(),()=>id==='mountainAudit'&&!mountain?'Requiere escena Mountain':id==='shadowAudit'&&!city?'Requiere escena City':needsGLB.has(id)&&!importedModel?.animations.length?'Requiere GLB animado importado':null,{experimentalFailure:id==='lightmapLODAudit'?knownUV2LODFailure:null});
        button[hook]=async event=>{await auditLock.run(controls(),async()=>{const entry=auditSuite.entries.get(id);if(entry){const record=await auditSuite.runOne(entry);if(record.status==='failed')$('message').textContent=record.errors.join(' · ');else if(record.status==='skipped')$('message').textContent=record.reason;}else await protectedAction(event);});$('glbAnimation').disabled=!importedModel?.animations.length;updateMorphControls();};
    }
    let lastAuditReport=null;
    $('runAllAudits').onclick=async()=>{
        await auditLock.run(controls(),async()=>{
            const running=engine.running,started=performance.now(),texturesBeforeAudits={...r.textureManager.report(),streamingEnabled:r.textureStreamingEnabled,materialStreamingEnabled:r.materialStreamingEnabled,scan:r.textureStreamingScan};const liveCPUProfile=r.cpuProfiler.report(),liveRebuild={retainedBatches:r.stats.rebuildRetainedBatches??0,retainedInstances:r.stats.rebuildRetainedInstances??0,updatedBatches:r.stats.rebuildUpdatedBatches??0},liveQuality=engine.quality.report(),liveLighting={lightRoles:engine.inspectBakingLights(),bakeCoverage:engine.inspectBakeCoverage(),bakingLights:r.bakingLights,bakeMethod:engine.bakeMethod,bakeQuality:engine.bakeQuality,hour:Number($('time').value),ibl:r.environment.enabled,iblStrength:Number($('iblStrength').value),shadowFilter:sunlight.shadowFilter,shadowAngle:sunlight.shadowAngularRadius,shadowCascades:sunlight.shadowCascades,shadowDistance:sunlight.shadowDistance,shadowResolution:r.shadows.resolution,ao:r.postprocessing.ao.mode},diagnostics=window.frameDiagnostics(),cameraTests={automatic:window.lastCameraSweep??null,manual:window.lastMouseSweep??null,drag:dragTrace.report(),bakedFloor:bakedFloor?.report()??null};sweep=null;orbitInput.cancel();engine.stop();keys.clear();const disable=()=>controls().forEach(c=>c.disabled=true);
            try{console.log('Texture residency before audits JSON',JSON.stringify(texturesBeforeAudits));r.textureStreamingEnabled=false;r.textureManager.autoBackingEnabled=false;r.textureManager.backingDemand=null;closeCrowd();closeShowcase();const summary=await auditSuite.runAll({onProgress:(i,n,entry)=>{$('auditProgress').textContent=`${i}/${n} · ${entry.label}`;},beforeEach:disable,afterEach:disable});
                lastAuditReport={version:window.demoVersion,scene,texturesBeforeAudits,liveCPUProfile,liveRebuild,liveQuality,liveLighting,diagnostics,cameraTests,timing:engine.clock.report(),lastGLBImport:engine.lastGLBImport,textures:{...r.textureManager.report(),streamingEnabled:texturesBeforeAudits.streamingEnabled},glb:importedModel?{...importedModelInfo,streaming:importedModel.streaming,name:importedModel.root.name,animations:importedModel.animations,instances:Number($('glbCrowdCount').value),clipIndex:Number($('glbAnimation').value)||0}:null,staticStreaming:engine.staticStreaming.report(),visualStreaming:engine.visualStreaming.report(),elapsedMs:performance.now()-started,...summary};window.lastAuditReport=lastAuditReport;const {events=[],browser=[],marks=[],...cadence}=diagnostics;console.info('Frame diagnostics summary JSON',JSON.stringify({scene,hudEnabled,fps:engine.clock.fps,...cadence,eventRecords:events.length,browserRecords:browser.length,markRecords:marks.length}));for(const event of events.slice(-5))console.info('Frame diagnostic event JSON',JSON.stringify(event));for(const event of browser.slice(-3))console.info('Browser long frame JSON',JSON.stringify({...event,scripts:event.scripts?.map(x=>({...x,source:x.source.slice(0,256),function:x.function.slice(0,128),invoker:x.invoker.slice(0,128)}))}));console.info('Last structural rebuild JSON',JSON.stringify(liveRebuild));console.info('Camera drag live JSON',JSON.stringify(cameraTests.drag));console.info('Baked lighting live JSON',JSON.stringify({bake:cameraTests.bakedFloor,...liveLighting}));
                console.log('Complete engine audit summary JSON',JSON.stringify({version:lastAuditReport.version,scene,total:summary.total,completed:summary.completed,failed:summary.failed,skipped:summary.skipped,blockingFailures:summary.blockingFailures,experimentalFailures:summary.experimentalFailures,failures:summary.records.filter(x=>x.status==='failed').map(x=>({id:x.id,knownExperimentalFailure:x.knownExperimentalFailure,errors:x.errors}))}));console.log('Complete engine audit JSON',JSON.stringify(lastAuditReport));$('auditProgress').textContent=`${summary.completed} completadas · ${summary.failed} errores (${summary.blockingFailures} bloqueantes, ${summary.experimentalFailures} experimentales) · ${summary.skipped} omitidas`; $('message').textContent='Informe completo en consola. También podés descargarlo.';
            }finally{r.textureManager.autoBackingEnabled=texturesBeforeAudits.autoBackingEnabled;r.textureManager.backingLastTick=null;r.textureStreamingEnabled=texturesBeforeAudits.streamingEnabled;if(running)startReferenceLoop.call(engine);}
        });$('downloadAuditReport').disabled=!lastAuditReport;$('glbAnimation').disabled=!importedModel?.animations.length;updateMorphControls();
    };
    $('downloadAuditReport').onclick=()=>{if(!lastAuditReport)return;const url=URL.createObjectURL(new Blob([JSON.stringify(lastAuditReport,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`webgpu-audit-${lastAuditReport.version}-${scene}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    if(scene!=='character')$('crowdControls').hidden=true;
    if(!city){for(const id of ['physicsLab','spawn','shadowAudit','spotShadows','pointShadows','sound','scriptToggle'])$(id).hidden=true;}
    // One-time browser smoke check: no readback or wait on normal frames.
    engine.device.pushErrorScope('validation');
    try {
        r.render(camera);
        await engine.device.queue.onSubmittedWorkDone();
    }
    finally {
        const validation = await engine.device.popErrorScope();
        if (validation)
            throw Error(validation.message);
    }
    if(city){
    const culled = await r.measureVisible();
    r.occlusion.enabled=false; r.render(camera);const frustumOnly=await r.measureVisible();
    r.culling = false;
    r.render(camera);
    const uncull = await r.measureVisible();
    r.culling = $('cull').checked;
    r.occlusion.enabled=$('occlusion').checked;
    if (uncull !== r.stats.instances || culled > frustumOnly || frustumOnly > uncull || culled === 0)
        throw Error(`GPU visibility smoke test failed: ${culled}/${uncull}/${r.stats.instances}`);
    // Initial City fixture: solar cascades plus one shadow-casting spot.
    // This check precedes restoring saved panel settings.
    const expectedShadowViews = sunlight.shadowCascades + 1;
    window.demoSmoke = { culled, frustumOnly, uncull, shadowViews:r.stats.shadowViews, shadowCascades:r.stats.shadowCascades, expectedShadowViews };
    if(r.stats.shadowViews !== expectedShadowViews || r.stats.shadowCascades !== sunlight.shadowCascades)
        throw Error(`Initial shadow smoke test failed: ${r.stats.shadowViews}/${expectedShadowViews} views, ${r.stats.shadowCascades}/${sunlight.shadowCascades} solar cascades`);
    }
    if(tabs.restore())applyLOD();
    status.textContent = post.available?'WebGPU activo · prueba GPU OK':'WebGPU activo · post opcional no disponible (ver consola)';
    if(!post.available){console.warn('Post GPU unavailable JSON',JSON.stringify({error:post.error}));for(const id of ['ssao','bloom','streak','flare','vignette','lut','postEnabled'])$(id).checked=false;}
    window.demoReady = true;
    startReferenceLoop.call(engine);
}
catch (err) {
    fail(err);
}
