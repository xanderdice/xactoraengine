import {sceneSettings,validateSceneSettingsAssets} from '../src/core/scene-settings.js';
import { serializeScene, instantiateScene, sceneNodeDocument, sceneLimits, sceneModelRoot, sceneActantCount } from '../src/engine.js';

import { prefabDocument } from './scenes.js';
import { parentLocalDelta } from '../src/core/math.js';

// Authoring only. World remains the sole owner of entities and transforms.
export class SceneSession {
    constructor(engine, assets, {cursor=false}={}) {
        this.engine = engine;
        this.assets = assets;
        this.settings=sceneSettings();
        this.root = engine.createActant('Scene');
        this.cursor = cursor?this.createCursor(this.root,[0,0,0]):null;
    }
    createCursor(root,position){
        const cursor=this.engine.createActant('Cursor');
        cursor.transform.setPosition(...position);root.addChild(cursor,[...root.children][0]??null);return cursor;
    }
    spawnPosition(parent=this.root){
        if(!this.cursor)return [0,0,0];
        const m=parent.transform.update(),p=this.cursor.transform.update();
        const local=parentLocalDelta(m,[p[12]-m[12],p[13]-m[13],p[14]-m[14]]);
        if(!local)throw Error('Cannot place at cursor under a singular transform');return local;
    }
    contains(actant) {
        if (!actant || actant.destroyed) return false;
        for (let p = actant; p; p = p.parent) if (p === this.root) return true;
        return false;
    }
    require(actant) {
        if (!this.contains(actant)) throw Error('Actant outside authored scene');
        const model=sceneModelRoot(actant);if(model&&model!==actant)throw Error('Generated model descendant is not authored');
    }
    snapshot(actant = this.root) {
        this.require(actant);
        const doc=serializeScene(actant, { assets: this.assets, exclude:this.cursor });
        if(actant===this.root)doc.settings=this.settings;return doc;
    }
    document(actant = this.root) {
        this.require(actant);
        const doc=serializeScene(actant, { assets: this.assets, format: 'entities',exclude:this.cursor });
        if(actant===this.root){doc.settings=this.settings;if(this.cursor)doc.editorCursor=Array.from(this.cursor.transform.position);}return doc;
    }
    reparent(actant,parent,before=null) {
        this.require(actant);this.require(parent);
        if(actant===this.root||actant===this.cursor||parent===this.cursor||sceneModelRoot(parent)||(this.cursor&&before===this.cursor))throw Error('Cannot reparent scene root or cursor');
        let parentDepth=0;for(let p=parent;p.parent;p=p.parent)parentDepth++;
        const stack=[[actant,1]];while(stack.length){const [e,depth]=stack.pop();if(parentDepth+depth>sceneLimits.maxDepth)throw Error('Scene hierarchy limit');for(const c of e.children)stack.push([c,depth+1]);}
        return parent.addChild(actant,before);
    }
    replace(descriptor, assets=this.assets, replaceRoot=this.root) {
        // Do not destroy the current scene until validation and reconstruction succeed.
        const settings=sceneSettings(descriptor.settings);validateSceneSettingsAssets(settings,assets);
        const next = instantiateScene(this.engine, descriptor, { assets,replaceRoot });
        if(sceneModelRoot(next)){next.destroy();throw Error('Scene root cannot be a native model');}
        let cursor;try{cursor=this.cursor?this.createCursor(next,descriptor.editorCursor??[0,0,0]):null;}catch(error){next.destroy();throw error;}
        this.root.destroy();
        this.engine.physics?.releaseDestroyed();
        this.root = next;this.cursor=cursor;this.settings=settings;
        this.assets = assets;
        return next;
    }
    childCapacity(parent) {
        this.require(parent);
        if(parent===this.cursor||sceneModelRoot(parent))throw Error('Cannot add children to cursor or native model');
        const maxActants=sceneLimits.maxActants-sceneActantCount(this.root,this.cursor);
        if(maxActants<1)throw Error('Scene node limit');
        return maxActants;
    }
    add(parent, name, components = [], transform = {}, model=null) {
        // Use the existing scene validator rather than defining another component schema.
        const maxActants=this.childCapacity(parent);
        const descriptor = sceneNodeDocument(this.engine.world,[{ parent: -1, name, enabled: true, transform: {
            position: transform.position??this.spawnPosition(parent), rotation: [0,0,0], scale: [1,1,1], ...transform
        }, components,...(model?{model}:{}) }]);
        return instantiateScene(this.engine, descriptor, { assets: this.assets, parent,maxActants });
    }
    prefab(actant){
        this.require(actant);
        if(actant===this.root||actant===this.cursor)throw Error('Cannot save scene root or cursor as prefab');
        return this.snapshot(actant);
    }
    placePrefab(document,parent=this.root){
        const maxActants=this.childCapacity(parent);
        const template=prefabDocument(document);
        const position=this.spawnPosition(parent);
        const root=instantiateScene(this.engine,template,{assets:this.assets,parent,maxActants});
        // The codec validates every authored value first, then placement changes only translation.
        try{
            const transform=root.transform;
            if(transform.matrixOverride){const matrix=Array.from(transform.matrixOverride);matrix.splice(12,3,...position);transform.setLocalMatrix(matrix);}
            else transform.setPosition(...position);
            return root;
        }catch(error){root.destroy();throw error;}
    }
    duplicate(actant) {
        this.require(actant);
        if (actant === this.root||actant===this.cursor) throw Error('Cannot duplicate scene root or cursor');
        const descriptor = this.snapshot(actant);
        descriptor.nodes[0].name += ' copy';
        return this.paste(descriptor,actant.parent);
    }
    paste(descriptor,parent){
        const maxActants=this.childCapacity(parent);
        return instantiateScene(this.engine,prefabDocument(descriptor),{assets:this.assets,parent,maxActants});
    }
    remove(actant) {
        this.require(actant);
        if (actant === this.root||actant===this.cursor) throw Error('Cannot delete scene root or cursor');
        const parent = actant.parent;
        actant.destroy();
        return parent;
    }
}
