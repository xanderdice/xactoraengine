import {registerGLBSourceActant} from '../../../src/assets/glb-identity.js';
import {createAnimationRig} from '../../../src/animation/pose.js';
import {World} from '../../../src/core/world.js';
import {serializeScene,sceneLimits} from '../../../src/core/scene.js';
import {Script} from '../../../src/core/scripts.js';

const patrol='asset-00000000-0000-0000-0000-000000000101';
const beacon='asset-00000000-0000-0000-0000-000000000102';
const audioProbe='asset-00000000-0000-0000-0000-000000000103';
const dynamicViewProbe='asset-00000000-0000-0000-0000-000000000115';
const dynamicAudioProbe='asset-00000000-0000-0000-0000-000000000114';
const reparentProbe='asset-00000000-0000-0000-0000-000000000104';
const topologyProbe='asset-00000000-0000-0000-0000-000000000105';
const visualTopologyProbe='asset-00000000-0000-0000-0000-000000000106';
const prefabProbe='asset-00000000-0000-0000-0000-000000000107';
const prefabMotion='asset-00000000-0000-0000-0000-000000000108';
const nativeSpawnProbe='asset-00000000-0000-0000-0000-000000000112';
const streamingProbe='asset-00000000-0000-0000-0000-000000000116';
const streamingPrefab='asset-00000000-0000-0000-0000-000000000117';
const nativePrefabId='asset-00000000-0000-0000-0000-000000000113';
const nativeRetirementProbe='asset-00000000-0000-0000-0000-000000000111';
const prefabIds={A:'asset-00000000-0000-0000-0000-000000000109',B:'asset-00000000-0000-0000-0000-000000000110'};
const binding=(asset,attributes)=>({bindings:[{asset,enabled:true,attributes}]});
// An authored v2 scene, produced by the production codec, with persistent GUIDs,
// nested transforms, a character, dynamic body, colliders and registered scripts.
// It intentionally has no visual assets or remote input.
export function makeWorkerScene(){
    const world=new World(),root=world.createActant('Scene',true,{guid:'worker-scene'});
    const add=(name,guid,p,parent=root)=>{const a=world.createActant(name,true,{guid});parent.addChild(a);a.transform.setPosition(...p);return a;};
    const floor=add('Floor','worker-floor',[0,-.5,0]);floor.addComponent('collider',{type:'box',halfExtents:[10,.5,10]});
    const actor=add('NPC','worker-npc',[0,0,0]);actor.addComponent('npc');actor.addComponent('character',{speed:2,playerInput:false,gravityScale:1});actor.addComponent('script',binding(patrol,{direction:1}));
    const arm=add('Attachment','worker-arm',[0,1,0],actor);arm.addComponent('script',binding(beacon,{rate:2}));
    const tip=add('Tip','worker-tip',[0,0,1],arm);tip.addComponent('collider',{type:'sphere',radius:.08,layer:2,trigger:true});
    const body=add('Ball','worker-ball',[4,2,0]);body.addComponent('collider',{type:'sphere',radius:.25});body.addComponent('rigidbody',{type:'dynamic',mass:1,allowSleep:true});
    const camera=add('Camera','worker-camera',[0,4,-6]);camera.addComponent('camera');camera.addComponent('cameraController',{mode:'lookAt',target:tip.guid,lookHeight:0});
    const marker=add('Disabled marker','worker-marker',[1,2,3]);marker.setEnabled(false);
    return serializeScene(root,{format:'entities'});
}
// Sparse transport workload with the same authored gameplay oracle.
export function makeSnapshotDeltaScene(count=1000){
    if(!Number.isInteger(count)||count<8||count>sceneLimits.maxActants)throw Error('Invalid snapshot fixture size');
    const doc=makeWorkerScene();
    for(let i=0;i<count-8;i++){
        const id='delta-static-'+i;
        doc.entities[id]={...structuredClone(doc.entities['worker-marker']),resource_id:id,name:id,parent:doc.root,enabled:true,components:{}};
        doc.entities[doc.root].children.push(id);
    }
    return doc;
}
export function registerSimulationScripts(scripts){
    class Patrol extends Script{
        onInitialize(){this.engine.physics.setCharacterMove(this.actant,this.attributes.direction,0);}
        onUpdate(){
            const {world,physics,clock}=this.engine,tip=world.guids.get('worker-tip'),m=tip.transform.updateSimulation();
            if(physics.raycast([m[12],m[13],m[14]-1],[0,0,1],{maxDistance:2,layerMask:2,includeTriggers:true})?.actant!==tip)throw Error('Authored attachment collider out of sync');
            if(clock.fixedFrame===30||clock.fixedFrame===45)world.guids.get('worker-marker').setEnabled(clock.fixedFrame===30);
        }
    }
    class Beacon extends Script{
        static updateHz=15;
        onUpdate(){this.actant.transform.rotateAt(0,this.attributes.rate,0);}
    }
    class AudioProbe extends Script{
        onUpdate(){
            const {audio,clock,world}=this.engine,a=world.guids.get('worker-npc');
            switch(clock.fixedFrame){
                case 1:audio.setClipBusVolume('sfx',.35);audio.playClip(a);break;
                case 2:audio.stopClip(a);break;
                case 3:audio.playClip(a);break;
                case 4:a.setEnabled(false);break;
                case 5:a.setEnabled(true);audio.playClip(a);break;
            }
        }
    }
    class DynamicAudioProbe extends Script{
        onUpdate(){
            const {audio,clock,world,scenes}=this.engine;
            const a=world.guids.get('worker-audio-spawn'),marker=world.guids.get('worker-marker'),camera=world.guids.get('worker-camera');
            const source={clip:'asset-worker-audio',bus:'sfx',volume:.5,spatial:true};
            switch(clock.fixedFrame){
                case 1:{
                    marker.setEnabled(true);marker.addComponent('audioListener');camera.addComponent('audioListener');
                    const actor=world.createActant('Spawned audio',true,{guid:'worker-audio-spawn'});scenes.current.addChild(actor);actor.transform.setPosition(2,3,4);actor.addComponent('audioSource',source);
                    audio.setClipBusVolume('sfx',.4);audio.playClip(actor);break;
                }
                case 2:
                    a.removeComponent('audioSource');a.addComponent('audioSource',source);marker.removeComponent('audioListener');break;
                case 3:audio.playClip(a);marker.addComponent('audioListener');break;
                case 4:a.removeComponent('audioSource');camera.removeComponent('audioListener');break;
                case 5:a.addComponent('audioSource',source);audio.playClip(a);break;
                case 6:a.destroy();marker.removeComponent('audioListener');break;
                case 7:audio.setClipBusVolume('sfx',.6);break;
            }
        }
    }
    class DynamicViewProbe extends Script{
        onUpdate(){
            const {world,clock,scenes}=this.engine,marker=world.guids.get('worker-marker'),original=world.guids.get('worker-camera');
            const light=world.guids.get('worker-live-light'),camera=world.guids.get('worker-live-camera');
            const addLight=a=>a.addComponent('light',{type:'spot',direction:[0,-1,0],range:12,intensity:2,castShadows:true});
            const addCamera=a=>{a.addComponent('camera',{near:.2,far:80,fov:50});a.addComponent('cameraController',{mode:'lookAt',target:'worker-npc'});this.engine.camera=a;};
            switch(clock.fixedFrame){
                case 1:{
                    marker.setEnabled(true);marker.addComponent('light',{type:'point',intensity:.3});
                    const l=world.createActant('Runtime light',true,{guid:'worker-live-light'});scenes.current.addChild(l);l.transform.setPosition(1,4,2);addLight(l);
                    const c=world.createActant('Runtime camera',true,{guid:'worker-live-camera'});scenes.current.addChild(c);c.transform.setPosition(6,4,-8);addCamera(c);break;
                }
                case 2:light.updateComponent('light',{intensity:3,castShadows:false});marker.removeComponent('light');marker.addComponent('light',{type:'point',intensity:.4});camera.updateComponent('camera',{near:.3,fov:55});break;
                case 3:light.removeComponent('light');camera.removeComponent('cameraController');camera.removeComponent('camera');this.engine.camera=original;break;
                case 4:addLight(light);addCamera(camera);break;
                case 5:light.destroy();camera.destroy();marker.removeComponent('light');this.engine.camera=original;break;
            }
        }
    }
    class ReparentProbe extends Script{
        onUpdate(){
            const {world,clock}=this.engine,probe=world.guids.get('worker-reparent-probe'),tip=world.guids.get('worker-tip');
            const parent=guid=>world.guids.get('worker-'+guid);
            switch(clock.fixedFrame){
                case 1:parent('marker').addChild(probe);break;
                case 2:parent('floor').addChild(probe);break;
                case 3:parent('arm').addChild(probe);break;
                case 4:parent('floor').addChild(tip);break;
                case 5:parent('arm').addChild(tip);break;
                case 6:parent('scene').addChild(probe);break;
            }
        }
    }
    class Spawned extends Script{
        onUpdate(){this.actant.transform.moveAt(1,0,0);}
        onDestroy(){this.engine.world.guids.get('worker-marker')?.setEnabled(true);}
    }
    class TopologyProbe extends Script{
        onUpdate(){
            const {world,clock,audio,scenes,scripts}=this.engine;
            const spawn=guid=>{const a=world.createActant('Dynamic logic',true,{guid});scenes.current.addChild(a);a.transform.setPosition(2,1,3);a.addComponent('npc');return a;};
            switch(clock.fixedFrame){
                case 1:{
                    const a=spawn('worker-dynamic-first');a.addComponent('collider',{type:'sphere',radius:.2,trigger:true});scripts.add(a,Spawned);
                    audio?.playClip(world.guids.get('worker-retired-probe'));break;
                }
                case 2:
                    world.guids.get('worker-retired-probe').destroy();world.guids.get('worker-dynamic-first').removeComponent('collider');break;
                case 3:
                    world.guids.get('worker-dynamic-first').destroy();spawn(this.attributes.reuse?'worker-dynamic-first':'worker-dynamic-second');break;
                case 4:world.guids.get('worker-dynamic-second').addComponent('collider',{type:'sphere',radius:.3});break;
            }
        }
    }
    class VisualTopologyProbe extends Script{
        onUpdate(){
            const {world,clock,scenes}=this.engine;
            const source=world.guids.get('worker-tip').getComponent('render');
            const addRender=a=>a.addComponent('render',{mesh:this.attributes.invalid?{id:'box',kind:'mesh'}:source.mesh,material:source.material,color:[...source.color]});
            const get=i=>world.guids.get('worker-visual-'+i);
            switch(clock.fixedFrame){
                case 1:
                    for(let i=1;i<=3;i++){
                        const a=world.createActant('Visual '+i,true,{guid:'worker-visual-'+i});
                        scenes.current.addChild(a);a.transform.setPosition(i,1,3);addRender(a);
                    }
                    break;
                case 2:
                    get(1).removeComponent('render');get(2).updateComponent('render',{color:[.1,.2,.3,1],castShadows:false});addRender(this.actant);break;
                case 3:
                    addRender(get(1));get(2).destroy();get(3).destroy();break;
                case 4:
                    get(1).destroy();this.actant.removeComponent('render');break;
            }
        }
    }
    class PrefabProbe extends Script{
        onUpdate(){
            const {clock,scenes,physics}=this.engine;
            const spawn=slot=>scenes.instantiatePrefab(this.attributes.catalog?prefabIds[slot]:makeRuntimePrefab(slot));
            if(clock.fixedFrame===1){this.first=spawn('A');this.second=spawn('B');}
            if(clock.fixedFrame===3){
                for(const root of [this.first,this.second]){
                    const child=[...root.children][0],m=child.transform.updateSimulation();
                    if(physics.raycast([m[12],m[13],m[14]-1],[0,0,1],{maxDistance:2,layerMask:4,includeTriggers:true})?.actant!==child)throw Error('Runtime prefab collider not registered');
                }
                this.first.destroy();this.third=spawn('A');
            }
            if(clock.fixedFrame===4)this.second.setEnabled(false);
            if(clock.fixedFrame===5){this.second.destroy();this.third.destroy();}
        }
    }
    class NativeRetirementProbe extends Script{
        onUpdate(){
            const {world,clock}=this.engine;
            const id=({1:'worker-glb-a',3:'worker-glb-disabled',5:'worker-glb-b'})[clock.fixedFrame];
            if(id){const root=world.guids.get(id);if(this.attributes.partial)[...root.children][0].destroy();else root.destroy();}
        }
    }
    class NativeSpawnProbe extends Script{
        onUpdate(){
            const {scenes}=this.engine;
            if(!scenes.requestPrefab(nativePrefabId))return;
            this.step=(this.step??0)+1;
            const spawn=name=>{const a=scenes.instantiatePrefab(nativePrefabId);a.name=name;return a;};
            switch(this.step){
                case 1:this.a=spawn('Native A');break;
                case 2:this.b=spawn('Native B');this.b.transform.setPosition(4,0,3);break;
                case 3:this.a.destroy();break;
                case 4:this.a=spawn('Native A');break;
                case 5:this.a.destroy();this.b.destroy();break;
            }
        }
    }
    class StreamingProbe extends Script{
        onUpdate(){
            const {scenes,world}=this.engine;
            if(!scenes.requestPrefab(streamingPrefab))return;
            const camera=world.guids.get('stream-camera');
            switch(this.phase=(this.phase??0)+1){
                case 1:this.instance=scenes.instantiatePrefab(streamingPrefab);break;
                case 16:camera.transform.setPosition(5000,8,5000);break;
                case 18:camera.transform.setPosition(16,8,16);break;
                case 34:this.instance.destroy();break;
            }
        }
    }
    scripts.register(streamingProbe,StreamingProbe);
    scripts.register(nativeSpawnProbe,NativeSpawnProbe);
    scripts.register(nativeRetirementProbe,NativeRetirementProbe);
    scripts.register(prefabMotion,Spawned);scripts.register(prefabProbe,PrefabProbe);
    scripts.register(visualTopologyProbe,VisualTopologyProbe);
    scripts.register(topologyProbe,TopologyProbe);
    scripts.register(patrol,Patrol);scripts.register(beacon,Beacon);scripts.register(audioProbe,AudioProbe);scripts.register(dynamicAudioProbe,DynamicAudioProbe);scripts.register(dynamicViewProbe,DynamicViewProbe);scripts.register(reparentProbe,ReparentProbe);
}

