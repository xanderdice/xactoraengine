import {isBlendTree} from './blend-tree.js';
// Immutable, shareable graph; mutable parameters and clock belong to each actor.
const graphs=new WeakMap();
const comparisons={ '==':(a,b)=>a===b,'!=':(a,b)=>a!==b,'>':(a,b)=>a>b,'>=':(a,b)=>a>=b,'<':(a,b)=>a<b,'<=':(a,b)=>a<=b };
export function createAnimationGraph({initial,parameters={},states,transitions=[]}={}){
 if(!states||!Object.hasOwn(states,initial)||!Array.isArray(transitions))throw Error('Invalid animation graph initial state');
 const names=Object.keys(states),byName=new Map(),params=new Map(),defaults=[];
 for(const [name,value] of Object.entries(parameters)){
  const type=value?.type==='trigger'?'trigger':typeof value==='boolean'?'boolean':Number.isFinite(value)?'number':null;
  if(!type)throw Error('Invalid animation parameter: '+name);params.set(name,{index:defaults.length,type});defaults.push(type==='trigger'?false:value);
 }
 for(const name of names){const s=states[name];if(!name||name==='*'||!s||!(s.tree?isBlendTree(s.tree)&&s.clip===undefined&&(s.tree.parameters??[s.tree.parameter]).every(n=>params.get(n)?.type==='number')&&s.loop!==false&&(s.seek??0)===0:typeof s.clip==='string'&&s.clip||Number.isInteger(s.clip)&&s.clip>=0))throw Error('Invalid animation state: '+name);
  const speed=s.speed??1,seek=s.seek??0;if(!Number.isFinite(speed)||speed<0||!Number.isFinite(seek)||seek<0)throw Error('Invalid state playback: '+name);
  byName.set(name,Object.freeze({name,clip:s.clip,tree:s.tree??null,loop:s.loop!==false,speed,seek}));}
 const ordered=transitions.map((t,index)=>{const {from,to}=t,fade=t.fade??.15,priority=t.priority??0,exitTime=t.exitTime??null;
  if((from!=='*'&&!byName.has(from))||!byName.has(to)||from===to||!Number.isFinite(fade)||fade<0||!Number.isFinite(priority)||exitTime!==null&&(!Number.isFinite(exitTime)||exitTime<0)||!Array.isArray(t.when??[]))throw Error('Invalid animation transition '+index);
  const conditions=(t.when??[]).map(c=>{const p=params.get(c.param),op=c.op??'==',value=c.value??true;if(!p||!Object.hasOwn(comparisons,op)||p.type==='number'&&!Number.isFinite(value)||p.type!=='number'&&(typeof value!=='boolean'||!['==','!='].includes(op))||p.type==='trigger'&&(op!=='=='||value!==true))throw Error('Invalid animation condition: '+c.param);return {index:p.index,check:comparisons[op],value,trigger:p.type==='trigger'};});
  return {from,to,fade,priority,exitTime,conditions,index};
 }).sort((a,b)=>b.priority-a.priority||Number(a.from==='*')-Number(b.from==='*')||a.index-b.index);
 const outgoing=new Map(names.map(n=>[n,ordered.filter(t=>(t.from===n||t.from==='*')&&t.to!==n)]));
 const graph=Object.freeze({initial,states:Object.freeze([...byName.values()]),parameterNames:Object.freeze([...params.keys()]),transitionCount:ordered.length});graphs.set(graph,{byName,params,defaults,outgoing});return graph;
}
export class AnimationController{
 #data; #play; #durations; #values; #tick; #progress;
 constructor(graph,{play,duration,tick=null,progress=null}){const data=graphs.get(graph);if(!data||typeof play!=='function'||typeof duration!=='function')throw Error('Invalid animation controller');this.graph=graph;this.#data=data;this.#play=play;this.#tick=tick;this.#progress=progress;this.#durations=new Map();for(const s of graph.states){const d=duration(s);if(!Number.isFinite(d)||d<0)throw Error('Invalid state clip duration: '+s.name);this.#durations.set(s.name,d);}this.#values=data.defaults.slice();this.state=graph.initial;this.elapsed=0;this.fadeRemaining=0;this.transitions=0;this.#play(data.byName.get(this.state),0,this);}
 set(name,value){const p=this.#data.params.get(name);if(!p||p.type==='trigger'||(p.type==='number'?!Number.isFinite(value):typeof value!=='boolean'))throw Error('Invalid parameter value: '+name);this.#values[p.index]=value;return this;}
 get(name){const p=this.#data.params.get(name);if(!p)throw Error('Unknown animation parameter: '+name);return this.#values[p.index];}
 trigger(name){return this.setTrigger(name,true);}
 resetTrigger(name){return this.setTrigger(name,false);}
 setTrigger(name,value){const p=this.#data.params.get(name);if(p?.type!=='trigger'||typeof value!=='boolean')throw Error('Invalid trigger: '+name);this.#values[p.index]=value;return this;}
 // Exactly one transition per update. During a crossfade, queue requests in
 // parameters/triggers until it finishes: never jump from a partially mixed pose.
 update(dt){if(!Number.isFinite(dt)||dt<0)throw Error('Invalid controller delta');let changed=false;
  if(this.fadeRemaining<=1e-9){const s=this.#data.byName.get(this.state),d=this.#durations.get(this.state),progress=this.#progress?.(s)??(d>0?(s.seek+this.elapsed*s.speed)/d:1);
   for(const t of this.#data.outgoing.get(this.state)){if(t.exitTime!==null&&progress+1e-9<t.exitTime)continue;let match=true;for(const c of t.conditions)if(!c.check(this.#values[c.index],c.value)){match=false;break;}if(!match)continue;
    this.#play(this.#data.byName.get(t.to),t.fade,this);for(const c of t.conditions)if(c.trigger)this.#values[c.index]=false;this.state=t.to;this.elapsed=0;this.fadeRemaining=t.fade;this.transitions++;changed=true;break;}
  }
  this.#tick?.(dt,this);this.elapsed+=dt;this.fadeRemaining=Math.max(0,this.fadeRemaining-dt);return changed;
 }
 report(){return {state:this.state,elapsed:this.elapsed,fadeRemaining:this.fadeRemaining,transitions:this.transitions,parameters:Object.fromEntries(this.graph.parameterNames.map(n=>[n,this.get(n)]))};}
}
