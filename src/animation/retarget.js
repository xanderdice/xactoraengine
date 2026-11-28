import {createAnimationClip,getSkeletonDefinition,getAnimationTracks} from './pose.js';
import {multiplyQuat as mul} from '../core/math.js';
// Retarget at asset preparation, not per actor/frame. Positive uniform rest
// scales and corresponding joint chains make rest-basis conversion well defined.
const I=[0,0,0,1];
const inv=q=>[-q[0],-q[1],-q[2],q[3]];
const normalized=q=>{const n=Math.hypot(...q);return q.map(v=>v/n);};
const rotate=(q,v)=>mul(mul(q,[...v,0]),inv(q)).slice(0,3);
const aliases=new Map([['pelvis','hips'],['hip','hips']]);
for(const side of ['left','right']){const s=side[0];for(const [canonical,variants] of Object.entries({arm:['upperarm','arm'],forearm:['lowerarm','forearm'],upleg:['upperleg','thigh','upleg'],leg:['lowerleg','calf','shin','leg'],hand:['hand'],foot:['foot'],shoulder:['clavicle','shoulder'],toebase:['toe','toebase']}))for(const v of variants)for(const k of [side+v,v+side,s+v,v+s])aliases.set(k,side+canonical);}
function canonical(name){const n=name.replace(/#\d+$/,'').split(/[:|]/).at(-1).toLowerCase().replace(/^mixamorig\d*/,'').replace(/[^a-z0-9]/g,'');return aliases.get(n)??n;}
function indexByName(bones){const map=new Map();for(const [i,b] of bones.entries()){const k=canonical(b.name);if(!k)continue;const list=map.get(k)??[];list.push(i);map.set(k,list);}return map;}
function resolve(bones,index,name){if(typeof name!=='string'||!name)throw Error('Invalid retarget joint name');const exact=bones.findIndex(b=>b.name===name);if(exact>=0)return exact;const list=index.get(canonical(name));if(list?.length!==1)throw Error('Unknown or ambiguous retarget joint: '+name);return list[0];}
function restWorld(bones){const out=[];for(const b of bones){const [s,y,z]=b.scale;if(!(s>0)||Math.abs(s-y)>s*1e-5||Math.abs(s-z)>s*1e-5)throw Error('Retargeting requires positive uniform rest scales');const p=out[b.parent],q=normalized(b.rotation),v=rotate(p?.q??I,b.translation).map((x,k)=>x*(p?.scale??1)+(p?.pos[k]??0));out.push({q:normalized(mul(p?.q??I,q)),scale:s*(p?.scale??1),pos:v});}return out;}
function ancestor(bones,j,mapped){for(let p=bones[j].parent;p>=0;p=bones[p].parent)if(mapped.has(p))return p;return -1;}
function restTrack(track,bone){const width=track.path==='rotation'?4:3,cubic=track.interpolation==='CUBICSPLINE',rest=bone[track.path];for(let k=0;k<track.values.length;k+=width){const tangent=cubic&&(k/width)%3!==1,sign=!tangent&&width===4&&rest.reduce((sum,x,i)=>sum+x*track.values[k+i],0)<0?-1:1;for(let i=0;i<width;i++)if(Math.abs(track.values[k+i]-(tangent?0:rest[i]*sign))>1e-7)return false;}return true;}
function canonicalOptions(options={}){const {name, map={},translation='root',motionJoint,translationScale='auto',allowPartial=false}=options;if(map===null||typeof map!=='object'||Array.isArray(map)||Object.values(map).some(v=>v!==null&&(typeof v!=='string'||!v))||motionJoint!==undefined&&(typeof motionJoint!=='string'||!motionJoint)||!['root','all','none'].includes(translation)||!(translationScale==='auto'||Number.isFinite(translationScale)&&translationScale>0)||typeof allowPartial!=='boolean'||name!==undefined&&(typeof name!=='string'||!name))throw Error('Invalid retarget options');return {name,map:Object.fromEntries(Object.entries(map).sort(([a],[b])=>a.localeCompare(b))),translation,motionJoint,translationScale,allowPartial};}
export function retargetOptionsKey(options){return JSON.stringify(canonicalOptions(options));}
export function retargetAnimationClip(sourceClip,targetSkeleton,options={}){
 const opts=canonicalOptions(options),sourceSkeleton=sourceClip?.skeleton,src=getSkeletonDefinition(sourceSkeleton),dst=getSkeletonDefinition(targetSkeleton),sw=restWorld(src),tw=restWorld(dst),si=indexByName(src),ti=indexByName(dst),mapping=new Map(),used=new Set(),excluded=new Set();
 for(const [target,source] of Object.entries(opts.map)){const t=resolve(dst,ti,target);if(mapping.has(t)||excluded.has(t))throw Error('Duplicate target retarget joint');if(source===null){excluded.add(t);continue;}const s=resolve(src,si,source);if(used.has(s))throw Error('Retarget map must be one-to-one');mapping.set(t,s);used.add(s);}
 for(const [t,b] of dst.entries()){if(mapping.has(t)||excluded.has(t))continue;const key=canonical(b.name),candidates=si.get(key);if(ti.get(key)?.length===1&&candidates?.length===1&&!used.has(candidates[0])){mapping.set(t,candidates[0]);used.add(candidates[0]);}}
 if(!mapping.size)throw Error('No matching retarget joints');const sourceToTarget=new Map([...mapping].map(([t,s])=>[s,t]));const ratios=[];
 for(const [t,s] of mapping){const tp=ancestor(dst,t,mapping),sp=ancestor(src,s,sourceToTarget);if((tp<0)!==(sp<0)||tp>=0&&mapping.get(tp)!==sp)throw Error('Incompatible mapped retarget hierarchy: '+dst[t].name);if(tp>=0){const dist=(a,b)=>Math.hypot(...a.pos.map((x,k)=>x-b.pos[k])),a=dist(sw[s],sw[sp]),b=dist(tw[t],tw[tp]);if(a>1e-6&&b>1e-6)ratios.push(b/a);}}
 ratios.sort((a,b)=>a-b);const mid=ratios.length>>1,ratio=opts.translationScale==='auto'?(ratios.length?(ratios[mid]+ratios[(ratios.length-1)>>1])/2:1):opts.translationScale;if(!Number.isFinite(ratio)||ratio<=0)throw Error('Invalid retarget translation scale');
 let motion=-1;if(opts.translation==='root'){if(opts.motionJoint!==undefined){motion=resolve(dst,ti,opts.motionJoint);if(!mapping.has(motion))throw Error('Motion joint is not mapped');}else{const hips=[...mapping.keys()].filter(t=>canonical(dst[t].name)==='hips'),roots=[...mapping.keys()].filter(t=>ancestor(dst,t,mapping)<0);if(hips.length===1)motion=hips[0];else if(roots.length===1)motion=roots[0];else throw Error('Ambiguous motion joint; specify motionJoint');}}
 const tracks=[],omitted=[],sourceTracks=getAnimationTracks(sourceClip),unmappedAncestors=new Set();for(const s of used)for(let p=src[s].parent;p>=0;p=src[p].parent)if(!used.has(p))unmappedAncestors.add(p);
 for(const track of sourceTracks){const s=track.joint,t=sourceToTarget.get(s),path=track.path,cubic=track.interpolation==='CUBICSPLINE',width=path==='rotation'?4:3;
  const omit=reason=>omitted.push({joint:src[s].name,path,reason});
  if(t===undefined){if(unmappedAncestors.has(s)&&!opts.allowPartial&&!restTrack(track,src[s]))throw Error('Animated unmapped ancestor: '+src[s].name+'; map it or opt into allowPartial');omit('unmapped');continue;}
  if(path==='scale'){omit('preserveTargetScale');continue;}
  if(path==='translation'&&(opts.translation==='none'||opts.translation==='root'&&t!==motion)){omit('preserveTargetOffset');continue;}
  const sb=src[s],tb=dst[t],sp=sw[sb.parent],tp=tw[tb.parent],basis=normalized(mul(inv(tp?.q??I),sp?.q??I)),values=track.values;
  if(path==='rotation'){const right=normalized(mul(inv(sw[s].q),tw[t].q));for(let k=0;k<values.length;k+=4)values.set(mul(mul(basis,values.subarray(k,k+4)),right),k);}
  else{const factor=ratio*(sp?.scale??1)/(tp?.scale??1);for(let k=0;k<values.length;k+=width){const tangent=cubic&&(k/width)%3!==1,delta=Array.from(values.subarray(k,k+width),(x,i)=>x-(tangent?0:sb.translation[i]));values.set(rotate(basis,delta).map((x,i)=>x*factor+(tangent?0:tb.translation[i])),k);}}
  tracks.push({...track,joint:t,values});
 }
 if(!tracks.length)throw Error('No compatible retarget animation tracks');const clip=createAnimationClip(targetSkeleton,{name:opts.name??sourceClip.name,duration:sourceClip.duration,tracks});
 const report=Object.freeze({mappedJoints:mapping.size,sourceJoints:src.length,targetJoints:dst.length,convertedTracks:tracks.length,translationScale:ratio,motionJoint:motion<0?null:dst[motion].name,unmappedSource:Object.freeze(src.filter((_,s)=>!used.has(s)).map(b=>b.name)),unmappedTarget:Object.freeze(dst.filter((_,t)=>!mapping.has(t)).map(b=>b.name)),omittedTracks:Object.freeze(omitted.map(Object.freeze)),clipBytes:clip.byteLength});return Object.freeze({clip,report});
}