// All render IDs are resolved against existing renderer-owned assets by the
// production projection. No assets or extra simulation code go to the Worker.
export function makeWorkerVisualScene(){
    const scene=makeWorkerScene();
    for(const id of ['worker-floor','worker-tip','worker-ball','worker-marker'])scene.entities[id].components.render={enabled:true,mesh:'box',material:'mat',color:[.7,.8,.9,1]};
    scene.entities['worker-scene'].components.light={enabled:true,type:'directional',direction:[-.4,-.9,-.2],intensity:3};
    return scene;
}

// Move existing visual and collider owners within the same managed scene.
export function makeWorkerReparentScene(){
    const scene=makeWorkerVisualScene(),guid='worker-reparent-probe',root=scene.entities[scene.root];
    root.children.push(guid);
    scene.entities[guid]={resource_id:guid,name:'Reparent probe',enabled:true,parent:scene.root,children:[],position:[1,2,3],rotation:[0,.2,0],scale:[1,2,1],components:{render:{...scene.entities['worker-tip'].components.render},audioSource:{enabled:true,clip:'asset-worker-audio',bus:'sfx',volume:.5,spatial:true}}};
    scene.entities['worker-npc'].components.script.bindings.push({asset:reparentProbe,enabled:true,attributes:{}});
    return scene;
}

