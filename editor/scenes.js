import { SCENE_LIMIT } from './projects.js';
export function snapshotJSON(document){
    const json=JSON.stringify(document);
    // UTF-8 uses at most three bytes per UTF-16 code unit, including surrogates.
    // Only ambiguous sizes require allocating a Blob to measure exact bytes.
    if(json.length>SCENE_LIMIT||(json.length>Math.floor(SCENE_LIMIT/3)&&new Blob([json]).size>SCENE_LIMIT))throw Error('Escena supera 8 MiB');
    return json;
}
export { isPrefabAsset, prefabDocument } from '../src/core/scene.js';
export * from '../src/core/scene-references.js';
