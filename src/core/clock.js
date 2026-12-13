// One monotonic active timeline, independently budgeted fixed simulation and presentation.
export const DEFAULT_PRESENTATION_FPS=60;
export const DEFAULT_FIXED_HZ=60;
export const validPresentationFPS=fps=>Number.isFinite(fps)&&fps>=0;
const CONTINUITY_MAX_STEPS=5;
const CONTINUITY_MAX_DEBT_SECONDS=1;
const BEST_EFFORT_MAX_FIXED_STEPS=2;
const BEST_EFFORT_MAX_DEBT_STEPS=2;
const MAX_TIME_SCALE=16;
const FIXED_STEP_EPSILON=1e-9;
const PRESENTATION_PHASE_EPSILON=1e-9;
const CONTINUITY_PACING_TOLERANCE_SECONDS=.002;
const CONTINUITY_PACING_TOLERANCE_RATIO=.15;
const LEGACY_RENDER_DELTA_LIMIT_SECONDS=.25;

export const validTimeScale=scale=>Number.isFinite(scale)&&scale>=0&&scale<=MAX_TIME_SCALE;
// Configuration is plain data. Only the simulation owner constructs a Clock.
export function clockConfiguration({fps=DEFAULT_PRESENTATION_FPS,targetFPS=fps,maxFPS=targetFPS,fixedHz=DEFAULT_FIXED_HZ,maxSteps=CONTINUITY_MAX_STEPS,maxDebt=CONTINUITY_MAX_DEBT_SECONDS,timeScale=1,runtimePolicy='continuity'}={}){
    if(!['continuity','best-effort'].includes(runtimePolicy))throw Error('Invalid runtime policy');
    if(!Number.isFinite(fixedHz)||fixedHz<=0||!Number.isInteger(maxSteps)||maxSteps<1||!Number.isFinite(maxDebt)||maxDebt<1/fixedHz)throw Error('Invalid clock configuration');
    if(!validPresentationFPS(maxFPS))throw Error('Invalid FPS');
    if(!validTimeScale(timeScale))throw Error('Invalid time scale');
    return {fps:maxFPS,fixedHz,maxSteps,maxDebt,timeScale,runtimePolicy};
}
export class Clock {
    constructor(options={}) {
        const {fps:maxFPS,fixedHz,maxSteps,maxDebt,timeScale,runtimePolicy}=clockConfiguration(options);
        this.step=1/fixedHz;this.runtimePolicy=runtimePolicy;this.bestEffort=runtimePolicy==='best-effort';
        this.maxSteps=maxSteps;this.maxDebt=maxDebt;
        this.stepLimit=this.bestEffort?Math.min(maxSteps,BEST_EFFORT_MAX_FIXED_STEPS):maxSteps;this.maxFrameDelta=this.bestEffort?Math.min(maxDebt,BEST_EFFORT_MAX_DEBT_STEPS*this.step):null;
        this.setFPS(maxFPS);this.setTimeScale(timeScale);this.reset();
    }
    reset(){
        this.last=null;this.acc=this.renderAcc=this.elapsed=this.realElapsed=0;
        this.time=this.unscaledTime=this.fixedTime=this.droppedTime=0;
        this.frame=this.fixedFrame=this.lastSteps=0;this.budgetLimitedTicks=0;
        this.rafTicks=this.pacingSkips=this.frameRafTicks=this.frameRafMaxGapMs=0;
        this.presentationSkips=0;this.presentedFixedTime=0;this.presentation={};this.simulation={};this.current=this.presentation;this.publish(this.presentation,0,0,false);
    }
    // Stop/background: preserve the game timeline, never simulate the inactive interval.
    rebase(){this.presentedFixedTime=this.fixedTime;this.last=null;this.renderAcc=0;this.lastSteps=0;this.frameRafTicks=this.frameRafMaxGapMs=0;}
    setFPS(fps){if(!validPresentationFPS(fps))throw Error('Invalid FPS');this.fps=fps;this.interval=fps?1/fps:0;this.renderAcc=0;}
    setTimeScale(scale){if(!validTimeScale(scale))throw Error('Invalid time scale');this.timeScale=scale;}
    publish(out,dt,real,fixed){
        out.time=fixed?this.fixedTime:this.time;out.deltaTime=dt;out.unscaledTime=this.unscaledTime;out.unscaledDeltaTime=real;
        out.fixedTime=this.fixedTime;out.fixedDeltaTime=this.step;out.physicsDebt=this.acc;out.droppedSimulationTime=this.droppedTime;
        out.rafCallbacks=this.frameRafTicks;out.rafMaxGapMs=this.frameRafMaxGapMs;
        out.alpha=Math.min(1,Math.max(0,this.acc/this.step));out.frame=this.frame;out.fixedFrame=this.fixedFrame;out.timeScale=this.timeScale;out.isFixed=fixed;
        return out;
    }
    report(){return {time:this.time,unscaledTime:this.unscaledTime,fixedTime:this.fixedTime,physicsDebt:this.acc,droppedSimulationTime:this.droppedTime,frame:this.frame,fixedFrame:this.fixedFrame,lastSteps:this.lastSteps,budgetLimitedTicks:this.budgetLimitedTicks,rafTicks:this.rafTicks,pacingSkips:this.pacingSkips,presentationSkips:this.presentationSkips,timeScale:this.timeScale,fps:this.fps,fixedHz:1/this.step,maxSteps:this.stepLimit,maxDebt:this.maxFrameDelta??this.maxDebt,runtimePolicy:this.runtimePolicy,maxFrameDelta:this.maxFrameDelta};}
    tick(now,fixed,render,{canStep,canPresent,manualFrame=false,simulationPresentation=false,onTick}={}){
        if(!Number.isFinite(now))throw Error('Invalid clock timestamp');
        let real=this.step;
        if(!manualFrame){
            this.rafTicks++;this.frameRafTicks++;
            if(this.last===null){this.last=now;if(!canPresent||canPresent())this.present(render,simulationPresentation);else this.presentationSkips++;return;}
            real=Math.max((now-this.last)/1000,0);this.last=Math.max(now,this.last);
            this.frameRafMaxGapMs=Math.max(this.frameRafMaxGapMs,real*1000);
        }else if(this.last!==null)throw Error('Rebase clock before manual frame');
        // Authoring/input consumers may use wall delta before presentation admission.
        if(!manualFrame)onTick?.(real);
        const requested=real*this.timeScale,debt=this.acc+requested;
        this.acc=Math.min(debt,this.maxFrameDelta??this.maxDebt);const discarded=Math.max(0,debt-this.acc);this.droppedTime+=discarded;
        const dt=this.bestEffort?requested-discarded:requested;this.time+=dt;this.unscaledTime+=real;this.elapsed+=dt;this.realElapsed+=real;this.renderAcc+=real;
        let n=0;
        while(this.timeScale>0&&this.acc+FIXED_STEP_EPSILON>=this.step&&n<this.stepLimit){
            if(n&&canStep&&!canStep(n)){this.budgetLimitedTicks++;break;}
            this.acc=Math.max(0,this.acc-this.step);this.fixedTime+=this.step;this.fixedFrame++;n++;
            this.current=this.publish(this.simulation,this.step,this.step/this.timeScale,true);
            fixed(this.step,this.current);
        }
        // Best effort retains only substep phase, never whole-step backlog.
        if(this.bestEffort&&this.timeScale>0&&this.acc+FIXED_STEP_EPSILON>=this.step){
            const excess=Math.min(this.acc,Math.floor((this.acc+FIXED_STEP_EPSILON)/this.step)*this.step);
            this.acc-=excess;this.droppedTime+=excess;this.time-=excess;this.elapsed-=excess;
        }
        this.lastSteps=n;
        // Keep signed phase error instead of losing early-refresh credit. A small
        // tolerance absorbs rAF jitter near the target without rendering extra
        // frames on faster displays. Never submit catch-up presentations.
        const tolerance=this.bestEffort?PRESENTATION_PHASE_EPSILON:Math.min(CONTINUITY_PACING_TOLERANCE_SECONDS,this.interval*CONTINUITY_PACING_TOLERANCE_RATIO);
        if(manualFrame||!this.interval||this.renderAcc+tolerance>=this.interval){
            this.renderAcc=!manualFrame&&this.interval?(this.renderAcc+tolerance)%this.interval-tolerance:0;
            if(manualFrame||!canPresent||canPresent())this.present(render,simulationPresentation);else{this.presentationSkips++;this.current=this.presentation;}
        }else{this.pacingSkips++;this.current=this.presentation;}
    }
    present(render,simulationPresentation=false){
        const dt=simulationPresentation?Math.max(0,this.fixedTime-this.presentedFixedTime):this.elapsed,real=this.realElapsed;
        this.presentedFixedTime=this.fixedTime;this.elapsed=this.realElapsed=0;this.frame++;
        this.current=this.publish(this.presentation,dt,real,false);
        if(simulationPresentation)this.current.time=this.fixedTime;
        // Third argument retained for low-level Clock consumers; engine update uses full game delta.
        render(dt,this.current.alpha,Math.min(dt,LEGACY_RENDER_DELTA_LIMIT_SECONDS),this.current);
        this.frameRafTicks=this.frameRafMaxGapMs=0;
    }
}