// One separate GPU instance batch, with audio, is retired while graphics are rejected.
export function makeWorkerTopologyScene(reuse=false){
    const scene=makeWorkerVisualScene(),guid='worker-retired-probe';
    scene.entities[scene.root].children.push(guid);
    scene.entities[guid]={resource_id:guid,name:'Retirement probe',enabled:true,parent:scene.root,children:[],position:[2,1,3],rotation:[0,0,0],scale:[1,1,1],components:{render:{...scene.entities['worker-tip'].components.render,castShadows:false},audioSource:{enabled:true,clip:'asset-worker-audio',bus:'sfx',volume:.5,spatial:true}}};
    scene.entities['worker-npc'].components.script.bindings.push({asset:topologyProbe,enabled:true,attributes:{reuse}});
    return scene;
}

// Authored render handles are copied using the existing component API in both modes.
export function makeWorkerVisualTopologyScene(invalid=false){
    const scene=makeWorkerVisualScene();
    scene.entities['worker-npc'].components.script.bindings.push({asset:visualTopologyProbe,enabled:true,attributes:{invalid}});
    return scene;
}

// A portable v1 prefab (the editor's existing independent subtree format).
export function makeRuntimePrefab(slot='A'){
    const transform=(position=[0,0,0])=>({position,rotation:[0,0,0],scale:[1,1,1]});
    return {version:1,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],nodes:[
        {parent:-1,name:'Prefab '+slot,enabled:true,transform:transform([slot==='B'?4:2,1,3]),tags:['prefab'],components:[{type:'render',data:{enabled:true,mesh:'box',material:'mat',castShadows:false,color:[.4,.5,.6,1]}},{type:'script',data:{enabled:true,...binding(prefabMotion,{})}}]},
        {parent:0,name:'Prefab '+slot+' child',enabled:true,transform:transform([0,1,0]),tags:['prefab'],components:[{type:'render',data:{enabled:true,mesh:'box',material:'mat',castShadows:false,color:[.7,.8,.9,1]}},{type:'collider',data:{enabled:true,type:'sphere',radius:.15,trigger:true,layer:4}}]}
    ]};
}
export function makeRuntimePrefabCatalog(){
    return Object.entries(prefabIds).map(([slot,id])=>{
        const document=makeRuntimePrefab(slot);
        for(const node of document.nodes)node.components.find(c=>c.type==='render').data.material='catalog-material';
        return [id,document];
    });
}
export function makeWorkerPrefabScene(catalog=false){
    const scene=makeWorkerVisualScene();
    scene.entities['worker-npc'].components.script.bindings.push({asset:prefabProbe,enabled:true,attributes:catalog?{catalog:true}:{}});
    return scene;
}

