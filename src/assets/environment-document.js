import {assetIdValid} from './asset-input.js';
// WebGPU cube array order; authored directions follow Xactora's +Z forward.
export const ENVIRONMENT_FACES=Object.freeze(['right','left','up','down','front','back']);
export const isEnvironmentFaceAsset=path=>/\.(hdr|png|jpe?g|webp)$/i.test(path);
export const isEnvironmentCubeAsset=path=>/\.env\.json$/i.test(path);
export const isEnvironmentVideoAsset=path=>/\.(mp4|webm)$/i.test(path);
export const isEnvironmentAsset=path=>isEnvironmentFaceAsset(path)||isEnvironmentCubeAsset(path)||isEnvironmentVideoAsset(path);
export function validateEnvironmentFaces(faces,valid){
    if(!faces||Object.getPrototypeOf(faces)!==Object.prototype||Object.keys(faces).length!==6||!ENVIRONMENT_FACES.every(name=>Object.hasOwn(faces,name)&&valid(faces[name])))throw Error('Expected six environment faces: '+ENVIRONMENT_FACES.join(', '));
    return Object.fromEntries(ENVIRONMENT_FACES.map(name=>[name,faces[name]]));
}
// Authored source references only. No baked data or new cache format.
export function environmentCubeDocument(value){
    if(!value||value.version!==1||Object.keys(value).length!==2||!Object.hasOwn(value,'faces'))throw Error('Invalid environment cube document');
    return {version:1,faces:validateEnvironmentFaces(value.faces,assetIdValid)};
}
