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
    assert.equal(game.gameSettings({fps:61}).fps,61);
    for(const fps of [-1,Infinity,NaN,'60'])assert.throws(()=>game.gameSettings({fps}),/Invalid game settings/);
});

// The editor and package validator must consume the same owner descriptors.
test('runtime configuration composes Clock and renderer contracts without parallel defaults',async()=>{
    const {runtimeSettingsSchema:s,runtimeFieldValue,gameSettings,runtimeFieldValid}=await import('../src/assets/project-settings.js');
    const {DEFAULT_PRESENTATION_FPS,validPresentationFPS,Clock}=await import('../src/core/clock.js');
    const {qualityField}=await import('../src/gpu/resource-policy.js');
    const {adaptiveQualityFields}=await import('../src/renderer/adaptive-quality.js');
    const {defaults}=await import('../editor/preferences.js');
    assert.equal(game.gameSettings,gameSettings);
    assert.equal(s.runtime.fps.value,DEFAULT_PRESENTATION_FPS);assert.equal(s.runtime.fps.options,undefined);assert.equal(s.quality.quality,qualityField);
    for(const [key,d] of Object.entries(adaptiveQualityFields))assert.equal(s.quality[key],d);
    for(const fps of [0,30,45,60,90,120]){assert.equal(gameSettings({fps}).fps,fps);assert.equal(validPresentationFPS(fps),true);assert.equal(new Clock({fps}).fps,fps);}
    assert.equal(defaults.viewportFPS,s.runtime.fps.value);
    assert.equal(defaults.viewportMinScale,s.quality.minResolutionScale.value);
    assert.equal(runtimeFieldValue({physicsHz:30},'scriptHz'),30);
    assert.equal(runtimeFieldValue({quality:'realistic'},'adaptiveQuality'),false);
    assert.equal(runtimeFieldValue({resolutionScale:.3},'minResolutionScale'),.3);
    assert.deepEqual(gameSettings({resolution:[1234,567],physicsHz:30}),{quality:'auto',fps:60,resolution:[1234,567],touch:true,physicsHz:30});
    assert.throws(()=>gameSettings({physicsHz:30,scriptHz:60}),/interval/);
    assert.throws(()=>gameSettings({resolutionScale:.3,minResolutionScale:.5}),/interval/);
    assert.throws(()=>gameSettings({quality:'global'}));
    assert.equal(runtimeFieldValid('constructor',60),false);
    assert.deepEqual(runtimeFieldValue({resolution:[1234,567]},'resolution'),[1234,567]);
    assert.equal(runtimeFieldValid('resolution','640x360'),false);
    assert.equal(runtimeFieldValid('resolution',[0,640]),false);
});