// The same catalog workload beside authored native models. Preserve the GLB
// scene's group transform so the existing exact pose/morph oracle is reusable.
export function makeWorkerMixedPrefabScene(){
    const scene=makeWorkerPrefabScene(true),native=makeWorkerMorphScene();
    native.entities[native.root].parent=scene.root;
    scene.entities[scene.root].children.push(native.root);
    Object.assign(scene.entities,native.entities);
    return scene;
}


export function makeWorkerNativeRetirementScene(partial=false){
    const scene=makeWorkerVisualScene(),native=makeWorkerMorphScene();
    native.entities[native.root].parent=scene.root;
    scene.entities[scene.root].children.push(native.root);
    Object.assign(scene.entities,native.entities);
    scene.entities[scene.root].components.script={enabled:true,...binding(nativeRetirementProbe,{partial})};
    return scene;
}

export function makeWorkerNativeSpawnScene(){
    const scene=makeWorkerVisualScene();
    scene.entities[scene.root].components.script={enabled:true,...binding(nativeSpawnProbe,{})};
    return scene;
}
export function makeWorkerNativePrefabCatalog(){
    return [[nativePrefabId,{version:1,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],nodes:[{parent:-1,name:'Native prefab',enabled:true,transform:{position:[2,0,3],rotation:[0,.15,0],scale:[1,1,1]},components:[],model:{asset:'robot',clip:1}}]}]];
}

