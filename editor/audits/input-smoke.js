import { Input } from '../../src/core/input.js';
export function auditInput() {
    const canvas = document.createElement('canvas'), test = new Input(canvas);
    const check = (value,message) => {if(!value)throw Error(message);};
    const key = type => canvas.dispatchEvent(new KeyboardEvent(type,{code:'KeyW'}));
    const pointer = (type,id,x) => canvas.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,buttons:1}));
    let report;
    try {
        key('keydown'); key('keydown');check(test.isDown('KeyW')&&test.keys.size===1,'keydown');
        key('keyup');check(!test.isDown('KeyW'),'keyup');
        pointer('pointerdown',1,10);pointer('pointerdown',2,20);pointer('pointermove',1,30);
        check(test.getPointer(1)?.x===30&&test.getPointer(2)?.x===20,'multitouch');
        pointer('pointercancel',1,30);check(test.pointers.size===1,'cancel');
        pointer('pointerup',2,20);check(test.pointers.size===0,'release');
        key('keydown');canvas.dispatchEvent(new FocusEvent('blur'));check(test.keys.size===0,'blur');
        test.dispose();key('keydown');check(test.keys.size===0,'dispose');
        report={passed:true,mode:'synthetic browser events; actual hardware input requires manual test',keys:0,pointers:0,disposed:true};
    } catch(error) {report={passed:false,error:String(error)};}
    finally {test.dispose();}
    return report;
}

if(document.getElementById('area')){
const area = document.getElementById('area'), live = document.getElementById('live');
const result = document.getElementById('result'), input = new Input(area);
function show() {
    live.textContent = JSON.stringify({keys:[...input.keys],pointers:[...input.pointers.values()]},null,2);
}
for (const type of ['keydown','keyup','pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','blur']) {
    area.addEventListener(type,show);
}
window.addEventListener('blur',show);
document.addEventListener('visibilitychange',show);
show();
document.getElementById('pad').onclick = () => {
    const pad = input.getGamepad();
    result.textContent = JSON.stringify(pad ? {id:pad.id,axes:[...pad.axes],buttons:pad.buttons.map(b=>b.value)} : {gamepad:null},null,2);
};
document.getElementById('audit').onclick=()=>{const report=auditInput();result.textContent=JSON.stringify(report,null,2);console.info('Input browser audit JSON',JSON.stringify(report));};
}
