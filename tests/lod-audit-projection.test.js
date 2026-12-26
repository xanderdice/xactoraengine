import test from 'node:test';
import assert from 'node:assert/strict';
import {transitionDepth} from '../src/renderer/lod-policy.js';

test('off-axis GLB LOD probes preserve radial distance and screen-space position',()=>{
    const radius=2.0098567444977538;
    const height=540,width=960,fov=60;
    for(const position of [-0.65,0,0.65]){
        for(const pixels of [210,115,45]){
            const distance=transitionDepth(radius,height,fov,pixels);
            const lateral=position*Math.tan(fov*Math.PI/360)*width/height;
            const depth=distance/Math.hypot(1,lateral);
            const x=-lateral*depth;
            assert.ok(Math.abs(Math.hypot(x,depth)-distance)<1e-9);
            const projected=2*radius*height/(Math.tan(fov*Math.PI/360)*2*(distance-radius));
            assert.ok(Math.abs(projected-pixels)<1e-9);
            const screenPosition=-x/depth/(Math.tan(fov*Math.PI/360)*width/height);
            assert.ok(Math.abs(screenPosition-position)<1e-9);
        }
    }
});


test('first GLB LOD capture uses the effective target height, not the previous render height',()=>{
    const radius=2.0098567444977538;
    const pixels=[210,115,45];
    const thresholds=[160,80,30];
    const previousHeight=540;
    const requestedHeight=360;
    const classify=diameter=>thresholds.filter(threshold=>diameter<threshold).length;
    // The old audit placed objects before the pending resize took effect.
    const stale=pixels.map(pixel=>{
        const distance=transitionDepth(radius,previousHeight,60,pixel);
        return classify(radius*requestedHeight/Math.tan(Math.PI/6)/(distance-radius));
    });
    assert.deepEqual(stale,[1,2,2]);
    // After applying renderer.resize(), the very first capture is correct.
    const current=pixels.map(pixel=>{
        const distance=transitionDepth(radius,requestedHeight,60,pixel);
        return classify(radius*requestedHeight/Math.tan(Math.PI/6)/(distance-radius));
    });
    assert.deepEqual(current,[0,1,2]);
});
