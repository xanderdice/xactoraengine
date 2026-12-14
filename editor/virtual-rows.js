// One bounded DOM window for tree rows, list rows and complete grid rows.
// Data stays in the caller; scrolling only remounts the visible cluster.
// A bounded physical track avoids browser layout-coordinate saturation.
export const MAX_SCROLL_HEIGHT=8_000_000;
export function virtualGeometry(rows,stride,gap,view,scroll,reveal=-1){
    const logical=Math.max(0,rows*stride-gap),physical=Math.min(logical,MAX_SCROLL_HEIGHT);
    const logicalMax=Math.max(0,logical-view),physicalMax=Math.max(0,physical-view);
    const ratio=physicalMax?logicalMax/physicalMax:1;
    let offset=Math.min(logicalMax,Math.max(0,scroll)*ratio);
    if(reveal>=0&&reveal<rows){const top=reveal*stride,bottom=top+stride-gap;if(top<offset)offset=top;else if(bottom>offset+view)offset=bottom-view;}
    offset=Math.min(logicalMax,Math.max(0,offset));
    const position=ratio?offset/ratio:0,visible=Math.max(1,Math.ceil(view/stride)),page=Math.floor(offset/(stride*visible));
    const first=Math.max(0,Math.min(rows,(page-1)*visible)),last=Math.min(rows,first+3*visible+2);
    return {physical,position,first,last,top:position+first*stride-offset};
}
export class VirtualRows {
    constructor(panel){
        this.panel=panel;this.document=panel.ownerDocument;this.view=this.document.defaultView;this.body=this.document.createElement('div');this.body.className='virtual-body';
        this.window=this.document.createElement('div');this.window.className='virtual-window';this.body.append(this.window);
        this.frame=0;this.key='';
        this.onScroll=()=>this.schedule();panel.addEventListener('scroll',this.onScroll,{passive:true});
        this.observer=new this.view.ResizeObserver(()=>this.schedule());this.observer.observe(panel);
        // A font preference may change row heights without changing panel width.
        this.observer.observe(this.document.documentElement);
    }
    dispose(){
        this.panel.removeEventListener('scroll',this.onScroll);this.observer.disconnect();
        if(this.frame)this.view.cancelAnimationFrame(this.frame);
        this.frame=0;this.options=this.items=null;this.body.remove();
    }
    schedule(){if(!this.frame)this.frame=this.view.requestAnimationFrame(()=>{this.frame=0;this.update();});}
    set(items,{rowRem,cellRem=0,gap=0,header=null,render,resetRows=null,reveal=-1}){
        this.items=items;this.options={rowRem,cellRem,gap,header,render,resetRows};this.key='';
        if(this.body.parentNode!==this.panel)this.panel.append(this.body);
        this.update(reveal);
    }
    update(reveal=-1){
        if(!this.options||!this.body.isConnected)return;
        const {panel,body,window,items}=this,{rowRem,cellRem,gap,header,render,resetRows}=this.options;
        const rem=parseFloat(this.view.getComputedStyle(this.document.documentElement).fontSize),css=this.view.getComputedStyle(panel);
        const width=Math.max(1,panel.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight));
        const columns=cellRem?Math.max(1,Math.floor((width+gap)/(cellRem*rem+gap))):1;
        const height=rowRem*rem,stride=height+gap,rows=Math.ceil(items.length/columns);
        const headerHeight=header?.offsetHeight??0;
        const padding=parseFloat(css.paddingTop)+parseFloat(css.paddingBottom);
        const view=Math.max(1,panel.clientHeight-padding-headerHeight);
        const layout=virtualGeometry(rows,stride,gap,view,Math.max(0,panel.scrollTop-headerHeight),reveal<0?-1:Math.floor(reveal/columns));
        body.style.height=layout.physical+'px';
        if(reveal>=0)panel.scrollTop=layout.position+headerHeight;
        // For a compressed track, move the window even within the same cluster.
        const {first,last}=layout;window.style.top=layout.top+'px';
        const key=[columns,height,first,last].join(':');if(key===this.key)return;this.key=key;
        resetRows?.();window.replaceChildren();window.style.gridTemplateColumns=cellRem?`repeat(${columns},minmax(0,min(100%,${cellRem}rem)))`:'minmax(0,1fr)';window.style.gridAutoRows=height+'px';window.style.gap=gap+'px';
        const fragment=this.document.createDocumentFragment();for(let i=first*columns;i<Math.min(items.length,last*columns);i++)fragment.append(render(items[i],i));window.append(fragment);
    }
}
