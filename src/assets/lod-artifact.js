// Engine-owned, portable binary LOD artifact. No filesystem or editor dependency.
// Header: magic, format version, algorithm version, metadata length, payload length.
export const LOD_FORMAT_VERSION = 2;
export const LOD_ALGORITHM_VERSION = 2;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const MAGIC = 0x444f4c58; // XLOD, little endian
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_LEVELS = 3;

export async function lodSourceHash(bytes) {
    if (!(bytes instanceof Uint8Array)) throw Error('LOD source must be Uint8Array');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function lodArtifactIdentity(sourceHash,profile='balanced') {
    const parameters=profile==='performance'?{ratios:[0.45,0.20,0.08],minTriangles:64}:
        profile==='quality'?{ratios:[0.70,0.40,0.18],minTriangles:128}:
        {ratios:[0.55,0.28,0.12],minTriangles:64};
    const identity={sourceHash,profile,algorithmVersion:LOD_ALGORITHM_VERSION,parameters};
    checkIdentity(identity);
    return identity;
}

function checkIdentity(identity) {
    if (!identity || !/^[a-f0-9]{64}$/.test(identity.sourceHash) ||
        !['performance', 'balanced', 'quality'].includes(identity.profile) ||
        identity.algorithmVersion !== LOD_ALGORITHM_VERSION ||
        !identity.parameters || !Array.isArray(identity.parameters.ratios) ||
        identity.parameters.ratios.some(v => !Number.isFinite(v) || v <= 0 || v >= 1) ||
        !Number.isInteger(identity.parameters.minTriangles) || identity.parameters.minTriangles < 1) throw Error('Invalid LOD artifact identity');
}

function checkedLevel(level) {
    if (!(level.vertices instanceof Float32Array) || level.vertices.length % 8 ||
        !(level.indices instanceof Uint16Array || level.indices instanceof Uint32Array) ||
        level.indices.length % 3 || !level.indices.length ||
        !Number.isFinite(level.radius) || level.radius < 0 ||
        !Number.isFinite(level.lodErrorRatio ?? 0) || (level.uv2 &&
        (!(level.uv2 instanceof Float32Array) || level.uv2.length !== level.vertices.length / 4)))
        throw Error('Invalid LOD artifact geometry');
    const count = level.vertices.length / 8;
    if (!count || !level.vertices.every(Number.isFinite) ||
        !level.indices.every(i => i < count) || level.uv2 && !level.uv2.every(Number.isFinite))
        throw Error('Invalid LOD artifact geometry data');
}

export function serializeLODArtifact(levels, identity) {
    checkIdentity(identity);
    if (!Array.isArray(levels) || levels.length > MAX_LEVELS) throw Error('Invalid LOD artifact levels');
    const descriptors = [];
    const parts = [];
    let payloadBytes = 0;
    for (const level of levels) {
        checkedLevel(level);
        const arrays = [level.vertices, level.indices, ...(level.uv2 ? [level.uv2] : [])];
        descriptors.push({ vertices: level.vertices.length, indices: level.indices.length,
            indexType: level.indices instanceof Uint32Array ? 32 : 16,
            uv2: level.uv2?.length ?? 0, radius: level.radius,
            lodErrorRatio: level.lodErrorRatio ?? 0 });
        for (const array of arrays) {
            const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
            payloadBytes += bytes.byteLength;
            parts.push(bytes);
        }
    }
    const metadata = encoder.encode(JSON.stringify({ ...identity, levels: descriptors }));
    const length = 20 + metadata.length + payloadBytes;
    if (length > MAX_BYTES) throw Error('LOD artifact exceeds budget');
    const buffer = new ArrayBuffer(length), view = new DataView(buffer), out = new Uint8Array(buffer);
    view.setUint32(0, MAGIC, true);
    view.setUint32(4, LOD_FORMAT_VERSION, true);
    view.setUint32(8, LOD_ALGORITHM_VERSION, true);
    view.setUint32(12, metadata.length, true);
    view.setUint32(16, payloadBytes, true);
    out.set(metadata, 20);
    let offset = 20 + metadata.length;
    for (const bytes of parts) { out.set(bytes, offset); offset += bytes.length; }
    return buffer;
}

export function deserializeLODArtifact(input, identity) {
    checkIdentity(identity);
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength < 20 || bytes.byteLength > MAX_BYTES) throw Error('Invalid LOD artifact size');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const metadataLength = view.getUint32(12, true), payloadLength = view.getUint32(16, true);
    if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== LOD_FORMAT_VERSION ||
        view.getUint32(8, true) !== LOD_ALGORITHM_VERSION ||
        metadataLength > 8192 || 20 + metadataLength + payloadLength !== bytes.byteLength)
        throw Error('Invalid LOD artifact header');
    const metadata = JSON.parse(decoder.decode(bytes.subarray(20, 20 + metadataLength)));
    if (metadata.sourceHash !== identity.sourceHash || metadata.profile !== identity.profile ||
        metadata.algorithmVersion !== identity.algorithmVersion ||
        JSON.stringify(metadata.parameters) !== JSON.stringify(identity.parameters) ||
        !Array.isArray(metadata.levels) || metadata.levels.length > MAX_LEVELS)
        throw Error('LOD artifact identity mismatch');
    let offset = 20 + metadataLength;
    function take(Type, count) {
        if (!Number.isSafeInteger(count) || count < 0 || count > MAX_BYTES / Type.BYTES_PER_ELEMENT ||
            offset + count * Type.BYTES_PER_ELEMENT > bytes.byteLength) throw Error('Invalid LOD artifact payload');
        const result = new Type(count);
        new Uint8Array(result.buffer).set(bytes.subarray(offset, offset + result.byteLength));
        offset += result.byteLength;
        return result;
    }
    const levels = metadata.levels.map(d => {
        const vertices = take(Float32Array, d.vertices);
        if (d.indexType !== 16 && d.indexType !== 32) throw Error('Invalid LOD index type');
        const indices = take(d.indexType === 16 ? Uint16Array : Uint32Array, d.indices);
        const uv2 = d.uv2 ? take(Float32Array, d.uv2) : undefined;
        const level = { vertices, indices, radius: d.radius, lodErrorRatio: d.lodErrorRatio,
            ...(uv2 ? { uv2 } : {}) };
        checkedLevel(level);
        return level;
    });
    if (offset !== bytes.byteLength) throw Error('LOD artifact trailing bytes');
    return levels;
}

