import {field} from './inspector.js';
import {runtimeOptions} from './preferences.js';
import {t} from './i18n.js';

// Presentation only. The existing preferences store and editor own all commits.
const categories=[
    ['interface','Interfaz',[
        ['language','Idioma',['es','en']],['theme','Tema',['ice','matrix','graphite']],['fontScale','Tamaño de texto',['1','1.15','1.3']]
    ]],
    ['tools','Herramientas',[
        ['stats','Estadísticas'],['grid','Grilla'],['icons','Iconos'],['cursorVisible','Cursor 3D'],['snap','Ajuste de gizmos'],['snapPosition','Paso de posición'],['snapRotation','Paso de rotación'],['snapScale','Paso de escala']
    ]],
    ['graphics','Gráficos y rendimiento',[
        ['gameQuality','Perfil',['auto','performance','balanced','realistic','manual']],['gameResolution','Resolución viewport',value=>runtimeOptions('resolution',value)],['viewportFPS','Límite FPS',value=>runtimeOptions('fps',value)],['viewportScale','Escala de resolución'],['viewportMinScale','Escala mínima'],['viewportAdaptive','Calidad adaptativa'],['viewportAdaptResolution','Adaptar resolución'],['viewportAdaptShadows','Adaptar sombras'],['viewportAdaptLOD','Adaptar LOD'],['viewportAdaptPost','Adaptar postprocesado']
    ]],
    ['camera','Cámara',[
        ['speed','Velocidad de cámara'],['sensitivity','Sensibilidad']
    ]]
];

export function renderPreferences(dialog,{read,change,reset}){
    const doc=dialog.ownerDocument,nav=dialog.querySelector('#preferencesCategories'),host=dialog.querySelector('#preferencesFields'),heading=dialog.querySelector('#preferencesCategoryTitle'),scroll=dialog.querySelector('#preferencesContent');
    const resetButton=dialog.querySelector('#resetPreferences'),closeButton=dialog.querySelector('#closePreferences');
    let active=categories[0],buttons=[];
    function labels(){
        dialog.querySelector('#preferencesTitle').textContent=t('Preferencias');
        nav.setAttribute('aria-label',t('Categorías'));
        buttons.forEach((button,index)=>button.textContent=t(categories[index][1]));
        resetButton.textContent=t('Restablecer preferencias');closeButton.textContent=t('Cerrar');
        heading.textContent=t(active[1]);
    }
    function select(category,{preserveScroll=false}={}){
        active=category;labels();
        buttons.forEach((button,index)=>button.setAttribute('aria-pressed',String(categories[index]===active)));
        host.replaceChildren();const prefs=read();
        for(const [key,label,choices] of category[2]){
            const value=prefs[key],options=typeof choices==='function'?choices(value):choices;
            const row=field(host,label,value,async next=>{
                await change(key,key==='viewportFPS'?Number(next):next);
                if(!row.isConnected)return;
                const current=read()[key],control=row.querySelector('input,select');
                if(control.type==='checkbox')control.checked=current;else control.value=String(current);
                if(key==='language'){select(category,{preserveScroll:true});host.querySelector('[data-preference="language"] select')?.focus({preventScroll:true});}
            },options);
            row.dataset.preference=key;
        }
        if(!preserveScroll)scroll.scrollTop=0;
    }
    nav.replaceChildren();
    buttons=categories.map(category=>{
        const button=doc.createElement('button');button.type='button';button.dataset.category=category[0];button.setAttribute('aria-controls','preferencesContent');button.onclick=()=>select(category);nav.append(button);return button;
    });
    resetButton.onclick=async()=>{if(await reset()&&dialog.open&&buttons[0].isConnected)select(active,{preserveScroll:true});};
    select(active);nav.scrollTop=0;
}
