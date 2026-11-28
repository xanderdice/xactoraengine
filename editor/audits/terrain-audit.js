import {World} from '../../src/core/world.js';
import {Physics} from '../../src/physics/physics.js';
// Continuous low hills; adjacent tiles sample the exact same boundary coordinates.
const elevation=(x,z)=>2*Math.sin(x/24)+.7*Math.sin(z/17);
export function auditTerrain(){
 const world=new World(),physics=new Physics(world),player=world.createEntity('Terrain actor');
 player.transform.setPosition(8,elevation(8,8)+.15,8);const c=player.addComponent('character',{speed:8});
 const size=32,n=33,side=1024;let requests=0,peakBytes=0,peakChunks=0,peakTriangles=0,blockedTicks=0,airborne=0;const times=[];
 physics.streaming.configure({chunkSize:size,loadRadius:1,retainRadius:2,maxChunks:25,loadsPerTick:2,maxResidentHeightBytes:128*1024,source(x,z){requests++;if(x<0||z<0||x>=side||z>=side)return null;return {type:'heightfield',width:n,depth:n,heights:Float32Array.from({length:n*n},(_,i)=>elevation(x*size+i%n,z*size+Math.floor(i/n)))}}});
 physics.setCharacterMove(player,1,0);
 for(let i=0;i<1200;i++){physics.step(1/60);const s=physics.stats.streaming;peakBytes=Math.max(peakBytes,s.heightfieldBytes);peakChunks=Math.max(peakChunks,s.residentChunks);peakTriangles=Math.max(peakTriangles,s.heightfieldTriangles);blockedTicks+=s.blockedActors;if(i>=60){times.push(physics.stats.stepMs);if(!c.grounded)airborne++;}}
 const position=Array.from(player.transform.position),report=physics.streaming.report(),hit=physics.raycast([position[0],20,position[2]],[0,-1,0],{maxDistance:40});
 if(position[0]<150||!c.grounded||!hit||Math.abs(position[1]-hit.point[1])>.1||report.failedChunks||peakBytes>128*1024||world.entities.size!==2)throw Error(`Terrain audit failed: ${JSON.stringify({position,grounded:c.grounded,report,hit:hit?.point})}`);
 times.sort((a,b)=>a-b);return {simulation:true,virtualChunks:side*side,samplesPerTile:n*n,requests,peakChunks,peakHeightfieldBytes:peakBytes,peakImplicitTriangles:peakTriangles,blockedTicks,airborneTicksAfterWarmup:airborne,position,groundHeight:hit.point[1],grounded:c.grounded,cpuStepP50Ms:times[Math.floor(times.length*.5)],cpuStepP95Ms:times[Math.ceil(times.length*.95)-1],samples:times.length,...report};
}
