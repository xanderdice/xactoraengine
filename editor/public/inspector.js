import {engineAPI} from './engine-api.js';
const {sceneComponentSchemas,sceneComponentOptions,sceneComponentDefaultValue,createSceneComponent,normalizeSceneComponentDefaults,validateSceneComponent,cameraControllerDefaults,physicsComponentError,scriptBindings,validateScriptBindings}=engineAPI;
import {componentSection,labelControl,selectControl,inlineProperty,colorControl,axisControl,axisLabel} from './fields.js';
import {t} from './i18n.js';

// Camera control visibility is presentation logic; component values come from the engine.
const cameraFields={
    fixed:[],freeFly:['speed','sensitivity'],wasdFly:['speed','sensitivity'],
    thirdPerson:['target','distance','height','lookHeight','sensitivity','collision','collisionRadius'],
    firstPerson:['target','height','sensitivity'],orbit:['target','distance','lookHeight','sensitivity','collision','collisionRadius'],
    topDown:['target','height','distance','lookHeight'],lookAt:['target','lookHeight']
};
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)?a.length===b.length&&a.every((v,i)=>v===b[i]):a===b;
function fieldDisabled(type, key, component) {
    if (type !== 'cameraController' || key === 'mode' || key === 'enabled') return false;
    const mode = component.mode ?? cameraControllerDefaults.mode;
    if (!cameraFields[mode]?.includes(key)) return true;
    return key === 'collisionRadius' && !(component.collision ?? cameraControllerDefaults.collision);
}

function fieldRequired(type, key) {
    if (key === 'enabled' || key === 'asset' || key === 'bindings') return true;
    if (key === 'type') return type === 'light' || type === 'rigidbody';
    return key === 'preset' || sceneComponentSchemas[type][key] === 'asset';
}

