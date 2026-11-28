const clipIds=new WeakMap();let nextClipId=1;
function clipId(clip){if(!clip)return 0;if(!clipIds.has(clip))clipIds.set(clip,nextClipId++);return clipIds.get(clip);}
export function blendSampleKey(clip,time,blend){return `${clipId(clip)}:${time}${blend?`[${blend.weight}:${blendSampleKey(blend.fromClip,blend.fromTime,blend.fromBlend)}:${blend.toBlend?blendSampleKey(clip,time,blend.toBlend):''}]`:''}`;}
export function motionClips(clip,blend){const list=new Set();function visit(c,b){if(c)list.add(c);if(b){visit(b.fromClip,b.fromBlend);if(b.toBlend)visit(c,b.toBlend);}}visit(clip,blend);return [...list].sort((a,b)=>clipId(a)-clipId(b));}
export function motionClipsKey(list){return list.map(clipId).join(':');}
