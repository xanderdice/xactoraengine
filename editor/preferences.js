import { gizmoSnapDefaults } from '../src/renderer/gizmos.js';
// Editor preferences only; never persisted in a scene or used by the runtime.
export const defaults = Object.freeze({language:'es', theme:'ice', fontScale:'1', gameResolution:'auto', speed:6, sensitivity:1, stats:true, grid:true, icons:true, cursorVisible:true, snap:false, ...gizmoSnapDefaults});
const key = 'xePreferences';
export function normalizePreferences(value) {
    const result = {...defaults};
    for (const [name, fallback] of Object.entries(defaults)) {
        const v = value?.[name];
        if (typeof fallback === 'boolean' && typeof v === 'boolean') result[name] = v;
        else if (name === 'language' && ['es','en'].includes(v)) result[name] = v;
        else if (name === 'theme' && ['ice','matrix','graphite'].includes(v)) result[name] = v;
        else if (name === 'fontScale' && ['1','1.15','1.3'].includes(v)) result[name] = v;
        else if (name === 'gameResolution' && ['auto','360x640','640x360','720x1280','1280x720'].includes(v)) result[name] = v;
        else if (name === 'speed' && Number.isFinite(v) && v >= .1 && v <= 100) result[name] = v;
        else if (name === 'snapPosition' && Number.isFinite(v) && v >= .001 && v <= 10000) result[name] = v;
        else if (name === 'snapRotation' && Number.isFinite(v) && v >= .1 && v <= 180) result[name] = v;
        else if (name === 'snapScale' && Number.isFinite(v) && v >= .001 && v <= 10) result[name] = v;
        else if (name === 'sensitivity' && Number.isFinite(v) && v >= .1 && v <= 5) result[name] = v;
    }
    return result;
}
export function readPreferences(storage) {
    try { return normalizePreferences(JSON.parse(storage.getItem(key))); }
    catch { return {...defaults}; }
}
export function writePreferences(storage, value) {
    try { storage.setItem(key, JSON.stringify(normalizePreferences(value))); return true; }
    catch { return false; }
}
