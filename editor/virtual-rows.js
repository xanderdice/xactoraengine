// One bounded DOM window for tree rows, list rows and complete grid rows.
// Data stays in the caller; scrolling only remounts the visible cluster.
export class VirtualRows {
    constructor(panel){
        this.panel=panel;this.body=document.createElement('div');this.body.className='virtual-body';
        this.window=document.createElement('div');this.window.className='virtual-window';this.body.append(this.window);
        this.frame=0;this.key='';
        this.onScroll=()=>this.schedule();panel.addEventListener('scroll',this.onScroll,{passive:true});
        this.observer=new ResizeObserver(()=>this.schedule());this.observer.observe(panel);
        // A font preference may change row heights without changing panel width.
        this.observer.observe(document.documentElement);
    }
    dispose(){
        this.panel.removeEventListener('scroll',this.onScroll);this.observer.disconnect();
        if(this.frame)cancelAnimationFrame(this.frame);
        this.frame=0;this.options=this.items=null;this.body.remove();
    }
    schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.update();});}
    set(items,{rowRem,cellRem=0,gap=0,header=null,render,resetRows=null,reveal=-1}){
        this.items=items;this.options={rowRem,cellRem,gap,header,render,resetRows};this.key='';
        if(this.body.parentNode!==this.panel)this.panel.append(this.body);
        this.update(reveal);
    }
    update(reveal=-1){
        if(!this.options||!this.body.isConnected)return;
        const {panel,body,window,items}=this,{rowRem,cellRem,gap,header,render,resetRows}=this.options;
        const rem=parseFloat(getComputedStyle(document.documentElement).fontSize),css=getComputedStyle(panel);
        const width=Math.max(1,panel.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight));
        const columns=cellRem?Math.max(1,Math.floor((width+gap)/(cellRem*rem+gap))):1;
        const height=rowRem*rem,stride=height+gap,rows=Math.ceil(items.length/columns);
        const headerHeight=header?.offsetHeight??0;
        body.style.height=Math.max(0,rows*stride-gap)+'px';
        if(reveal>=0){const top=Math.floor(reveal/columns)*stride,bottom=top+height,view=Math.max(1,panel.clientHeight-headerHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom));if(top<panel.scrollTop)panel.scrollTop=top;else if(bottom>panel.scrollTop+view)panel.scrollTop=bottom-view;}
        const visible=Math.max(1,Math.ceil(panel.clientHeight/stride));
        // The previous scroll position can outlive a filtered/shrunk window until layout.
        const maxScroll=Math.max(0,rows*stride-gap+headerHeight+parseFloat(css.paddingTop)+parseFloat(css.paddingBottom)-panel.clientHeight);
        const scroll=Math.min(panel.scrollTop,maxScroll);
        const page=Math.floor(scroll/(stride*visible));
        const first=Math.max(0,Math.min(rows, (page-1)*visible)),last=Math.min(rows,first+3*visible+2);
        const key=[columns,height,first,last].join(':');if(key===this.key)return;this.key=key;
        resetRows?.();window.replaceChildren();window.style.top=first*stride+'px';window.style.gridTemplateColumns=cellRem?`repeat(${columns},minmax(0,min(100%,${cellRem}rem)))`:'minmax(0,1fr)';window.style.gridAutoRows=height+'px';window.style.gap=gap+'px';
        const fragment=document.createDocumentFragment();for(let i=first*columns;i<Math.min(items.length,last*columns);i++)fragment.append(render(items[i],i));window.append(fragment);
    }
}