export function makeWorkerStreamingScene(){
    const world=new World(),root=world.createActant('Streaming scene',true,{guid:'stream-scene'}),camera=world.createActant('Streaming camera',true,{guid:'stream-camera'});
    root.addChild(camera);camera.transform.setPosition(16,8,16);camera.addComponent('camera',{far:70,fov:60,target:[64,0,64]});root.addComponent('script',binding(streamingProbe,{}));
    return {scene:serializeScene(root,{format:'entities'}),id:streamingPrefab,document:{version:1,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],nodes:[{parent:-1,name:'Streamed world',enabled:true,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},components:[],model:{asset:'stream-world'}}]}};
}

// Trusted fixture: initialize one detached GLB rig, then publish poses using
// the production snapshot layout. No GLB geometry or GPU resources cross.
export function configureSimulation(engine,{rig,clipIndex,identityModels,modelRootGuid}){
    const {skeleton,clips}=createAnimationRig(rig),clip=clips[clipIndex];
    if(!clip)throw Error('Missing diagnostic clip');
    const {world,animation,physics,scripts}=engine;
    if(identityModels){
        const actants=identityModels.map(({rootGuid,seek})=>{
            const root=world.createActant('Model',true,{guid:rootGuid});
            registerGLBSourceActant(root,root,'root');
            const actor=world.createActant('Rig');root.addChild(actor);
            registerGLBSourceActant(root,actor,'skin:0');
            actor.addComponent('animator',{skeleton,clip,loop:false,playing:false,seek});
            return actor;
        });
        return {actants,poseActants:actants};
    }
    const actor=world.createActant('Imported rig'),hand=world.createActant('Attachment');
    if(modelRootGuid!==undefined){
        const root=world.createActant('Model',true,{guid:modelRootGuid});
        registerGLBSourceActant(root,root,'root');root.addChild(actor);registerGLBSourceActant(root,actor,'skin:0');
    }
    actor.addChild(hand);hand.addComponent('collider',{type:'sphere',radius:.08,layer:2});
    const attachments=Array(skeleton.jointCount).fill(null);attachments[4]=hand;
    actor.addComponent('animator',{skeleton,clip,loop:false,attachments,updateHz:5});
    let rayMisses=0,calls=0;
    class Probe extends Script{
        onUpdate(){
            calls++;
            const m=hand.transform.updateSimulation();
            if(physics.raycast([m[12],m[13],m[14]-1],[0,0,1],{maxDistance:2,layerMask:2})?.actant!==hand)rayMisses++;
        }
    }
    scripts.add(actor,Probe);
    return {actants:[actor,hand],poseActants:[actor],metrics:()=>({calls,rayMisses,time:animation.getSampleTime(actor)})};
}

