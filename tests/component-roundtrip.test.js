import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EditorProjects} from '../editor/editor-projects.js';
import {ProjectSession} from '../editor/public/projects.js';
import {insertNode, newDocument, nodeDocument} from '../editor/public/authoring.js';
import {componentDefaults, componentFields, patchComponents} from '../editor/public/inspector.js';
import {snapshotJSON} from '../editor/public/scenes.js';
import {createSceneComponent, instantiateScene, sceneComponentSchemas, serializeScene} from '../src/core/scene.js';
import {World} from '../src/core/world.js';
import {gaussianFixture} from '../lab/gaussian-fixture.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';

async function project(t) {
    const base = await mkdtemp(join(tmpdir(), 'xactora-components-'));
    t.after(() => rm(base, {recursive:true, force:true}));
    const service = new EditorProjects(base);
    const session = new ProjectSession((op, data) => service.run(op, data));
    const created = await session.create(base, 'Components', newDocument());
    const file = join(created.path, 'scenes', created.scene);
    const disk = async () => JSON.parse(await readFile(file, 'utf8'));
    const document = created.document;
    assert.deepEqual(await disk(), document);
    session.adopt(created);
    return {session, document, file, disk};
}

async function roundTrip(session, document, disk) {
    const snapshot = snapshotJSON(document);
    await session.save(snapshot, {serialized:true});
    const saved = await disk();
    assert.deepEqual(saved.entities, document.entities);
    const reopened = await session.openScene(session.current.scene);
    assert.deepEqual(reopened.document, saved);
    return reopened.document;
}

function checkRuntime(scene, renderAssets) {
    const world = new World();
    const assets = new Map(renderAssets.map(([id, kind]) => [id, {kind}]));
    const resources = kind => new Set([...assets.values()].filter(asset => asset.kind === kind));
    const renderer = {meshes:resources('mesh'), materials:resources('material')};
    const root = instantiateScene({world, root:world.root, renderer}, scene, {assets});
    try {
        const captured = serializeScene(root, {assets, format:'entities'});
        for (const [id, node] of Object.entries(scene.entities)) {
            assert.deepEqual(captured.entities[id].components, node.components, node.name);
        }
    } finally {
        root.destroy();
    }
}

test('every component goes from engine factory through Inspector and disk to the scene codec and Worker', async t => {
    const {session, document, disk} = await project(t);
    const ids = {};
    for (const type of Object.keys(sceneComponentSchemas)) {
        const data = componentDefaults(type);
        assert.deepEqual(data, createSceneComponent(type));
        const components = {[type]:data};
        if (type === 'cameraController') components.camera = componentDefaults('camera');
        ids[type] = insertNode(document, nodeDocument(type, document.root, components));
        for (const field of componentFields(type, [data])) {
            assert.deepEqual(field.values, [data[field.key]], type + '.' + field.key);
        }
    }
    const renderAssets = [['box','mesh'], ['matte','material']];
    const created = await roundTrip(session, document, disk);
    checkRuntime(created, renderAssets);

    const {client} = openTestWorker();
    try {
        const options = {renderAssets, remoteAudio:true, remoteInput:true, systems:{scripts:false}};
        await client.request('init', {scene:created, startPaused:true, options});
        for (const [type, id] of Object.entries(ids)) {
            const {actant} = await client.inspectActant(id);
            const record = actant.components.find(entry => entry.type === type);
            assert.equal(record.enabled, true, type);
            // Script internals are deliberately private to the Worker.
            if (type !== 'script') assert.deepEqual(record.data, created.entities[id].components[type], type);
        }
        await client.close();
    } finally {
        client.dispose();
    }
});

