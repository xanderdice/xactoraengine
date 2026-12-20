import {__xactoraModule} from '../build/xactora-engine.min.js';
const {sceneSettings}=__xactoraModule('src/core/scene-settings.js');
// Stable authored IDs within this recipe; runtime sessions own their own lifetime.
export function proceduralSource(){
    const root='scene-root',node=(resource_id,name,parent,components={},position=[0,0,0],scale=[1,1,1])=>({resource_id,name,parent,children:[],enabled:true,position,rotation:[0,0,0],scale,components});
    const entities={
        [root]:node(root,'Example',null),
        cube:node('cube','Cube',root,{render:{enabled:true,mesh:'box',material:'matte',color:[.1,.7,.9,1]}},[0,0,3]),
        camera:node('camera','Camera',root,{camera:{enabled:true,fov:60,near:.1,far:100}},[0,0,-3]),
        sun:node('sun','Sun',root,{light:{enabled:true,type:'directional',direction:[0,-1,1],intensity:3,color:[1,1,1]}})
    };
    entities[root].children=['cube','camera','sun'];
    const document={version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root,entities,settings:sceneSettings()};
    return {manifest:{version:2,scenes:['example.json'],startScene:'example.json',assets:{},modelLinks:{},settings:{fps:60}},readScene:async()=>structuredClone(document),readAsset:async()=>{throw Error('This example uses built-in geometry only');}};
}
