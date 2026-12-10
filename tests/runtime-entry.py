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

# Lab controls: real clock, script system and physics; renderer and frame submission
# are deliberately simulated. No claim of GPU or real display smoothness.
lab=module(root/'editor/audits/unified-update-lab.js')
modules['@project/editor/audits/reference-loop.js']='data:text/javascript;base64,'+base64.b64encode(b'export function prepareReferenceLoop(){};export function startReferenceLoop(){this.running=true;}').decode()
world=module(root/'src/core/world.js')
clock=module(root/'src/core/clock.js')
scripts=module(root/'src/core/scripts.js')
physics=module(root/'src/physics/physics.js')
html=(root/'editor/audits/unified-update.html').read_text()
html=re.sub(r'<script type="module"[^>]*></script>', '', html)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page();errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_content('<script type="importmap">'+json.dumps({'imports':modules})+'</script>'+html)
    page.evaluate('''async refs=>{
        const [{xactoraengine},{World},{Clock},{ScriptSystem},{Physics}]=await Promise.all(refs.slice(0,5).map(x=>import(x)));
        xactoraengine.create=async(canvas,options)=>{
            const e=new xactoraengine();e.world=new World();e.clock=new Clock(options);e.scripts=new ScriptSystem(e);e.physics=new Physics(e.world);e.frameSystems=new Set();
            const {ResourcePolicy}=await import('@project/src/gpu/resource-policy.js');
            const resources={bytes:0,optionalLODBytes:0};
            e.device={features:new Set()};e.quality={configure(o){Object.assign(this,o);},report(){return {enabled:this.enabled};}};
            e.renderer={canvas,resourcePolicy:new ResourcePolicy(resources,options.memoryHint),textureManager:{budgetBytes:96*1048576},resolutionScale:1,setCanvasResolution(w,h){this.canvasResolution=[w,h];},resize(){[canvas.width,canvas.height]=this.canvasResolution;this.width=canvas.width;this.height=canvas.height;},createMesh:()=>({}),createMaterial:()=>({}),skinning:{createAsset:()=>({}),createMesh:()=>({})}};
            e.stop=()=>{e.running=false;};e.dispose=()=>{e.scripts.dispose();return Promise.resolve()};
            window.labEngine=e;return e;
        };
        await import(refs[5]);
        window.advanceLab=(from,to)=>{for(let i=from;i<=to;i++)labEngine.clock.tick(i*1000/120,dt=>{labEngine.scripts.step(dt);labEngine.physics.step(dt)},()=>{for(const f of labEngine.frameSystems)f()});};
        window.labRates=()=>({fps:labEngine.clock.fps,scriptHz:[...labEngine.world.query('script')][0].scripts[0].type.updateHz,fixedHz:1/labEngine.clock.step});
    }''',[entry,world,clock,scripts,physics,lab])
    assert page.locator('#scriptHz').is_enabled(),page.locator('#status').inner_text()
    assert page.evaluate('labEngine.renderer.resourcePolicy.plan.memoryHint')==4
    assert page.evaluate('labEngine.renderer.canvasResolution')==[1368,610]
    assert page.evaluate('labEngine.quality.enabled')==False
    page.select_option('#scriptHz','15')
    assert page.evaluate('labRates()')=={'fps':60,'scriptHz':15,'fixedHz':60}
    page.evaluate('advanceLab(0,120)')
    assert page.locator('#status').inner_text()=='Presentación 60.0 FPS · Física 60.0 Hz · Script 15.0 Hz',page.locator('#status').inner_text()
    page.select_option('#fps','30')
    assert page.evaluate('labRates()')=={'fps':30,'scriptHz':15,'fixedHz':60}
    page.select_option('#scriptHz','5')
    assert page.evaluate('labRates()')=={'fps':30,'scriptHz':5,'fixedHz':60}
    page.evaluate('advanceLab(121,245)')
    assert 'Física 60.0 Hz · Script 5.0 Hz' in page.locator('#status').inner_text(),page.locator('#status').inner_text()
    page.click('#audit');assert json.loads(page.locator('#result').text_content())['passed']
    # The consolidated button must disable conflicting controls, handle an interrupted
    # measurement without an uncaught exception, and restore the user's previous cap.
    page.evaluate('''()=>{
        let limit=3;
        labEngine.framePipelineReport=()=>({limit,submitted:0,completed:0,skipped:0,cpuRecoverySkips:0,rafCallbacks:0,pacingSkips:0,fenceTotalMs:0});
        labEngine.setFrameQueueLimit=n=>{limit=n;};
    }''')
    page.click('#runAllAudits')
    page.wait_for_function("document.querySelector('#auditProgress').textContent.includes('Comparación GPU')")
    assert page.locator('#fps').is_disabled() and page.locator('#runAllAudits').is_disabled()
    page.evaluate('''()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));}''')
    page.wait_for_function("!document.querySelector('#downloadAuditReport').disabled")
    report=json.loads(page.locator('#result').text_content());assert report['auditEnvironment']['policy']['trackedTarget']==256*1048576 and report['auditEnvironment']['render']==[1368,610] and not report['auditEnvironment']['hardwareEmulated'],report
    assert report['cpu']['passed'] and report['gpu']['status']=='cancelled' and not report['passed'],report
    assert report['checkpoint']['status']=='failed' and report['checkpoint']['checks']['functional']=='fail',report
    assert page.evaluate('labEngine.framePipelineReport().limit')==3 and page.evaluate('labRates().fps')==30
    assert page.locator('#fps').is_enabled() and page.locator('#runAllAudits').is_enabled()
    with page.expect_download() as event: page.click('#downloadAuditReport')
    assert json.loads(Path(event.value.path()).read_text())==report
    assert not errors,errors
    print('Unified Update Lab: consolidated button, cancellation, restored controls and downloadable report passed (simulated GPU).')
    print('Unified Update Lab: independent controls and actual script/clock counters passed (no GPU rendering).')
    browser.close()

