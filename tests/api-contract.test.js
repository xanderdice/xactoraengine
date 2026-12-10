import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as api from '../src/engine.js';
import * as game from '../src/assets/project-game.js';

test('versioned API reference matches actual module and engine surface',async()=>{
    const doc=await readFile(new URL('../docs/API_09172.md',import.meta.url),'utf8');
    const names=key=>doc.split(`<!-- ${key}_BEGIN -->`)[1].split(`<!-- ${key}_END -->`)[0].match(/```text\n([\s\S]+?)\n```/)[1].trim().split(/\s+/).sort();
    assert.deepEqual(Object.keys(api).sort(),names('ENGINE_EXPORTS'));
    assert.deepEqual(Object.getOwnPropertyNames(api.Engine.prototype).filter(k=>!k.startsWith('_')).sort(),names('ENGINE_MEMBERS'));
    assert.equal(api.Engine,api.xactoraengine);
    assert.equal(typeof api.Engine.create,'function');
    assert.deepEqual(Object.keys(game).sort(),['gameSettings','openProjectGame','validateGameManifest']);
    for(const name of ['exchange','snapshot','visualSnapshot','pause','resume','step','close','dispose'])assert.equal(typeof api.SimulationWorker.prototype[name],'function');
    assert.deepEqual(game.gameSettings(),{quality:'auto',fps:60,resolution:null,touch:true});
    assert.throws(()=>game.gameSettings({fps:61}),/Invalid game settings/);
});
