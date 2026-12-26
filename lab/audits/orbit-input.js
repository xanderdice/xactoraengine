// Absolute CSS pixels avoid movementX/Y device-dependent units and support touch.
// One captured pointer; consume once at the game-frame boundary, no event arrays.
export class OrbitInput {
 constructor(){this.id=null;this.x=0;this.y=0;this.dx=0;this.dy=0;this.events=0;this.lastEvent=null;this.maxEventGapMs=0;}
 begin(e){if(this.id!==null||e.isPrimary===false||e.button!==0||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))return false;this.id=e.pointerId;this.x=e.clientX;this.y=e.clientY;this.lastEvent=null;return true;}
 move(e){if(e.pointerId!==this.id||this.id===null||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))return false;const dx=e.clientX-this.x,dy=e.clientY-this.y;this.x=e.clientX;this.y=e.clientY;this.dx+=dx;this.dy+=dy;this.events++;if(Number.isFinite(e.timeStamp)){if(this.lastEvent!==null)this.maxEventGapMs=Math.max(this.maxEventGapMs,e.timeStamp-this.lastEvent);this.lastEvent=e.timeStamp;}return true;}
 end(e){if(e.pointerId!==this.id)return false;this.id=null;this.lastEvent=null;return true;}
 cancel(e){if(e&&e.pointerId!==this.id)return false;this.id=null;this.lastEvent=null;this.clear();return true;}
 clear(){this.dx=this.dy=this.events=this.maxEventGapMs=0;}
}
// Diagnostic only, no arrays or sorting during movement. No display timing inference.
export class OrbitTrace {
 constructor(){this.frames=0;this.dragFrames=0;this.eventFrames=0;this.movingFrames=0;this.events=0;this.maxEventsPerFrame=0;this.maxEventGapMs=0;this.maxDeltaCssPx=0;this.totalDeltaCssPx=0;}
 observe(input){this.frames++;if(input.id!==null)this.dragFrames++;if(input.events)this.eventFrames++;this.events+=input.events;this.maxEventsPerFrame=Math.max(this.maxEventsPerFrame,input.events);this.maxEventGapMs=Math.max(this.maxEventGapMs,input.maxEventGapMs);const delta=Math.hypot(input.dx,input.dy);if(delta){this.movingFrames++;this.totalDeltaCssPx+=delta;this.maxDeltaCssPx=Math.max(this.maxDeltaCssPx,delta);}}
 report(){return {...this};}
}
// Automatic bounded trace of ordinary drags; sorting only on explicit report.
export class DragFrameTrace {
 constructor(capacity=1200){this.intervals=new Float32Array(capacity);this.count=0;this.cursor=0;this.frames=0;this.zeroMotionFrames=0;this.eventFrames=0;this.longIntervals=0;this.over50ms=0;this.maxRafGapMs=0;this.maxInputGapMs=0;}
 observe(input,timing,fps){this.frames++;if(!input.dx&&!input.dy)this.zeroMotionFrames++;if(input.events)this.eventFrames++;this.maxInputGapMs=Math.max(this.maxInputGapMs,input.maxEventGapMs);this.maxRafGapMs=Math.max(this.maxRafGapMs,timing.rafMaxGapMs??0);const ms=timing.unscaledDeltaTime*1000;if(!Number.isFinite(ms)||ms<=0)return;this.intervals[this.cursor]=ms;this.cursor=(this.cursor+1)%this.intervals.length;this.count=Math.min(this.count+1,this.intervals.length);if(fps>0&&ms>1000/fps*1.5)this.longIntervals++;if(ms>50)this.over50ms++;}
 report(){const a=Array.from(this.intervals.subarray(0,this.count)).sort((x,y)=>x-y),q=p=>a.length?a[Math.ceil(a.length*p)-1]:null;return {mode:'ordinary drag frames, not display timestamps',frames:this.frames,eventFrames:this.eventFrames,zeroMotionFrames:this.zeroMotionFrames,longIntervals:this.longIntervals,over50ms:this.over50ms,maxRafGapMs:this.maxRafGapMs,maxInputGapMs:this.maxInputGapMs,intervals:{samples:a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)}};}
}

// Free-camera movement uses the visual clock, never fixed physics steps.
// Returns false when stationary; no temporary vectors or allocations.
export function advanceOrbitTarget(target,keys,az,dt,speed=8){
 const dx=Number(keys.has('d'))-Number(keys.has('a')),dz=Number(keys.has('s'))-Number(keys.has('w'));
 if((!dx&&!dz)||!(dt>0))return false;
 const c=Math.cos(az),s=Math.sin(az),step=dt*speed;
 target[0]+=(-dx*c+dz*s)*step;target[2]+=(dx*s+dz*c)*step;return true;
}
