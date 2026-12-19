import {effectLOD} from './wind.js';

const vector=(v,n,min=-1e4,max=1e4)=>{
 if(!v||v.length!==n||!Array.from(v).every(x=>Number.isFinite(x)&&x>=min&&x<=max))throw Error('Invalid particle vector');return Array.from(v);
};
export function particleSettings(o={}){
 const {count=1024,lifetime=2,size=.05,seed=1,velocity=[0,1,0],spread=[1,1,1],acceleration=[0,-1,0],windResponse=0,windLOD='auto',particleLOD='auto',color=[1,.6,.2,.7]}=o;
 if(!Number.isSafeInteger(count)||count<0||count>1000000||!Number.isFinite(lifetime)||lifetime<.001||lifetime>3600||!Number.isFinite(size)||size<=0||size>1000||!Number.isSafeInteger(seed)||seed<0||seed>16777215||!Number.isFinite(windResponse)||windResponse<0||windResponse>10)throw Error('Invalid particle settings');
 const rgba=vector(color,4,0,64);if(rgba[3]>1)throw Error('Invalid particle alpha');
 return {count,lifetime,size,seed,windResponse,windLOD:effectLOD(windLOD),particleLOD:effectLOD(particleLOD),velocity:vector(velocity,3),spread:vector(spread,3,0),acceleration:vector(acceleration,3),color:rgba};
}

// Inherited authored presets. Each uses the same bounded analytical emitter.
const presets={
 fire:{style:'flame',count:36,lifetime:1.1,size:.36,velocity:[0,1.4,0],spread:[.45,.65,.45],acceleration:[0,.5,0],color:[4,1.25,.18,.8],windResponse:.25},
 torch:{style:'flame',count:22,lifetime:.7,size:.18,velocity:[0,1.3,0],spread:[.25,.4,.25],acceleration:[0,.4,0],color:[5,1.6,.25,.85],windResponse:.15},
 campfire:{style:'flame',count:48,lifetime:1.5,size:.5,velocity:[0,1.1,0],spread:[.55,.6,.55],acceleration:[0,.3,0],color:[4,1,.1,.7],windResponse:.4},
 fireball:{style:'flame',count:40,lifetime:.65,size:.6,velocity:[0,0,0],spread:[1.1,1.1,1.1],acceleration:[0,0,0],color:[5,1.3,.15,.8],windResponse:0},
 smoke:{style:'smoke',count:24,lifetime:3,size:.75,velocity:[0,.65,0],spread:[.3,.25,.3],acceleration:[0,.05,0],color:[.55,.55,.55,.45],windResponse:.35},
 blackSmoke:{style:'smoke',count:28,lifetime:4,size:.9,velocity:[0,.65,0],spread:[.35,.3,.35],acceleration:[0,.04,0],color:[.11,.105,.10,.62],windResponse:.35},
 steam:{style:'smoke',count:24,lifetime:1.8,size:.45,velocity:[0,1.2,0],spread:[.25,.4,.25],acceleration:[0,0,0],color:[.85,.88,.9,.28],windResponse:.25},
 dust:{style:'smoke',count:24,lifetime:2.5,size:.65,velocity:[0,.14,0],spread:[.7,.25,.7],acceleration:[0,-.06,0],color:[.55,.37,.2,.38],windResponse:.35},
 mist:{style:'smoke',count:18,lifetime:4,size:1.2,velocity:[0,.08,0],spread:[.6,.08,.6],acceleration:[0,0,0],color:[.75,.83,.9,.18],windResponse:.15},
 embers:{style:'glow',count:70,lifetime:2.2,size:.026,velocity:[0,1.6,0],spread:[.8,.6,.8],acceleration:[0,-.15,0],color:[5,1.1,.15,.9],windResponse:.3},
 sparks:{style:'streak',count:48,lifetime:.65,size:.09,velocity:[0,2.5,0],spread:[3,1.4,3],acceleration:[0,-7,0],color:[6,3,.6,.9],windResponse:0},
 fireflies:{style:'glow',count:40,lifetime:4,size:.045,velocity:[0,.1,0],spread:[.55,.4,.55],acceleration:[0,0,0],color:[1.4,3,.35,.7],windResponse:.1},
 magicAura:{style:'glow',count:64,lifetime:1.7,size:.09,velocity:[0,.8,0],spread:[.85,.45,.85],acceleration:[0,0,0],color:[.6,1.6,4,.8],windResponse:0},
 energyOrb:{style:'glow',count:30,lifetime:.7,size:.3,velocity:[0,0,0],spread:[.8,.8,.8],acceleration:[0,0,0],color:[.3,2,5,.65],windResponse:0},
 fountain:{style:'streak',count:90,lifetime:1.6,size:.065,velocity:[0,3.4,0],spread:[.9,.6,.9],acceleration:[0,-5,0],color:[.35,.7,1,.55],windResponse:.1}
};
export const vfxPresetNames=Object.freeze(Object.keys(presets));
export const vfxDefaultPreset='fire';
export const vfxStyles=Object.freeze({flame:4,smoke:5,glow:6,streak:7});
export function vfxSettings(options={}){
 const preset=options.preset??vfxDefaultPreset;
 if(!Object.hasOwn(presets,preset))throw Error('Invalid VFX preset');
 const defaults=presets[preset];
 return {...particleSettings({...defaults,...options}),preset,style:defaults.style};
}
