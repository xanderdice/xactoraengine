"""Scene HDR draft and shared color controls; real editor modules, no GPU."""
from pathlib import Path
import base64, json, os, re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
css=(root/'editor/style.css').read_text()+(root/'editor/switch.css').read_text()
modules={}
def module(file):
    file=file.resolve();key='@project/'+file.relative_to(root).as_posix()
    if key in modules:return key
    modules[key]=''
    code=re.sub(r"(\bfrom\s*|\bimport\s*)(['\"])(\.{1,2}/[^'\"]+)\2",lambda m:m.group(1)+json.dumps(module(file.parent/m.group(3))),file.read_text())
    modules[key]='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode();return key
entries=[module(root/path) for path in ['editor/scenes.js','src/core/scene-settings.js']]
script='''async ([editor,core])=>{
const {renderSceneSettings}=await import(editor),{sceneSettings}=await import(core);
const id='asset-00000000-0000-0000-0000-000000000a01';
window.changes=[];
let settings=sceneSettings({environment:{background:{color:[2,.5,.1,.6]}}});
function render(){renderSceneSettings(document.querySelector('#inspector'),'Main',settings,(path,value)=>{window.changes.push({path,value});let group=settings;for(const key of path.slice(0,-1))group=group[key];group[path.at(-1)]=value;settings=sceneSettings(settings);render();},async()=>[{id,path:'Sky.hdr'}]);}
render();window.ready=true;}'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':800,'height':900})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<style>'+css+'</style><script type="importmap">'+json.dumps({'imports':modules})+'</script><form id="inspector"></form>');page.evaluate(script,entries)
    order=page.locator('#inspector > details.component:first-of-type > .component-body > details.component > summary').all_text_contents()
    assert order[:3]==['background','lighting','shadows'],order
    picker=page.locator('#inspector input[type=color]');assert picker.count()==3
    assert picker.first.input_value()=='#ffbc59'
    picker.first.evaluate("e=>{e.value='#ff0059';e.dispatchEvent(new Event('change',{bubbles:true}))}")
    changes=page.evaluate('window.changes');assert changes[-1]['value']==[2,0,.1,.6],changes
    bg=page.locator('details.component').filter(has=page.locator('summary',has_text='background')).last
    mode=bg.locator('select').nth(0);asset=bg.locator('select').nth(1)
    asset.wait_for();page.wait_for_function("document.querySelectorAll('#inspector select')[1].disabled===false")
    mode.select_option('hdr');assert len(page.evaluate('window.changes'))==1
    assert asset.evaluate('e=>document.activeElement===e')
    asset.select_option(label='Sky.hdr');assert page.evaluate('window.changes.at(-1).value.type')=='hdr';assert mode.input_value()=='hdr'
    for width in (180,220,320,460):
        page.locator('#inspector').evaluate('(e,w)=>e.style.width=w+"px"',width)
        assert page.locator('.color-vector').evaluate_all('items=>items.every(e=>{const r=e.getBoundingClientRect(),p=e.firstElementChild.getBoundingClientRect(),v=e.lastElementChild.getBoundingClientRect();return p.right<=v.left+1&&v.right<=r.right+1})'),width
    assert page.locator('summary.component-heading').count()==20
    assert page.locator('summary.component-heading > span[data-icon]').count()==20
    assert page.locator('summary.component-heading > span[data-icon]').evaluate_all("items=>items.every(e=>getComputedStyle(e,'::before').getPropertyValue('--icon').trim()!=='')")
    weather=page.locator('details.component').filter(has=page.locator('summary',has_text='weather')).last
    quality=weather.locator('select').nth(1)
    assert quality.locator('option').evaluate_all('items=>items.map(e=>e.value)')==['performance','balanced','realistic','auto','manual','global']
    assert weather.locator('input[type=number]').count()==0
    quality.select_option('manual');assert weather.locator('input[type=number]').count()==3
    weather.locator('input[type=number]').first.fill('123');weather.locator('input[type=number]').first.press('Tab')
    assert page.evaluate('window.changes.at(-1).value')==123
    quality.select_option('global');assert weather.locator('input[type=number]').count()==0
    lighting=page.locator('details.component').filter(has=page.locator('summary',has_text=re.compile('^lighting$'))).last
    lighting.locator('label').filter(has=page.get_by_text('qualityPreset',exact=True)).locator('select').select_option('manual')
    lighting.locator('label').filter(has=page.get_by_text('cubeSize',exact=True)).locator('select').select_option('128');assert page.evaluate('window.changes.at(-1)')=={'path':['environment','lighting','cubeSize'],'value':128}
    shadows=page.locator('details.component').filter(has=page.locator('summary',has_text=re.compile('^shadows$'))).last
    shadows.locator('select').first.select_option('manual');shadows.locator('select').nth(1).select_option('2048')
    assert page.evaluate('window.changes.at(-1).path')==['shadows','resolution']
    volume=page.locator('details.component').filter(has=page.locator('summary',has_text=re.compile('^volumetricLighting$'))).last
    volume.locator('input[type=checkbox]').first.check();volume.locator('select').first.select_option('manual');volume.locator('select').nth(1).select_option('2')
    assert page.evaluate('window.changes.at(-1).path')==['volumetricLighting','resolutionDivisor']
    gi=page.locator('details.component').filter(has=page.locator('summary',has_text='globalIllumination')).last
    gi.locator('input[type=checkbox]').first.check();gi.locator('select').first.select_option('manual')
    gi.locator('select').nth(1).select_option('2');assert page.evaluate('window.changes.at(-1).value')==2
    for effect in ('streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'):
        panel=page.locator('details.component').filter(has=page.locator('summary',has_text=re.compile('^'+effect+'$'))).last
        panel.locator('input[type=checkbox]').first.check()
        assert page.evaluate('window.changes.at(-1).path')==['rendering',effect,'enabled']
        panel.locator('select').first.select_option('manual')
        assert panel.locator('input[type=number],select').count()>1
    gi.locator('input[type=checkbox]').last.check();assert page.evaluate('window.changes.at(-1).path')==['globalIllumination','debug']
    page.evaluate('''async ([editor])=>{const {renderProjectRuntimeSettings}=await import(editor);const form=document.querySelector('#inspector');form.replaceChildren();window.projectChanges=[];renderProjectRuntimeSettings(form,{quality:'performance',fps:30},(key,value)=>projectChanges.push({key,value}));}''',entries)
    assert page.locator('[data-project-setting=fps]').input_value()=='30'
    assert page.locator('[data-project-setting=quality]').input_value()=='performance'
    assert page.locator('[data-project-setting=quality] option').evaluate_all('es=>es.map(e=>e.value)')==['performance','balanced','realistic','auto','manual']
    page.locator('[data-project-setting=fps]').fill('45');page.locator('[data-project-setting=fps]').press('Tab');assert page.evaluate('projectChanges.at(-1)')=={'key':'fps','value':45}
    page.evaluate('''async ([editor,core])=>{const {renderSceneSettings}=await import(editor),{sceneSettings}=await import(core);window.cubeChanges=[];window.cubeCreated=null;let i=0;const ids=Array.from({length:6},(_,n)=>'asset-00000000-0000-0000-0000-000000000b0'+n);renderSceneSettings(document.querySelector('#inspector'),'Cube',sceneSettings({}),(path,value)=>cubeChanges.push({path,value}),async()=>[],null,{choose:cb=>{const n=i++;cb(ids[n],['right','left','up','down','front','back'][n]+'.png');},create:async(name,faces)=>{window.cubeCreated={name,faces:{...faces}};return {id:'asset-00000000-0000-0000-0000-000000000c00'};}});}''',entries)
    bg.get_by_role('button',name=re.compile(r'Crear cubemap|Create cubemap')).click()
    apply=bg.get_by_role('button',name=re.compile(r'Crear y aplicar cubemap|Create and apply cubemap'))
    assert apply.is_disabled()
    for i in range(6):
        bg.locator('button').filter(has_text=re.compile(r'Elegir imagen|Choose image')).first.click()
        assert apply.is_disabled()==(i<5)
    apply.click();page.wait_for_function('window.cubeChanges.length===1')
    assert page.evaluate('Object.keys(cubeCreated.faces)')==['right','left','up','down','front','back']
    change=page.evaluate('cubeChanges[0]');assert change['path']==['environment','background'] and change['value']['type']=='hdr' and change['value']['asset'].endswith('c00')
    assert not errors,errors
    print(json.dumps({'passed':True,'paletteCount':3,'hdrAtomic':True,'widths':[180,220,320,460],'hdrAlphaPreserved':True,'cubeAtomic':True,'environmentOrder':order}));browser.close()
