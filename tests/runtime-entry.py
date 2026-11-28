"""Real browser module graph via test-only import map; no GPU requested."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, json, base64

root = Path(__file__).resolve().parents[1]
modules = {}
# Same test-only URL bridge as editor-dom.py: network navigation is restricted.
def module(file):
    file = file.resolve()
    key = '@project/' + file.relative_to(root).as_posix()
    if key in modules:
        return key
    modules[key] = ''
    code = file.read_text()
    pattern = r"(\bfrom\s*|\bimport\s*\(?\s*)(['\"])(\.{1,2}/[^'\"]+)\2"
    code = re.sub(pattern, lambda m: m.group(1) + json.dumps(module(file.parent / m.group(3))), code)
    modules[key] = 'data:text/javascript;base64,' + base64.b64encode(code.encode()).decode()
    return key
entry = module(root / 'src/engine.js')
classic = (root / 'src/xactoraengine.global.js').read_text().replace("import('./engine.js')", 'import('+json.dumps(entry)+')')
logo = 'data:image/webp;base64,' + base64.b64encode((root / 'editor/xactoraengine.webp').read_bytes()).decode()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_content('<script type="importmap">'+json.dumps({'imports':modules})+'</script><canvas></canvas>')
    assert page.evaluate('''async entry => {
        const api = await import(entry);
        window.moduleClass = api.xactoraengine;
        return api.Engine === api.xactoraengine && !('xactoraengine' in window);
    }''',entry)
    page.add_script_tag(content=classic)
    result = page.evaluate('''async () => {
        const api = await xactoraengineReady;
        window.firstReady = xactoraengineReady;
        var xactora = new xactoraengine();
        const result = {sameClass: xactoraengine === moduleClass && api.xactoraengine === moduleClass,
            canonicalName: xactora.constructor.name, noGpuBeforeInit: !xactora.device,
            helpersAvailable: typeof api.boxGeometry === 'function'};
        await xactora.dispose();
        return result;
    }''')
    assert result == {'sameClass':True,'canonicalName':'xactoraengine','noGpuBeforeInit':True,'helpersAvailable':True},result
    page.add_script_tag(content=classic)
    assert page.evaluate('firstReady === xactoraengineReady')
    image = page.evaluate('''async src => {
        const img = new Image(); img.src = src; await img.decode();
        return [img.naturalWidth, img.naturalHeight];
    }''',logo)
    assert image == [1024,1024],image
    assert not errors,errors
    print('Runtime entries: browser module graph, classic global, same class, repeated loader, logo decode passed',result,image)
    browser.close()

# Emulated multi-touch through Chromium's input pipeline, not dispatchEvent().
# Hardware latency and actual mobile GPU remain separate acceptance gates.
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':420,'height':300},has_touch=True,is_mobile=True)
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_content('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}canvas{display:block;width:400px;height:240px;touch-action:pan-y}</style><script type="importmap">'+json.dumps({'imports':modules})+'</script><canvas tabindex="0"></canvas>')
    page.evaluate('''async entry=>{const {Input}=await import(entry);const canvas=document.querySelector('canvas');window.touchInput=new Input(canvas);touchInput.setTouchControls();canvas.focus();}''',entry)
    cdp=page.context.new_cdp_session(page)
    def touch(kind,points):
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y,'id':i} for i,x,y in points]})
    touch('touchStart',[(1,80,140),(2,260,80)])
    touch('touchMove',[(1,80,76),(2,290,95)])
    page.wait_for_function('touchInput.moveTouch && touchInput.lookTouch && touchInput.touchMovement().z>.99 && touchInput.touchDX>=29')
    touch('touchStart',[(1,80,76),(2,290,95),(3,360,220)])
    page.wait_for_function('touchInput.touchJump===true')
    result=page.evaluate('''()=>({move:touchInput.readCharacterControls(),look:touchInput.readCameraControls(),nextJump:touchInput.readCharacterControls().jump,captures:touchInput.pointers.size})''')
    assert result['move']=={'x':0,'z':1,'jump':True},result
    assert result['look']['dx']==30 and result['look']['dy']==15 and result['captures']==3 and not result['nextJump'],result
    touch('touchEnd',[])
    page.wait_for_function('touchInput.pointers.size===0')
    assert page.evaluate('touchInput.readCharacterControls().z===0 && !touchInput.touchNavigationActive()')
    touch('touchStart',[(4,80,140)])
    touch('touchMove',[(4,80,76)])
    touch('touchCancel',[])
    page.wait_for_function('touchInput.pointers.size===0')
    assert page.evaluate('''()=>{touchInput.dispose();return document.querySelector('canvas').style.touchAction===''&&getComputedStyle(document.querySelector('canvas')).touchAction==='pan-y';}''')
    assert not errors,errors
    print('Chromium touch emulation: three simultaneous contacts, analog movement, look, jump edge, capture release/cancel and CSS restoration passed',result)
    browser.close()
