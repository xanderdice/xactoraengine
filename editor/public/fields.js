import {engineAPI} from './engine-api.js';
const {toLinear,toSRGB}=engineAPI;
import {t} from './i18n.js';
// Shared DOM construction; callers retain validation, translation and commits.
export function labelControl(parent,label,control){
    const doc=parent.ownerDocument,wrap=doc.createElement('label'),name=doc.createElement('span');
    name.textContent=t(label);wrap.append(name,control);parent.append(wrap);return wrap;
}
// Visible and accessible component labels; coordinates and color channels share the palette.
export function axisLabel(element,axis){
    element.textContent=axis;element.dataset.axis=axis;return element;
}
export function axisControl(parent,input,property,axis){
    const doc=parent.ownerDocument,wrap=doc.createElement('label'),name=axisLabel(doc.createElement('span'),axis);
    wrap.className='axis-control';input.setAttribute('aria-label',property+' '+axis);
    wrap.append(name,input);parent.append(wrap);return wrap;
}
export function selectControl(doc,items,value){
    const input=doc.createElement('select');
    for(const [id,name] of items){const option=doc.createElement('option');option.value=id;option.textContent=name;input.append(option);}
    if(value!==undefined)input.value=value;
    return input;
}
export function componentSection(parent,title,open=true,collapsible=true){
    const doc=parent.ownerDocument,section=doc.createElement(collapsible?'details':'section'),heading=doc.createElement(collapsible?'summary':'h3'),body=doc.createElement('div');
    section.className='component';if(collapsible)section.open=open;
    heading.className='component-heading';heading.textContent=t(title);body.className='component-body';section.append(heading,body);parent.append(section);return body;
}

// Presentation only: authoring owns commits, validation and the inherited value.
export function inlineProperty(row,controls,{unset,disabled,reason,clear,label,clearLabel,unsetLabel,inherited=false,inheritedLabel}){
    let button;
    const initial=controls.map(control=>control.value);
    if(clear&&!disabled){
        const doc=row.ownerDocument,frame=doc.createElement('div');button=doc.createElement('button');
        frame.className=row.localName==='label'?'inline-property label-property':'inline-property';button.className='property-clear';button.type='button';button.textContent='×';button.hidden=unset||inherited;
        button.title=clearLabel+' · '+label;button.setAttribute('aria-label',button.title);
        // Resetting a draft must not commit it on blur before the clear action runs.
        button.onmousedown=event=>event.preventDefault();
        button.onclick=()=>{
            if(controls.some(control=>control.matches(':disabled')))return;
            if(!unset&&!inherited){clear();return;}
            controls.forEach((control,i)=>{control.value=initial[i];control.dataset.propertyState=unset?'unset':'pinned';});
            button.hidden=true;
        };
        row.replaceWith(frame);frame.append(row,button);
    }
    for(const control of controls){
        control.dataset.propertyState=unset?'unset':'pinned';
        control.disabled=disabled;
        if(disabled)control.title=reason;
        else if(unset&&!control.title)control.title=unsetLabel;
        else if(inherited&&!control.title&&inheritedLabel)control.title=inheritedLabel;
        if(!disabled)control.addEventListener('input',()=>{
            control.dataset.propertyState=control.type==='checkbox'||control.value!==''?'pinned':'unset';
            if(button)button.hidden=!controls.some(field=>field.dataset.propertyState==='pinned');
        });
    }
}

// The native picker displays sRGB; numeric properties remain linear, including HDR.
export function colorControl(doc,label,values,change){
    const picker=doc.createElement('input');picker.type='color';picker.setAttribute('aria-label',label+' (sRGB)');
    const rgb=Array.from(values).slice(0,3).map(v=>Math.round(255*toSRGB(Math.max(0,Math.min(1,v)))));picker.value='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
    picker.onchange=()=>{
        const next=Array.from(values);
        for(let i=0;i<3;i++){const byte=parseInt(picker.value.slice(1+i*2,3+i*2),16);if(byte!==rgb[i])next[i]=toLinear(byte/255);}
        change(next);
    };
    return picker;
}
