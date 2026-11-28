import {writeFile} from 'node:fs/promises';
import {BAKE_SCENES,cityBuildings,CITY_EXTRAS,LAB_BOXES,bakeSun} from '../editor/audits/bake-layout.js';
import {boxBakeGeometry,bakePlanar} from './lightmap-baker.js';
for(const [scene,config] of Object.entries(BAKE_SCENES)){
 const started=performance.now(),boxes=scene==='city'?[...cityBuildings(),...CITY_EXTRAS]:LAB_BOXES,sun=bakeSun(config.hour),result=bakePlanar({geometry:boxBakeGeometry(boxes),center:config.center,size:config.size,width:config.resolution,samples:config.samples,sun,skyScale:sun.skyScale,skyBounce:true});
 const buffer=new ArrayBuffer(8+result.rgb.byteLength),view=new DataView(buffer);view.setUint32(0,result.width,true);view.setUint32(4,result.height,true);for(let i=0;i<result.rgb.length;i++)view.setFloat32(8+i*4,result.rgb[i],true);
 await writeFile(new URL(`../editor/audits/assets/${scene}-irradiance.bin`,import.meta.url),new Uint8Array(buffer));
 const avg=Array.from({length:3},(_,c)=>result.bounce.reduce((s,v,i)=>i%3===c?s+v:s,0)/(result.width*result.height));
 console.log(JSON.stringify({scene,boxes:boxes.length,resolution:result.width,samples:config.samples,skyRays:result.skyRays,hitRays:result.hitRays,bounceRays:result.bounceRays,skyBounceRays:result.skyBounceRays,skyBounceVisible:result.skyBounceVisible,meanBounce:avg,bytes:buffer.byteLength,ms:performance.now()-started}));
}
