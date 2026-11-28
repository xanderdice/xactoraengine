import {isBlendTree2D,blendSpaceWeights} from './blend-space.js';
// Immutable 1D blend tree, with a normalized locomotion phase per instance.
const trees=new WeakSet();
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function createBlendTree({parameter='speed',points}={}){
 if(typeof parameter!=='string'||!parameter||!Array.isArray(points)||points.length<2)throw Error('Invalid 1D blend tree');
 const sorted=points.map(p=>{if(!finite(p?.value)||!(typeof p.clip==='string'&&p.clip||Number.isInteger(p.clip)&&p.clip>=0))throw Error('Invalid blend tree point');return Object.freeze({value:p.value,clip:p.clip});}).sort((a,b)=>a.value-b.value);
 for(let i=1;i<sorted.length;i++)if(sorted[i].value===sorted[i-1].value||!finite(sorted[i].value-sorted[i-1].value))throw Error('Invalid blend tree thresholds');
 const tree=Object.freeze({parameter,points:Object.freeze(sorted)});trees.add(tree);return tree;
}
export const isBlendTree=tree=>trees.has(tree)||isBlendTree2D(tree);
export class BlendTreeController{
 constructor(tree,{duration,apply,value,phase=0,speed=1}={}){
  if(!isBlendTree(tree)||typeof duration!=='function'||typeof apply!=='function'||!finite(phase)||!finite(speed)||speed<0)throw Error('Invalid blend tree controller');
  this.tree=tree;this.durations=tree.points.map(p=>{const d=duration(p);if(!finite(d)||d<=0)throw Error('Blend tree requires positive clip duration');return d;});this.apply=apply;this.phase=((phase%1)+1)%1;this.speed=speed;this.playing=true;if(tree.dimension===2){this.values=[0,0];for(const [i,n] of tree.parameters.entries())this.set(n,value?.[n]??(i===0?tree.points[0].x:tree.points[0].y));}else{this.value=tree.points[0].value;this.set(tree.parameter,value??this.value);}
 }
 set(name,value){if(this.tree.dimension===2){const i=this.tree.parameters.indexOf(name);if(i<0||!finite(value))throw Error('Invalid blend tree parameter');this.values[i]=value;return this;}if(name!==this.tree.parameter||!finite(value))throw Error('Invalid blend tree parameter');this.value=value;return this;}
 get(name){if(this.tree.dimension===2){const i=this.tree.parameters.indexOf(name);if(i<0)throw Error('Unknown blend tree parameter');return this.values[i];}if(name!==this.tree.parameter)throw Error('Unknown blend tree parameter');return this.value;}
 update(dt){if(!finite(dt)||dt<0||!finite(this.speed)||this.speed<0)throw Error('Invalid blend tree delta/speed');if(this.tree.dimension===2){if(!this.selection||this.lastX!==this.values[0]||this.lastY!==this.values[1]){this.selection=blendSpaceWeights(this.tree,...this.values);this.selectionDuration=this.selection.reduce((n,q)=>n+q.weight*this.durations[this.tree.points.indexOf(q.point)],0);[this.lastX,this.lastY]=this.values;}const samples=this.selection,duration=this.selectionDuration;if(this.playing){const advance=dt*this.speed/duration;if(!finite(advance))throw Error('Invalid blend tree phase');this.phase=(this.phase+advance)%1;}const sample=this.sample??(this.sample={});sample.samples=samples;sample.duration=duration;sample.phase=this.phase;this.apply(sample);return false;}const p=this.tree.points,n=p.length;let lo=0,hi=n-1;
  if(this.value<=p[0].value)hi=0;else if(this.value>=p[n-1].value)lo=n-1;else{while(hi-lo>1){const mid=(lo+hi)>>1;if(this.value>=p[mid].value)lo=mid;else hi=mid;}if(this.value===p[lo].value)hi=lo;}
  const weight=lo===hi?0:(this.value-p[lo].value)/(p[hi].value-p[lo].value),duration=this.durations[lo]*(1-weight)+this.durations[hi]*weight;
  if(this.playing){const advance=dt*this.speed/duration;if(!finite(advance))throw Error('Invalid blend tree phase');this.phase=(this.phase+advance)%1;}
  const sample=this.sample??(this.sample={});sample.lower=p[lo];sample.upper=p[hi];sample.weight=weight;sample.duration=duration;sample.phase=this.phase;this.apply(sample);return false;
 }
 report(){if(this.tree.dimension===2)return {parameters:Object.fromEntries(this.tree.parameters.map(n=>[n,this.get(n)])),phase:this.phase,samples:this.sample?.samples.map(q=>({clip:q.point.clip,weight:q.weight}))??[]};return {parameter:this.tree.parameter,value:this.value,phase:this.phase,weight:this.sample?.weight??0,lower:this.sample?.lower.clip??null,upper:this.sample?.upper.clip??null};}
}
