// Shipped, trusted example. No game logic is added to the engine.
export function installReferenceGame(game,hud){
    const engine=game.engine;let root=null,score=0,won=false;
    const update=()=>{hud?.setText('score',won?'¡Ganaste! Reiniciá para volver a jugar':`Cristales: ${score}/3`);hud?.setProgress('progress',score/3);};
    const tick=()=>{
        if(root!==engine.scenes.current){root=engine.scenes.current;score=0;won=false;update();}
        if(won)return;
        for(const event of engine.physics.triggerEvents){
            if(event.type!=='enter'||!event.actant.tags.has('player')||event.trigger.destroyed)continue;
            if(event.trigger.tags.has('crystal')){event.trigger.destroy();score++;update();}
            if(event.trigger.tags.has('goal')&&score===3){won=true;update();}
        }
    };
    engine.fixedSystems.add(tick);tick();
    return {get score(){return score;},get won(){return won;},dispose(){engine.fixedSystems.delete(tick);}};
}
