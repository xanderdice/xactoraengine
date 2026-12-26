// UI state belongs to the editor, not the simulation scene codec.
const vector3 = value => Array.isArray(value) && value.length === 3 &&
    value.every(n => typeof n === 'number' && Number.isFinite(Math.fround(n)));

export function validateEditorViewport(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).some(key => !['position', 'rotation'].includes(key)) ||
        !vector3(value.position) || !vector3(value.rotation)) throw Error('Invalid viewport vector');
    return {position: [...value.position], rotation: [...value.rotation]};
}

export function migrateSceneMetadata(document) {
    if (!document || typeof document !== 'object') return document;
    const {editorCursor, editorViewport, ...scene} = document;
    if (editorCursor === undefined && editorViewport === undefined) return document;
    const metadata = {...(scene.metadata ?? {})};
    if (editorCursor !== undefined) {
        if (!vector3(editorCursor)) throw Error('Invalid cursor vector');
        metadata.editorCursor = [...editorCursor];
    }
    if (editorViewport !== undefined) metadata.editorViewport = validateEditorViewport(editorViewport);
    return {...scene, metadata};
}

export function stripSceneMetadata(document) {
    const {metadata, ...scene} = migrateSceneMetadata(document);
    return scene;
}