test('every authored field survives edits, serialization, project reload and runtime capture', async t => {
    const {session, document, disk} = await project(t);
    const script = await session.createAsset('', 'script', 'Move');
    const material = await session.createAsset('', 'material', 'Copper');
    const clip = await session.call('assetImport', {name:'clip.wav', base64:'AA=='});
    const splat = await session.call('assetImport', {name:'point.ply', base64:Buffer.from(gaussianFixture(1)).toString('base64')});
    const target = insertNode(document, nodeDocument('Target', document.root));
    const edits = {
        npc:{},
        camera:{followPlayer:true, followOffset:[1,2,-4], target:[0,0,3], near:.2, far:500, fov:80},
        cameraController:{
            mode:'thirdPerson', target, sensitivity:.01, distance:4, height:3, lookHeight:2,
            collision:true, collisionRadius:.3, speed:7
        },
        light:{
            type:'spot', color:[1,.6,0], direction:[0,-1,0], intensity:0, range:12,
            innerAngle:10, outerAngle:25, bakeMode:'mixed', castShadows:true, shadowCascades:2,
            shadowDistance:30, shadowCasterDistance:15, shadowSplitLambda:.25, shadowBias:.002,
            shadowNormalBias:.02, shadowSoftness:0, shadowStrength:.7, shadowNear:.2,
            volumetric:true, volumetricIntensity:0, shadowFilter:'pcss', shadowAngularRadius:.3, shadowMaxPenumbra:8
        },
        render:{
            mesh:'sphere', material:material.id, color:[.5,0,.25,1], castShadows:false, receiveShadows:false,
            lod:false, impostor:false, occluder:false, occlusionCull:false, mobility:'dynamic'
        },
        gaussianSplat:{
            asset:splat.id, sourceAxes:'native', qualityPreset:'balanced', lod:false,
            relighting:true, castShadows:true, receiveShadows:false, windResponse:1
        },
        volumeEffect:{preset:'smoke', size:[1,2,3], color:[1,1,1,0], density:0, speed:0, seed:0, qualityPreset:'performance'},
        particleSystem:{
            preset:'sparks', count:0, lifetime:3, size:.4, seed:0, velocity:[1,2,3], spread:[2,2,2],
            acceleration:[0,-2,0], windResponse:0, color:[1,1,0,1]
        },
        collider:{type:'sphere', radius:1, halfExtents:[1,2,1], trigger:true, layer:0, mask:0},
        rigidbody:{type:'static', mass:2, gravityScale:0, restitution:.5, friction:0, allowSleep:true, angular:true, angularDamping:0},
        character:{
            playerInput:true, cameraRelative:true, radius:.4, height:2, skin:0, stepHeight:0, slopeLimit:30,
            groundSnap:0, gravityScale:0, speed:0, jumpSpeed:0, layer:0, mask:0
        },
        script:{bindings:[{asset:script.id, enabled:false, attributes:{text:'', speed:0, active:false}}]},
        audioListener:{target:[0,1,2]},
        audioSource:{clip:clip.id, bus:'sfx', volume:0, loop:true, spatial:false, refDistance:2, maxDistance:50, rolloff:0}
    };
    assert.deepEqual(Object.keys(edits).sort(), Object.keys(sceneComponentSchemas).sort());
    for (const [type, values] of Object.entries(edits)) {
        const keys = Object.keys(values);
        const components = {[type]:componentDefaults(type)};
        if (type === 'cameraController') components.camera = componentDefaults('camera');
        const id = insertNode(document, nodeDocument(type, document.root, components));
        const patch = (key, value) => patchComponents(document, [id], type, key, value);
        if (type === 'script') {
            // Old documents use asset instead of bindings. The list editor replaces it on edit.
            components.script = {enabled:true, asset:script.id};
            insertNode(document, nodeDocument('Legacy', document.root, {script:components.script}));
            keys.push('asset');
        }
        assert.deepEqual(keys.sort(), Object.keys(sceneComponentSchemas[type]).sort(), type);
        if (type === 'cameraController') {
            patch('mode', 'freeFly');
            patch('speed', values.speed);
        }
        for (const [key, value] of Object.entries(values)) {
            if (type !== 'cameraController' || key !== 'speed') patch(key, value);
        }
        patch('enabled', false);
        assert.deepEqual(components[type], {enabled:false, ...values}, type);
    }
    const reopened = await roundTrip(session, document, disk);
    checkRuntime(reopened, [['box','mesh'], ['sphere','mesh'], ['matte','material'], [material.id,'material'], [splat.id,'gaussianSplat']]);
});

test('legacy scenes agree after opening, viewport-only autosave and ordinary save', async t => {
    const {session, document, file, disk} = await project(t);
    const parent = insertNode(document, nodeDocument('Moving', document.root, {script:{enabled:true, bindings:[]}}));
    const render = {enabled:true, mesh:'box', material:'matte'};
    const moving = insertNode(document, nodeDocument('Child', parent, {render:{...render, lod:true}}));
    const fixed = insertNode(document, nodeDocument('Static', document.root, {render:{...render, castShadows:false}}));
    await writeFile(file, JSON.stringify(document));
    const opened = await session.open(session.current.path);
    assert.deepEqual(await disk(), document);
    const {entities} = opened.document;
    assert.equal(entities[moving].components.render.lod, true);
    assert.equal(Object.hasOwn(entities[moving].components.render, 'impostor'), false);
    assert.equal(entities[fixed].components.render.castShadows, false);
    assert.equal(entities[fixed].components.render.lod, true);
    assert.equal(Object.hasOwn(entities[fixed].components.render, 'occluder'), false);
    const editorViewport = {position:[1,2,3], rotation:[0,1,0]};
    await session.save(undefined, {editorViewport});
    assert.deepEqual(await disk(), {...opened.document, metadata:{...opened.document.metadata,editorViewport}});
    await session.save(document);
    assert.deepEqual(await disk(), opened.document);
});
