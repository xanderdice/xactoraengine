// One monotonic active timeline, independently budgeted fixed simulation and presentation.
export class Clock {
    constructor({ fps=60, fixedHz=60, maxSteps=5, maxDebt=1, timeScale=1 }={}) {
        if(!Number.isFinite(fixedHz)||fixedHz<=0||!Number.isInteger(maxSteps)||maxSteps<1||!Number.isFinite(maxDebt)||maxDebt<1/fixedHz)throw Error('Invalid clock configuration');
        this.step=1/fixedHz;this.maxSteps=maxSteps;this.maxDebt=maxDebt;
        this.setFPS(fps);this.setTimeScale(timeScale);this.reset();
    }
    reset(){
        this.last=null;this.acc=this.renderAcc=this.elapsed=this.realElapsed=0;
        this.time=this.unscaledTime=this.fixedTime=this.droppedTime=0;
        this.frame=this.fixedFrame=this.lastSteps=0;this.budgetLimitedTicks=0;
        this.rafTicks=this.pacingSkips=this.frameRafTicks=this.frameRafMaxGapMs=0;
        this.presentation={};this.simulation={};this.current=this.presentation;this.publish(this.presentation,0,0,false);
    }
    // Stop/background: preserve the game timeline, never simulate the inactive interval.
    rebase(){this.last=null;this.renderAcc=0;this.lastSteps=0;this.frameRafTicks=this.frameRafMaxGapMs=0;}
    setFPS(fps){if(!Number.isFinite(fps)||fps<0)throw Error('Invalid FPS');this.fps=fps;this.interval=fps?1/fps:0;this.renderAcc=0;}
    setTimeScale(scale){if(!Number.isFinite(scale)||scale<0||scale>16)throw Error('Invalid time scale');this.timeScale=scale;}
    publish(out,dt,real,fixed){
        out.time=fixed?this.fixedTime:this.time;out.deltaTime=dt;out.unscaledTime=this.unscaledTime;out.unscaledDeltaTime=real;
        out.fixedTime=this.fixedTime;out.fixedDeltaTime=this.step;out.physicsDebt=this.acc;out.droppedSimulationTime=this.droppedTime;
        out.rafCallbacks=this.frameRafTicks;out.rafMaxGapMs=this.frameRafMaxGapMs;
        out.alpha=Math.min(1,Math.max(0,this.acc/this.step));out.frame=this.frame;out.fixedFrame=this.fixedFrame;out.timeScale=this.timeScale;out.isFixed=fixed;
        return out;
    }
    report(){return {time:this.time,unscaledTime:this.unscaledTime,fixedTime:this.fixedTime,physicsDebt:this.acc,droppedSimulationTime:this.droppedTime,frame:this.frame,fixedFrame:this.fixedFrame,lastSteps:this.lastSteps,budgetLimitedTicks:this.budgetLimitedTicks,rafTicks:this.rafTicks,pacingSkips:this.pacingSkips,timeScale:this.timeScale,fps:this.fps,fixedHz:1/this.step,maxSteps:this.maxSteps,maxDebt:this.maxDebt};}
    tick(now,fixed,render,{canStep,manualFrame=false}={}){
        if(!Number.isFinite(now))throw Error('Invalid clock timestamp');
        let real=this.step;
        if(!manualFrame){
            this.rafTicks++;this.frameRafTicks++;
            if(this.last===null){this.last=now;this.present(render);return;}
            real=Math.max((now-this.last)/1000,0);this.last=Math.max(now,this.last);
            this.frameRafMaxGapMs=Math.max(this.frameRafMaxGapMs,real*1000);
        }else if(this.last!==null)throw Error('Rebase clock before manual frame');
        const dt=real*this.timeScale;this.time+=dt;this.unscaledTime+=real;this.elapsed+=dt;this.realElapsed+=real;this.renderAcc+=real;
        const debt=this.acc+dt;this.acc=Math.min(debt,this.maxDebt);this.droppedTime+=Math.max(0,debt-this.acc);
        let n=0;
        while(this.timeScale>0&&this.acc+1e-9>=this.step&&n<this.maxSteps){
            if(n&&canStep&&!canStep(n)){this.budgetLimitedTicks++;break;}
            this.acc=Math.max(0,this.acc-this.step);this.fixedTime+=this.step;this.fixedFrame++;n++;
            this.current=this.publish(this.simulation,this.step,this.step/this.timeScale,true);
            fixed(this.step,this.current);
        }
        this.lastSteps=n;
        // Keep signed phase error instead of losing early-refresh credit. A small
        // tolerance absorbs rAF jitter near the target without rendering extra
        // frames on faster displays. Never submit catch-up presentations.
        const tolerance=Math.min(.002,this.interval*.15);
        if(manualFrame||!this.interval||this.renderAcc+tolerance>=this.interval){
            this.renderAcc=!manualFrame&&this.interval?(this.renderAcc+tolerance)%this.interval-tolerance:0;
            this.present(render);
        }else{this.pacingSkips++;this.current=this.presentation;}
    }
    present(render){
        const dt=this.elapsed,real=this.realElapsed;this.elapsed=this.realElapsed=0;this.frame++;
        this.current=this.publish(this.presentation,dt,real,false);
        // Third argument retained for low-level Clock consumers; engine update uses full game delta.
        render(dt,this.current.alpha,Math.min(dt,.25),this.current);
        this.frameRafTicks=this.frameRafMaxGapMs=0;
    }
}
