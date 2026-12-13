import { Actant, Transform, World } from '../src/core/world.js';
import { SceneManager } from '../src/core/scene-manager.js';
import { Physics } from '../src/physics/physics.js';
import { Clock } from '../src/core/clock.js';
import { SimulationInput } from '../src/core/input.js';
import { AnimationSystem } from '../src/animation/animator.js';
import { AudioClipCommands } from '../src/audio/audio.js';
import { sceneComponentSchemas } from '../src/core/scene.js';
import { assetBytes } from '../src/assets/project-resources.js';
import { JSON_LIMIT } from './projects.js';
import { t } from './i18n.js';
import { VirtualRows } from './virtual-rows.js';

// Authoring only. Do not import/evaluate project modules or create another engine.
// Method signatures come from the trusted implementation; the small type map
// describes gameplay-facing members of the actual headless Worker, not main.
const ANALYSIS_LIMIT=64*1024, TREE_LIMIT=10000;
const methods=(Type,names)=>Object.fromEntries(names.split(' ').filter(Boolean).map(name=>{
    const fn=Object.getOwnPropertyDescriptor(Type.prototype,name)?.value;
    if(typeof fn!=='function')throw Error('Missing script API method: '+Type.name+'.'+name);
    const source=Function.prototype.toString.call(fn),start=source.indexOf('(');
    let depth=1,end=start+1;
    for(;end<source.length&&depth;end++){
        if(source[end]==='(')depth++;else if(source[end]===')')depth--;
    }
    return [name,{signature:name+source.slice(start,end),call:true}];
}));
const fields=values=>Object.fromEntries(Object.entries(values).map(([name,type])=>[name,{type,signature:name+' : '+type}]));
const lifecycle=['onInitialize','onEnable','onUpdate','onDisable','onDestroy'];
const api={
    Script:{...fields({engine:'WorkerEngine',actant:'Actant',attributes:'Object',dt:'number'}),...Object.fromEntries(lifecycle.map(name=>[name,{signature:name+'()',call:true}]))},
    WorkerEngine:{...fields({world:'World',root:'Actant',clock:'Clock',physics:'Physics',animation:'AnimationSystem',camera:'Actant',input:'SimulationInput',scenes:'SceneManager',audio:'AudioClipCommands',time:'Time'}),createActant:{signature:'createActant(name)',call:true,type:'Actant'}},
    Actant:{...fields({world:'World',id:'number',guid:'string',name:'string',parent:'Actant',children:'Set',enabled:'boolean',destroyed:'boolean',active:'boolean',transform:'Transform',tags:'Tags'}),...methods(Actant,'findByTag setEnabled addChild addComponent getComponent updateComponent setComponentEnabled removeComponent onDestroy destroy')},
    Transform:{...fields({actant:'Actant',position:'Vector',rotation:'Vector',scale:'Vector'}),...methods(Transform,'setLocalMatrix clearLocalMatrix setPosition setRotation setScale moveAt rotateAt scaleAt updateSimulation')},
    World:{...fields({root:'Actant',origin:'Vector',guids:'Map',actants:'Map'}),...methods(World,'createActant findByTag toLocal toGlobal query')},
    SceneManager:{...fields({current:'Actant',loaded:'Array'}),...methods(SceneManager,'requestPrefab instantiatePrefab unload')},
    Physics:{...fields({gravity:'Vector',triggerEvents:'Array'}),...methods(Physics,'setCharacterMove jump wake sphereCast sphereCastAll raycast raycastAll applyTorque applyAngularImpulse applyImpulseAtPoint')},
    Clock:{...fields({step:'number',timeScale:'number',fixedTime:'number',fixedFrame:'number',current:'Time'}),...methods(Clock,'report setTimeScale')},
    SimulationInput:methods(SimulationInput,'focused pointerLocked mouseButtons touchNavigationActive readCharacterControls readCameraControls'),
    AnimationSystem:methods(AnimationSystem,'getPose getPlaybackTime getSampleTime addController removeController'),
    AudioClipCommands:methods(AudioClipCommands,'playClip stopClip setClipBusVolume'),
    Time:fields({time:'number',deltaTime:'number',unscaledTime:'number',unscaledDeltaTime:'number',fixedTime:'number',fixedDeltaTime:'number',fixedFrame:'number',timeScale:'number'}),
    Vector:fields({length:'number'}),Set:fields({size:'number'}),Map:fields({size:'number'}),Array:fields({length:'number'})
};
// Tags is private to World. Read its prototype from a detached logical Actant,
// not from a gameplay instance or GPU. No scripts, scene or timers are started.
const tagType=new Actant({},0,'API','api').tags.constructor;
api.Tags={...fields({size:'number'}),...methods(tagType,'list add remove clear set has')};
for(const [type,names,result] of [['World','createActant','Actant'],['SceneManager','instantiatePrefab','Actant'],['Transform','setLocalMatrix clearLocalMatrix setPosition setRotation setScale moveAt rotateAt scaleAt','Transform'],['Actant','setEnabled','Actant'],['World','findByTag','ActantArray'],['Actant','findByTag','ActantArray']])for(const name of names.split(' '))api[type][name].type=result;
for(const [name,schema] of Object.entries(sceneComponentSchemas))api['component:'+name]=fields({enabled:'boolean',actant:'Actant',...Object.fromEntries(Object.entries(schema).map(([key,value])=>[key,typeof value==='number'?'Vector':value==='actant'?'Actant':value]))});
const keywords=new Set('async await break case catch class const continue debugger default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield'.split(' '));
const word=/^[A-Za-z_$][\w$]*$/;
// Bounded lexical assistance, not a JavaScript parser. Templates are treated as
// strings; syntax checking uses Node's actual module parser via the local service.
export function scriptTokens(source,language='JavaScript'){
    if(plainLanguage(language))return [];
    if(language==='HTML')return htmlTokens(source);
    const jsPattern=/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\\r\n])*(?:"|(?=[\r\n]|$))|'(?:\\[\s\S]|[^'\\\r\n])*(?:'|(?=[\r\n]|$))|`(?:\\[\s\S]|[^`\\])*(?:`|$)|[A-Za-z_$][\w$]*|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\?\.|\s+|[^\s]/g;
    const cssPattern=/\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\r\n])*(?:"|(?=[\r\n]|$))|'(?:\\[\s\S]|[^'\\\r\n])*(?:'|(?=[\r\n]|$))|[-A-Za-z_][\w-]*|\d+(?:\.\d+)?|\s+|[^\s]/g;
    const pattern=language==='CSS'?cssPattern:jsPattern;
    const tokens=[],regexp=/\/(?:\\[^\r\n]|\[(?:\\[^\r\n]|[^\]\\\r\n])*\]|[^/\[\\\r\n])+\/[a-z]*/y;
    let previous;
    for(let m;(m=pattern.exec(source));){
        let value=m[0];
        // Recognize regex literals in common expression positions. JS syntax
        // authority remains Node, since slash after a statement is ambiguous.
        if(language==='JavaScript'&&value==='/'&&(!previous||/^(?:[=(:,;!&|?{\[]|return|throw|case|yield|await)$/.test(previous.value))){
            regexp.lastIndex=m.index;const literal=regexp.exec(source);
            if(literal){value=literal[0];pattern.lastIndex=regexp.lastIndex;}
        }
        const kind=/^\s/.test(value)?'space':/^\/[/\*]/.test(value)?'comment':/^['"`]/.test(value)||value!==m[0]?'string':language!=='CSS'&&keywords.has(value)?'keyword':/^\d/.test(value)?'number':(word.test(value)||language==='CSS'&&/^[-A-Za-z_][\w-]*$/.test(value))?'word':'punct';
        const token={value,kind,start:m.index,end:m.index+value.length};tokens.push(token);
        if(kind!=='space'&&kind!=='comment')previous=token;
    }
    return tokens;
}
function codeTokens(tokens){return tokens.filter(x=>x.kind!=='space'&&x.kind!=='comment');}
const closing={'(':')','[':']','{':'}'};
const languages={js:'JavaScript',json:'JSON',html:'HTML',htm:'HTML',css:'CSS',md:'Markdown',txt:'Texto'};
const plainLanguage=language=>language==='Markdown'||language==='Texto';
const languageOf=path=>languages[path.split('.').at(-1).toLowerCase()]??null;
const sourceMime={JavaScript:'text/javascript',JSON:'application/json',HTML:'text/html',CSS:'text/css',Markdown:'text/markdown',Texto:'text/plain'};
const htmlVoid=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const htmlOptional=new Set('html head body li dt dd p rt rp optgroup option colgroup thead tbody tfoot tr td th'.split(' '));
function htmlTokens(source){
    const tokens=[],start=/<(?:!--|!doctype\b|\/?[a-z])/gi;
    for(let m;(m=start.exec(source));){
        const from=m.index;
        if(m[0]==='<!--'){
            const stop=source.indexOf('-->',start.lastIndex),end=stop<0?source.length:stop+3;
            tokens.push({kind:stop<0?'invalid':'comment',value:source.slice(from,end),start:from,end});start.lastIndex=end;continue;
        }
        let end=start.lastIndex,quote='',closed=false;
        for(;end<source.length;end++){
            const c=source[end];
            if(quote){if(c===quote)quote='';}
            else if(c==='"'||c==="'")quote=c;
            else if(c==='>'){end++;closed=true;break;}
            else if(c==='<')break;
        }
        const value=source.slice(from,end),tag=/^<(\/?)([\w:-]+)/.exec(value),name=tag?.[2].toLowerCase();
        tokens.push({kind:closed?'tag':'invalid',value,start:from,end,name,close:tag?.[1]==='/',self:/\/\s*>$/.test(value)});
        start.lastIndex=end;
        if(closed&&!tag?.[1]&&['script','style','textarea','title'].includes(name)){
            const finish=new RegExp('</'+name+'\\s*>','ig');finish.lastIndex=end;
            const match=finish.exec(source);start.lastIndex=match?.index??source.length;
        }
    }
    return tokens;
}
export function bracketPairs(tokens,language='JavaScript'){
    const pairs=new Map(),levels=new Map(),unmatched=[],stack=[];
    if(language==='HTML'){
        for(const token of tokens){
            if(token.kind==='invalid'){unmatched.push(token);continue;}
            if(token.kind!=='tag'||!token.name||htmlVoid.has(token.name))continue;
            if(!token.close){if(!token.self){levels.set(token.start,stack.length);stack.push(token);}continue;}
            while(stack.length&&stack.at(-1).name!==token.name&&htmlOptional.has(stack.at(-1).name))stack.pop();
            if(stack.at(-1)?.name!==token.name){unmatched.push(token);continue;}
            const open=stack.pop();pairs.set(open.start,token.start);pairs.set(token.start,open.start);levels.set(token.start,levels.get(open.start));
        }
        unmatched.push(...stack.filter(t=>!htmlOptional.has(t.name)));
        return {pairs,levels,unmatched};
    }
    for(const token of tokens){
        if(token.kind!=='punct')continue;
        if(Object.hasOwn(closing,token.value)){levels.set(token.start,stack.length);stack.push(token);}
        else if(Object.values(closing).includes(token.value)){
            const open=stack.at(-1);
            if(!open||closing[open.value]!==token.value){unmatched.push(token);continue;}
            stack.pop();pairs.set(open.start,token.start);pairs.set(token.start,open.start);levels.set(token.start,levels.get(open.start));
        }
    }
    unmatched.push(...stack);return {pairs,levels,unmatched};
}
function errorAt(source,offset,message){
    const before=source.slice(0,Math.min(source.length,Math.max(0,offset)));
    return {ok:false,message,line:before.split('\n').length,column:before.length-before.lastIndexOf('\n')};
}
// Native JSON parsing; HTML/CSS are structural diagnostics, not full standards validators.
export function textDiagnostic(source,language,tokens,supports=globalThis.CSS?.supports?.bind(globalThis.CSS)){
    if(plainLanguage(language))return {ok:true};
    if(language==='JSON'){
        try{JSON.parse(source);return {ok:true};}catch(error){
            const line=/line (\d+) column (\d+)/i.exec(error.message),pos=/position (\d+)/i.exec(error.message);
            if(line)return {ok:false,message:error.message,line:Number(line[1]),column:Number(line[2])};
            return errorAt(source,pos?Number(pos[1]):source.length,error.message);
        }
    }
    tokens??=scriptTokens(source,language);
    const unmatched=bracketPairs(tokens,language).unmatched;
    if(unmatched.length){const token=unmatched[0];return errorAt(source,token.start,language==='HTML'?'Etiqueta incompleta o sin pareja: '+token.value.slice(0,80):'Delimitador sin pareja: '+token.value);}
    if(language==='HTML'){
        const bad=tokens.find(token=>token.kind==='tag'&&token.name&&(token.close?!/^<\/[\w:-]+\s*>$/.test(token.value):/=\s*\/?\s*>$/.test(token.value)));
        if(bad)return errorAt(source,bad.start,'Etiqueta o atributo incorrecto: '+bad.value.slice(0,80));
    }
    if(language==='CSS'){
        const incomplete=tokens.find(t=>t.kind==='comment'&&!t.value.endsWith('*/')||t.kind==='string'&&(t.value.length===1||t.value.at(-1)!==t.value[0]));
        if(incomplete)return errorAt(source,incomplete.start,'Comentario o cadena sin cerrar');
        const code=codeTokens(tokens),blocks=[];let start=0,depth=0;
        for(let i=0;i<code.length;i++){
            const value=code[i].kind==='punct'?code[i].value:null;
            if(value==='('||value==='[')depth++;
            else if(value===')'||value===']')depth--;
            if(depth)continue;
            if(value==='{'){
                if(blocks.length&&code[start]?.value.startsWith('--')&&code[start+1]?.value===':'){const end=endOf(code,i);if(end>=0){i=end;continue;}}
                blocks.push(i);start=i+1;continue;
            }
            if(value!==';'&&value!=='}'&&i!==code.length-1)continue;
            const end=value===';'||value==='}'?i:i+1,segment=code.slice(start,end);
            if(blocks.length&&segment.length&&segment[0].value!=='@'){
                const prop=segment[0],colon=segment[1],property=prop.value;
                if(colon?.value!==':'||!/^[-\w]+$/.test(property))return errorAt(source,prop.start,'Se esperaba una declaración CSS (propiedad: valor)');
                const raw=source.slice(colon.end,segment.at(-1).end).trim();
                if(!raw&&!property.startsWith('--'))return errorAt(source,colon.start,'Falta el valor de '+property);
                if(!property.startsWith('--')&&supports&&supports(property,'initial')&&!supports(property,raw.replace(/\s*!\s*important\s*$/i,'')))return errorAt(source,prop.start,'Valor no admitido por este navegador: '+property);
            }else if(!blocks.length&&segment.length&&segment[0].value!=='@')return errorAt(source,segment[0].start,'Se esperaba un bloque de reglas CSS');
            if(value==='}')blocks.pop();start=i+1;
        }
    }
    return {ok:true};
}

function endOf(tokens,start){
    const stack=[closing[tokens[start]?.value]];if(!stack[0])return -1;
    for(let i=start+1;i<tokens.length;i++){
        const {value,kind}=tokens[i];if(kind!=='punct')continue;
        if(closing[value])stack.push(closing[value]);
        else if(value===stack.at(-1)){stack.pop();if(!stack.length)return i;}
    }return -1;
}
function resolve(tokens,at,aliases){
    let type=tokens[at]?.value==='this'?'Script':aliases.get(tokens[at]?.value),i=at+1;
    if(!type)return null;
    for(;i<tokens.length;){
        if(tokens[i].value==='['){const end=endOf(tokens,i);if(end<0)return null;type=type==='ActantArray'?'Actant':null;i=end+1;continue;}
        if(!['.','?.'].includes(tokens[i].value))break;
        const name=tokens[i+1]?.value,member=api[type]?.[name];if(!member)return null;i+=2;
        if(member.call){
            if(tokens[i]?.value!=='(')return null;const end=endOf(tokens,i);if(end<0)return null;
            const arg=tokens[i+1],component=arg?.kind==='string'?arg.value.slice(1,-1):'';
            type=name==='getComponent'&&api['component:'+component]?'component:'+component:member.type;i=end+1;
        }else type=member.type;
        if(!type)return null;
    }return {type,end:i};
}
function aliasesBefore(tokens){
    const aliases=new Map(),seen=new Set();
    for(let i=0;i<tokens.length-3;i++){
        if(!['const','let','var'].includes(tokens[i].value)||tokens[i+1].kind!=='word'||tokens[i+2].value!=='=')continue;
        const name=tokens[i+1].value,value=resolve(tokens,i+3,aliases);
        if(seen.has(name))aliases.delete(name);else if(value)aliases.set(name,value.type);
        seen.add(name);
    }
    return aliases;
}
function receiver(tokens,aliases){
    // Walk backwards over the current chain; then validate it forwards. This
    // deliberately gives no guessed type for arbitrary JS expressions.
    let i=tokens.length-1,depth=0;
    for(;i>=0;i--){const {value,kind}=tokens[i];if(kind==='punct'){
        if([')',']'].includes(value))depth++;
        else if(['(','['].includes(value)){if(!depth)break;depth--;}
        else if(!depth&&!['.','?.'].includes(value))break;
    }else if(!depth&&(kind==='keyword'&&value!=='this'||kind==='string'||kind==='number'))break;
        if(!depth&&(value==='this'||aliases.has(value))){const result=resolve(tokens,i,aliases);if(result?.end===tokens.length)return result.type;}
    }return null;
}
function nearby(a,b){
    if(Math.abs(a.length-b.length)>1)return false;
    let i=0;while(i<Math.min(a.length,b.length)&&a[i]===b[i])i++;
    if(a.length===b.length)return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
    return a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
}
export function scriptSuggestions(source,offset,{explicit=false,tokens=source.length<=ANALYSIS_LIMIT?scriptTokens(source):[]}={}){
    if(source.length>ANALYSIS_LIMIT)return {items:[],start:offset,end:offset};
    const inside=tokens.find(x=>x.start<offset&&offset<=x.end);
    if(inside?.kind==='comment'||inside?.kind==='string'&&(offset<inside.end||inside.value.length===1||inside.value.at(-1)!==inside.value[0]))return {items:[],start:offset,end:offset};
    const prefix=source.slice(0,offset).match(/[\w$]+$/)?.[0]??'',start=offset-prefix.length,end=offset+(source.slice(offset).match(/^[\w$]+/)?.[0].length??0);
    const code=codeTokens(tokens.filter(x=>x.end<=start)),aliases=aliasesBefore(code);
    const dot=['.','?.'].includes(code.at(-1)?.value);
    let members;
    if(dot){const type=receiver(code.slice(0,-1),aliases);members=api[type]??{};}
    else if(explicit||prefix.length>=2){
        members=Object.fromEntries([...new Set([...keywords,...aliases.keys(),...code.filter((x,i)=>['const','let','var','function','class'].includes(code[i-1]?.value)&&x.kind==='word').map(x=>x.value),'Script',...lifecycle])].map(name=>[name,{signature:name}]));
    }else members={};
    const q=prefix.toLowerCase(),matches=Object.entries(members).filter(([name])=>name.toLowerCase().startsWith(q));
    const candidates=matches.length?matches:prefix.length>=3?Object.entries(members).filter(([name])=>nearby(name.toLowerCase(),q)):[];
    return {start,end,items:candidates.sort(([a],[b])=>a.localeCompare(b)).slice(0,80).map(([name,info])=>({name,...info,correction:!matches.length}))};
}
export function scriptSignature(source,offset,tokens=source.length<=ANALYSIS_LIMIT?scriptTokens(source):[]){
    const code=codeTokens(tokens.filter(x=>x.start<offset)),aliases=aliasesBefore(code),stack=[];
    for(let i=0;i<code.length;i++){
        const {value,kind}=code[i];if(kind!=='punct')continue;
        if(closing[value])stack.push({i,end:closing[value],argument:0});
        else if(value===stack.at(-1)?.end)stack.pop();else if(value===','&&stack.length)stack.at(-1).argument++;
    }
    for(const entry of stack.reverse()){
        const name=code[entry.i-1]?.value;if(entry.end!==')'||!['.','?.'].includes(code[entry.i-2]?.value))continue;
        const type=receiver(code.slice(0,entry.i-2),aliases),member=api[type]?.[name];
        if(member?.call)return {signature:member.signature,argument:entry.argument};
    }return null;
}
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const element=(tag,attrs={},text='')=>{const el=document.createElement(tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);if(text)el.textContent=text;return el;};
const icon=(name,kind)=>element('span',{'data-icon':name,class:'script-icon script-icon-'+kind,'aria-hidden':'true'});
function fileIcon(entry){
    if(entry.folder)return icon('folder','folder');
    const ext=entry.name.split('.').at(-1).toLowerCase();
    if(ext==='js')return icon('code','js');
    if(ext==='json'||ext==='xac')return icon('file','json');
    if(ext==='html'||ext==='htm')return icon('code','type');
    if(ext==='css')return icon('code','property');
    if(ext==='wgsl')return icon('code','shader');
    if(['glb','gltf'].includes(ext))return icon('mesh','model');
    if(['png','jpg','jpeg','webp','svg','hdr','ktx2'].includes(ext))return icon('image','image');
    if(ext==='mat')return icon('material','model');
    return icon('file','file');
}
function completionIcon(item){
    if(item.correction)return icon('check','correction');
    if(item.call||lifecycle.includes(item.name))return icon('box','method');
    if(keywords.has(item.name))return icon('code','keyword');
    if(item.name==='Script')return icon('group','type');
    return icon('script-variable','property');
}
const controlKeywords=new Set('async await break case catch continue debugger default do else export finally for from if import return switch throw try while yield'.split(' '));
// Classification is presentation-only: keep lexical tokens and inference intact.
function tokenColor(tokens,i,previous,language){
    const token=tokens[i];
    if(token.kind==='tag')return 'keyword';
    if(language==='JSON'&&token.kind==='string'&&tokens.slice(i+1,i+3).find(t=>t.kind!=='space')?.value===':')return 'identifier';
    if(language==='CSS'&&token.kind==='word')return tokens.slice(i+1,i+3).find(t=>t.kind!=='space')?.value===':'?'identifier':'type';
    if(token.kind==='keyword')return controlKeywords.has(token.value)?'control':'keyword';
    if(['string','comment','number'].includes(token.kind))return token.kind;
    if(token.kind!=='word')return null;
    if(['class','extends','new'].includes(previous?.value)||token.value==='Script')return 'type';
    let next=i+1;
    while(tokens[next]&&['space','comment'].includes(tokens[next].kind))next++;
    if(tokens[next]?.value==='(')return 'method';
    return ['.','?.','const','let','var'].includes(previous?.value)?'identifier':null;
}
const initialSource='// JavaScript ES Modules\n// Unified Update: onUpdate() · this.actant · this.dt\n';
function decodeScript(bytes){
    const decoded=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),bom=decoded.startsWith('\uFEFF');
    const raw=bom?decoded.slice(1):decoded,eol=raw.includes('\r\n')?'\r\n':'\n',source=raw.replace(/\r\n?/g,'\n');
    return {source,text:source,bom,eol};
}


export class ScriptEditor {
    constructor(root,{project,status,reportError,download,menu,beforeSave,onSaved}){
        this.root=root;this.project=project;this.status=status;this.reportError=reportError;this.download=download;
        this.doc=null;this.ui=null;this.saving=false;this.menu=menu;this.beforeSave=beforeSave;this.onSaved=onSaved;
    }
    get dirty(){return !!this.doc&&this.doc.text!==this.doc.source;}
    canReplace(){return !this.saving&&!this.ui?.busy&&(!this.dirty||confirm(t('¿Descartar los cambios del script sin guardar?')));}
    reset(){this.hide();this.doc=null;}
    async show(){
        if(this.ui)return;
        const controller=new AbortController(),tree=element('div',{class:'script-tree',role:'tree','aria-label':t('Archivos del proyecto')}),explorer=element('aside',{class:'script-explorer'}),head=element('div',{class:'panel-head'}),title=element('h2',{},this.project.current?.name??t('Proyecto'));
        head.append(title);explorer.append(head,tree);
        const editor=element('div',{class:'script-workbench'}),name=element('input',{id:'scriptName','aria-label':t('Nombre del archivo'),value:'script.js'}),open=element('input',{id:'scriptOpen',type:'file',accept:'.js,.json,.html,.htm,.css,.md,.txt',hidden:''});
        const breadcrumb=element('div',{class:'script-info script-breadcrumb'}),surface=element('div',{class:'script-surface'}),gutter=element('div',{class:'script-gutter','aria-hidden':'true'}),lines=element('pre'),code=element('div',{class:'script-code'}),highlight=element('pre',{class:'script-highlight','aria-hidden':'true'}),textarea=element('textarea',{id:'scriptText',spellcheck:'false',autocapitalize:'off',autocomplete:'off',wrap:'off','aria-label':t('Código fuente'),'aria-autocomplete':'list','aria-controls':'scriptCompletions'}),suggest=element('div',{id:'scriptCompletions',class:'script-completions',role:'listbox',hidden:''}),hint=element('div',{class:'script-signature',role:'status',hidden:''}),foot=element('div',{class:'script-info script-footer'}),diagnostic=element('span',{role:'status'}),position=element('span');
        const marker=element('div',{class:'script-error-marker','aria-hidden':'true',hidden:''});
        gutter.append(lines);code.append(highlight,textarea,marker,suggest,hint);surface.append(gutter,code);foot.append(diagnostic,position);breadcrumb.append(name,open);editor.append(breadcrumb,surface,foot);this.root.replaceChildren(explorer,editor);
        const ui=this.ui={controller,tree,rows:new VirtualRows(tree),busy:false,folders:new Map(),expanded:new Set(['']),name,textarea,highlight,lines,suggest,hint,breadcrumb,diagnostic,position,open,marker,items:[],index:0,tokens:[],timer:0};
        if(!this.doc)this.doc={id:null,project:this.project.current?.path,path:'script.js',source:initialSource,text:initialSource};
        this.renderDocument();
        textarea.oninput=()=>this.changed();textarea.onscroll=()=>{this.scroll();this.closeSuggestions();};
        textarea.onkeydown=ev=>this.key(ev);textarea.onkeyup=ev=>{if(['ArrowLeft','ArrowRight','Home','End','ArrowUp','ArrowDown','PageUp','PageDown'].includes(ev.key)&&this.ui?.suggest.hidden)this.assist(false);};
        textarea.onclick=()=>this.assist(false);textarea.onselect=()=>this.position();textarea.onblur=()=>this.closeSuggestions();
        textarea.oncompositionend=()=>this.changed();name.oninput=()=>{if(!this.doc.filePath){this.doc.path=name.value;this.updateHeader();this.clearDiagnostic();this.highlight();this.updateMenu();this.scheduleCheck();}};
        open.onchange=()=>{const file=open.files[0];open.value='';if(file)this.run(()=>this.openLocal(file));};
        tree.onclick=ev=>{const row=ev.target.closest('[data-script-path]');if(!row)return;const entry=row._entry;this.run(()=>entry.folder?this.toggleFolder(entry.path):entry.editable?this.open(entry.id,entry.path,entry.copyOnly):this.status(t('Archivo de sólo lectura en el explorador')));};
        await this.run(()=>this.refreshTree());
        if(this.ui===ui)textarea.focus({preventScroll:true});
    }
    hide(){
        if(!this.ui)return;
        const a=this.ui.textarea;this.doc.view={start:a.selectionStart,end:a.selectionEnd,top:a.scrollTop,left:a.scrollLeft};
        this.ui.controller.abort();clearTimeout(this.ui.timer);clearTimeout(this.ui.checkTimer);this.ui.rows.dispose();this.ui=null;this.root.replaceChildren();this.updateMenu();
    }
    async run(fn){
        const ui=this.ui;if(!ui||ui.busy)return;
        ui.busy=true;this.setBusy(ui,true);
        try{return await fn();}catch(error){if(error.name!=='AbortError')this.reportError(error);}finally{ui.busy=false;if(this.ui===ui)this.setBusy(ui,false);}
    }
    updateMenu(){
        for(const button of this.menu.querySelectorAll('[data-script-command]'))button.disabled=!this.ui||this.ui.busy||this.saving||button.dataset.scriptCommand==='complete'&&languageOf(this.doc.path)!=='JavaScript'||button.dataset.scriptCommand==='check'&&plainLanguage(languageOf(this.doc.path));
    }
    command(name){
        const ui=this.ui;if(!ui||ui.busy||this.saving)return;
        switch(name){
            case 'open':ui.open.click();break;
            case 'save':return this.run(()=>this.save());
            case 'check':return this.run(()=>this.check());
            case 'refresh':return this.run(()=>this.refreshTree());
            case 'complete':ui.textarea.focus({preventScroll:true});this.assist(true);break;
            case 'undo':case 'redo':ui.textarea.focus({preventScroll:true});document.execCommand(name);break;
        }
    }
    setBusy(ui,value){ui.tree.inert=value;ui.textarea.readOnly=value;ui.name.disabled=value;this.updateMenu();}
    async request(op,data){const ui=this.ui,project=this.project.current?.path;if(!ui||!project)throw Error(t('No hay proyecto abierto'));const value=await this.project.request(op,{...data,project},ui.controller.signal);if(this.ui!==ui||this.project.current?.path!==project)throw new DOMException('Workspace changed','AbortError');return value;}
    async refreshTree(){
        const ui=this.ui;ui.folders.clear();ui.expanded=new Set(['']);
        await this.loadFolder('');
        if(ui.folders.get('').some(x=>x.folder&&x.path==='assets')){await this.loadFolder('assets');ui.expanded.add('assets');}
        await this.revealDocument();this.renderTree(true);
    }
    async loadFolder(path){
        const ui=this.ui,entries=await this.request('projectFiles',{folder:path});
        if(!Array.isArray(entries)||entries.length>TREE_LIMIT)throw Error('Invalid project file listing');
        const total=[...ui.folders.values()].reduce((sum,list)=>sum+list.length,0);
        if(total+entries.length>TREE_LIMIT)throw Error(t('Explorador: límite de 10.000 archivos'));
        ui.folders.set(path,entries);
    }
    async revealDocument(){
        const ui=this.ui;if(!this.doc?.filePath)return;
        const parts=this.doc.path.split('/');parts.pop();let path='';
        for(const part of parts){
            if(!ui.folders.get(path)?.some(entry=>entry.folder&&entry.name===part))break;
            path=path?path+'/'+part:part;
            if(!ui.folders.has(path))await this.loadFolder(path);
            ui.expanded.add(path);
        }
    }
    async toggleFolder(path){
        const ui=this.ui;
        if(ui.expanded.has(path)){
            ui.expanded.delete(path);
            for(const key of [...ui.folders.keys()])if(key===path||key.startsWith(path+'/'))ui.folders.delete(key);
            for(const key of [...ui.expanded])if(key.startsWith(path+'/'))ui.expanded.delete(key);
        }else{await this.loadFolder(path);ui.expanded.add(path);}
        this.renderTree();
    }
    renderTree(reveal=false){
        const ui=this.ui;if(!ui)return;const items=[];
        const visit=(path,depth)=>{for(const entry of ui.folders.get(path)??[]){items.push({entry,depth});if(entry.folder&&ui.expanded.has(entry.path))visit(entry.path,depth+1);}};
        visit('',0);
        ui.rows.set(items,{rowRem:1.85,reveal:reveal?items.findIndex(({entry})=>entry.path===this.doc?.filePath):-1,render:({entry,depth})=>{
            const expanded=ui.expanded.has(entry.path),row=element('button',{type:'button',role:'treeitem','data-script-path':entry.path,'aria-level':String(depth+1),title:entry.path});
            row.append(element('span',{class:'script-tree-arrow','aria-hidden':'true'},entry.folder?(expanded?'▾':'▸'):''),fileIcon(entry),element('span',{class:'script-tree-name'},entry.name));
            row._entry=entry;row.style.paddingInlineStart=`${.5+depth*.85}rem`;
            if(entry.folder)row.setAttribute('aria-expanded',String(expanded));
            else row.setAttribute('aria-selected',String(entry.path===this.doc?.filePath));
            if(!entry.folder&&!entry.editable)row.classList.add('script-readonly');
            if(entry.copyOnly)row.title+=' · '+t('Copia editable; el original está protegido');return row;
        }});
    }
    async open(id,path,copyOnly=false){
        if(this.saving)throw Error(t('Guardando en disco…'));
        // A single pending operation owns the file; the outer editor may also
        // open an asset directly, so canReplace must not depend on run's lock.
        if(this.dirty&&!confirm(t('¿Descartar los cambios del script sin guardar?')))return;
        const project=this.project.current.path,ui=this.ui;await this.project.writes;
        if(this.ui!==ui||this.project.current.path!==project)return;
        const file=await this.request('scriptRead',id?{id}:{path}),bytes=assetBytes(file);
        const filePath=file.path;
        if(!languageOf(filePath)||bytes.length>JSON_LIMIT)throw Error('Invalid source file');
        const decoded=decodeScript(bytes),digest=await hash(bytes);
        if(this.ui!==ui||this.project.current.path!==project)return;
        this.doc={id,project,path:filePath,filePath,copyOnly,hash:digest,...decoded};
        this.renderDocument();await this.revealDocument();this.renderTree(true);this.ui?.textarea.focus();
    }
    async openLocal(file){if(this.saving)throw Error(t('Guardando en disco…'));if(this.dirty&&!confirm(t('¿Descartar los cambios del script sin guardar?')))return;if(file.size>JSON_LIMIT||!languageOf(file.name))throw Error('Archivo supera 2 MiB o formato no admitido');const ui=this.ui,decoded=decodeScript(new Uint8Array(await file.arrayBuffer()));if(this.ui!==ui)return;this.doc={id:null,project:this.project.current.path,path:file.name,...decoded};this.renderDocument();this.renderTree();}
    async save(){
        if(this.saving)return;
        const doc=this.doc,source=doc.text;
        if(doc.filePath&&!this.dirty){this.status('Script sin cambios');return;}
        const serialized=(doc.bom?'\uFEFF':'')+(doc.eol==='\r\n'?source.replace(/\n/g,'\r\n'):source),type=sourceMime[languageOf(doc.path)],file=new Blob([serialized],{type});
        if(file.size>JSON_LIMIT)throw Error('Script supera 2 MiB');
        if(!doc.filePath||doc.copyOnly){
            const name=doc.copyOnly?doc.path.split('/').at(-1):doc.path;
            if(!type||!/^[^/\\]+$/.test(name))throw Error('Nombre de archivo inválido');
            this.download(serialized,name,type);doc.source=source;this.status(doc.copyOnly?'Copia descargada · original intacto':'Script descargado · no ejecutado');
        }else{
            if(this.project.current.path!==doc.project)throw Error('Script belongs to another project; reopen it');
            this.saving=true;
            try{
                await this.beforeSave?.(doc,source);
                const saved=await this.project.enqueueWrite(()=>this.project.request('scriptSave',{project:doc.project,...(doc.id?{id:doc.id}:{path:doc.filePath}),expectedHash:doc.hash,file}));
                doc.hash=saved.hash;doc.source=source;doc.path=doc.filePath=doc.id?'assets/'+saved.path:saved.path;
                if(saved.source!==undefined){Object.assign(doc,decodeScript(new TextEncoder().encode(saved.source)));if(this.ui)this.renderDocument();}
                this.updateHeader();
                if(await this.onSaved?.(doc,saved)){
                    // Loading a v1 scene or resolving derived asset aliases can
                    // normalize the file. Keep the actual on-disk hash/text.
                    const bytes=assetBytes(await this.request('scriptRead',{path:doc.filePath})),digest=await hash(bytes);
                    if(digest!==doc.hash){doc.hash=digest;Object.assign(doc,decodeScript(bytes));this.renderDocument();}
                }
                this.status('Script guardado · no ejecutado');
            }finally{this.saving=false;if(this.ui)this.setBusy(this.ui,this.ui.busy);}
        }
        if(this.doc===doc)this.updateHeader();
    }
    clearDiagnostic(){
        const ui=this.ui,hadError=ui.errorLine;ui.errorLine=0;ui.diagnostic.textContent='';ui.diagnostic.classList.remove('error');ui.marker.hidden=true;if(hadError)this.renderLines();
    }
    scheduleCheck(){
        const ui=this.ui,doc=this.doc,source=doc.text,language=languageOf(doc.path);clearTimeout(ui.checkTimer);
        if(!language||plainLanguage(language)||source.length>ANALYSIS_LIMIT)return;
        ui.checkTimer=setTimeout(()=>{
            if(this.ui!==ui)return;
            if(ui.busy){this.scheduleCheck();return;}
            this.check(false).catch(error=>{if(this.ui===ui&&this.doc===doc&&doc.text===source&&languageOf(doc.path)===language&&error.name!=='AbortError')ui.diagnostic.textContent=t('No se pudo verificar: ')+error.message;});
        },750);
    }
    async check(focus=true){
        const ui=this.ui,doc=this.doc,source=doc.text,language=languageOf(doc.path);
        clearTimeout(ui.checkTimer);
        if(!language||plainLanguage(language))return;
        if((language==='HTML'||language==='CSS')&&source.length>ANALYSIS_LIMIT){ui.diagnostic.textContent=t('Asistencia limitada (archivo grande)');return;}
        // One parser request at a time; stale results never annotate a newer draft.
        if(ui.checkJob){
            if(!focus){this.scheduleCheck();return;}
            await ui.checkJob.catch(()=>{});
            if(this.ui!==ui||this.doc!==doc||source!==doc.text||language!==languageOf(doc.path))return;
        }
        let result;
        if(language==='JavaScript'){
            const job=ui.checkJob=this.request('scriptCheck',{source});
            try{result=await job;}finally{if(ui.checkJob===job)ui.checkJob=null;}
        }else result=textDiagnostic(source,language,ui.tokenSource===source&&ui.tokenLanguage===language&&source.length<=ANALYSIS_LIMIT?ui.tokens:undefined);
        if(this.ui!==ui||this.doc!==doc||source!==doc.text||language!==languageOf(doc.path))return;
        ui.diagnostic.textContent=result.ok?t(language==='HTML'||language==='CSS'?'Sin problemas detectados':'Sintaxis correcta'):`${result.line?'Ln '+result.line+(result.column?', Col '+result.column:'')+' · ':''}${result.message}`;
        ui.diagnostic.classList.toggle('error',!result.ok);
        ui.errorLine=!result.ok&&Number.isInteger(result.line)?Math.max(1,Math.min(source.split('\n').length,result.line)):0;
        this.renderLines();this.scroll();
        if(focus&&ui.errorLine){
            const lines=source.split('\n'),line=ui.errorLine-1,start=lines.slice(0,line).reduce((sum,text)=>sum+text.length+1,0);
            ui.textarea.focus();ui.textarea.setSelectionRange(start,start+lines[line].length);ui.textarea.scrollTop=Math.max(0,line*parseFloat(getComputedStyle(ui.textarea).lineHeight)-ui.textarea.clientHeight/2);this.scroll();this.position();
        }
    }
    renderDocument(){
        const ui=this.ui;clearTimeout(ui.timer);clearTimeout(ui.checkTimer);ui.textarea.value=this.doc.text;const view=this.doc.view;
        ui.textarea.setSelectionRange(view?.start??0,view?.end??0);ui.textarea.scrollTop=view?.top??0;ui.textarea.scrollLeft=view?.left??0;
        ui.name.value=this.doc.path;ui.name.readOnly=!!this.doc.filePath;this.clearDiagnostic();this.updateHeader();this.highlight();this.closeSuggestions();this.updateMenu();this.scheduleCheck();
    }
    updateHeader(){if(!this.ui)return;this.ui.breadcrumb.classList.toggle('dirty',this.dirty);this.ui.name.value=this.doc.path;this.ui.name.title=this.doc.path+(this.doc.copyOnly?' · '+t('Copia editable; el original está protegido'):'');}
    changed(){
        const ui=this.ui;if(!ui)return;this.doc.text=ui.textarea.value;this.updateHeader();this.clearDiagnostic();clearTimeout(ui.timer);this.closeSuggestions();ui.textarea.classList.add('script-plain');ui.textarea.parentElement.classList.add('plain');this.position();
        ui.timer=setTimeout(()=>{if(this.ui===ui){this.highlight();this.assist(false);}},45);this.scheduleCheck();
    }
    highlight(){
        const ui=this.ui,source=ui.textarea.value,large=source.length>ANALYSIS_LIMIT,language=languageOf(this.doc.path);
        ui.tokens=large||!language?[]:scriptTokens(source,language);ui.tokenSource=source;ui.tokenLanguage=language;
        const {pairs,levels,unmatched}=bracketPairs(ui.tokens,language),invalid=new Set(unmatched.map(t=>t.start));
        ui.pairs=pairs;ui.bracketNodes=new Map();ui.matched=[];
        const fragment=document.createDocumentFragment();
        let last=0,count=0,previous;
        for(const [i,token] of ui.tokens.entries()){
            const color=tokenColor(ui.tokens,i,previous,language),level=levels.get(token.start),bad=invalid.has(token.start);
            if(token.kind!=='space'&&token.kind!=='comment')previous=token;
            if(!color&&level===undefined&&!bad)continue;
            if(++count>4096)break;
            if(token.start>last)fragment.append(document.createTextNode(source.slice(last,token.start)));
            const span=element('span',{class:[color&&'script-token-'+color,level!==undefined&&'script-bracket-'+(level%3),bad&&'script-bracket-invalid'].filter(Boolean).join(' ')},token.value);
            if(pairs.has(token.start))ui.bracketNodes.set(token.start,span);
            fragment.append(span);last=token.end;
        }
        const plain=large||count>4096;
        if(!plain){fragment.append(document.createTextNode(source.slice(last)+'\n'));ui.highlight.replaceChildren(fragment);}
        else{ui.highlight.replaceChildren();ui.bracketNodes.clear();}
        ui.textarea.classList.toggle('script-plain',plain);ui.textarea.parentElement.classList.toggle('plain',plain);this.renderLines();this.scroll();this.position();
    }
    renderLines(){
        const ui=this.ui,source=ui.textarea.value;
        if(source.length>ANALYSIS_LIMIT){ui.lines.replaceChildren();return;}
        const count=source.split('\n').length,line=ui.errorLine,range=(from,to)=>Array.from({length:Math.max(0,to-from+1)},(_,i)=>from+i).join('\n');
        if(!line||line>count){ui.lines.textContent=range(1,count);return;}
        ui.lines.replaceChildren(document.createTextNode(line>1?range(1,line-1)+'\n':''),element('span',{class:'script-error-line'},String(line)),document.createTextNode(line<count?'\n'+range(line+1,count):''));
    }
    scroll(){
        const ui=this.ui;if(!ui)return;
        const a=ui.textarea;ui.highlight.style.transform=`translate(${-a.scrollLeft}px,${-a.scrollTop}px)`;ui.lines.style.transform=`translateY(${-a.scrollTop}px)`;
        if(ui.errorLine){const css=getComputedStyle(a),height=parseFloat(css.lineHeight),top=(ui.errorLine-1)*height+parseFloat(css.paddingTop)-a.scrollTop;ui.marker.style.top=top+'px';ui.marker.style.height=height+'px';ui.marker.hidden=top+height<=0||top>=a.clientHeight;}
        else ui.marker.hidden=true;
    }
    position(){
        const ui=this.ui,offset=ui.textarea.selectionStart,source=ui.textarea.value.slice(0,offset),language=languageOf(this.doc.path);
        ui.position.textContent=`Ln ${source.split('\n').length}, Col ${offset-source.lastIndexOf('\n')} · ${language??'Texto'}${this.doc.copyOnly?' · '+t('Copia editable; el original está protegido'):''}${ui.textarea.value.length>ANALYSIS_LIMIT?' · '+t('Asistencia limitada (archivo grande)'):''}`;
        for(const span of ui.matched??[])span.classList.remove('script-bracket-match');ui.matched=[];
        if(ui.tokenSource!==ui.textarea.value||ui.textarea.selectionEnd!==offset||!ui.bracketNodes?.size)return;
        const at=language==='HTML'?ui.tokens.find(t=>t.kind==='tag'&&t.start<=offset&&offset<=t.end)?.start:ui.pairs.has(offset)?offset:offset-1;
        for(const index of [at,ui.pairs.get(at)]){const span=ui.bracketNodes.get(index);if(span){span.classList.add('script-bracket-match');ui.matched.push(span);}}
    }
    closeSuggestions(){if(!this.ui)return;const ui=this.ui;ui.items=[];ui.suggest.hidden=true;ui.hint.hidden=true;ui.textarea.removeAttribute('aria-activedescendant');}
    assist(explicit){const ui=this.ui;if(!ui||document.activeElement!==ui.textarea)return;const a=ui.textarea,source=a.value,offset=a.selectionStart;if(ui.tokenSource!==source)this.highlight();this.position();if(a.selectionEnd!==offset||languageOf(this.doc.path)!=='JavaScript'){this.closeSuggestions();return;}const result=scriptSuggestions(source,offset,{explicit,tokens:ui.tokens});ui.result=result;ui.items=result.items;ui.index=0;ui.suggest.replaceChildren();for(const [i,item] of ui.items.entries()){const row=element('button',{type:'button',role:'option',id:'scriptCompletion'+i,'aria-selected':String(i===0)});const detail=element('span',{class:'script-completion-detail'});detail.append(element('span',{},item.name),element('small',{},item.correction?t('Corregir')+' · '+item.signature:item.signature));row.append(completionIcon(item),detail);row.onpointerdown=ev=>ev.preventDefault();row.onclick=()=>this.accept(i);ui.suggest.append(row);}ui.suggest.hidden=!ui.items.length;const signature=scriptSignature(source,offset,ui.tokens);ui.hint.hidden=!signature;ui.hint.textContent=signature?`${signature.signature}  ·  ${t('Parámetro')} ${signature.argument+1}`:'';this.position();if(ui.items.length){a.setAttribute('aria-activedescendant','scriptCompletion0');this.placePopup(ui.suggest);}else a.removeAttribute('aria-activedescendant');if(signature)this.placePopup(ui.hint,true);}
    placePopup(popup,above=false){const ui=this.ui,a=ui.textarea,css=getComputedStyle(a),line=parseFloat(css.lineHeight),offset=a.selectionStart,before=a.value.slice(0,offset),row=before.split('\n').length-1,col=before.slice(before.lastIndexOf('\n')+1).replace(/\t/g,'    ').length;const ctx=ui.measure??=document.createElement('canvas').getContext('2d');ctx.font=css.font;const x=col*ctx.measureText('M').width+parseFloat(css.paddingLeft)-a.scrollLeft,y=row*line+parseFloat(css.paddingTop)-a.scrollTop;popup.style.left=Math.max(0,Math.min(x,a.clientWidth-popup.offsetWidth))+'px';popup.style.top=Math.max(0,Math.min(above?y-popup.offsetHeight:y+line,a.clientHeight-popup.offsetHeight))+'px';}
    selectSuggestion(index){const ui=this.ui;ui.index=(index+ui.items.length)%ui.items.length;for(const [i,row] of [...ui.suggest.children].entries())row.setAttribute('aria-selected',String(i===ui.index));const active=ui.suggest.children[ui.index];ui.textarea.setAttribute('aria-activedescendant',active.id);active.scrollIntoView({block:'nearest'});}
    insert(text,start,end,caret=start+text.length){const a=this.ui.textarea;a.setSelectionRange(start,end);if(!document.execCommand?.('insertText',false,text)){a.setRangeText(text,start,end,'end');this.changed();}a.setSelectionRange(caret,caret);this.position();}
    accept(index){const ui=this.ui,item=ui.items[index];if(!item)return;const {start,end}=ui.result,a=ui.textarea,call=item.call&&a.value[end]!=='(';this.insert(item.name+(call?'()':''),start,end,start+item.name.length+(call?1:0));this.closeSuggestions();this.assist(false);}
    key(ev){const ui=this.ui,a=ui.textarea;if(ev.isComposing)return;const mod=ev.ctrlKey||ev.metaKey;if(mod&&ev.key.toLowerCase()==='s'){ev.preventDefault();ev.stopPropagation();this.command('save');return;}if(mod&&ev.code==='Space'){ev.preventDefault();this.command('complete');return;}if(ev.key==='Escape'){this.closeSuggestions();return;}if(!ui.suggest.hidden&&['ArrowUp','ArrowDown','Enter','Tab'].includes(ev.key)){ev.preventDefault();if(ev.key==='ArrowUp'||ev.key==='ArrowDown')this.selectSuggestion(ui.index+(ev.key==='ArrowUp'?-1:1));else this.accept(ui.index);return;}if(mod||ev.altKey)return;const start=a.selectionStart,end=a.selectionEnd,value=a.value,selected=value.slice(start,end),language=languageOf(this.doc.path),pairs=language==='HTML'||plainLanguage(language)?{}:{...closing,'"':'"',...(language==='JSON'?{}:{"'":"'"}),...(language==='JavaScript'?{'`':'`'}:{})};
        if(ev.key==='Tab'){ev.preventDefault();if(ev.shiftKey){const lineStart=value.lastIndexOf('\n',start-1)+1,count=Math.min(4,value.slice(lineStart).match(/^ */)[0].length);if(count)this.insert('',lineStart,lineStart+count,Math.max(lineStart,start-count));}else this.insert('    ',start,end);return;}
        if(ev.key==='Enter'){ev.preventDefault();const before=value.slice(0,start),indent=before.slice(before.lastIndexOf('\n')+1).match(/^[ \t]*/)[0],extra=!plainLanguage(language)&&/[{[(]\s*$/.test(before)?'    ':'',between=extra&&Object.values(closing).includes(value[end]);this.insert('\n'+indent+extra+(between?'\n'+indent:''),start,end,start+1+indent.length+extra.length);return;}
        if(start===end&&Object.values(pairs).includes(ev.key)&&value[start]===ev.key){ev.preventDefault();a.setSelectionRange(start+1,start+1);this.position();return;}
        if(value.length<=ANALYSIS_LIMIT&&Object.hasOwn(pairs,ev.key)){const token=(ui.tokenSource===value?ui.tokens:scriptTokens(value,language)).find(x=>x.start<start&&start<=x.end);if(token?.kind==='comment'||token?.kind==='string'&&(start<token.end||token.value.length===1||token.value.at(-1)!==token.value[0]))return;ev.preventDefault();this.insert(ev.key+selected+pairs[ev.key],start,end,start+1+selected.length);}
    }
}
