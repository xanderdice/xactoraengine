import {engineAPI} from './engine-api.js';
const {viewAngles,flyAxes,flyDelta}=engineAPI;
export {viewAngles,flyAxes,flyDelta};
export function panelWidth(side,requested,total,other){const min=side==='left'?150:180,max=Math.max(min,Math.min(600,total-other-270));return Math.max(min,Math.min(max,Math.round(requested)));}

// A floating panel has one position, constrained to its containing surface.
// Re-clamp on size changes (including collapsing, restoring or resizing).
export function bindFloatingDrag(panel,handle,container=null){
    const win=panel.ownerDocument.defaultView;
    let drag=null;
    const bounds=()=>container?container.getBoundingClientRect():{left:0,top:0,width:win.innerWidth,height:win.innerHeight};
    function place(x,y){
        const b=bounds();
        panel.style.left=Math.max(0,Math.min(x,b.width-panel.offsetWidth))+'px';
        panel.style.top=Math.max(0,Math.min(y,b.height-panel.offsetHeight))+'px';
        panel.style.right='auto';panel.style.bottom='auto';
    }
    function clamp(){
        if(!panel.style.left||!panel.getClientRects().length)return;
        const b=bounds(),r=panel.getBoundingClientRect();place(r.left-b.left,r.top-b.top);
    }
    handle.addEventListener('pointerdown',ev=>{
        if(ev.button!==0||drag||ev.target.closest('button,input,select,textarea,a'))return;
        const r=panel.getBoundingClientRect();
        drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY,dx:ev.clientX-r.left,dy:ev.clientY-r.top,moved:false};
        handle.setPointerCapture(ev.pointerId);
    });
    handle.addEventListener('pointermove',ev=>{
        if(drag?.id!==ev.pointerId)return;
        if(!drag.moved&&Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<4)return;
        drag.moved=true;const b=bounds();place(ev.clientX-b.left-drag.dx,ev.clientY-b.top-drag.dy);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(type,ev=>{if(drag?.id===ev.pointerId)drag=null;});
    let observer;
    if(typeof win.ResizeObserver==='function'){
        observer=new win.ResizeObserver(clamp);observer.observe(panel);if(container)observer.observe(container);
    }
    win.addEventListener('resize',clamp);
    return ()=>{observer?.disconnect();win.removeEventListener('resize',clamp);};
}