export function componentFields(type, components) {
    const schema = sceneComponentSchemas[type];
    if (!schema || !components.length) return [];
    const fields = [];
    for (const [key, kind] of Object.entries({enabled:'boolean', ...schema})) {
        // Script references are edited as one ordered list, including legacy assets.
        if (type === 'script' && (key === 'bindings' || key === 'asset')) continue;
        const authored = components.map(component => component[key]);
        const effective = [];
        let hint;
        for (const [index, component] of components.entries()) {
            const fallback = sceneComponentDefaultValue(type, key, component);
            if (index === 0) hint = fallback;
            else if (!same(hint, fallback)) hint = undefined;
            effective.push(authored[index] ?? fallback);
        }
        fields.push({
            key, kind, hint, values:authored, authored, effective,
            disabled:components.some(component => fieldDisabled(type, key, component)),
            options:sceneComponentOptions[type]?.[key],
            required:fieldRequired(type, key)
        });
    }
    return fields;
}
// Compatibility aliases; implementation and policy live in the engine codec.
export const normalizeSceneRenderDefaults=normalizeSceneComponentDefaults;
export const componentDefaults=createSceneComponent;
// Edit authored records, not graphical mirrors. All changes are staged before
// publication; the shared scene loader handles asset and cross-component validation.
export function patchComponents(doc, ids, type, key, value, axis = null) {
    const schema = sceneComponentSchemas[type];
    if (!Object.hasOwn(sceneComponentSchemas, type) || (key !== 'enabled' && !Object.hasOwn(schema, key))) {
        throw Error('Campo no editable');
    }
    const staged = ids.map(id => {
        const components = doc.entities[id]?.components;
        const data = components?.[type];
        if (!data) throw Error('Componente inexistente');
        if (fieldDisabled(type, key, data)) throw Error('Propiedad no disponible en el modo actual');
        const next = {...data};
        if (value === undefined) {
            if (fieldRequired(type, key)) throw Error('Campo obligatorio');
            delete next[key];
        } else if (axis !== null) {
            const length = schema[key];
            const base = data[key] ?? sceneComponentDefaultValue(type, key, data);
            if (!Number.isInteger(length) || !Number.isInteger(axis) || axis < 0 || axis >= length || !base || !Number.isFinite(value)) {
                throw Error('Vector inválido');
            }
            next[key] = Array.from(base);
            next[key][axis] = value;
        } else if (key === 'bindings') {
            next.bindings = validateScriptBindings(value);
            delete next.asset;
        } else {
            next[key] = structuredClone(value);
        }
        if (type === 'gaussianSplat' && key === 'asset' && value && value !== data.asset && data.sourceAxes === undefined) {
            next.sourceAxes = createSceneComponent(type).sourceAxes;
        }
        // Render references are still IDs here. The scene loader checks their resource owners.
        const checked = type === 'render' ? next : validateSceneComponent(type, next);
        if (['rigidbody','character','collider'].includes(type)) {
            const get = name => name === type ? checked : components[name];
            const error = physicsComponentError(get('rigidbody'), get('character'), get('collider'));
            if (error) throw Error(error);
        }
        return checked;
    });
    ids.forEach((id, index) => { doc.entities[id].components[type] = staged[index]; });
}
function button(parent,label,click){const b=parent.ownerDocument.createElement('button');b.type='button';b.textContent=label;b.onclick=click;parent.append(b);return b;}
// Shared scalar/vector controls for transforms, metadata and schema fields.
export function field(parent, label, value, onChange, options, {
    kind = Array.isArray(value) ? value.length : typeof value,
    values = [value], effective = values, hint, disabled = false, clear = null,
    unset = false, inherited = false, axis = null
} = {}) {
    const doc = parent.ownerDocument;
    const controls = [];
    const mixed = values.some(other => !same(other, value));
    const suggestion = hint === undefined ? 'Sin definir' : `Sugerido: ${hint}`;
    const numeric = () => {
        const input = doc.createElement('input');
        input.type = 'number';
        input.step = 'any';
        return input;
    };

    let input;
    if (options) {
        const items = options.map(option => [option, option]);
        if (mixed || value === undefined) items.unshift(['', mixed ? '—' : suggestion]);
        input = selectControl(doc, items, mixed ? '' : value ?? '');
        if (mixed || value === undefined) input.options[0].disabled = true;
        input.onchange = () => onChange(input.value);
        controls.push(input);
    } else if (typeof kind === 'number') {
        const vector = doc.createElement('div');
        vector.className = 'vector';
        vector.style.gridTemplateColumns = `repeat(${kind},minmax(0,1fr))`;
        // Apply one axis to each target's own vector. A contextual vector with
        // no base (e.g. a camera target) needs all coordinates before commit.
        const editAxis = (values.length > 1 || value === undefined) && effective.every(Array.isArray);
        const axes = [];
        for (let i = 0; i < kind; i++) {
            const control = numeric();
            const coordinate = value?.[i];
            const common = coordinate !== undefined && values.every(other => other?.[i] === coordinate);
            control.value = common ? coordinate : '';
            control.placeholder = hint?.[i] === undefined ? '—' : String(hint[i]);
            axisControl(vector, control, label, (label === 'color' ? 'RGBA' : 'XYZW')[i] ?? String(i + 1));
            axes.push(control);
            control.onchange = () => {
                if (!Number.isFinite(control.valueAsNumber)) return;
                if (editAxis) return onChange(control.valueAsNumber, i);
                const coordinates = axes.map(item => item.valueAsNumber);
                if (coordinates.every(Number.isFinite)) onChange(coordinates);
            };
        }
        controls.push(...axes);
        input = vector;
        if (label === 'color' && !mixed && value !== undefined) {
            const picker = colorControl(doc, label, value, onChange);
            input = doc.createElement('div');
            input.className = 'color-vector';
            input.append(picker, vector);
            controls.push(picker);
        }
    } else {
        input = kind === 'number' ? numeric() : doc.createElement('input');
        controls.push(input);
        if (kind === 'boolean') {
            input.type = 'checkbox';
            input.checked = value === true;
            input.indeterminate = mixed || value === undefined;
            if (!mixed && value === undefined) input.title = suggestion;
            input.onchange = () => onChange(input.checked);
        } else {
            input.value = mixed ? '' : value ?? '';
            input.placeholder = mixed ? 'Valores distintos' : unset ? suggestion : '';
            input.onchange = () => {
                if (kind !== 'number') onChange(input.value);
                else if (Number.isFinite(input.valueAsNumber)) onChange(input.valueAsNumber);
            };
        }
    }

    let row;
    if (typeof kind === 'number') {
        row = doc.createElement('div');
        row.className = 'property-row vector-property';
        const name = doc.createElement('span');
        name.className = 'property-label';
        name.textContent = label;
        row.append(name, input);
        parent.append(row);
    } else {
        row = labelControl(parent, label, input);
        if (axis) {
            axisLabel(row.firstElementChild, axis);
            input.setAttribute('aria-label', axis);
        }
    }
    inlineProperty(row, controls, {
        unset, disabled, clear, label, inherited,
        reason:'Propiedad no disponible en el modo actual', clearLabel:'Quitar valor fijado',
        unsetLabel:'Sin definir', inheritedLabel:'Valor sugerido, no fijado'
    });
    return row;
}
function scriptFields(parent,data,{commit,pick}){
    const bindings=scriptBindings(data),change=fn=>commit(next=>{const list=scriptBindings(next);fn(list);return validateScriptBindings(list);});
    for(const [i,binding] of bindings.entries()){
        const body=componentSection(parent,`Script ${i+1}`,true);
        button(body,binding.asset,()=>pick('script',binding.asset,id=>change(list=>{list[i].asset=id;})));
        field(body,'Habilitado',binding.enabled,v=>change(list=>{list[i].enabled=v;}));
        for(const [key,value] of Object.entries(binding.attributes)){
            field(body,key,value,v=>change(list=>{list[i].attributes[key]=v;}));button(body,'− '+key,()=>change(list=>{delete list[i].attributes[key];}));
        }
        const name=body.ownerDocument.createElement('input');name.placeholder='Nombre del atributo';name.maxLength=64;body.append(name);
        const kind=selectControl(body.ownerDocument,[['number','Number'],['boolean','Boolean'],['string','String']]);body.append(kind);
        button(body,'Añadir atributo',()=>change(list=>{const key=name.value;if(Object.hasOwn(list[i].attributes,key))throw Error('Atributo duplicado');Object.defineProperty(list[i].attributes,key,{value:kind.value==='number'?0:kind.value==='boolean'?false:'',enumerable:true,writable:true,configurable:true});}));
        if(i)button(body,'↑ Script',()=>change(list=>{[list[i-1],list[i]]=[list[i],list[i-1]];}));
        button(body,'Quitar script',()=>change(list=>{list.splice(i,1);}));
    }
    button(parent,'Añadir script',()=>pick('script','',id=>change(list=>{list.push({asset:id,enabled:true,attributes:{}});})));
}
function componentAction(parent,icon,label,type,run,disabled=false){
    const b=parent.ownerDocument.createElement('button');b.type='button';b.className='icon-button';b.dataset.icon=icon;b.title=t(label)+' · '+type;b.setAttribute('aria-label',b.title);b.disabled=disabled;
    b.onclick=event=>{event.preventDefault();event.stopPropagation();if(!b.disabled)run();};parent.append(b);return b;
}
export function availableComponents(nodes){
    return nodes.length?Object.keys(sceneComponentSchemas).filter(type=>nodes.every(n=>!n.model&&!Object.hasOwn(n.components,type)&&(type!=='cameraController'||Object.hasOwn(n.components,'camera')))):[];
}
export function renderComponentAdd(parent,nodes,{add,paste,clipboardType}){
    if(!nodes.length||nodes.some(n=>n.model))return;
    const available=availableComponents(nodes),body=componentSection(parent,'Añadir componente',true,false);
    body.classList.add('component-add');
    const choice=selectControl(parent.ownerDocument,available.length?available.map(v=>[v,v]):[['',t('No hay componentes disponibles')]]);
    choice.setAttribute('aria-label',t('Añadir componente'));body.append(choice);
    const confirm=button(body,t('Añadir'),()=>{if(available.includes(choice.value))add(choice.value);});choice.disabled=confirm.disabled=!available.length;
    if(clipboardType&&!nodes.every(n=>Object.hasOwn(n.components,clipboardType))){
        const b=componentAction(body,'paste','Pegar componente',clipboardType,()=>paste(clipboardType));b.dataset.pasteComponent=clipboardType;
    }
}
export function renderComponents(parent,nodes,{edit,pick,remove,copy,paste,clipboardType,project,inspectMaterial,interior,flipZ,lodDiagnostic,lightDiagnostic}){
    const common=Object.keys(sceneComponentSchemas).filter(type=>nodes.every(n=>Object.hasOwn(n.components,type)));
    for(const type of common){
        const components=nodes.map(n=>n.components[type]),body=componentSection(parent,type,true);
        const heading=body.previousElementSibling,toggle=body.ownerDocument.createElement('input');
        toggle.type='checkbox';toggle.className='component-enabled';toggle.checked=components.every(c=>c.enabled??true);toggle.indeterminate=!toggle.checked&&components.some(c=>c.enabled??true);
        toggle.title=t('Activar/desactivar componente')+' · '+type;toggle.setAttribute('aria-label',toggle.title);
        toggle.onclick=event=>event.stopPropagation();toggle.onchange=()=>edit(type,'enabled',toggle.checked);heading.append(toggle);
        componentAction(heading,'copy','Copiar componente',type,()=>copy(type,components[0]),nodes.length!==1||!copy).dataset.copyComponent=type;
        componentAction(heading,'paste','Pegar componente',type,()=>paste(type),!paste||clipboardType!==type).dataset.pasteComponent=type;
        componentAction(heading,'trash','Quitar componente',type,()=>remove(type),!remove).classList.add('danger','component-remove');
        if(type==='gaussianSplat'&&nodes.length===1&&components[0].asset){
            if(flipZ&&!nodes[0].matrix)button(body,t('Girar actante 180° en Z'),flipZ);
            if(interior&&nodes[0].enabled&&components[0].enabled)button(body,t('Vista interior'),interior);
        }
        for(const f of componentFields(type,components)){
            if(f.key==='enabled')continue;
            const {key,kind,values,effective,hint,options,disabled,required} = f;
            const mixed = values.some(value => !same(value, values[0]));
            const unset = values.every(value => value === undefined);
            const clear = required ? null : () => edit(type, key, undefined);
            const state = {kind, values, effective, hint, disabled, clear, unset, inherited:unset && hint !== undefined};
            const reference=type==='gaussianSplat'&&key==='asset'?'gaussianSplat':kind==='actant'?'actant':kind==='asset'?key:type==='audioSource'&&key==='clip'?'audio':null;
            if(reference&&(project||reference==='actant'||reference==='mesh'||reference==='material')){
                const b=body.ownerDocument.createElement('button');b.type='button';b.textContent=mixed?'Valores distintos':values[0]||'Elegir…';b.onclick=()=>pick(reference,mixed?'':values[0],v=>edit(type,key,v));
                inlineProperty(labelControl(body,key,b),[b],{...state,label:key,clearLabel:'Quitar referencia',unsetLabel:'Sin referencia'});
                if(reference==='material'&&!mixed&&inspectMaterial&&values[0]?.startsWith('asset-')&&!values[0].includes(':'))button(body,'Inspeccionar material',()=>inspectMaterial(values[0]));
            }else field(body,key,values[0],(v,axis)=>edit(type,key,v,axis),options,state);
        }
        if(type==='render'&&nodes.length===1&&lodDiagnostic){
            const info=lodDiagnostic(nodes[0]);
            if(info){
                const section=componentSection(body,'LOD / Impostor GPU · diagnóstico',true);
                for(const [name,value] of Object.entries(info)){
                    const line=section.ownerDocument.createElement('p');
                    line.className='readonly';
                    line.textContent=`${name}: ${value}`;
                    section.append(line);
                }
            }
        }
        if(type==='render'&&nodes.length===1){
            const note=body.ownerDocument.createElement('p');
            note.className='readonly';
            note.textContent='El motor determina la movilidad y el oclusor cuando no están fijados. Consultá el diagnóstico para ver el LOD efectivo.';
            body.append(note);
        }
        if(type==='light'&&nodes.length===1){
            const note=body.ownerDocument.createElement('p');
            note.className='readonly';
            note.textContent='El modo de horneado puede pasar a dinámico si se mueve el Actante o alguno de sus padres; el valor configurado no garantiza el modo efectivo.';
            body.append(note);
        }
        if(type==='light'&&nodes.length===1&&lightDiagnostic){
            const info=lightDiagnostic(nodes[0]);
            if(info){
                const section=componentSection(body,'Iluminación · diagnóstico efectivo',true);
                for(const [name,value] of Object.entries(info)){
                    const line=section.ownerDocument.createElement('p');
                    line.className='readonly';
                    line.textContent=`${name}: ${value}`;
                    section.append(line);
                }
            }
        }
        if(type==='particleSystem'){const note=body.ownerDocument.createElement('p');note.className='readonly';note.textContent=t('Partículas procedurales: los valores del preset son heredados. Fijá un campo para personalizarlo.');body.append(note);}
        if(type==='light'&&components.some(c=>c.type==='directional')){const note=body.ownerDocument.createElement('p');note.className='readonly';note.textContent=t('Luz directional: el motor usa la primera luz direccional activa como sol principal. Ilumina directamente los objetos y puede generar sombras según castShadows y la configuración de escena. direction indica hacia dónde viaja la luz y prevalece sobre la orientación del Actante cuando está definido. Si atmosphere.sunSource = directional, también controla el cielo y el IBL procedural vinculados.');body.append(note);}
        if(type==='script'&&nodes.length>1){const note=body.ownerDocument.createElement('p');note.textContent='Seleccioná un solo Actante para editar sus bindings.';body.append(note);}
        if(type==='script'&&project&&nodes.length===1)scriptFields(body,components[0],{pick,commit:fn=>edit(type,'bindings',fn)});
    }
}
