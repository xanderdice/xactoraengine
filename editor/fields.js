// Shared DOM construction; callers retain validation, translation and commits.
export function labelControl(parent,label,control){
    const doc=parent.ownerDocument,wrap=doc.createElement('label'),name=doc.createElement('span');
    name.textContent=label;wrap.append(name,control);parent.append(wrap);return wrap;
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
    heading.className='component-heading';heading.textContent=title;body.className='component-body';section.append(heading,body);parent.append(section);return body;
}

// Presentation only: authoring owns commits, validation and the inherited value.
export function inlineProperty(row,controls,{unset,disabled,reason,clear,label,clearLabel,unsetLabel}){
    let button;
    if(clear&&!disabled){
        const doc=row.ownerDocument,frame=doc.createElement('div');button=doc.createElement('button');
        frame.className='inline-property';button.className='property-clear';button.type='button';button.textContent='×';button.hidden=unset;
        button.title=clearLabel+' · '+label;button.setAttribute('aria-label',button.title);
        // Resetting a draft must not commit it on blur before the clear action runs.
        button.onmousedown=event=>event.preventDefault();
        button.onclick=()=>{
            if(controls.some(control=>control.matches(':disabled')))return;
            if(!unset){clear();return;}
            for(const control of controls){control.value='';control.dataset.propertyState='unset';}
            button.hidden=true;
        };
        row.replaceWith(frame);frame.append(row,button);
    }
    for(const control of controls){
        control.dataset.propertyState=unset?'unset':'pinned';
        control.disabled=disabled;
        if(disabled)control.title=reason;
        else if(unset&&!control.title)control.title=unsetLabel;
        if(!disabled)control.addEventListener('input',()=>{
            control.dataset.propertyState=control.type==='checkbox'||control.value!==''?'pinned':'unset';
            if(button)button.hidden=!controls.some(field=>field.dataset.propertyState==='pinned');
        });
    }
}
