import { World } from '../../src/core/world.js';
import { Physics } from '../../src/physics/physics.js';
import { bounds } from '../../src/physics/spatial.js';
export function auditStreaming(){
    const world=new World(),physics=new Physics(world),player=world.createEntity('Streaming actor');player.transform.setPosition(8,.02,8);const c=player.addComponent('character',{speed:16});
    const size=32,side=1024,virtualChunks=side*side;let requests=0,peak=0,blocked=0,peakColliders=0;const samples=[];
    physics.streaming.configure({chunkSize:size,loadRadius:1,retainRadius:2,maxChunks:25,loadsPerTick:2,source(x,z){requests++;if(x<0||z<0||x>=side||z>=side)return null;return new Float32Array([(x+.5)*size,-.5,(z+.5)*size,size/2,.5,size/2]);}});
    physics.setCharacterMove(player,1,0);
    for(let i=0;i<720;i++){physics.step(1/60);const s=physics.stats.streaming;peak=Math.max(peak,s.residentChunks);peakColliders=Math.max(peakColliders,s.residentColliders);blocked+=s.blockedActors;if(i>=15)samples.push(physics.stats.stepMs);}
    const report=physics.streaming.report(),position=Array.from(player.transform.position),oldTileResident=physics.streaming.ready(bounds([8,0,8],[.1,.1,.1]));
    if(position[0]<190||!c.grounded||oldTileResident||peak>25||report.failedChunks||world.entities.size!==2)throw Error('Physics streaming audit failed');
    samples.sort((a,b)=>a-b);return {simulation:true,virtualChunks,chunkSize:size,worldSideMeters:side*size,requests,peakResidentChunks:peak,peakResidentColliders:peakColliders,peakResidentPercent:peak/virtualChunks*100,oldTileResident,position,grounded:c.grounded,blockedTicks:blocked,cpuStepP50Ms:samples[Math.floor(samples.length*.5)],cpuStepP95Ms:samples[Math.ceil(samples.length*.95)-1],samples:samples.length,...report};
}
