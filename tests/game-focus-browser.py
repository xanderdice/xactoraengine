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
fixture='''const {Input}=await import('''+json.dumps(entry)+''');const mountGameHUD=()=>{throw Error('Unexpected HUD');};
async function openProjectGame(canvas){const input=new Input(canvas);globalThis.__input=input;return {manifest:{name:'Fixture',scenes:['Main.json'],startScene:'Main.json',settings:{},hud:[]},engine:{input,world:{components:new Map()}},running:false,async play(){await new Promise(resolve=>setTimeout(resolve,30));this.running=true;},async pause(){this.running=false;input.clear();},async dispose(){input.dispose();}};}
'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=browser.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_content(html);page.evaluate('(code)=>new Function("return (async()=>{"+code+"})()")()',fixture+code)
    page.wait_for_function('window.__input?.focused()');page.keyboard.down('w');assert page.evaluate('__input.readCharacterControls().z')==1
    page.locator('#pause').click();page.wait_for_function("document.getElementById('status').textContent==='Pausa'");assert page.evaluate('__input.keys.size')==0;page.keyboard.up('w')
    page.locator('#play').click();page.wait_for_function('__input.focused()');page.keyboard.down('ArrowUp');assert page.evaluate('__input.readCharacterControls().z')==1;page.keyboard.up('ArrowUp')
    assert not errors,errors;print('Exported controller: auto-focus, real keyboard, pause clears held input, resume passed');browser.close()