// Two independent authored instances of the same imported native asset and
// one disabled instance. No user project, extra codec or executable asset.
export function makeWorkerAuthoredGLBScene(){
    const root='worker-glb-scene',ids=['worker-glb-a','worker-glb-b','worker-glb-disabled'];
    const node=(id,parent,children,position,enabled=true)=>({resource_id:id,name:id,parent,children,enabled,position,rotation:[0,.15,0],scale:[1,1,1],components:{}});
    return {version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root,entities:{
        [root]:node(root,null,ids,[2,0,3]),
        ...Object.fromEntries(ids.map((id,i)=>[id,{...node(id,root,[],[i*2,0,0],i!==2),model:{asset:'robot',clip:i===0?0:1}}]))
    }};
}

// Real authored player/camera, including a slower script on its descendant.
export function makeWorkerInputScene(){
    const scene=makeWorkerScene(),actor=scene.entities['worker-npc'],camera=scene.entities['worker-camera'];
    delete actor.components.npc;delete actor.components.script;
    Object.assign(actor.components.character,{playerInput:true,cameraRelative:true});
    Object.assign(camera.components.cameraController,{mode:'thirdPerson',target:'worker-npc',height:2,distance:5,lookHeight:1});
    return scene;
}

export function makeWorkerMorphScene(){
    const scene=makeWorkerAuthoredGLBScene();
    scene.entities['worker-glb-a'].model.clip=1;
    scene.entities['worker-glb-b'].model.clip=2;
    return scene;
}

// A normal authored rigid game scene for the engine-owned runtime session.
export function makeWorkerSessionScene(){
    const scene=makeWorkerInputScene();
    delete scene.entities['worker-arm'].components.script;
    for(const id of ['worker-npc','worker-floor','worker-ball'])scene.entities[id].components.render={enabled:true,mesh:'box',material:'mat',color:[.7,.8,.9,1]};
    scene.entities['worker-scene'].components.light={enabled:true,type:'directional',direction:[-.4,-.9,-.2],intensity:3};
    return scene;
}

// Same authored player scene, with a moving native model, a second active
// instance with independent morph/clip state, and an inactive instance.
export function makeWorkerAnimatedSessionScene(){
    const scene=makeWorkerSessionScene(),models=makeWorkerMorphScene();
    for(const id of models.entities[models.root].children){
        const parent=id==='worker-glb-a'?'worker-npc':scene.root;
        scene.entities[id]={...models.entities[id],parent};scene.entities[parent].children.push(id);
    }
    return scene;
}

export function makeWorkerAudioScene(){
    const scene=makeWorkerSessionScene();
    scene.entities['worker-npc'].components.audioSource={enabled:true,clip:'asset-worker-audio',bus:'sfx',volume:.5,loop:true,spatial:true};
    scene.entities['worker-camera'].components.audioListener={enabled:true};
    return scene;
}

export function makeWorkerAudioCommandScene(){
    const scene=makeWorkerAudioScene();
    // The script stays active when the source is disabled.
    scene.entities[scene.root].components.script={enabled:true,...binding(audioProbe,{})};
    return scene;
}

export function makeWorkerDynamicAudioScene(){
    const scene=makeWorkerSessionScene();
    scene.entities[scene.root].components.script={enabled:true,...binding(dynamicAudioProbe,{})};
    return scene;
}

