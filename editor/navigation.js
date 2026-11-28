export { viewAngles, flyAxes, flyDelta } from '../src/core/camera.js';
export function panelWidth(side,requested,total,other){const min=side==='left'?150:180,max=Math.max(min,Math.min(600,total-other-270));return Math.max(min,Math.min(max,Math.round(requested)));}
