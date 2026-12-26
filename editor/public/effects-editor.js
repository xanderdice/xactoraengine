import {engineAPI} from './engine-api.js';
import {nodeDocument,insertNode} from './authoring.js';
import {componentDefaults,componentFields,field,patchComponents} from './inspector.js';
const {openProjectGame,sceneSettings,vfxPresetNames,volumePresetNames}=engineAPI;
const types=Object.freeze({particleSystem:vfxPresetNames,volumeEffect:volumePresetNames});
const ids={subject:'effects-subject',camera:'effects-camera'};

// Pure scene recipe, shared with tests. Nothing from the user's project is loaded.
export function effectsPreviewDocument(type,component){
    const root=nodeDocument('Effects preview',null,{}, {},'effects-root');
    const doc={version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root:root.resource_id,entities:{[root.resource_id]:root},settings:sceneSettings({environment:{background:{type:'solid',color:[.09,.11,.15,1]}},rendering:{tonemap:'neutral'}})};
    insertNode(doc,nodeDocument('Effect',doc.root,{[type]:structuredClone(component)}, {},ids.subject));
    insertNode(doc,nodeDocument('Camera',doc.root,{camera:{enabled:true,near:.05,far:100,fov:45},cameraController:{enabled:true,mode:'orbit',target:ids.subject,distance:5,lookHeight:0,sensitivity:.005}}, {position:[0,.5,-5],rotation:[Math.atan2(.5,5),0,0]},ids.camera));
    insertNode(doc,nodeDocument('Sun',doc.root,{light:{enabled:true,type:'directional',direction:[.6,-.7,.4],intensity:2.5,color:[1,.94,.85],castShadows:false}}, {},'effects-sun'));
    return doc;
}
export class EffectsEditor {
    constructor(host,{run,apply}){
        this.host=host;this.run=run;this.apply=apply;this.get=id=>host.querySelector('#'+id);this.canvas=this.get('effectsCanvas');
        this.type='volumeEffect';this.component=componentDefaults(this.type);this.game=null;this.wantsPlaying=true;
        const action=(id,fn)=>this.get(id).onclick=()=>run(fn);
        action('effectsPlay',async()=>{this.wantsPlaying=true;await this.game?.play();});action('effectsPause',async()=>{this.wantsPlaying=false;await this.game?.pause();});
        action('effectsRestart',()=>this.restart());
        action('effectsApply',()=>this.apply(this.type,structuredClone(this.component)));
        // Orbit uses the existing native input and cameraController; right drag + wheel.
        this.canvas.addEventListener('pointerdown',()=>this.canvas.focus({preventScroll:true}));
        this.canvas.addEventListener('contextmenu',e=>e.preventDefault());
    }
    render(){
        const library=this.get('effectsLibrary'),fields=this.get('effectsFields'),doc=this.host.ownerDocument;
        library.replaceChildren();fields.replaceChildren();
        for(const [type,names] of Object.entries(types)){
            const title=doc.createElement('h3');title.textContent=type;library.append(title);
            for(const preset of names){const b=doc.createElement('button');b.type='button';b.textContent=preset;b.dataset.effectType=type;b.dataset.effectPreset=preset;b.setAttribute('aria-pressed',String(type===this.type&&preset===this.component.preset));b.onclick=()=>this.run(()=>this.change(type,{...componentDefaults(type),preset}));library.append(b);}
        }
        for(const f of componentFields(this.type,[this.component])){
            const {key,kind,values,hint,options,required}=f;
            const change=(value,axis)=>this.run(async()=>{
                const draft={entities:{subject:{components:{[this.type]:structuredClone(this.component)}}}};
                patchComponents(draft,['subject'],this.type,key,value,axis??null);
                await this.change(this.type,draft.entities.subject.components[this.type]);
            });
            const unset = this.component[key] === undefined;
            field(fields, key, values[0], change, options, {
                kind, values, hint, effective:f.effective, unset, inherited:unset && hint !== undefined,
                clear:required ? null : () => change(undefined)
            });
        }
        this.get('effectsApply').disabled=!this.canApply;
    }
    async show({quality='balanced',component=null,type=null,canApply=false}={}){
        if(this.game)return;
        if(type&&types[type]&&component){this.type=type;this.component=structuredClone(component);}
        this.canApply=canApply;this.wantsPlaying=true;this.render();this.host.hidden=false;this.host.inert=false;
        this.get('effectsStatus').textContent='Loading native preview…';
        try{
            const source={manifest:{version:2,scenes:['effect.json'],startScene:'effect.json',assets:{},modelLinks:{},settings:{quality,fps:30,resolution:[480,270],touch:false,adaptiveQuality:false}},readScene:async()=>effectsPreviewDocument(this.type,this.component),readAsset:async()=>{throw Error('Preview uses built-in effects only');}};
            this.game=await openProjectGame(this.canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false},onError:e=>{this.get('effectsStatus').textContent=String(e?.message??e);}});
            await this.game.waitForPresentation();if(!document.hidden)await this.game.play();
            this.get('effectsStatus').textContent='Right drag to orbit · Wheel to zoom · Restart resets the camera';
        }catch(e){await this.hide();throw e;}
    }
    async change(type,component){
        if(!this.game)return;
        const running=this.game.running;
        if(running)await this.game.pause();
        try{
            const effects={[type]:component};if(type!==this.type)effects[this.type]=null;
            await this.game.editActant(ids.subject,{effects});this.type=type;this.component=component;this.render();
        }finally{if(running&&!document.hidden)await this.game.play();}
    }
    async restart(){if(!this.game)return;const running=this.game.running;if(running)await this.game.pause();await this.game.load('effect.json');await this.game.waitForPresentation();if(running&&!document.hidden)await this.game.play();}
    async hide(){const game=this.game;this.game=null;this.host.hidden=true;this.host.inert=true;await game?.dispose();}
}