export function makeWorkerDynamicViewScene(){
    const scene=makeWorkerSessionScene();
    scene.entities[scene.root].components.script={enabled:true,...binding(dynamicViewProbe,{})};
    return scene;
}

// Fixed, input-independent mixed workload for the same-viewport A/B audit.
export function makeWorkerComparisonScene(){
    const comparison=makeWorkerAnimatedSessionScene();
    comparison.entities['worker-npc'].components.character.playerInput=false;
    comparison.entities['worker-camera'].components.cameraController.mode='lookAt';
    comparison.entities['worker-arm'].components.script=makeWorkerVisualScene().entities['worker-arm'].components.script;
    // Add shared rigid instances so the test isn't dominated by a tiny scene.
    for(let i=0;i<128;i++){
        const guid='comparison-box-'+i;
        comparison.entities[comparison.root].children.push(guid);
        comparison.entities[guid]={resource_id:guid,name:'Comparison box',enabled:true,parent:comparison.root,children:[],position:[(i%16-8)*.6,.25,Math.floor(i/16)*.6+3],rotation:[0,0,0],scale:[.3,.5,.3],components:{render:{...comparison.entities['worker-floor'].components.render,castShadows:false}}};
    }
    return comparison;
}

// Count the authoritative Worker roster, including generated GLB nodes and
// the three support Actants. Fill the remainder with rigid boxes, not fake rigs.
export function makeWorkerScalabilityScene(count,variant,{modelNodes=0,joints=0,morphWeights=0,clips=0}={}){
    if(!Number.isInteger(count)||count<3||count>sceneLimits.maxActants||!['static','physics','animated'].includes(variant))throw Error('Invalid scalability workload');
    const root='scale-root',camera='scale-camera',floor='scale-floor';
    const entities={},children=[camera,floor];
    const node=(id,parent,position,scale,components)=>({resource_id:id,name:id,enabled:true,parent,children:[],position,rotation:[0,0,0],scale,components});
    const render={enabled:true,mesh:'box',material:'mat',color:[.7,.8,.9,1],castShadows:false};
    entities[root]={...node(root,null,[0,0,0],[1,1,1],{light:{enabled:true,type:'directional',direction:[-.4,-.9,-.2],intensity:3,castShadows:false}}),children};
    entities[camera]=node(camera,root,[0,100,-100],[1,1,1],{camera:{enabled:true,target:[0,0,0],near:.1,far:300,fov:60}});
    entities[floor]=node(floor,root,[0,-.25,0],[100,.5,100],{render,...(variant==='physics'?{collider:{enabled:true,type:'box',halfExtents:[.5,.5,.5]}}:{})});
    let animated=0;
    if(variant==='animated'){
        if(![modelNodes,joints,morphWeights,clips].every(Number.isInteger)||modelNodes<1||joints<1||morphWeights<0||clips<2)throw Error('Invalid scalability GLB layout');
        animated=Math.floor((count-3)/modelNodes);
        // These limits are enforced by the existing Worker deformation layout.
        // Do not reduce the requested count or silently replace an over-budget rig.
        if(animated*joints>10000||animated*morphWeights>10000)return {status:'budget-limited',reason:'Worker deformation layout limit',count,variant,animated,joints:animated*joints,morphWeights:animated*morphWeights};
    }
    const rigid=count-3-animated*modelNodes,actors=animated+rigid,side=Math.ceil(Math.sqrt(actors));
    for(let i=0;i<actors;i++){
        const id='scale-'+i,position=[(i%side-(side-1)/2)*1.2,.6, (Math.floor(i/side)-(side-1)/2)*1.2];
        const native=i<animated;
        const components=native?{}:{render,...(variant==='physics'?{collider:{enabled:true,type:'box',halfExtents:[.5,.5,.5]},rigidbody:{enabled:true,type:'dynamic',mass:1,allowSleep:false}}:{})};
        entities[id]=node(id,root,position,native?[1,1,1]:[.45,.45,.45],components);
        if(native)entities[id].model={asset:'robot',clip:1+i%(clips-1)};
        children.push(id);
    }
    return {status:'ready',count,variant,animated,rigid,dynamicBodies:variant==='physics'?rigid:0,modelNodes:variant==='animated'?modelNodes:0,joints:animated*joints,morphWeights:animated*morphWeights,
        document:{version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root,entities}};
}
