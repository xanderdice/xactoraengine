import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,stat,rm,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EditorProjects} from '../editor/editor-projects.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';

function scene(){const world=new World(),root=world.createActant('Main'),camera=world.createActant('Camera');root.addChild(camera);camera.addComponent('camera');return serializeScene(root,{format:'entities'});}
test('project build writes a distributable folder and replaces only an earlier build',async t=>{
    const base=await mkdtemp(join(tmpdir(),'xactora-build-'));t.after(()=>rm(base,{recursive:true,force:true}));
    const service=new EditorProjects(base),p=await service.run('create',{base,name:'Game',document:scene()});
    const call=(op,data={})=>service.run(op,{project:p.path,...data});
    const asset=await call('assetCreate',{name:'Texture',kind:'material'});
    const document=scene();document.entities[document.root].components.render={mesh:'box',material:asset.id};
    await call('sceneSave',{name:'Main.json',document});
    await assert.rejects(call('projectBuild'),/authorization/);
    const result=await call('projectBuild',{trustedScripts:true});
    assert.equal(result.path,join(p.path,'build'));
    const launcher=await readFile(join(result.path,'run.bat'),'utf8');
    assert.match(launcher,/node -e/);
    assert.match(launcher,/server\.listen\(0,'127\.0\.0\.1'/);
    assert.match(launcher,/Content-Type/);
    const inlineServer=launcher.match(/^node -e "([^\r\n]+)"$/m)?.[1];
    assert.ok(inlineServer,'Launcher must contain one self-contained Node command');
    assert.doesNotThrow(()=>new Function(inlineServer));
    const html=await readFile(join(result.path,'index.html'),'utf8');
    assert.match(html,/window\.__XACTORA_CONFIG__=/);
    assert.match(html,/import \{openProjectGame\} from '\.\/xactora-engine\.min\.js'/);
    assert.match(html,/await game\.play\(\)/);
    const engine=await readFile(join(result.path,'xactora-engine.min.js'),'utf8');
    assert.ok(engine.length>1000);
    assert.doesNotMatch(engine,/export const registerModuleScripts/);
    await assert.rejects(stat(join(result.path,'assets','src')),{code:'ENOENT'});
    assert.deepEqual((await readdir(result.path)).sort(),['assets','index.html','run.bat','xactora-engine.min.js']);
    for(const name of ['game.json','game-scripts.js','game.js','game.css','game-ui.css','toolbar.css','src'])await assert.rejects(stat(join(result.path,'assets',name)),{code:'ENOENT'});
    assert.doesNotMatch(engine,/structuredClone\(globalThis\.__XACTORA_CONFIG__\)/);
    assert.ok((await stat(join(result.path,'assets','scenes','Main.json'))).size>0);
    assert.ok((await stat(join(result.path,'assets','Texture.mat'))).size>0);
    assert.ok(result.files.every(file=>!/(^|\/)(?:game\.js|game\.json|game-scripts\.js|game\.css|toolbar\.css|game-ui\.css|src)(?:\/|$)/.test(file.path)));
    const before=new Map(await Promise.all(result.files.map(async file=>[file.path,await readFile(join(result.path,file.path))])));
    assert.match(html,/\"startScene\":\"Main.json\"/);
    assert.ok(result.files.some(file=>file.path==='index.html'));
    await writeFile(join(result.path,'old.txt'),'old');
    const rebuilt=await call('projectBuild',{trustedScripts:true});
    for(const file of rebuilt.files)assert.deepEqual(await readFile(join(result.path,file.path)),before.get(file.path),'nondeterministic '+file.path);
    assert.ok(!(await readdir(result.path)).includes('old.txt'));
    assert.ok((await stat(join(p.path,'scenes','Main.json'))).isFile());
});
test('project build rewrites only packaged bare xactora imports',async t=>{
    const base=await mkdtemp(join(tmpdir(),'xactora-build-script-'));t.after(()=>rm(base,{recursive:true,force:true}));
    const service=new EditorProjects(base),p=await service.run('create',{base,name:'ScriptGame',document:scene()});
    const call=(op,data={})=>service.run(op,{project:p.path,...data});
    const script=await call('assetCreate',{name:'Cube',kind:'script'});
    const original='import { Script } from "xactora"; export default class Cube extends Script { onUpdate() {} }';
    await writeFile(join(p.path,'assets','Cube.js'),original);
    const document=scene();document.entities[document.root].components.script={asset:script.id};
    await call('sceneSave',{name:'Main.json',document});
    const result=await call('projectBuild',{trustedScripts:true});
    const packed=await readFile(join(result.path,'assets','Cube.js'),'utf8');
    assert.match(packed,/from "\.\.\/xactora-engine\.min\.js"/);
    assert.equal(await readFile(join(p.path,'assets','Cube.js'),'utf8'),original);
    const html=await readFile(join(result.path,'index.html'),'utf8');
    assert.match(html,/\"scripts\":\[/);
    assert.match(html,/allowProjectScripts:true/);
    const {pathToFileURL}=await import('node:url');
    const runtime=await import(pathToFileURL(join(result.path,'xactora-engine.min.js')).href);
    assert.equal(typeof runtime.openProjectGame,'function');
    assert.equal(typeof runtime.Script,'function');
    const authored=await import(pathToFileURL(join(result.path,'assets','Cube.js')).href);
    assert.equal(typeof authored.default,'function');
    assert.equal(Object.getPrototypeOf(authored.default.prototype),runtime.Script.prototype);
    assert.deepEqual((await readdir(result.path)).sort(),['assets','index.html','run.bat','xactora-engine.min.js']);
});

test('editor exposes one project export action wired to the build pipeline',async()=>{
    const editorRoot=new URL('../editor/public/',import.meta.url);
    const html=await readFile(new URL('index.html',editorRoot),'utf8');
    const main=await readFile(new URL('main.js',editorRoot),'utf8');
    assert.match(html,/id="exportGame"/);
    assert.doesNotMatch(html,/id="projectBuild"|id="exportDialog"|id="exportForm"/);
    assert.match(main,/\$\('exportGame'\)\.onclick=\(\)=>run\(createProjectBuild\)/);
    assert.match(main,/project\.call\('projectBuild',\{trustedScripts:true\}\)/);
    assert.doesNotMatch(main,/project\.call\('projectBuildLegacy'/);
});

test('published engine is copied verbatim and legacy preview is retired',async()=>{
    const {readFile}=await import('node:fs/promises');
    const source=await readFile(new URL('../editor/editor-projects.js',import.meta.url),'utf8');
    assert.match(source,/await this\.collectBuildAssets\(p,\{startScene/);
    assert.match(source,/await copyFile\(engineFile,join\(stage,'xactora-engine\.min\.js'\)\)/);
    assert.doesNotMatch(source,/serveGamePreview|legacyExport/);
    assert.doesNotMatch(source,/compiledText\.replace\(/);
});

// Migrated from the retired export tests: publication is the only packaging path.
function publishedManifest(html){
    const match=html.match(/window\.__XACTORA_CONFIG__=(.*);<\/script>/);
    assert.ok(match,'Expected embedded validated manifest');
    return JSON.parse(match[1]);
}
async function buildFixture(t){
    const base=await mkdtemp(join(tmpdir(),'xactora-publication-'));
    t.after(()=>rm(base,{recursive:true,force:true}));
    const service=new EditorProjects(base);
    const project=await service.run('create',{base,name:'Publication',document:scene()});
    const call=(op,data={})=>service.run(op,{project:project.path,...data});
    return {project,call};
}
test('publication collects referenced assets, preserves scene sources and rejects missing scenes',async t=>{
    const {project,call}=await buildFixture(t);
    const used=await call('assetCreate',{name:'Used',kind:'material'});
    await call('assetCreate',{name:'Unused',kind:'material'});
    const document=scene();document.entities[document.root].components.render={mesh:'box',material:used.id};
    (document.metadata??={}).editorViewport={position:[1,2,3],rotation:[0,0,0]};
    await call('sceneSave',{name:'Main.json',document});
    const original=await readFile(join(project.path,'scenes','Main.json'));
    const result=await call('projectBuild',{trustedScripts:true});
    const manifest=publishedManifest(await readFile(join(result.path,'index.html'),'utf8'));
    assert.deepEqual(manifest.assets,{[used.id]:'Used.mat'});
    assert.deepEqual(await readFile(join(result.path,'assets','Used.mat')),await readFile(join(project.path,'assets','Used.mat')));
    assert.deepEqual(await readFile(join(project.path,'scenes','Main.json')),original);
    assert.equal(Object.hasOwn(JSON.parse(await readFile(join(result.path,'assets','scenes','Main.json'))),'metadata'),false);
    await assert.rejects(stat(join(result.path,'assets','Unused.mat')),{code:'ENOENT'});
    await call('sceneSave',{name:'Main.json',document:scene()});
    const originalBuild=await readFile(join(result.path,'index.html'));
    await rm(join(project.path,'scenes','Main.json'));
    await assert.rejects(call('projectBuild',{trustedScripts:true}),/scene|Scene/i);
    assert.deepEqual(await readFile(join(result.path,'index.html')),originalBuild);
});
test('publication validates script authorization, dependencies and retains project source',async t=>{
    const {project,call}=await buildFixture(t);
    const entry=await call('assetCreate',{name:'Logic',kind:'script'});
    const helper=await call('assetCreate',{name:'Helper',kind:'script'});
    const source='import { value } from "./Helper.js"; import { Script } from "xactora"; export default class Logic extends Script { onUpdate(){ this.actant.name=value; } }';
    await writeFile(join(project.path,'assets','Logic.js'),source);
    await writeFile(join(project.path,'assets','Helper.js'),'export const value="Loaded";');
    const document=scene();document.entities[document.root].components.script={asset:entry.id};
    await call('sceneSave',{name:'Main.json',document});
    await assert.rejects(call('projectBuild'),/authorization/);
    const result=await call('projectBuild',{trustedScripts:true});
    const manifest=publishedManifest(await readFile(join(result.path,'index.html'),'utf8'));
    assert.deepEqual(manifest.scripts,[entry.id]);
    assert.equal(manifest.assets[helper.id],'Helper.js');
    assert.match(await readFile(join(result.path,'assets','Logic.js'),'utf8'),/xactora-engine\.min\.js/);
    assert.equal(await readFile(join(project.path,'assets','Logic.js'),'utf8'),source);
    await writeFile(join(project.path,'assets','Logic.js'),'import Missing from "./NotFound.js"; export default Missing;');
    await assert.rejects(call('projectBuild',{trustedScripts:true}),/preflight|module|Script/i);
    assert.ok((await stat(join(result.path,'index.html'))).isFile());
});

test('publication embeds HUD and touch layout and rejects invalid settings',async t=>{
    const {call}=await buildFixture(t);
    const hud=[{id:'score',type:'text',text:'Score',anchor:'top-left',x:.05,y:.05,width:.4}];
    const touchLayout={moveEnd:.4,jumpStart:.8,jumpTop:.6,radius:48};
    await call('projectSettings',{settings:{hud,touchLayout}});
    await assert.rejects(call('projectSettings',{settings:{hud:[hud[0],hud[0]]}}),/Invalid HUD/);
    const result=await call('projectBuild',{trustedScripts:true});
    const manifest=publishedManifest(await readFile(join(result.path,'index.html'),'utf8'));
    assert.deepEqual(manifest.hud,hud);
    assert.deepEqual(manifest.touchLayout,touchLayout);
});

test('laboratory packaged fixture uses the published manifest and asset layout',async()=>{
    const root=new URL('../lab/runtime-package/',import.meta.url);
    const manifest=JSON.parse(await readFile(new URL('game.json',root),'utf8'));
    const {validateGameManifest}=await import('../src/assets/project-game.js');
    assert.doesNotThrow(()=>validateGameManifest(manifest));
    for(const sceneName of manifest.scenes)assert.ok((await stat(new URL('assets/scenes/'+sceneName,root))).isFile());
    for(const path of Object.values(manifest.assets))assert.ok((await stat(new URL('assets/'+path,root))).isFile());
    const script=await readFile(new URL('assets/Motion.js',root),'utf8');
    assert.match(script,/build\/xactora-engine\.min\.js/);
    const audit=await readFile(new URL('../lab/packaged-runtime-audit.js',import.meta.url),'utf8');
    assert.match(audit,/publication/);
    assert.doesNotMatch(audit,/open\(canvas,new URL\('\.\/runtime-package\/game\.json'/);
});