// File names describe the geometry level; recipe identity stays in the directory
// and in each artifact header. No filesystem dependency in this module.
export function lodLevelPaths(assetPath, meshIndex, identity, count=3) {
    checkIdentity(identity);
    if (!Number.isInteger(meshIndex) || meshIndex < 0 || meshIndex > 65535 ||
        !Number.isInteger(count) || count < 1 || count > MAX_LEVELS) throw Error('Invalid LOD level path');
    const base = assetPath.split(/[\\/]/).pop().replace(/\.glb$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'model';
    const folder = `${meshIndex}-${identity.sourceHash}-${identity.profile}`;
    return Array.from({length:count}, (_,i) => `${folder}/${base}-lod${i+1}.xlod`);
}

export function serializeLODLevels(levels, identity) {
    if (!Array.isArray(levels) || !levels.length || levels.length > MAX_LEVELS) throw Error('Invalid LOD levels');
    return levels.map(level => new Uint8Array(serializeLODArtifact([level], identity)));
}

export function deserializeLODLevels(parts, identity) {
    if (!Array.isArray(parts) || !parts.length || parts.length > MAX_LEVELS) throw Error('Invalid LOD level parts');
    return parts.map(part => {
        const levels = deserializeLODArtifact(part, identity);
        if (levels.length !== 1) throw Error('Invalid individual LOD level');
        return levels[0];
    });
}
