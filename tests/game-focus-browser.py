# Actual exported game controller and Input with browser keyboard events.
# The browser harness blocks network navigation: no cross-origin claim.
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,json,os,re
root=Path(__file__).resolve().parents[1]
modules={}
def module(file):
    file=file.resolve();key='@project/'+file.relative_to(root).as_posix()
    if key in modules:return key
    modules[key]=''
    code=file.read_text()
    code=re.sub(r"(\bfrom\s*|\bimport\s*\(?\s*)(['\"])(\.{1,2}/[^'\"]+)\2",lambda m:m.group(1)+json.dumps(module(file.parent/m.group(3))),code)
    modules[key]='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode();return key
entry=module(root/'src/core/input.js')
html=(root/'tools/game-export/index.html').read_text()
html=re.sub(r'<script\b[^>]*>.*?</script>','',html,flags=re.S)
html+='<script type="importmap">'+json.dumps({'imports':modules})+'</script>'
code=(root/'tools/game-export/game.js').read_text()
code=re.sub(r'^import .*;\n','',code,flags=re.M).replace('new URLSearchParams(location.search)','new URLSearchParams("preview=1")').replace('import.meta.url',"'https://fixture.invalid/game.js'")
dynamic_import="const [{openProjectGame},{mountGameHUD}]=await Promise.all([import('./src/assets/project-game.js'),import('./src/core/game-ui.js')]);"
assert dynamic_import in code
code=code.replace(dynamic_import,'')
fixture='''const {Input}=await import('''+json.dumps(entry)+''');const mountGameHUD=()=>{throw Error('Unexpected HUD');};
async function openProjectGame(canvas){const input=new Input(canvas);globalThis.__input=input;return {manifest:{name:'Fixture',scenes:['Main.json'],startScene:'Main.json',settings:{},hud:[]},engine:{input,world:{components:new Map()},renderer:{resourcePolicy:{plan:{profile:'balanced'}},shadows:{views:[]}},quality:{report:()=>({effectiveScale:1})}},running:false,submitted:0,presentation(){return {submitted:this.submitted}},async waitForPresentation({after=0}={}){await new Promise(resolve=>setTimeout(resolve,60));if(globalThis.__failPresentation)throw Error('No frame');this.submitted=after+1;return this.presentation()},async play(){await new Promise(resolve=>setTimeout(resolve,30));this.running=true;},async pause(){this.running=false;input.clear();},async dispose(){input.dispose();}};}
'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=browser.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_content(html);page.evaluate('(code)=>new Function("return (async()=>{"+code+"})()")()',fixture+code)
    page.wait_for_function('window.__input?.focused()');page.keyboard.down('w');assert page.evaluate('__input.readCharacterControls().z')==1
    page.locator('#pause').click();page.wait_for_function("document.getElementById('status').textContent==='Pausa'");assert page.evaluate('__input.keys.size')==0;page.keyboard.up('w')
    page.locator('#play').click();page.wait_for_function('__input.focused()');page.keyboard.down('ArrowUp');assert page.evaluate('__input.readCharacterControls().z')==1;page.keyboard.up('ArrowUp')
    assert not errors,errors;print('Exported controller: auto-focus, real keyboard, pause clears held input, resume passed')
    page=browser.new_page();page.set_content(html)
    page.evaluate('window.__failPresentation=true')
    page.evaluate('(code)=>new Function("return (async()=>{"+code+"})()")()',fixture+code)
    assert page.locator('#status').inner_text()=='No frame' and page.locator('#play').is_disabled()
    print('Missing presentation: runtime error, controls disabled, no false playing status')
    page=browser.new_page();page.set_content(html);broken=code.replace("status.textContent='Cargando motor y escena…';","status.textContent='Cargando motor y escena…';await import('fixture-unavailable');",1);assert broken!=code
    page.evaluate('(code)=>new Function("return (async()=>{"+code+"})()")()',fixture+broken)
    assert page.locator('#status').is_visible() and 'fixture-unavailable' in page.locator('#status').inner_text() and page.locator('#play').is_disabled()
    print('Exported controller: failed dynamic module import displayed and controls disabled')
    # Explicit visual diagnostic on a synthetic 2D canvas: exercise the UI,
    # samples, pause and restoration without claiming native GPU evidence.
    optical=fixture.replace('return {manifest:',"const state={enabled:true};const renderer={postprocessing:state,tonemap:'neutral',exposure:.5,width:canvas.width,height:canvas.height,stats:{postFlags:8422},resourcePolicy:{plan:{profile:'balanced'}},shadows:{views:[]},render(){this.stats.postFlags=state.enabled?8422:0;const ctx=canvas.getContext('2d');ctx.fillStyle=state.enabled?'black':'blue';ctx.fillRect(0,0,canvas.width,canvas.height);},async readHDR(){return [0,0,15360,15360]}};globalThis.__optical=renderer;return {manifest:")
    optical=optical.replace("world:{components:new Map()},renderer:{resourcePolicy:{plan:{profile:'balanced'}},shadows:{views:[]}}","world:{components:new Map(),guids:new Map([['camera',{}]])},device:{queue:{async onSubmittedWorkDone(){}}},renderer")
    optical=optical.replace("return {submitted:this.submitted}","return {submitted:this.submitted,camera:'camera'}")
    page=browser.new_page();page.set_content(html);messages=[];page.on('console',lambda m:messages.append(m.text));page.evaluate('(code)=>new Function("return (async()=>{"+code+"})()")()',optical+code)
    page.locator('#diagnoseImage').click();page.wait_for_function("document.getElementById('status').textContent.includes('Diagnóstico gráfico en consola')")
    log=json.loads(next(m.removeprefix('Game image JSON ') for m in messages if m.startswith('Game image JSON ')))
    assert log['authored']['flags']==8422 and log['base']['flags']==0
    assert all(p['canvas']==[0,0,0,255] for p in log['authored']['pixels']) and all(p['canvas']==[0,0,255,255] for p in log['base']['pixels'])
    assert page.evaluate("__optical.postprocessing.enabled && __optical.tonemap==='neutral' && __optical.exposure===.5") and page.locator('#play').is_enabled()
    print('Preview optical diagnostic: five canvas/HDR samples, pause and exact settings restoration (simulated GPU)');browser.close()