# Preview inspector UI with a deterministic session double; the actual Worker
# mutation and validation are independently exercised in engine-lifecycle.test.js.
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    html=(root/'tools/game-export/index.html').read_text()
    code=(root/'tools/game-export/game.js').read_text()
    code=code.replace("import { openProjectGame } from './src/assets/project-game.js';",'''async function openProjectGame(){
        let running=false;const state={fixedFrame:7,actant:{guid:'editable',name:'Box',enabled:true,active:true,editable:true,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},components:{render:{mesh:'box'}}}};
        return {manifest:{name:'Preview test',scenes:['Main'],startScene:'Main',settings:{},hud:[]},engine:{world:{components:new Map()},audio:{},input:{}},get running(){return running;},play:async()=>{running=true},pause:async()=>{running=false},dispose:async()=>{},inspectorTargets:[{guid:'editable',name:'Box'},{guid:'readonly',name:'Rig'}],inspectActant:async guid=>guid==='editable'?state:{fixedFrame:7,actant:{...state.actant,guid,editable:false}},editActant:async(guid,patch)=>{window.lastPatch=patch;state.actant.enabled=patch.enabled;Object.assign(state.actant.transform,patch);return state;}};
    }''').replace("import { mountGameHUD } from './src/core/game-ui.js';",'const mountGameHUD=()=>{};')
    # Browser navigation is restricted; run the real form/module in the test document.
    code=code.replace('location.search',"'?preview=1'").replace('import.meta.url',"'https://preview.invalid/game.js'")
    page.set_content(html.replace('<script type="module" src="game.js"></script>',''))
    page.add_script_tag(content=code,type='module')
    page.wait_for_function("!document.querySelector('#pause').disabled")
    assert page.locator('#inspect').is_disabled()
    page.click('#pause');page.click('#inspect');page.wait_for_function("!document.querySelector('#runtimeApply').disabled")
    page.fill('[name=positionX]','7');page.click('#runtimeApply');page.wait_for_function('window.lastPatch?.position[0]===7')
    assert page.evaluate('lastPatch.position')==[7,0,0]
    page.select_option('#runtimeActant','readonly');page.wait_for_function("document.querySelector('#runtimeInfo').textContent.includes('Solo lectura')")
    assert page.locator('#runtimeApply').is_disabled()
    page.click('#runtimeClose');assert not page.locator('#runtimeInspector').is_visible()
    assert not errors,errors
    print('Preview runtime inspector: pause guard, selection, edited TRS and read-only state passed (session double).')
    # Embedded Play uses only the host toolbar. Exercise its origin/source
    # guard with the real child module and an isolated test frame.
    page.set_content('<iframe id="embedded"></iframe>')
    child=page.frame_locator('#embedded')
    frame=page.frames[-1]
    embedded_html=html.replace('<link rel="stylesheet" href="game.css">','<style>'+(root/'tools/game-export/game.css').read_text()+'</style>').replace('<script type="module" src="game.js"></script>','')
    frame.set_content(embedded_html)
    frame.evaluate("Object.defineProperty(document,'referrer',{value:'https://editor.invalid/'})")
    frame.add_script_tag(content=code.replace("'?preview=1'","'?preview=1&embedded=1'"),type='module')
    frame.wait_for_function("!document.querySelector('#pause').disabled")
    assert not child.locator('nav').is_visible() and not child.locator('#status').is_visible()
    assert frame.evaluate("document.body.hasAttribute('data-embedded')")
    def command(origin,cmd):
        frame.evaluate("([origin,command])=>dispatchEvent(new MessageEvent('message',{origin,source:parent,data:{type:'xe-preview-command',command}}))",[origin,cmd])
    command('https://wrong.invalid','pause');assert child.locator('#inspect').is_disabled()
    command('https://editor.invalid','pause');frame.wait_for_function("!document.querySelector('#inspect').disabled")
    command('https://wrong.invalid','inspect');assert not child.locator('#runtimeInspector').is_visible()
    command('https://editor.invalid','inspect');child.locator('#runtimeInspector').wait_for();frame.wait_for_function("!document.querySelector('#runtimeApply').disabled")
    child.locator('#runtimeClose').click();command('https://editor.invalid','play');frame.wait_for_function("!document.querySelector('#pause').disabled")
    assert not child.locator('nav').is_visible() and not child.locator('#runtimeInspector').is_visible()
    assert not errors,errors
    print('Embedded Play: child controls hidden, host pause/resume/inspector commands and origin guard passed (session double).')
    browser.close()
