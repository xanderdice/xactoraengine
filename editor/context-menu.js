import { t } from './i18n.js';

// Fixed sibling panels avoid clipping by the virtualized hierarchy and its scroll area.
export class ContextMenu {
    constructor(host){
        this.host=host;this.panels=[];this.opener=null;
        document.addEventListener('pointerdown',ev=>{if(!host.contains(ev.target)&&!(this.opener?.hasAttribute('aria-haspopup')&&this.opener.contains(ev.target)))this.close();});
        host.addEventListener('keydown',ev=>this.key(ev));
        window.addEventListener('resize',()=>this.close());
        window.addEventListener('blur',()=>this.close());
    }
    close(restoreFocus=false){
        if(this.host.hidden)return;
        this.host.hidden=true;this.trim(0);
        if(restoreFocus&&this.opener?.isConnected)this.opener.focus({preventScroll:true});
        if(this.opener?.hasAttribute('aria-haspopup'))this.opener.setAttribute('aria-expanded','false');
        this.opener=null;
    }
    trim(length){while(this.panels.length>length){const panel=this.panels.pop();panel.anchor?.setAttribute('aria-expanded','false');panel.element.remove();}}
    open(items,x,y,opener,label=t('Menú de actantes')){this.close();this.label=label;this.opener=opener;if(opener?.hasAttribute('aria-haspopup'))opener.setAttribute('aria-expanded','true');this.host.hidden=false;this.panel(items,0,x,y);this.focus(0,0);}
    panel(items,level,x,y,anchor=null){
        if(this.panels[level]?.anchor===anchor&&anchor)return;
        this.trim(level);
        const element=document.createElement('div');element.className='hierarchy-menu-panel';element.setAttribute('role','menu');element.setAttribute('aria-label',anchor?.textContent??this.label);
        const panel={element,anchor};this.panels.push(panel);this.host.append(element);
        for(const item of items){
            if(!item){const line=document.createElement('hr');line.setAttribute('role','separator');element.append(line);continue;}
            const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.tabIndex=-1;b.disabled=!!item.disabled;
            if(item.id)b.id=item.id;if(item.icon)b.dataset.icon=item.icon;if(item.danger)b.classList.add('danger');
            const label=document.createElement('span');label.textContent=t(item.label);b.append(label);
            if(item.children){b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false');const arrow=document.createElement('span');arrow.className='submenu-arrow';arrow.setAttribute('aria-hidden','true');b.append(arrow);}
            else if(item.shortcut){const k=document.createElement('kbd');k.textContent=item.shortcut;b.append(k);}
            const expand=()=>{if(b.disabled)return;const r=b.getBoundingClientRect();this.panel(item.children,level+1,r.right-1,r.top,b);};
            b.addEventListener('pointerenter',()=>{if(item.children&&!b.disabled)expand();else this.trim(level+1);});
            b.onclick=()=>{if(item.children){expand();this.focus(level+1,0);}else{this.close(true);item.run();}};
            element.append(b);
        }
        const width=element.offsetWidth,height=element.offsetHeight;
        if(anchor){anchor.setAttribute('aria-expanded','true');if(x+width>window.innerWidth-4)x=anchor.getBoundingClientRect().left-width+1;}
        element.style.left=Math.max(4,Math.min(x,window.innerWidth-width-4))+'px';
        element.style.top=Math.max(4,Math.min(y,window.innerHeight-height-4))+'px';
    }
    focus(level,index){const buttons=[...this.panels[level].element.querySelectorAll('button:not(:disabled)')];if(buttons.length)buttons[(index+buttons.length)%buttons.length].focus({preventScroll:true});}
    key(ev){
        const level=this.panels.findIndex(p=>p.element.contains(ev.target));if(level<0)return;
        const buttons=[...this.panels[level].element.querySelectorAll('button:not(:disabled)')],index=buttons.indexOf(ev.target);
        if(ev.key==='Escape'||ev.key==='Tab'){ev.preventDefault();ev.stopPropagation();this.close(true);return;}
        if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(ev.key))return;
        ev.preventDefault();ev.stopPropagation();
        if(ev.key==='ArrowRight'){if(ev.target.getAttribute('aria-haspopup'))ev.target.click();}
        else if(ev.key==='ArrowLeft'){if(level){const anchor=this.panels[level].anchor;this.trim(level);anchor.focus();}else this.close(true);}
        else if(ev.key==='Enter'||ev.key===' ')ev.target.click();
        else{this.trim(level+1);this.focus(level,ev.key==='Home'?0:ev.key==='End'?buttons.length-1:index+(ev.key==='ArrowDown'?1:-1));}
    }
}
