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
export function componentSection(parent,title,open=true){
    const doc=parent.ownerDocument,details=doc.createElement('details'),summary=doc.createElement('summary'),body=doc.createElement('div');
    details.className='component';details.open=open;summary.textContent=title;body.className='component-body';details.append(summary,body);parent.append(details);return body;
}
