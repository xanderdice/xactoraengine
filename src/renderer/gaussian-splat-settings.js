import {assetIdValid} from '../assets/asset-input.js';
export const gaussianSplatPresets=Object.freeze(['global','performance','balanced','realistic']);
export const defaultSplatAxes='3dgs';
export const splatSourceAxes=Object.freeze([defaultSplatAxes,'native']);
// Postmultiply by Rz(pi) in capture space. Only the splat's basis changes.
// Missing sourceAxes preserves scenes authored before 0.10.54.
export function splatModelMatrix(world,sourceAxes='native',out){
 if(sourceAxes==='native')return world;
 if(sourceAxes!=='3dgs')throw Error('Invalid Gaussian source axes');
 const m=out??new Float32Array(16);
 for(let i=0;i<8;i++)m[i]=-world[i];
 for(let i=8;i<16;i++)m[i]=world[i];
 return m;
}
export function gaussianSplatSettings(value={}){
 const o={sourceAxes:value.sourceAxes??'native',asset:value.asset??'',qualityPreset:value.qualityPreset??'global',lod:value.lod??true,relighting:value.relighting??false,castShadows:value.castShadows??false,receiveShadows:value.receiveShadows??true,windResponse:value.windResponse??0};
 if(!splatSourceAxes.includes(o.sourceAxes)||o.asset!==''&&!assetIdValid(o.asset)||!gaussianSplatPresets.includes(o.qualityPreset)||typeof o.lod!=='boolean'||typeof o.relighting!=='boolean'||typeof o.castShadows!=='boolean'||typeof o.receiveShadows!=='boolean'||!Number.isFinite(o.windResponse)||o.windResponse<0||o.windResponse>4)throw Error('Invalid Gaussian splat settings');return o;
}
