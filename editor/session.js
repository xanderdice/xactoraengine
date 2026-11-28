import { serializeScene, instantiateScene, sceneNodeDocument, sceneLimits, sceneModelRoot, sceneEntityCount } from '../src/engine.js';

import { prefabDocument } from './scenes.js';
import { parentLocalDelta } from '../src/core/math.js';

// Authoring only. World remains the sole owner of entities and transforms.
export class SceneSession {
    constructor(engine, assets, {cursor=false}={}) {
        this.engine = engine;
        this.assets = assets;
        this.root = engine.createEntity('Scene');
        this.cursor = cursor?this.createCursor(this.root,[0,0,0]):null;
    }
    createCursor(root,position){
        const cursor=this.engine.createEntity('Cursor');
        cursor.transform.setPosition(...position);root.addChild(cursor,[...root.children][0]??null);return cursor;
    }
    spawnPosition(parent=this.root){
        if(!this.cursor)return [0,0,0];
        const m=parent.transform.update(),p=this.cursor.transform.update();
        const local=parentLocalDelta(m,[p[12]-m[12],p[13]-m[13],p[14]-m[14]]);
        if(!local)throw Error('Cannot place at cursor under a singular transform');return local;
    }
    contains(entity) {
        if (!entity || entity.destroyed) return false;
        for (let p = entity; p; p = p.parent) if (p === this.root) return true;
        return false;
    }
    require(entity) {
        if (!this.contains(entity)) throw Error('Entity outside authored scene');
        const model=sceneModelRoot(entity);if(model&&model!==entity)throw Error('Generated model descendant is not authored');
    }
    snapshot(entity = this.root) {
        this.require(entity);
        return serializeScene(entity, { assets: this.assets, exclude:this.cursor });
    }
    document(entity = this.root) {
        this.require(entity);
        const doc=serializeScene(entity, { assets: this.assets, format: 'entities',exclude:this.cursor });
        if(entity===this.root&&this.cursor)doc.editorCursor=Array.from(this.cursor.transform.position);return doc;
    }
    reparent(entity,parent,before=null) {
        this.require(entity);this.require(parent);
        if(entity===this.root||entity===this.cursor||parent===this.cursor||sceneModelRoot(parent)||(this.cursor&&before===this.cursor))throw Error('Cannot reparent scene root or cursor');
        let parentDepth=0;for(let p=parent;p.parent;p=p.parent)parentDepth++;
        const stack=[[entity,1]];while(stack.length){const [e,depth]=stack.pop();if(parentDepth+depth>sceneLimits.maxDepth)throw Error('Scene hierarchy limit');for(const c of e.children)stack.push([c,depth+1]);}
        return parent.addChild(entity,before);
    }
    replace(descriptor, assets=this.assets, replaceRoot=this.root) {
        // Do not destroy the current scene until validation and reconstruction succeed.
        const next = instantiateScene(this.engine, descriptor, { assets,replaceRoot });
        if(sceneModelRoot(next)){next.destroy();throw Error('Scene root cannot be a native model');}
        let cursor;try{cursor=this.cursor?this.createCursor(next,descriptor.editorCursor??[0,0,0]):null;}catch(error){next.destroy();throw error;}
        this.root.destroy();
        this.engine.physics?.releaseDestroyed();
        this.root = next;this.cursor=cursor;
        this.assets = assets;
        return next;
    }
    add(parent, name, components = [], transform = {}, model=null) {
        this.require(parent);if(parent===this.cursor||sceneModelRoot(parent))throw Error('Cannot add children to cursor or native model');
        // Use the existing scene validator rather than defining another component schema.
        const maxEntities=sceneLimits.maxEntities-sceneEntityCount(this.root,this.cursor);
        if (maxEntities<1) throw Error('Scene node limit');
        const descriptor = sceneNodeDocument(this.engine.world,[{ parent: -1, name, enabled: true, transform: {
            position: transform.position??this.spawnPosition(parent), rotation: [0,0,0], scale: [1,1,1], ...transform
        }, components,...(model?{model}:{}) }]);
        return instantiateScene(this.engine, descriptor, { assets: this.assets, parent,maxEntities });
    }
    prefab(entity){
        this.require(entity);
        if(entity===this.root||entity===this.cursor)throw Error('Cannot save scene root or cursor as prefab');
        return this.snapshot(entity);
    }
    placePrefab(document,parent=this.root){
        this.require(parent);
        if(parent===this.cursor||sceneModelRoot(parent))throw Error('Cannot add children to cursor or native model');
        const template=prefabDocument(document);
        const maxEntities=sceneLimits.maxEntities-sceneEntityCount(this.root,this.cursor);
        if(maxEntities<1)throw Error('Scene node limit');
        const position=this.spawnPosition(parent);
        const root=instantiateScene(this.engine,template,{assets:this.assets,parent,maxEntities});
        // The codec validates every authored value first, then placement changes only translation.
        try{
            const transform=root.transform;
            if(transform.matrixOverride){const matrix=Array.from(transform.matrixOverride);matrix.splice(12,3,...position);transform.setLocalMatrix(matrix);}
            else transform.setPosition(...position);
            return root;
        }catch(error){root.destroy();throw error;}
    }
    duplicate(entity) {
        this.require(entity);
        if (entity === this.root||entity===this.cursor) throw Error('Cannot duplicate scene root or cursor');
        const descriptor = this.snapshot(entity);
        const maxEntities=sceneLimits.maxEntities-sceneEntityCount(this.root,this.cursor);
        if (maxEntities<descriptor.nodes.length) throw Error('Scene node limit');
        descriptor.nodes[0].name += ' copy';
        return instantiateScene(this.engine, descriptor, { assets: this.assets, parent: entity.parent,maxEntities });
    }
    remove(entity) {
        this.require(entity);
        if (entity === this.root||entity===this.cursor) throw Error('Cannot delete scene root or cursor');
        const parent = entity.parent;
        entity.destroy();
        return parent;
    }
}
