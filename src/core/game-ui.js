import { assetIdValid } from '../assets/asset-input.js';
export const hudTypes=Object.freeze(['text','image','button','progress']);
export const hudAnchors=Object.freeze(['top-left','top','top-right','left','center','right','bottom-left','bottom','bottom-right']);
export const hudActions=Object.freeze(['play','pause','restart','event']);
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
export function gameHUD(value=[]){
    if(!Array.isArray(value)||value.length>32)throw Error('HUD widget limit (32)');
    const ids=new Set();
    return value.map(item=>{
        if(!item||Object.getPrototypeOf(item)!==Object.prototype||!hudTypes.includes(item.type)||typeof item.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(item.id)||ids.has(item.id)||typeof item.text!=='string'||item.text.length>256||!hudAnchors.includes(item.anchor)||![item.x,item.y,item.width].every(unit)||item.width<.05)throw Error('Invalid HUD widget');
        const {id,type,text,anchor,x,y,width}=item;ids.add(id);
        const widget={id,type,text,anchor,x,y,width};
        if(type==='image'){if(!assetIdValid(item.asset))throw Error('Invalid HUD image');widget.asset=item.asset;}
        if(type==='button'){if(!hudActions.includes(item.action)||!text.trim())throw Error('Invalid HUD button');widget.action=item.action;}
        if(type==='progress'){if(!unit(item.value))throw Error('Invalid HUD progress');widget.value=item.value;}
        return widget;
    });
}
// Native DOM HUD. No update loop, HTML injection, extra canvas or GPU allocation.
// Image ownership belongs to the resolver, released when the HUD is disposed.
export function mountGameHUD(container,widgets,{onAction=()=>{},resolveImage,onError=console.error,interactive=true}={}){
    const entries=gameHUD(widgets),doc=container.ownerDocument,layer=doc.createElement('div'),nodes=new Map(),releases=[],abort=new AbortController();
    layer.className='xe-game-hud';container.append(layer);
    const dispose=()=>{abort.abort();layer.remove();for(const release of releases.splice(0))release();nodes.clear();};
    for(const item of entries){
        const element=doc.createElement(item.type==='image'?'img':item.type==='button'?'button':item.type==='progress'?'progress':'span');
        element.className='xe-hud-widget';element.dataset.widget=item.id;
        const ax=item.anchor.includes('left')?0:item.anchor.includes('right')?100:50,ay=item.anchor.includes('top')?0:item.anchor.includes('bottom')?100:50;
        Object.assign(element.style,{left:`${item.x*100}%`,top:`${item.y*100}%`,width:`${item.width*100}%`,transform:`translate(-${ax}%,-${ay}%)`});
        if(item.type==='image'){
            element.alt=item.text;element.draggable=false;
            Promise.resolve().then(()=>{abort.signal.throwIfAborted();if(!resolveImage)throw Error('HUD image resolver unavailable');return resolveImage(item.asset,abort.signal);}).then(source=>{
                if(abort.signal.aborted){source.release?.();return;}if(source.release)releases.push(source.release);element.src=source.url;
            }).catch(error=>{if(!abort.signal.aborted)onError(error);});
        }else if(item.type==='progress'){element.max=1;element.value=item.value;element.setAttribute('aria-label',item.text||item.id);}
        else{element.textContent=item.text;if(item.type==='button'){element.type='button';element.disabled=!interactive;element.onclick=()=>onAction(item);}}
        nodes.set(item.id,element);layer.append(element);
    }
    return {dispose,setText(id,value){const node=nodes.get(id);if(node?.tagName!=='SPAN'&&node?.tagName!=='BUTTON')throw Error('Invalid HUD text target');node.textContent=String(value);},setProgress(id,value){const node=nodes.get(id);if(node?.tagName!=='PROGRESS'||!unit(value))throw Error('Invalid HUD progress target');node.value=value;}};
}
